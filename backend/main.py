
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
import math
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

# Keep this elevated key only in backend environment variables.
# Never expose it to the frontend.
SUPABASE_SECRET_KEY = (
    os.getenv("SUPABASE_SECRET_KEY", "")
    or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
)

# Production frontend URL (will be configured after Vercel deployment).
FRONTEND_URL = os.getenv("FRONTEND_URL", "").strip().rstrip("/")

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

# Keep local development URLs and add the deployed frontend URL.
ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

if FRONTEND_URL:
    ALLOWED_ORIGINS.append(FRONTEND_URL)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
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

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Login required. Please sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not SUPABASE_URL or not SUPABASE_PUBLISHABLE_KEY:
        raise HTTPException(
            status_code=503,
            detail=(
                "Supabase authentication is not configured. "
                "Check backend/.env."
            ),
        )

    access_token = credentials.credentials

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
            print(
                "Supabase Auth rejected request:",
                f"HTTP {response.status_code}; response={response.text[:600]}",
            )
            raise HTTPException(
                status_code=401,
                detail=(
                    "Supabase rejected the login token or backend API key. "
                    "Check the backend terminal diagnostic and sign in again."
                ),
                headers={"WWW-Authenticate": "Bearer"},
            )

        if response.status_code != 200:
            print(
                "Supabase Auth verification failed:",
                f"HTTP {response.status_code}; response={response.text[:600]}",
            )
            raise HTTPException(
                status_code=503,
                detail="Unable to verify your account with Supabase. Check the backend terminal for the HTTP diagnostic.",
            )

        user = response.json()

        if not isinstance(user, dict) or not user.get("id"):
            raise HTTPException(
                status_code=401,
                detail="Invalid user information returned by Supabase.",
            )

        return {
            "id": user["id"],
            "email": user.get("email"),
            "access_token": access_token,
        }

    except httpx.TimeoutException as exc:
        print("Supabase Auth timeout:", f"{type(exc).__name__}: {str(exc)[:500]}")
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication timed out. Check the backend terminal for the diagnostic.",
        ) from exc

    except httpx.RequestError as exc:
        print("Supabase Auth connection error:", f"{type(exc).__name__}: {str(exc)[:500]}")
        raise HTTPException(
            status_code=503,
            detail="Could not connect to Supabase authentication. Check the backend terminal for the diagnostic.",
        ) from exc


def get_approved_application_form(
    application_id: str,
    current_user: dict[str, Any],
) -> dict[str, Any]:

    """
    Fetch the applicant's saved application using their verified Supabase
    access token. Supabase RLS ensures the user can only read their own row.
    Only an application with status='approved' can reach the ML model.
    """

    try:
        response = httpx.get(
            f"{SUPABASE_URL}/rest/v1/applications",
            params={
                "id": f"eq.{application_id}",
                "user_id": f"eq.{current_user['id']}",
                "select": "id,status,form_data",
            },
            headers={
                "apikey": SUPABASE_PUBLISHABLE_KEY,
                "Authorization": f"Bearer {current_user['access_token']}",
            },
            timeout=10.0,
        )

        if response.status_code in (401, 403):
            print(
                "Supabase application lookup rejected request:",
                f"HTTP {response.status_code}; response={response.text[:600]}",
            )
            raise HTTPException(
                status_code=401,
                detail="Your session could not access the application. Check the backend terminal diagnostic.",
            )

        if response.status_code != 200:
            print(
                "Supabase application lookup failed:",
                f"HTTP {response.status_code}; response={response.text[:600]}",
            )
            raise HTTPException(
                status_code=503,
                detail="Unable to verify your application status. Check the backend terminal for the HTTP diagnostic.",
            )

        rows = response.json()

        if not isinstance(rows, list) or not rows:
            raise HTTPException(
                status_code=404,
                detail="Application not found for this account.",
            )

        application = rows[0]

        if application.get("status") != "approved":
            raise HTTPException(
                status_code=403,
                detail=(
                    "Your application has not been approved for credit assessment yet. "
                    f"Current status: {application.get('status', 'unknown')}."
                ),
            )

        form_data = application.get("form_data")

        if not isinstance(form_data, dict):
            raise HTTPException(
                status_code=422,
                detail="The saved application form data is invalid.",
            )

        return form_data

    except httpx.TimeoutException as exc:
        print("Supabase application lookup timeout:", f"{type(exc).__name__}: {str(exc)[:500]}")
        raise HTTPException(
            status_code=503,
            detail="Checking your application timed out. Check the backend terminal for the diagnostic.",
        ) from exc

    except httpx.RequestError as exc:
        print("Supabase application lookup connection error:", f"{type(exc).__name__}: {str(exc)[:500]}")
        raise HTTPException(
            status_code=503,
            detail="Could not connect to verify your application status. Check the backend terminal for the diagnostic.",
        ) from exc


