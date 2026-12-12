# =====================================================================
# CREDITLENS - TRAINING OF THE DEPLOYED MODEL (5 form-based inputs)
#
# Trains the model that backend/main.py loads, from the public Kaggle
# credit_risk_dataset, and saves it as creditlens_model.joblib in the exact
# format main.py expects. Paste into ONE Colab cell and run top to bottom.
#
# INPUTS (the keys built by make_model_features() in main.py)
#   monthly_income, loan_percent_income, employment_years   (numeric)
#   loan_intent (EDUCATION / VENTURE / PERSONAL)            (categorical)
#   prior_default_file (Y / N / UNKNOWN)                    (categorical)
#
# DESIGN CHOICES
#   * NO class weighting: probabilities stay calibrated, so the API's fixed
#     risk cut-offs (0.15 / 0.35) and the score 900 - 600 x p are meaningful.
#   * 15% of TRAINING rows have the prior-default flag hidden (UNKNOWN), so
#     the model has seen the "no loan history" case thin-file applicants create.
#   * Versions are pinned to backend/requirements.txt (scikit-learn 1.6.1,
#     xgboost 3.1.3) so the saved file loads in the backend without changes.
#
# OUTPUT: creditlens_deployed_outputs.zip
#   creditlens_model.joblib  -> replace backend/creditlens_model.joblib
#   metrics, ROC/PR/confusion matrices, calibration, risk-category table,
#   permutation importance, SHAP, LIME, 10 scenario test cases, summary.json
#
# HONESTY NOTE: trained on a general Kaggle consumer-loan dataset, not on real
# beneficiary records. All metrics are held-out Kaggle test-set metrics.
# =====================================================================

# ------------------------------ CONFIG -------------------------------
SEED = 42
UNKNOWN_FRACTION = 0.15   # share of TRAINING rows whose prior-default flag is hidden
W_MIN = 0.15              # minimum ensemble weight per model
RUN_SHAP = True
RUN_LIME = True
STRICT_VERSIONS = True    # must match backend/requirements.txt
REQ_SKLEARN, REQ_XGBOOST = "1.6.1", "3.1.3"
# ---------------------------------------------------------------------

import os, sys, json, shutil, subprocess, warnings
import importlib.metadata as md
warnings.filterwarnings("ignore")

def _ver(pkg):
    try:
        return md.version(pkg)
    except md.PackageNotFoundError:
        return None

if STRICT_VERSIONS and (_ver("scikit-learn") != REQ_SKLEARN or _ver("xgboost") != REQ_XGBOOST):
    subprocess.run([sys.executable, "-m", "pip", "install", "-q",
                    f"scikit-learn=={REQ_SKLEARN}", f"xgboost=={REQ_XGBOOST}"], check=False)
    raise RuntimeError(
        f"Installed scikit-learn/xgboost to match the backend ({REQ_SKLEARN} / {REQ_XGBOOST}). "
        "Now do  Runtime > Restart session  and run this cell again.")

for _p in ("shap", "lime"):
    if _ver(_p) is None:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", _p], check=False)

import numpy as np, pandas as pd
import matplotlib.pyplot as plt, seaborn as sns
import joblib, sklearn, xgboost
from scipy.optimize import minimize
from datetime import date
from sklearn.pipeline import Pipeline
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder, FunctionTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split, StratifiedKFold
from sklearn.calibration import calibration_curve
from sklearn.metrics import (roc_auc_score, roc_curve, precision_recall_curve,
                             average_precision_score, f1_score, precision_score,
                             recall_score, accuracy_score, confusion_matrix,
                             ConfusionMatrixDisplay, brier_score_loss)
from xgboost import XGBClassifier

np.random.seed(SEED)
sns.set_style("whitegrid")
OUT = "creditlens_deployed_outputs"
FIG = f"{OUT}/figures"
os.makedirs(FIG, exist_ok=True)
LOG = {}

