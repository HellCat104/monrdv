'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { canAccess } from '@/lib/plan'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import RapportPlansTraitement from '@/components/dashboard/RapportPlansTraitement'
import RentabiliteDermato from '@/components/dermato/RentabiliteDermato'
import { specialitesDu, isDermatoDoctor } from '@/types'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { getNowInMaroc, formatDateFr, formatDateShort, MAROC_TZ } from '@/lib/utils'
import { format, startOfMonth, endOfMonth, subMonths, startOfQuarter, endOfQuarter, startOfYear, endOfYear, parseISO, addMonths, setDate, subDays } from 'date-fns'
import { formatInTimeZone } from 'date-fns-tz'
import { fr } from 'date-fns/locale'
import { BarChart3, Wallet, UserCheck, UserX, Timer, TrendingUp, Download, Plus, Trash2, Banknote, Receipt, FileText, Table2, Paperclip, ArrowUp, ArrowDown, Repeat } from 'lucide-react'
import { EXPENSE_CATEGORIES, expenseCategoryLabel, variation } from '@/lib/compta'
import { COLONNES_EN_TETE, lignesEnTete, enTeteHtml, type LignesEnTete } from '@/lib/document-entete'
import type { Appointment, Expense, CreditNote, RecurringExpense } from '@/types'

// « Aujourd'hui » et « Hier » en tête : la maille la plus fine était le MOIS,
// alors que la question que se pose un praticien en fermant le cabinet, c'est
// « combien ce soir ? ». Tout le reste de l'écran suit gratuitement — les
// recettes, la ventilation par mode de règlement, les exports — et l'écart
// affiché compare automatiquement à la veille, puisque la période précédente
// d'« aujourd'hui » est « hier ».
type Period = 'today' | 'yesterday' | 'month' | 'lastmonth' | 'quarter' | 'year' | 'all'
const PERIOD_LABELS: Record<Period, string> = {
  today: "Aujourd'hui", yesterday: 'Hier',
  month: 'Ce mois-ci', lastmonth: 'Mois dernier', quarter: 'Ce trimestre', year: 'Cette année', all: 'Tout',
}
const RECEIPT_BUCKET = 'expense-receipts'
const PM_LABELS: Record<string, string> = { especes: 'Espèces', carte: 'Carte', cheque: 'Chèque', virement: 'Virement' }

