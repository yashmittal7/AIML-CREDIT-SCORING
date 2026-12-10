
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ShieldCheck,
  FileText,
  UserRound,
  Phone,
  Calendar,
  RefreshCw,
  LogOut,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
  ExternalLink,
  LoaderCircle,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

const BASE_REQUIRED_DOCUMENTS = [
  'pan_card',
  'identity_address_proof',
  'income_proof',
  'bank_statement',
]

const DOCUMENT_LABELS = {
  pan_card: 'PAN Card / Form 60',
  identity_address_proof: 'Identity and Address Proof',
  income_proof: 'Income Eligibility Proof',
  bank_statement: 'Six-Month Bank / Jan-Dhan Statement',
  loan_statement: 'Existing Loan Statement (legacy)',
  current_loan_statement: 'Current Active-Loan Statement',
  previous_loan_statement: 'Previous Loan History & Repayment Documents',
  ration_card: 'Ration / AAY / BPL Card (Optional)',
  land_record: 'Land / Property Record (Optional)',
  business_proof: 'Business Proof (Optional)',
  other: 'Additional Income / Livelihood Supporting Record (Optional)',
}

function isAffirmative(value) {
  return value === true || ['yes', 'true', '1', 'y'].includes(String(value ?? '').trim().toLowerCase())
}

function hasTakenPreviousLoan(formData = {}) {
  const previousLoanAnswer =
    formData.hasPreviousLoan ?? formData.has_previous_loan

  // Prefer the explicit previous-loan answer. Fall back to the repayment
  // answer only for older application records that did not store that field.
  if (
    previousLoanAnswer !== undefined &&
    previousLoanAnswer !== null &&
    String(previousLoanAnswer).trim() !== ''
  ) {
    return isAffirmative(previousLoanAnswer)
  }

  return isAffirmative(
    formData.hasRepaidPreviousLoans ?? formData.has_repaid_previous_loans
  )
}

function getRequiredDocuments(formData = {}) {
  const required = [...BASE_REQUIRED_DOCUMENTS]

  if (isAffirmative(formData.hasActiveLoan ?? formData.has_active_loan)) {
    required.push('current_loan_statement')
  }

  // Every applicant with any previous borrowing must submit loan-history proof.
  if (hasTakenPreviousLoan(formData)) {
    required.push('previous_loan_statement')
  }

  return required
}

const APPLICATION_STATUSES = [
  'under_review',
  'approved',
  'rejected',
  'on_hold',
  'reupload_required',
]

const DOCUMENT_STATUSES = [
  'under_review',
  'verified',
  'rejected',
  'reupload_required',
  'on_hold',
]