def save(name):
    plt.tight_layout()
    plt.savefig(f"{FIG}/{name}.png", dpi=300, bbox_inches="tight")
    plt.show()

FEATURE_COLUMNS = ["monthly_income", "loan_percent_income", "employment_years",
                   "loan_intent", "prior_default_file"]
NUM_COLS = ["monthly_income", "loan_percent_income", "employment_years"]
CAT_COLS = ["loan_intent", "prior_default_file"]


# =====================================================================
# 1. LOAD + CLEAN + BUILD THE 5 INPUTS
# =====================================================================
def find_dataset():
    for p in ["credit_risk_dataset.csv", "data/credit_risk_dataset.csv",
              "../data/credit_risk_dataset.csv", "backend/data/credit_risk_dataset.csv",
              "/content/credit_risk_dataset.csv"]:
        if os.path.exists(p):
            return p
    try:
        from google.colab import files
        print("Select credit_risk_dataset.csv ...")
        for name in files.upload():
            if name.lower().endswith(".csv"):
                return name
    except ImportError:
        pass
    raise FileNotFoundError("credit_risk_dataset.csv not found.")

raw = pd.read_csv(find_dataset())
LOG["raw_shape"] = list(raw.shape)
d = raw.drop_duplicates()
d = d[d["person_age"] <= 100].copy()
d.loc[d["person_emp_length"] > 60, "person_emp_length"] = np.nan
LOG["emp_length_missing_filled"] = int(d["person_emp_length"].isna().sum())
d["person_emp_length"] = d["person_emp_length"].fillna(d["person_emp_length"].median())
d = d.reset_index(drop=True)
LOG["rows_after_cleaning"] = int(len(d))
print(f"Raw {raw.shape} -> cleaned {d.shape}")

intent = d["loan_intent"].astype(str).str.upper().map(
    lambda s: s if s in ("EDUCATION", "VENTURE") else "PERSONAL")      # same 3 classes the API sends
prior = d["cb_person_default_on_file"].astype(str).str.upper()
X = pd.DataFrame({
    "monthly_income": d["person_income"] / 12.0,
    "loan_percent_income": d["loan_percent_income"],
    "employment_years": d["person_emp_length"],
    "loan_intent": intent,
    "prior_default_file": prior.where(prior.isin(["Y", "N"]), "N"),
})[FEATURE_COLUMNS]
y = d["loan_status"].astype(int)
LOG["default_rate"] = float(y.mean())
pd.concat([X, y.rename("loan_status")], axis=1).to_csv(f"{OUT}/model_input_dataset.csv", index=False)


# =====================================================================
# 2. EXPLORATORY ANALYSIS OF THE MODEL INPUTS
# =====================================================================
eda = pd.concat([X, y.rename("loan_status")], axis=1)
fig, axes = plt.subplots(1, 3, figsize=(16, 4))
for ax, c in zip(axes, NUM_COLS):
    for cls, col, lab in [(0, "#2ca02c", "Non-default"), (1, "#d62728", "Default")]:
        vals = eda.loc[eda.loan_status == cls, c]
        ax.hist(np.log1p(vals) if c == "monthly_income" else vals, bins=40, alpha=.6, color=col, label=lab)
    ax.set_title(("log1p " if c == "monthly_income" else "") + c)
axes[0].legend(); fig.suptitle("Numeric inputs by class", y=1.03)
save("eda_numeric_distributions")

fig, axes = plt.subplots(1, 2, figsize=(11, 4))
for ax, c in zip(axes, CAT_COLS):
    (eda.groupby(c)["loan_status"].mean() * 100).sort_values().plot.bar(ax=ax, color="#d62728", edgecolor="black")
    ax.set_ylabel("Default rate (%)"); ax.set_title(f"Default rate by {c}")
save("eda_default_rate_by_category")

