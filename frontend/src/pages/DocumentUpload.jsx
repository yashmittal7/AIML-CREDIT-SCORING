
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

const DOCUMENTS = [
  {
    type: 'pan_card',
    title: 'PAN Card',
    description: 'Upload a clear PAN card image or PDF.',
    required: true,
    note: 'Make sure the name and PAN details are readable.',
  },
  {
    type: 'identity_address_proof',
    title: 'Identity / Address Proof',
    description: 'Upload masked Aadhaar or another accepted identity document.',
    required: true,
    note: 'Do not upload an unmasked Aadhaar copy.',
  },
  {
    type: 'income_proof',
    title: 'Income Verification',
    description: 'Upload a salary slip, bank statement or suitable income evidence.',
    required: true,
    note: 'Self-employed and agricultural applicants can provide suitable business or agricultural income records.',
  },
  {
    type: 'loan_statement',
    title: 'Existing Loan Statement',
    description: 'Upload an existing loan statement, if applicable.',
    required: false,
    note: 'Optional. Helps reviewers understand existing loan obligations.',
  },
]

const STATUS_LABELS = {
  pending: 'Pending review',
  under_review: 'Under review',
  verified: 'Verified',
  rejected: 'Rejected',
  reupload_required: 'Re-upload required',
  on_hold: 'On hold',
}

