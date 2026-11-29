import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  Landmark,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react'
import { supabase } from '../lib/supabase'

const PM_SURAJ_URL = 'https://pmsuraj.dosje.gov.in/'
const NBCFDC_HOW_TO_APPLY_URL = 'https://nbcfdc.gov.in/nbcfdc/web/howapply'
const NBCFDC_PARTNER_BANKS_URL = 'https://nbcfdc.gov.in/nbcfdc/web/bank'

// Official NBCFDC partner directory, accessed 29 November 2026 (page last updated 27 November 2026).
// C = NBCFDC Concessional Scheme; V = VISVAS. These flags mean programme participation,
// not a lender's credit approval criteria. Keep each institution's state and scheme flags intact.
const PARTNER_BANKS = [
  { id: 'sbi', dbCategory: 'public_sector_bank', name: 'State Bank of India', shortName: 'SBI', website: 'https://bank.sbi/', schemes: ['V'], coverage: 'Pan India' },
  { id: 'bank-of-baroda', dbCategory: 'public_sector_bank', name: 'Bank of Baroda', shortName: 'BoB', website: 'https://www.bankofbaroda.in/', schemes: ['C', 'V'], coverage: 'Pan India' },
  { id: 'bank-of-india', dbCategory: 'public_sector_bank', name: 'Bank of India', shortName: 'BOI', website: 'https://bankofindia.co.in/', schemes: ['V'], coverage: 'Pan India' },
  { id: 'bank-of-maharashtra', dbCategory: 'public_sector_bank', name: 'Bank of Maharashtra', shortName: 'BoM', website: 'https://bankofmaharashtra.in/', schemes: ['C', 'V'], coverage: 'Pan India' },
  { id: 'canara-bank', dbCategory: 'public_sector_bank', name: 'Canara Bank', shortName: 'Canara', website: 'https://canarabank.com/', schemes: ['C', 'V'], coverage: 'Pan India' },
  { id: 'central-bank-of-india', dbCategory: 'public_sector_bank', name: 'Central Bank of India', shortName: 'CBI', website: 'https://www.centralbankofindia.co.in/en', schemes: ['V'], coverage: 'Pan India' },
  { id: 'indian-overseas-bank', dbCategory: 'public_sector_bank', name: 'Indian Overseas Bank', shortName: 'IOB', website: 'https://www.iob.in/', schemes: ['V'], coverage: 'Pan India' },
  { id: 'indian-bank', dbCategory: 'public_sector_bank', name: 'Indian Bank', shortName: 'Indian Bank', website: 'https://www.indianbank.in/', schemes: ['V'], coverage: 'Pan India' },
  { id: 'punjab-national-bank', dbCategory: 'public_sector_bank', name: 'Punjab National Bank', shortName: 'PNB', website: 'https://www.pnbindia.in/Home.aspx', schemes: ['C', 'V'], coverage: 'Pan India' },
  { id: 'union-bank-of-india', dbCategory: 'public_sector_bank', name: 'Union Bank of India', shortName: 'Union Bank', website: 'https://www.unionbankofindia.co.in/english/home.aspx', schemes: ['C', 'V'], coverage: 'Pan India' },
  { id: 'punjab-and-sind-bank', dbCategory: 'public_sector_bank', name: 'Punjab & Sind Bank', shortName: 'PSB', website: 'https://punjabandsindbank.co.in/', schemes: ['V'], coverage: 'Pan India' },
  { id: 'uco-bank', dbCategory: 'public_sector_bank', name: 'UCO Bank', shortName: 'UCO Bank', website: 'https://www.ucobank.com/Hindi/homehindi.aspx', schemes: ['V'], coverage: 'Pan India' },
  { id: 'andhra-pragathi-grameena-bank', dbCategory: 'regional_rural_bank', name: 'Andhra Pragathi Grameena Bank', shortName: 'APGB', website: 'https://www.apgb.in/', schemes: ['C', 'V'], state: 'Andhra Pradesh', coverage: 'Andhra Pradesh' },
  { id: 'andhra-pradesh-grameena-vikas-bank', dbCategory: 'regional_rural_bank', name: 'Andhra Pradesh Grameena Vikas Bank', shortName: 'APGVB', website: 'https://apgvb.in/', schemes: ['C', 'V'], state: 'Andhra Pradesh', coverage: 'Andhra Pradesh' },
  { id: 'chaitanya-godavari-grameena-bank', dbCategory: 'regional_rural_bank', name: 'Chaitanya Godavari Grameena Bank', shortName: 'CGGB', website: 'https://cggb.in/', schemes: ['V'], state: 'Andhra Pradesh', coverage: 'Andhra Pradesh' },
  { id: 'saptagiri-grameena-bank', dbCategory: 'regional_rural_bank', name: 'Saptagiri Grameena Bank', shortName: 'Saptagiri', website: 'https://www.saptagirigrameenabank.in/', schemes: ['C', 'V'], state: 'Andhra Pradesh', coverage: 'Andhra Pradesh' },
  { id: 'arunachal-pradesh-rural-bank', dbCategory: 'regional_rural_bank', name: 'Arunachal Pradesh Rural Bank', shortName: 'APRB', website: 'https://www.apruralbank.com/', schemes: ['C', 'V'], state: 'Arunachal Pradesh', coverage: 'Arunachal Pradesh' },
  { id: 'assam-gramin-vikash-bank', dbCategory: 'regional_rural_bank', name: 'Assam Gramin Vikash Bank', shortName: 'AGVB', website: 'http://www.agvbank.co.in/', schemes: ['C', 'V'], state: 'Assam', coverage: 'Assam' },
  { id: 'dakshin-bihar-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Dakshin Bihar Gramin Bank', shortName: 'DBGB', website: 'http://www.dbgb.in/', schemes: ['C', 'V'], state: 'Bihar', coverage: 'Bihar' },
  { id: 'uttar-bihar-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Uttar Bihar Gramin Bank', shortName: 'UBGB', website: 'https://www.ubgb.in/', schemes: ['V'], state: 'Bihar', coverage: 'Bihar' },
  { id: 'chhattisgarh-rajya-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Chhattisgarh Rajya Gramin Bank', shortName: 'CGB', website: 'https://www.cgbank.in/', schemes: ['C', 'V'], state: 'Chhattisgarh', coverage: 'Chhattisgarh' },
  { id: 'baroda-gujarat-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Baroda Gujarat Gramin Bank', shortName: 'BGGB', website: 'https://www.bggb.in/', schemes: ['C', 'V'], state: 'Gujarat', coverage: 'Gujarat' },
  { id: 'saurashtra-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Saurashtra Gramin Bank', shortName: 'SGB', website: 'https://www.sgbrrb.org/', schemes: ['C', 'V'], state: 'Gujarat', coverage: 'Gujarat' },
  { id: 'sarva-haryana-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Sarva Haryana Gramin Bank', shortName: 'SHGB', website: 'https://www.shgb.co.in/', schemes: ['C', 'V'], state: 'Haryana', coverage: 'Haryana' },
  { id: 'himachal-pradesh-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Himachal Pradesh Gramin Bank', shortName: 'HPGB', website: 'https://www.hpgb.in/', schemes: ['C', 'V'], state: 'Himachal Pradesh', coverage: 'Himachal Pradesh' },
  { id: 'ellaquai-dehati-bank', dbCategory: 'regional_rural_bank', name: 'Ellaquai Dehati Bank', shortName: 'EDB', website: 'https://www.edb.org.in/', schemes: ['V'], state: 'Jammu & Kashmir', coverage: 'Jammu & Kashmir' },
  { id: 'jk-grameen-bank', dbCategory: 'regional_rural_bank', name: 'J&K Grameen Bank', shortName: 'JKGB', website: 'https://www.jkgb.in/', schemes: ['C', 'V'], state: 'Jammu & Kashmir', coverage: 'Jammu & Kashmir' },
  { id: 'jharkhand-rajya-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Jharkhand Rajya Gramin Bank', shortName: 'JRGB', website: 'https://www.jrgb.in/', schemes: ['C', 'V'], state: 'Jharkhand', coverage: 'Jharkhand' },
  { id: 'karnataka-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Karnataka Gramin Bank', shortName: 'KGB', website: 'https://www.karnatakagraminbank.com/', schemes: ['C', 'V'], state: 'Karnataka', coverage: 'Karnataka' },
  { id: 'karnataka-vikas-grameena-bank', dbCategory: 'regional_rural_bank', name: 'Karnataka Vikas Grameena Bank', shortName: 'KVGB', website: 'https://www.kvgbank.com/', schemes: ['C', 'V'], state: 'Karnataka', coverage: 'Karnataka' },
  { id: 'kerala-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Kerala Gramin Bank', shortName: 'KGB', website: 'https://www.keralagbank.com/', schemes: ['V'], state: 'Kerala', coverage: 'Kerala' },
  { id: 'madhya-pradesh-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Madhya Pradesh Gramin Bank', shortName: 'MPGB', website: 'https://mpgb.co.in/', schemes: ['C', 'V'], state: 'Madhya Pradesh', coverage: 'Madhya Pradesh' },
  { id: 'madhyanchal-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Madhyanchal Gramin Bank', shortName: 'MGB', website: 'https://www.mgbank.co.in/', schemes: ['C', 'V'], state: 'Madhya Pradesh', coverage: 'Madhya Pradesh' },
  { id: 'maharashtra-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Maharashtra Gramin Bank', shortName: 'MahaGB', website: 'https://www.mahagramin.in/', schemes: ['C', 'V'], state: 'Maharashtra', coverage: 'Maharashtra' },
  { id: 'vidharbha-konkan-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Vidharbha Konkan Gramin Bank', shortName: 'VKGB', website: 'https://www.vkgb.co.in/', schemes: ['V'], state: 'Maharashtra', coverage: 'Maharashtra' },
  { id: 'manipur-rural-bank', dbCategory: 'regional_rural_bank', name: 'Manipur Rural Bank', shortName: 'MRB', website: 'https://manipurruralbank.com/', schemes: ['C', 'V'], state: 'Manipur', coverage: 'Manipur' },
  { id: 'meghalaya-rural-bank', dbCategory: 'regional_rural_bank', name: 'Meghalaya Rural Bank', shortName: 'Meghalaya RB', website: 'http://www.meghalayagruralbank.co.in/', schemes: ['C', 'V'], state: 'Meghalaya', coverage: 'Meghalaya' },
  { id: 'mizoram-rural-bank', dbCategory: 'regional_rural_bank', name: 'Mizoram Rural Bank', shortName: 'MRB', website: 'https://www.mizoramruralbank.in/', schemes: ['C', 'V'], state: 'Mizoram', coverage: 'Mizoram' },
  { id: 'nagaland-rural-bank', dbCategory: 'regional_rural_bank', name: 'Nagaland Rural Bank', shortName: 'NRB', website: 'https://www.nagalandruralbank.com/', schemes: ['V'], state: 'Nagaland', coverage: 'Nagaland' },
  { id: 'odisha-gramya-bank', dbCategory: 'regional_rural_bank', name: 'Odisha Gramya Bank', shortName: 'OGB', website: 'https://www.odishabank.in/', schemes: ['V'], state: 'Odisha', coverage: 'Odisha' },
  { id: 'utkal-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Utkal Grameen Bank', shortName: 'UGB', website: 'https://www.utkalgrameenbank.co.in/', schemes: ['V'], state: 'Odisha', coverage: 'Odisha' },
  { id: 'puduvai-bharathiar-grama-bank', dbCategory: 'regional_rural_bank', name: 'Puduvai Bharathiar Grama Bank', shortName: 'PBGB', website: 'http://www.puduvaibharathiargramabank.in/', schemes: ['C', 'V'], state: 'Puducherry', coverage: 'Puducherry' },
  { id: 'punjab-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Punjab Gramin Bank', shortName: 'PGB', website: 'http://www.pgb.org.in/', schemes: ['C', 'V'], state: 'Punjab', coverage: 'Punjab' },
  { id: 'baroda-rajasthan-kshetriya-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Baroda Rajasthan Kshetriya Gramin Bank', shortName: 'BRKGB', website: 'https://www.brkgb.com/', schemes: ['V'], state: 'Rajasthan', coverage: 'Rajasthan' },
  { id: 'rajasthan-marudhara-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Rajasthan Marudhara Gramin Bank', shortName: 'RMGB', website: 'https://www.rmgb.in/', schemes: ['C', 'V'], state: 'Rajasthan', coverage: 'Rajasthan' },
  { id: 'tamil-nadu-grama-bank', dbCategory: 'regional_rural_bank', name: 'Tamil Nadu Grama Bank', shortName: 'TNGB', website: 'https://www.tamilnadugramabank.com/', schemes: ['C', 'V'], state: 'Tamil Nadu', coverage: 'Tamil Nadu' },
  { id: 'telangana-grameena-bank', dbCategory: 'regional_rural_bank', name: 'Telangana Grameena Bank', shortName: 'TGB', website: 'https://tgbhyd.in/', schemes: ['C', 'V'], state: 'Telangana', coverage: 'Telangana' },
  { id: 'tripura-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Tripura Gramin Bank', shortName: 'TGB', website: 'https://www.tripuragraminbank.org/', schemes: ['C', 'V'], state: 'Tripura', coverage: 'Tripura' },
  { id: 'aryavart-bank', dbCategory: 'regional_rural_bank', name: 'Aryavart Bank', shortName: 'Aryavart', website: 'https://www.aryavart-rrb.com/', schemes: ['C', 'V'], state: 'Uttar Pradesh', coverage: 'Uttar Pradesh' },
  { id: 'baroda-up-bank', dbCategory: 'regional_rural_bank', name: 'Baroda UP Bank', shortName: 'Baroda UP', website: 'https://www.barodagraminbank.com/', schemes: ['C', 'V'], state: 'Uttar Pradesh', coverage: 'Uttar Pradesh' },
  { id: 'prathama-up-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Prathama UP Gramin Bank', shortName: 'PUPGB', website: 'https://www.prathamaupbank.com/', schemes: ['C', 'V'], state: 'Uttar Pradesh', coverage: 'Uttar Pradesh' },
  { id: 'uttarakhand-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Uttarakhand Gramin Bank', shortName: 'UGB', website: 'http://www.uttarakhandgraminbank.com/', schemes: ['C', 'V'], state: 'Uttarakhand', coverage: 'Uttarakhand' },
  { id: 'bangiya-gramin-vikas-bank', dbCategory: 'regional_rural_bank', name: 'Bangiya Gramin Vikas Bank', shortName: 'BGVB', website: 'https://www.bgvb.in/', schemes: ['V'], state: 'West Bengal', coverage: 'West Bengal' },
  { id: 'paschim-banga-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Paschim Banga Gramin Bank', shortName: 'PBGB', website: 'https://www.pbgbank.com/', schemes: ['V'], state: 'West Bengal', coverage: 'West Bengal' },
  { id: 'uttarbanga-kshetriya-gramin-bank', dbCategory: 'regional_rural_bank', name: 'Uttarbanga Kshetriya Gramin Bank', shortName: 'UKGB', website: 'https://www.ubkgb.org/', schemes: ['V'], state: 'West Bengal', coverage: 'West Bengal' },
]