plt.figure(figsize=(6, 5))
sns.heatmap(eda[NUM_COLS + ["loan_status"]].corr(), annot=True, fmt=".2f", cmap="coolwarm", center=0)
plt.title("Correlation of numeric inputs and default")
save("eda_correlation")
eda.describe(include="all").T.to_csv(f"{OUT}/eda_describe.csv")


# =====================================================================
# 3. SPLIT, THIN-FILE MASKING, PIPELINES (every model takes the RAW 5 columns)
# =====================================================================
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.20, random_state=SEED, stratify=y)
X_train = X_train.copy(); X_test = X_test.copy()
mask = np.random.default_rng(SEED).random(len(X_train)) < UNKNOWN_FRACTION
X_train.loc[mask, "prior_default_file"] = "UNKNOWN"
LOG["train_rows"], LOG["test_rows"] = int(len(X_train)), int(len(X_test))
LOG["unknown_fraction"] = UNKNOWN_FRACTION
print(f"Train {len(X_train)} (UNKNOWN prior-default rows: {int(mask.sum())}) | Test {len(X_test)} | default rate {y.mean():.2%}")

def ohe():
    return OneHotEncoder(handle_unknown="ignore", sparse_output=False)

def prep_linear():
    return ColumnTransformer([
        ("inc", Pipeline([("log", FunctionTransformer(np.log1p, feature_names_out="one-to-one")),
                          ("sc", StandardScaler())]), ["monthly_income"]),
        ("num", StandardScaler(), ["loan_percent_income", "employment_years"]),
        ("cat", ohe(), CAT_COLS)], verbose_feature_names_out=False)

def prep_tree():
    return ColumnTransformer([("num", "passthrough", NUM_COLS), ("cat", ohe(), CAT_COLS)],
                             verbose_feature_names_out=False)

def make_lr():
    return Pipeline([("prep", prep_linear()), ("clf", LogisticRegression(max_iter=2000, random_state=SEED))])
def make_rf():
    return Pipeline([("prep", prep_tree()),
                     ("clf", RandomForestClassifier(n_estimators=300, max_depth=8, min_samples_leaf=20,
                                                    random_state=SEED, n_jobs=-1))])
def make_xgb():
    return Pipeline([("prep", prep_tree()),
                     ("clf", XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.05,
                                           subsample=0.8, colsample_bytree=0.8,
                                           eval_metric="logloss", random_state=SEED, n_jobs=-1))])

MAKERS = {"lr": make_lr, "rf": make_rf, "xgb": make_xgb}

skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
oof = np.zeros((len(X_train), 3))
for fold, (tr, va) in enumerate(skf.split(X_train, y_train), 1):
    for j, mk in enumerate(MAKERS.values()):
        m = mk().fit(X_train.iloc[tr], y_train.iloc[tr])
        oof[va, j] = m.predict_proba(X_train.iloc[va])[:, 1]
    print(f"  fold {fold}/5 done")

yt = y_train.values.astype(float)
def _w(z):
    r = np.exp(z - z.max()); r /= r.sum()
    return W_MIN + (1 - 3 * W_MIN) * r
def _loss(z):
    p = np.clip(oof @ _w(z), 1e-6, 1 - 1e-6)
    return -np.mean(yt * np.log(p) + (1 - yt) * np.log(1 - p)) + 1e-2 * np.sum(z ** 2)
W = _w(minimize(_loss, np.zeros(3), method="L-BFGS-B").x)
WEIGHTS = {"lr": float(W[0]), "rf": float(W[1]), "xgb": float(W[2])}
print("Ensemble weights:", {k: round(v, 4) for k, v in WEIGHTS.items()})

final = {k: mk().fit(X_train, y_train) for k, mk in MAKERS.items()}

def ensemble_proba(df):
    df = pd.DataFrame(df, columns=FEATURE_COLUMNS)
    return sum(WEIGHTS[k] * final[k].predict_proba(df)[:, 1] for k in final)


