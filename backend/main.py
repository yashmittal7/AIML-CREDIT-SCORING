
"""
CreditLens - FastAPI ML Backend

Authentication:
- Verifies Supabase access tokens.
- Requires login for credit predictions.

ML:
- Loads the existing saved credit-risk model.
- Generates indicative credit-risk assessments.

This is an experimental prototype, not an approved lending system.
"""

from pathlib import Path
from typing import Any
import os

import httpx
import joblib
import numpy as np
import pandas as pd

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.middleware.cors import CORSMiddleware


# ==========================================
# 1. LOAD CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "creditlens_model.joblib"

# Load backend/.env
load_dotenv(BASE_DIR / ".env")

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")

bearer_scheme = HTTPBearer(auto_error=False)


# ==========================================
# 2. LOAD EXISTING ML MODEL
# ==========================================

try:
    BUNDLE = joblib.load(MODEL_PATH)

    MODELS = BUNDLE["models"]
    WEIGHTS = BUNDLE["weights"]
    FEATURE_COLUMNS = list(BUNDLE["feature_columns"])

except Exception as exc:
    raise RuntimeError(
        "Could not load creditlens_model.joblib. "
        "Check backend/requirements.txt and model file."
    ) from exc


# ==========================================
# 3. CREATE FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title="CreditLens ML API",
    description="Authenticated Credit Risk Assessment API",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# 4. SUPABASE AUTHENTICATION
# ==========================================

def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        bearer_scheme
    ),
) -> dict[str, Any]:

    """
    Verify the user's Supabase access token.

    The token is sent to Supabase Auth's /user endpoint.
    A valid token returns the authenticated user's details.
    """

    # Check whether the user sent a Bearer token.
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Login required. Please sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Check backend configuration.
    if not SUPABASE_URL or not SUPABASE_PUBLISHABLE_KEY:
        raise HTTPException(
            status_code=503,
            detail=(
                "Supabase authentication is not configured. "
                "Check backend/.env."
            ),
        )

    access_token = credentials.credentials

    # Ask Supabase Auth to verify the access token.
    try:
        response = httpx.get(
            f"{SUPABASE_URL}/auth/v1/user",
            headers={
                "apikey": SUPABASE_PUBLISHABLE_KEY,
                "Authorization": f"Bearer {access_token}",
            },
            timeout=10.0,
        )

        if response.status_code in (401, 403):
            raise HTTPException(
                status_code=401,
                detail="Your login session is invalid or expired. Please sign in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        if response.status_code != 200:
            raise HTTPException(
                status_code=503,
                detail="Unable to verify your account with Supabase. Please try again.",
            )

        user = response.json()

        if not isinstance(user, dict) or not user.get("id"):
            raise HTTPException(
                status_code=401,
                detail="Invalid user information returned by Supabase.",
            )

        # This ID comes from Supabase, not from the frontend.
        return {
            "id": user["id"],
            "email": user.get("email"),
        }

    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication timed out. Please try again.",
        ) from exc

    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail="Could not connect to Supabase authentication.",
        ) from exc


# ==========================================
# 5. HELPER FUNCTION
# ==========================================

def number(value: Any, default: float = 0.0) -> float:

    """Convert form values such as '25000' or '25,000' to numbers."""

    if value is None or value == "":
        return default

    try:
        cleaned = str(value).replace(",", "").replace("₹", "").strip()
        return float(cleaned)

    except (TypeError, ValueError):
        return default


# ==========================================
# 6. CONVERT APPLICATION FORM INTO ML FEATURES
# ==========================================

