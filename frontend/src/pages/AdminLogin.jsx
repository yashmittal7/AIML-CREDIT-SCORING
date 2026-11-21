
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BrainCircuit,
  ShieldCheck,
  Mail,
  LockKeyhole,
  ArrowLeft,
  LoaderCircle,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

function AdminLogin() {
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Check whether an existing session belongs to an admin.
  useEffect(() => {
    let active = true

    const checkAdminSession = async () => {
      const { data, error: sessionError } =
        await supabase.auth.getSession()

      if (!active) return

      if (sessionError) {
        setError(sessionError.message)
        return
      }

      if (!data.session) return

      const { data: isReviewer, error: reviewerError } =
        await supabase.rpc('is_document_reviewer')

      if (!active) return

      if (reviewerError) {
        setError(reviewerError.message)
        return
      }

      if (isReviewer === true) {
        navigate('/admin/review', { replace: true })
      }
    }

    checkAdminSession()

    return () => {
      active = false
    }
  }, [navigate])

  const handleSubmit = async (event) => {
    event.preventDefault()

    setError('')
    setLoading(true)

    try {
      // Sign in using the existing Supabase account.
      const { error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })

      if (loginError) throw loginError

      // Verify admin permission from the database.
      const { data: isReviewer, error: reviewerError } =
        await supabase.rpc('is_document_reviewer')

      if (reviewerError) {
        await supabase.auth.signOut({ scope: 'local' })
        throw reviewerError
      }

      // Reject accounts that are not registered as reviewers.
      if (isReviewer !== true) {
        await supabase.auth.signOut({ scope: 'local' })

        throw new Error(
          'This account is not authorized to access the Admin Portal.'
        )
      }

      navigate('/admin/review', { replace: true })

    } catch (err) {
      setError(
        err.message || 'Login failed. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-white/10 bg-slate-900/80 py-3.5 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20'

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070D1A] px-4 py-10 text-white">

      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 top-10 h-96 w-96 rounded-full bg-blue-600/10 blur-[120px]" />
        <div className="absolute -right-20 bottom-0 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <div className="relative z-10 w-full max-w-md">

        <button
          type="button"
          onClick={() => navigate('/')}
          className="mb-7 flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to portal selection
        </button>

        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-7 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-10">

          <div className="mb-8 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 shadow-lg shadow-blue-600/30">
              <BrainCircuit className="h-7 w-7" />
            </div>

            <div>
              <h1 className="text-xl font-bold tracking-wide">
                CreditLens
              </h1>
              <p className="text-xs text-slate-400">
                Alternative Credit Intelligence
              </p>
            </div>
          </div>

          <div className="mb-8">
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-blue-400/20 bg-blue-400/10">
              <ShieldCheck className="h-6 w-6 text-blue-400" />
            </div>

            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
              Authorized Personnel Only
            </p>

            <h2 className="mt-3 text-3xl font-bold">
              Admin Sign In
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-400">
              Sign in with your authorized administrator account
              to review applicant information and submitted documents.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Administrator Email
              </label>

              <div className="relative">
                <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />

                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter administrator email"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-300">
                Password
              </label>

              <div className="relative">
                <LockKeyhole className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />

                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className={inputClass}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm leading-6 text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Verifying access...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  Sign In to Admin Portal
                </>
              )}
            </button>

          </form>

          <div className="mt-7 border-t border-white/10 pt-5">
            <p className="text-center text-xs leading-5 text-slate-500">
              Access is restricted to accounts authorized in the
              CreditLens reviewer database. Admin registration is disabled.
            </p>
          </div>

        </div>
      </div>
    </div>
  )
}

export default AdminLogin