# =====================================================================
# 4. EVALUATION
# =====================================================================
probs = {"Logistic Regression": final["lr"].predict_proba(X_test)[:, 1],
         "Random Forest": final["rf"].predict_proba(X_test)[:, 1],
         "XGBoost": final["xgb"].predict_proba(X_test)[:, 1],
         "Weighted Ensemble": ensemble_proba(X_test)}

def metric_row(name, p, thr):
    pred = (p >= thr).astype(int)
    fpr, tpr, _ = roc_curve(y_test, p)
    return {"Model": name, "Threshold": thr, "ROC-AUC": roc_auc_score(y_test, p),
            "PR-AUC": average_precision_score(y_test, p), "Accuracy": accuracy_score(y_test, pred),
            "Precision": precision_score(y_test, pred, zero_division=0),
            "Recall": recall_score(y_test, pred), "F1": f1_score(y_test, pred),
            "KS": float(np.max(tpr - fpr)), "Brier": brier_score_loss(y_test, p)}

rows = [metric_row(n, p, 0.5) for n, p in probs.items()]
rows.append(metric_row("Weighted Ensemble", probs["Weighted Ensemble"], 0.35))
metrics_df = pd.DataFrame(rows).round(4)
print("\n===== TEST-SET METRICS (real Kaggle data) =====")
print(metrics_df.to_string(index=False))
metrics_df.to_csv(f"{OUT}/model_metrics.csv", index=False)
p_ens = probs["Weighted Ensemble"]
AUC_ENS = float(roc_auc_score(y_test, p_ens))

X_unk = X_test.copy(); X_unk["prior_default_file"] = "UNKNOWN"
AUC_UNKNOWN = float(roc_auc_score(y_test, ensemble_proba(X_unk)))
print(f"\nROC-AUC when the prior-default flag is UNKNOWN for every test applicant (thin file): {AUC_UNKNOWN:.4f}")
LOG["auc_all_prior_default_unknown"] = AUC_UNKNOWN

plt.figure(figsize=(7, 6))
for n, p in probs.items():
    fpr, tpr, _ = roc_curve(y_test, p)
    plt.plot(fpr, tpr, lw=3 if n == "Weighted Ensemble" else 1.8, label=f"{n} (AUC={roc_auc_score(y_test, p):.3f})")
plt.plot([0, 1], [0, 1], "k--", alpha=.5, label="Random chance")
plt.xlabel("False Positive Rate"); plt.ylabel("True Positive Rate"); plt.title("ROC Curves - Kaggle test set")
plt.legend(loc="lower right"); plt.grid(alpha=.3)
save("roc_curves")

plt.figure(figsize=(7, 6))
for n, p in probs.items():
    pr, rc, _ = precision_recall_curve(y_test, p)
    plt.plot(rc, pr, lw=2, label=f"{n} (AP={average_precision_score(y_test, p):.3f})")
plt.xlabel("Recall"); plt.ylabel("Precision"); plt.title("Precision-Recall Curves"); plt.legend(); plt.grid(alpha=.3)
save("precision_recall_curves")

fig, axes = plt.subplots(1, 2, figsize=(11, 4.5))
for ax, thr in zip(axes, (0.5, 0.35)):
    cm = confusion_matrix(y_test, (p_ens >= thr).astype(int))
    ConfusionMatrixDisplay(cm, display_labels=["Non-Default", "Default"]).plot(ax=ax, cmap="Blues", values_format="d", colorbar=False)
    ax.set_title(f"Weighted ensemble, threshold {thr}")
save("confusion_matrices")

plt.figure(figsize=(6, 5))
fo, mp = calibration_curve(y_test, p_ens, n_bins=10, strategy="quantile")
plt.plot(mp, fo, "o-", label="Weighted ensemble"); plt.plot([0, 1], [0, 1], "k--", label="Perfect calibration")
plt.xlabel("Predicted probability"); plt.ylabel("Observed default rate"); plt.title("Calibration curve"); plt.legend()
save("calibration_curve")