// ANIK is listed by NBCFDC as an "Other" channel partner for VISVAS and
// identifies itself as an RBI-registered NBFC-MFI. Its own website states
// that it does not accept online loan applications; the process is branch-led.
const ANIK_PARTNER = {
  id: 'anik-financial-services',
  name: 'ANIK Financial Services Pvt. Ltd.',
  category: 'NBFC-MFI',
  website: 'https://www.anikfin.com/',
  schemes: ['V'],
  state: 'Maharashtra',
  onlineApplication: false,
}

const PROGRAMMES = [
  {
    id: 'concessional',
    code: 'C',
    label: 'NBCFDC Concessional Scheme',
    description: 'Channel partners marked C in the published NBCFDC directory.',
  },
  {
    id: 'visvas',
    code: 'V',
    label: 'VISVAS',
    description: 'Channel partners marked V in the published NBCFDC directory.',
  },
]

const CONSENT_TEXT =
  'I consent to CreditLens saving my selected lending route and institution. I understand that this prototype does not transmit my credit assessment, documents or personal information to the institution. I will complete the institution’s application through its official portal or branch process. The institution independently verifies eligibility and makes the final lending decision.'

function amount(value) {
  const numeric = Number(String(value ?? '').replace(/[₹,\s]/g, ''))
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  return numeric
}

