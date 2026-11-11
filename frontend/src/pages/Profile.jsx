
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  UserRound,
  Mail,
  Phone,
  ShieldCheck,
  Save,
  LoaderCircle,
  LogOut,
  UserPlus,
  Repeat,
  CheckCircle2,
} from 'lucide-react'
import { supabase } from '../lib/supabase'

function Profile() {
  const navigate = useNavigate()

  const [user, setUser] = useState(null)
  const [fullName, setFullName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [action, setAction] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true

    async function loadProfile() {
      try {
        const {
          data: { user: currentUser },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError) throw userError

        if (!currentUser) {
          navigate('/auth', { replace: true })
          return
        }

        const { data: profile, error: profileError } =
          await supabase
            .from('profiles')
            .select('full_name, mobile_number')
            .eq('id', currentUser.id)
            .maybeSingle()

        if (profileError) throw profileError
        if (!active) return

        setUser(currentUser)
        setFullName(
          profile?.full_name ||
          currentUser.user_metadata?.full_name ||
          ''
        )
        setMobileNumber(profile?.mobile_number || '')

      } catch (err) {
        if (active) setError(err.message)
      } finally {
        if (active) setLoading(false)
      }
    }

    loadProfile()

    return () => {
      active = false
    }
  }, [navigate])

  async function handleSave(event) {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (!fullName.trim()) {
      setError('Please enter your full name.')
      return
    }

    setSaving(true)

    try {
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          mobile_number: mobileNumber.trim() || null,
        })
        .eq('id', user.id)

      if (updateError) throw updateError

      setSuccess('Profile updated successfully.')
    } catch (err) {
      setError(err.message || 'Unable to update profile.')
    } finally {
      setSaving(false)
    }
  }

  async function handleAccountAction(type) {
    setError('')
    setSuccess('')
    setAction(type)

    try {
      const { error: logoutError } =
      await supabase.auth.signOut({ scope: 'local' })

      if (logoutError) throw logoutError

      // One active user session per browser.
      // The user can now log in or sign up with another email.
      navigate('/auth', { replace: true })

    } catch (err) {
      setError(err.message || 'Unable to complete account action.')
      setAction('')
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <LoaderCircle className="h-6 w-6 animate-spin text-blue-400" />
        <span className="ml-3 text-sm text-slate-400">
          Loading your account...
        </span>
      </div>
    )
  }

  const inputClass =
    'w-full rounded-xl border border-white/10 bg-slate-900 py-3 pl-11 pr-4 text-sm text-white outline-none focus:border-blue-500'

  return (
    <div className="min-h-screen bg-slate-950 px-5 py-10 text-white">
      <div className="mx-auto max-w-3xl">

        <button
          onClick={() => navigate('/dashboard')}
          className="mb-8 flex items-center gap-2 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </button>

        <p className="text-sm font-semibold uppercase tracking-widest text-blue-400">
          Account settings
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          My Profile
        </h1>

        <p className="mt-2 text-sm text-slate-400">
          Manage your CreditLens account and personal information.
        </p>

        {error && (
          <div className="mt-6 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {success && (
          <div className="mt-6 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            {success}
          </div>
        )}

        {/* ACCOUNT DETAILS */}
        <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-6 sm:p-8">

          <div className="flex items-center gap-4 border-b border-white/10 pb-7">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-300">
              <UserRound className="h-8 w-8" />
            </div>

            <div className="min-w-0">
              <h2 className="text-xl font-semibold">
                {fullName || 'CreditLens User'}
              </h2>

              <p className="mt-1 truncate text-sm text-slate-400">
                {user?.email}
              </p>

              <div className="mt-2 flex items-center gap-1 text-xs text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified account
              </div>
            </div>
          </div>

          <form onSubmit={handleSave} className="mt-7 space-y-6">

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                Full name
              </label>

              <div className="relative">
                <UserRound className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  className={inputClass}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                Email address
              </label>

              <div className="relative">
                <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  className={`${inputClass} cursor-not-allowed opacity-60`}
                  value={user?.email || ''}
                  readOnly
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                Mobile number
              </label>

              <div className="relative">
                <Phone className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  className={inputClass}
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="Enter mobile number"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || !user}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 font-semibold hover:bg-blue-500 disabled:opacity-50"
            >
              {saving
                ? <LoaderCircle className="h-5 w-5 animate-spin" />
                : <Save className="h-5 w-5" />}
              {saving ? 'Saving...' : 'Save profile changes'}
            </button>
          </form>
        </div>

        {/* ACCOUNT MANAGEMENT */}
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-6">

          <h2 className="text-lg font-semibold">
            Account management
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            Manage your access to CreditLens.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">

            <button
              onClick={() => handleAccountAction('switch')}
              disabled={Boolean(action) || !user}
              className="flex items-center justify-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/10 px-4 py-4 text-sm font-semibold text-blue-300 hover:bg-blue-500/20 disabled:opacity-50"
            >
              {action === 'switch'
                ? <LoaderCircle className="h-4 w-4 animate-spin" />
                : <Repeat className="h-4 w-4" />}
              Switch account
            </button>

            <button
              onClick={() => handleAccountAction('add')}
              disabled={Boolean(action) || !user}
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-4 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {action === 'add'
                ? <LoaderCircle className="h-4 w-4 animate-spin" />
                : <UserPlus className="h-4 w-4" />}
              Add another account
            </button>

          </div>

          <p className="mt-3 text-xs leading-5 text-slate-500">
            Both actions sign out your current account first. You can then
            sign in with another account or select Sign Up to create one.
            Only one account is active in this browser at a time.
          </p>

          <div className="mt-6 border-t border-white/10 pt-6">

            <button
              onClick={() => handleAccountAction('logout')}
              disabled={Boolean(action) || !user}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-4 text-sm font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
            >
              {action === 'logout'
                ? <LoaderCircle className="h-4 w-4 animate-spin" />
                : <LogOut className="h-4 w-4" />}
              Sign out of CreditLens
            </button>

          </div>
        </div>

        <p className="mt-8 text-center text-xs text-slate-600">
          CreditLens — NBCFDC Assessment Prototype
        </p>

      </div>
    </div>
  )
}

export default Profile
