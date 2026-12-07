'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isDentalDoctor } from '@/lib/dental'
import { withConsultationSummary } from '@/lib/consultation-summary'
import { AppointmentList, type PaymentPayload } from '@/components/dashboard/AppointmentList'
import { AddAppointmentDialog } from '@/components/dashboard/AddAppointmentDialog'
import { WeekGrid } from '@/components/dashboard/WeekGrid'
import { MonthGrid } from '@/components/dashboard/MonthGrid'
import { posteUtile, posteActifs, nomPoste, type Poste } from '@/lib/postes'
import { couleurDuRdv } from '@/lib/motifs-couleurs'
import { posableAuCabinet } from '@/lib/motifs-dentaires'
import ChoixMotif, { type MotifChoisissable } from '@/components/shared/ChoixMotif'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import type { Appointment, Doctor, AppointmentStatus, AppointmentAttendance } from '@/types'
import { Plus, Search, Calendar, Ban, X, FileText, Armchair, CalendarClock } from 'lucide-react'
import DaySheet from '@/components/shared/DaySheet'
import { WalkInDialog, type PatientLite } from '@/components/dashboard/WalkInDialog'
import { UserPlus } from 'lucide-react'
import { format, startOfWeek, endOfWeek, addDays, subDays, startOfMonth, endOfMonth, addMonths, subMonths, isSameMonth, isSameDay, getDay, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { getNowInMaroc, ageFromBirthDate, minutesDepuis } from '@/lib/utils'
import { motsRecherche, filtreMot } from '@/lib/recherche-patient'
import { useRafraichissement } from '@/lib/rafraichissement'
import { ordreFile } from '@/lib/file-attente'

type ViewMode = 'day' | 'week' | 'month' | 'all'

export default function AppointmentsPage() {
  const router = useRouter()
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [doctor, setDoctor] = useState<Doctor | null>(null)
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  // Case cliquée dans le calendrier : elle ouvre la création déjà datée.
  const [creneauVise, setCreneauVise] = useState<{ date: string; heure: string } | null>(null)
  // Rendez-vous touché dans la grille : ses actions s'ouvrent sur place.
  const [actionsFor, setActionsFor] = useState<Appointment | null>(null)
  // Changer le jour ou l'heure depuis cette même fenêtre. Glisser le bloc
  // dans la grille ne suffisait pas : impossible de changer de SEMAINE en
  // glissant, et sur un téléphone le geste est hasardeux.
  const [modifOuverte, setModifOuverte] = useState(false)
  const [modifDate, setModifDate] = useState('')
  const [modifHeure, setModifHeure] = useState('')
  const [modifCreneaux, setModifCreneaux] = useState<string[]>([])
  const [modifChargement, setModifChargement] = useState(false)
  const [modifEnCours, setModifEnCours] = useState(false)
  const [modifErreur, setModifErreur] = useState('')
  const [walkInOpen, setWalkInOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('day')
  const [currentDate, setCurrentDate] = useState(getNowInMaroc())
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | 'all'>('all')
  // Les postes du cabinet (v89) et le filtre par poste. 'all' par défaut :
  // le matin, on veut la journée entière ; isoler un fauteuil est une
  // question qu'on pose ensuite.
  const [postes, setPostes] = useState<Poste[]>([])
  const [posteFilter, setPosteFilter] = useState<string>('all')
  // Blocage de créneau
  type Block = { id: string; date: string; start_time: string | null; end_time: string | null; reason: string | null }
  const [dayBlocks, setDayBlocks] = useState<Block[]>([])
  const [blockOpen, setBlockOpen] = useState(false)
  const [blockStart, setBlockStart] = useState('13:00')
  const [blockEnd, setBlockEnd] = useState('14:00')
  const [blockReason, setBlockReason] = useState('')
  const [blockFullDay, setBlockFullDay] = useState(false)
  // Date visée par le blocage. Elle suivait la date de navigation de l'agenda,
  // qui en vue Semaine ou Mois n'est pas un jour choisi par le médecin.
  const [blockDate, setBlockDate] = useState('')
  const [blocking, setBlocking] = useState(false)
  const [blockError, setBlockError] = useState('')

  const supabase = createClient()

  // Charge le médecin connecté
  useEffect(() => {
    async function loadDoctor() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase
        .from('doctors')
        .select('*')
        .eq('email', user.email)
        .single()
      setDoctor(data)
    }
    loadDoctor()
  }, [])

  // Raccourci « Nouveau rendez-vous » (accueil dermatologique) : ?nouveau=1
  // ouvre la création. Le paramètre est retiré de l'adresse aussitôt, sinon
  // une actualisation de la page rouvrirait la fenêtre.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('nouveau') !== '1') return
    setAddOpen(true)
    params.delete('nouveau')
    const reste = params.toString()
    window.history.replaceState(null, '', window.location.pathname + (reste ? '?' + reste : ''))
  }, [])

  // Charge les rendez-vous selon la vue
  /** Déplacer un rendez-vous en le faisant glisser dans la grille.
   *
   *  On passe par la route du médecin, comme la secrétaire passe par la
   *  sienne : c'est elle qui PRÉVIENT LE PATIENT par e-mail et propose le
   *  créneau libéré à la liste d'attente. Écrire directement en base
   *  déplaçait le rendez-vous sans que personne le sache.
   *
   *  En cas de refus on le DIT : un rendez-vous qui revient tout seul à sa
   *  place ferait croire que le geste n'a pas été compris. */
  async function deplacerRdv(apt: Appointment, jour: string, heure: string): Promise<string | null> {
    const res = await fetch(`/api/appointments/${apt.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: jour, time: heure }),
    })
    if (res.ok) return null
    const d = await res.json().catch(() => ({}))
    return res.status === 409
      ? (d.error || 'Ce créneau chevauche un autre rendez-vous.')
      : 'La modification a échoué. Le rendez-vous n’a pas bougé.'
  }

  async function deplacerDepuisCalendrier(apt: Appointment, jour: string, heure: string) {
    const erreur = await deplacerRdv(apt, jour, heure)
    if (erreur) { alert(erreur); return }
    await loadAppointments(true)
  }

  // DENTISTE : les motifs du cabinet, pour changer celui d'un rendez-vous
  // depuis sa fenêtre. Chargés une fois ; huit motifs, une requête légère.
  const estDentiste = !!doctor && isDentalDoctor([doctor.specialty, ...((doctor.specialties as string[] | null) ?? [])])
  const [motifs, setMotifs] = useState<MotifChoisissable[]>([])
  // Un dentiste ouvre son agenda sur la SEMAINE en couleurs, comme dans les
  // logiciels dentaires : la journée en liste reste à un clic. Une seule fois,
  // à l'arrivée — on ne lui reprend pas la vue qu'il a choisie ensuite.
  const semaineOuverte = useRef(false)
  useEffect(() => {
    if (estDentiste && !semaineOuverte.current) { semaineOuverte.current = true; setViewMode('week') }
  }, [estDentiste])
  useEffect(() => {
    if (!estDentiste || !doctor) return
    supabase.from('consultation_types').select('*').eq('doctor_id', doctor.id).eq('active', true).order('name')
      .then(({ data }) => setMotifs(((data ?? []) as (MotifChoisissable & { acte?: boolean | null; rdv?: boolean | null })[]).filter(posableAuCabinet)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estDentiste, doctor?.id])

  async function changerMotif(apt: Appointment, typeId: string): Promise<string | null> {
    const res = await fetch(`/api/appointments/${apt.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consultation_type_id: typeId }),
    })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      return d.error || 'Le motif n’a pas pu être changé.'
    }
    const m = motifs.find((x) => x.id === typeId)
    // La fenêtre montre aussitôt le nouveau motif ; la grille se relit.
    setActionsFor((a) => (a && a.id === apt.id ? {
      ...a, consultation_type_id: typeId,
      duration_minutes: m?.duration_minutes ?? a.duration_minutes,
      consultation_type: { ...(a.consultation_type ?? {}), ...(m ?? {}) } as Appointment['consultation_type'],
    } : a))
    await loadAppointments(true)
    return null
  }

  // Chaque rendez-vous ouvert repart de SA date et de SON heure.
  useEffect(() => {
    setModifOuverte(false)
    setModifErreur('')
    setModifDate(actionsFor?.date ?? '')
    setModifHeure(actionsFor?.time.substring(0, 5) ?? '')
  }, [actionsFor?.id])

  // Les créneaux libres du jour choisi, à la durée de CE motif et sur CE
  // fauteuil : ce sont ceux que la prise de rendez-vous proposerait.
  useEffect(() => {
    if (!modifOuverte || !modifDate || !doctor || !actionsFor) { setModifCreneaux([]); return }
    let annule = false
    setModifChargement(true)
    const params = new URLSearchParams({ doctor_id: doctor.id, date: modifDate })
    if (actionsFor.consultation_type_id) params.set('type', actionsFor.consultation_type_id)
    if (actionsFor.poste_id) params.set('poste', actionsFor.poste_id)
    fetch(`/api/slots?${params.toString()}`)
      .then((r) => r.json())
      .then((d: { slots?: { time: string; available: boolean }[] }) => {
        if (!annule) setModifCreneaux((d.slots ?? []).filter((c) => c.available).map((c) => c.time))
      })
      .catch(() => { if (!annule) setModifCreneaux([]) })
      .finally(() => { if (!annule) setModifChargement(false) })
    return () => { annule = true }
  }, [modifOuverte, modifDate, doctor?.id, actionsFor?.id])

  async function enregistrerModif() {
    const a = actionsFor
    if (!a || !modifDate || !/^\d{2}:\d{2}$/.test(modifHeure)) { setModifErreur('Choisissez un jour et une heure.'); return }
    if (modifDate === a.date && modifHeure === a.time.substring(0, 5)) { setModifOuverte(false); return }
    setModifEnCours(true); setModifErreur('')
    const erreur = await deplacerRdv(a, modifDate, modifHeure)
    setModifEnCours(false)
    if (erreur) { setModifErreur(erreur); return }
    setActionsFor(null)
    await loadAppointments(true)
  }

  const loadAppointments = useCallback(async (silencieux = false) => {
    if (!doctor) return
    // Le rafraîchissement automatique ne remet PAS les squelettes de
    // chargement : un écran qui clignote toutes les quarante-cinq secondes
    // pendant qu'on le lit, on finit par ne plus le regarder.
    if (!silencieux) setLoading(true)

    try {
      let query = supabase
        .from('appointments')
        .select('*, patient:patients(*), consultation_type:consultation_types(*)')
        .eq('doctor_id', doctor.id)
        .order('date', { ascending: true })
        .order('time', { ascending: true })

      if (viewMode === 'day') {
        const dateStr = format(currentDate, 'yyyy-MM-dd')
        query = query.eq('date', dateStr)
      } else if (viewMode === 'week') {
        const weekStart = format(startOfWeek(currentDate, { weekStartsOn: 1 }), 'yyyy-MM-dd')
        const weekEnd = format(endOfWeek(currentDate, { weekStartsOn: 1 }), 'yyyy-MM-dd')
        query = query.gte('date', weekStart).lte('date', weekEnd)
      } else if (viewMode === 'month') {
        const mStart = format(startOfMonth(currentDate), 'yyyy-MM-dd')
        const mEnd = format(endOfMonth(currentDate), 'yyyy-MM-dd')
        query = query.gte('date', mStart).lte('date', mEnd)
      }

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter)
      }

      const { data } = await query
      // Résumé des RDV clôturés (note + ordonnances + certificats + constantes) :
      // helper partagé, pour être identique à l'agenda cabinet et au tableau de bord.
      // Forfait Agenda : on ne charge même pas notes, ordonnances et constantes.
      // Masquer l'affichage ne suffit pas — ces données transitent alors par le
      // navigateur, ce qui contredit la promesse « aucune donnée de santé ».
      const brut = (data ?? []) as Appointment[]
      const list = doctor.plan === 'complet'
        ? await withConsultationSummary(supabase, brut)
        : brut

      // Mots de l'accueil (v77), lus à part : une table absente ne doit pas
      // vider l'agenda. Sur la vue du jour seulement — un mot sur un
      // rendez-vous du mois prochain n'intéresse personne ce matin.
      let avecMots = list
      if (viewMode === 'day' && list.length > 0 && list.length <= 200) {
        const { data: motsData } = await supabase
          .from('appointment_messages')
          .select('appointment_id, auteur, auteur_nom, contenu, created_at')
          .in('appointment_id', list.map((a) => a.id))
          .order('created_at', { ascending: true })
        if (motsData && motsData.length > 0) {
          const parRdv = new Map<string, typeof motsData>()
          for (const m of motsData) {
            const l = parRdv.get(m.appointment_id) ?? []
            l.push(m)
            parRdv.set(m.appointment_id, l)
          }
          avecMots = list.map((a) => ({ ...a, mots: parRdv.get(a.id) ?? [] }))
        }
      }

      setAppointments(avecMots)
    } finally {
      setLoading(false)
    }
  }, [doctor, viewMode, currentDate, statusFilter, supabase])

  useEffect(() => {
    loadAppointments()
  }, [loadAppointments])

  // ── La salle d'attente bouge sans nous ────────────────────────────────
  //
  // La secrétaire pointe les arrivées depuis son poste. Sans ce
  // rafraîchissement, le médecin ne l'apprend qu'en rechargeant la page —
  // autant ne rien afficher. Seulement sur la vue du JOUR : personne n'attend
  // dans une salle d'attente du mois prochain.
  useRafraichissement(() => {
    if (!doctor || viewMode !== 'day') return
    if (format(getNowInMaroc(), 'yyyy-MM-dd') !== format(currentDate, 'yyyy-MM-dd')) return
    loadAppointments(true)
  })

  // ── Patient sans RDV (walk-in) ──────────────────────────────────────────
  async function searchWalkInPatients(q: string): Promise<PatientLite[]> {
    if (!doctor) return []
    // Un filtre PAR MOT, combinés en ET : voir lib/recherche-patient.ts.
    const mots = motsRecherche(q)
    if (mots.length === 0) return []
    let req = supabase.from('patients')
      .select('id, first_name, last_name, phone')
      .eq('doctor_id', doctor.id)
    for (const mot of mots) req = req.or(filtreMot(mot))
    const { data } = await req.limit(8)
    return (data ?? []) as PatientLite[]
  }

  async function addWalkIn(arg: {
    patientId?: string
    newPatient?: { first_name: string; last_name: string; phone: string; birth_date?: string }
    consultationTypeId?: string
    durationMinutes?: number
  }) {
    if (!doctor) throw new Error('Médecin introuvable')
    let patientId = arg.patientId
    if (!patientId && arg.newPatient) {
      // La date de naissance était COLLECTÉE par la fenêtre — qui affiche même
      // l'âge calculé pendant la frappe — puis jetée ici : la fiche créée au
      // comptoir n'avait jamais d'âge, et ses ordonnances partaient sans.
      const { data, error } = await supabase.from('patients')
        .insert({
          doctor_id: doctor.id,
          first_name: arg.newPatient.first_name,
          last_name: arg.newPatient.last_name,
          phone: arg.newPatient.phone,
          birth_date: arg.newPatient.birth_date || null,
          // `age` est écrit EN PLUS, comme partout ailleurs (fiche patient,
          // routes secrétaire) : c'est cette colonne que lisent l'ordonnance
          // et le certificat, pas la date de naissance.
          age: ageFromBirthDate(arg.newPatient.birth_date),
        })
        .select('id').single()
      if (error || !data) throw new Error('Échec de la création du patient')
      patientId = data.id
    }
    if (!patientId) throw new Error('Aucun patient')

    const now = getNowInMaroc()
    const { error } = await supabase.from('appointments').insert({
      doctor_id: doctor.id,
      patient_id: patientId,
      date: format(now, 'yyyy-MM-dd'),
      time: format(now, 'HH:mm'),
      status: 'confirmed',
      walk_in: true,
      queue_status: 'arrive',
      attendance: 'present',
      // Motif de la visite : il porte la durée ET le tarif. Sans lui, la
      // consultation s'ouvrait avec « Total dû : 0 » et le praticien retapait
      // son prix à chaque patient du comptoir. Le montant n'est PAS écrit ici :
      // l'écran de consultation le pré-remplit depuis le motif, comme pour un
      // rendez-vous pris en ligne — une seule source de vérité pour le prix.
      consultation_type_id: arg.consultationTypeId ?? null,
      duration_minutes: arg.durationMinutes ?? doctor.appointment_duration ?? 30,
    })
    if (error) throw new Error('Échec de l\'ajout à la file')
    // Bascule sur aujourd'hui pour voir le patient ajouté
    setViewMode('day'); setCurrentDate(getNowInMaroc())
    await loadAppointments()
  }

  // Blocages du jour affiché (vue Jour)
  const loadDayBlocks = useCallback(async () => {
    if (!doctor || viewMode === 'all') { setDayBlocks([]); return }
    // La vue Semaine dessine les blocages dans sa grille : on charge donc la
    // plage affichée, et plus seulement le jour courant.
    const from = viewMode === 'week'
      ? format(startOfWeek(currentDate, { weekStartsOn: 1 }), 'yyyy-MM-dd')
      : viewMode === 'month'
        ? format(startOfMonth(currentDate), 'yyyy-MM-dd')
        : format(currentDate, 'yyyy-MM-dd')
    const to = viewMode === 'week'
      ? format(endOfWeek(currentDate, { weekStartsOn: 1 }), 'yyyy-MM-dd')
      : viewMode === 'month'
        ? format(endOfMonth(currentDate), 'yyyy-MM-dd')
        : format(currentDate, 'yyyy-MM-dd')
    const { data } = await supabase.from('blocked_dates')
      .select('id, date, start_time, end_time, reason')
      .eq('doctor_id', doctor.id)
      .gte('date', from).lte('date', to)
      .order('date', { ascending: true }).order('start_time', { ascending: true })
    setDayBlocks((data ?? []) as Block[])
  }, [doctor, viewMode, currentDate, supabase])

  useEffect(() => { loadDayBlocks() }, [loadDayBlocks])

  async function addBlock() {
    if (!doctor) return
    if (!blockDate) { setBlockError('Choisissez une date.'); return }
    if (!blockFullDay && (!blockStart || !blockEnd || blockEnd <= blockStart)) {
      setBlockError('L\'heure de fin doit être après l\'heure de début.'); return
    }
    setBlocking(true); setBlockError('')
    const { error } = await supabase.from('blocked_dates').insert({
      doctor_id: doctor.id,
      date: blockDate,
      start_time: blockFullDay ? null : blockStart,
      end_time: blockFullDay ? null : blockEnd,
      reason: blockReason.trim() || null,
    })
    setBlocking(false)
    if (error) { setBlockError('Échec du blocage. Réessayez.'); return }
    setBlockOpen(false); setBlockReason('')
    // Le blocage peut viser un autre jour que celui affiché : on s'y rend,
    // sinon le médecin ne verrait rien de ce qu'il vient de faire.
    if (blockDate !== format(currentDate, 'yyyy-MM-dd')) {
      setViewMode('day')
      setCurrentDate(parseISO(blockDate))
      return   // le changement de date relance les deux chargements
    }
    await loadDayBlocks()
    await loadAppointments()
  }

  async function removeBlock(id: string) {
    const { error } = await supabase.from('blocked_dates').delete().eq('id', id)
    if (error) { alert(error.message || 'Le déblocage a échoué. Réessayez.'); return }
    await loadDayBlocks()
  }

  // Les fauteuils du cabinet, chargés une fois. Une table absente (v89 non
  // passée) renvoie une liste vide, et tout l'affichage lié aux postes
  // disparaît de lui-même.
  useEffect(() => {
    fetch('/api/postes')
      .then((r) => (r.ok ? r.json() : { postes: [] }))
      .then((d) => setPostes(d.postes ?? []))
      .catch(() => { /* pas de postes : l'agenda est celui d'avant */ })
  }, [])

  // Filtre par recherche côté client
  const filtered = appointments.filter((apt) => {
    // Filtre par poste. '__aucun__' isole les rendez-vous sans poste précisé,
    // qui sont une catégorie réelle et pas un oubli.
    if (posteFilter !== 'all') {
      const sien = apt.poste_id ?? '__aucun__'
      if (sien !== posteFilter) return false
    }
    if (!searchQuery) return true
    const q = searchQuery.toLowerCase()
    const patient = apt.patient
    if (!patient) return false
    return (
      patient.first_name.toLowerCase().includes(q) ||
      patient.last_name.toLowerCase().includes(q) ||
      patient.phone.includes(q)
    )
  })

  // Compteurs : un rendez-vous annulé n'occupe plus l'agenda et n'est donc pas
  // compté — 12 RDV dont 1 annulé s'annoncent « 11 ». Exception : quand le
  // médecin demande explicitement les annulés dans le filtre, il veut les voir
  // comptés, sinon l'écran afficherait « 0 rendez-vous » au-dessus d'une liste
  // qui n'est pas vide.
  const actifs = statusFilter === 'cancelled'
    ? filtered
    : filtered.filter((a) => a.status !== 'cancelled')
  const nbAnnules = filtered.length - actifs.length


  async function handleStatusChange(id: string, status: AppointmentStatus) {
    await fetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    await loadAppointments()
  }

  // Déplace un RDV vers une nouvelle date/heure. Lance en cas de collision (409).
  async function handleReschedule(id: string, date: string, time: string) {
    const res = await fetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, time }),
    })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      throw new Error(d.error || 'Échec du déplacement du rendez-vous.')
    }
    await loadAppointments()
  }

  async function handleAttendanceChange(id: string, attendance: AppointmentAttendance) {
    const res = await fetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attendance }),
    })
    const d = await res.json().catch(() => null)
    if (!res.ok) {
      alert(d?.error || 'La présence n’a pas pu être enregistrée. Réessayez.')
      return
    }
    // On reprend ce que le SERVEUR a écrit (présence ET file) : il peut
    // garder un retard, ou faire entrer le patient dans la salle d'attente.
    // Recopier seulement la présence demandée laissait l'écran mentir.
    setAppointments((prev) =>
      prev.map((a) => a.id === id
        ? { ...a, attendance: d?.attendance ?? attendance, queue_status: d && 'queue_status' in d ? d.queue_status : a.queue_status, queue_arrived_at: d?.queue_arrived_at ?? a.queue_arrived_at }
        : a)
    )
  }

  // Enregistre l'encaissement (montant payé, total dû, mode de règlement).
  // null = annuler le paiement. On attend la confirmation serveur avant l'UI.
  async function handlePayment(id: string, payload: PaymentPayload) {
    const res = await fetch(`/api/appointments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(data.error || 'Échec de l\'enregistrement du paiement')
    }
    const updated = await res.json().catch(() => null)
    setAppointments((prev) =>
      prev.map((a) => a.id === id
        ? {
            ...a,
            amount_paid: payload.amount_paid,
            amount_due: payload.amount_due,
            payment_method: payload.payment_method,
            paid_at: updated?.paid_at ?? (payload.amount_paid !== null ? new Date().toISOString() : null),
          }
        : a)
    )
  }

  // Navigation dates
  function navigate(direction: 'prev' | 'next') {
    if (viewMode === 'day') {
      setCurrentDate(direction === 'next' ? addDays(currentDate, 1) : subDays(currentDate, 1))
    } else if (viewMode === 'month') {
      setCurrentDate(direction === 'next' ? addMonths(currentDate, 1) : subMonths(currentDate, 1))
    } else {
      setCurrentDate(direction === 'next' ? addDays(currentDate, 7) : subDays(currentDate, 7))
    }
  }

  // Patients physiquement présents et pas encore reçus. On ne garde que les
  // rendez-vous d'AUJOURD'HUI : un « arrivé » oublié hier ne doit pas gonfler
  // le compte de ce matin. Triés par ordre d'arrivée, pas par heure de
  // rendez-vous — c'est l'ordre de la salle d'attente.
  const jourMaroc = format(getNowInMaroc(), 'yyyy-MM-dd')
  // Même ordre que l'écran de la salle d'attente (urgences d'abord) : deux
  // écrans qui ne s'accordent pas sur « qui est le suivant » sèment le doute.
  const enAttente = ordreFile(appointments
    .filter((a) => a.date === jourMaroc && a.status !== 'cancelled' && a.queue_status === 'arrive'))

  const dateLabel = viewMode === 'day'
    ? format(currentDate, 'EEEE d MMMM yyyy', { locale: fr })
    : viewMode === 'month'
    ? format(currentDate, 'MMMM yyyy', { locale: fr })
    : `Semaine du ${format(startOfWeek(currentDate, { weekStartsOn: 1 }), 'd MMM', { locale: fr })} au ${format(endOfWeek(currentDate, { weekStartsOn: 1 }), 'd MMM yyyy', { locale: fr })}`

  // Construit la grille du mois (lundi → dimanche) pour la vue calendrier
  function buildMonthGrid(): Date[] {
    const first = startOfMonth(currentDate)
    const offset = (getDay(first) + 6) % 7 // lundi = 0
    const gridStart = subDays(first, offset)
    return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  }
  // Compte des RDV (non annulés) par jour pour la vue mois
  const countByDay = new Map<string, number>()
  if (viewMode === 'month') {
    for (const a of filtered) {
      if (a.status === 'cancelled') continue
      countByDay.set(a.date, (countByDay.get(a.date) ?? 0) + 1)
    }
  }

  return (
    <div className="space-y-6">
      {/* ── Qui attend, maintenant ────────────────────────────────────────
          L'information venait déjà du poste de la secrétaire — elle arrivait
          sous la forme d'une pastille « Présent », qui dit « est venu » et non
          « attend ». Elle reste d'ailleurs après la consultation. Ce bandeau
          répond à la seule question du moment, et disparaît quand la salle est
          vide : une carte qui affiche « 0 patient » finit par ne plus être lue.
          Il ne s'affiche qu'aujourd'hui, et compte à partir des heures posées
          par la base (v76). Sans la migration, aucune heure, donc rien. */}
      {enAttente.length > 0 && (
        <a href="/salle-attente" title="Ouvrir la salle d’attente" className="flex items-center gap-3 flex-wrap bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 hover:bg-blue-100 transition-colors">
          <Armchair className="h-5 w-5 text-blue-600 shrink-0" />
          <span className="text-sm font-semibold text-blue-800">
            {enAttente.length} patient{enAttente.length > 1 ? 's' : ''} en salle d&apos;attente
          </span>
          {/* Les noms seuls. La durée est répétée sur chaque ligne de
              l'agenda, où elle désigne UN patient : ici, trois « (1 min) »
              côte à côte n'apprenaient rien et alourdissaient la lecture. */}
          <span className="text-sm text-blue-700 min-w-0">
            {enAttente.slice(0, 3).map((a, i) => (
              <span key={a.id}>
                {i > 0 && ' · '}
                {a.urgent && <span className="font-bold text-red-600">Urgent : </span>}
                {a.patient ? `${a.patient.first_name} ${a.patient.last_name}` : 'Patient'}
              </span>
            ))}
            {enAttente.length > 3 && ` · +${enAttente.length - 3}`}
          </span>
        </a>
      )}

      {/* En-tête */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Rendez-vous</h1>
          <p className="text-sm text-gray-500 mt-1">{actifs.length} RDV affichés</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" onClick={() => setSheetOpen(true)} disabled={!doctor}>
            <FileText className="h-4 w-4 mr-2" /> Feuille de route
          </Button>
          <Button variant="outline" onClick={() => setWalkInOpen(true)} disabled={!doctor}>
            <UserPlus className="h-4 w-4 mr-2" /> Sans RDV
          </Button>
          <Button variant="outline" onClick={() => { setBlockError(''); setBlockFullDay(false); setBlockDate(format(currentDate, 'yyyy-MM-dd')); setBlockOpen(true) }} disabled={!doctor}>
            <Ban className="h-4 w-4 mr-2" /> Bloquer un créneau
          </Button>
          <Button onClick={() => setAddOpen(true)} disabled={!doctor}>
            <Plus className="h-4 w-4 mr-2" />
            Nouveau RDV
          </Button>
        </div>
      </div>

      {/* Créneaux bloqués du jour (vue Jour) */}
      {viewMode === 'day' && dayBlocks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {dayBlocks.filter((b) => b.date === format(currentDate, 'yyyy-MM-dd')).map((b) => (
            <span key={b.id} className="inline-flex items-center gap-1.5 text-xs bg-red-50 text-red-700 border border-red-100 rounded-full pl-3 pr-1.5 py-1">
              <Ban className="h-3 w-3" />
              {b.start_time ? `${b.start_time.slice(0, 5)}–${(b.end_time ?? '').slice(0, 5)}` : 'Journée bloquée'}{b.reason ? ` · ${b.reason}` : ''}
              <button onClick={() => removeBlock(b.id)} className="rounded-full hover:bg-red-200 p-0.5" aria-label="Débloquer"><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}

      {/* Filtres */}
      <Card>
        <CardContent className="p-4 space-y-3">
          {/* Vue et navigation */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex rounded-lg border overflow-hidden">
              {(['day', 'week', 'month', 'all'] as ViewMode[]).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                    viewMode === mode
                      ? 'bg-primary-500 text-white'
                      : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {mode === 'day' ? 'Jour' : mode === 'week' ? 'Semaine' : mode === 'month' ? 'Mois' : 'Tous'}
                </button>
              ))}
            </div>

            {viewMode !== 'all' && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button variant="outline" size="sm" onClick={() => navigate('prev')}>←</Button>
                <Button variant="outline" size="sm" onClick={() => navigate('next')}>→</Button>
                <span className="text-sm font-medium text-gray-700 capitalize text-center flex-1 min-w-0 truncate">
                  {dateLabel}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCurrentDate(getNowInMaroc())}
                  className="text-primary-500 shrink-0"
                >
                  Aujourd&apos;hui
                </Button>
              </div>
            )}
          </div>

          {/* Recherche + filtre statut */}
          <div className="flex gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un patient…"
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as AppointmentStatus | 'all')}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les rendez-vous</SelectItem>
                <SelectItem value="pending">À confirmer</SelectItem>
                <SelectItem value="confirmed">Confirmés</SelectItem>
                <SelectItem value="cancelled">Annulés</SelectItem>
              </SelectContent>
            </Select>
            {/* Le filtre par poste n'apparaît qu'à partir de DEUX fauteuils :
                avec un seul, il n'y a rien à trier. */}
            {posteUtile(postes) && (
              <Select value={posteFilter} onValueChange={setPosteFilter}>
                <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les postes</SelectItem>
                  {posteActifs(postes).map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.nom}</SelectItem>
                  ))}
                  <SelectItem value="__aucun__">Sans poste précisé</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Liste */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary-500" />
            {loading ? 'Chargement…' : (
              <>
                {actifs.length} rendez-vous
                {nbAnnules > 0 && (
                  <span className="font-normal text-gray-400">
                    {' '}· {nbAnnules} annulé{nbAnnules > 1 ? 's' : ''}
                  </span>
                )}
              </>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : viewMode === 'month' ? (
            /* Grille calendrier mensuelle */
            <MonthGrid
              days={buildMonthGrid()}
              month={currentDate}
              appointments={filtered}
              blocks={dayBlocks}
              onSelectDay={(day) => { setCurrentDate(day); setViewMode('day') }}
              onSelectAppointment={(apt) => setActionsFor(apt)}
              cases={!!doctor && isDentalDoctor([doctor.specialty, ...((doctor.specialties as string[] | null) ?? [])])}
            />
          ) : viewMode === 'week' && doctor ? (
            /* Grille horaire hebdomadaire */
            <WeekGrid
              weekStart={startOfWeek(currentDate, { weekStartsOn: 1 })}
              appointments={filtered}
              postes={postes}
              blocks={dayBlocks}
              workingHours={doctor.working_hours}
              defaultDuration={doctor.appointment_duration}
              onSelectDay={(day) => { setCurrentDate(day); setViewMode('day') }}
              onSelectAppointment={(apt) => setActionsFor(apt)}
              onCreate={(jour, heure) => { setCreneauVise({ date: jour, heure }); setAddOpen(true) }}
              onMove={(apt, jour, heure) => deplacerDepuisCalendrier(apt, jour, heure)}
              vif={estDentiste}
            />
          ) : (
            <AppointmentList
              appointments={filtered}
              postes={postes}
              onStatusChange={handleStatusChange}
              onAttendanceChange={handleAttendanceChange}
              onPayment={handlePayment}
              onViewPatient={(patientId) => router.push(`/patients/${patientId}`)}
              onReschedule={handleReschedule}
              onRefresh={() => loadAppointments(true)}
              plan={doctor?.plan === 'complet' ? 'complet' : 'agenda'}
              dentaire={doctor?.plan === 'complet' && isDentalDoctor([doctor?.specialty, ...((doctor?.specialties as string[] | null) ?? [])])}
            />
          )}
        </CardContent>
      </Card>

      {/* Dialog ajout */}
      {doctor && (
        <AddAppointmentDialog
          open={addOpen}
          onOpenChange={(o) => { setAddOpen(o); if (!o) setCreneauVise(null) }}
          doctor={doctor}
          onSuccess={loadAppointments}
          dateInitiale={creneauVise?.date}
          heureInitiale={creneauVise?.heure}
        />
      )}

      {sheetOpen && doctor && (
        <DaySheet
          doctorName={doctor.name}
          date={format(currentDate, 'yyyy-MM-dd')}
          items={appointments
            .filter((a) => a.date === format(currentDate, 'yyyy-MM-dd') && a.status !== 'cancelled')
            .map((a) => ({
              id: a.id,
              time: a.time,
              duration: a.duration_minutes ?? null,
              name: a.patient ? `${a.patient.first_name} ${a.patient.last_name}` : 'Patient',
              motif: a.consultation_type?.name || a.notes || null,
              phone: a.patient?.phone ?? null,
              attendance: a.attendance ?? null,
            queue_status: a.queue_status ?? null,
              amount_paid: a.amount_paid ?? null,
              payment_method: a.payment_method ?? null,
            }))}
          blocks={dayBlocks}
          onClose={() => setSheetOpen(false)}
        />
      )}

      {/* Dialog : patient sans RDV */}
      <WalkInDialog open={walkInOpen} onOpenChange={setWalkInOpen} onSearch={searchWalkInPatients} onSubmit={addWalkIn} doctorId={doctor?.id ?? null} />

      {/* Dialog : bloquer un créneau */}
      {/* Les actions d'un rendez-vous touché dans le calendrier : ouvrir le
          dossier, annuler. On reste dans la grille — y renvoyer vers la liste
          faisait perdre la vue d'ensemble qu'on était venu chercher. Pour
          changer l'heure, on fait glisser. */}
      <Dialog open={!!actionsFor} onOpenChange={(o) => !o && setActionsFor(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {actionsFor?.patient ? `${actionsFor.patient.first_name} ${actionsFor.patient.last_name}` : 'Rendez-vous'}
            </DialogTitle>
          </DialogHeader>
          {actionsFor && (
            <div className="space-y-2">
              <p className="text-sm text-gray-500 capitalize">
                {format(new Date(actionsFor.date + 'T12:00:00'), 'EEEE d MMMM', { locale: fr })} à {actionsFor.time.substring(0, 5)}
              </p>
              {/* Le motif : ce que le patient vient faire, dans la couleur
                  qui le désigne sur la grille. */}
              <div className="flex items-start gap-2 rounded-lg bg-gray-50 px-3 py-2">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${couleurDuRdv(actionsFor)?.point ?? 'bg-primary-500'}`} />
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-gray-900">
                    {actionsFor.consultation_type?.name || <span className="text-gray-500 font-normal">Motif non précisé</span>}
                  </p>
                  <p className="text-xs text-gray-500">
                    {actionsFor.duration_minutes || actionsFor.consultation_type?.duration_minutes || doctor?.appointment_duration || 30} min
                    {posteUtile(postes) && nomPoste(postes, actionsFor.poste_id) ? ` · ${nomPoste(postes, actionsFor.poste_id)}` : ''}
                  </p>
                  {actionsFor.notes && actionsFor.notes !== actionsFor.consultation_type?.name && (
                    <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{actionsFor.notes}</p>
                  )}
                </div>
              </div>

              {/* DENTISTE : changer le motif en un geste. */}
              {estDentiste && motifs.length > 0 && (
                <ChoixMotif motifs={motifs} actuel={actionsFor.consultation_type_id}
                  onChoisir={(id) => changerMotif(actionsFor, id)} />
              )}

              {/* Changer le jour ou l'heure. */}
              {!modifOuverte ? (
                <Button variant="outline" className="w-full justify-start" onClick={() => setModifOuverte(true)}>
                  <CalendarClock className="h-4 w-4 mr-2" /> Modifier le jour ou l’heure
                </Button>
              ) : (
                <div className="rounded-lg border border-primary-200 bg-primary-50/40 p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Jour</Label>
                      <Input type="date" value={modifDate}
                        onChange={(e) => { setModifDate(e.target.value); setModifErreur('') }} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Heure</Label>
                      <Input type="time" step={300} value={modifHeure}
                        onChange={(e) => { setModifHeure(e.target.value); setModifErreur('') }} />
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] text-gray-500 mb-1">
                      {modifChargement ? 'Recherche des créneaux libres…'
                        : modifCreneaux.length > 0 ? 'Créneaux libres ce jour-là :'
                        : 'Aucun créneau libre ce jour-là — vous pouvez quand même saisir une heure.'}
                    </p>
                    {!modifChargement && modifCreneaux.length > 0 && (
                      <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                        {modifCreneaux.map((t) => (
                          <button key={t} type="button" onClick={() => { setModifHeure(t); setModifErreur('') }}
                            className={`rounded-md border px-2 py-1 text-xs font-medium transition ${
                              modifHeure === t ? 'border-primary-500 bg-primary-500 text-white'
                                               : 'border-gray-200 bg-white text-gray-700 hover:border-primary-300'}`}>
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {modifErreur && <p className="text-xs text-red-600 bg-red-50 rounded p-2">{modifErreur}</p>}
                  <div className="flex gap-2 justify-end">
                    <Button type="button" variant="outline" size="sm" onClick={() => setModifOuverte(false)}>Annuler</Button>
                    <Button type="button" size="sm" onClick={enregistrerModif} disabled={modifEnCours}>
                      {modifEnCours ? 'Enregistrement…' : 'Enregistrer'}
                    </Button>
                  </div>
                </div>
              )}

              <Button variant="outline" className="w-full justify-start"
                onClick={() => { const a = actionsFor; setActionsFor(null); if (a.patient_id) router.push(`/patients/${a.patient_id}`) }}>
                Ouvrir le dossier du patient
              </Button>
              <Button variant="outline" className="w-full justify-start"
                onClick={() => { const a = actionsFor; setActionsFor(null); setCurrentDate(new Date(a.date + 'T12:00:00')); setViewMode('day') }}>
                Voir la journée
              </Button>
              <Button variant="outline" className="w-full justify-start text-red-600 hover:text-red-700"
                onClick={async () => {
                  const a = actionsFor
                  if (!confirm('Annuler ce rendez-vous ?')) return
                  setActionsFor(null)
                  const { error } = await supabase.from('appointments').update({ status: 'cancelled' }).eq('id', a.id)
                  if (error) { alert('L’annulation a échoué.'); return }
                  await loadAppointments(true)
                }}>
                <X className="h-4 w-4 mr-2" /> Annuler le rendez-vous
              </Button>
              <p className="text-[11px] text-gray-400 pt-1">
                Pour un simple changement d’heure, vous pouvez aussi faire glisser le rendez-vous dans la grille.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={blockOpen} onOpenChange={setBlockOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Bloquer un créneau</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-gray-500">Le créneau bloqué devient indisponible pour les patients (en ligne) et pour votre secrétaire.</p>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input
                type="date"
                value={blockDate}
                min={format(getNowInMaroc(), 'yyyy-MM-dd')}
                onChange={(e) => setBlockDate(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={blockFullDay} onChange={(e) => setBlockFullDay(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-primary-500" />
              Bloquer toute la journée
            </label>
            {!blockFullDay && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>De</Label>
                  <Input type="time" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>À</Label>
                  <Input type="time" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} />
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Motif (optionnel)</Label>
              <Input value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Ex : urgence, visite extérieure, pause…" />
            </div>
            {blockError && <p className="text-sm text-red-500 bg-red-50 p-2 rounded-lg">{blockError}</p>}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setBlockOpen(false)}>Annuler</Button>
            <Button onClick={addBlock} disabled={blocking}>{blocking ? 'Blocage…' : 'Bloquer'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