function DocumentUpload({ applicationId, onBack, onContinue }) {
  const [userId, setUserId] = useState(null)
  const [selectedFiles, setSelectedFiles] = useState({})
  const [submittedDocs, setSubmittedDocs] = useState({})
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // Load documents belonging to THIS applicant and THIS application.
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

    if (!user) {
      throw new Error('Please sign in again.')
    }

    setUserId(user.id)

    const { data, error: documentsError } = await supabase
      .from('document_submissions')
      .select(
        'id, document_type, original_filename, verification_status, reviewer_notes, created_at, application_id'
      )
      .eq('user_id', user.id)
      .eq('application_id', applicationId)
      .order('created_at', { ascending: false })

    if (documentsError) throw documentsError

    // Keep the most recent submission for each document category.
    const latestDocuments = {}

    for (const document of data || []) {
      if (!latestDocuments[document.document_type]) {
        latestDocuments[document.document_type] = document
      }
    }

    setSubmittedDocs(latestDocuments)

    return latestDocuments
  }, [applicationId])

  // Load existing document status on page entry.
  useEffect(() => {
    let active = true

    async function initialize() {
      try {
        setLoading(true)
        setError('')

        await loadDocuments()
      } catch (err) {
        if (active) {
          setError(
            err.message || 'Unable to load document information.'
          )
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

  // Check whether a document already has an acceptable submission.
  function hasSubmission(documentType, records = submittedDocs) {
    const existing = records[documentType]

    return Boolean(
      existing &&
      !['rejected', 'reupload_required'].includes(
        existing.verification_status
      )
    )
  }

  // Are all three required documents verified by the admin?
  const allRequiredVerified = useMemo(() => {
    return DOCUMENTS
      .filter((document) => document.required)
      .every((document) => {
        return (
          submittedDocs[document.type]?.verification_status === 'verified'
        )
      })
  }, [submittedDocs])

  // Are all three required documents uploaded?
  const allRequiredSubmitted = useMemo(() => {
    return DOCUMENTS
      .filter((document) => document.required)
      .every((document) => hasSubmission(document.type))
  }, [submittedDocs])

  // Validate selected file.
  function handleFileChange(documentType, file) {
    setError('')
    setMessage('')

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

  // Upload file and save its metadata.
  async function uploadDocument(documentType, file) {
    if (!userId || !applicationId) {
      throw new Error('Applicant or application information is missing.')
    }

    const safeFileName = file.name
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(-80)

    const uniqueId = window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`

    // Storage folder format:
    // userId/applicationId/documentType/uniqueFileName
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

    // Save the corresponding document record.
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
      // Remove the uploaded file if its database record cannot be saved.
      await supabase.storage
        .from(BUCKET_NAME)
        .remove([storagePath])

      throw databaseError
    }

    return data
  }

  // Submit files for manual review.
  async function handleSubmitDocuments() {
    setError('')
    setMessage('')

    if (!applicationId || !userId) {
      setError('Application or user information is missing. Please try again.')
      return
    }

    // Check required document availability.
    const missingDocuments = DOCUMENTS.filter((document) => {
      return (
        document.required &&
        !selectedFiles[document.type] &&
        !hasSubmission(document.type)
      )
    })

    if (missingDocuments.length > 0) {
      setError(
        `Please provide: ${missingDocuments
          .map((document) => document.title)
          .join(', ')}.`
      )
      return
    }

    const filesToUpload = Object.entries(selectedFiles)

    if (filesToUpload.length === 0 && allRequiredVerified) {
      // Only a fully verified application can continue to the ML step.
      await onContinue()
      return
    }

    if (filesToUpload.length === 0) {
      setMessage(
        'Your documents have already been submitted. They are waiting for administrator review.'
      )
      return
    }

    setUploading(true)

    try {
      const updatedDocuments = { ...submittedDocs }

      for (const [documentType, file] of filesToUpload) {
        const record = await uploadDocument(documentType, file)

        updatedDocuments[documentType] = record

        setSelectedFiles((previous) => {
          const next = { ...previous }
          delete next[documentType]
          return next
        })

        setSubmittedDocs({ ...updatedDocuments })
      }

      const refreshedDocuments = await loadDocuments()

      const everyRequiredVerified = DOCUMENTS
        .filter((document) => document.required)
        .every((document) => (
          refreshedDocuments[document.type]?.verification_status === 'verified'
        ))

      if (everyRequiredVerified) {
        setMessage('All required documents are verified.')
      } else {
        setMessage(
          'Documents uploaded successfully. Your application is now waiting for administrator review. You can check the status here.'
        )
      }

    } catch (err) {
      setError(
        err.message || 'Document upload failed. Please try again.'
      )
    } finally {
      setUploading(false)
    }
  }

  // Refresh statuses after administrator review.
  async function handleRefreshStatus() {
    setChecking(true)
    setError('')
    setMessage('')

    try {
      const refreshedDocuments = await loadDocuments()

      const verified = DOCUMENTS
        .filter((document) => document.required)
        .every((document) => (
          refreshedDocuments[document.type]?.verification_status === 'verified'
        ))

      setMessage(
        verified
          ? 'All required documents have been verified. You can continue to assessment.'
          : 'Verification status refreshed. Some documents are still awaiting review or require attention.'
      )

    } catch (err) {
      setError(err.message || 'Unable to refresh document status.')
    } finally {
      setChecking(false)
    }
  }

  // Continue only after all required documents are verified.
  async function handleContinueToAssessment() {
    if (!allRequiredVerified) {
      setError(
        'Your required documents must be verified by the administrator before assessment.'
      )
      return
    }

    await onContinue()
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

  const completedCount = DOCUMENTS.filter((document) => {
    return selectedFiles[document.type] || hasSubmission(document.type)
  }).length

  return (
    <div>

      {/* HEADER */}

      <div className="mb-8 flex items-start gap-4 border-b border-slate-200 pb-8">

        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
          <ShieldCheck className="h-7 w-7" />
        </div>

        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Document Verification
          </h2>

          <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">
            Upload supporting documents so an authorized CreditLens
            reviewer can check the information in your application.
          </p>
        </div>

      </div>

      {/* VERIFICATION PROGRESS */}

      <div className="mb-7 rounded-2xl border border-blue-100 bg-blue-50 p-5">

        <div className="flex items-center justify-between gap-3">

          <div>
            <p className="text-sm font-semibold text-blue-950">
              Document submission progress
            </p>

            <p className="mt-1 text-xs text-blue-700">
              {completedCount} of {DOCUMENTS.length} document categories submitted or selected
            </p>
          </div>

          <span className="rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-blue-700">
            {Math.round((completedCount / DOCUMENTS.length) * 100)}%
          </span>

        </div>

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-blue-100">

          <div
            className="h-full rounded-full bg-blue-600 transition-all"
            style={{
              width: `${(completedCount / DOCUMENTS.length) * 100}%`,
            }}
          />

        </div>

      </div>

      {/* APPLICATION ID */}

      <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-xs text-slate-500">
          Application reference
        </p>

        <p className="mt-1 break-all font-mono text-sm font-semibold text-slate-800">
          {applicationId || 'Missing application ID'}
        </p>
      </div>

      {/* MESSAGES */}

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

      {/* DOCUMENT CARDS */}

      <div className="space-y-5">

        {DOCUMENTS.map((document) => {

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

                      {document.required && (
                        <span className="ml-2 text-xs font-medium text-red-500">
                          Required
                        </span>
                      )}

                      {!document.required && (
                        <span className="ml-2 text-xs font-medium text-slate-400">
                          Optional
                        </span>
                      )}
                    </h3>

                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {document.description}
                    </p>

                    <p className="mt-2 text-xs leading-5 text-slate-500">
                      {document.note}
                    </p>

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

              {/* REVIEWER NOTES */}

              {existingDocument?.reviewer_notes && (
                <div className="mt-4 rounded-xl border border-orange-100 bg-orange-50 p-3">
                  <p className="text-xs font-semibold text-orange-800">
                    Reviewer feedback
                  </p>

                  <p className="mt-1 text-sm text-orange-700">
                    {existingDocument.reviewer_notes}
                  </p>
                </div>
              )}

              {/* SELECTED FILE */}

              {selectedFile && (
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">

                  <FileText className="h-4 w-4 shrink-0" />

                  <span className="min-w-0 flex-1 truncate">
                    {selectedFile.name}
                  </span>

                  <span className="shrink-0 text-xs">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                  </span>

                </div>
              )}

              {/* EXISTING DOCUMENT */}

              {!selectedFile && existingDocument && (
                <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  Submitted file: {existingDocument.original_filename}
                </div>
              )}

              {/* FILE INPUT */}

              <div className="mt-5">

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50">

                  <UploadCloud className="h-5 w-5 text-blue-600" />

                  {existingDocument
                    ? 'Choose replacement document'
                    : 'Choose document to upload'
                  }

                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                    className="hidden"
                    disabled={uploading}
                    onChange={(event) => {
                      handleFileChange(
                        document.type,
                        event.target.files?.[0]
                      )

                      event.target.value = ''
                    }}
                  />

                </label>

              </div>

            </div>
          )
        })}

      </div>

      {/* PRIVACY NOTICE */}

      <div className="mt-7 rounded-2xl border border-slate-200 bg-slate-50 p-5">

        <div className="flex items-start gap-3">

          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />

          <div>

            <p className="text-sm font-semibold text-slate-800">
              Your documents are stored privately
            </p>

            <p className="mt-1 text-xs leading-6 text-slate-600">
              Only the applicant and authorized reviewers can access
              documents through CreditLens permissions. Documents are
              manually reviewed and are not automatically authenticated.
              Do not upload an unmasked Aadhaar copy.
            </p>

            <p className="mt-2 text-xs text-slate-500">
              Accepted formats: PDF, JPG and PNG. Maximum size: 5 MB per file.
            </p>

          </div>

        </div>

      </div>

      {/* ACTION BUTTONS */}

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

          {allRequiredVerified ? (

            <button
              type="button"
              onClick={handleContinueToAssessment}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Continue to ML Assessment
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

        </div>

      </div>

      {!allRequiredVerified && allRequiredSubmitted && (
        <p className="mt-4 text-center text-sm text-amber-700">
          Your required documents have been submitted. The credit assessment
          will become available after an authorized reviewer verifies them.
        </p>
      )}

      <p className="mt-5 text-center text-xs leading-6 text-slate-500">
        Uploading documents does not mean they have been verified or that
        a loan has been approved.
      </p>

    </div>
  )
}

export default DocumentUpload