function periodRange(p: Period, now: Date): { start: string; end: string } {
  if (p === 'all') return { start: '0000-01-01', end: '9999-12-31' }
  if (p === 'today') { const j = format(now, 'yyyy-MM-dd'); return { start: j, end: j } }
  if (p === 'yesterday') { const j = format(subDays(now, 1), 'yyyy-MM-dd'); return { start: j, end: j } }
  if (p === 'lastmonth') { const d = subMonths(now, 1); return { start: format(startOfMonth(d), 'yyyy-MM-dd'), end: format(endOfMonth(d), 'yyyy-MM-dd') } }
  if (p === 'quarter') return { start: format(startOfQuarter(now), 'yyyy-MM-dd'), end: format(endOfQuarter(now), 'yyyy-MM-dd') }
  if (p === 'year') return { start: format(startOfYear(now), 'yyyy-MM-dd'), end: format(endOfYear(now), 'yyyy-MM-dd') }
  return { start: format(startOfMonth(now), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') }
}

// Même durée, juste avant : c'est la seule comparaison qui ait du sens
// (comparer un mois à une année ne dirait rien). « Tout » n'a pas de
// période précédente.
function previousPeriodRange(p: Period, now: Date): { start: string; end: string } | null {
  if (p === 'all') return null
  // La veille, donc : la comparaison entre jours tombe toute seule.
  if (p === 'today') { const j = format(subDays(now, 1), 'yyyy-MM-dd'); return { start: j, end: j } }
  if (p === 'yesterday') { const j = format(subDays(now, 2), 'yyyy-MM-dd'); return { start: j, end: j } }
  if (p === 'quarter') { const d = subMonths(now, 3); return { start: format(startOfQuarter(d), 'yyyy-MM-dd'), end: format(endOfQuarter(d), 'yyyy-MM-dd') } }
  if (p === 'year')    { const d = subMonths(now, 12); return { start: format(startOfYear(d), 'yyyy-MM-dd'), end: format(endOfYear(d), 'yyyy-MM-dd') } }
  const back = p === 'lastmonth' ? 2 : 1
  const d = subMonths(now, back)
  return { start: format(startOfMonth(d), 'yyyy-MM-dd'), end: format(endOfMonth(d), 'yyyy-MM-dd') }
}

// Écart affiché à côté d'un montant : vert si l'évolution est favorable
function Delta({ pct, goodWhenUp = true }: { pct: number | null; goodWhenUp?: boolean }) {
  if (pct === null || pct === 0) return null
  const up = pct > 0
  const good = up === goodWhenUp
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${good ? 'text-green-600' : 'text-red-500'}`}>
      <Icon className="h-3 w-3" />{Math.abs(pct)}%
    </span>
  )
}

// Bouton d'export avec choix du format (Excel/CSV ou PDF) au clic
function ExportBtn({ label, disabled, onPick }: { label: string; disabled?: boolean; onPick: (fmt: 'csv' | 'pdf') => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button variant="outline" size="sm" disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <Download className="h-4 w-4 mr-1.5" /> {label}
      </Button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 z-20 w-52 bg-white border border-gray-200 rounded-lg shadow-lg py-1">
            <button
              onClick={() => { setOpen(false); onPick('csv') }}
              className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
            >
              <Table2 className="h-4 w-4 text-green-600" /> Ouvrir dans Excel (CSV)
            </button>
            <button
              onClick={() => { setOpen(false); onPick('pdf') }}
              className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
            >
              <FileText className="h-4 w-4 text-red-500" /> PDF (imprimer / enregistrer)
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// « Rentabilité » : dermatologues seulement (phase 8).
type Tab = 'activite' | 'compta' | 'rentabilite'

// Versement encaissé sur un devis. Volontairement typé à plat ici : la page ne
// se sert que de ces champs, et la jointure Supabase ne rend pas exactement la
// forme du type `QuotePayment` (patient et devis y sont imbriqués).
interface DevisPaiement {
  id: string
  amount: number
  payment_method: string | null
  paid_at: string
  invoice_no: string | null
  patient: { first_name: string; last_name: string } | null
  quote: { label: string | null } | null
}

export default function StatistiquesPage() {
  // Deux lectures distinctes : l'activité se consulte chaque semaine, la
  // comptabilité en fin de mois. Les mélanger obligeait à traverser l'une
  // pour atteindre l'autre.
  const [tab, setTab] = useState<Tab>('activite')
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [dermato, setDermato] = useState(false)
  const [appts, setAppts] = useState<Appointment[]>([])
  // Versements encaissés sur les devis (v54) : SECONDE porte d'entrée de
  // l'argent du cabinet, à additionner aux encaissements de rendez-vous sans
  // jamais compter deux fois la même somme (un RDV rattaché à un devis ne peut
  // pas porter d'encaissement propre — verrou en base).
  const [devisPaiements, setDevisPaiements] = useState<DevisPaiement[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [credits, setCredits] = useState<CreditNote[]>([])
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState<Period>('month')
  const [exp, setExp] = useState({ date: format(getNowInMaroc(), 'yyyy-MM-dd'), label: '', amount: '', category: EXPENSE_CATEGORIES[0] as string })
  const [expFile, setExpFile] = useState<File | null>(null)
  const [charges, setCharges] = useState<RecurringExpense[]>([])
  const [chargeForm, setChargeForm] = useState({ label: '', amount: '', category: EXPENSE_CATEGORIES[1] as string, day: '1' })
  const [addingCharge, setAddingCharge] = useState(false)
  const [packBusy, setPackBusy] = useState(false)
  // Documents comptables : réservés au forfait Cabinet complet
  const [invoicing, setInvoicing] = useState(false)
  const [addingExp, setAddingExp] = useState(false)
  // En-tête commun des documents (lib/document-entete.ts), pour les exports
  // PDF : le fiduciaire doit lire QUI a encaissé ces recettes, ICE compris.
  const [enTete, setEnTete] = useState<LignesEnTete | null>(null)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const supabase = createClient()
  const router = useRouter()

  /**
   * Crée les échéances manquantes des charges fixes, jusqu'au mois courant.
   *
   * La génération se fait ici, à l'ouverture, plutôt que par une tâche
   * planifiée : si le médecin n'ouvre pas sa comptabilité pendant trois mois,
   * les trois mois se créent d'un coup à sa visite suivante. Une tâche qui
   * échoue une nuit laisserait au contraire un trou que personne ne verrait.
   * L'index unique (recurring_id, period_month) rend l'opération sans risque,
   * même si deux onglets s'ouvrent en même temps.
   */
  async function materialiserCharges(docId: string, modeles: RecurringExpense[]) {
    const moisCourant = startOfMonth(getNowInMaroc())
    const lignes: Record<string, unknown>[] = []

    const generes: string[] = []
    for (const m of modeles) {
      if (!m.active) continue
      const fin = m.end_month ? parseISO(m.end_month) : moisCourant
      const limite = fin < moisCourant ? fin : moisCourant
      // On repart du mois suivant le dernier généré : une échéance supprimée à
      // la main ne doit pas réapparaître à la visite suivante.
      const depart = m.last_generated_month
        ? addMonths(parseISO(m.last_generated_month), 1)
        : parseISO(m.start_month)
      if (depart > limite) continue
      generes.push(m.id)
      for (let mois = depart; mois <= limite; mois = addMonths(mois, 1)) {
        lignes.push({
          doctor_id: docId,
          date: format(setDate(mois, m.day_of_month), 'yyyy-MM-dd'),
          label: m.label,
          amount: m.amount,
          category: m.category,
          recurring_id: m.id,
          period_month: format(mois, 'yyyy-MM-dd'),
        })
      }
    }
    if (lignes.length === 0) return
    const { error } = await supabase.from('expenses')
      .upsert(lignes, { onConflict: 'recurring_id,period_month', ignoreDuplicates: true })
    if (error) { console.error('[Charges fixes]', error); return }
    // Le repère n'avance que si les échéances ont bien été écrites.
    await supabase.from('recurring_expenses')
      .update({ last_generated_month: format(moisCourant, 'yyyy-MM-dd') })
      .in('id', generes)
  }

  const APT_FIELDS = 'id, date, time, status, attendance, amount_paid, amount_due, payment_method, invoice_no, paid_at, notes, patient:patients(first_name, last_name, phone), consultation_type:consultation_types(name)'

  /**
   * Ne charge que la fenêtre réellement affichée.
   *
   * Sans bornes, la page lisait tout l'historique du cabinet — or Supabase
   * plafonne une réponse à 1000 lignes : au-delà, les totaux devenaient faux
   * SANS aucun message d'erreur. La fenêtre couvre la période choisie, la
   * période précédente (comparaison) et les six derniers mois (graphique).
   * Les impayés font l'objet d'une requête à part : une dette ne dépend
   * d'aucune période.
   */
  async function loadCharges(docId: string) {
    const { data } = await supabase.from('recurring_expenses')
      .select('*').eq('doctor_id', docId).order('created_at', { ascending: true })
    const modeles = (data ?? []) as RecurringExpense[]
    setCharges(modeles)
    await materialiserCharges(docId, modeles)
  }

  async function loadAll(docId: string, p: Period) {
    const now = getNowInMaroc()
    const today = format(now, 'yyyy-MM-dd')
    const cur = periodRange(p, now)
    const prev = previousPeriodRange(p, now)
    const sixMonths = format(startOfMonth(subMonths(now, 5)), 'yyyy-MM-dd')

    const start = [cur.start, prev?.start ?? cur.start, sixMonths].sort()[0]
    const end = cur.end > today ? cur.end : today

    const [aptRes, devisRes, expRes, creditRes, unpaidRes] = await Promise.all([
      supabase.from('appointments').select(APT_FIELDS)
        .eq('doctor_id', docId).neq('status', 'cancelled')
        .gte('date', start).lte('date', end)
        .order('date', { ascending: false }).limit(2000),
      // Versements de devis : même fenêtre que les RDV, mais bornée sur paid_at
      // — un devis n'a pas de date d'agenda, sa seule date comptable est celle
      // du règlement.
      supabase.from('quote_payments')
        .select('id, amount, payment_method, paid_at, invoice_no, patient:patients(first_name, last_name), quote:quotes(label)')
        .eq('doctor_id', docId)
        .gte('paid_at', `${start}T00:00:00`).lte('paid_at', `${end}T23:59:59`)
        .order('paid_at', { ascending: false }).limit(2000),
      supabase.from('expenses').select('*')
        .eq('doctor_id', docId).gte('date', start).lte('date', end)
        .order('date', { ascending: false }).limit(2000),
      supabase.from('credit_notes').select('*')
        .eq('doctor_id', docId).order('created_at', { ascending: false }).limit(500),
      // Reste dû : seuls les RDV portant un montant attendu peuvent être
      // impayés, ce qui restreint déjà fortement la recherche.
      supabase.from('appointments').select(APT_FIELDS)
        .eq('doctor_id', docId).neq('status', 'cancelled')
        .gt('amount_due', 0).order('date', { ascending: false }).limit(500),
    ])

    // Un RDV impayé hors fenêtre doit rester compté une seule fois.
    const inWindow = (aptRes.data ?? []) as unknown as Appointment[]
    const seen = new Set(inWindow.map((a) => a.id))
    const extra = ((unpaidRes.data ?? []) as unknown as Appointment[]).filter((a) => !seen.has(a.id))

    setAppts([...inWindow, ...extra])
    setDevisPaiements((devisRes.data ?? []) as unknown as DevisPaiement[])
    setExpenses((expRes.data ?? []) as Expense[])
    setCredits((creditRes.data ?? []) as CreditNote[])
  }

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: doctor } = await supabase.from('doctors').select(`id, plan, specialties, ${COLONNES_EN_TETE}`).eq('email', user.email).single()
      if (!doctor) return
      // Statistiques réservées au forfait Cabinet complet
      if (!canAccess(doctor.plan, 'stats')) { router.replace('/dashboard'); return }
      setEnTete(lignesEnTete(doctor))
      // Logo lu par la route des Paramètres, seule à connaître la règle
      // (migration v57 absente, chemin invalide). Une lecture qui échoue
      // retire le logo des exports, rien de plus — elle n'écrit rien.
      fetch('/api/doctors/logo')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { logoUrl?: string | null } | null) => setLogoUrl(d?.logoUrl ?? null))
        .catch((e) => console.error('[Statistiques] logo du cabinet illisible :', e))
      setInvoicing(canAccess(doctor.plan, 'invoicing'))
      // La rentabilité lit les actes et le stock : réservée, comme le reste de
      // l'interface dermatologique, au Cabinet complet (au forfait Agenda,
      // l'onglet resterait vide sans explication).
      setDermato(canAccess(doctor.plan, 'records') && isDermatoDoctor(specialitesDu(doctor as { specialty?: string | null; specialties?: string[] | null })))
      setDoctorId(doctor.id)
      await loadCharges(doctor.id)
      await loadAll(doctor.id, period)
      setLoading(false)
    }
    init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Changer de période change la fenêtre de données à charger.
  useEffect(() => {
    if (!doctorId) return
    let annule = false
    setLoading(true)
    loadAll(doctorId, period).finally(() => { if (!annule) setLoading(false) })
    return () => { annule = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, doctorId])

  const payDate = (a: Appointment) =>
    a.paid_at ? formatInTimeZone(parseISO(a.paid_at), MAROC_TZ, 'yyyy-MM-dd') : a.date

  const d = useMemo(() => {
    const now = getNowInMaroc()
    const { start, end } = periodRange(period, now)
    const inRange = (date: string) => date >= start && date <= end
    const prev = previousPeriodRange(period, now)
    const inPrev = (date: string) => !!prev && date >= prev.start && date <= prev.end

    let recettes = 0, present = 0, absent = 0, late = 0, rdvCount = 0
    const caisse: Record<string, number> = { especes: 0, carte: 0, cheque: 0, virement: 0, autre: 0 }
    const rows: { date: string; invoice: string; patient: string; motif: string; mode: string; amount: number }[] = []
    const byMonth = new Map<string, number>()

    for (const a of appts) {
      if (a.amount_paid != null) {
        const pd = payDate(a)
        const amt = a.amount_paid
        const mk = pd.slice(0, 7)
        byMonth.set(mk, (byMonth.get(mk) ?? 0) + amt)
        if (inRange(pd)) {
          recettes += amt
          caisse[a.payment_method && caisse[a.payment_method] !== undefined ? a.payment_method : 'autre'] += amt
          rows.push({
            date: pd, invoice: a.invoice_no || '',
            patient: a.patient ? `${a.patient.first_name} ${a.patient.last_name}` : '',
            motif: a.consultation_type?.name || a.notes || '',
            mode: a.payment_method ? (PM_LABELS[a.payment_method] || a.payment_method) : '',
            amount: amt,
          })
        }
      }
      if (inRange(a.date)) {
        rdvCount++
        if (a.attendance === 'present') present++
        else if (a.attendance === 'absent') absent++
        else if (a.attendance === 'late') late++
      }
    }

    // ── Seconde origine des recettes : les versements de devis (v54) ────────
    // Ils s'ajoutent aux encaissements de rendez-vous, dans les mêmes totaux et
    // le même journal. Aucun risque de double compte : un rendez-vous rattaché
    // à un devis ne peut pas porter son propre amount_paid (verrou en base +
    // routes API), il n'apparaît donc jamais dans la boucle ci-dessus.
    // Un devis ACCEPTÉ, lui, n'entre nulle part ici : tant qu'il n'est pas
    // payé, il ne vaut rien comptablement.
    for (const p of devisPaiements) {
      const pd = formatInTimeZone(parseISO(p.paid_at), MAROC_TZ, 'yyyy-MM-dd')
      const amt = Number(p.amount ?? 0)
      const mk = pd.slice(0, 7)
      byMonth.set(mk, (byMonth.get(mk) ?? 0) + amt)
      if (inRange(pd)) {
        recettes += amt
        caisse[p.payment_method && caisse[p.payment_method] !== undefined ? p.payment_method : 'autre'] += amt
        rows.push({
          date: pd, invoice: p.invoice_no || '',
          patient: p.patient ? `${p.patient.first_name} ${p.patient.last_name}` : '',
          motif: p.quote?.label ? `Devis — ${p.quote.label}` : 'Versement sur devis',
          mode: p.payment_method ? (PM_LABELS[p.payment_method] || p.payment_method) : '',
          amount: amt,
        })
      }
    }

    rows.sort((x, y) => y.date.localeCompare(x.date))

    const expenseRows = expenses.filter((e) => inRange(e.date)).sort((a, b) => b.date.localeCompare(a.date))
    const depenses = expenseRows.reduce((s, e) => s + Number(e.amount), 0)

    // Période précédente — sert uniquement aux écarts affichés
    let prevRecettes = 0
    for (const a of appts) if (a.amount_paid && inPrev(payDate(a))) prevRecettes += Number(a.amount_paid)
    for (const p of devisPaiements) {
      if (inPrev(formatInTimeZone(parseISO(p.paid_at), MAROC_TZ, 'yyyy-MM-dd'))) prevRecettes += Number(p.amount ?? 0)
    }
    const prevDepenses = expenses.filter((e) => inPrev(e.date)).reduce((s, e) => s + Number(e.amount), 0)

    // Répartition des dépenses par poste
    const byCategory = new Map<string, number>()
    for (const e of expenseRows) {
      const k = expenseCategoryLabel(e.category)
      byCategory.set(k, (byCategory.get(k) ?? 0) + Number(e.amount))
    }

    // Impayés : consultations dont le montant attendu dépasse l'encaissé.
    // Indépendant de la période — une dette ne s'efface pas au changement de mois.
    const unpaid = appts
      .filter((a) => Number(a.amount_due ?? 0) > Number(a.amount_paid ?? 0))
      .map((a) => {
        const pat = a.patient as unknown as { first_name?: string; last_name?: string; phone?: string } | null
        return {
          id: a.id,
          date: a.date,
          patient: `${pat?.first_name ?? ''} ${pat?.last_name ?? ''}`.trim() || 'Patient',
          phone: pat?.phone ?? '',
          invoice: a.invoice_no ?? '',
          due: Number(a.amount_due ?? 0) - Number(a.amount_paid ?? 0),
        }
      })
      .sort((x, y) => x.date.localeCompare(y.date))

    // Avoirs émis dans la période (date = date d'émission, en heure marocaine)
    const creditRows = credits
      .map((c) => ({ ...c, _date: formatInTimeZone(parseISO(c.created_at), MAROC_TZ, 'yyyy-MM-dd') }))
      .filter((c) => inRange(c._date))
      .sort((a, b) => b._date.localeCompare(a._date))
    const avoirs = creditRows.reduce((s, c) => s + Number(c.amount), 0)

    const revenueByMonth = Array.from(byMonth.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-6)
      .map(([mk, total]) => { const [y, m] = mk.split('-'); return { label: format(new Date(+y, +m - 1, 1), 'MMM yyyy', { locale: fr }), total } })

    const totAtt = present + absent + late
    return {
      recettes, depenses, avoirs, net: recettes - avoirs - depenses, caisse, rows, expenseRows, creditRows, rdvCount,
      present, absent, late, presenceRate: totAtt > 0 ? Math.round((present / totAtt) * 100) : 0,
      prevRecettes, prevDepenses, byCategory, unpaid,
      revenueByMonth,
    }
  }, [appts, devisPaiements, expenses, credits, period])

  // Le dépôt est privé : on génère un lien signé de courte durée.
  async function openReceipt(path: string) {
    const { data, error } = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path, 120)
    if (error || !data) { alert('Justificatif introuvable.'); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  async function addCharge(e: React.FormEvent) {
    e.preventDefault()
    if (!doctorId || !chargeForm.label.trim()) return
    const montant = parseFloat(chargeForm.amount.replace(',', '.'))
    if (isNaN(montant) || montant < 0) return
    setAddingCharge(true)
    const { error } = await supabase.from('recurring_expenses').insert({
      doctor_id: doctorId,
      label: chargeForm.label.trim().substring(0, 120),
      amount: montant,
      category: chargeForm.category,
      day_of_month: Number(chargeForm.day),
      // La charge court à partir du mois en cours : on ne recrée pas
      // rétroactivement des dépenses que le médecin n'a pas saisies.
      start_month: format(startOfMonth(getNowInMaroc()), 'yyyy-MM-dd'),
    })
    setAddingCharge(false)
    if (error) { alert("La charge fixe n'a pas pu être enregistrée.") ; return }
    setChargeForm({ label: '', amount: '', category: EXPENSE_CATEGORIES[1], day: '1' })
    await loadCharges(doctorId)
    await loadAll(doctorId, period)
  }

  /** Arrête une charge : les échéances déjà passées restent en comptabilité. */
  async function stopCharge(id: string) {
    if (!doctorId) return
    const { error } = await supabase.from('recurring_expenses')
      .update({ active: false, end_month: format(startOfMonth(getNowInMaroc()), 'yyyy-MM-dd') })
      .eq('id', id).eq('doctor_id', doctorId)
    if (error) { alert("L'arrêt n'a pas pu être enregistré.") ; return }
    await loadCharges(doctorId)
  }

  async function deleteCharge(id: string) {
    if (!doctorId) return
    if (!confirm('Supprimer cette charge fixe ? Les dépenses déjà enregistrées sont conservées.')) return
    const { error } = await supabase.from('recurring_expenses').delete().eq('id', id).eq('doctor_id', doctorId)
    if (error) { alert("La suppression a échoué.") ; return }
    await loadCharges(doctorId)
  }

  async function addExpense(e: React.FormEvent) {
    e.preventDefault()
    if (!doctorId || !exp.label.trim()) return
    const amount = parseFloat(exp.amount.replace(',', '.'))
    if (isNaN(amount) || amount < 0) return
    setAddingExp(true)

    // Justificatif : déposé avant l'écriture, pour ne pas créer une dépense
    // orpheline si l'envoi du fichier échoue.
    let receiptPath: string | null = null
    if (expFile) {
      const safeName = expFile.name.replace(/[^a-zA-Z0-9._-]/g, '_').substring(0, 80)
      const path = `${doctorId}/${Date.now()}-${safeName}`
      const { error: upErr } = await supabase.storage.from(RECEIPT_BUCKET)
        .upload(path, expFile, { contentType: expFile.type || undefined })
      if (upErr) { setAddingExp(false); alert('Le justificatif n\'a pas pu être envoyé.'); return }
      receiptPath = path
    }

    const { data, error } = await supabase.from('expenses')
      .insert({ doctor_id: doctorId, date: exp.date, label: exp.label.trim().substring(0, 120), amount, category: exp.category, receipt_path: receiptPath })
      .select().single()
    setAddingExp(false)
    if (!error && data) {
      setExpenses((prev) => [data as Expense, ...prev])
      setExp({ date: format(getNowInMaroc(), 'yyyy-MM-dd'), label: '', amount: '', category: EXPENSE_CATEGORIES[0] })
      setExpFile(null)
    } else { alert('Échec de l\'ajout de la dépense.') }
  }

  async function deleteExpense(id: string) {
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (error) { alert('Échec de la suppression.'); return }
    setExpenses((prev) => prev.filter((x) => x.id !== id))
  }

  function downloadCSV(kind: string, headers: string[], rows: (string | number)[][]) {
    const esc = (v: string | number) => {
      let s = String(v)
      if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`
      return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const csv = '﻿' + [headers, ...rows].map((r) => r.map(esc).join(';')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${kind}-monrdv-${period}-${format(getNowInMaroc(), 'yyyy-MM-dd')}.csv`
    a.click()
  }

  // Génère un PDF : ouvre une vue imprimable (l'utilisateur choisit « Enregistrer en PDF »)
  function downloadPDF(kind: string, title: string, headers: string[], rows: (string | number)[][]) {
    const esc = (v: string | number) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const numCols = 2 // les 2 dernières colonnes sont des montants → alignées à droite
    const thead = `<tr>${headers.map((h, i) => `<th class="${i >= headers.length - numCols ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr>`
    const tbody = rows.map((r) => {
      const isTotal = r.some((c) => typeof c === 'string' && /^(TOTAL|NET)/.test(c))
      return `<tr class="${isTotal ? 'tot' : ''}">${r.map((c, i) => `<td class="${i >= headers.length - numCols ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`
    }).join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      *{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;box-sizing:border-box}
      body{margin:24px;color:#0f2230}
      h1{font-size:18px;margin:0 0 2px}
      .sub{color:#64748b;font-size:11px;margin:0 0 16px}
      table{width:100%;border-collapse:collapse;font-size:11px}
      th,td{padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:left}
      th{background:#f1f5f9;color:#475569;text-transform:uppercase;font-size:9px;letter-spacing:.04em}
      td.num,th.num{text-align:right;white-space:nowrap}
      tr.tot td{font-weight:700;border-top:2px solid #0f2230;background:#f8fafc}
      @media print{body{margin:0}}
    </style></head><body>
      ${enTete ? enTeteHtml(enTete, logoUrl) : ''}
      <h1>${esc(title)}</h1>
      <p class="sub">Généré le ${formatDateFr(getNowInMaroc())} via MonRDV</p>
      <table><thead>${thead}</thead><tbody>${tbody}</tbody></table>
      <script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
    </body></html>`
    const w = window.open('', '_blank')
    if (!w) { alert('Autorisez les fenêtres pop-up pour générer le PDF.'); return }
    w.document.write(html); w.document.close()
  }

  // Dispatcher : envoie l'export au bon format (Excel/CSV ou PDF)
  function emit(fmt: 'csv' | 'pdf', kind: string, title: string, headers: string[], rows: (string | number)[][]) {
    if (fmt === 'pdf') downloadPDF(kind, title, headers, rows)
    else downloadCSV(kind, headers, rows)
  }

  // Recettes (détail des encaissements)
  function exportRecettes(fmt: 'csv' | 'pdf') {
    const rows: (string | number)[][] = d.rows.map((r) => [r.date, r.invoice, r.patient, r.motif, r.mode, r.amount])
    rows.push(['', '', '', '', 'TOTAL RECETTES', d.recettes])
    emit(fmt, 'recettes', `Recettes — ${PERIOD_LABELS[period]}`, ['Date', 'N° facture', 'Patient', 'Motif', 'Mode', 'Montant (DH)'], rows)
  }

  // Dépenses (détail)
  function exportDepenses(fmt: 'csv' | 'pdf') {
    const rows: (string | number)[][] = d.expenseRows.map((e) => [e.date, expenseCategoryLabel(e.category), e.label, Number(e.amount)])
    rows.push(['', 'TOTAL DÉPENSES', d.depenses])
    emit(fmt, 'depenses', `Dépenses — ${PERIOD_LABELS[period]}`, ['Date', 'Catégorie', 'Libellé', 'Montant (DH)'], rows)
  }

  // Avoirs (détail)
  function exportAvoirs(fmt: 'csv' | 'pdf') {
    const rows: (string | number)[][] = d.creditRows.map((c) => [c._date, c.credit_no || '', c.original_invoice_no, c.patient_name || '', c.reason || '', Number(c.amount)])
    rows.push(['', '', '', '', 'TOTAL AVOIRS', d.avoirs])
    emit(fmt, 'avoirs', `Avoirs — ${PERIOD_LABELS[period]}`, ['Date', 'N° avoir', 'Facture annulée', 'Patient', 'Motif', 'Montant (DH)'], rows)
  }

  // Pack comptable : une seule archive à transmettre au fiduciaire, contenant
  // les journaux et TOUTES les pièces justificatives. Sans ça le médecin
  // exporte quatre fichiers puis les rassemble à la main chaque mois.
  async function buildPack() {
    setPackBusy(true)
    try {
      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()
      const label = PERIOD_LABELS[period]
      const csv = (headers: string[], rows: (string | number)[][]) =>
        '\uFEFF' + [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n')

      zip.file('1-recettes.csv', csv(['Date', 'N° facture', 'Patient', 'Motif', 'Mode', 'Montant (DH)'],
        d.rows.map((r) => [r.date, r.invoice, r.patient, r.motif, r.mode, r.amount])))
      zip.file('2-depenses.csv', csv(['Date', 'Catégorie', 'Libellé', 'Montant (DH)', 'Justificatif'],
        d.expenseRows.map((e) => [e.date, expenseCategoryLabel(e.category), e.label, Number(e.amount), e.receipt_path ? 'oui' : 'non'])))
      zip.file('3-avoirs.csv', csv(['Date', 'N° avoir', 'Facture annulée', 'Patient', 'Motif', 'Montant (DH)'],
        d.creditRows.map((c) => [c._date, c.credit_no || '', c.original_invoice_no, c.patient_name || '', c.reason || '', Number(c.amount)])))
      zip.file('4-impayes.csv', csv(['Date', 'Patient', 'Téléphone', 'N° facture', 'Reste dû (DH)'],
        d.unpaid.map((u) => [u.date, u.patient, u.phone, u.invoice, u.due])))
      zip.file('5-recapitulatif.csv', csv(['Poste', 'Montant (DH)'], [
        ['Recettes', d.recettes],
        ['Dépenses', d.depenses],
        ['Résultat net', d.recettes - d.depenses],
        ...Array.from(d.byCategory.entries()).map(([c, t]) => [`Dépenses — ${c}`, t] as (string | number)[]),
        ...(['especes', 'carte', 'cheque', 'virement', 'autre'] as const)
          .filter((k) => d.caisse[k] > 0)
          .map((k) => [`Encaissé — ${PM_LABELS[k] ?? k}`, d.caisse[k]] as (string | number)[]),
        ['Impayés', d.unpaid.reduce((t, u) => t + u.due, 0)],
      ]))

      // Pièces justificatives, dans leur propre dossier
      const withReceipt = d.expenseRows.filter((e) => e.receipt_path)
      if (withReceipt.length > 0) {
        const folder = zip.folder('justificatifs')!
        // Téléchargement par lots : en série, trente justificatifs faisaient
        // trente aller-retours l'un après l'autre et l'onglet paraissait figé.
        const BATCH = 5
        for (let i = 0; i < withReceipt.length; i += BATCH) {
          const slice = withReceipt.slice(i, i + BATCH)
          const files = await Promise.all(
            slice.map(async (e) => {
              const { data: blob } = await supabase.storage.from(RECEIPT_BUCKET).download(e.receipt_path!)
              if (!blob) return null
              const ext = e.receipt_path!.split('.').pop() || 'bin'
              const safe = e.label.replace(/[^a-zA-Z0-9._ -]/g, '').substring(0, 40).trim()
              return { name: `${e.date}-${safe || 'depense'}.${ext}`, blob }
            })
          )
          files.forEach((f) => { if (f) folder.file(f.name, f.blob) })
        }
      }

      const out = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
      const url = URL.createObjectURL(out)
      const a = document.createElement('a')
      a.href = url
      a.download = `comptabilite-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zip`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      alert('La génération du pack a échoué.')
    } finally {
      setPackBusy(false)
    }
  }

  // Impayés (relances)
  function exportImpayes(fmt: 'csv' | 'pdf') {
    const rows: (string | number)[][] = d.unpaid.map((u) => [u.date, u.patient, u.phone, u.invoice, u.due])
    emit(fmt, 'impayes', 'Impayés', ['Date', 'Patient', 'Téléphone', 'N° facture', 'Reste dû (DH)'], rows)
  }

  // Journal complet : recettes + avoirs + dépenses, triés par date (chronologique)
  function exportJournal(fmt: 'csv' | 'pdf') {
    const entries = [
      ...d.rows.map((r) => ({ date: r.date, type: 'Recette', desc: [r.patient, r.motif].filter(Boolean).join(' · '), mode: r.mode, recette: r.amount, depense: 0 })),
      ...d.creditRows.map((c) => ({ date: c._date, type: 'Avoir', desc: `Avoir ${c.credit_no || ''} sur ${c.original_invoice_no}${c.reason ? ' · ' + c.reason : ''}`, mode: '', recette: -Number(c.amount), depense: 0 })),
      ...d.expenseRows.map((e) => ({ date: e.date, type: 'Dépense', desc: e.label, mode: '', recette: 0, depense: Number(e.amount) })),
    ].sort((a, b) => a.date.localeCompare(b.date))
    const rows: (string | number)[][] = entries.map((x) => [x.date, x.type, x.desc, x.mode, x.recette || '', x.depense || ''])
    rows.push(['', '', '', 'TOTAL RECETTES', d.recettes, ''])
    rows.push(['', '', '', 'TOTAL AVOIRS', -d.avoirs, ''])
    rows.push(['', '', '', 'TOTAL DÉPENSES', '', d.depenses])
    rows.push(['', '', '', 'NET', d.net, ''])
    emit(fmt, 'journal', `Journal comptable — ${PERIOD_LABELS[period]}`, ['Date', 'Type', 'Détail', 'Mode', 'Recette (DH)', 'Dépense (DH)'], rows)
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-gray-900">Statistiques</h1>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-28 bg-gray-100 rounded-xl animate-pulse" />)}
        </div>
      </div>
    )
  }

  const maxMonth = Math.max(1, ...d.revenueByMonth.map((m) => m.total))
  const caisseEntries = (['especes', 'carte', 'cheque', 'virement', 'autre'] as const).filter((k) => d.caisse[k] > 0)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Statistiques</h1>
          <p className="text-sm text-gray-500 mt-1 capitalize">{formatDateFr(getNowInMaroc())}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
                <SelectItem key={p} value={p}>{PERIOD_LABELS[p]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {tab === 'compta' && (
            <>
              {invoicing && (
                <Button onClick={buildPack} disabled={packBusy} className="shrink-0">
                  <Download className="h-4 w-4 mr-1.5" /> {packBusy ? 'Préparation…' : 'Pack comptable'}
                </Button>
              )}
              <ExportBtn label="Recettes" disabled={d.rows.length === 0} onPick={(f) => exportRecettes(f)} />
              <ExportBtn label="Dépenses" disabled={d.expenseRows.length === 0} onPick={(f) => exportDepenses(f)} />
              {invoicing && <ExportBtn label="Avoirs" disabled={d.creditRows.length === 0} onPick={(f) => exportAvoirs(f)} />}
              <ExportBtn label="Impayés" disabled={d.unpaid.length === 0} onPick={(f) => exportImpayes(f)} />
              <ExportBtn label="Journal" disabled={d.rows.length === 0 && d.expenseRows.length === 0} onPick={(f) => exportJournal(f)} />
            </>
          )}
        </div>
      </div>

      <div className="flex gap-1 border-b border-gray-200">
        {([
          { id: 'activite' as Tab, label: 'Activité' },
          { id: 'compta' as Tab, label: 'Comptabilité' },
          ...(dermato ? [{ id: 'rentabilite' as Tab, label: 'Rentabilité' }] : []),
        ]).map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors ${
              tab === id ? 'border-primary-500 text-primary-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'rentabilite' ? (
        <RentabiliteDermato
          debut={periodRange(period, getNowInMaroc()).start}
          fin={periodRange(period, getNowInMaroc()).end}
          libellePeriode={PERIOD_LABELS[period]}
        />
      ) : tab === 'activite' ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card><CardContent className="p-5">
              <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide"><UserCheck className="h-4 w-4" /> Consultations · {PERIOD_LABELS[period]}</div>
              <p className="text-2xl font-bold text-gray-900 mt-2">{d.present + d.late + d.absent}</p>
            </CardContent></Card>
            <Card><CardContent className="p-5">
              <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide"><Timer className="h-4 w-4" /> Taux de présence</div>
              <p className="text-2xl font-bold text-green-600 mt-2">{d.presenceRate}%</p>
            </CardContent></Card>
            <Card><CardContent className="p-5">
              <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide"><UserX className="h-4 w-4" /> Absences</div>
              <p className="text-2xl font-bold text-red-600 mt-2">{d.absent}</p>
            </CardContent></Card>
          </div>

      {/* Assiduité */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><UserCheck className="h-4 w-4 text-primary-500" /> Assiduité — {PERIOD_LABELS[period]}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div>
            <div className="flex items-center justify-between text-sm mb-1.5"><span className="text-gray-600">Taux de présence</span><span className="font-bold text-green-600">{d.presenceRate}%</span></div>
            <div className="bg-gray-100 rounded-full h-2.5 overflow-hidden"><div className="bg-green-500 h-full rounded-full" style={{ width: `${d.presenceRate}%` }} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-green-50 rounded-lg p-3 text-center"><UserCheck className="h-4 w-4 text-green-600 mx-auto mb-1" /><p className="text-xl font-bold text-green-700">{d.present}</p><p className="text-xs text-green-600">Présences</p></div>
            <div className="bg-orange-50 rounded-lg p-3 text-center"><Timer className="h-4 w-4 text-orange-600 mx-auto mb-1" /><p className="text-xl font-bold text-orange-700">{d.late}</p><p className="text-xs text-orange-600">Retards</p></div>
            <div className="bg-red-50 rounded-lg p-3 text-center"><UserX className="h-4 w-4 text-red-600 mx-auto mb-1" /><p className="text-xl font-bold text-red-700">{d.absent}</p><p className="text-xs text-red-600">Absences</p></div>
          </div>
        </CardContent>
      </Card>

      {/* Les plans de traitement : proposés, acceptés, et ce qui reste à
          faire. Ici et non en Comptabilité : l'encours est du travail vendu,
          pas une recette, et le ranger parmi les chiffres d'argent lui
          donnerait précisément le sens que le bloc s'emploie à écarter.
          Autonome — il charge lui-même et ne rend rien pour un cabinet sans
          devis. */}
      <RapportPlansTraitement
        debut={periodRange(period, getNowInMaroc()).start}
        fin={periodRange(period, getNowInMaroc()).end}
        libellePeriode={PERIOD_LABELS[period]}
      />
        </div>
      ) : (
        <div className="space-y-6">
      {/* Recettes / Dépenses / Net — période */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-5">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide"><Wallet className="h-4 w-4" /> Recettes · {PERIOD_LABELS[period]} <Delta pct={variation(d.recettes, d.prevRecettes)} /></div>
          <p className="text-3xl font-bold text-gray-900 mt-2">{d.recettes.toLocaleString('fr-FR')} <span className="text-base font-medium text-gray-400">DH</span></p>
          {d.avoirs > 0 && (
            <p className="text-xs text-red-500 mt-1">− {d.avoirs.toLocaleString('fr-FR')} DH d&apos;avoirs émis</p>
          )}
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide"><Receipt className="h-4 w-4" /> Dépenses <Delta pct={variation(d.depenses, d.prevDepenses)} goodWhenUp={false} /></div>
          <p className="text-3xl font-bold text-orange-600 mt-2">{d.depenses.toLocaleString('fr-FR')} <span className="text-base font-medium text-gray-400">DH</span></p>
        </CardContent></Card>
        <Card><CardContent className="p-5">
          <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide"><TrendingUp className="h-4 w-4" /> Résultat net</div>
          <p className={`text-3xl font-bold mt-2 ${d.net >= 0 ? 'text-green-600' : 'text-red-600'}`}>{d.net.toLocaleString('fr-FR')} <span className="text-base font-medium text-gray-400">DH</span></p>
        </CardContent></Card>
      </div>

      {/* Caisse — ventilation par mode */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Banknote className="h-4 w-4 text-primary-500" /> Caisse — {PERIOD_LABELS[period]} (par mode de règlement)</CardTitle>
        </CardHeader>
        <CardContent>
          {caisseEntries.length === 0 ? (
            <p className="text-sm text-gray-400">Aucun encaissement sur la période.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {caisseEntries.map((k) => (
                <div key={k} className="bg-gray-50 rounded-lg p-3">
                  <p className="text-xs text-gray-500">{k === 'autre' ? 'Non précisé' : PM_LABELS[k]}</p>
                  <p className="text-lg font-bold text-gray-900 mt-0.5">{d.caisse[k].toLocaleString('fr-FR')} DH</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Le détail de la journée — et SEULEMENT sur une journée.
          Ces lignes étaient déjà calculées, mais ne servaient qu'aux exports :
          il fallait télécharger un fichier pour savoir qui avait réglé quoi ce
          soir. Sur un mois elles feraient trois cents lignes et noieraient
          l'écran, d'où la condition. */}
      {(period === 'today' || period === 'yesterday') && d.rows.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="h-4 w-4 text-primary-500" /> Détail de la journée
              <span className="ml-1 text-sm font-bold text-primary-600">
                {d.recettes.toLocaleString('fr-FR')} DH
              </span>
              <span className="text-xs font-normal text-gray-400">· {d.rows.length} encaissement{d.rows.length > 1 ? 's' : ''}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="divide-y divide-gray-50">
              {d.rows.map((r, i) => (
                <div key={`${r.invoice}-${i}`} className="flex items-center gap-3 py-2 text-sm flex-wrap">
                  <span className="font-medium text-gray-900 min-w-[140px]">{r.patient}</span>
                  <span className="text-xs text-gray-500 flex-1 min-w-[100px] truncate">{r.motif}</span>
                  <span className="text-xs text-gray-400">{r.mode}</span>
                  <span className="font-semibold text-gray-900 tabular-nums">{r.amount.toLocaleString('fr-FR')} DH</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Impayés — indépendant de la période : une dette reste due */}
      {d.unpaid.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Wallet className="h-4 w-4 text-red-500" /> Impayés
              <span className="ml-1 text-sm font-bold text-red-600">
                {d.unpaid.reduce((t, u) => t + u.due, 0).toLocaleString('fr-FR')} DH
              </span>
              <span className="text-xs font-normal text-gray-400">· {d.unpaid.length} consultation{d.unpaid.length > 1 ? 's' : ''}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {d.unpaid.map((u) => (
              <div key={u.id} className="flex items-center justify-between bg-red-50/60 rounded-lg px-3 py-2 text-sm gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs text-gray-400 w-20 shrink-0">{formatDateShort(u.date)}</span>
                  <span className="text-gray-800 font-medium truncate">{u.patient}</span>
                  {u.phone && <span className="text-xs text-gray-500 shrink-0 hidden sm:inline">{u.phone}</span>}
                  {u.invoice && <span className="text-[11px] text-gray-400 shrink-0 hidden md:inline">{u.invoice}</span>}
                </div>
                <span className="font-bold text-red-600 shrink-0">{u.due.toLocaleString('fr-FR')} DH</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Charges fixes */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Repeat className="h-4 w-4 text-primary-500" /> Charges fixes
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-gray-500">
            Loyer, salaires, eau, assurance… Saisie une fois, la dépense est créée
            automatiquement chaque mois. Chaque échéance reste modifiable dans la liste
            des dépenses ci-dessous.
          </p>

          <form onSubmit={addCharge} className="flex flex-col sm:flex-row gap-2">
            <Input value={chargeForm.label} onChange={(e) => setChargeForm({ ...chargeForm, label: e.target.value })}
              placeholder="Ex : Loyer du cabinet" className="flex-1" />
            <div className="relative sm:w-32">
              <Input type="number" min="0" step="any" value={chargeForm.amount}
                onChange={(e) => setChargeForm({ ...chargeForm, amount: e.target.value })}
                placeholder="Montant" className="pr-9" />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">DH</span>
            </div>
            <Select value={chargeForm.category} onValueChange={(v) => setChargeForm({ ...chargeForm, category: v })}>
              <SelectTrigger className="sm:w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                {EXPENSE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={chargeForm.day} onValueChange={(v) => setChargeForm({ ...chargeForm, day: v })}>
              <SelectTrigger className="sm:w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                {/* Jusqu'au 28 seulement : le 31 n'existe pas tous les mois. */}
                {Array.from({ length: 28 }, (_, i) => i + 1).map((j) => (
                  <SelectItem key={j} value={String(j)}>le {j}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" variant="outline" className="shrink-0"
              disabled={addingCharge || !chargeForm.label.trim() || !chargeForm.amount}>
              <Plus className="h-4 w-4 mr-1" /> {addingCharge ? 'Ajout…' : 'Ajouter'}
            </Button>
          </form>

          {charges.length === 0 ? (
            <p className="text-sm text-gray-400">Aucune charge fixe.</p>
          ) : (
            <div className="space-y-1.5">
              {charges.map((c) => (
                <div key={c.id} className={`group flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                  c.active ? 'bg-gray-50' : 'bg-gray-50/60 text-gray-400'}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={c.active ? 'text-gray-700 truncate' : 'truncate line-through'}>{c.label}</span>
                    <span className="text-[11px] font-medium text-gray-500 bg-white border border-gray-200 rounded-full px-2 py-0.5 shrink-0 hidden sm:inline">
                      {expenseCategoryLabel(c.category)}
                    </span>
                    <span className="text-xs text-gray-400 shrink-0">
                      {c.active ? `le ${c.day_of_month} de chaque mois` : 'arrêtée'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`font-semibold ${c.active ? 'text-orange-600' : ''}`}>
                      {Number(c.amount).toLocaleString('fr-FR')} DH
                    </span>
                    {c.active && (
                      <button onClick={() => stopCharge(c.id)} className="text-xs text-gray-400 hover:text-gray-700 underline">
                        Arrêter
                      </button>
                    )}
                    <button onClick={() => deleteCharge(c.id)} className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100" title="Supprimer">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dépenses */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Receipt className="h-4 w-4 text-primary-500" /> Dépenses du cabinet</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={addExpense} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input type="date" value={exp.date} onChange={(e) => setExp({ ...exp, date: e.target.value })} className="sm:w-40" />
              <Input value={exp.label} onChange={(e) => setExp({ ...exp, label: e.target.value })} placeholder="Ex : Loyer, fournitures…" className="flex-1" />
              <div className="relative sm:w-32">
                <Input type="number" min="0" step="any" value={exp.amount} onChange={(e) => setExp({ ...exp, amount: e.target.value })} placeholder="Montant" className="pr-9" />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">DH</span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Select value={exp.category} onValueChange={(v) => setExp({ ...exp, category: v })}>
                <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
              <label className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-gray-300 text-sm text-gray-500 cursor-pointer hover:border-gray-400">
                <Paperclip className="h-4 w-4 shrink-0" />
                <span className="truncate">{expFile ? expFile.name : 'Joindre le justificatif (facultatif)'}</span>
                <input type="file" accept="image/*,application/pdf" className="hidden"
                  onChange={(e) => setExpFile(e.target.files?.[0] ?? null)} />
              </label>
              <Button type="submit" variant="outline" disabled={addingExp || !exp.label.trim() || !exp.amount} className="shrink-0">
                <Plus className="h-4 w-4 mr-1" /> {addingExp ? 'Ajout…' : 'Ajouter'}
              </Button>
            </div>
          </form>
          {d.expenseRows.length === 0 ? (
            <p className="text-sm text-gray-400">Aucune dépense sur la période.</p>
          ) : (
            <div className="space-y-1.5">
              {d.expenseRows.map((e) => (
                <div key={e.id} className="group flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs text-gray-400 w-20 shrink-0">{formatDateShort(e.date)}</span>
                    <span className="text-gray-700 truncate">{e.label}</span>
                    <span className="text-[11px] font-medium text-gray-500 bg-white border border-gray-200 rounded-full px-2 py-0.5 shrink-0 hidden sm:inline">{expenseCategoryLabel(e.category)}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {e.receipt_path && (
                      <button onClick={() => openReceipt(e.receipt_path!)} className="text-gray-400 hover:text-primary-600" title="Voir le justificatif">
                        <Paperclip className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span className="font-semibold text-orange-600">{Number(e.amount).toLocaleString('fr-FR')} DH</span>
                    <button onClick={() => deleteExpense(e.id)} className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100" title="Supprimer"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {d.byCategory.size > 0 && (
            <div className="pt-3 border-t border-gray-100 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Répartition</p>
              {Array.from(d.byCategory.entries()).sort((a, b) => b[1] - a[1]).map(([cat, tot]) => (
                <div key={cat} className="flex items-center justify-between text-sm">
                  <span className="text-gray-600">{cat}</span>
                  <span className="font-semibold text-gray-800">{tot.toLocaleString('fr-FR')} DH</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* CA par mois */}
      {d.revenueByMonth.length > 0 && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary-500" /> Chiffre d&apos;affaires des derniers mois</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              {d.revenueByMonth.map((m) => (
                <div key={m.label} className="flex items-center gap-3">
                  <span className="text-xs text-gray-500 w-20 shrink-0 capitalize">{m.label}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-6 overflow-hidden">
                    <div className="bg-primary-500 h-full rounded-full flex items-center justify-end px-2 transition-all" style={{ width: `${Math.max(8, (m.total / maxMonth) * 100)}%` }}>
                      <span className="text-[11px] font-semibold text-white whitespace-nowrap">{m.total.toLocaleString('fr-FR')} DH</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
        </div>
      )}
    </div>
  )
}
