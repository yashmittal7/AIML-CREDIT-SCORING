
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  UserRound,
  Repeat,
  UserPlus,
  LogOut,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-react'
import { supabase } from '../lib/supabase'

function AccountActions() {
  const navigate = useNavigate()

  const [name, setName] = useState('CreditLens User')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function loadAccount() {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (!active) return

      if (userError || !user) {
        navigate('/auth', { replace: true })
        return
      }

      setEmail(user.email || '')

      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user.id)
        .maybeSingle()

      if (!active) return

      setName(
        profile?.full_name ||
        user.user_metadata?.full_name ||
        user.email?.split('@')[0] ||
        'CreditLens User'
      )
    }

    loadAccount()

    return () => {
      active = false
    }
  }, [navigate])

  async function handleSignOut(action) {
    setError('')
    setLoading(true)

    try {
      const { error: signOutError } =
        await supabase.auth.signOut()

      if (signOutError) throw signOutError

      // Both actions end the current session.
      // The Auth page offers both Sign In and Sign Up.
      navigate('/auth', { replace: true })

    } catch (err) {
      setError(err.message || 'Unable to sign out.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="relative z-30 border-b border-white/10 bg-slate-900/90">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">

        {/* ACCOUNT IDENTITY */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600/20 text-blue-300">
            <UserRound className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">
              Welcome, {name}
            </p>
            <p className="truncate text-xs text-slate-400">
              {email}
            </p>
          </div>

          <span className="hidden items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300 sm:inline-flex">
            <ShieldCheck className="h-3 w-3" />
            Signed in
          </span>
        </div>

        {/* ALWAYS VISIBLE ACCOUNT ACTIONS */}
        <div className="flex flex-wrap items-center gap-2">

          <button
            type="button"
            onClick={() => navigate('/profile')}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10 sm:text-sm"
          >
            <UserRound className="h-4 w-4" />
            My Profile
          </button>

          <button
            type="button"
            onClick={() => handleSignOut('switch')}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-400/30 bg-blue-500/10 px-3 py-2.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/20 sm:text-sm"
          >
            {loading
              ? <LoaderCircle className="h-4 w-4 animate-spin" />
              : <UserPlus className="h-4 w-4" />}
            Switch / Add Account
          </button>

          <button
            type="button"
            onClick={() => handleSignOut('logout')}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 sm:text-sm"
          >
            {loading
              ? <LoaderCircle className="h-4 w-4 animate-spin" />
              : <LogOut className="h-4 w-4" />}
            Sign Out
          </button>

        </div>

        {error && (
          <p className="w-full text-right text-xs text-red-400">
            {error}
          </p>
        )}

      </div>
    </section>
  )
}

export default AccountActions