# ==========================================
# 5. SAVE ASSESSMENT RESULT
# ==========================================

def save_assessment_result(
    application_id: str,
    score: int,
    risk_category: str,
    default_probability: float,
    positive_factors: list[str],
    risk_factors: list[str],
    model_info: dict[str, Any],
    disclaimer: str,
) -> dict[str, Any]:

    """
    Persist one final ML result per application.

    Uses a backend-only Supabase secret key after verifying the caller's
    identity, application ownership and approval status.
    """

    if not SUPABASE_SECRET_KEY:
        raise HTTPException(
            status_code=503,
            detail=(
                "Assessment result saving is not configured. "
                "Add SUPABASE_SECRET_KEY to backend/.env."
            ),
        )

    payload = {
        "application_id": application_id,
        "credit_score": int(score),
        "max_score": 900,
        "risk_category": risk_category,
        "default_probability": float(default_probability),
        "positive_factors": positive_factors,
        "risk_factors": risk_factors,
        "model_info": model_info,
        "disclaimer": disclaimer,
    }

    try:
        request_headers = {
            "apikey": SUPABASE_SECRET_KEY,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation",
        }

        if not SUPABASE_SECRET_KEY.startswith("sb_secret_"):
            request_headers["Authorization"] = (
                f"Bearer {SUPABASE_SECRET_KEY}"
            )

        response = httpx.post(
            f"{SUPABASE_URL}/rest/v1/assessment_results",
            params={"on_conflict": "application_id"},
            headers=request_headers,
            json=payload,
            timeout=15.0,
        )

        if response.status_code not in (200, 201):
            print(
                "Supabase assessment result save failed:",
                f"HTTP {response.status_code}; response={response.text[:1000]}",
            )
            raise HTTPException(
                status_code=503,
                detail=(
                    "The credit assessment was generated, but Supabase could not save its result. "
                    "Check the backend terminal for the HTTP diagnostic."
                ),
            )

        rows = response.json()

        if not isinstance(rows, list) or not rows:
            raise HTTPException(
                status_code=503,
                detail=(
                    "The credit assessment was generated, but Supabase did "
                    "not confirm that the result was saved."
                ),
            )

        return rows[0]

    except httpx.TimeoutException as exc:
        print("Supabase assessment save timeout:", f"{type(exc).__name__}: {str(exc)[:500]}")
        raise HTTPException(
            status_code=503,
            detail="Saving the assessment timed out. Check the backend terminal for the diagnostic.",
        ) from exc

    except httpx.RequestError as exc:
        print(
            "Supabase assessment result connection error:",
            f"{type(exc).__name__}: {str(exc)[:500]}",
        )
        raise HTTPException(
            status_code=503,
            detail="Could not connect to Supabase to save the assessment. Check the backend terminal for the connection diagnostic.",
        ) from exc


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

    # Monthly household income is mandatory and must be greater than zero.
    # Do not fall back to businessIncome: a separate business-income answer
    # must not override a zero or missing monthly household income.
    monthly_income = number(
        form.get("monthlyIncome"),
        default=float("nan"),
    )

    if not math.isfinite(monthly_income) or monthly_income <= 0:
        raise HTTPException(
            status_code=422,
            detail="Monthly household income must be greater than zero.",
        )

    # Monthly household expenses may be zero, but they must be provided,
    # be a valid finite number, and must not exceed monthly household income.
    monthly_expenses = number(
        form.get("monthlyExpenses"),
        default=float("nan"),
    )

    if not math.isfinite(monthly_expenses) or monthly_expenses < 0:
        raise HTTPException(
            status_code=422,
            detail="Enter valid monthly household expenses (zero or more).",
        )

    if monthly_expenses > monthly_income:
        raise HTTPException(
            status_code=422,
            detail="Monthly household expenses cannot exceed monthly household income.",
        )

    loan_amount = number(form.get("loanAmount"))

    years_experience = number(
        form.get("livelihoodExperience")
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

    # A non-disclosure answer is different from saying that no loan was
    # ever taken. Both cases have an UNKNOWN prior-default signal, but the
    # context retains the applicant's exact disclosure choice for reporting.
    undisclosed_history_values = {
        "unknown",
        "prefer_not_to_say",
        "not_disclosed",
        "unsure",
    }

    if (
        has_previous_loan in undisclosed_history_values
        or missed in undisclosed_history_values
        or repayment in undisclosed_history_values
        or has_previous_loan == "no"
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
        "monthly_expenses": monthly_expenses,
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
        "prior_default_file": prior_default_file,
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

    undisclosed_history_values = {
        "unknown",
        "prefer_not_to_say",
        "not_disclosed",
        "unsure",
    }

    if context["has_previous_loan"] in undisclosed_history_values:
        risks.append(
            "Previous loan history was not disclosed; prior-default status is UNKNOWN (thin-file profile). This does not mean a default or missed payment was confirmed."
        )

    elif (
        context["has_previous_loan"] == "no"
        or context["missed_payments"] == "no_history"
    ):
        risks.append(
            "No previous loan repayment history is reported; prior-default status is UNKNOWN (thin-file profile)."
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
        "assessment_persistence_configured": bool(
            SUPABASE_URL and SUPABASE_SECRET_KEY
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
    Generate a prediction only for an application that:
    1. belongs to the authenticated user; and
    2. has been approved by an authorized reviewer.

    The backend loads form_data from Supabase rather than trusting form
    values sent by the browser.
    """

    application_id = (
        payload.get("applicationId")
        or payload.get("application_id")
    )

    if not application_id:
        raise HTTPException(
            status_code=422,
            detail="An applicationId is required for credit assessment.",
        )

    try:
        from uuid import UUID
        application_id = str(UUID(str(application_id)))
    except (TypeError, ValueError, AttributeError) as exc:
        raise HTTPException(
            status_code=422,
            detail="A valid applicationId is required.",
        ) from exc

    # Verify ownership and approval in Supabase, then use saved form data.
    form = get_approved_application_form(application_id, current_user)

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
    model_info = {
        "version": BUNDLE.get(
            "model_info", {}
        ).get("version", "unknown"),
        "testRocAuc": round(
            float(metrics.get("test_roc_auc", 0.0)), 4
        ),
        "testRecords": int(
            metrics.get("test_records", 0)
        ),
    }

    disclaimer = (
        "Experimental demonstration only. The model was trained "
        "on a general Kaggle consumer-loan dataset, not NBCFDC "
        "beneficiary records. The indicators are based on "
        "self-reported form values and are not formal financial "
        "advice or a lending decision."
    )

    # Save the result using the backend-only secret key.
    saved_result = save_assessment_result(
        application_id=application_id,
        score=score,
        risk_category=category,
        default_probability=round(probability * 100, 1),
        positive_factors=positive_factors,
        risk_factors=risk_factors,
        model_info=model_info,
        disclaimer=disclaimer,
    )

    return {
        "assessmentId": saved_result.get("id"),
        "applicationId": application_id,
        "createdAt": saved_result.get("created_at"),
        "creditScore": score,
        "maxScore": 900,
        "riskCategory": category,
        "defaultProbability": round(
            probability * 100, 1
        ),
        "positiveFactors": positive_factors,
        "riskFactors": risk_factors,
        "modelInfo": model_info,
        "disclaimer": disclaimer,
    }
