import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  FileText,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  Wallet,
} from 'lucide-react'

import { supabase } from '../lib/supabase'
import { getCreditAssessment } from '../services/api'
import Assessment from './Assessment'

const DOCUMENT_LABELS = {
  pan_card: 'PAN Card',
  identity_address_proof: 'Identity / Address Proof',
  income_proof: 'Income Proof',
  bank_statement: 'Bank Statement',
  loan_statement: 'Existing Loan Statement',
  current_loan_statement: 'Current Loan Statement',
  previous_loan_statement: 'Previous / Repaid Loan Statement',
  business_proof: 'Business Proof',
  other: 'Other Document',
}

function formatLabel(value) {
  return String(value || 'unknown')
    .replace(/_/g, ' ')
    .replace(/^./, (letter) => letter.toUpperCase())
}

function formatDate(value) {
  if (!value) return 'Not available'

  return new Date(value).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function statusClass(status) {
  const styles = {
    submitted: 'border-blue-400/20 bg-blue-400/10 text-blue-300',
    pending: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
    under_review: 'border-cyan-400/20 bg-cyan-400/10 text-cyan-300',
    verified: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
    approved: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
    rejected: 'border-red-400/20 bg-red-400/10 text-red-300',
    reupload_required: 'border-orange-400/20 bg-orange-400/10 text-orange-300',
    on_hold: 'border-purple-400/20 bg-purple-400/10 text-purple-300',
    assessed: 'border-indigo-400/20 bg-indigo-400/10 text-indigo-300',
    completed: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
    withdrawn: 'border-slate-400/20 bg-slate-400/10 text-slate-300',
    low_risk: 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300',
    moderate_risk: 'border-amber-400/20 bg-amber-400/10 text-amber-300',
    high_risk: 'border-red-400/20 bg-red-400/10 text-red-300',
  }

  if (status === 'high_risk') return 'cl-status-high-risk border-red-400/20 bg-red-400/10 text-red-300'
  return styles[status] || 'border-slate-400/20 bg-slate-400/10 text-slate-300'
}

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusClass(status)}`}>
      {formatLabel(status)}
    </span>
  )
}

function toAssessmentResult(row) {
  if (!row) return null

  return {
    assessmentId: row.id,
    applicationId: row.application_id,
    createdAt: row.created_at,
    creditScore: row.credit_score,
    maxScore: row.max_score,
    riskCategory: row.risk_category,
    defaultProbability: Number(row.default_probability),
    positiveFactors: row.positive_factors || [],
    riskFactors: row.risk_factors || [],
    modelInfo: row.model_info || {},
    disclaimer: row.disclaimer || '',
  }
}


function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function reportValue(value) {
  if (value === null || value === undefined || value === '') return 'Not provided'
  if (value === 'yes') return 'Yes'
  if (value === 'no') return 'No'
  return formatLabel(value)
}

function formatReportMoney(value) {
  if (value === null || value === undefined || value === '') return 'Not provided'
  const amount = Number(String(value).replace(/[₹,\s]/g, ''))
  if (!Number.isFinite(amount)) return String(value)
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)
}

function maskAccountNumber(value) {
  const raw = String(value || '').trim()
  if (!raw) return 'Not provided'
  const compact = raw.replace(/\s/g, '')
  if (compact.length <= 4) return `••••${compact}`
  return `••••••••${compact.slice(-4)}`
}

function reportTable(rows) {
  return rows.map(([label, value]) => `
    <tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>
  `).join('')
}

function openCreditAssessmentReport(application) {
  const assessment = application.assessment
  if (!assessment) return false

  const form = application.form_data || {}
  const documents = application.documents || []
  const score = Number(assessment.credit_score)
  const maxScore = Number(assessment.max_score) || 900
  const defaultProbability = Number(assessment.default_probability)
  const modelInfo = assessment.model_info || {}
  const reportReference = `CL-CAR-${String(application.id).slice(0, 8).toUpperCase()}`
  const generatedAt = new Date().toLocaleString('en-IN', {
    dateStyle: 'long',
    timeStyle: 'short',
  })

  const personalRows = [
    ['Applicant name', form.fullName],
    ['Email address', application.applicantEmail],
    ['Mobile number', form.mobileNumber],
    ['Age', form.age],
    ['Gender', form.gender],
    ['State', form.state],
    ['District', form.district],
    ['Occupation / work category', form.occupation || form.livelihoodType],
    ['Livelihood / activity', form.livelihoodType],
    ['Bank account number', maskAccountNumber(form.bankAccount || form.bankAccountNumber || form.accountNumber)],
  ]

  const financialRows = [
    ['Monthly household income', formatReportMoney(form.monthlyIncome || form.businessIncome)],
    ['Monthly household expenses', formatReportMoney(form.monthlyExpenses)],
    ['Monthly savings', formatReportMoney(form.savings)],
    ['Income source', reportValue(form.incomeSource)],
    ['Income stability', reportValue(form.incomeStability)],
    ['Number of dependents', reportValue(form.dependents)],
  ]

  const loanRows = [
    ['Requested loan amount', formatReportMoney(form.loanAmount)],
    ['Loan purpose', reportValue(form.loanPurpose)],
    ['Proposed activity', reportValue(form.proposedActivity)],
    ['Existing active loan', reportValue(form.hasActiveLoan)],
    ['Previously repaid loans', reportValue(form.hasRepaidPreviousLoans)],
    ['Outstanding loan amount', formatReportMoney(form.outstandingDebt)],
    ['Repayment behaviour', reportValue(form.repaymentBehaviour)],
    ['Missed payments', reportValue(form.missedPayments)],
    ['Current overdue', reportValue(form.currentOverdue)],
  ]

  const documentsHtml = documents.length
    ? documents.map((doc, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHtml(DOCUMENT_LABELS[doc.document_type] || formatLabel(doc.document_type))}</td>
          <td>${escapeHtml(doc.original_filename || 'File name unavailable')}</td>
          <td>${escapeHtml(formatDate(doc.created_at))}</td>
          <td><span class="status">${escapeHtml(formatLabel(doc.verification_status || 'pending'))}</span></td>
        </tr>
      `).join('')
    : '<tr><td colspan="5">No document submission records were found for this application.</td></tr>'

  const factorList = (items) => Array.isArray(items) && items.length
    ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : '<p class="muted">No factors were returned by the model.</p>'

  const reportHtml = `<!doctype html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>CreditLens Alternative Credit Assessment Report</title>
    <style>
      @page { size: A4; margin: 15mm; }
      * { box-sizing: border-box; }
      body { margin: 0; color: #172033; font-family: Arial, Helvetica, sans-serif; font-size: 10.5px; line-height: 1.45; }
      .top { border-bottom: 3px solid #173f76; padding-bottom: 14px; margin-bottom: 18px; }
      .brand { color: #173f76; font-weight: 800; font-size: 17px; letter-spacing: .3px; }
      .tagline { color: #52637b; font-size: 9px; margin-top: 3px; }
      h1 { font-size: 21px; margin: 17px 0 5px; color: #102b50; }
      .subtitle { color: #5c6879; font-size: 10px; }
      .meta { display: flex; justify-content: space-between; gap: 20px; margin-top: 13px; color: #52637b; font-size: 9px; }
      .score-panel { display: flex; gap: 15px; align-items: center; border: 1px solid #cbd8e8; background: #f3f7fc; padding: 14px; border-radius: 8px; margin: 16px 0; }
      .score { min-width: 105px; color: #173f76; font-size: 29px; font-weight: 800; }
      .score small { display: block; font-size: 9px; font-weight: 500; color: #64748b; }
      .score-detail { flex: 1; }
      .score-detail strong { color: #172033; }
      .notice { border-left: 4px solid #c47b12; background: #fff8e8; padding: 10px 12px; margin: 14px 0; color: #62420d; font-size: 9px; }
      h2 { color: #173f76; font-size: 12px; margin: 20px 0 7px; padding-bottom: 5px; border-bottom: 1px solid #dce3ec; text-transform: uppercase; letter-spacing: .45px; }
      table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; page-break-inside: auto; }
      tr { page-break-inside: avoid; page-break-after: auto; }
      th, td { text-align: left; padding: 6px 8px; border: 1px solid #e0e6ee; vertical-align: top; }
      th { width: 34%; color: #48566b; background: #f6f8fb; font-weight: 600; }
      td { overflow-wrap: anywhere; }
      .docs th { width: auto; }
      .status { display: inline-block; border-radius: 20px; background: #eef2f7; padding: 2px 7px; font-size: 8px; }
      .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
      ul { margin: 7px 0 13px; padding-left: 17px; }
      li { margin: 4px 0; }
      .muted { color: #64748b; }
      .footer { margin-top: 22px; padding-top: 9px; border-top: 1px solid #dce3ec; font-size: 8px; color: #657286; }
      .print-hint { margin: 12px 0; color: #52637b; font-size: 9px; }
      @media screen { body { max-width: 850px; margin: 24px auto; padding: 0 26px 32px; } }
      @media print { .print-hint { display: none; } }
    </style>
  </head>
  <body>
    <header class="top">
      <div class="brand">BENEFICIARY CREDIT SCORING</div>
      <div class="tagline">Income Verification Layer for Direct Digital Lending</div>
      <h1>Alternative Credit Assessment Report</h1>
      <div class="subtitle">Applicant profile, model-generated assessment and document verification register</div>
      <div class="meta"><span>Report reference: <strong>${escapeHtml(reportReference)}</strong></span><span>Generated: ${escapeHtml(generatedAt)}</span></div>
    </header>

    <section class="score-panel">
      <div class="score">${Number.isFinite(score) ? escapeHtml(score) : 'N/A'}<small>CreditLens score / ${escapeHtml(maxScore)}</small></div>
      <div class="score-detail">
        <div><strong>Risk category:</strong> ${escapeHtml(assessment.risk_category || 'Not available')}</div>
        <div><strong>Estimated default probability:</strong> ${Number.isFinite(defaultProbability) ? `${escapeHtml(defaultProbability.toFixed(1))}%` : 'Not available'}</div>
        <div><strong>Assessment generated:</strong> ${escapeHtml(formatDate(assessment.created_at))}</div>
        <div><strong>Model version:</strong> ${escapeHtml(modelInfo.version || 'Not available')}</div>
      </div>
    </section>

    <div class="notice"><strong>Important classification:</strong> This is a CreditLens experimental alternative-data assessment. It is NOT a TransUnion CIBIL score, NOT a credit bureau report, and NOT a loan sanction or eligibility decision. The underlying model was trained on a general Kaggle consumer-loan dataset and has not been validated on NBCFDC beneficiary records. A lender may independently decide whether to consider this report as supplementary information.</div>

    <h2>1. Applicant and application details</h2>
    <table>${reportTable([
      ['Application reference', application.id],
      ['Applicant name', form.fullName],
      ['Email address', application.applicantEmail],
      ['Mobile number', form.mobileNumber],
      ['Age', form.age],
      ['Gender', form.gender],
      ['State', form.state],
      ['District', form.district],
      ['Occupation / work category', form.occupation || form.livelihoodType],
      ['Livelihood / activity', form.livelihoodType],
      ['Bank account number (masked)', maskAccountNumber(form.bankAccount || form.bankAccountNumber || form.accountNumber)],
      ['Application status', formatLabel(application.status)],
      ['Application submitted', formatDate(application.created_at)],
    ])}</table>

    <h2>2. Household and financial profile</h2>
    <table>${reportTable(financialRows)}</table>

    <h2>3. Loan and repayment profile</h2>
    <table>${reportTable(loanRows)}</table>

    <h2>4. Model assessment indicators</h2>
    <div class="two">
      <div><strong>Positive profile indicators</strong>${factorList(assessment.positive_factors)}</div>
      <div><strong>Factors requiring attention</strong>${factorList(assessment.risk_factors)}</div>
    </div>

    <h2>5. Document submission and verification register</h2>
    <table class="docs">
      <thead><tr><th>#</th><th>Document type</th><th>File name</th><th>Uploaded on</th><th>Verification status</th></tr></thead>
      <tbody>${documentsHtml}</tbody>
    </table>
    <p class="muted">This register lists document submissions and their recorded verification status. The underlying document files are not embedded in this report. They must be shared separately through a secure, authorized lender channel where required.</p>

    <h2>6. Methodology and limitations</h2>
    <p>${escapeHtml(assessment.disclaimer || 'This is an experimental model output based on application information supplied by the applicant.')}</p>
    <p>This score is generated from CreditLens model inputs and is not drawn from a credit bureau database. It does not represent repayment history collected across banks, NBFCs or credit card issuers. It must not be described or submitted as an official CIBIL / CIC score.</p>
    <p>The receiving institution must independently perform KYC, verify source documents, obtain any required credit bureau information through its authorized channels, assess repayment capacity and make its own lending decision.</p>

    <div class="footer">
      Generated electronically by CreditLens · ${escapeHtml(reportReference)}<br />
      Confidential applicant information. Share only with the applicant's authorization and through a secure channel. This report is a prototype assessment summary and is not an official credit information report.
    </div>
    <p class="print-hint">To save this report as a PDF, choose “Save as PDF” in your browser's print dialog.</p>
    <script>window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 450); });</script>
  </body>
  </html>`

  const reportWindow = window.open('', '_blank')
  if (!reportWindow) return false
  reportWindow.document.open()
  reportWindow.document.write(reportHtml)
  reportWindow.document.close()
  return true
}

