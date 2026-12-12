# CreditLens

### Beneficiary-focused credit risk assessment with an income-verification layer

CreditLens is a full-stack academic prototype that explores how a broader applicant profile can complement conventional credit-history information. It combines a guided beneficiary application, financial and repayment details, alternative payment signals, document verification, an authenticated machine-learning API, saved assessment reports and a programme-aware lender pathway explorer.

The project demonstrates an end-to-end credit-assessment workflow—from applicant onboarding to administrator review and an experimental ML result.

> [!IMPORTANT]
> **Academic / demonstration use only.** The model is trained on a general Kaggle consumer-credit dataset, not on NBCFDC beneficiary records. It has not been validated or calibrated for real beneficiaries. Its probability, score and risk bands are experimental and must not be used to approve, reject, price or otherwise make real lending decisions.

---

## What CreditLens does

### Applicant experience

- **Applicant portal and authentication** – applicant registration, email verification where enabled, Supabase sign-in, protected routes and profile management.
- **Guided application** – personal and household information, income and expenses, loan history, repayment behaviour, utility-payment signals, livelihood details and loan purpose.
- **Occupation-based field mapping** – primary occupation is selected once and mapped into the downstream income-source and livelihood fields, avoiding repeated occupation selections.
- **Financial validation** – monthly household income must be greater than zero, and monthly expenses cannot exceed monthly income. The backend validates these values again before inference.
- **Conditional loan-history handling** – applicants can select Yes, No or Prefer not to say. Loan-specific fields are enabled only when relevant. No-history and undisclosed-history cases map to UNKNOWN for the model's prior-default feature; non-disclosure is not treated as proof of default.
- **Application review and document upload** – applicants review their answers, submit the application and upload required or conditional documents for administrator verification.
- **Saved results and printable reports** – approved applicants can generate an assessment, revisit saved results from My Applications and open a print-ready report that can be saved as PDF through the browser.

### Administrator experience

- **Protected administrator portal** – access is checked through the Supabase is_document_reviewer() database function.
- **Application queue** – reviewers inspect submitted applications and applicant details.
- **Document review** – reviewers open uploaded files using time-limited signed URLs, update verification status and add reviewer notes.
- **Approval checks** – the review flow checks the latest version of every required document before allowing an application to be approved.
- **Application status management** – reviewers can update the application status through the administrator interface.

### Credit assessment and lender pathways

- **Authenticated prediction API** – the backend verifies the Supabase access token, checks application ownership and requires approved status before running inference.
- **Weighted ML ensemble** – Logistic Regression, Random Forest and XGBoost predictions are combined using weights saved in the model bundle.
- **Assessment indicators** – results include the model probability and prototype score/risk band, plus rule-based positive and warning messages from self-reported form values.
- **Assessment persistence** – one saved assessment result is maintained per application in Supabase.
- **Health and API documentation** – /health reports model/configuration details; /docs provides interactive FastAPI documentation.
- **NBCFDC pathway explorer** – supports NBCFDC / PM-SURAJ information, partner-bank selection, a rule-based scheme-and-location-matched bank shortlist and a configured NBFC-MFI information route. Consent is required before a lending-route choice is saved.

> **Lender integration limitation:** CreditLens does not transmit an applicant's assessment, documents or personal information to a bank or NBFC. It does not submit a loan application to a lender. The pathway explorer links applicants to official portals or branch-led processes; the institution independently verifies eligibility and makes the final lending decision.

---

## Application workflow

The applicant journey contains five information sections followed by review, document upload and assessment:

1. **Personal & Household Information** – name, contact details, age, gender, state, district, primary occupation and household dependents.
2. **Income & Financial Profile** – monthly household income, mapped income source, income stability, monthly expenses, savings behaviour and bank-account activity.
3. **Loans & Repayment Behaviour** – previous-loan declaration, conditional loan details, repayment behaviour, missed payments, current overdue status and outstanding debt.
4. **Utility & Payment Behaviour** – electricity, water and mobile-recharge payment patterns, payment method, payment difficulty and regular-expense management.
5. **Livelihood & Loan Purpose** – mapped livelihood type, years of experience, livelihood income, loan purpose and amount, expected post-loan monthly income, planned activity and expected repayment source.
6. **Review** – the applicant checks the captured information before submitting the application.
7. **Documents** – required and conditional documents are uploaded for administrator review.
8. **Assessment** – credit assessment is available only after the application has been approved.

### Occupation and income mapping

The applicant selects **Primary Occupation / Current Work** in the Personal section. The application maps that selection to the existing income-source and livelihood fields, which are displayed as read-only values in later sections. The livelihood-income field is initially populated from monthly household income; the applicant can change it when the primary livelihood contributes a different amount. A manually edited livelihood-income value is preserved when household income is subsequently changed.

