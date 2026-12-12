import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  UploadCloud,
  FileText,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  XCircle,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

const BUCKET_NAME = 'applicant-documents'
const MAX_FILE_SIZE = 5 * 1024 * 1024

const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
]

const BASE_DOCUMENTS = [
  {
    type: 'pan_card',
    title: 'PAN Card (or Form 60 where accepted by the selected lender)',
    description: 'Upload your PAN card. If you do not have PAN, upload Form 60 only where the selected lender accepts it.',
    note: 'PAN can help a regulated lender match your identity with credit-bureau records, but CreditLens does not itself access or verify bureau data.',
    required: true,
  },
  {
    type: 'identity_address_proof',
    title: 'Identity and Address Proof',
    description: 'Upload masked Aadhaar, or another RBI-recognised Officially Valid Document such as passport, driving licence, voter ID, NREGA job card or NPR letter.',
    note: 'Masked Aadhaar is preferred but not the only accepted option. Do not upload an unmasked Aadhaar copy. If the document shows an old address, include valid current-address support in the same PDF.',
    required: true,
  },
  {
    type: 'income_proof',
    title: 'Income Eligibility Proof (one accepted document)',
    description: 'Upload a State/District Government income certificate, or an AAY/BPL card, or a self-certified annual family-income certificate endorsed by the relevant Gazetted Officer. For a bank channel-partner route, a Branch Manager endorsement may be accepted where the scheme permits.',
    note: 'NBCFDC publishes these as alternative ways to establish its income criteria. Check the selected scheme/channel partner for any additional conditions.',
    required: true,
  },
  {
    type: 'bank_statement',
    title: 'Six-Month Bank / Jan-Dhan Account Statement',
    description: 'Upload a statement covering the most recent six months. A PM Jan-Dhan account statement or passbook transaction pages are accepted for this CreditLens MVP.',
    note: 'You may combine monthly statements or passbook transaction pages into one PDF. This is a CreditLens assessment requirement, not a universal RBI document mandate. Retain transaction details; mask all but the last four digits of the account number where possible.',
    required: true,
  },
]

const OPTIONAL_DOCUMENTS = [
  {
    type: 'ration_card',
    title: 'Ration Card / AAY / BPL Card (Additional Copy)',
    description: 'Optional supporting document. Skip this if you already uploaded the same AAY/BPL card as your required Income Eligibility Proof.',
    note: 'AAY/BPL cards may be used as an alternative income-eligibility proof under NBCFDC published guidance; they are not required in addition to another accepted income certificate.',
    required: false,
  },
  {
    type: 'land_record',
    title: 'Land / Property Ownership Record',
    description: 'Optional. Upload only if available and relevant to the application or requested by the selected lender.',
    note: 'Applicants without land or property can skip this. Land ownership is not a universal requirement and does not by itself prove repayment capacity.',
    required: false,
  },
  {
    type: 'other',
    title: 'Additional Income / Livelihood Supporting Record',
    description: 'Optional supporting material such as self-declared income notes, business or agricultural sales records, work orders or other livelihood evidence.',
    note: 'Your self-declared income and livelihood details are already recorded in the application form. Upload additional evidence only if you have it or a reviewer asks for it.',
    required: false,
  },
]

const CURRENT_LOAN_DOCUMENT = {
  type: 'current_loan_statement',
  title: 'Current Active-Loan Statement',
  description: 'Upload the latest statement for your currently active loan or loans.',
  note: 'The statement should show the lender, outstanding principal, EMI and repayment status. If you have multiple active loans, combine their latest statements into one PDF.',
}

const PREVIOUS_LOAN_DOCUMENT = {
  type: 'previous_loan_statement',
  title: 'Previous Loan History & Repayment Documents',
  description: 'Upload proof of at least one loan you have taken before. Include the loan sanction / approval letter or loan agreement and a loan account statement or repayment record. If the loan is fully repaid, include its closure statement or No-Dues Certificate where available. If it is active, partly repaid, unpaid or overdue, upload the latest statement showing the outstanding amount and repayment status.',
  note: 'This document is mandatory whenever you answered Yes to “Have you taken a loan before?”, regardless of repayment status. For multiple loans, combine the relevant sanction, statement, repayment and closure records into one PDF. If you also have an active loan, upload its latest statement in the separate Current Active-Loan Statement field as well.',
}

const STATUS_LABELS = {
  pending: 'Pending review',
  submitted: 'Submitted',
  under_review: 'Under review',
  verified: 'Verified',
  rejected: 'Rejected',
  reupload_required: 'Re-upload required',
  on_hold: 'On hold',
}