def make_model_features(
    form: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:

    monthly_income = number(form.get("monthlyIncome"))

    if monthly_income <= 0:
        monthly_income = number(form.get("businessIncome"))

    loan_amount = number(form.get("loanAmount"))

    years_experience = number(
        form.get("livelihoodExperience")
    )

    if monthly_income <= 0:
        raise HTTPException(
            status_code=422,
            detail="Enter a monthly income greater than zero.",
        )

    if loan_amount <= 0:
        raise HTTPException(
            status_code=422,
            detail="Enter a requested loan amount greater than zero.",
        )

    annual_income = monthly_income * 12.0

    loan_percent_income = loan_amount / annual_income

    # Map loan purpose.
    purpose = str(
        form.get("loanPurpose", "other")
    ).strip().lower()

    if purpose == "education":
        loan_intent = "EDUCATION"

    elif purpose in {
        "business_expansion",
        "agriculture",
        "livestock",
        "equipment",
        "working_capital",
        "vehicle",
    }:
        loan_intent = "VENTURE"

    else:
        loan_intent = "PERSONAL"

    # Map previous repayment information.
    missed = str(
        form.get("missedPayments", "")
    ).strip().lower()

    has_previous_loan = str(
        form.get("hasPreviousLoan", "")
    ).strip().lower()

    repayment = str(
        form.get("repaymentBehaviour", "")
    ).strip().lower()

    if (
        has_previous_loan == "no"
        or missed == "no_history"
        or repayment == "no_history"
    ):
        prior_default_file = "UNKNOWN"

    elif missed == "never":
        prior_default_file = "N"

    elif missed in {"once", "few_times", "many_times"}:
        prior_default_file = "Y"

    else:
        prior_default_file = "UNKNOWN"

    features = {
        "monthly_income": monthly_income,
        "loan_percent_income": loan_percent_income,
        "employment_years": years_experience,
        "loan_intent": loan_intent,
        "prior_default_file": prior_default_file,
    }

    context = {
        "monthly_income": monthly_income,
        "monthly_expenses": number(form.get("monthlyExpenses")),
        "loan_amount": loan_amount,
        "loan_percent_income": loan_percent_income,
        "years_experience": years_experience,
        "missed_payments": missed,
        "current_overdue": str(
            form.get("currentOverdue", "")
        ).strip().lower(),
        "electricity_payment": str(
            form.get("electricityPayment", "")
        ).strip().lower(),
        "water_payment": str(
            form.get("waterPayment", "")
        ).strip().lower(),
        "repayment_behaviour": repayment,
        "has_previous_loan": has_previous_loan,
    }

    return features, context


# ==========================================
# 7. ML ENSEMBLE PREDICTION
# ==========================================

def ensemble_probability(
    features: dict[str, Any]
) -> float:

    row = pd.DataFrame(
        [
            {
                column: features.get(column)
                for column in FEATURE_COLUMNS
            }
        ],
        columns=FEATURE_COLUMNS,
    )

    predictions = []
    model_weights = []

    for index, (name, model) in enumerate(MODELS.items()):

        probability = float(
            model.predict_proba(row)[0, 1]
        )

        if isinstance(WEIGHTS, dict):
            weight = float(WEIGHTS.get(name, 0.0))

        else:
            weight = (
                float(WEIGHTS[index])
                if index < len(WEIGHTS)
                else 0.0
            )

        predictions.append(probability)
        model_weights.append(weight)

    total_weight = sum(model_weights)

    if total_weight <= 0:
        result = float(np.mean(predictions))

    else:
        result = float(
            sum(
                p * w
                for p, w in zip(predictions, model_weights)
            ) / total_weight
        )

    return min(max(result, 0.0), 1.0)


# ==========================================
# 8. PROFILE INDICATORS
# ==========================================

def profile_indicators(
    context: dict[str, Any]
) -> tuple[list[str], list[str]]:

    positive = []
    risks = []

    income = context["monthly_income"]
    expenses = context["monthly_expenses"]

    if expenses > 0 and expenses < income:
        positive.append(
            "Reported monthly income is higher than reported monthly expenses"
        )

    if context["years_experience"] >= 3:
        positive.append(
            "At least 3 years of experience in the reported livelihood"
        )

    if context["missed_payments"] == "never":
        positive.append(
            "Applicant reports no missed loan payments"
        )

    if context["electricity_payment"] in {
        "always_on_time",
        "mostly_on_time",
    }:
        positive.append(
            "Applicant reports generally regular electricity-bill payments"
        )

    if context["water_payment"] in {
        "always_on_time",
        "mostly_on_time",
    }:
        positive.append(
            "Applicant reports generally regular water-bill payments"
        )

    if context["current_overdue"] == "yes":
        risks.append(
            "Applicant reports currently overdue loan payments"
        )

    if context["missed_payments"] in {
        "once",
        "few_times",
        "many_times",
    }:
        risks.append(
            "Applicant reports one or more missed loan payments"
        )

    if context["loan_percent_income"] >= 0.35:
        risks.append(
            "Requested loan amount is high relative to reported annual income"
        )

    elif context["loan_percent_income"] >= 0.20:
        risks.append(
            "Requested loan amount is moderately high relative to reported annual income"
        )

    if (
        context["has_previous_loan"] == "no"
        or context["missed_payments"] == "no_history"
    ):
        risks.append(
            "Limited or no previous loan repayment history is reported"
        )

    if not positive:
        positive.append(
            "No positive indicator could be confirmed from the available self-reported fields"
        )

    if not risks:
        risks.append(
            "No major warning indicator was flagged by the simple form checks"
        )

    return positive[:4], risks[:4]


# ==========================================
# 9. BASIC API ROUTES
# ==========================================

@app.get("/")
def root():

    return {
        "message": "CreditLens ML API is running",
        "docs": "/docs",
    }


@app.get("/health")
def health():

    return {
        "status": "ok",
        "model_loaded": True,
        "authentication_configured": bool(
            SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY
        ),
        "model_version": BUNDLE.get(
            "model_info", {}
        ).get("version", "unknown"),
        "test_roc_auc": BUNDLE.get(
            "metrics", {}
        ).get("test_roc_auc"),
        "warning": (
            "Kaggle test-set metric only; "
            "not validated for NBCFDC applicants."
        ),
    }


# ==========================================
# 10. AUTHENTICATED CREDIT PREDICTION
# ==========================================

@app.post("/predict")
def predict(
    payload: dict[str, Any],
    current_user: dict[str, Any] = Depends(get_current_user),
):

    """
    Only authenticated Supabase users can access this endpoint.

    current_user contains the verified Supabase user ID and email.
    """

    # Accept either {"formData": {...}} or direct form fields.
    form = (
        payload.get("formData")
        or payload.get("form_data")
        or payload
    )

    if not isinstance(form, dict):
        raise HTTPException(
            status_code=422,
            detail="Request body must contain applicant form fields.",
        )

    features, context = make_model_features(form)

    probability = ensemble_probability(features)

    # Prototype risk categories, not approved lending thresholds.
    if probability < 0.15:
        category = "Low Risk"

    elif probability < 0.35:
        category = "Moderate Risk"

    else:
        category = "High Risk"

    # Prototype display score, not an official bureau score.
    score = int(round(900 - 600 * probability))

    positive_factors, risk_factors = profile_indicators(context)

    metrics = BUNDLE.get("metrics", {})

    return {
        "creditScore": score,
        "maxScore": 900,
        "riskCategory": category,
        "defaultProbability": round(
            probability * 100, 1
        ),
        "positiveFactors": positive_factors,
        "riskFactors": risk_factors,
        "modelInfo": {
            "version": BUNDLE.get(
                "model_info", {}
            ).get("version", "unknown"),
            "testRocAuc": round(
                float(metrics.get("test_roc_auc", 0.0)), 4
            ),
            "testRecords": int(
                metrics.get("test_records", 0)
            ),
        },
        "disclaimer": (
            "Experimental demonstration only. The model was trained "
            "on a general Kaggle consumer-loan dataset, not NBCFDC "
            "beneficiary records. The indicators are based on "
            "self-reported form values and are not formal financial "
            "advice or a lending decision."
        ),
    }