function formatRupees(value) {
  if (value === null || value === undefined || value === '') return 'Not provided'
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return String(value)
  return `₹${numeric.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}


function normalizeStateName(value) {
  const state = String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
  const aliases = {
    'jammu and kashmir': 'jammu & kashmir',
    'jammu & kashmir': 'jammu & kashmir',
    'pondicherry': 'puducherry',
    'orissa': 'odisha',
    'uttaranchal': 'uttarakhand',
  }
  return aliases[state] || state
}

function buildRecommendationReasons(bank, programme, applicantState, assessment, monthlyIncome, requestedLoan) {
  if (!bank) return []
  const stateMatches = bank.dbCategory === 'regional_rural_bank'
    && normalizeStateName(bank.state) === normalizeStateName(applicantState)
  const score = assessment?.credit_score
  const risk = assessment?.risk_category || 'Not available'
  return [
    `${bank.name} is listed in NBCFDC's current partner directory for ${programme.label}.`,
    stateMatches
      ? `${bank.name} is a Regional Rural Bank listed for ${bank.state}, matching the applicant's selected state. CreditLens prioritizes state-level partners ahead of Pan-India banks; other RRBs in the same state may have an equivalent geographic match.`
      : 'This institution is a Pan-India Public Sector Bank listed for the selected programme. Other Pan-India partners with the same scheme flag have an equivalent published coverage match.',
    `Applicant profile context: CreditLens score ${score ?? 'not available'}/900, risk category ${risk}, stated monthly household income ${formatRupees(monthlyIncome)}, and requested amount ${formatRupees(requestedLoan)}. These are shown for transparency; they are not compared against bank-specific approval thresholds because comparable thresholds and approval-rate data are not published in the NBCFDC directory.`,
  ]
}

