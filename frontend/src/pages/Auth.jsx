
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BrainCircuit,
  ShieldCheck,
  Mail,
  LockKeyhole,
  UserRound,
  Phone,
  Eye,
  EyeOff,
  ArrowRight,
  LoaderCircle,
  X,
  Clock,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

import {
  rememberAccount,
  getSavedAccounts,
  removeSavedAccount,
} from '../services/savedAccounts'

function Auth() {
  const navigate = useNavigate()

  const [mode, setMode] = useState('login')
  const [fullName, setFullName] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // Saved account identities on this browser.
  const [savedAccounts, setSavedAccounts] = useState(
    () => getSavedAccounts()
  )

  // Check existing Supabase session.
  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return

      if (error) {
        setError(error.message)
        return
      }

      if (data.session) {
        navigate('/dashboard', { replace: true })
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        active &&
        session &&
        (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY')
      ) {
        navigate('/dashboard', { replace: true })
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [navigate])

  // Change between login and signup.
  const switchMode = (nextMode) => {
    setMode(nextMode)
    setError('')
    setMessage('')
    setPassword('')
  }

  // Select a previously used account.
  const selectSavedAccount = (account) => {
    setEmail(account.email)
    setPassword('')
    setFullName(account.fullName || '')
    setError('')
    setMessage('')
    setMode('login')
  }

  // Remove an account identity from this browser.
  const handleRemoveSavedAccount = (accountEmail) => {
    removeSavedAccount(accountEmail)
    setSavedAccounts(getSavedAccounts())

    if (email.toLowerCase() === accountEmail.toLowerCase()) {
      setEmail('')
      setPassword('')
    }
  }

  // Submit login or signup.
  const handleSubmit = async (event) => {
    event.preventDefault()

    setError('')
    setMessage('')
    setLoading(true)

    try {
      if (mode === 'signup') {

        if (!fullName.trim()) {
          throw new Error('Please enter your full name.')
        }

        const { data, error: signupError } =
          await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: {
                full_name: fullName.trim(),
                mobile_number: mobileNumber.trim(),
              },
              emailRedirectTo: `${window.location.origin}/auth`,
            },
          })

        if (signupError) throw signupError

        if (data.session) {
          rememberAccount(
            data.user?.email || email,
            fullName.trim()
          )

          setSavedAccounts(getSavedAccounts())

          navigate('/dashboard', { replace: true })
        } else {
          setMessage(
            'Account created! Please verify your email before signing in.'
          )

          setMode('login')
          setPassword('')
        }

      } else {

        const { data, error: loginError } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          })

        if (loginError) throw loginError

        // Remember the account after successful login.
        rememberAccount(
          data.user?.email || email,
          data.user?.user_metadata?.full_name || ''
        )

        setSavedAccounts(getSavedAccounts())

        navigate('/dashboard', { replace: true })
      }

    } catch (err) {
      setError(
        err.message || 'Something went wrong. Please try again.'
      )
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-white/10 bg-slate-900/80 py-3.5 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20'

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070D1A] px-4 py-10 text-white">

      {/* BACKGROUND EFFECTS */}

      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 top-10 h-96 w-96 rounded-full bg-blue-600/10 blur-[120px]" />
        <div className="absolute -right-20 bottom-0 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl overflow-hidden rounded-3xl border border-white/10 bg-slate-900/60 shadow-2xl shadow-black/40 backdrop-blur-xl lg:grid-cols-2">

        {/* LEFT BRANDING PANEL */}

        <div className="hidden flex-col justify-between border-r border-white/10 bg-gradient-to-br from-blue-950/70 via-slate-950 to-slate-900 p-12 lg:flex">

          <div>

            <div className="flex items-center gap-3">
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

            <div className="mt-24">

              <span className="inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-400/10 px-4 py-2 text-xs font-medium text-blue-300">
                <ShieldCheck className="h-4 w-4" />
                Secure financial access
              </span>

              <h2 className="mt-7 text-4xl font-bold leading-tight">
                Your financial profile.

                <span className="mt-2 block bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-transparent">
                  A clearer perspective.
                </span>
              </h2>

              <p className="mt-6 max-w-md text-sm leading-7 text-slate-400">
                Access your credit assessment, manage your
                applications and explore your financial profile
                through CreditLens.
              </p>

            </div>

          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-cyan-400" />

              <div>
                <p className="text-sm font-semibold">
                  Your account, your information
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Secure authentication and private account access.
                </p>
              </div>
            </div>
          </div>

        </div>

        {/* RIGHT AUTHENTICATION PANEL */}

        <div className="flex items-center justify-center p-7 sm:p-12">

          <div className="w-full max-w-md">

            {/* MOBILE LOGO */}

            <div className="mb-9 flex items-center gap-3 lg:hidden">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600">
                <BrainCircuit className="h-6 w-6" />
              </div>

              <div>
                <p className="font-bold">CreditLens</p>
                <p className="text-xs text-slate-400">
                  Alternative Credit Intelligence
                </p>
              </div>
            </div>

            {/* PAGE HEADING */}

            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-blue-400">
                {mode === 'login' ? 'Welcome back' : 'Get started'}
              </p>

              <h2 className="mt-3 text-3xl font-bold">
                {mode === 'login'
                  ? 'Sign in to your account'
                  : 'Create your account'}
              </h2>

              <p className="mt-3 text-sm text-slate-400">
                {mode === 'login'
                  ? 'Enter your credentials to access CreditLens.'
                  : 'Register to manage your financial assessments.'}
              </p>
            </div>

            {/* LOGIN / SIGNUP SWITCH */}

            <div className="mt-8 grid grid-cols-2 rounded-xl border border-white/10 bg-slate-950/70 p-1">

              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-lg py-3 text-sm font-semibold transition ${
                  mode === 'login'
                    ? 'bg-blue-600 text-white shadow-lg'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign In
              </button>

              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`rounded-lg py-3 text-sm font-semibold transition ${
                  mode === 'signup'
                    ? 'bg-blue-600 text-white shadow-lg'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign Up
              </button>

            </div>

            {/* SAVED ACCOUNTS */}

            {mode === 'login' && savedAccounts.length > 0 && (

              <div className="mt-6">

                <div className="mb-3 flex items-center gap-2">
                  <Clock className="h-4 w-4 text-blue-400" />

                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Saved accounts on this device
                  </p>
                </div>

                <div className="space-y-2">

                  {savedAccounts.map((account) => (

                    <div
                      key={account.email}
                      className={`flex items-center gap-2 rounded-xl border p-2 transition ${
                        email.toLowerCase() === account.email.toLowerCase()
                          ? 'border-blue-400/40 bg-blue-500/10'
                          : 'border-white/10 bg-white/[0.03]'
                      }`}
                    >

                      <button
                        type="button"
                        onClick={() => selectSavedAccount(account)}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-white/5"
                      >

                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600/20 text-sm font-bold text-blue-300">
                          {(account.fullName || account.email)
                            .charAt(0)
                            .toUpperCase()}
                        </span>

                        <span className="min-w-0 flex-1">

                          <span className="block truncate text-sm font-semibold text-white">
                            {account.fullName || 'Saved account'}
                          </span>

                          <span className="block truncate text-xs text-slate-400">
                            {account.email}
                          </span>

                        </span>

                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveSavedAccount(account.email)
                        }
                        title="Remove saved account from this device"
                        aria-label={`Remove ${account.email}`}
                        className="rounded-lg p-2 text-slate-500 transition hover:bg-red-500/10 hover:text-red-300"
                      >
                        <X className="h-4 w-4" />
                      </button>

                    </div>

                  ))}

                </div>

                <p className="mt-2 text-xs text-slate-500">
                  Select an account to fill its email. Enter your password to sign in.
                </p>

              </div>

            )}

            {/* ERROR MESSAGE */}

            {error && (
              <div className="mt-5 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">
                {error}
              </div>
            )}

            {/* SUCCESS MESSAGE */}

            {message && (
              <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm leading-6 text-emerald-300">
                {message}
              </div>
            )}

            {/* AUTHENTICATION FORM */}

            <form onSubmit={handleSubmit} className="mt-7 space-y-5">

              {mode === 'signup' && (
                <>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-300">
                      Full name
                    </label>

                    <div className="relative">
                      <UserRound className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />

                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter your full name"
                        className={inputClass}
                        autoComplete="name"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-300">
                      Mobile number
                    </label>

                    <div className="relative">
                      <Phone className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />

                      <input
                        type="tel"
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="Enter mobile number"
                        className={inputClass}
                        autoComplete="tel"
                      />
                    </div>
                  </div>

                </>
              )}

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-300">
                  Email address
                </label>

                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />

                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={inputClass}
                    autoComplete="email"
                    required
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
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={`${inputClass} pr-12`}
                    autoComplete={
                      mode === 'login'
                        ? 'current-password'
                        : 'new-password'
                    }
                    minLength={8}
                    required
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword
                      ? <EyeOff className="h-4 w-4" />
                      : <Eye className="h-4 w-4" />}
                  </button>

                </div>

                {mode === 'signup' && (
                  <p className="mt-2 text-xs text-slate-500">
                    Use at least 8 characters.
                  </p>
                )}
              </div>

              {/* SUBMIT BUTTON */}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-4 font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <LoaderCircle className="h-5 w-5 animate-spin" />
                    Please wait...
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                    <ArrowRight className="h-5 w-5" />
                  </>
                )}
              </button>

            </form>

            <p className="mt-7 text-center text-xs leading-6 text-slate-500">
              By continuing, you agree to use CreditLens responsibly.
              Your account gives you access to an indicative assessment,
              not an automatic loan approval.
            </p>

          </div>

        </div>

      </div>

    </div>
  )
}

export default Auth
