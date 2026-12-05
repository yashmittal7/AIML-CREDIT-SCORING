
import { useNavigate } from 'react-router-dom'
import {
  BrainCircuit,
  UserRound,
  ShieldCheck,
  ArrowRight,
  LockKeyhole,
} from 'lucide-react'

function PortalSelect() {
  const navigate = useNavigate()

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-5 py-12 text-white">

      {/* Background */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -left-32 top-10 h-96 w-96 rounded-full bg-blue-600/15 blur-[120px]" />
        <div className="absolute -right-20 bottom-0 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-4xl">

        {/* Logo */}
        <div className="mb-14 flex flex-col items-center text-center">

          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600 shadow-lg shadow-blue-600/30">
            <BrainCircuit className="h-9 w-9" />
          </div>

          <h1 className="mt-5 text-3xl font-bold tracking-tight">
            CreditLens
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            NBCFDC Alternative Credit Intelligence
          </p>

          <div className="mt-8">
            <h2 className="text-3xl font-bold sm:text-4xl">
              Beneficiary credit scoring with income verification layer for direct digital lending
            </h2>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-slate-400">
              A secure platform for beneficiary credit assessment,
              financial document verification and application review.
            </p>
          </div>

        </div>

        {/* Portal Selection */}
        <div className="grid gap-6 md:grid-cols-2">

          {/* APPLICANT PORTAL */}

          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="group rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-left transition duration-300 hover:-translate-y-1 hover:border-blue-400/50 hover:bg-blue-500/[0.08] sm:p-9"
          >

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-300">
              <UserRound className="h-7 w-7" />
            </div>

            <h3 className="mt-7 text-2xl font-bold">
              Applicant Portal
            </h3>

            <p className="mt-3 text-sm leading-7 text-slate-400">
              For beneficiaries seeking financial assistance.
              Create an account, submit your financial details,
              upload supporting documents and track your application.
            </p>

            <div className="mt-7 flex items-center justify-between">

              <span className="text-sm font-semibold text-blue-300">
                Applicant Login / Sign Up
              </span>

              <ArrowRight className="h-5 w-5 text-blue-300 transition group-hover:translate-x-1" />

            </div>

          </button>

          {/* ADMIN PORTAL */}

          <button
            type="button"
            onClick={() => navigate('/admin/login')}
            className="group rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-left transition duration-300 hover:-translate-y-1 hover:border-emerald-400/50 hover:bg-emerald-500/[0.08] sm:p-9"
          >

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="h-7 w-7" />
            </div>

            <h3 className="mt-7 text-2xl font-bold">
              Admin Portal
            </h3>

            <p className="mt-3 text-sm leading-7 text-slate-400">
              Restricted access for authorized CreditLens administrators.
              Review beneficiary applications, inspect documents
              and manage verification decisions.
            </p>

            <div className="mt-7 flex items-center justify-between">

              <span className="text-sm font-semibold text-emerald-300">
                Administrator Login
              </span>

              <ArrowRight className="h-5 w-5 text-emerald-300 transition group-hover:translate-x-1" />

            </div>

          </button>

        </div>

        {/* SECURITY NOTICE */}

        <div className="mt-9 flex items-center justify-center gap-2 text-center text-xs text-slate-500">

          <LockKeyhole className="h-4 w-4" />

          Secure access with role-based permissions

        </div>

        <p className="mt-8 text-center text-xs text-slate-600">
          CreditLens — NBCFDC Assessment Prototype
        </p>

      </div>

    </div>
  )
}

export default PortalSelect
