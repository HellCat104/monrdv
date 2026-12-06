'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import DentalChart from '@/components/dashboard/DentalChart'
import GrowthChart from '@/components/dashboard/GrowthChart'
import VaccinationCard from '@/components/dashboard/VaccinationCard'
import { isDentalDoctor } from '@/lib/dental'
import AnamneseDentaire from '@/components/dashboard/AnamneseDentaire'
import BandeauRisques from '@/components/dashboard/BandeauRisques'
import { risquesActifs, aVerifier, anamneseRemplie, anamneseAncienne, type Anamnese } from '@/lib/anamnese'
import { compterEtiquettes, porteEtiquette } from '@/lib/pathologies'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { AppointmentList, type PaymentPayload } from '@/components/dashboard/AppointmentList'
import type { Patient, Appointment, ConsultationNote, PatientDocument, Recall, VitalSign, Prescription, Certificate } from '@/types'
import { allVitalDefs, resolveEnabledVitals, MUTUELLES_MAROC, BLOOD_GROUPS, isPediatricDoctor, isPsychiatricDoctor, PSY_NOTE_TEMPLATE, type VitalDef, RECALL_OUVERTS, specialitesDu } from '@/types'
import { CERT_TEMPLATES } from '@/lib/certificats'
import { getInitials, formatDateShort, formatDateFr, getNowInMaroc, ageFromBirthDate, formatAge } from '@/lib/utils'
import { Users, Search, Phone, Calendar, Save, Check, UserPlus, UserCheck, UserX, Clock, Trash2, AlertTriangle, HeartPulse, Pill, NotebookPen, Plus, Paperclip, Download, Upload, Activity, BellRing, X, Lock, Printer, GitMerge, ListChecks, FileText, RefreshCw, Scissors, Syringe } from 'lucide-react'
import { messageQuota } from '@/lib/stockage'

const DOC_BUCKET = 'patient-documents'

/** Date du jour au Maroc, au format des colonnes `date` (YYYY-MM-DD).
 *  `toISOString()` renverrait la date UTC, qui peut être la veille. */