plt.figure(figsize=(5.5, 4))
vals = [WEIGHTS[k] * 100 for k in ("lr", "rf", "xgb")]
bars = plt.bar(["LR", "RF", "XGB"], vals, color=["#1f77b4", "#ff7f0e", "#2ca02c"], edgecolor="black")
for b_, v in zip(bars, vals):
    plt.text(b_.get_x() + b_.get_width() / 2, v + 1, f"{v:.1f}%", ha="center")
plt.ylabel("Weight (%)"); plt.title("Ensemble weights")
save("ensemble_weights")


# =====================================================================
# 5. SCORE + RISK CATEGORIES (same rules as main.py)
# =====================================================================
def score_from_p(p):
    return int(round(900 - 600 * p))

def category_from_p(p):
    return "Low Risk" if p < 0.15 else ("Moderate Risk" if p < 0.35 else "High Risk")

cats = np.array([category_from_p(p) for p in p_ens])
rt = (pd.DataFrame({"category": cats, "default": y_test.values})
      .groupby("category")["default"].agg(applicants="count", defaults="sum", default_rate="mean")
      .reindex(["Low Risk", "Moderate Risk", "High Risk"]))
rt["share_%"] = (rt["applicants"] / rt["applicants"].sum() * 100).round(1)
rt["default_rate"] = (rt["default_rate"] * 100).round(1)
print("\n===== RISK CATEGORIES ON THE TEST SET =====")
print(rt.to_string())
rt.to_csv(f"{OUT}/risk_categories.csv")

plt.figure(figsize=(6, 4.5))
plt.bar(rt.index, rt["default_rate"], color=["#2ca02c", "#ffbf00", "#d62728"], edgecolor="black")
for i, (v, n_) in enumerate(zip(rt["default_rate"], rt["applicants"])):
    plt.text(i, v + 1, f"{v}%\n(n={n_})", ha="center")
plt.ylabel("Observed default rate (%)"); plt.title("Observed default rate by risk category")
save("risk_category_default_rates")

scores = np.round(900 - 600 * p_ens).astype(int)
plt.figure(figsize=(8, 4.5))
plt.hist(scores[y_test.values == 0], bins=40, alpha=.65, label="Non-default", color="#2ca02c")
plt.hist(scores[y_test.values == 1], bins=40, alpha=.65, label="Default", color="#d62728")
plt.xlabel("Score (900 - 600 x probability)"); plt.ylabel("Applicants"); plt.title("Score distribution"); plt.legend()
save("score_distribution")


# =====================================================================
# 6. EXPLAINABILITY: permutation importance, SHAP, LIME
# =====================================================================
rng = np.random.default_rng(SEED)
perm = {}
for c in FEATURE_COLUMNS:
    drops = []
    for _ in range(5):
        Xp = X_test.copy()
        Xp[c] = rng.permutation(Xp[c].values)
        drops.append(AUC_ENS - roc_auc_score(y_test, ensemble_proba(Xp)))
    perm[c] = float(np.mean(drops))
perm = pd.Series(perm).sort_values()
perm.plot.barh(figsize=(7, 4), color="#1f77b4", edgecolor="black")
plt.xlabel("Drop in ROC-AUC when the input is shuffled"); plt.title("Permutation importance - weighted ensemble")
save("permutation_importance")
perm.sort_values(ascending=False).round(4).to_csv(f"{OUT}/permutation_importance.csv", header=["auc_drop"])
print("\nPermutation importance (AUC drop):\n", perm.sort_values(ascending=False).round(4).to_string())

EXAMPLES = {"high_risk": int(np.argmax(p_ens)),
            "borderline": int(np.argmin(np.abs(p_ens - 0.25))),
            "low_risk": int(np.argmin(p_ens))}