function MyApplications() {
  const navigate = useNavigate()

  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [assessmentLoadingId, setAssessmentLoadingId] = useState('')
  const [expandedIds, setExpandedIds] = useState({})
  const [showAssessmentIds, setShowAssessmentIds] = useState({})

  const loadApplications = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)

    setError('')

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError) throw userError

      if (!user) {
        navigate('/auth', { replace: true })
        return
      }

      const { data: applicationRows, error: applicationError } =
        await supabase
          .from('applications')
          .select('id, form_data, status, created_at, updated_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })

      if (applicationError) throw applicationError

      if (!applicationRows || applicationRows.length === 0) {
        setApplications([])
        return
      }

      const applicationIds = applicationRows.map((application) => application.id)

      const [documentsResult, assessmentsResult] = await Promise.all([
        supabase
          .from('document_submissions')
          .select('id, application_id, document_type, original_filename, verification_status, reviewer_notes, created_at, reviewed_at')
          .in('application_id', applicationIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('assessment_results')
          .select('id, application_id, credit_score, max_score, risk_category, default_probability, positive_factors, risk_factors, model_info, disclaimer, created_at')
          .in('application_id', applicationIds)
          .order('created_at', { ascending: false }),
      ])

      if (documentsResult.error) throw documentsResult.error
      if (assessmentsResult.error) throw assessmentsResult.error

      const documentsByApplication = {}
      const assessmentsByApplication = {}

      ;(documentsResult.data || []).forEach((document) => {
        if (!documentsByApplication[document.application_id]) {
          documentsByApplication[document.application_id] = []
        }
        documentsByApplication[document.application_id].push(document)
      })

      ;(assessmentsResult.data || []).forEach((assessment) => {
        if (!assessmentsByApplication[assessment.application_id]) {
          assessmentsByApplication[assessment.application_id] = assessment
        }
      })

      setApplications(
        applicationRows.map((application) => ({
          ...application,
          applicantEmail: user.email || '',
          documents: documentsByApplication[application.id] || [],
          assessment: assessmentsByApplication[application.id] || null,
        }))
      )
    } catch (err) {
      setError(err.message || 'Unable to load your applications.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [navigate])

  useEffect(() => {
    loadApplications()
  }, [loadApplications])

  async function handleGenerateAssessment(application) {
    setError('')
    setSuccess('')
    setAssessmentLoadingId(application.id)

    try {
      if (application.status !== 'approved') {
        throw new Error('Your credit assessment becomes available after your application is approved.')
      }

      await getCreditAssessment(application.id)
      await loadApplications(true)
      setShowAssessmentIds((previous) => ({
        ...previous,
        [application.id]: true,
      }))
      setSuccess('Your credit assessment has been saved successfully.')
    } catch (err) {
      setError(err.message || 'Unable to generate your credit assessment.')
    } finally {
      setAssessmentLoadingId('')
    }
  }

  function toggleExpanded(applicationId) {
    setExpandedIds((previous) => ({
      ...previous,
      [applicationId]: !previous[applicationId],
    }))
  }

  function toggleAssessment(applicationId) {
    setShowAssessmentIds((previous) => ({
      ...previous,
      [applicationId]: !previous[applicationId],
    }))
  }

  const totalApplications = applications.length
  const inReviewCount = applications.filter((application) =>
    ['submitted', 'under_review', 'on_hold', 'reupload_required'].includes(application.status)
  ).length
  const approvedCount = applications.filter((application) => application.status === 'approved').length

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <LoaderCircle className="mr-3 h-5 w-5 animate-spin text-blue-400" />
        Loading your applications...
      </div>
    )
  }

  return (
    <div className="cl-my-applications min-h-screen bg-[#070D1A] px-5 py-8 text-white sm:py-10">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to dashboard
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadApplications(true)}
              disabled={refreshing}
              className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/5 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh status
            </button>
            <button
              type="button"
              onClick={() => navigate('/application')}
              className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" />
              New application
            </button>
          </div>
        </div>

        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">
            Applicant Portal
          </p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">My Applications</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">
            Track each loan application, document verification decision and available credit assessment in one place.
          </p>
        </div>

        {error && (
          <div className="mb-5 flex gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {success && (
          <div className="mb-5 flex gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <p>{success}</p>
          </div>
        )}

        <div className="mb-8 grid gap-4 sm:grid-cols-3">
          <SummaryCard icon={<FileText className="h-5 w-5" />} label="Total applications" value={totalApplications} />
          <SummaryCard icon={<Clock3 className="h-5 w-5" />} label="Awaiting decision" value={inReviewCount} />
          <SummaryCard icon={<ShieldCheck className="h-5 w-5" />} label="Approved" value={approvedCount} />
        </div>

        {applications.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-slate-900/60 px-6 py-16 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-300">
              <FileText className="h-7 w-7" />
            </div>
            <h2 className="mt-5 text-xl font-semibold">No saved applications yet</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-400">
              When you submit a loan application, it will appear here. You can return later to check document verification, reviewer comments and your credit assessment.
            </p>
            <button
              type="button"
              onClick={() => navigate('/application')}
              className="mt-7 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold hover:bg-blue-500"
            >
              <Plus className="h-4 w-4" />
              Start an application
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {applications.map((application, index) => {
              const formData = application.form_data || {}
              const isExpanded = Boolean(expandedIds[application.id])
              const assessmentResult = toAssessmentResult(application.assessment)
              const isAssessmentVisible = Boolean(showAssessmentIds[application.id])
              const isGenerating = assessmentLoadingId === application.id

              return (
                <section key={application.id} className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(application.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-4 p-5 text-left transition hover:bg-white/[0.03] sm:p-6"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-semibold uppercase tracking-widest text-blue-400">
                          Application {applications.length - index}
                        </span>
                        <StatusBadge status={application.status} />
                      </div>
                      <h2 className="mt-3 truncate text-lg font-semibold">
                        {formData.loanPurpose ? formatLabel(formData.loanPurpose) : 'Loan Application'}
                      </h2>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-3.5 w-3.5" />
                          Submitted {formatDate(application.created_at)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Wallet className="h-3.5 w-3.5" />
                          Loan amount: {formData.loanAmount ? `₹${formData.loanAmount}` : 'Not provided'}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-[11px] text-slate-600">
                        Application ID: {application.id}
                      </p>
                    </div>
                    <span className="flex items-center gap-2 text-xs font-medium text-slate-400">
                      {isExpanded ? 'Hide details' : 'View details'}
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 px-5 py-3 sm:px-6">
                    <p className="text-xs text-slate-500">
                      Need to correct a document or respond to a re-upload request?
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/my-applications/${application.id}/documents`)}
                        disabled={application.status === 'approved'}
                        className="inline-flex items-center gap-2 rounded-lg border border-blue-400/20 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/15 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {application.status === 'approved' ? 'Documents locked after approval' : 'Manage / re-upload documents'}
                      </button>
                      {application.assessment && (
                        <button
                          type="button"
                          onClick={() => navigate(`/lending-options/${application.id}`)}
                          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500"
                        >
                          Explore Lending Options
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-white/10 p-5 sm:p-6">
                      <div className="grid gap-6 lg:grid-cols-2">
                        <div>
                          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                            <FileText className="h-4 w-4 text-blue-300" />
                            Document verification
                          </h3>

                          {application.documents.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-white/10 p-4 text-sm text-slate-500">
                              No documents are linked to this application yet.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {application.documents.map((document) => (
                                <div key={document.id} className="rounded-xl border border-white/10 bg-slate-950/60 p-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-sm font-medium text-slate-200">
                                        {DOCUMENT_LABELS[document.document_type] || formatLabel(document.document_type)}
                                      </p>
                                      <p className="mt-1 break-all text-xs text-slate-500">
                                        {document.original_filename}
                                      </p>
                                    </div>
                                    <StatusBadge status={document.verification_status} />
                                  </div>
                                  {document.reviewer_notes && (
                                    <div className="mt-3 rounded-lg border border-white/5 bg-white/[0.03] p-3">
                                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                        Reviewer note
                                      </p>
                                      <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                                        {document.reviewer_notes}
                                      </p>
                                    </div>
                                  )}
                                  <p className="mt-2 text-[11px] text-slate-600">
                                    Uploaded {formatDate(document.created_at)}
                                    {document.reviewed_at ? ` · Reviewed ${formatDate(document.reviewed_at)}` : ''}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                            <ShieldCheck className="h-4 w-4 text-blue-300" />
                            Application update
                          </h3>
                          <div className="rounded-xl border border-white/10 bg-slate-950/60 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <span className="text-sm text-slate-400">Current application status</span>
                              <StatusBadge status={application.status} />
                            </div>
                            <p className="mt-3 text-sm leading-6 text-slate-400">
                              {application.status === 'approved'
                                ? 'Your application has been approved for the prototype credit assessment.'
                                : application.status === 'rejected'
                                  ? 'Your application has been rejected. Review the document notes, if any, for the reason provided.'
                                  : application.status === 'reupload_required'
                                    ? 'Please review the document notes and contact the administrator or follow the re-upload instructions provided.'
                                    : application.status === 'on_hold'
                                      ? 'Your application is currently on hold pending further review.'
                                      : 'Your application is in the review process. Refresh this page later to see the latest update.'}
                            </p>
                            <p className="mt-3 text-xs text-slate-600">
                              Last updated: {formatDate(application.updated_at)}
                            </p>
                          </div>

                          <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/60 p-4">
                            <h4 className="text-sm font-semibold">Credit assessment</h4>
                            {application.status !== 'approved' ? (
                              <p className="mt-2 text-sm leading-6 text-slate-400">
                                Your ML assessment is locked until the administrator approves your application.
                              </p>
                            ) : assessmentResult ? (
                              <div className="mt-3 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div>
                                    <p className="text-xs text-slate-500">Alternative credit score</p>
                                    <p className="mt-1 text-3xl font-bold text-white">
                                      {assessmentResult.creditScore} <span className="text-sm font-normal text-slate-500">/ {assessmentResult.maxScore}</span>
                                    </p>
                                  </div>
                                  <StatusBadge status={assessmentResult.riskCategory.toLowerCase().replace(/ /g, '_')} />
                                </div>
                                <p className="text-sm text-slate-400">
                                  Estimated default probability: <strong className="text-slate-200">{assessmentResult.defaultProbability.toFixed(1)}%</strong>
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleAssessment(application.id)}
                                    className="rounded-lg border border-blue-400/20 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-500/15"
                                  >
                                    {isAssessmentVisible ? 'Hide full assessment' : 'View full assessment'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const opened = openCreditAssessmentReport(application)
                                      if (!opened) setError('Your browser blocked the report window. Allow pop-ups for this local site and try again.')
                                    }}
                                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15"
                                  >
                                    <FileText className="h-3.5 w-3.5" />
                                    Generate report / Save PDF
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className="mt-2 text-sm leading-6 text-slate-400">
                                  Your application is approved. Generate your saved ML assessment to view your score and risk factors.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => handleGenerateAssessment(application)}
                                  disabled={isGenerating}
                                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isGenerating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                                  {isGenerating ? 'Generating assessment...' : 'Generate credit assessment'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {assessmentResult && isAssessmentVisible && application.status === 'approved' && (
                        <div className="cl-assessment-shell mt-6 rounded-2xl bg-slate-100 p-3 sm:p-5">
                          <Assessment result={assessmentResult} applicationId={application.id} />
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}

        <p className="mt-8 text-center text-xs leading-5 text-slate-600">
          CreditLens is an experimental assessment prototype. Its ML score is not an official NBCFDC lending decision or a validated credit-bureau score.
        </p>
      </div>
    </div>
  )
}

function SummaryCard({ icon, label, value }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
      <div className="flex items-center justify-between text-slate-400">
        <span className="text-sm">{label}</span>
        {icon}
      </div>
      <p className="mt-4 text-3xl font-bold tabular-nums">{value}</p>
    </div>
  )
}

export default MyApplications
