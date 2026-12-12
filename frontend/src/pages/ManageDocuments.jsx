import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, LoaderCircle, LockKeyhole, ShieldCheck } from 'lucide-react'

import { supabase } from '../lib/supabase'
import DocumentUpload from './DocumentUpload'

function ManageDocuments() {
  const { applicationId } = useParams()
  const navigate = useNavigate()
  const [application, setApplication] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function loadApplication() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser()

        if (authError) throw authError
        if (!user) {
          navigate('/auth', { replace: true })
          return
        }

        const { data, error: applicationError } = await supabase
          .from('applications')
          .select('id, user_id, form_data, status')
          .eq('id', applicationId)
          .eq('user_id', user.id)
          .maybeSingle()

        if (applicationError) throw applicationError
        if (!data) throw new Error('We could not find this application in your account.')

        if (active) setApplication(data)
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load this application.')
      } finally {
        if (active) setLoading(false)
      }
    }

    loadApplication()
    return () => { active = false }
  }, [applicationId, navigate])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <LoaderCircle className="mr-3 h-5 w-5 animate-spin text-blue-400" />
        Loading your document requirements...
      </div>
    )
  }

  if (error || !application) {
    return (
      <div className="min-h-screen bg-slate-950 px-5 py-12 text-white">
        <div className="mx-auto max-w-2xl rounded-2xl border border-red-500/20 bg-red-500/10 p-6">
          <p className="text-sm text-red-200">{error || 'Application not found.'}</p>
          <button
            type="button"
            onClick={() => navigate('/my-applications')}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" /> Back to My Applications
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-6 text-slate-900 sm:px-6 sm:py-10">
      <div className="mx-auto mb-5 flex max-w-5xl items-center justify-between gap-3 text-white">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-300">Beneficiary Credit Scoring</p>
          <h1 className="mt-1 text-xl font-bold sm:text-2xl">Manage application documents</h1>
          <p className="mt-1 text-xs text-slate-400">Reference: {application.id}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/my-applications')}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      </div>
      <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl bg-white shadow-xl">
        {String(application.status || '').toLowerCase() === 'approved' ? (
          <div className="p-6 sm:p-9">
            <div className="mx-auto max-w-2xl rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <LockKeyhole className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-bold text-emerald-950">
                Documents locked after approval
              </h2>
              <p className="mt-2 text-sm leading-6 text-emerald-800">
                This application has been approved. Its submitted documents are now read-only. You cannot upload, replace, or remove documents for an approved application.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-4 w-4" /> Application approved
              </div>
              <p className="mt-4 text-xs leading-5 text-emerald-700">
                If an approved document needs correction, contact the authorised administrator. The application must not be reopened by changing its status from the applicant account.
              </p>
              <button
                type="button"
                onClick={() => navigate('/my-applications')}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" /> Back to My Applications
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="border-b border-slate-200 px-5 py-4 sm:px-7">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <FileText className="h-4 w-4 text-blue-600" /> Upload or replace documents
              </div>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Upload a clearer or corrected file when a document is rejected or marked for re-upload. New uploads are sent for administrator verification. Uploads are disabled immediately after application approval.
              </p>
            </div>
            <DocumentUpload
              applicationId={application.id}
              formData={application.form_data || {}}
              onBack={() => navigate('/my-applications')}
              onContinue={() => navigate('/my-applications')}
            />
          </>
        )}
      </div>
    </div>
  )
}

export default ManageDocuments