### Previous-loan handling

| Applicant response | Form behaviour | Model prior-default input |
|---|---|---|
| **Yes** | Previous/current-loan fields are available for the applicant to complete. | N, Y or UNKNOWN, based on reported repayment answers. |
| **No** | Loan-specific fields are disabled and treated as not applicable. | UNKNOWN |
| **Prefer not to say** | Loan-specific fields are disabled and marked as not disclosed. | UNKNOWN |

UNKNOWN means that a reliable prior-default signal is unavailable. It does **not** mean that a default or missed payment has been confirmed. The backend retains the applicant's disclosure choice in its assessment context and adds an explanatory profile/risk indicator.

---

## How the ML assessment works

### Five model inputs

The backend maps saved application data into the five features expected by the model:

| Model feature | Derivation |
|---|---|
| monthly_income | Reported average monthly household income. |
| loan_percent_income | Requested loan amount divided by estimated annual household income (monthly income × 12). |
| employment_years | Reported years of experience in the livelihood. |
| loan_intent | Broad category mapped from the requested loan purpose: EDUCATION, VENTURE or PERSONAL. |
| prior_default_file | Y, N or UNKNOWN, mapped from previous-loan and missed-payment answers. |

The backend also validates financial inputs: monthly income must be positive; monthly expenses must be present, finite and non-negative; expenses cannot exceed income; and requested loan amount must be greater than zero.

**Not every questionnaire field is an ML input.** Occupation, income source, utility-payment answers, savings, bank-account activity and other self-reported answers are stored as application context and may contribute to rule-based profile indicators. They do not directly enter the five-feature model probability calculation in the current implementation.

### Ensemble models and training

The deployed model bundle contains three classifiers:

- Logistic Regression
- Random Forest
- XGBoost

The training script builds numeric and categorical preprocessing pipelines, creates a stratified train/test split, generates out-of-fold predictions and optimises non-zero ensemble weights using the training data. The serialized bundle contains the fitted models, expected feature-column order, ensemble weights, evaluation metrics and model metadata.

The training script masks the prior-default feature as UNKNOWN for 15% of training rows. The categorical encoder is configured to handle unseen categories. Form-to-feature scenario checks include applicants with no previous loan history and applicants who prefer not to disclose previous loan history.

This masking helps the model process an unknown prior-default category. It does not establish that the model is calibrated for applicants who withhold credit history, and it does not make UNKNOWN evidence of default.

### Interpreting the output

- **Default probability** – the ensemble estimate for the five mapped inputs, expressed as a percentage.
- **CreditLens score** – a prototype presentation index calculated as round(900 - 600 × probability), with probability between 0 and 1.
- **Risk category** – demonstration bands: below 15% is Low Risk; 15% to below 35% is Moderate Risk; 35% or above is High Risk.
- **Positive and risk factors** – rule-based messages calculated from selected self-reported form values. They are not formal model explanations, causal findings or underwriting conclusions.
- **Model information** – model version and held-out test-set metadata stored in the model bundle.

The score is **not** an official credit-bureau score. The probability and risk thresholds are experimental and have not been validated for NBCFDC beneficiaries.

---

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, JavaScript, Tailwind CSS 4, React Router, Lucide React |
| Authentication and data | Supabase Auth, Supabase Database, Supabase Storage |
| Backend API | Python, FastAPI, Uvicorn, HTTPX, python-dotenv |
| Machine learning | scikit-learn, XGBoost, pandas, NumPy, joblib |
| Model analysis | ROC/PR and confusion-matrix evaluation, calibration and risk-category analysis, permutation importance, SHAP and LIME options |

---

## Repository structure

```text
AIML-CREDIT-SCORING/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AccountActions.jsx
│   │   │   ├── AdminRoute.jsx
│   │   │   └── ProtectedRoute.jsx
│   │   ├── data/
│   │   │   └── indiaLocations.json
│   │   ├── lib/
│   │   │   └── supabase.js
│   │   ├── pages/
│   │   │   ├── AdminLogin.jsx
│   │   │   ├── AdminReview.jsx
│   │   │   ├── Application.jsx
│   │   │   ├── Assessment.jsx
│   │   │   ├── Auth.jsx
│   │   │   ├── DocumentUpload.jsx
│   │   │   ├── LendingOptions.jsx
│   │   │   ├── ManageDocuments.jsx
│   │   │   ├── MyApplications.jsx
│   │   │   ├── PortalSelect.jsx
│   │   │   ├── Profile.jsx
│   │   │   └── Review.jsx
│   │   ├── services/
│   │   │   ├── api.js
│   │   │   └── savedAccounts.js
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── index.css
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── backend/
│   ├── 02_deployed_model_training_final.py
│   ├── creditlens_model.joblib
│   ├── main.py
│   ├── requirements.txt
│   └── README.md
├── .gitignore
└── README.md
```