if RUN_SHAP:
    try:
        import shap
        prep = final["xgb"].named_steps["prep"]
        clf = final["xgb"].named_steps["clf"]
        Xt = pd.DataFrame(prep.transform(X_test), columns=prep.get_feature_names_out())
        sv = shap.TreeExplainer(clf)(Xt)
        shap.summary_plot(sv.values, Xt, show=False)
        plt.gcf().suptitle("SHAP summary (beeswarm) - XGBoost component", y=1.02); save("shap_summary_beeswarm")
        shap.summary_plot(sv.values, Xt, plot_type="bar", show=False)
        plt.gcf().suptitle("Mean |SHAP value| - XGBoost component", y=1.02); save("shap_summary_bar")
        ma = pd.Series(np.abs(sv.values).mean(0), index=Xt.columns).sort_values(ascending=False)
        ma.round(4).to_csv(f"{OUT}/shap_mean_abs.csv", header=["mean_abs_shap"])
        print("\nTop SHAP inputs:\n", ma.head(8).round(4).to_string())
        shap.dependence_plot(ma.index[0], sv.values, Xt, show=False); save(f"shap_dependence_{ma.index[0]}")
        for name, i in EXAMPLES.items():
            shap.plots.waterfall(sv[i], max_display=10, show=False)
            plt.gcf().suptitle(f"SHAP waterfall - {name.replace('_', ' ')} applicant", y=1.02)
            save(f"shap_waterfall_{name}")
    except Exception as e:
        print("SHAP section skipped:", type(e).__name__, str(e)[:200])

if RUN_LIME:
    try:
        from lime.lime_tabular import LimeTabularExplainer
        cat_names = {c: sorted(X_train[c].unique().tolist()) for c in CAT_COLS}
        def to_codes(df_):
            out = df_.copy()
            for c in CAT_COLS:
                out[c] = pd.Categorical(out[c], categories=cat_names[c]).codes
            return out.astype(float)
        def from_codes(arr):
            df_ = pd.DataFrame(arr, columns=FEATURE_COLUMNS)
            for c in CAT_COLS:
                df_[c] = [cat_names[c][int(i)] for i in df_[c]]
            return df_
        cat_idx = [FEATURE_COLUMNS.index(c) for c in CAT_COLS]
        lime_exp = LimeTabularExplainer(
            to_codes(X_train).values, feature_names=FEATURE_COLUMNS, class_names=["Non-Default", "Default"],
            categorical_features=cat_idx,
            categorical_names={FEATURE_COLUMNS.index(c): cat_names[c] for c in CAT_COLS},
            mode="classification", random_state=SEED)
        def lime_predict(a):
            p = ensemble_proba(from_codes(a)); return np.column_stack([1 - p, p])
        tabs = []
        for name, i in EXAMPLES.items():
            e = lime_exp.explain_instance(to_codes(X_test.iloc[[i]]).values[0], lime_predict,
                                          num_features=5, num_samples=3000)
            fig = e.as_pyplot_figure(); fig.set_size_inches(9, 4)
            plt.title(f"LIME - {name.replace('_', ' ')} applicant (P(default)={p_ens[i]:.2f})", pad=12)
            save(f"lime_{name}")
            t = pd.DataFrame(e.as_list(), columns=["rule", "weight"]); t.insert(0, "applicant", name); tabs.append(t)
        pd.concat(tabs).round(4).to_csv(f"{OUT}/lime_explanations.csv", index=False)
    except Exception as e:
        print("LIME section skipped:", type(e).__name__, str(e)[:200])


