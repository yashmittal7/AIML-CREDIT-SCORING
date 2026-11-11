
import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'

function ProtectedRoute() {
  const [status, setStatus] = useState('loading')
  const location = useLocation()

  useEffect(() => {
    let active = true

    const checkSession = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (!active) return

      if (error) {
        setStatus('unauthenticated')
        return
      }

      setStatus(
        data.session ? 'authenticated' : 'unauthenticated'
      )
    }

    checkSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setStatus(
          session ? 'authenticated' : 'unauthenticated'
        )
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <p className="text-sm text-slate-400">
          Verifying your secure session...
        </p>
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return (
      <Navigate
        to="/auth"
        replace
        state={{ from: location }}
      />
    )
  }

  return <Outlet />
}

export default ProtectedRoute