function formatLabel(value) {
  return value
    .replace(/([A-Z])/g, ' $1')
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

function formatValue(value) {
  if (value === null || value === undefined || value === '') {
    return 'Not provided'
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No'
  }

  if (typeof value === 'object') {
    return JSON.stringify(value)
  }

  return String(value)
}

function statusStyle(status) {
  const styles = {
    submitted: 'bg-blue-500/10 text-blue-300 border-blue-500/20',
    pending: 'bg-yellow-500/10 text-yellow-300 border-yellow-500/20',
    under_review: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20',
    verified: 'bg-green-500/10 text-green-300 border-green-500/20',
    approved: 'bg-green-500/10 text-green-300 border-green-500/20',
    rejected: 'bg-red-500/10 text-red-300 border-red-500/20',
    reupload_required: 'bg-orange-500/10 text-orange-300 border-orange-500/20',
    on_hold: 'bg-purple-500/10 text-purple-300 border-purple-500/20',
    assessed: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20',
    completed: 'bg-green-500/10 text-green-300 border-green-500/20',
    withdrawn: 'bg-slate-500/10 text-slate-300 border-slate-500/20',
  }

  return styles[status] || 'bg-slate-500/10 text-slate-300 border-slate-500/20'
}

function StatusBadge({ status }) {
  return (
    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusStyle(status)}`}>
      {formatLabel(status || 'unknown')}
    </span>
  )
}

function AdminReview() {
  const navigate = useNavigate()

  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [currentUser, setCurrentUser] = useState(null)
  const [documentNotes, setDocumentNotes] = useState({})
  const [documentLinks, setDocumentLinks] = useState({})
  const [savingAction, setSavingAction] = useState('')

  const loadApplications = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }

    setError('')
    setSuccess('')

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError) throw userError

      if (!user) {
        navigate('/admin/login', { replace: true })
        return
      }

      setCurrentUser(user)

      // Get all applications. RLS allows reviewers to read them.
      const { data: applicationRows, error: applicationError } =
        await supabase
          .from('applications')
          .select('id, user_id, form_data, status, created_at, updated_at')
          .order('created_at', { ascending: false })

      if (applicationError) throw applicationError

      if (!applicationRows || applicationRows.length === 0) {
        setApplications([])
        return
      }

      const applicationIds = applicationRows.map((item) => item.id)

      const applicantIds = [
        ...new Set(applicationRows.map((item) => item.user_id)),
      ]

      // Get applicant names and phone numbers.
      const { data: profileRows, error: profileError } =
        await supabase
          .from('profiles')
          .select('id, full_name, mobile_number')
          .in('id', applicantIds)

      if (profileError) throw profileError

      // Get all documents belonging to these applications.
      const { data: documentRows, error: documentError } =
        await supabase
          .from('document_submissions')
          .select('*')
          .in('application_id', applicationIds)
          .order('created_at', { ascending: false })

      if (documentError) throw documentError

      const profileMap = {}

      ;(profileRows || []).forEach((profile) => {
        profileMap[profile.id] = profile
      })

      const documentMap = {}

      ;(documentRows || []).forEach((document) => {
        if (!documentMap[document.application_id]) {
          documentMap[document.application_id] = []
        }

        documentMap[document.application_id].push(document)
      })

      const combinedApplications = applicationRows.map((application) => ({
        ...application,
        profile: profileMap[application.user_id] || null,
        documents: documentMap[application.id] || [],
      }))

      setApplications(combinedApplications)

    } catch (err) {
      setError(err.message || 'Unable to load applications.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [navigate])

  useEffect(() => {
    loadApplications()
  }, [loadApplications])

  async function handleSignOut() {
    const { error: signOutError } = await supabase.auth.signOut({
      scope: 'local',
    })

    if (signOutError) {
      setError(signOutError.message)
      return
    }

    navigate('/', { replace: true })
  }

  async function openDocument(document) {
    setError('')
    setSuccess('')

    try {
      const { data, error: linkError } = await supabase.storage
        .from('applicant-documents')
        .createSignedUrl(document.storage_path, 300)

      if (linkError) throw linkError

      setDocumentLinks((previous) => ({
        ...previous,
        [document.id]: data.signedUrl,
      }))

    } catch (err) {
      setError(err.message || 'Unable to open this document.')
    }
  }

  async function handleDocumentReview(document, newStatus) {
    setError('')
    setSuccess('')

    const actionKey = `document-${document.id}`
    setSavingAction(actionKey)

    try {
      if (!currentUser) {
        throw new Error('Your administrator session has expired.')
      }

      const note = (
        documentNotes[document.id] ??
        document.reviewer_notes ??
        ''
      ).trim()

      const { error: updateError } = await supabase
        .from('document_submissions')
        .update({
          verification_status: newStatus,
          reviewer_notes: note || null,
          reviewed_by: currentUser.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', document.id)

      if (updateError) throw updateError

      setSuccess(
        `${DOCUMENT_LABELS[document.document_type] || 'Document'} updated successfully.`
      )

      await loadApplications(true)

    } catch (err) {
      setError(err.message || 'Unable to update document status.')
    } finally {
      setSavingAction('')
    }
  }

  async function handleApplicationReview(application, newStatus) {
    setError('')
    setSuccess('')

    // Check the latest uploaded version of every required document.
    if (newStatus === 'approved') {
      const latestDocuments = {}

      application.documents.forEach((document) => {
        const previous = latestDocuments[document.document_type]

        if (
          !previous ||
          new Date(document.created_at) > new Date(previous.created_at)
        ) {
          latestDocuments[document.document_type] = document
        }
      })

      const requiredDocuments = getRequiredDocuments(application.form_data)
      let missingDocuments = requiredDocuments.filter((type) => {
        return latestDocuments[type]?.verification_status !== 'verified'
      })

      // Backward compatibility: earlier CreditLens versions used one generic
      // "loan_statement" category. Let that verified record satisfy a single
      // conditional loan-statement requirement, but never use one generic file
      // to satisfy both current and previously-repaid loan requirements.
      const conditionalLoanRequirements = requiredDocuments.filter((type) =>
        ['current_loan_statement', 'previous_loan_statement'].includes(type)
      )
      const legacyLoanStatementVerified =
        latestDocuments.loan_statement?.verification_status === 'verified'

      if (
        legacyLoanStatementVerified &&
        conditionalLoanRequirements.length === 1
      ) {
        missingDocuments = missingDocuments.filter((type) =>
          !['current_loan_statement', 'previous_loan_statement'].includes(type)
        )
      }

      if (missingDocuments.length > 0) {
        setError(
          `Cannot approve this application yet. Please verify these specific required documents first: ${missingDocuments.map((type) => DOCUMENT_LABELS[type]).join(', ')}. Open each document, check its status is Verified, and refresh the application list.`
        )
        return
      }
    }

    const actionKey = `application-${application.id}`
    setSavingAction(actionKey)

    try {
      const { error: updateError } = await supabase
        .from('applications')
        .update({
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', application.id)

      if (updateError) throw updateError

      setSuccess(
        `Application status changed to ${formatLabel(newStatus)}.`
      )

      await loadApplications(true)

    } catch (err) {
      setError(err.message || 'Unable to update application status.')
    } finally {
      setSavingAction('')
    }
  }

  const totalApplications = applications.length
  const pendingApplications = applications.filter(
    (item) => ['submitted', 'under_review'].includes(item.status)
  ).length
  const approvedApplications = applications.filter(
    (item) => item.status === 'approved'
  ).length
  const rejectedApplications = applications.filter(
    (item) => item.status === 'rejected'
  ).length

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <LoaderCircle className="mr-3 h-5 w-5 animate-spin text-blue-400" />
        Loading admin dashboard...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#070D1A] text-white">

      {/* Header */}
      <header className="border-b border-white/10 bg-slate-950/80 px-5 py-5">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600">
              <ShieldCheck className="h-6 w-6" />
            </div>

            <div>
              <h1 className="text-base font-bold sm:text-lg">
                Beneficiary Credit Scoring Admin
              </h1>
              <p className="max-w-md text-xs leading-5 text-slate-400">
                Income Verification Layer for Direct Digital Lending
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadApplications(true)}
              disabled={refreshing}
              className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>

        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-8">

        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-blue-400">
            Administration
          </p>
          <h2 className="mt-2 text-3xl font-bold">
            Application Review Dashboard
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Review applicant details, verify documents and manage application decisions.
          </p>
        </div>

        {/* Summary cards */}
        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

          {[
            {
              label: 'Total Applications',
              value: totalApplications,
              icon: FileText,
            },
            {
              label: 'Pending / In Review',
              value: pendingApplications,
              icon: Clock,
            },
            {
              label: 'Approved',
              value: approvedApplications,
              icon: CheckCircle2,
            },
            {
              label: 'Rejected',
              value: rejectedApplications,
              icon: XCircle,
            },
          ].map((item) => {
            const Icon = item.icon

            return (
              <div
                key={item.label}
                className="rounded-2xl border border-white/10 bg-slate-900/70 p-5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-400">{item.label}</p>
                  <Icon className="h-5 w-5 text-blue-400" />
                </div>
                <p className="mt-4 text-3xl font-bold tabular-nums">
                  {item.value}
                </p>
              </div>
            )
          })}

        </div>

        {error && (
          <div className="mb-5 flex gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {success && (
          <div className="mb-5 flex gap-3 rounded-xl border border-green-500/20 bg-green-500/10 p-4 text-sm text-green-300">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <p>{success}</p>
          </div>
        )}

        {/* Application list */}
        {applications.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-slate-900/60 px-6 py-16 text-center">
            <FileText className="mx-auto h-12 w-12 text-slate-600" />
            <h3 className="mt-5 text-xl font-semibold">
              No applications received yet
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
              Submitted applicant applications will appear here.
              You can review their information and uploaded documents once they are received.
            </p>
          </div>
        ) : (
          <div className="space-y-6">

            {applications.map((application, index) => {
              const applicantName =
                application.profile?.full_name ||
                application.form_data?.fullName ||
                'Name not provided'

              const phone =
                application.form_data?.mobileNumber ||
                application.profile?.mobile_number ||
                'Not provided'

              const applicationBusy =
                savingAction === `application-${application.id}`

              const requiredDocuments = getRequiredDocuments(application.form_data)
              const latestApplicationDocuments = {}
              ;(application.documents || []).forEach((document) => {
                const current = latestApplicationDocuments[document.document_type]
                if (!current || new Date(document.created_at) > new Date(current.created_at)) {
                  latestApplicationDocuments[document.document_type] = document
                }
              })

              const conditionalLoanRequirements = requiredDocuments.filter((type) =>
                ['current_loan_statement', 'previous_loan_statement'].includes(type)
              )
              if (
                conditionalLoanRequirements.length === 1 &&
                latestApplicationDocuments.loan_statement?.verification_status === 'verified'
              ) {
                latestApplicationDocuments[conditionalLoanRequirements[0]] = latestApplicationDocuments.loan_statement
              }

              return (
                <section
                  key={application.id}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60"
                >

                  {/* Application heading */}
                  <div className="border-b border-white/10 bg-slate-900/90 p-5 sm:p-6">

                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">

                      <div>
                        <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
                          Application #{index + 1}
                        </p>

                        <h3 className="mt-2 text-xl font-bold">
                          {applicantName}
                        </h3>

                        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-400">
                          <span className="flex items-center gap-1.5">
                            <UserRound className="h-3.5 w-3.5" />
                            {application.user_id}
                          </span>

                          <span className="flex items-center gap-1.5">
                            <Phone className="h-3.5 w-3.5" />
                            {phone}
                          </span>

                          <span className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5" />
                            {formatDate(application.created_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={application.status} />

                        <span className="text-xs text-slate-500">
                          ID: {application.id.slice(0, 8)}
                        </span>
                      </div>

                    </div>
                  </div>

                  <div className="grid gap-7 p-5 sm:p-6 lg:grid-cols-2">

                    {/* Applicant form data */}
                    <div>
                      <h4 className="mb-4 flex items-center gap-2 font-semibold">
                        <UserRound className="h-4 w-4 text-blue-400" />
                        Applicant Information
                      </h4>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {Object.entries(application.form_data || {})
                          .filter(([, value]) => (
                            value !== null &&
                            value !== undefined &&
                            value !== ''
                          ))
                          .map(([key, value]) => (
                            <div
                              key={key}
                              className="rounded-xl border border-white/5 bg-slate-950/60 p-3"
                            >
                              <p className="text-xs text-slate-500">
                                {formatLabel(key)}
                              </p>
                              <p className="mt-1 break-words text-sm text-slate-200">
                                {formatValue(value)}
                              </p>
                            </div>
                          ))}
                      </div>
                    </div>

                    {/* Documents */}
                    <div>
                      <h4 className="mb-4 flex items-center gap-2 font-semibold">
                        <FileText className="h-4 w-4 text-blue-400" />
                        Submitted Documents
                      </h4>

                      <div className="mb-4 rounded-xl border border-white/10 bg-slate-950/60 p-4">
                        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Approval document checklist</p>
                        <div className="space-y-2">
                          {requiredDocuments.map((type) => {
                            const document = latestApplicationDocuments[type]
                            const verified = document?.verification_status === 'verified'
                            return (
                              <div key={type} className="flex items-center justify-between gap-3 text-xs">
                                <span className="text-slate-300">{DOCUMENT_LABELS[type] || type}</span>
                                <span className={verified ? 'font-semibold text-emerald-300' : 'font-semibold text-amber-300'}>
                                  {verified ? 'Verified' : document ? formatLabel(document.verification_status || 'pending') : 'Not uploaded'}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      {application.documents.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-white/10 p-5 text-sm text-slate-500">
                          No documents uploaded for this application.
                        </p>
                      ) : (
                        <div className="space-y-4">

                          {application.documents.map((document) => {
                            const documentBusy =
                              savingAction === `document-${document.id}`

                            return (
                              <div
                                key={document.id}
                                className="rounded-xl border border-white/10 bg-slate-950/60 p-4"
                              >

                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-semibold">
                                      {DOCUMENT_LABELS[document.document_type] || document.document_type}
                                    </p>
                                    <p className="mt-1 break-all text-xs text-slate-500">
                                      {document.original_filename}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-500">
                                      Uploaded: {formatDate(document.created_at)}
                                    </p>
                                  </div>

                                  <StatusBadge status={document.verification_status} />
                                </div>

                                <div className="mt-3">
                                  {documentLinks[document.id] ? (
                                    <a
                                      href={documentLinks[document.id]}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-2 text-sm font-medium text-blue-400 hover:text-blue-300"
                                    >
                                      Open private document
                                      <ExternalLink className="h-4 w-4" />
                                    </a>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openDocument(document)}
                                      className="inline-flex items-center gap-2 text-sm font-medium text-blue-400 hover:text-blue-300"
                                    >
                                      Generate secure document link
                                      <ExternalLink className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>

                                <textarea
                                  rows={2}
                                  value={
                                    documentNotes[document.id] ??
                                    document.reviewer_notes ??
                                    ''
                                  }
                                  onChange={(event) => {
                                    setDocumentNotes((previous) => ({
                                      ...previous,
                                      [document.id]: event.target.value,
                                    }))
                                  }}
                                  placeholder="Add reviewer notes or reason for rejection..."
                                  className="mt-4 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-blue-500"
                                />

                                <div className="mt-3 flex flex-wrap gap-2">
                                  {DOCUMENT_STATUSES.map((status) => (
                                    <button
                                      key={status}
                                      type="button"
                                      disabled={documentBusy}
                                      onClick={() => handleDocumentReview(document, status)}
                                      className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-blue-400/40 hover:bg-blue-500/10 disabled:opacity-40"
                                    >
                                      {status === 'verified'
                                        ? 'Verify'
                                        : formatLabel(status)}
                                    </button>
                                  ))}
                                </div>

                                {documentBusy && (
                                  <p className="mt-3 flex items-center gap-2 text-xs text-blue-300">
                                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                                    Saving document review...
                                  </p>
                                )}

                              </div>
                            )
                          })}

                        </div>
                      )}
                    </div>

                  </div>

                  {/* Application decision actions */}
                  <div className="border-t border-white/10 bg-slate-950/50 p-5 sm:px-6">

                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">

                      <div>
                        <h4 className="font-semibold">
                          Application Decision
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          Approval requires all three core documents and any loan statements requested in the applicant form to be marked Verified.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {APPLICATION_STATUSES.map((status) => (
                          <button
                            key={status}
                            type="button"
                            disabled={applicationBusy}
                            onClick={() => handleApplicationReview(application, status)}
                            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                              status === 'approved'
                                ? 'border-green-500/30 bg-green-500/10 text-green-300 hover:bg-green-500/20'
                                : status === 'rejected'
                                  ? 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                                  : 'border-white/10 text-slate-300 hover:bg-white/5'
                            }`}
                          >
                            {status === 'approved'
                              ? 'Approve Application'
                              : formatLabel(status)}
                          </button>
                        ))}
                      </div>

                    </div>

                    {applicationBusy && (
                      <p className="mt-3 flex items-center gap-2 text-xs text-blue-300">
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        Saving application decision...
                      </p>
                    )}

                  </div>

                </section>
              )
            })}

          </div>
        )}

      </main>
    </div>
  )
}

export default AdminReview