function jourMaroc(): string {
  const d = getNowInMaroc()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Libellé d'une durée de suivi, identique à celui du menu déroulant :
 *  le sous-titre disait « pas vus depuis 24 mois » là où le filtre affichait
 *  « 2 ans ». Deux formulations pour un même réglage font douter du compte. */
const LIBELLE_SUIVI: Record<string, string> = { '6': '6 mois', '12': '1 an', '24': '2 ans' }

/** Nombre de mois entiers écoulés depuis une date (YYYY-MM-DD). */
function moisDepuis(jour: string): number {
  const d = getNowInMaroc()
  const [a, m, j] = jour.split('-').map(Number)
  let mois = (d.getFullYear() - a) * 12 + (d.getMonth() + 1 - m)
  if (d.getDate() < j) mois -= 1
  return Math.max(mois, 0)
}

/** Jour situé `mois` mois avant aujourd'hui, même format. */
function jourMoinsMois(mois: number): string {
  const d = getNowInMaroc()
  d.setMonth(d.getMonth() - mois)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

interface PatientWithStats extends Patient {
  appointment_count: number
  last_appointment_date: string | null
  /** Dernier RDV PASSÉ et non annulé — « vu pour la dernière fois ».
   *  `last_appointment_date` est le dernier RDV tout court : il compte les RDV
   *  à venir et les annulations, ce qui ferait passer pour suivi un patient
   *  qu'on n'a pas vu depuis deux ans. */
  derniere_visite: string | null
  /** Premier RDV à venir et non annulé. Un patient déjà reprogrammé n'a pas
   *  à remonter dans « pas vu depuis » : il est attendu. */
  prochain_rdv: string | null
  present_count: number
  absent_count: number
  late_count: number
  specialties: string[]   // spécialités dans lesquelles ce patient a eu un RDV
  age?: number | null
  notes?: string | null
}

export default function PatientsPage() {
  const router = useRouter()
  const [patients, setPatients] = useState<PatientWithStats[]>([])
  const [doctorId, setDoctorId] = useState<string | null>(null)
  const [doctorName, setDoctorName] = useState('')
  const [doctorSlug, setDoctorSlug] = useState<string>('')
  // Forfait : en 'agenda', la fiche reste minimale (pas de date de naissance — CNDP)
  const [doctorPlan, setDoctorPlan] = useState<'agenda' | 'complet'>('agenda')
  const [enabledVitals, setEnabledVitals] = useState<string[]>([])
  const [vitalDefs, setVitalDefs] = useState<VitalDef[]>(() => allVitalDefs())
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'lastRdv'>('recent')
  // Sélection multiple pour export groupé
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [selectionMode, setSelectionMode] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [doctorSpecialties, setDoctorSpecialties] = useState<string[]>([])
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all')
  // Étiquette de pathologie à isoler (v72) — « tous mes diabétiques ».
  // 'all' = pas de filtre, comme pour les spécialités juste au-dessus.
  const [conditionFilter, setConditionFilter] = useState<string>('all')
  // « Pas vu depuis » : ce qui transforme une cohorte en liste de travail.
  // Retrouver ses 34 diabétiques ne dit pas lesquels ont décroché.
  const [suiviFilter, setSuiviFilter] = useState<'all' | '6' | '12' | '24'>('all')
  // Rappels de suivi créés d'un coup sur les patients sélectionnés
  const [rappelGroupeOpen, setRappelGroupeOpen] = useState(false)
  const [rappelGroupeDate, setRappelGroupeDate] = useState('')
  const [rappelGroupeMotif, setRappelGroupeMotif] = useState('')
  const [rappelGroupeEnCours, setRappelGroupeEnCours] = useState(false)
  const [rappelGroupeResultat, setRappelGroupeResultat] = useState<string | null>(null)
  const [selectedPatient, setSelectedPatient] = useState<PatientWithStats | null>(null)
  const [patientAppointments, setPatientAppointments] = useState<Appointment[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [editAge, setEditAge] = useState<string>('')
  const [editBirthDate, setEditBirthDate] = useState<string>('')
  const [editBloodGroup, setEditBloodGroup] = useState<string>('')
  const [editCin, setEditCin] = useState<string>('')
  const [editMutuelle, setEditMutuelle] = useState<string>('')
  const [mutuelleOther, setMutuelleOther] = useState(false)
  const [editNotes, setEditNotes] = useState<string>('')
  const [editAllergies, setEditAllergies] = useState<string>('')
  // L'anamnèse structurée (v87). Tenue ICI et non dans son composant : la
  // bannière de risques doit changer dès l'enregistrement, et elle s'affiche
  // à deux endroits de la page.
  const [editAnamnese, setEditAnamnese] = useState<Anamnese>({})
  const [editAnamneseMaj, setEditAnamneseMaj] = useState<string | null>(null)
  const [ouvrirAnamnese, setOuvrirAnamnese] = useState(false)
  const [editChronic, setEditChronic] = useState<string>('')
  const [editSurgeries, setEditSurgeries] = useState<string>('')
  const [editTreatments, setEditTreatments] = useState<string>('')
  const [editVaccinations, setEditVaccinations] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  // Notes de consultation datées (timeline)
  const [consultNotes, setConsultNotes] = useState<ConsultationNote[]>([])
  const [newNote, setNewNote] = useState('')
  const [addingNote, setAddingNote] = useState(false)
  const [deleteNoteConfirm, setDeleteNoteConfirm] = useState<ConsultationNote | null>(null)
  const [signNoteConfirm, setSignNoteConfirm] = useState<ConsultationNote | null>(null)

  // Ordonnances + certificats du patient
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([])
  const [certificates, setCertificates] = useState<Certificate[]>([])
  const [certOpen, setCertOpen] = useState(false)
  const [certType, setCertType] = useState('repos')
  const [certMotif, setCertMotif] = useState('')
  const [certExtra, setCertExtra] = useState('')
  const [certContent, setCertContent] = useState('')
  const [savingCert, setSavingCert] = useState(false)

  // Documents du patient (analyses, radios scannées…)
  const [documents, setDocuments] = useState<PatientDocument[]>([])
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [deleteDocConfirm, setDeleteDocConfirm] = useState<PatientDocument | null>(null)

  // Rappels de suivi
  const [recalls, setRecalls] = useState<Recall[]>([])
  const [recallDate, setRecallDate] = useState('')
  const [recallReason, setRecallReason] = useState('')
  const [addingRecall, setAddingRecall] = useState(false)

  // Constantes vitales
  const [vitals, setVitals] = useState<VitalSign[]>([])
  const [vitalInput, setVitalInput] = useState<Record<string, string>>({})
  const [savingVital, setSavingVital] = useState(false)

  // Ajout d'un patient
  const [addOpen, setAddOpen] = useState(false)
  const [newPatient, setNewPatient] = useState({ first_name: '', last_name: '', phone: '', birth_date: '', cin: '', mutuelle: '', email: '', notes: '' })
  const [addingPatient, setAddingPatient] = useState(false)
  const [addError, setAddError] = useState('')
  const [similarPatient, setSimilarPatient] = useState<PatientWithStats | null>(null)

  // Suppression d'un patient
  const [deleteConfirm, setDeleteConfirm] = useState<PatientWithStats | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Fusion de fiches (doublons)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeSearch, setMergeSearch] = useState('')
  const [merging, setMerging] = useState(false)

  const supabase = createClient()

  async function load() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const { data: doctor } = await supabase
      .from('doctors')
      .select('id, name, slug, specialty, specialties, enabled_vitals, custom_vitals, plan')
      .eq('email', user.email)
      .single()

    if (!doctor) return
    setDoctorId(doctor.id)
    setDoctorName(doctor.name ?? '')
    setDoctorSlug(doctor.slug ?? '')
    setDoctorPlan(doctor.plan === 'complet' ? 'complet' : 'agenda')
    setEnabledVitals(resolveEnabledVitals(doctor.enabled_vitals, doctor.specialty))
    setVitalDefs(allVitalDefs((doctor.custom_vitals as VitalDef[] | null) ?? []))
    setDoctorSpecialties(
      (specialitesDu(doctor))
        .filter(Boolean)
    )

    // Récupère les patients avec leurs RDV (date + présence + spécialité)
    const { data: pts } = await supabase
      .from('patients')
      .select('*, appointments(date, attendance, status, specialty)')
      .eq('doctor_id', doctor.id)
      .order('created_at', { ascending: false })

    const aujourdhuiStr = jourMaroc()
    const enriched: PatientWithStats[] = (pts ?? []).map((p: any) => {
      const apts = p.appointments ?? []
      const sorted = [...apts].sort((a: any, b: any) => b.date.localeCompare(a.date))
      const actifs = sorted.filter((a: any) => a.status !== 'cancelled')
      return {
        ...p,
        appointment_count: apts.length,
        last_appointment_date: sorted[0]?.date ?? null,
        derniere_visite: actifs.find((a: any) => a.date <= aujourdhuiStr)?.date ?? null,
        // `actifs` est trié du plus récent au plus ancien : le prochain RDV est
        // donc le DERNIER des RDV futurs de la liste.
        prochain_rdv: [...actifs].reverse().find((a: any) => a.date > aujourdhuiStr)?.date ?? null,
        present_count: apts.filter((a: any) => a.attendance === 'present').length,
        absent_count: apts.filter((a: any) => a.attendance === 'absent').length,
        late_count: apts.filter((a: any) => a.attendance === 'late').length,
        specialties: Array.from(new Set(apts.map((a: any) => a.specialty).filter(Boolean))) as string[],
      }
    })

    setPatients(enriched)
    setLoading(false)

    // Liens profonds : on redirige vers le dossier pleine page (source unique),
    // au lieu d'ouvrir l'ancienne fenêtre — les deux affichaient des contenus
    // différents du même patient (certificats absents d'un côté, fratrie de l'autre).
    const params = new URLSearchParams(window.location.search)
    const certifId = params.get('certificat')
    const patientId = params.get('patient')
    if (certifId) router.push(`/certificat/nouveau/${certifId}`)
    else if (patientId) router.push(`/patients/${patientId}`)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function openPatientHistory(patient: PatientWithStats) {
    setSelectedPatient(patient)
    setEditAge(patient.age != null ? String(patient.age) : '')
    setEditBirthDate(patient.birth_date ?? '')
    setEditBloodGroup(patient.blood_group ?? '')
    setEditCin(patient.cin ?? '')
    setEditMutuelle(patient.mutuelle ?? '')
    // Mutuelle hors liste standard → mode « Autre » (saisie libre)
    setMutuelleOther(!!patient.mutuelle && !(MUTUELLES_MAROC as readonly string[]).includes(patient.mutuelle))
    setEditNotes(patient.notes ?? '')
    setEditAllergies(patient.allergies ?? '')
    setEditAnamnese((patient.anamnese ?? {}) as Anamnese)
    setEditAnamneseMaj(patient.anamnese_maj ?? null)
    setOuvrirAnamnese(false)
    setEditChronic(patient.chronic_conditions ?? '')
    setEditSurgeries(patient.surgeries ?? '')
    setEditTreatments(patient.current_treatments ?? '')
    setEditVaccinations(patient.vaccinations ?? '')
    setNewNote(isPsychiatricDoctor(doctorSpecialties) ? PSY_NOTE_TEMPLATE : '')
    setConsultNotes([])
    setDocuments([])
    setRecalls([])
    setVitals([])
    setVitalInput({})
    setRecallDate('')
    setRecallReason('')
    setLoadingHistory(true)
    setSaved(false)

    setPrescriptions([])
    setCertificates([])
    const [aptRes, notesRes, docsRes, recallsRes, vitalsRes, presRes, certRes] = await Promise.all([
      supabase
        .from('appointments')
        .select('*, patient:patients(*)')
        .eq('patient_id', patient.id)
        .order('date', { ascending: false })
        .order('time', { ascending: false }),
      supabase
        .from('consultation_notes')
        .select('*')
        .eq('patient_id', patient.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('patient_documents')
        .select('*')
        .eq('patient_id', patient.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('recalls')
        .select('*')
        .eq('patient_id', patient.id)
        .order('due_date', { ascending: true }),
      supabase
        .from('vital_signs')
        .select('*')
        .eq('patient_id', patient.id)
        .order('measured_at', { ascending: false }),
      supabase
        .from('prescriptions')
        .select('*')
        .eq('patient_id', patient.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('certificates')
        .select('*')
        .eq('patient_id', patient.id)
        .order('created_at', { ascending: false }),
    ])

    setPatientAppointments(aptRes.data ?? [])
    setConsultNotes(notesRes.data ?? [])
    setDocuments(docsRes.data ?? [])
    setRecalls(recallsRes.data ?? [])
    setVitals(vitalsRes.data ?? [])
    setPrescriptions(presRes.data ?? [])
    setCertificates(certRes.data ?? [])
    setLoadingHistory(false)
  }

  // ── Rappels de suivi ────────────────────────────────────────────────────
  async function addRecall() {
    if (!selectedPatient || !doctorId || !recallDate) return
    setAddingRecall(true)
    const { data, error } = await supabase
      .from('recalls')
      .insert({
        doctor_id: doctorId,
        patient_id: selectedPatient.id,
        due_date: recallDate,
        reason: recallReason.trim() || null,
      })
      .select()
      .single()
    setAddingRecall(false)
    if (!error && data) {
      setRecalls((prev) => [...prev, data].sort((a, b) => a.due_date.localeCompare(b.due_date)))
      setRecallDate('')
      setRecallReason('')
    }
  }

  async function cancelRecall(id: string) {
    const { error } = await supabase.from('recalls').delete().eq('id', id)
    if (error) { alert('La suppression du rappel a échoué.'); return }
    setRecalls((prev) => prev.filter((r) => r.id !== id))
  }

  // ── Constantes vitales ──────────────────────────────────────────────────
  async function addVital() {
    if (!selectedPatient || !doctorId) return
    // Ne garde que les champs activés et réellement remplis
    const values: Record<string, number> = {}
    for (const key of enabledVitals) {
      const raw = vitalInput[key]
      if (raw != null && raw !== '') {
        const n = parseFloat(String(raw).replace(',', '.'))
        if (!isNaN(n)) values[key] = n
      }
    }
    if (Object.keys(values).length === 0) return
    setSavingVital(true)
    const { data, error } = await supabase
      .from('vital_signs')
      .insert({ doctor_id: doctorId, patient_id: selectedPatient.id, values })
      .select()
      .single()
    setSavingVital(false)
    if (!error && data) {
      setVitals((prev) => [data, ...prev])
      setVitalInput({})
    }
  }

  // Encaissement modifiable directement depuis la fiche patient (historique RDV)
  async function handlePatientPayment(id: string, payload: PaymentPayload) {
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
    setPatientAppointments((prev) =>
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

  async function addConsultNote() {
    if (!selectedPatient || !doctorId || !newNote.trim() || newNote === PSY_NOTE_TEMPLATE) return
    setAddingNote(true)
    const { data, error } = await supabase
      .from('consultation_notes')
      .insert({
        doctor_id: doctorId,
        patient_id: selectedPatient.id,
        note: newNote.trim(),
      })
      .select()
      .single()
    setAddingNote(false)
    if (!error && data) {
      setConsultNotes((prev) => [data, ...prev])
      setNewNote(isPsychiatricDoctor(doctorSpecialties) ? PSY_NOTE_TEMPLATE : '')
    }
  }

  async function deleteConsultNote(id: string) {
    const { error } = await supabase.from('consultation_notes').delete().eq('id', id)
    if (error) { alert('La suppression de la note a échoué. Réessayez.'); return }
    setConsultNotes((prev) => prev.filter((n) => n.id !== id))
    setDeleteNoteConfirm(null)
  }

  // Signe (verrouille) une note : devient non modifiable / non supprimable
  async function signConsultNote(id: string) {
    const signedAt = new Date().toISOString()
    const { error } = await supabase
      .from('consultation_notes')
      .update({ signed_at: signedAt })
      .eq('id', id)
    if (error) { alert('La signature a échoué. Réessayez.'); return }
    setConsultNotes((prev) => prev.map((n) => n.id === id ? { ...n, signed_at: signedAt } : n))
    setSignNoteConfirm(null)
  }

  // ── Ordonnances : renouvellement en 1 clic ────────────────────────────────
  async function renewPrescription(p: Prescription) {
    if (!doctorId || !selectedPatient) return
    const { data, error } = await supabase
      .from('prescriptions')
      .insert({ doctor_id: doctorId, patient_id: selectedPatient.id, appointment_id: null, content: p.content })
      .select('*')
      .single()
    if (error || !data) { alert('Échec du renouvellement'); return }
    setPrescriptions((prev) => [data, ...prev])
    window.open(`/ordonnance/p/${data.id}`, '_blank')
  }

  // ── Certificats médicaux ──────────────────────────────────────────────────
  function buildCertContent(typeKey: string, extra: string) {
    if (!selectedPatient) return ''
    const tpl = CERT_TEMPLATES.find((t) => t.key === typeKey)
    if (!tpl) return ''
    return tpl.build(
      { first_name: selectedPatient.first_name, last_name: selectedPatient.last_name, age: selectedPatient.age, cin: selectedPatient.cin },
      { name: doctorName },
      extra,
    )
  }
  function openCertDialog() {
    setCertType('repos')
    setCertMotif('')
    setCertExtra('')
    setCertContent(buildCertContent('repos', ''))
    setCertOpen(true)
  }
  function changeCertType(typeKey: string) {
    setCertType(typeKey)
    setCertExtra('')
    setCertContent(buildCertContent(typeKey, ''))
  }
  function changeCertExtra(v: string) {
    setCertExtra(v)
    setCertContent(buildCertContent(certType, v))
  }
  async function saveCertificate(print: boolean) {
    if (!doctorId || !selectedPatient || !certContent.trim()) return
    setSavingCert(true)
    const tpl = CERT_TEMPLATES.find((t) => t.key === certType)
    const { data, error } = await supabase
      .from('certificates')
      .insert({
        doctor_id: doctorId,
        patient_id: selectedPatient.id,
        type: certType,
        title: tpl?.title ?? 'Certificat',
        motif: certMotif.trim() || null,
        content: certContent,
      })
      .select('*')
      .single()
    setSavingCert(false)
    if (error || !data) { alert('Échec de l\'enregistrement du certificat'); return }
    setCertificates((prev) => [data, ...prev])
    setCertOpen(false)
    if (print) window.open(`/certificat/${data.id}`, '_blank')
  }

  // ── Documents du patient ──────────────────────────────────────────────────
  async function handleUploadDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !selectedPatient || !doctorId) return
    if (file.size > 10 * 1024 * 1024) { alert('Le fichier ne doit pas dépasser 10 Mo.'); e.target.value = ''; return }
    // Bloque les formats potentiellement exécutables (script en SVG/HTML, etc.)
    const ext = '.' + (file.name.split('.').pop() || '').toLowerCase()
    const BLOCKED = ['.html', '.htm', '.xhtml', '.svg', '.xml', '.js', '.mjs', '.exe', '.sh', '.bat']
    if (BLOCKED.includes(ext)) {
      alert('Ce type de fichier n\'est pas autorisé. Utilisez un PDF ou une image (JPG/PNG).')
      e.target.value = ''
      return
    }
    if (documents.length >= 50) { alert('Limite de 50 documents par patient atteinte.'); e.target.value = ''; return }

    setUploadingDoc(true)
    try {
      // Chemin : {doctor_id}/{patient_id}/{horodatage}-{nom} (RLS sur le 1er dossier)
      const safeName = file.name.replace(/[^\w.\-]/g, '_').substring(0, 120)
      const path = `${doctorId}/${selectedPatient.id}/${Date.now()}-${safeName}`

      const { error: upErr } = await supabase.storage
        .from(DOC_BUCKET)
        .upload(path, file, { contentType: file.type || undefined })
      if (upErr) throw upErr

      const { data, error: insErr } = await supabase
        .from('patient_documents')
        .insert({
          doctor_id: doctorId,
          patient_id: selectedPatient.id,
          file_path: path,
          file_name: file.name.substring(0, 200),
          file_type: file.type || null,
          // Taille (v62) : le stockage la connaît déjà, mais la garder ici
          // permet de la rendre au patient dans son export, et de calculer
          // l'espace occupé par un cabinet sans parcourir le stockage.
          file_size: file.size,
        })
        .select()
        .single()
      // Échec APRÈS l'envoi (quota du cabinet atteint — trigger v63 —, réseau…) :
      // le fichier est retiré du stockage, sans quoi il y resterait sans ligne
      // pour le désigner, invisible mais décompté du quota.
      if (insErr) {
        await supabase.storage.from(DOC_BUCKET).remove([path])
        throw insErr
      }

      setDocuments((prev) => [data, ...prev])
    } catch (e) {
      alert(messageQuota(e) ?? 'Échec de l\'envoi du document. Réessayez.')
    } finally {
      setUploadingDoc(false)
      e.target.value = ''
    }
  }

  async function handleDownloadDocument(doc: PatientDocument) {
    // Bucket privé → URL signée valable 1 min
    const { data, error } = await supabase.storage
      .from(DOC_BUCKET)
      .createSignedUrl(doc.file_path, 120)
    if (error || !data) { alert('Impossible d\'ouvrir le document.'); return }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  async function handleDeleteDocument(doc: PatientDocument) {
    // On supprime d'abord le fichier (donnée de santé) : si ça échoue, on
    // n'efface pas la ligne en base, pour ne pas laisser de fichier orphelin.
    const { error: storageErr } = await supabase.storage.from(DOC_BUCKET).remove([doc.file_path])
    if (storageErr) { alert('Impossible de supprimer le fichier. Réessayez.'); return }
    const { error } = await supabase.from('patient_documents').delete().eq('id', doc.id)
    if (error) { alert('La suppression a échoué. Réessayez.'); return }
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
    setDeleteDocConfirm(null)
  }

  async function savePatientNotes() {
    if (!selectedPatient) return
    setSaving(true)
    const updates = {
      age: editAge ? Number(editAge) : null,
      birth_date: editBirthDate || null,
      blood_group: editBloodGroup || null,
      cin: editCin.trim() ? editCin.trim().toUpperCase() : null,
      mutuelle: editMutuelle.trim() || null,
      notes: editNotes || null,
      allergies: editAllergies || null,
      chronic_conditions: editChronic || null,
      surgeries: editSurgeries || null,
      current_treatments: editTreatments || null,
      vaccinations: editVaccinations || null,
    }
    const { error } = await supabase
      .from('patients')
      .update(updates)
      .eq('id', selectedPatient.id)
    setSaving(false)
    if (error) { alert('L\'enregistrement de la fiche a échoué. Réessayez.'); return }
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
    setPatients((prev) => prev.map((p) =>
      p.id === selectedPatient.id ? { ...p, ...updates } : p
    ))
  }

  async function handleAddPatient(e: React.FormEvent, force = false) {
    e.preventDefault()
    setAddError('')
    if (!doctorId) return
    if (!newPatient.first_name.trim() || !newPatient.last_name.trim() || !newPatient.phone.trim()) {
      setAddError('Prénom, nom et téléphone sont obligatoires.')
      return
    }

    // Alerte "patient similaire" : même téléphone (chiffres) ou même nom complet
    if (!force) {
      const digits = (s: string) => s.replace(/\D/g, '').replace(/^212/, '0')
      const phoneD = digits(newPatient.phone)
      const fullName = `${newPatient.first_name.trim()} ${newPatient.last_name.trim()}`.toLowerCase()
      const match = patients.find((p) =>
        (phoneD.length >= 6 && digits(p.phone) === phoneD) ||
        `${p.first_name} ${p.last_name}`.toLowerCase() === fullName
      )
      if (match) { setSimilarPatient(match); return }
    }

    if (newPatient.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newPatient.email.trim())) {
      setAddError('L\'adresse e-mail ne semble pas valide.')
      return
    }

    setSimilarPatient(null)
    setAddingPatient(true)

    const { error } = await supabase.from('patients').insert({
      doctor_id: doctorId,
      first_name: newPatient.first_name.trim(),
      last_name: newPatient.last_name.trim(),
      phone: newPatient.phone.trim(),
      birth_date: newPatient.birth_date || null,
      age: ageFromBirthDate(newPatient.birth_date),
      // Saisis à la création plutôt qu'« plus tard » : la CIN et la mutuelle
      // sont demandées au guichet, pas trois semaines après, et ce sont elles
      // qui remplissent la facture et la feuille de soins.
      cin: newPatient.cin.trim().toUpperCase() || null,
      mutuelle: newPatient.mutuelle || null,
      email: newPatient.email.trim() || null,
      notes: newPatient.notes.trim() || null,
    })

    setAddingPatient(false)

    if (error) {
      if (error.code === '23505') {
        setAddError('Un patient avec ce numéro existe déjà.')
      } else {
        setAddError('Erreur lors de l\'ajout. Réessayez.')
      }
      return
    }

    setAddOpen(false)
    setNewPatient({ first_name: '', last_name: '', phone: '', birth_date: '', cin: '', mutuelle: '', email: '', notes: '' })
    setLoading(true)
    await load()
  }

  async function handleDeletePatient() {
    if (!deleteConfirm) return
    setDeleting(true)
    const { error } = await supabase.from('patients').delete().eq('id', deleteConfirm.id)
    setDeleting(false)
    // Le message vient des triggers de la base — « Cet acte est déjà facturé
    // (F-2026-0042) : émettez un avoir » — et explique au médecin quoi faire.
    // Le texte générique le lui cachait, et il concluait à un bug.
    if (error) { alert(error.message || 'La suppression du patient a échoué. Réessayez.'); return }
    setPatients((prev) => prev.filter((p) => p.id !== deleteConfirm.id))
    setDeleteConfirm(null)
    setSelectedPatient(null)
  }

  // Fusionne la fiche "dupId" DANS la fiche ouverte (selectedPatient = conservée)
  async function handleMerge(dupId: string) {
    if (!selectedPatient) return
    if (!confirm('Fusionner ce doublon dans la fiche actuelle ? Tout son dossier (RDV, notes, ordonnances, documents, devis, actes, soins…) sera déplacé ici, puis le doublon sera supprimé. Action définitive.')) return
    setMerging(true)
    const res = await fetch('/api/patients/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keepId: selectedPatient.id, mergeId: dupId }),
    })
    setMerging(false)
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      alert(d.error || 'La fusion a échoué. Réessayez.')
      return
    }
    setMergeOpen(false)
    setSelectedPatient(null)
    setLoading(true)
    await load()
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id); else n.add(id)
      return n
    })
  }
  function exitSelection() {
    setSelectionMode(false)
    setSelectedIds(new Set())
  }

  // Toute la cohorte affichée, d'un clic. Sans ça, « mes 34 diabétiques non
  // revus depuis un an » demande 34 clics : la cohorte resterait un outil de
  // lecture, jamais de travail.
  function selectAllFiltered(ids: string[]) {
    setSelectedIds(new Set(ids))
  }

  // Rappels de suivi posés sur tous les patients sélectionnés.
  //
  // On n'envoie RIEN au patient ici : on inscrit un rappel dans MonRDV, celui
  // que le médecin voit remonter sur son tableau de bord à échéance et qu'il
  // traite en appelant. C'est volontaire — un message sortant automatique vers
  // des dizaines de patients n'est pas la même promesse, ni le même consentement.
  async function creerRappelsGroupes() {
    if (!doctorId || selectedIds.size === 0 || !rappelGroupeDate) return
    setRappelGroupeEnCours(true)
    setRappelGroupeResultat(null)
    const ids = Array.from(selectedIds)
    const { data, error } = await supabase
      .from('recalls')
      .insert(ids.map((patient_id) => ({
        doctor_id: doctorId,
        patient_id,
        due_date: rappelGroupeDate,
        reason: rappelGroupeMotif.trim() || null,
      })))
      .select('id')
    setRappelGroupeEnCours(false)
    // Un insert groupé refusé l'est en entier : on le dit, plutôt que de
    // laisser croire à un succès partiel.
    if (error || !data) {
      setRappelGroupeResultat(`Aucun rappel créé. ${error?.message ?? 'Réessayez.'}`)
      return
    }
    setRappelGroupeResultat(`${data.length} rappel(s) créé(s) pour le ${formatDateFr(rappelGroupeDate)}.`)
    setRappelGroupeOpen(false)
    setRappelGroupeMotif('')
    exitSelection()
  }

  // Export "liste d'infos" : un CSV des patients sélectionnés (ouvrable dans Excel)
  function exportSelectedList() {
    const sel = patients.filter((p) => selectedIds.has(p.id))
    if (sel.length === 0) return
    const esc = (v: string | number) => {
      let s = String(v)
      if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`
      return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const headers = ['Prénom', 'Nom', 'Téléphone', 'Âge', 'Nb RDV', 'Présents', 'Absents', 'Dernier RDV']
    const rows = sel.map((p) => [p.first_name, p.last_name, p.phone, p.age ?? '', p.appointment_count, p.present_count, p.absent_count, p.last_appointment_date ?? ''])
    const csv = '﻿' + [headers, ...rows].map((r) => r.map(esc).join(';')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `patients-monrdv-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  // Export "dossiers complets" : un ZIP avec le dossier de chaque patient sélectionné
  async function exportSelectedDossiers() {
    if (selectedIds.size === 0) return
    setExporting(true)
    try {
      const res = await fetch('/api/dossier/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        alert(d.error || 'Échec du téléchargement des dossiers.')
        return
      }
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `dossiers-patients-${new Date().toISOString().slice(0, 10)}.zip`
      a.click()
    } catch {
      alert('Erreur réseau pendant l\'export.')
    } finally {
      setExporting(false)
    }
  }

  // Les étiquettes RÉELLEMENT portées par la patientèle, avec leur effectif.
  // On ne propose que ce qui existe : dérouler vingt-sept pathologies pour en
  // trouver les trois utilisées, c'est l'écran submergé qu'on veut éviter.
  // DÉGRADATION PROPRE — la liste est lue en `select('*')` : tant que la v72
  // n'est pas passée, aucune fiche ne porte `conditions`, le compte est vide,
  // et le filtre ne s'affiche tout simplement pas.
  const etiquettesPatientele = compterEtiquettes(patients)

  const filtered = patients
    .filter((p) => specialtyFilter === 'all' || p.specialties.includes(specialtyFilter))
    .filter((p) => conditionFilter === 'all' || porteEtiquette(p.conditions, conditionFilter))
    // Pas vu depuis N mois. Deux exclusions volontaires : le patient qui a
    // déjà un RDV à venir (il est attendu, le relancer serait absurde) et
    // celui qui n'est jamais venu (une fiche créée sans suite n'est pas un
    // suivi interrompu — c'est un autre problème, et un autre message).
    .filter((p) => {
      if (suiviFilter === 'all') return true
      if (p.prochain_rdv) return false
      if (!p.derniere_visite) return false
      return p.derniere_visite < jourMoinsMois(Number(suiviFilter))
    })
    .filter((p) => {
      if (!search) return true
      const q = search.toLowerCase()
      return (
        p.first_name.toLowerCase().includes(q) ||
        p.last_name.toLowerCase().includes(q) ||
        p.phone.includes(q)
      )
    })
    .sort((a, b) => {
      if (sortBy === 'name') {
        return `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, 'fr', { sensitivity: 'base' })
      }
      if (sortBy === 'lastRdv') {
        return (b.last_appointment_date ?? '').localeCompare(a.last_appointment_date ?? '')
      }
      // recent : par date de création (ordre de chargement déjà desc)
      return (b.created_at ?? '').localeCompare(a.created_at ?? '')
    })

  // Psychiatre : dossier épuré (pas de groupe sanguin / vaccins / constantes)
  const isPsy = isPsychiatricDoctor(doctorSpecialties)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Patients</h1>
          {/* Cohorte filtrée : la question posée était « combien ? » autant que
              « lesquels ». Le total seul laissait le médecin compter les
              cartes à l'écran. */}
          <p className="text-sm text-gray-500 mt-1">
            {conditionFilter === 'all' && suiviFilter === 'all'
              ? `${patients.length} patient(s) enregistré(s)`
              : [
                  `${filtered.length} patient(s)`,
                  conditionFilter !== 'all' ? conditionFilter : null,
                  suiviFilter !== 'all' ? `pas vus depuis ${LIBELLE_SUIVI[suiviFilter]}` : null,
                ].filter(Boolean).join(' · ')}
          </p>
          {/* Ce que le filtre écarte, dit une fois : sinon un médecin qui
              compte ses dossiers trouve le total faux et doute de la liste. */}
          {suiviFilter !== 'all' && (
            <p className="text-xs text-gray-400 mt-0.5">
              Les patients qui ont déjà un rendez-vous à venir ne sont pas comptés.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {selectionMode ? (
            <Button variant="outline" onClick={exitSelection}>
              Terminer
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setSelectionMode(true)} disabled={patients.length === 0}>
              <ListChecks className="h-4 w-4 mr-1.5" /> Sélectionner
            </Button>
          )}
          <Button onClick={() => { setAddError(''); setAddOpen(true) }}>
            <UserPlus className="h-4 w-4 mr-1.5" /> Ajouter un patient
          </Button>
        </div>
      </div>

      {/* Recherche + tri */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou téléphone…"
            className="pl-9"
          />
        </div>
        {doctorSpecialties.length > 1 && (
          <Select value={specialtyFilter} onValueChange={setSpecialtyFilter}>
            <SelectTrigger className="w-48 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les spécialités</SelectItem>
              {doctorSpecialties.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {/* Pathologie — même emplacement et même motif que le filtre de
            spécialité : rien de nouveau à apprendre. Absent du tout quand
            aucune fiche ne porte d'étiquette, pour ne pas montrer une case
            vide à un praticien qui ne s'en sert pas (encore). */}
        {etiquettesPatientele.length > 0 && (
          <Select value={conditionFilter} onValueChange={setConditionFilter}>
            <SelectTrigger className="w-56 shrink-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les pathologies</SelectItem>
              {/* L'effectif est affiché : c'est ce qui transforme la liste en
                  information clinique (« j'ai 34 diabétiques ») au lieu d'un
                  simple menu de filtre. */}
              {etiquettesPatientele.map(({ etiquette, nombre }) => (
                <SelectItem key={etiquette} value={etiquette}>{etiquette} ({nombre})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {/* Pas vu depuis — placé APRÈS la pathologie, parce qu'il se lit dans
            cet ordre : « mes diabétiques », puis « lesquels ont décroché ». */}
        <Select value={suiviFilter} onValueChange={(v) => setSuiviFilter(v as typeof suiviFilter)}>
          <SelectTrigger className="w-52 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Vus ou non, peu importe</SelectItem>
            <SelectItem value="6">Pas vus depuis 6 mois</SelectItem>
            <SelectItem value="12">Pas vus depuis 1 an</SelectItem>
            <SelectItem value="24">Pas vus depuis 2 ans</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
          <SelectTrigger className="w-48 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Ajout récent</SelectItem>
            <SelectItem value="name">Ordre alphabétique</SelectItem>
            <SelectItem value="lastRdv">Dernier rendez-vous</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Barre d'actions groupées (mode sélection) */}
      {selectionMode && (
        <div className="flex items-center justify-between gap-3 flex-wrap bg-primary-50 border border-primary-100 rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-sm font-medium text-primary-700">{selectedIds.size} patient(s) sélectionné(s)</span>
            {/* « Les {n} affichés », et pas « tous » : avec un filtre actif, la
                sélection ne porte que sur la cohorte à l'écran, et le libellé
                doit le dire avant le clic. */}
            {selectedIds.size < filtered.length && (
              <button
                onClick={() => selectAllFiltered(filtered.map((p) => p.id))}
                className="text-xs font-medium text-primary-600 hover:text-primary-800 hover:underline"
              >
                Sélectionner les {filtered.length} affichés
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline" size="sm"
              onClick={() => {
                // Motif pré-rempli depuis la pathologie filtrée : c'est la
                // raison de la convocation dans 9 cas sur 10.
                setRappelGroupeMotif(conditionFilter !== 'all' ? `Suivi ${conditionFilter}` : '')
                setRappelGroupeDate(jourMaroc())
                setRappelGroupeResultat(null)
                setRappelGroupeOpen(true)
              }}
              disabled={selectedIds.size === 0}
            >
              <BellRing className="h-4 w-4 mr-1.5" /> Créer un rappel de suivi
            </Button>
            <Button variant="outline" size="sm" onClick={exportSelectedList} disabled={selectedIds.size === 0}>
              <Download className="h-4 w-4 mr-1.5" /> Exporter la liste (Excel)
            </Button>
            <Button variant="outline" size="sm" onClick={exportSelectedDossiers} disabled={exporting || selectedIds.size === 0}>
              <Download className="h-4 w-4 mr-1.5" /> {exporting ? 'Préparation…' : 'Télécharger les dossiers'}
            </Button>
            <button onClick={exitSelection} className="text-xs text-gray-400 hover:text-gray-600 px-1">
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Résultat de la création groupée — hors de la fenêtre, qui est fermée
          à ce moment-là. Reste jusqu'au prochain essai. */}
      {rappelGroupeResultat && (
        <div role="status" className="flex items-start justify-between gap-3 bg-green-50 border border-green-200 text-green-800 rounded-xl px-4 py-2.5 text-sm">
          <span className="flex items-start gap-2"><Check className="h-4 w-4 mt-0.5 shrink-0" />{rappelGroupeResultat}</span>
          <button onClick={() => setRappelGroupeResultat(null)} className="text-green-400 hover:text-green-700 shrink-0"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Liste des patients */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">
            {/* Un filtre croisé (pathologie + recherche ou spécialité) peut ne
                rien renvoyer : dire « aucun patient enregistré » ferait croire
                à une patientèle vide, et à une perte de données. */}
            {search || conditionFilter !== 'all' || suiviFilter !== 'all' ? 'Aucun patient trouvé' : 'Aucun patient enregistré'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((patient) => (
            <Card
              key={patient.id}
              className={`cursor-pointer hover:border-primary-200 hover:shadow-sm transition-all ${selectionMode && selectedIds.has(patient.id) ? 'border-primary-300 bg-primary-50/40' : ''}`}
              onClick={() => selectionMode ? toggleSelect(patient.id) : router.push(`/patients/${patient.id}`)}
            >
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  {/* Case de sélection (export groupé) — visible seulement en mode sélection */}
                  {selectionMode && (
                    <input
                      type="checkbox"
                      checked={selectedIds.has(patient.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleSelect(patient.id)}
                      className="h-4 w-4 rounded border-gray-300 text-primary-500 focus:ring-primary-500 shrink-0 cursor-pointer"
                      aria-label={`Sélectionner ${patient.first_name} ${patient.last_name}`}
                    />
                  )}
                  {/* Avatar */}
                  <div className="w-11 h-11 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center font-semibold shrink-0">
                    {getInitials(patient.first_name, patient.last_name)}
                  </div>

                  {/* Infos */}
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900">
                      {patient.first_name} {patient.last_name}
                    </p>
                    <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 mt-0.5 text-xs text-gray-500">
                      <span className="flex items-center gap-1">
                        <Phone className="h-3 w-3" />
                        {patient.phone}
                      </span>
                      {patient.last_appointment_date && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Dernier RDV : {formatDateShort(patient.last_appointment_date)}
                        </span>
                      )}
                      {/* Quand on travaille une cohorte de décrochés, chaque
                          carte doit dire POURQUOI elle est là. « Dernier RDV »
                          ne suffit pas : il faut compter les mois de tête. */}
                      {suiviFilter !== 'all' && patient.derniere_visite && (
                        <span className="flex items-center gap-1 text-amber-600 font-medium">
                          <Clock className="h-3 w-3" />
                          Pas vu depuis {moisDepuis(patient.derniere_visite)} mois
                        </span>
                      )}
                      {/* Rebond (v59) : repérable dès la liste, sans ouvrir
                          chaque dossier. Le détail et la correction sont dans
                          le dossier, à côté du champ e-mail. */}
                      {patient.email_bounce_reason && (
                        <span className="flex items-center gap-1 text-red-600 font-medium">
                          <AlertTriangle className="h-3 w-3" />
                          E-mail qui ne fonctionne pas
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Badges stats */}
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge variant="secondary">{patient.appointment_count} RDV</Badge>
                    {(patient.present_count > 0 || patient.absent_count > 0) && (
                      <div className="flex items-center gap-2 text-xs">
                        {patient.present_count > 0 && (
                          <span className="text-green-600 font-medium">{patient.present_count} prés.</span>
                        )}
                        {patient.absent_count > 0 && (
                          <span className="text-red-600 font-medium">{patient.absent_count} abs.</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modale ajout patient */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary-500" /> Ajouter un patient
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddPatient} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-gray-500">Prénom *</label>
                <Input
                  value={newPatient.first_name}
                  onChange={(e) => { setNewPatient({ ...newPatient, first_name: e.target.value }); setSimilarPatient(null) }}
                  placeholder="Mohammed"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-gray-500">Nom *</label>
                <Input
                  value={newPatient.last_name}
                  onChange={(e) => { setNewPatient({ ...newPatient, last_name: e.target.value }); setSimilarPatient(null) }}
                  placeholder="Alami"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-gray-500">Téléphone *</label>
              <Input
                type="tel"
                value={newPatient.phone}
                onChange={(e) => { setNewPatient({ ...newPatient, phone: e.target.value }); setSimilarPatient(null) }}
                placeholder="06 12 34 56 78"
                required
              />
            </div>
            {doctorPlan === 'complet' && (
              <div className="space-y-1.5">
                <label className="text-xs text-gray-500">
                  Date de naissance {isPediatricDoctor(doctorSpecialties) && <span className="text-primary-500">— requise pour les courbes et vaccins</span>}
                </label>
                <Input
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={newPatient.birth_date}
                  onChange={(e) => setNewPatient({ ...newPatient, birth_date: e.target.value })}
                />
                {formatAge(newPatient.birth_date) && <p className="text-xs font-medium text-primary-600">👶 {formatAge(newPatient.birth_date)}</p>}
              </div>
            )}
            {/* CIN et mutuelle : ce qu'on demande au patient quand il est
                DEVANT le bureau. Réservés au forfait Cabinet complet, seul à
                facturer — un agenda seul n'en a pas l'usage. */}
            {doctorPlan === 'complet' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500">CIN (optionnel)</label>
                  <Input
                    value={newPatient.cin}
                    onChange={(e) => setNewPatient({ ...newPatient, cin: e.target.value })}
                    placeholder="AB123456"
                    className="uppercase"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500">Mutuelle (optionnel)</label>
                  <Select value={newPatient.mutuelle} onValueChange={(v) => setNewPatient({ ...newPatient, mutuelle: v === '__aucune' ? '' : v })}>
                    <SelectTrigger><SelectValue placeholder="Aucune" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__aucune">Aucune</SelectItem>
                      {MUTUELLES_MAROC.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs text-gray-500">E-mail (optionnel) — pour la confirmation et le rappel</label>
              <Input
                type="email"
                value={newPatient.email}
                onChange={(e) => setNewPatient({ ...newPatient, email: e.target.value })}
                placeholder="patient@email.com"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-gray-500">Notes (optionnel)</label>
              <textarea
                value={newPatient.notes}
                onChange={(e) => setNewPatient({ ...newPatient, notes: e.target.value })}
                placeholder={doctorPlan === 'complet' ? 'Antécédents, observations…' : 'Ex. préfère le matin, à rappeler…'}
                rows={3}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
            </div>
            {addError && <p className="text-sm text-red-500 bg-red-50 p-2.5 rounded-lg">{addError}</p>}

            {similarPatient && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm space-y-2">
                <p className="text-amber-800">
                  ⚠️ Un patient similaire existe déjà : <strong>{similarPatient.first_name} {similarPatient.last_name}</strong> ({similarPatient.phone}). Voulez-vous ouvrir sa fiche plutôt que créer un doublon ?
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      const p = similarPatient
                      setAddOpen(false); setSimilarPatient(null)
                      setNewPatient({ first_name: '', last_name: '', phone: '', birth_date: '', cin: '', mutuelle: '', email: '', notes: '' })
                      if (p) router.push(`/patients/${p.id}`)
                    }}
                  >
                    Ouvrir la fiche existante
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="flex-1" onClick={(e) => handleAddPatient(e as unknown as React.FormEvent, true)}>
                    Créer quand même
                  </Button>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => { setAddOpen(false); setSimilarPatient(null) }} className="flex-1">
                Annuler
              </Button>
              <Button type="submit" disabled={addingPatient || !!similarPatient} className="flex-1">
                {addingPatient ? 'Ajout…' : 'Ajouter'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modale historique patient */}
      <Dialog open={!!selectedPatient} onOpenChange={(o) => !o && setSelectedPatient(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              {selectedPatient && (
                <>
                  <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center font-semibold text-sm">
                    {getInitials(selectedPatient.first_name, selectedPatient.last_name)}
                  </div>
                  {selectedPatient.first_name} {selectedPatient.last_name}
                </>
              )}
            </DialogTitle>
          </DialogHeader>

          {selectedPatient && (
            <div className="space-y-4">
              {/* Fiche de synthèse « en 10 secondes » — psychiatrie */}
              {isPsychiatricDoctor(doctorSpecialties) && (() => {
                const todayStr = jourMaroc()
                const nextApt = patientAppointments
                  .filter((a) => a.date >= todayStr && a.status !== 'cancelled')
                  .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]
                // Impayé = reste à charge : un montant dû existe et n'est pas
                // entièrement réglé (inclut les paiements partiels : 150 sur 200 → 50).
                const unpaid = patientAppointments.filter((a) => a.amount_due != null && (a.amount_paid ?? 0) < a.amount_due)
                const unpaidTotal = unpaid.reduce((s, a) => s + ((a.amount_due ?? 0) - (a.amount_paid ?? 0)), 0)
                const firstLine = (t?: string | null) => (t ?? '').split('\n').map((l) => l.trim()).filter(Boolean)[0] || ''
                const cell = 'bg-white rounded-lg border border-gray-100 p-2.5'
                return (
                  <div className="rounded-xl border border-primary-200 bg-primary-50/60 p-3 space-y-3">
                    <h3 className="text-xs font-bold text-primary-700 uppercase tracking-wide flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5" /> Synthèse
                    </h3>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className={cell}>
                        <p className="text-[11px] text-gray-400 mb-0.5">Prochain RDV</p>
                        <p className="font-medium text-gray-800">{nextApt ? `${formatDateFr(nextApt.date)} · ${String(nextApt.time).substring(0, 5)}` : <span className="text-gray-400">Aucun programmé</span>}</p>
                      </div>
                      <div className={cell}>
                        <p className="text-[11px] text-gray-400 mb-0.5">Reste à payer</p>
                        <p className={`font-medium ${unpaid.length ? 'text-red-600' : 'text-green-600'}`}>{unpaid.length ? `${unpaidTotal} DH (${unpaid.length} RDV)` : 'À jour'}</p>
                      </div>
                      <div className={cell}>
                        <p className="text-[11px] text-gray-400 mb-0.5">Traitement en cours</p>
                        <p className="text-gray-800 line-clamp-2">{editTreatments.trim() || <span className="text-gray-400">—</span>}</p>
                      </div>
                      <div className={cell}>
                        <p className="text-[11px] text-gray-400 mb-0.5">Allergies / antécédents</p>
                        <p className="text-gray-800 line-clamp-2">
                          {editAllergies.trim() && <span className="text-red-600">{editAllergies.trim()}</span>}
                          {editAllergies.trim() && editChronic.trim() && ' · '}
                          {editChronic.trim()}
                          {!editAllergies.trim() && !editChronic.trim() && <span className="text-gray-400">—</span>}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className={cell}>
                        <p className="text-[11px] text-gray-400 mb-1">3 dernières notes</p>
                        {consultNotes.length === 0 ? <p className="text-xs text-gray-400">Aucune</p> : (
                          <ul className="space-y-1">
                            {consultNotes.slice(0, 3).map((n) => (
                              <li key={n.id} className="text-xs text-gray-600 truncate">
                                <span className="text-gray-400">{formatDateShort(n.created_at)} · </span>{firstLine(n.note) || '(vide)'}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className={cell}>
                        <p className="text-[11px] text-gray-400 mb-1">Dernières ordonnances</p>
                        {prescriptions.length === 0 ? <p className="text-xs text-gray-400">Aucune</p> : (
                          <ul className="space-y-1">
                            {prescriptions.slice(0, 3).map((p) => (
                              <li key={p.id} className="text-xs text-gray-600 truncate">
                                <span className="text-gray-400">{formatDateShort(p.created_at)} · </span>{firstLine(p.content) || '—'}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Infos contact + dossier complet */}
              <div className="bg-gray-50 rounded-lg p-3 text-sm flex items-center justify-between gap-3 flex-wrap">
                <span className="flex items-center gap-2 text-gray-600">
                  <Phone className="h-3.5 w-3.5" />
                  {selectedPatient.phone}
                </span>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <a
                    href={`/dossier/${selectedPatient.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 bg-white border border-primary-200 rounded-lg px-3 py-1.5"
                  >
                    <Printer className="h-3.5 w-3.5" /> Voir / imprimer
                  </a>
                  <a
                    href={`/api/dossier/${selectedPatient.id}`}
                    className="flex items-center gap-1.5 text-xs font-medium text-white bg-primary-500 hover:bg-primary-600 rounded-lg px-3 py-1.5"
                  >
                    <Download className="h-3.5 w-3.5" /> Télécharger (PDF)
                  </a>
                </div>
              </div>

              <p className="text-[11px] text-gray-400 -mt-2 px-1">
                💡 « Télécharger (PDF) » enregistre sur votre PC le dossier complet en PDF (récapitulatif du patient). Si le patient a des radios ou documents joints, le tout est fourni dans un .zip. Vos données médicales vous appartiennent.
              </p>

              {/* Ce qui doit se voir AVANT le geste.
                  Chez le dentiste, la bannière lit l'anamnèse structurée EN
                  PLUS du texte libre, et elle DIT quand rien n'a été demandé —
                  « aucune allergie » et « personne n'a posé la question » ne se
                  ressemblent pas. Ailleurs, le dossier garde son encadré
                  d'allergies, inchangé : le questionnaire est dentaire, et un
                  pédiatre n'a pas à recevoir une invitation à le remplir. */}
              {isDentalDoctor(doctorSpecialties) ? (
                <BandeauRisques
                  risques={risquesActifs({ anamnese: editAnamnese, allergies: editAllergies })}
                  verifier={aVerifier(editAnamnese)}
                  remplie={anamneseRemplie(editAnamnese)}
                  ancienne={anamneseAncienne(editAnamneseMaj)}
                  maj={editAnamneseMaj}
                  onOuvrir={() => {
                    setOuvrirAnamnese(true)
                    document.getElementById('bloc-anamnese')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                />
              ) : editAllergies.trim() ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <span className="font-semibold text-red-700">Allergies : </span>
                    <span className="text-red-600">{editAllergies}</span>
                  </div>
                </div>
              ) : null}

              {/* Stats présence */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-green-50 rounded-lg p-3 text-center">
                  <UserCheck className="h-4 w-4 text-green-600 mx-auto mb-1" />
                  <p className="text-lg font-bold text-green-700">{selectedPatient.present_count}</p>
                  <p className="text-xs text-green-600">Présences</p>
                </div>
                <div className="bg-orange-50 rounded-lg p-3 text-center">
                  <Clock className="h-4 w-4 text-orange-600 mx-auto mb-1" />
                  <p className="text-lg font-bold text-orange-700">{selectedPatient.late_count}</p>
                  <p className="text-xs text-orange-600">Retards</p>
                </div>
                <div className="bg-red-50 rounded-lg p-3 text-center">
                  <UserX className="h-4 w-4 text-red-600 mx-auto mb-1" />
                  <p className="text-lg font-bold text-red-700">{selectedPatient.absent_count}</p>
                  <p className="text-xs text-red-600">Absences</p>
                </div>
              </div>

              {/* Fiche patient */}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-gray-700">Fiche patient (privée)</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs text-gray-500">Âge</label>
                    <Input
                      type="number"
                      min={0}
                      max={120}
                      value={editAge}
                      onChange={(e) => setEditAge(e.target.value)}
                      placeholder="Ex: 35"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-gray-500">Date de naissance</label>
                    <Input
                      type="date"
                      value={editBirthDate}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setEditBirthDate(e.target.value)}
                    />
                  </div>
                  {!isPsy && (
                    <div className="space-y-1.5">
                      <label className="text-xs text-gray-500">Groupe sanguin</label>
                      <Select value={editBloodGroup || undefined} onValueChange={setEditBloodGroup}>
                        <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                        <SelectContent>
                          {BLOOD_GROUPS.map((g) => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label className="text-xs text-gray-500">CIN (carte d&apos;identité)</label>
                    <Input
                      value={editCin}
                      onChange={(e) => setEditCin(e.target.value.toUpperCase())}
                      placeholder="AB123456"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-gray-500">Mutuelle</label>
                    <Select
                      value={mutuelleOther ? 'Autre' : (editMutuelle || undefined)}
                      onValueChange={(v) => {
                        if (v === 'Autre') { setMutuelleOther(true); setEditMutuelle('') }
                        else { setMutuelleOther(false); setEditMutuelle(v) }
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                      <SelectContent>
                        {MUTUELLES_MAROC.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                        <SelectItem value="Autre">Autre…</SelectItem>
                      </SelectContent>
                    </Select>
                    {mutuelleOther && (
                      <Input
                        value={editMutuelle}
                        onChange={(e) => setEditMutuelle(e.target.value)}
                        placeholder="Précisez la mutuelle"
                        className="mt-1.5"
                      />
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-red-400" /> Allergies
                  </label>
                  <textarea
                    value={editAllergies}
                    onChange={(e) => setEditAllergies(e.target.value)}
                    placeholder="Ex: Pénicilline, arachides…"
                    rows={2}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500 flex items-center gap-1.5">
                    <HeartPulse className="h-3.5 w-3.5 text-orange-400" /> Antécédents / maladies chroniques
                  </label>
                  <textarea
                    value={editChronic}
                    onChange={(e) => setEditChronic(e.target.value)}
                    placeholder="Ex: Diabète type 2, hypertension…"
                    rows={2}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500 flex items-center gap-1.5">
                    <Scissors className="h-3.5 w-3.5 text-purple-400" /> Antécédents chirurgicaux
                  </label>
                  <textarea
                    value={editSurgeries}
                    onChange={(e) => setEditSurgeries(e.target.value)}
                    placeholder="Ex: Appendicectomie 2015, césarienne 2020…"
                    rows={2}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500 flex items-center gap-1.5">
                    <Pill className="h-3.5 w-3.5 text-blue-400" /> Traitements de fond
                  </label>
                  <textarea
                    value={editTreatments}
                    onChange={(e) => setEditTreatments(e.target.value)}
                    placeholder="Ex: Metformine 1000mg, …"
                    rows={2}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                {!isPsy && (
                  <div className="space-y-1.5">
                    <label className="text-xs text-gray-500 flex items-center gap-1.5">
                      <Syringe className="h-3.5 w-3.5 text-green-400" /> Vaccins / statut vaccinal
                    </label>
                    <textarea
                      value={editVaccinations}
                      onChange={(e) => setEditVaccinations(e.target.value)}
                      placeholder="Ex: DTP à jour (2024), grippe 2025, hépatite B…"
                      rows={2}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-xs text-gray-500">Notes / observations</label>
                  <textarea
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Observations diverses…"
                    rows={3}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={savePatientNotes} disabled={saving}>
                    {saving ? (
                      <span className="flex items-center gap-1.5">
                        <span className="h-3 w-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Sauvegarde…
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <Save className="h-3.5 w-3.5" /> Sauvegarder
                      </span>
                    )}
                  </Button>
                  {saved && (
                    <span className="text-xs text-green-600 flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" /> Sauvegardé !
                    </span>
                  )}
                </div>
              </div>

              {/* Rappel de suivi */}
              <div className="border-t border-gray-100 pt-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <BellRing className="h-4 w-4 text-primary-500" />
                  Rappels de suivi ({recalls.filter((r) => RECALL_OUVERTS.includes(r.status)).length})
                </h4>

                {/* Rappels programmés */}
                {recalls.filter((r) => r.status !== 'cancelled').length > 0 && (
                  <div className="space-y-2 mb-3">
                    {recalls.filter((r) => r.status !== 'cancelled').map((r) => (
                      <div key={r.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm text-gray-800">
                            {formatDateShort(r.due_date)}
                            {r.reason && <span className="text-gray-500"> — {r.reason}</span>}
                          </p>
                          <p className={`text-[11px] ${r.status === 'a_rappeler' ? 'text-red-500 font-medium' : 'text-gray-400'}`}>
                            {/* « À appeler » : le patient n'a pas d'adresse, le
                                rappel ne partira jamais tout seul. Le dire ici
                                évite de croire qu'il est pris en charge. */}
                            {r.status === 'sent' ? 'Rappel envoyé'
                              : r.status === 'a_rappeler' ? 'À appeler — pas d’adresse e-mail'
                              : 'En attente d’envoi'}
                          </p>
                        </div>
                        {RECALL_OUVERTS.includes(r.status) && (
                          <button onClick={() => cancelRecall(r.id)} className="text-gray-300 hover:text-red-500 shrink-0" title="Annuler ce rappel">
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Programmer un rappel */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    type="date"
                    value={recallDate}
                    onChange={(e) => setRecallDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="sm:w-44"
                  />
                  <Input
                    value={recallReason}
                    onChange={(e) => setRecallReason(e.target.value)}
                    placeholder="Motif (ex : contrôle annuel)"
                    className="flex-1"
                  />
                  <Button type="button" variant="outline" onClick={addRecall} disabled={!recallDate || addingRecall} className="shrink-0">
                    <Plus className="h-4 w-4 mr-1" /> {addingRecall ? 'Ajout…' : 'Programmer'}
                  </Button>
                </div>
                <p className="text-[11px] text-gray-400 mt-2">
                  Un email invitant le patient à reprendre rendez-vous sera envoyé automatiquement à la date choisie.
                </p>
              </div>

              {/* Constantes vitales — affichées selon la spécialité (masquées en psychiatrie) */}
              {!isPsy && enabledVitals.length > 0 && (
                <div className="border-t border-gray-100 pt-4">
                  <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                    <Activity className="h-4 w-4 text-primary-500" />
                    Constantes ({vitals.length})
                  </h4>

                  {/* Saisie d'une mesure */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2">
                    {vitalDefs.filter((v) => enabledVitals.includes(v.key)).map((v) => (
                      <div key={v.key} className="relative">
                        <Input
                          type="number"
                          step={v.step ?? 'any'}
                          inputMode="decimal"
                          value={vitalInput[v.key] ?? ''}
                          onChange={(e) => setVitalInput((prev) => ({ ...prev, [v.key]: e.target.value }))}
                          placeholder={v.label}
                          className="pr-12 text-sm"
                          aria-label={v.label}
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-gray-400">{v.unit}</span>
                      </div>
                    ))}
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={addVital} disabled={savingVital} className="mb-3">
                    <Plus className="h-4 w-4 mr-1" /> {savingVital ? 'Enregistrement…' : 'Enregistrer la mesure'}
                  </Button>

                  {/* Historique des mesures */}
                  {vitals.length > 0 && (
                    <div className="space-y-2">
                      {vitals.map((m) => {
                        const w = m.values.weight, ht = m.values.height
                        const imc = w && ht ? (w / Math.pow(ht / 100, 2)) : null
                        return (
                          <div key={m.id} className="bg-gray-50 rounded-lg px-3 py-2">
                            <p className="text-[11px] text-gray-400 mb-1 capitalize">{formatDateFr(m.measured_at)}</p>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-gray-700">
                              {vitalDefs.filter((v) => m.values[v.key] != null).map((v) => (
                                <span key={v.key}><b className="font-medium">{v.label}</b> {m.values[v.key]} {v.unit}</span>
                              ))}
                              {imc && <span className="text-primary-600"><b className="font-medium">IMC</b> {imc.toFixed(1)}</span>}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Schéma dentaire — dentistes, forfait Cabinet complet.
                  L'odontogramme est une donnée de santé : le forfait Agenda n'y
                  a pas droit (CNDP), et la route qui l'enregistre le refuse
                  désormais côté serveur (v55). Sans ce test, un praticien
                  Agenda verrait un schéma qu'il ne pourrait plus enregistrer. */}
              {selectedPatient && doctorId && doctorPlan === 'complet' && isDentalDoctor(doctorSpecialties) && (
                <div id="bloc-anamnese" className="space-y-3">
                  <AnamneseDentaire
                    key={`an-${selectedPatient.id}`}
                    patientId={selectedPatient.id}
                    valeur={editAnamnese}
                    maj={editAnamneseMaj}
                    ouvertParDefaut={ouvrirAnamnese}
                    onEnregistre={(a, jour) => {
                      setEditAnamnese(a)
                      setEditAnamneseMaj(jour)
                      // La liste garde la nouvelle valeur : rouvrir le dossier
                      // ne doit pas réafficher l'ancienne anamnèse.
                      setPatients((prev) => prev.map((pt) => pt.id === selectedPatient.id
                        ? { ...pt, anamnese: a, anamnese_maj: jour } : pt))
                    }}
                  />
                  {/* La même bannière, en une ligne, JUSTE au-dessus de
                      l'arcade. Celle du haut du dossier est à six écrans de
                      défilement de la dent sur laquelle on va cliquer. */}
                  <BandeauRisques
                    compact
                    risques={risquesActifs({ anamnese: editAnamnese, allergies: editAllergies })}
                    verifier={aVerifier(editAnamnese)}
                    remplie={anamneseRemplie(editAnamnese)}
                    ancienne={anamneseAncienne(editAnamneseMaj)}
                    maj={editAnamneseMaj}
                  />
                  <DentalChart key={selectedPatient.id} patientId={selectedPatient.id} doctorId={doctorId} />
                </div>
              )}

              {/* Courbe de croissance + calendrier vaccinal. Affichés selon
                  l'ÂGE DU PATIENT, et non la spécialité du médecin : un
                  généraliste qui suit les enfants d'une famille y a droit. */}
              {selectedPatient && (isPediatricDoctor(doctorSpecialties) || (ageFromBirthDate(editBirthDate) ?? 99) < 16) && (
                editBirthDate ? (
                  <>
                    <GrowthChart key={`g-${selectedPatient.id}`} birthDate={editBirthDate} vitals={vitals} sex={selectedPatient.sex ?? null} />
                    <VaccinationCard key={`v-${selectedPatient.id}`} patientId={selectedPatient.id} birthDate={editBirthDate} initial={selectedPatient.vaccines ?? {}} />
                  </>
                ) : isPediatricDoctor(doctorSpecialties) ? (
                  <div className="border-t border-gray-100 pt-4">
                    <p className="text-xs text-gray-400 italic">Renseignez la <b>date de naissance</b> ci-dessus pour afficher la courbe de croissance et le calendrier vaccinal.</p>
                  </div>
                ) : null
              )}

              {/* Notes de consultation datées (timeline) */}
              <div className="border-t border-gray-100 pt-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                  <NotebookPen className="h-4 w-4 text-primary-500" />
                  Notes de consultation ({consultNotes.length})
                </h4>

                {/* Ajout d'une note */}
                <div className="flex gap-2 mb-3">
                  <textarea
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder={isPsy ? 'Motif / Histoire / Évolution / Traitement / Prochain RDV…' : 'Ajouter une note datée (diagnostic, observation du jour…)'}
                    rows={isPsy ? 6 : 2}
                    className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                  <Button
                    size="sm"
                    onClick={addConsultNote}
                    disabled={addingNote || !newNote.trim() || newNote === PSY_NOTE_TEMPLATE}
                    className="shrink-0 self-start"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>

                {/* Liste chronologique */}
                {consultNotes.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">Aucune note pour le moment.</p>
                ) : (
                  <div className="space-y-2">
                    {consultNotes.map((n) => (
                      <div key={n.id} className={`group rounded-lg p-3 flex items-start gap-3 ${n.signed_at ? 'bg-green-50/60 border border-green-100' : 'bg-gray-50'}`}>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                            <span className="text-[11px] text-gray-400 capitalize">{formatDateFr(n.created_at)}</span>
                            {n.signed_at && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-700 bg-green-100 rounded-full px-2 py-0.5">
                                <Lock className="h-2.5 w-2.5" /> Signée le {formatDateShort(n.signed_at.slice(0, 10))}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-gray-700 whitespace-pre-wrap break-words">{n.note}</p>
                        </div>
                        {n.signed_at ? (
                          <Lock className="h-3.5 w-3.5 text-green-500 shrink-0 mt-0.5" />
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => setSignNoteConfirm(n)}
                              className="text-[11px] font-medium text-primary-600 hover:text-primary-700 hover:underline opacity-0 group-hover:opacity-100"
                              title="Signer (verrouiller) cette note"
                            >
                              Signer
                            </button>
                            <button
                              onClick={() => setDeleteNoteConfirm(n)}
                              className="text-gray-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                              title="Supprimer cette note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Ordonnances */}
              <div className="border-t border-gray-100 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                    <Pill className="h-4 w-4 text-primary-500" /> Ordonnances ({prescriptions.length})
                  </h4>
                  {selectedPatient && (
                    <a
                      href={`/ordonnance/patient/${selectedPatient.id}?back=${encodeURIComponent(`/patients/${selectedPatient.id}`)}`}
                      className="flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 bg-primary-50 border border-primary-100 rounded-lg px-2.5 py-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" /> Nouvelle ordonnance
                    </a>
                  )}
                </div>
                {prescriptions.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">Aucune ordonnance. Cliquez sur « Nouvelle ordonnance » ci-dessus.</p>
                ) : (
                  <div className="space-y-2">
                    {prescriptions.map((p) => (
                      <div key={p.id} className="bg-gray-50 rounded-lg px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] text-gray-400 capitalize">{formatDateFr(p.created_at)}</p>
                            <p className="text-xs text-gray-600 mt-0.5 line-clamp-2 whitespace-pre-wrap">{p.content}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={`/ordonnance/p/${p.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-primary-600 hover:underline inline-flex items-center gap-1"
                            >
                              <Printer className="h-3.5 w-3.5" /> Voir
                            </a>
                            <button
                              onClick={() => renewPrescription(p)}
                              className="text-xs text-gray-500 hover:text-primary-600 inline-flex items-center gap-1"
                              title="Recréer la même ordonnance datée d'aujourd'hui"
                            >
                              <RefreshCw className="h-3.5 w-3.5" /> Renouveler
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Certificats médicaux */}
              <div className="border-t border-gray-100 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-primary-500" /> Certificats ({certificates.length})
                  </h4>
                  <Button type="button" variant="outline" size="sm" onClick={openCertDialog}>
                    <Plus className="h-4 w-4 mr-1" /> Nouveau certificat
                  </Button>
                </div>
                {certificates.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">Repos, aptitude au sport, permis, courrier au confrère… ou certificat libre.</p>
                ) : (
                  <div className="space-y-2">
                    {certificates.map((ct) => (
                      <div key={ct.id} className="bg-gray-50 rounded-lg px-3 py-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm text-gray-800">{ct.title}</p>
                          <p className="text-[11px] text-gray-400 capitalize">
                            {formatDateFr(ct.created_at)}{ct.motif ? ` · motif : ${ct.motif}` : ''}
                          </p>
                        </div>
                        <a
                          href={`/certificat/${ct.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary-600 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <Printer className="h-3.5 w-3.5" /> Imprimer
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Documents du patient */}
              <div className="border-t border-gray-100 pt-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold text-gray-700 flex items-center gap-1.5">
                    <Paperclip className="h-4 w-4 text-primary-500" /> Documents ({documents.length})
                  </h4>
                  <label className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${uploadingDoc ? 'opacity-50 pointer-events-none' : 'border-primary-200 text-primary-600 hover:bg-primary-50'}`}>
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingDoc ? 'Envoi…' : 'Ajouter'}
                    <input type="file" className="hidden" onChange={handleUploadDocument} disabled={uploadingDoc} />
                  </label>
                </div>
                {documents.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">Aucun document. Ajoutez analyses, radios, ordonnances scannées… (max 10 Mo).</p>
                ) : (
                  <div className="space-y-2">
                    {documents.map((d) => (
                      <div key={d.id} className="group bg-gray-50 rounded-lg p-2.5 flex items-center gap-3">
                        <Paperclip className="h-4 w-4 text-gray-400 shrink-0" />
                        <button
                          onClick={() => handleDownloadDocument(d)}
                          className="flex-1 min-w-0 text-left"
                          title="Ouvrir le document"
                        >
                          <p className="text-sm text-gray-700 truncate hover:text-primary-600">{d.file_name}</p>
                          <p className="text-[11px] text-gray-400">{formatDateShort(d.created_at.slice(0, 10))}</p>
                        </button>
                        <button onClick={() => handleDownloadDocument(d)} className="text-gray-300 hover:text-primary-500 shrink-0" title="Télécharger">
                          <Download className="h-4 w-4" />
                        </button>
                        <button onClick={() => setDeleteDocConfirm(d)} className="text-gray-300 hover:text-red-500 shrink-0 opacity-0 group-hover:opacity-100" title="Supprimer">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Historique RDV */}
              <div className="border-t border-gray-100 pt-4">
                <h4 className="text-sm font-semibold text-gray-700 mb-3">
                  Historique des rendez-vous ({patientAppointments.length})
                </h4>
                {loadingHistory ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-14 bg-gray-100 rounded-lg animate-pulse" />
                    ))}
                  </div>
                ) : (
                  <AppointmentList appointments={patientAppointments} onPayment={handlePatientPayment} dentaire={doctorPlan === 'complet' && isDentalDoctor(doctorSpecialties)} />
                )}
              </div>

              {/* Zone de gestion : fusion + suppression */}
              <div className="border-t border-gray-100 pt-4 flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-primary-600 border-primary-200 hover:bg-primary-50"
                  onClick={() => { setMergeOpen(true); setMergeSearch('') }}
                >
                  <GitMerge className="h-3.5 w-3.5 mr-1.5" /> Fusionner un doublon
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-500 border-red-200 hover:bg-red-50"
                  onClick={() => setDeleteConfirm(selectedPatient)}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Supprimer ce patient
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Nouveau certificat médical */}
      <Dialog open={certOpen} onOpenChange={setCertOpen}>
        <DialogContent className="sm:max-w-xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary-500" />
              Nouveau certificat — {selectedPatient?.first_name} {selectedPatient?.last_name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Modèle</Label>
              <Select value={certType} onValueChange={changeCertType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CERT_TEMPLATES.map((t) => (
                    <SelectItem key={t.key} value={t.key}>{t.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(() => {
              const tpl = CERT_TEMPLATES.find((t) => t.key === certType)
              return tpl?.extraField ? (
                <div className="space-y-1.5">
                  <Label htmlFor="cert_extra">{tpl.extraField.label}</Label>
                  <Input
                    id="cert_extra"
                    type={tpl.extraField.type}
                    value={certExtra}
                    onChange={(e) => changeCertExtra(e.target.value)}
                    placeholder={tpl.extraField.placeholder}
                  />
                </div>
              ) : null
            })()}

            <div className="space-y-1.5">
              <Label htmlFor="cert_motif">Motif (visible dans le dossier)</Label>
              <Input
                id="cert_motif"
                value={certMotif}
                onChange={(e) => setCertMotif(e.target.value)}
                placeholder="Ex : grippe, visite annuelle…"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cert_content">Texte du certificat (modifiable)</Label>
              <textarea
                id="cert_content"
                value={certContent}
                onChange={(e) => setCertContent(e.target.value)}
                rows={12}
                className="w-full text-sm text-gray-800 leading-relaxed border border-gray-200 rounded-lg px-3 py-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
              />
              <p className="text-[11px] text-gray-400">Le texte est figé à l&apos;enregistrement (valeur d&apos;archive) et le certificat apparaîtra dans le dossier du patient.</p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setCertOpen(false)}>Annuler</Button>
              <Button type="button" variant="outline" onClick={() => saveCertificate(false)} disabled={savingCert || !certContent.trim()}>
                {savingCert ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
              <Button type="button" onClick={() => saveCertificate(true)} disabled={savingCert || !certContent.trim()}>
                <Printer className="h-4 w-4 mr-1.5" /> Enregistrer et imprimer
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation suppression */}
      <Dialog open={!!deleteConfirm} onOpenChange={(o) => !o && setDeleteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" /> Supprimer le patient
            </DialogTitle>
          </DialogHeader>
          {deleteConfirm && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Voulez-vous vraiment supprimer <strong>{deleteConfirm.first_name} {deleteConfirm.last_name}</strong> ?
              </p>
              <p className="text-xs text-red-500 bg-red-50 p-3 rounded-lg">
                ⚠️ Cette action est définitive. Tout l&apos;historique de rendez-vous de ce patient sera également supprimé.
              </p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setDeleteConfirm(null)} className="flex-1">
                  Annuler
                </Button>
                <Button
                  onClick={handleDeletePatient}
                  disabled={deleting}
                  className="flex-1 bg-red-500 hover:bg-red-600"
                >
                  {deleting ? 'Suppression…' : 'Supprimer'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation suppression d'une note de consultation */}
      <Dialog open={!!deleteNoteConfirm} onOpenChange={(o) => !o && setDeleteNoteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" /> Supprimer la note
            </DialogTitle>
          </DialogHeader>
          {deleteNoteConfirm && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Voulez-vous vraiment supprimer cette note du {formatDateFr(deleteNoteConfirm.created_at)} ?
              </p>
              <p className="text-xs text-gray-500 bg-gray-50 p-3 rounded-lg whitespace-pre-wrap break-words line-clamp-4">
                {deleteNoteConfirm.note}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setDeleteNoteConfirm(null)} className="flex-1">
                  Annuler
                </Button>
                <Button
                  onClick={() => deleteConsultNote(deleteNoteConfirm.id)}
                  className="flex-1 bg-red-500 hover:bg-red-600"
                >
                  Supprimer
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Fusion : choisir le doublon à fusionner dans la fiche ouverte */}
      <Dialog open={mergeOpen} onOpenChange={(o) => { setMergeOpen(o); if (!o) setMergeSearch('') }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitMerge className="h-5 w-5 text-primary-500" /> Fusionner un doublon
            </DialogTitle>
          </DialogHeader>
          {selectedPatient && (
            <div className="space-y-3">
              <p className="text-sm text-gray-600">
                Choisissez la fiche en double. Son contenu (RDV, notes, ordonnances, documents) sera déplacé dans
                <strong> {selectedPatient.first_name} {selectedPatient.last_name}</strong>, puis le doublon sera supprimé.
              </p>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  value={mergeSearch}
                  onChange={(e) => setMergeSearch(e.target.value)}
                  placeholder="Rechercher la fiche en double…"
                  className="pl-9"
                />
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {patients
                  .filter((p) => p.id !== selectedPatient.id)
                  .filter((p) => {
                    if (!mergeSearch) return true
                    const q = mergeSearch.toLowerCase()
                    return `${p.first_name} ${p.last_name}`.toLowerCase().includes(q) || p.phone.includes(q)
                  })
                  .slice(0, 30)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={merging}
                      onClick={() => handleMerge(p.id)}
                      className="w-full flex items-center justify-between gap-2 text-left bg-gray-50 hover:bg-primary-50 rounded-lg px-3 py-2 disabled:opacity-50"
                    >
                      <span className="min-w-0">
                        <span className="text-sm font-medium text-gray-800 block truncate">{p.first_name} {p.last_name}</span>
                        <span className="text-xs text-gray-400">{p.phone} · {p.appointment_count} RDV</span>
                      </span>
                      <GitMerge className="h-4 w-4 text-primary-400 shrink-0" />
                    </button>
                  ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation signature d'une note */}
      <Dialog open={!!signNoteConfirm} onOpenChange={(o) => !o && setSignNoteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-700">
              <Lock className="h-5 w-5" /> Signer la note
            </DialogTitle>
          </DialogHeader>
          {signNoteConfirm && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Une fois signée, cette note sera <strong>verrouillée</strong> : elle ne pourra plus être ni modifiée ni supprimée. C&apos;est une garantie médico-légale.
              </p>
              <p className="text-xs text-gray-500 bg-gray-50 p-3 rounded-lg whitespace-pre-wrap break-words line-clamp-4">
                {signNoteConfirm.note}
              </p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setSignNoteConfirm(null)} className="flex-1">
                  Annuler
                </Button>
                <Button
                  onClick={() => signConsultNote(signNoteConfirm.id)}
                  className="flex-1 bg-green-600 hover:bg-green-700"
                >
                  Signer et verrouiller
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation suppression d'un document */}
      <Dialog open={!!deleteDocConfirm} onOpenChange={(o) => !o && setDeleteDocConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" /> Supprimer le document
            </DialogTitle>
          </DialogHeader>
          {deleteDocConfirm && (
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                Supprimer définitivement <strong>{deleteDocConfirm.file_name}</strong> ?
              </p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setDeleteDocConfirm(null)} className="flex-1">
                  Annuler
                </Button>
                <Button onClick={() => handleDeleteDocument(deleteDocConfirm)} className="flex-1 bg-red-500 hover:bg-red-600">
                  Supprimer
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Rappels de suivi sur une cohorte */}
      <Dialog open={rappelGroupeOpen} onOpenChange={setRappelGroupeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BellRing className="h-5 w-5 text-primary-500" /> Rappel de suivi pour {selectedIds.size} patient(s)
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Ce que ça fait, et surtout ce que ça NE fait pas. Un médecin qui
                clique « rappel » sur trente patients peut croire qu'un message
                part tout seul : la phrase lève le doute avant le clic. */}
            <p className="text-sm text-gray-600">
              Un rappel s&apos;inscrira dans MonRDV pour chacun d&apos;eux. Il remontera sur votre
              tableau de bord à l&apos;échéance, avec leur numéro, pour que vous les appeliez.
              <strong> Aucun message n&apos;est envoyé aux patients.</strong>
            </p>
            <div>
              <Label htmlFor="rappel-groupe-date">À rappeler le</Label>
              <Input
                id="rappel-groupe-date"
                type="date"
                value={rappelGroupeDate}
                onChange={(e) => setRappelGroupeDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="rappel-groupe-motif">Motif (facultatif)</Label>
              <Input
                id="rappel-groupe-motif"
                value={rappelGroupeMotif}
                onChange={(e) => setRappelGroupeMotif(e.target.value)}
                placeholder="Bilan trimestriel, contrôle tension…"
              />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setRappelGroupeOpen(false)} className="flex-1">
                Annuler
              </Button>
              <Button
                onClick={creerRappelsGroupes}
                disabled={rappelGroupeEnCours || !rappelGroupeDate || selectedIds.size === 0}
                className="flex-1"
              >
                {rappelGroupeEnCours ? 'Création…' : `Créer ${selectedIds.size} rappel(s)`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
