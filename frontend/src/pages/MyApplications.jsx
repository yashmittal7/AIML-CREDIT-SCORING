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
                                <button
                                  type="button"
                                  onClick={() => toggleAssessment(application.id)}
                                  className="rounded-lg border border-blue-400/20 bg-blue-500/10 px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-500/15"
                                >
                                  {isAssessmentVisible ? 'Hide full assessment' : 'View full assessment'}
                                </button>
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
                          <Assessment result={assessmentResult} />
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
