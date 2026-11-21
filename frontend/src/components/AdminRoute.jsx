
import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { supabase } from '../lib/supabase'

function AdminRoute() {
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true

    async function verifyAdmin() {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession()

        if (sessionError) throw sessionError

        if (!session) {
          if (active) setStatus('unauthenticated')
          return
        }

        const { data: isReviewer, error: reviewerError } =
          await supabase.rpc('is_document_reviewer')

        if (reviewerError) throw reviewerError

        if (active) {
          setStatus(isReviewer === true ? 'authorized' : 'unauthorized')
        }
      } catch (error) {
        console.error('Admin access verification failed:', error)

        if (active) setStatus('error')
      }
    }

    verifyAdmin()

    return () => {
      active = false
    }
  }, [])

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        Verifying administrator permissions...
      </div>
    )
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/admin/login" replace />
  }

  if (status === 'unauthorized') {
    return <Navigate to="/" replace />
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-5 text-white">
        <h2 className="text-xl font-bold">
          Unable to verify admin access
        </h2>
        <p className="text-sm text-slate-400">
          Please try signing in again.
        </p>
        <button
          onClick={() => window.location.href = '/admin/login'}
          className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold"
        >
          Return to Admin Login
        </button>
      </div>
    )
  }

  return <Outlet />
}

export default AdminRoute