function isAffirmative(value) {
  return value === true || ['yes', 'true', '1', 'y'].includes(String(value ?? '').trim().toLowerCase())
}

function hasTakenPreviousLoan(formData = {}) {
  const previousLoanAnswer =
    formData.hasPreviousLoan ?? formData.has_previous_loan

  // Prefer the direct borrowing-history answer. Use the repayment answer
  // only as a fallback for older applications that lack hasPreviousLoan.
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
  const documents = BASE_DOCUMENTS.map((document) => ({
    ...document,
    required: true,
  }))

  if (isAffirmative(formData.hasActiveLoan ?? formData.has_active_loan)) {
    documents.push({ ...CURRENT_LOAN_DOCUMENT, required: true })
  }

  if (hasTakenPreviousLoan(formData)) {
    documents.push({ ...PREVIOUS_LOAN_DOCUMENT, required: true })
  }

  return documents
}

function DocumentUpload({ applicationId, formData, onBack, onContinue }) {
  const [userId, setUserId] = useState(null)
  const [selectedFiles, setSelectedFiles] = useState({})
  const [submittedDocs, setSubmittedDocs] = useState({})
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [applicationLocked, setApplicationLocked] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const documents = useMemo(
    () => getRequiredDocuments(formData),
    [formData]
  )

  const optionalDocuments = useMemo(() => {
    if (hasTakenPreviousLoan(formData)) {
      return OPTIONAL_DOCUMENTS
    }

    return [
      ...OPTIONAL_DOCUMENTS,
      {
        ...PREVIOUS_LOAN_DOCUMENT,
        description: 'Optional because you reported that you have never taken a loan. You may skip this section.',
        note: 'This section becomes mandatory if the application records a Yes answer to “Have you taken a loan before?”.',
        required: false,
      },
    ]
  }, [formData])

  const loadDocuments = useCallback(async () => {
    if (!applicationId) {
      throw new Error(
        'Application ID is missing. Please return to the review step and try again.'
      )
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError) throw userError
    if (!user) throw new Error('Please sign in again.')

    setUserId(user.id)

    // Always load the authoritative application status before showing the
    // document controls. An approved application must be read-only.
    const { data: application, error: applicationError } = await supabase
      .from('applications')
      .select('id, status')
      .eq('id', applicationId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (applicationError) throw applicationError
    if (!application) {
      throw new Error('We could not find this application in your account.')
    }

    const isApproved =
      String(application.status || '').toLowerCase() === 'approved'
    setApplicationLocked(isApproved)

    const { data, error: documentsError } = await supabase
      .from('document_submissions')
      .select(
        'id, document_type, original_filename, verification_status, reviewer_notes, created_at, application_id'
      )
      .eq('user_id', user.id)
      .eq('application_id', applicationId)
      .order('created_at', { ascending: false })

    if (documentsError) throw documentsError

    const latestDocuments = {}
    const conditionalLoanRequirements = documents
      .filter((document) => ['current_loan_statement', 'previous_loan_statement'].includes(document.type))

    for (const document of data || []) {
      let type = document.document_type
      // Older CreditLens submissions used one generic loan_statement type.
      // Reuse it for a single current conditional requirement so applicants
      // are not forced to upload the same statement again after an upgrade.
      if (
        type === 'loan_statement' &&
        conditionalLoanRequirements.length === 1
      ) {
        type = conditionalLoanRequirements[0].type
      }
      if (!latestDocuments[type]) {
        latestDocuments[type] = document
      }
    }

    setSubmittedDocs(latestDocuments)
    return { latestDocuments, isApproved }
  }, [applicationId, documents])

  useEffect(() => {
    let active = true

    async function initialize() {
      try {
        setLoading(true)
        setError('')
        await loadDocuments()
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load document information.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    initialize()

    return () => {
      active = false
    }
  }, [loadDocuments])

  function hasSubmission(documentType, records = submittedDocs) {
    const existing = records[documentType]
    return Boolean(
      existing &&
      !['rejected', 'reupload_required'].includes(existing.verification_status)
    )
  }

  const allRequiredVerified = useMemo(() => {
    return documents.every((document) => (
      submittedDocs[document.type]?.verification_status === 'verified'
    ))
  }, [documents, submittedDocs])

  const allRequiredSubmitted = useMemo(() => {
    return documents.every((document) => {
      const existing = submittedDocs[document.type]
      return Boolean(
        existing &&
        !['rejected', 'reupload_required'].includes(existing.verification_status)
      )
    })
  }, [documents, submittedDocs])

  function handleFileChange(documentType, file) {
    setError('')
    setMessage('')

    if (applicationLocked) {
      setError('This application has been approved. Its documents are locked.')
      return
    }

    if (!file) return

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Only PDF, JPEG and PNG files are accepted.')
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setError('File size must not exceed 5 MB.')
      return
    }

    if (file.size === 0) {
      setError('The selected file is empty.')
      return
    }

    setSelectedFiles((previous) => ({
      ...previous,
      [documentType]: file,
    }))
  }

  // Re-check the current database status immediately before every upload.
  // This also catches an administrator approving the application while the
  // applicant still has the document page open in another browser tab.
  async function assertApplicationEditable() {
    if (!applicationId) {
      throw new Error('Application ID is missing.')
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError) throw userError
    if (!user) throw new Error('Please sign in again.')

    if (userId && user.id !== userId) {
      throw new Error('Your signed-in account does not own this application.')
    }

    const { data: application, error: applicationError } = await supabase
      .from('applications')
      .select('id, status')
      .eq('id', applicationId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (applicationError) throw applicationError
    if (!application) {
      throw new Error('We could not find this application in your account.')
    }

    const isApproved =
      String(application.status || '').toLowerCase() === 'approved'

    setApplicationLocked(isApproved)

    if (isApproved) {
      setSelectedFiles({})
      throw new Error(
        'This application has been approved. Uploading, replacing, or removing its documents is no longer allowed.'
      )
    }

    return user
  }

  async function uploadDocument(documentType, file) {
    if (!userId || !applicationId) {
      throw new Error('Applicant or application information is missing.')
    }

    // Do not rely on a possibly stale React state value for this security check.
    await assertApplicationEditable()

    const safeFileName = file.name
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(-80)

    const uniqueId = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`

    const storagePath =
      `${userId}/${applicationId}/${documentType}/${uniqueId}-${safeFileName}`

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(storagePath, file, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false,
      })

    if (uploadError) throw uploadError

    const { data, error: databaseError } = await supabase
      .from('document_submissions')
      .insert({
        user_id: userId,
        application_id: applicationId,
        document_type: documentType,
        storage_path: storagePath,
        original_filename: file.name.slice(0, 255),
        mime_type: file.type,
        file_size_bytes: file.size,
      })
      .select(
        'id, document_type, original_filename, verification_status, reviewer_notes, created_at, application_id'
      )
      .single()

    if (databaseError) {
      await supabase.storage.from(BUCKET_NAME).remove([storagePath])
      throw databaseError
    }

    return data
  }

  async function handleSubmitDocuments() {
    setError('')
    setMessage('')

    if (applicationLocked) {
      setError('This application has been approved. Its documents are locked.')
      return
    }

    if (!applicationId || !userId) {
      setError('Application or user information is missing. Please try again.')
      return
    }

    const missingDocuments = documents.filter((document) => (
      !selectedFiles[document.type] && !hasSubmission(document.type)
    ))

    if (missingDocuments.length > 0) {
      setError(
        `Please provide: ${missingDocuments.map((document) => document.title).join(', ')}.`
      )
      return
    }

    const filesToUpload = Object.entries(selectedFiles)

    if (filesToUpload.length === 0 && allRequiredVerified) {
      await onContinue()
      return
    }

    if (filesToUpload.length === 0) {
      setMessage(
        'Your required documents have already been submitted and are waiting for administrator review.'
      )
      return
    }

    setUploading(true)

    try {
      for (const [documentType, file] of filesToUpload) {
        const record = await uploadDocument(documentType, file)

        setSubmittedDocs((previous) => ({
          ...previous,
          [documentType]: record,
        }))

        setSelectedFiles((previous) => {
          const next = { ...previous }
          delete next[documentType]
          return next
        })
      }

      const { latestDocuments: refreshedDocuments, isApproved } = await loadDocuments()
      const verified = documents.every((document) => (
        refreshedDocuments[document.type]?.verification_status === 'verified'
      ))

      setMessage(
        isApproved
          ? 'This application has been approved. Its documents are now locked and read-only.'
          : verified
            ? 'All required documents are verified.'
            : 'Documents uploaded successfully. They are now waiting for administrator review.'
      )
    } catch (err) {
      setError(err.message || 'Document upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  async function handleRefreshStatus() {
    setChecking(true)
    setError('')
    setMessage('')

    try {
      const { latestDocuments: refreshedDocuments, isApproved } = await loadDocuments()
      const verified = documents.every((document) => (
        refreshedDocuments[document.type]?.verification_status === 'verified'
      ))

      setMessage(
        isApproved
          ? 'This application has been approved. Its documents are now locked and read-only.'
          : verified
            ? 'All required documents have been verified. You can continue.'
            : 'Verification status refreshed. Some documents are still awaiting review or require attention.'
      )
    } catch (err) {
      setError(err.message || 'Unable to refresh document status.')
    } finally {
      setChecking(false)
    }
  }

  async function handleContinue() {
    if (!allRequiredVerified) {
      setError(
        'All required documents must be verified by the administrator before you can continue.'
      )
      return
    }

    await onContinue()
  }

  function renderDocumentCard(document) {
    const selectedFile = selectedFiles[document.type]
    const existingDocument = submittedDocs[document.type]
    const status = existingDocument?.verification_status
    const statusColor =
      status === 'verified'
        ? 'bg-emerald-50 text-emerald-700'
        : status === 'rejected'
          ? 'bg-red-50 text-red-700'
          : status === 'reupload_required'
            ? 'bg-orange-50 text-orange-700'
            : 'bg-amber-50 text-amber-700'

    return (
      <div
        key={document.type}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">
                {document.title}
                <span className={`ml-2 text-xs font-medium ${document.required ? 'text-red-500' : 'text-slate-500'}`}>
                  {document.required ? 'Required' : 'Optional'}
                </span>
              </h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">{document.description}</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">{document.note}</p>
            </div>
          </div>

          {existingDocument && (
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${statusColor}`}>
              {status === 'verified'
                ? <CheckCircle2 className="h-3.5 w-3.5" />
                : status === 'rejected'
                  ? <XCircle className="h-3.5 w-3.5" />
                  : <Clock className="h-3.5 w-3.5" />
              }
              {STATUS_LABELS[status] || 'Pending review'}
            </span>
          )}
        </div>

        {existingDocument?.reviewer_notes && (
          <div className="mt-4 rounded-xl border border-orange-100 bg-orange-50 p-3">
            <p className="text-xs font-semibold text-orange-800">Reviewer feedback</p>
            <p className="mt-1 text-sm text-orange-700">{existingDocument.reviewer_notes}</p>
          </div>
        )}

        {selectedFile && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">
            <FileText className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{selectedFile.name}</span>
            <span className="shrink-0 text-xs">{(selectedFile.size / (1024 * 1024)).toFixed(2)} MB</span>
          </div>
        )}

        {!selectedFile && existingDocument && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            Submitted file: {existingDocument.original_filename}
          </div>
        )}

        <div className="mt-5">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50">
            <UploadCloud className="h-5 w-5 text-blue-600" />
            {existingDocument ? 'Choose replacement document' : 'Choose document to upload'}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="hidden"
              disabled={uploading || applicationLocked}
              onChange={(event) => {
                handleFileChange(document.type, event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <LoaderCircle className="h-6 w-6 animate-spin text-blue-500" />
        <span className="ml-3 text-sm text-slate-500">
          Loading document information...
        </span>
      </div>
    )
  }

  const completedCount = documents.filter((document) => (
    selectedFiles[document.type] || hasSubmission(document.type)
  )).length

  return (
    <div>
      <div className="mb-8 flex items-start gap-4 border-b border-slate-200 pb-8">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
          <ShieldCheck className="h-7 w-7" />
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Document Verification
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">
            Four core document categories are required for this CreditLens assessment. Previous Loan History & Repayment Documents become mandatory whenever you report having taken a loan before, irrespective of repayment status. Ration cards, land records and additional livelihood records remain optional.
          </p>
        </div>
      </div>

      <div className="mb-7 rounded-2xl border border-blue-100 bg-blue-50 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-blue-950">
              Document submission progress
            </p>
            <p className="mt-1 text-xs text-blue-700">
              {completedCount} of {documents.length} required document categories submitted or selected
            </p>
          </div>
          <span className="rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-blue-700">
            {Math.round((completedCount / documents.length) * 100)}%
          </span>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-blue-100">
          <div
            className="h-full rounded-full bg-blue-600 transition-all"
            style={{ width: `${(completedCount / documents.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-xs text-slate-500">Application reference</p>
        <p className="mt-1 break-all font-mono text-sm font-semibold text-slate-800">
          {applicationId || 'Missing application ID'}
        </p>
      </div>

      {!hasTakenPreviousLoan(formData) && (
        <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          You reported that you have never taken a loan. The Previous Loan History section is optional and can be skipped.
        </div>
      )}

      {hasTakenPreviousLoan(formData) && (
        <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
          You reported that you have taken a previous loan. The Previous Loan History & Repayment Documents upload is mandatory, even if the loan has not been fully repaid or is overdue. Upload the relevant sanction / loan document and repayment statement. If you also have an active loan, complete the separate Current Active-Loan Statement upload too.
        </div>
      )}

      {applicationLocked && (
        <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Documents locked after approval</p>
            <p className="mt-1 text-sm leading-6">
              This application has been approved. Documents are read-only; you cannot upload, replace, or remove files.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          {error}
        </div>
      )}

      {message && (
        <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          {message}
        </div>
      )}

      <div className="mb-4">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">Required documents</h3>
        <p className="mt-1 text-xs text-slate-500">All required categories must be uploaded and verified before assessment.</p>
      </div>
      <div className="space-y-5">
        {documents.map(renderDocumentCard)}
      </div>

      <div className="mt-9 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">Optional supporting documents</h3>
        <p className="mt-1 mb-5 text-xs leading-5 text-slate-500">You may skip optional supporting documents. They do not block application submission or admin approval. The Previous Loan History section appears here as optional only when you reported that you have never taken a loan. If an AAY/BPL card is being used as your income-eligibility proof, upload it in the required Income Eligibility Proof field; do not upload the same card twice.</p>
        <div className="space-y-5">
          {optionalDocuments.map(renderDocumentCard)}
        </div>
      </div>

      <div className="mt-7 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <div className="flex items-start gap-3">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
          <div>
            <p className="text-sm font-semibold text-slate-800">
              Your documents are stored privately
            </p>
            <p className="mt-1 text-xs leading-6 text-slate-600">
              Only the applicant and authorised reviewers should access these files through private storage permissions. Identity, PAN and bank records are sensitive: share them with a lender only after reviewing the disclosure and giving explicit consent. Documents are manually reviewed and are not automatically authenticated. Upload masked Aadhaar only; never upload an unmasked Aadhaar copy.
            </p>
            <p className="mt-2 text-xs leading-6 text-slate-600">
              A six-month bank/Jan-Dhan statement is required by this CreditLens MVP for cash-flow assessment; this is not represented as a universal RBI mandate. Ration/AAY/BPL and land records are optional unless you choose an accepted AAY/BPL card as the income-eligibility proof.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Accepted formats: PDF, JPG and PNG. Maximum size: 5 MB per file.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-10 flex flex-col-reverse justify-between gap-3 border-t border-slate-200 pt-6 sm:flex-row">
        <button
          type="button"
          onClick={onBack}
          disabled={uploading || checking}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Review
        </button>

        <div className="flex flex-col gap-3 sm:flex-row">
          {applicationLocked ? (
            allRequiredVerified ? (
              <button
                type="button"
                onClick={handleContinue}
                disabled={uploading || checking}
                className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                Continue to Assessment
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <p className="self-center text-sm font-medium text-emerald-800">
                This approved application is read-only. Contact an authorised administrator if a correction is required.
              </p>
            )
          ) : (
            <>
              <button
                type="button"
                onClick={handleRefreshStatus}
                disabled={checking || uploading}
                className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
              >
                {checking
                  ? <LoaderCircle className="h-4 w-4 animate-spin" />
                  : <RefreshCw className="h-4 w-4" />
                }
                Check Verification Status
              </button>

              {allRequiredVerified && Object.keys(selectedFiles).length === 0 ? (
                <button
                  type="button"
                  onClick={handleContinue}
                  disabled={uploading || checking}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  Continue to Assessment
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmitDocuments}
                  disabled={uploading || checking}
                  className="flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Uploading documents...
                    </>
                  ) : (
                    <>
                      Submit Documents for Review
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {!allRequiredVerified && allRequiredSubmitted && (
        <p className="mt-4 text-center text-sm text-amber-700">
          Your required documents have been submitted. The assessment becomes
          available after an authorized reviewer verifies them and approves the application.
        </p>
      )}

      <p className="mt-5 text-center text-xs leading-6 text-slate-500">
        Uploading documents does not mean they have been verified or that a loan has been approved.
      </p>
    </div>
  )
}

export default DocumentUpload