# =====================================================================
# 7. APPLICANT TEST CASES (form answers -> same mapping as main.py)
# =====================================================================
def form_to_features(form):
    """Replica of make_model_features() in backend/main.py."""
    inc = float(form.get("monthlyIncome") or 0)
    loan = float(form.get("loanAmount") or 0)
    purpose = str(form.get("loanPurpose", "other")).strip().lower()
    intent_ = ("EDUCATION" if purpose == "education" else
               "VENTURE" if purpose in {"business_expansion", "agriculture", "livestock",
                                        "equipment", "working_capital", "vehicle"} else "PERSONAL")
    missed = str(form.get("missedPayments", "")).strip().lower()
    prev = str(form.get("hasPreviousLoan", "")).strip().lower()
    rep = str(form.get("repaymentBehaviour", "")).strip().lower()
    undisclosed_history_values = {
        "unknown", "prefer_not_to_say", "not_disclosed", "unsure"
    }
    if (prev in undisclosed_history_values or prev == "no"
            or missed in undisclosed_history_values or missed == "no_history"
            or rep in undisclosed_history_values or rep == "no_history"):
        pdf = "UNKNOWN"
    elif missed == "never":
        pdf = "N"
    elif missed in {"once", "few_times", "many_times"}:
        pdf = "Y"
    else:
        pdf = "UNKNOWN"
    return {"monthly_income": inc, "loan_percent_income": loan / (inc * 12.0),
            "employment_years": float(form.get("livelihoodExperience") or 0),
            "loan_intent": intent_, "prior_default_file": pdf}

CASES = [
    ("C1 Income 30k, loan 2 months of income",       dict(monthlyIncome=30000, loanAmount=60000,  livelihoodExperience=8,  loanPurpose="agriculture",     missedPayments="never",      hasPreviousLoan="yes")),
    ("C2 Income 25k, loan 4 months of income",      dict(monthlyIncome=25000, loanAmount=100000, livelihoodExperience=5,  loanPurpose="working_capital", missedPayments="never",      hasPreviousLoan="yes")),
    ("C3 Income 8k, loan 19 months of income",          dict(monthlyIncome=8000,  loanAmount=150000, livelihoodExperience=2,  loanPurpose="equipment",       missedPayments="never",      hasPreviousLoan="yes")),
    ("C4 Income 20k, missed payments once",            dict(monthlyIncome=20000, loanAmount=120000, livelihoodExperience=4,  loanPurpose="livestock",       missedPayments="once",       hasPreviousLoan="yes")),
    ("C5 Same as C4, missed many times",      dict(monthlyIncome=20000, loanAmount=120000, livelihoodExperience=4,  loanPurpose="livestock",       missedPayments="many_times", hasPreviousLoan="yes")),
    ("C6 No loan history (thin file)",     dict(monthlyIncome=18000, loanAmount=90000,  livelihoodExperience=3,  loanPurpose="working_capital", missedPayments="no_history", hasPreviousLoan="no")),
    ("C7 Education loan, new borrower",    dict(monthlyIncome=15000, loanAmount=80000,  livelihoodExperience=1,  loanPurpose="education",       missedPayments="no_history", hasPreviousLoan="no")),
    ("C8 Income 60k, loan under 1 month",          dict(monthlyIncome=60000, loanAmount=40000,  livelihoodExperience=12, loanPurpose="vehicle",         missedPayments="never",      hasPreviousLoan="yes")),
    ("C9 Loan equals a year of income",    dict(monthlyIncome=12000, loanAmount=144000, livelihoodExperience=6,  loanPurpose="other",           missedPayments="few_times",  hasPreviousLoan="yes")),
    ("C10 Income 5k, no history",    dict(monthlyIncome=5000,  loanAmount=100000, livelihoodExperience=0,  loanPurpose="other",           missedPayments="no_history", hasPreviousLoan="no")),
    ("C11 Education loan, previous history not disclosed", dict(monthlyIncome=15000, loanAmount=80000, livelihoodExperience=1, loanPurpose="education", missedPayments="not_disclosed", hasPreviousLoan="prefer_not_to_say", repaymentBehaviour="not_disclosed")),
]
tc = []
for label, form in CASES:
    f = form_to_features(form)
    p = float(ensemble_proba(pd.DataFrame([f]))[0])
    tc.append({"Case": label, "Monthly income": form["monthlyIncome"], "Loan": form["loanAmount"],
               "Loan/annual income": round(f["loan_percent_income"], 3), "Experience (yrs)": form["livelihoodExperience"],
               "Purpose -> intent": f'{form["loanPurpose"]} -> {f["loan_intent"]}', "Prior default": f["prior_default_file"],
               "Default probability %": round(p * 100, 1), "Score /900": score_from_p(p), "Category": category_from_p(p)})