---

## Getting started locally

### Prerequisites

- Node.js and npm
- Python
- A configured Supabase project
- The model bundle at backend/creditlens_model.joblib (included in this repository)

### 1. Configure Supabase

The frontend and backend use the same Supabase project.

Create frontend/.env.local:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
VITE_API_BASE_URL=http://127.0.0.1:8000
```

Create backend/.env:

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=YOUR_BACKEND_ONLY_SECRET_KEY
FRONTEND_URL=
```

SUPABASE_SECRET_KEY is used by the backend to persist assessment results. The backend also accepts the legacy SUPABASE_SERVICE_ROLE_KEY variable. **Never put the secret/service-role key in frontend/.env.local, expose it through a VITE_ variable or commit either .env file.**

The Supabase project must contain the database objects and access policies expected by the application:

- profiles
- applications (including the form_data JSON field)
- document_submissions
- assessment_results (with one result per application_id for the backend upsert)
- lending_applications (one saved lender-route choice per application)
- the is_document_reviewer() database function used to authorise document reviewers
- the applicant-documents Storage bucket and its access policies

Configure the required columns, Row Level Security (RLS) policies, reviewer function and Storage policies in Supabase. These hosted Supabase objects are not provisioned automatically by running the React or FastAPI applications. Ensure the policies enforce applicant ownership, reviewer access and the post-approval document lock.

### 2. Start the FastAPI backend

Open a terminal at the repository root.

**Windows PowerShell:**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

If python is not recognised, try py in its place. Keep this terminal running.

Check the API:

- Health: http://127.0.0.1:8000/health
- Interactive API docs: http://127.0.0.1:8000/docs
- Root status: http://127.0.0.1:8000/

The backend loads backend/creditlens_model.joblib at startup. scikit-learn and XGBoost versions are pinned in backend/requirements.txt to match the model bundle's serialization environment.

### 3. Start the React frontend

Open a **second terminal** at the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173). Keep both terminals running while using the application.

### 4. Build and lint the frontend

From frontend/:

```bash
npm run lint
npm run build
```

---

## API reference

The frontend obtains the signed-in user's Supabase access token and sends the application ID to the backend. The backend retrieves saved form_data from Supabase after checking user identity, application ownership and approval status; the browser does not send arbitrary form data directly to the prediction endpoint.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | / | Basic API status and documentation path |
| GET | /health | Model load status, Supabase configuration flags, model version and stored held-out ROC-AUC metric |
| POST | /predict | Authenticated assessment for an owned, approved application |

### POST /predict

**Headers**

```http
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
Content-Type: application/json
```

**Request body**

```json
{
  "applicationId": "<APPLICATION_UUID>"
}
```

The backend:

1. Verifies the Supabase access token.
2. Looks up the application using both its ID and the authenticated user's ID.
3. Rejects the request unless the application status is approved.
4. Reads the stored form_data and validates the financial/model inputs.
5. Builds the five model features and runs the weighted ensemble.
6. Saves the assessment to assessment_results and returns the result.

The response includes assessmentId, applicationId, creditScore, maxScore, riskCategory, defaultProbability, positiveFactors, riskFactors, modelInfo and a prototype-use disclaimer.

---

## Document verification

The document workflow uses the applicant-documents Supabase Storage bucket and the document_submissions table.

The four base required document categories are:

- PAN Card (or Form 60 where accepted by the selected lender)
- Identity and address proof
- Income eligibility proof
- Six-month bank / Jan-Dhan account statement

Additional requirements are conditional:

- A current active-loan statement is required when the applicant reports an active loan.
- Previous-loan history and repayment documents are required when the applicant reports having taken a previous loan.

Optional supporting material includes an additional ration/AAY/BPL card copy, a land/property record and other livelihood/income supporting records. CreditLens accepts PDF, JPEG and PNG uploads up to 5 MB per file. Reviewers can mark documents as verified, rejected, re-upload required or on hold, with notes.

After approval, the applicant-facing document-management page is read-only and the upload component rechecks the current application status before allowing upload actions. Supabase Storage and database policies should enforce the same restrictions; frontend checks are not a replacement for correctly configured RLS and Storage policies.

---

## NBCFDC lender pathway explorer

The lender pathway page is available for an application after it has been approved and an assessment result has been saved. It currently supports:

- NBCFDC / PM-SURAJ information route
- Direct selection from the configured NBCFDC partner-bank directory
- A rule-based recommended-bank shortlist using the selected programme and applicant state
- A configured NBFC-MFI information route for its listed coverage

The programme options include the NBCFDC Concessional Scheme and VISVAS. The partner-bank directory records programme participation and geographic coverage; the recommendation logic prioritises a matching Regional Rural Bank for the applicant's state and otherwise presents Pan-India public-sector partners.

This is a programme-and-location match, **not** an ML lender-approval prediction. The public directory does not supply comparable bank-specific approval thresholds or approval-rate data. The applicant must provide consent before a route/lender choice is saved. The prototype does not send the applicant's assessment or documents to a lender.

Official information links used in the application:

- [NBCFDC – How to Apply](https://nbcfdc.gov.in/nbcfdc/web/howapply)
- [NBCFDC – Channel Partner Banks](https://nbcfdc.gov.in/nbcfdc/web/bank)
- [PM-SURAJ Portal](https://pmsuraj.dosje.gov.in/)

Partner information and programme availability can change. Verify current details with NBCFDC and the institution before relying on them.

---

## Model training and reproducibility

The training script is backend/02_deployed_model_training_final.py. It is designed to run top-to-bottom in Google Colab and expects the public Kaggle dataset laotse/credit-risk-dataset (credit_risk_dataset.csv). The script also searches common local paths for the CSV.

The training workflow:

1. Loads the CSV, removes duplicate rows and applies the script's data-cleaning rules.
2. Builds the same five model features used by backend/main.py.
3. Creates a stratified 80/20 train/test split.
4. Masks the prior-default feature as UNKNOWN for 15% of training rows.
5. Trains Logistic Regression, Random Forest and XGBoost pipelines with numeric preprocessing and one-hot encoding for categorical features.
6. Uses stratified five-fold out-of-fold predictions to optimise non-zero ensemble weights.
7. Evaluates the ensemble and writes model-analysis outputs, scenario test cases and metadata.
8. Saves creditlens_model.joblib in creditlens_deployed_outputs/ and packages the outputs as creditlens_deployed_outputs.zip.

The training script pins scikit-learn 1.6.1 and XGBoost 3.1.3 to match backend/requirements.txt. It can produce ROC/PR, confusion-matrix, calibration, risk-category and permutation-importance outputs; SHAP and LIME analysis are enabled by the script configuration.

### Training output

The generated creditlens_deployed_outputs.zip contains the model bundle and supporting outputs such as metrics, plots, scenario predictions and summary.json. To replace the deployed model, copy the generated creditlens_model.joblib into backend/creditlens_model.joblib using a bundle created with the pinned dependency versions.

The training script includes 11 form-to-feature scenarios (C1–C11), including no prior loan history and previous loan history not disclosed. These checks confirm feature mapping and bundle inference; they are not a substitute for an independent validation study.

---

## Limitations and responsible use

- The source dataset is a general consumer-credit dataset, not a representative sample of NBCFDC beneficiaries or any specific lending programme.
- Held-out Kaggle metrics measure performance on that dataset's test split only. They do not establish performance, fairness, calibration or suitability for real beneficiary applications.
- The missedPayments response is only a rough proxy for the dataset's prior-default field; the underlying concepts are not equivalent.
- Randomly masking some training prior-default values as UNKNOWN helps the model process an unknown category, but it does not prove calibration for applicants who deliberately withhold credit history.
- Most application fields are not direct model inputs. Some are used for contextual display and rule-based indicators.
- The score and risk bands are prototype presentation rules, not official credit-bureau outputs or approved lending thresholds.
- The lender shortlist is rule-based and uses configured public programme/location information; it does not know bank underwriting rules or approval probabilities.
- Supabase schema, RLS policies, Storage policies and reviewer authorisation must be configured correctly. Do not deploy using permissive development policies.

Use the platform for learning, demonstration and workflow exploration only. Do not use its predictions to make real lending decisions.

---

## Future work

- Add version-controlled Supabase schema and policy migrations so database setup is reproducible.
- Add automated frontend, API and end-to-end tests for authentication, document review, ownership checks, financial validation and assessment persistence.
- Evaluate calibration, subgroup behaviour and predictive performance using appropriately consented, representative beneficiary data before considering any real-world application.
- Strengthen privacy, security, audit logging, monitoring and model governance before deployment beyond a controlled prototype.

---

## Author

**Yash Mittal**  
GitHub: [@yashmittal7](https://github.com/yashmittal7)

---

<p align="center">
  <strong>CreditLens</strong><br />
  <em>Exploring responsible, explainable and beneficiary-focused credit assessment.</em>
</p>