function anikIsInScope(formData) {
  // NBCFDC's current public channel-partner directory lists ANIK under Maharashtra.
  return String(formData?.state || '').trim().toLowerCase() === 'maharashtra'
}

function LenderCard({ lender, selected, onSelect, note }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full rounded-2xl border p-5 text-left transition ${
        selected
          ? 'border-blue-400 bg-blue-500/10 ring-2 ring-blue-400/20'
          : 'border-white/10 bg-slate-900/70 hover:border-white/20 hover:bg-slate-900'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/5 text-blue-300">
            {lender.category === 'NBFC-MFI' ? (
              <Building2 className="h-5 w-5" />
            ) : (
              <Landmark className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-white">{lender.name}</p>
            <p className="mt-1 text-xs text-slate-400">
              {lender.category || (lender.dbCategory === 'regional_rural_bank' ? `Regional Rural Bank · ${lender.state}` : 'Public Sector Bank · Pan-India channel partner')}
            </p>
          </div>
        </div>
        {selected ? (
          <CheckCircle2 className="h-5 w-5 shrink-0 text-blue-300" />
        ) : (
          <span className="mt-1 h-4 w-4 shrink-0 rounded-full border border-white/30" />
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {lender.schemes?.includes('C') && (
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            Concessional scheme
          </span>
        )}
        {lender.schemes?.includes('V') && (
          <span className="rounded-full bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-300">
            VISVAS
          </span>
        )}
        {lender.coverage && (
          <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-slate-400">
            {lender.coverage}
          </span>
        )}
      </div>
      {note && <p className="mt-3 text-xs leading-5 text-amber-200">{note}</p>}
    </button>
  )
}

function LendingOptions() {
  const { applicationId } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [application, setApplication] = useState(null)
  const [assessment, setAssessment] = useState(null)
  const [existingSelection, setExistingSelection] = useState(null)
  const [editingSelection, setEditingSelection] = useState(true)

  const [routeMode, setRouteMode] = useState('nbcfdc_portal')
  const [selectedProgramme, setSelectedProgramme] = useState('concessional')
  const [selectedLenderId, setSelectedLenderId] = useState('nbcfdc-pm-suraj')
  const [consentGiven, setConsentGiven] = useState(false)

  const loadPage = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      if (!applicationId) {
        throw new Error('Application ID is missing. Open lending options from a saved credit assessment.')
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError) throw userError
      if (!user) throw new Error('Your session has expired. Please sign in again.')

      const { data: applicationRow, error: applicationError } = await supabase
        .from('applications')
        .select('id, user_id, form_data, status, created_at')
        .eq('id', applicationId)
        .eq('user_id', user.id)
        .single()

      if (applicationError) throw applicationError
      if (applicationRow.status !== 'approved') {
        throw new Error('Lending options are available only after the application has been approved for assessment.')
      }

      const { data: assessmentRow, error: assessmentError } = await supabase
        .from('assessment_results')
        .select('id, application_id, credit_score, max_score, risk_category, default_probability, created_at')
        .eq('application_id', applicationId)
        .maybeSingle()

      if (assessmentError) throw assessmentError
      if (!assessmentRow) {
        throw new Error('No saved credit assessment was found for this application. Generate the assessment first.')
      }

      const { data: selectionRow, error: selectionError } = await supabase
        .from('lending_applications')
        .select('*')
        .eq('application_id', applicationId)
        .maybeSingle()

      // A missing table / migration is shown clearly rather than silently failing.
      if (selectionError && selectionError.code !== 'PGRST116') {
        if (selectionError.code === '42P01' || selectionError.code === 'PGRST205') {
          throw new Error('The Phase 3 Supabase table is not installed yet. Run the SQL file supplied with the Phase 3 package in Supabase SQL Editor, then refresh this page.')
        }
        throw selectionError
      }

      setApplication(applicationRow)
      setAssessment(assessmentRow)
      setExistingSelection(selectionRow || null)
      setEditingSelection(!selectionRow)

      if (selectionRow) {
        setSelectedProgramme(selectionRow.selected_programme || 'concessional')
        setRouteMode(selectionRow.route_type || 'nbcfdc_portal')
        setSelectedLenderId(selectionRow.lender_id || 'nbcfdc-pm-suraj')
      }
    } catch (loadError) {
      setError(loadError.message || 'Unable to load lending options.')
    } finally {
      setLoading(false)
    }
  }, [applicationId])

  useEffect(() => {
    loadPage()
  }, [loadPage])

  const formData = application?.form_data || {}
  const monthlyIncome = amount(formData.monthlyIncome)
  const requestedLoan = amount(formData.loanAmount)
  const selectedProgrammeDetails = PROGRAMMES.find(
    (programme) => programme.id === selectedProgramme
  ) || PROGRAMMES[0]

  const applicantState = normalizeStateName(formData.state)
  const anikAvailable = anikIsInScope(formData)

  const availableBanks = useMemo(() => {
    const code = selectedProgrammeDetails.code
    return PARTNER_BANKS.filter((bank) => bank.schemes.includes(code))
      .filter((bank) => bank.coverage === 'Pan India' || normalizeStateName(bank.state) === applicantState)
      .sort((first, second) => {
        const firstLocal = first.coverage === 'Pan India' ? 1 : 0
        const secondLocal = second.coverage === 'Pan India' ? 1 : 0
        if (firstLocal !== secondLocal) return firstLocal - secondLocal
        if (first.schemes.length !== second.schemes.length) {
          return second.schemes.length - first.schemes.length
        }
        return PARTNER_BANKS.indexOf(first) - PARTNER_BANKS.indexOf(second)
      })
  }, [selectedProgrammeDetails.code, applicantState])

  const recommendedBanks = availableBanks
  const topRecommendedBank = recommendedBanks[0] || null
  const recommendationReasons = useMemo(
    () => buildRecommendationReasons(topRecommendedBank, selectedProgrammeDetails, formData.state, assessment, monthlyIncome, requestedLoan),
    [topRecommendedBank, selectedProgrammeDetails, formData.state, assessment, monthlyIncome, requestedLoan]
  )
  const selectedLender = useMemo(() => {
    if (routeMode === 'nbcfdc_portal') {
      return {
        id: 'nbcfdc-pm-suraj',
        name: 'NBCFDC through PM-SURAJ',
        category: 'Government loan application portal',
        website: PM_SURAJ_URL,
        schemes: ['C', 'V'],
      }
    }
    if (routeMode === 'direct_nbfc') {
      return anikAvailable && selectedProgramme === 'visvas' ? ANIK_PARTNER : null
    }
    return availableBanks.find((bank) => bank.id === selectedLenderId) || null
  }, [routeMode, selectedLenderId, anikAvailable, selectedProgramme, availableBanks])

  function changeRoute(nextRoute) {
    setRouteMode(nextRoute)
    setSuccess('')
    setError('')
    if (nextRoute === 'nbcfdc_portal') {
      setSelectedLenderId('nbcfdc-pm-suraj')
    } else if (nextRoute === 'direct_bank' || nextRoute === 'recommended_bank') {
      setSelectedLenderId(availableBanks[0]?.id || '')
    } else if (nextRoute === 'direct_nbfc') {
      // ANIK is currently listed for VISVAS in Maharashtra only.
      setSelectedProgramme('visvas')
      setSelectedLenderId(anikAvailable ? ANIK_PARTNER.id : '')
    }
  }

  function changeProgramme(nextProgramme) {
    setSelectedProgramme(nextProgramme)
    setSuccess('')
    setError('')
    if (routeMode === 'recommended_bank' || routeMode === 'direct_bank') {
      const programme = PROGRAMMES.find((item) => item.id === nextProgramme)
      const eligible = PARTNER_BANKS.filter((bank) => bank.schemes.includes(programme?.code))
        .filter((bank) => bank.coverage === 'Pan India' || normalizeStateName(bank.state) === applicantState)
        .sort((first, second) => {
          const firstLocal = first.coverage === 'Pan India' ? 1 : 0
          const secondLocal = second.coverage === 'Pan India' ? 1 : 0
          if (firstLocal !== secondLocal) return firstLocal - secondLocal
          return PARTNER_BANKS.indexOf(first) - PARTNER_BANKS.indexOf(second)
        })
      setSelectedLenderId(eligible[0]?.id || '')
    }
  }

  function cancelSelectionEdit() {
    if (existingSelection) {
      setSelectedProgramme(existingSelection.selected_programme || 'concessional')
      setRouteMode(existingSelection.route_type || 'nbcfdc_portal')
      setSelectedLenderId(existingSelection.lender_id || 'nbcfdc-pm-suraj')
    }
    setConsentGiven(false)
    setError('')
    setSuccess('')
    setEditingSelection(false)
  }

  const handleSaveSelection = async () => {
    setError('')
    setSuccess('')

    if (!application?.id || !assessment?.id) {
      setError('The approved application and saved assessment could not be verified.')
      return
    }
    if (!selectedLender) {
      setError('Please select an available lender before continuing.')
      return
    }
    if (routeMode === 'direct_nbfc' && (!anikAvailable || selectedProgramme !== 'visvas')) {
      setError('The current NBCFDC directory lists ANIK for VISVAS in Maharashtra only. No eligible NBFC-MFI partner is configured for this application location and programme.')
      return
    }
    if ((routeMode === 'recommended_bank' || routeMode === 'direct_bank') && !availableBanks.some((bank) => bank.id === selectedLenderId)) {
      setError('Please select a bank listed for the chosen programme and location.')
      return
    }
    if (!consentGiven) {
      setError('Please provide consent to save your lending route and institution choice.')
      return
    }

    setSaving(true)
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!user) throw new Error('Your session has expired. Please sign in again.')

      const recommendedLender = routeMode === 'recommended_bank' ? topRecommendedBank : null
      const reasons = routeMode === 'recommended_bank' ? recommendationReasons : []

      const payload = {
        application_id: application.id,
        user_id: user.id,
        route_type: routeMode,
        selected_programme: selectedProgramme,
        lender_id: selectedLender.id,
        lender_name: selectedLender.name,
        lender_category: routeMode === 'nbcfdc_portal'
          ? 'government_portal'
          : routeMode === 'direct_nbfc'
            ? 'nbfc_mfi'
            : selectedLender.dbCategory || 'public_sector_bank',
        recommended_lender_id: recommendedLender?.id || null,
        recommended_lender_name: recommendedLender?.name || null,
        recommendation_reason: reasons,
        external_url: selectedLender.website,
        consent_given: true,
        consent_text: CONSENT_TEXT,
        status: 'selection_saved',
        updated_at: new Date().toISOString(),
      }

      const { data: savedRow, error: saveError } = await supabase
        .from('lending_applications')
        .upsert(payload, { onConflict: 'application_id' })
        .select('*')
        .single()

      if (saveError) {
        if (saveError.code === '42P01' || saveError.code === 'PGRST205') {
          throw new Error('The Phase 3 Supabase table is not installed. Run supabase/phase3_lending_applications.sql in Supabase SQL Editor, then try again.')
        }
        throw saveError
      }

      setExistingSelection(savedRow)
      setEditingSelection(false)
      setConsentGiven(false)
      setSuccess('Your lending choice has been recorded in CreditLens.')
    } catch (saveError) {
      setError(saveError.message || 'Unable to save your lender selection.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <LoaderCircle className="mr-3 h-5 w-5 animate-spin text-blue-400" />
        Loading your lending options...
      </div>
    )
  }

  if (!application || !assessment) {
    return (
      <div className="min-h-screen bg-slate-950 px-5 py-12 text-white">
        <div className="mx-auto max-w-3xl rounded-2xl border border-red-400/20 bg-red-500/10 p-6">
          <h1 className="text-xl font-semibold">Lending options unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-red-100">{error || 'The assessment could not be loaded.'}</p>
          <button type="button" onClick={() => navigate('/my-applications')} className="mt-5 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/15">
            Back to My Applications
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#070D1A] px-5 py-8 text-white sm:py-10">
      <div className="mx-auto max-w-6xl">
        <button
          type="button"
          onClick={() => navigate('/my-applications')}
          className="mb-7 inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to My Applications
        </button>

        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400">Beneficiary Credit Scoring</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Explore Lending Options</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
            Choose the official NBCFDC application route, select a listed channel partner yourself, or view a programme-based bank recommendation.
          </p>
        </div>

        <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric icon={<Sparkles className="h-4 w-4" />} label="Alternative credit score" value={`${assessment.credit_score ?? '—'} / ${assessment.max_score || 900}`} />
          <Metric icon={<ShieldCheck className="h-4 w-4" />} label="Model risk category" value={assessment.risk_category || 'Not available'} />
          <Metric icon={<Wallet className="h-4 w-4" />} label="Stated monthly income" value={formatRupees(monthlyIncome)} />
          <Metric icon={<FileText className="h-4 w-4" />} label="Requested loan amount" value={formatRupees(requestedLoan)} />
        </div>

        <div className="mb-7 rounded-2xl border border-blue-400/20 bg-blue-500/5 p-5">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-300" />
            <div>
              <h2 className="font-semibold text-blue-100">Important: an assessment is not a loan sanction</h2>
              <p className="mt-1 text-sm leading-6 text-slate-300">
                CreditLens displays an experimental model assessment. It is not an official CIBIL score, bank eligibility decision or approval. Every institution conducts its own checks and makes its own lending decision.
              </p>
            </div>
          </div>
        </div>

        {existingSelection && !editingSelection && (
          <section className="mb-7 rounded-2xl border border-emerald-400/25 bg-emerald-500/5 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="text-xs font-bold uppercase tracking-wider">Lending choice saved</span>
                </div>
                <h2 className="mt-2 text-xl font-bold text-white">Your lending application</h2>
                <p className="mt-1 text-sm text-slate-300">You selected <strong className="text-white">{existingSelection.lender_name}</strong>.</p>
              </div>
              <span className="rounded-full border border-amber-400/20 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200">
                External application not yet confirmed
              </span>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-slate-950/50 p-3">
                <p className="text-xs text-slate-400">CreditLens credit score</p>
                <p className="mt-1 text-lg font-bold text-white">{assessment.credit_score ?? '—'} / {assessment.max_score || 900}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/50 p-3">
                <p className="text-xs text-slate-400">Selected route</p>
                <p className="mt-1 text-sm font-semibold text-white">{existingSelection.route_type === 'nbcfdc_portal' ? 'NBCFDC / PM-SURAJ' : existingSelection.route_type === 'direct_nbfc' ? 'NBFC-MFI enquiry' : existingSelection.route_type === 'recommended_bank' ? 'CreditLens recommendation' : 'Direct bank selection'}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/50 p-3">
                <p className="text-xs text-slate-400">Programme</p>
                <p className="mt-1 text-sm font-semibold text-white">{PROGRAMMES.find((item) => item.id === existingSelection.selected_programme)?.label || 'NBCFDC programme'}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/50 p-3">
                <p className="text-xs text-slate-400">CreditLens reference</p>
                <p className="mt-1 text-sm font-semibold text-white">CL-{String(existingSelection.id || application.id).slice(0, 8).toUpperCase()}</p>
              </div>
            </div>

            <p className="mt-4 text-xs text-slate-400">
              Saved on {new Date(existingSelection.updated_at || existingSelection.created_at || Date.now()).toLocaleString('en-IN')} · Risk category: {assessment.risk_category || 'Not available'}
            </p>
            <div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-500/5 p-3 text-sm leading-6 text-amber-100">
              This confirms that CreditLens has saved your chosen lender and consent. It does <strong>not</strong> mean the bank/NBFC has received or accepted your loan application. Complete the application on the official lender portal or branch process; the lender's acknowledgement is the confirmation of submission.
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
              {existingSelection.external_url && (
                <a href={existingSelection.external_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400">
                  {existingSelection.lender_category === 'government_portal' ? 'Continue to PM-SURAJ' : existingSelection.lender_category === 'nbfc_mfi' ? 'View official NBFC information' : 'Continue to official bank website'}
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}
              <button type="button" onClick={() => { setEditingSelection(true); setError(''); setSuccess('') }} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/5">
                Change lender / route
              </button>
            </div>
          </section>
        )}

        {(!existingSelection || editingSelection) && (
          <>
            {existingSelection && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-400/20 bg-blue-500/5 p-4">
                <p className="text-sm text-blue-100">You are editing the saved lending choice. Saving will update the same application record; it will not create another lender application.</p>
                <button type="button" onClick={cancelSelectionEdit} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white hover:bg-white/5">Cancel changes</button>
              </div>
            )}

        <section className="mb-7 rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Select the programme you want to explore</h2>
              <p className="mt-1 text-xs text-slate-400">Bank availability below follows the scheme flags in NBCFDC's published partner directory.</p>
            </div>
            <a href={NBCFDC_PARTNER_BANKS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-300 hover:text-blue-200">
              View NBCFDC partner list <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {PROGRAMMES.map((programme) => (
              <button
                key={programme.id}
                type="button"
                onClick={() => changeProgramme(programme.id)}
                aria-pressed={selectedProgramme === programme.id}
                className={`rounded-xl border p-4 text-left transition ${selectedProgramme === programme.id ? 'border-blue-400 bg-blue-500/10' : 'border-white/10 bg-slate-950/50 hover:border-white/20'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{programme.label}</span>
                  {selectedProgramme === programme.id && <CheckCircle2 className="h-5 w-5 text-blue-300" />}
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-400">{programme.description}</p>
              </button>
            ))}
          </div>
        </section>

        <section className="mb-7">
          <h2 className="mb-3 text-lg font-semibold">How would you like to proceed?</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <RouteCard
              active={routeMode === 'nbcfdc_portal'}
              icon={<Landmark className="h-6 w-6" />}
              title="Apply through NBCFDC"
              text="Continue to the official PM-SURAJ portal for an NBCFDC scheme application."
              onClick={() => changeRoute('nbcfdc_portal')}
            />
            <RouteCard
              active={routeMode === 'direct_bank'}
              icon={<Building2 className="h-6 w-6" />}
              title="Choose a partner bank"
              text="Browse all partner banks that participate in this scheme, select one, and continue to its official website."
              onClick={() => changeRoute('direct_bank')}
            />
            <RouteCard
              active={routeMode === 'recommended_bank'}
              icon={<Sparkles className="h-6 w-6" />}
              title="Recommend a partner bank"
              text="CreditLens ranks participating banks using verified programme and state coverage, then explains the match."
              onClick={() => changeRoute('recommended_bank')}
            />
            <RouteCard
              active={routeMode === 'direct_nbfc'}
              icon={<Wallet className="h-6 w-6" />}
              title="Explore NBFC-MFI"
              text="Check the currently listed NBFC-MFI channel partner and its official branch-led application route."
              onClick={() => changeRoute('direct_nbfc')}
            />
          </div>
        </section>

        {routeMode === 'nbcfdc_portal' && (
          <section className="mb-7 rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-300">
                <BadgeCheck className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">NBCFDC application through PM-SURAJ</h2>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  NBCFDC's published guidance directs eligible applicants to apply online through its registration process / PM-SURAJ. Applications are routed to the concerned State Channelising Agency or bank channel partner. This is not a direct API submission from CreditLens.
                </p>
                <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-400">
                  <span className="rounded-full bg-white/5 px-3 py-1.5">Official government portal</span>
                  <span className="rounded-full bg-white/5 px-3 py-1.5">Channel-partner processing</span>
                </div>
                <a href={NBCFDC_HOW_TO_APPLY_URL} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-blue-300 hover:text-blue-200">
                  Read NBCFDC application instructions <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>
          </section>
        )}

        {routeMode === 'direct_bank' && (
          <section className="mb-7">
            <h2 className="mb-2 text-xl font-semibold">Choose a listed partner bank</h2>
            <p className="mb-2 text-sm leading-6 text-slate-400">Every bank below is an officially listed NBCFDC channel partner for the selected programme and applicant's state. You may select <strong className="text-white">one bank only</strong> for this application. The saved choice opens the bank's official website; its own application and checks are separate.</p><p className="mb-4 text-xs text-slate-500">{availableBanks.length} matching partner banks/RRBs · Directory checked 29 November 2026.</p>
            {availableBanks.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {availableBanks.map((bank) => (
                  <LenderCard key={bank.id} lender={bank} selected={selectedLenderId === bank.id} onSelect={() => { setSelectedLenderId(bank.id); setSuccess('') }} />
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-4 text-sm text-amber-100">No bank is listed for the selected programme and applicant's state in this MVP shortlist. Use the NBCFDC / PM-SURAJ route or verify the current channel partner with NBCFDC.</p>
            )}
          </section>
        )}

        {routeMode === 'direct_nbfc' && (
          <section className="mb-7 rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-blue-300" />
              <h2 className="text-xl font-semibold">Direct NBFC-MFI pathway</h2>
            </div>
            {anikAvailable && selectedProgramme === 'visvas' ? (
              <>
                <LenderCard lender={ANIK_PARTNER} selected={selectedLenderId === ANIK_PARTNER.id} onSelect={() => { setSelectedLenderId(ANIK_PARTNER.id); setSuccess('') }} note="Branch-led process. This is an enquiry / information route, not online submission through CreditLens." />
                <p className="mt-3 text-xs leading-5 text-slate-400">ANIK Financial Services is listed by NBCFDC as an Other channel partner for VISVAS in Maharashtra. Its website states that applications and processing are handled through its branch / field process. Contact ANIK to confirm current product availability and eligibility.</p>
              </>
            ) : (
              <div className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-4">
                <p className="font-semibold text-amber-100">No eligible NBCFDC-listed NBFC-MFI is configured for this application.</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">The current NBCFDC public channel-partner directory lists ANIK Financial Services for Maharashtra under VISVAS. It is not listed here as a nationwide online lender. For other states or the concessional programme, use the NBCFDC / PM-SURAJ route or a listed bank channel partner. Additional NBFCs can be added after the relevant state appointment and application channel are verified.</p>
              </div>
            )}
          </section>
        )}

        {routeMode === 'recommended_bank' && (
          <section className="mb-7 rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">CreditLens partner-bank recommendation</h2>
                <p className="mt-1 text-sm text-slate-400">Eligible institutions are filtered using the selected programme's published partner flags.</p>
              </div>
              <span className="rounded-full bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-200">Rule-based MVP</span>
            </div>

            <div className="mt-4 rounded-xl border border-blue-400/20 bg-blue-500/5 p-4">
              <p className="text-sm font-semibold text-blue-100">How CreditLens ranks the available partners</p>
              <ul className="mt-2 space-y-1.5 text-sm leading-6 text-slate-300">
                <li>• It includes only institutions officially listed for the selected NBCFDC programme (C or V).</li>
                <li>• It prioritizes a Regional Rural Bank listed for the applicant's state; if none is available, it shows the Pan-India public-sector partners.</li>
                <li>• Your CreditLens score, risk category, stated income and requested amount are included in the explanation as your applicant profile.</li>
              </ul>
              <p className="mt-2 text-xs leading-5 text-amber-200">Important: this is a programme-and-location match, not a bank approval-probability model. NBCFDC's public directory does not publish comparable bank-specific score cut-offs or approval-rate data. CreditLens cannot honestly claim that any bank has the highest sanction probability without lender underwriting rules and historical application outcomes. The bank makes the final decision.</p>
            </div>

            {recommendedBanks.length > 0 ? (
              <>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold">Recommended partner shortlist for {selectedProgrammeDetails.label}</p>
                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300">Scheme + location matched</span>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {recommendedBanks.map((bank, index) => (
                    <div key={bank.id} className="relative">
                      {index === 0 && (
                        <span className="absolute -top-2 left-4 z-10 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-950">Top location match</span>
                      )}
                      <LenderCard lender={bank} selected={selectedLenderId === bank.id} onSelect={() => { setSelectedLenderId(bank.id); setSuccess('') }} />
                    </div>
                  ))}
                </div>
                {topRecommendedBank && (
                  <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-4">
                    <p className="font-semibold text-emerald-100">Why {topRecommendedBank.name} appears first</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-300">
                      {recommendationReasons.map((reason, index) => <li key={index}>{reason}</li>)}
                    </ul>
                    <p className="mt-2 text-xs leading-5 text-slate-400">Other listed institutions may have the same programme match. You can choose any one bank from this list; only one lender selection is saved for this application.</p>
                  </div>
                )}
                <p className="mt-4 text-xs leading-5 text-slate-400">Your final bank choice remains yours. Select one bank only; saving another choice later updates this single application record rather than creating a second bank application in CreditLens.</p>
              </>
            ) : (
              <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-500/5 p-4 text-sm text-amber-100">No bank is listed for this programme in the configured MVP shortlist. Choose the NBCFDC / PM-SURAJ route or ask the administrator to update the verified partner catalogue.</p>
            )}
          </section>
        )}

        <section className="rounded-2xl border border-white/10 bg-slate-900/60 p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Review and save your choice</h2>
          <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/60 p-4">
            <p className="text-xs uppercase tracking-wide text-slate-500">Selected route</p>
            <p className="mt-1 font-semibold text-white">
              {routeMode === 'nbcfdc_portal' ? 'Apply through NBCFDC / PM-SURAJ' : routeMode === 'direct_nbfc' ? 'Direct NBFC-MFI enquiry' : routeMode === 'recommended_bank' ? 'CreditLens recommended bank' : 'Direct partner-bank selection'}
            </p>
            <p className="mt-1 text-sm text-slate-300">{selectedLender?.name || 'No lender selected'}</p>
            <p className="mt-1 text-xs text-slate-500">Programme: {selectedProgrammeDetails.label}</p>
            <p className="mt-2 text-xs text-blue-200">One lender maximum per application · your saved choice is stored as a single record.</p>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-slate-950/50 p-4">
            <input type="checkbox" checked={consentGiven} onChange={(event) => setConsentGiven(event.target.checked)} className="mt-1 h-4 w-4 accent-blue-500" />
            <span className="text-sm leading-6 text-slate-300">{CONSENT_TEXT}</span>
          </label>

          {error && <div role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
          {success && <div role="status" className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">{success}</div>}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={handleSaveSelection} disabled={saving || !selectedLender || (routeMode === 'direct_nbfc' && (!anikAvailable || selectedProgramme !== 'visvas'))} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {saving ? 'Saving selection...' : 'Save lending choice'}
            </button>
            {existingSelection && (
              <span className="text-xs text-emerald-300">Saved choice: {existingSelection.lender_name} · {new Date(existingSelection.created_at).toLocaleDateString('en-IN')}</span>
            )}
          </div>

        </section>
          </>
        )}

        <div className="mt-6 flex items-start gap-2 text-xs leading-5 text-slate-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Prototype only. No bank or NBFC API is connected. No loan application is transmitted by CreditLens. For NBCFDC schemes, use the official PM-SURAJ route and the current channel-partner instructions. Verify all terms directly with the institution.</p>
        </div>
      </div>
    </div>
  )
}

function Metric({ icon, label, value }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
      <div className="flex items-center gap-2 text-xs text-slate-400">{icon}{label}</div>
      <p className="mt-3 text-lg font-bold text-white">{value}</p>
    </div>
  )
}

function RouteCard({ active, icon, title, text, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={`rounded-2xl border p-5 text-left transition ${active ? 'border-blue-400 bg-blue-500/10 ring-2 ring-blue-400/20' : 'border-white/10 bg-slate-900/60 hover:border-white/20'}`}>
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 text-blue-300">{icon}</div>
        <span className="font-semibold text-white">{title}</span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-400">{text}</p>
      <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-blue-300">Select route <ArrowRight className="h-3 w-3" /></span>
    </button>
  )
}

export default LendingOptions