tc = pd.DataFrame(tc)
print("\n===== SCENARIO TEST CASES =====")
print(tc.to_string(index=False))
tc.to_csv(f"{OUT}/test_cases.csv", index=False)


# =====================================================================
# 8. EXPORT BUNDLE (format expected by backend/main.py) + CHECKS
# =====================================================================
bundle = {
    "models": final,
    "weights": WEIGHTS,
    "feature_columns": FEATURE_COLUMNS,
    "metrics": {"test_roc_auc": round(AUC_ENS, 4), "test_records": int(len(X_test)),
                "test_brier": float(brier_score_loss(y_test, p_ens)),
                "test_f1_at_0.35": float(f1_score(y_test, (p_ens >= 0.35).astype(int)))},
    "model_info": {"version": "creditlens-ensemble-v3-retrained",
                   "trained_on": f"Kaggle credit_risk_dataset, cleaned N={len(d)}",
                   "trained_at": str(date.today()),
                   "sklearn": sklearn.__version__, "xgboost": xgboost.__version__,
                   "unknown_prior_default": f"{int(UNKNOWN_FRACTION * 100)}% of training rows hidden as UNKNOWN"},
}
joblib.dump(bundle, f"{OUT}/creditlens_model.joblib")

b2 = joblib.load(f"{OUT}/creditlens_model.joblib")
def main_style_probability(features):
    row = pd.DataFrame([{c: features.get(c) for c in b2["feature_columns"]}], columns=b2["feature_columns"])
    preds, wts = [], []
    for name, model in b2["models"].items():
        preds.append(float(model.predict_proba(row)[0, 1])); wts.append(float(b2["weights"].get(name, 0.0)))
    return min(max(sum(p * w for p, w in zip(preds, wts)) / sum(wts), 0.0), 1.0)
for label, form in CASES:
    f = form_to_features(form)
    assert abs(main_style_probability(f) - float(ensemble_proba(pd.DataFrame([f]))[0])) < 1e-9, label
assert 0 <= main_style_probability({"monthly_income": 20000.0, "loan_percent_income": 0.4, "employment_years": 3.0,
                                    "loan_intent": "OTHER_PURPOSE", "prior_default_file": "UNKNOWN"}) <= 1
assert form_to_features(dict(monthlyIncome=15000, loanAmount=80000, livelihoodExperience=1, loanPurpose="education", hasPreviousLoan="prefer_not_to_say", missedPayments="not_disclosed", repaymentBehaviour="not_disclosed"))["prior_default_file"] == "UNKNOWN"
print("\nBundle reload + main.py-style prediction checks passed (including UNKNOWN / unseen categories and undisclosed prior loan history).")

LOG.update({"weights": WEIGHTS, "metrics": bundle["metrics"], "model_info": bundle["model_info"],
            "risk_categories": json.loads(rt.to_json()), "permutation_importance": perm.round(4).to_dict()})
json.dump(LOG, open(f"{OUT}/summary.json", "w"), indent=2, default=str)
print(f"\nVersions used: scikit-learn {sklearn.__version__}, xgboost {xgboost.__version__} "
      f"(backend pins {REQ_SKLEARN} / {REQ_XGBOOST}).")

shutil.make_archive("creditlens_deployed_outputs", "zip", OUT)
try:
    from google.colab import files
    files.download("creditlens_deployed_outputs.zip")
except Exception:
    print("Saved: creditlens_deployed_outputs.zip")
