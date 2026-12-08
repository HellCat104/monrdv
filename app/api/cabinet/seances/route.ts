// Les séances des protocoles, côté ACCUEIL — BRANCHE DERMATOLOGIE (phase 9).
//
// Une séance « prévue le 12 » sans rendez-vous est une séance que personne n'a
// réservée. Cette route dit au cabinet quelles séances attendent un rendez-vous
// et les programme : le rendez-vous et son lien à la séance s'écrivent dans la
// même transaction (programmer_seance, v119).
//
// Médecin (?en_tant_que=medecin) ou secrétaire, mêmes règles que le reste de
// l'accueil. La secrétaire ne voit que ce qu'il faut pour décrocher le
// téléphone : le patient, son numéro, « séance 3 sur 6 », la date, et le type
// de séance (laser, peeling…) comme elle voit déjà les motifs de l'agenda —
// retiré en mode confidentiel. Jamais l'intitulé du protocole, l'indication,
// la localisation ni la lésion : ce sont des informations médicales.
import { NextResponse, type NextRequest } from 'next/server'
import { format, addDays, parseISO } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/server'
import { getContexteAccueil, type ContexteAccueil } from '@/lib/cabinet'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import { getNowInMaroc, getDayKey, generateCancelToken, formatDateShort } from '@/lib/utils'
import { posableAuCabinet } from '@/lib/motifs-dentaires'
import { libelleType } from '@/lib/actes-dermato'
import { sendAppointmentConfirmationToPatient, sendWithTimeout } from '@/lib/email'
import {
  HORIZON_SEANCES_JOURS, etatAgendaSeance, lireDemandeProgrammation, raisonRefus, resumeProgrammation,
  type RdvSeance, type ResultatSeance,
} from '@/lib/seances-agenda'

export const dynamic = 'force-dynamic'

type Medecin = {
  id: string; name: string | null; plan: string | null; specialty: string | null; specialties: string[] | null
  appointment_duration: number | null; working_hours: Record<string, { enabled?: boolean } | undefined> | null
}

/** Le cabinet est-il un cabinet de dermatologie au forfait qui porte les protocoles ? */
async function cabinetDermato(ctx: ContexteAccueil): Promise<Medecin | null> {
  const admin = createAdminClient()
  const { data } = await admin.from('doctors')
    .select('id, name, plan, specialty, specialties, appointment_duration, working_hours')
    .eq('id', ctx.doctor.id).maybeSingle()
  if (!data || !canAccess(data.plan, 'records') || !isDermatoDoctor(specialitesDu(data))) return null
  return data as Medecin
}

const aujourdhui = () => format(getNowInMaroc(), 'yyyy-MM-dd')

export async function GET(req: NextRequest) {
  const ctx = await getContexteAccueil(req)
  if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  // Rien à montrer, et rien à dire : l'encart n'existe pas.
  const vide = { actif: false, seances: [], motifs: [], postes: [] }
  if (!ctx.permissions.agenda) return NextResponse.json(vide)
  const medecin = await cabinetDermato(ctx)
  if (!medecin) return NextResponse.json(vide)

  const admin = createAdminClient()
  const jour = aujourdhui()
  const limite = format(addDays(parseISO(jour), HORIZON_SEANCES_JOURS), 'yyyy-MM-dd')

  const { data: brutes, error } = await admin.from('seances_protocole')
    .select('id, protocole_id, patient_id, numero, date_prevue, statut, appointment_id, protocole:protocoles_dermato(intitule, type_acte, statut), patient:patients(first_name, last_name, phone)')
    .eq('doctor_id', medecin.id).eq('statut', 'prevue').lte('date_prevue', limite)
    .order('date_prevue', { ascending: true }).limit(300)
  if (error) {
    // v116 ou v119 pas passée : l'encart n'existe pas, rien ne casse.
    if (colonneAbsente(error.code) || tableAbsente(error.code)) return NextResponse.json(vide)
    console.error('[Séances] lecture impossible :', error.message)
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }

  type Brute = {
    id: string; protocole_id: string; patient_id: string; numero: number; date_prevue: string; statut: string
    appointment_id: string | null
    protocole: { intitule: string; type_acte: string; statut: string } | { intitule: string; type_acte: string; statut: string }[] | null
    patient: { first_name: string | null; last_name: string | null; phone: string | null } | { first_name: string | null; last_name: string | null; phone: string | null }[] | null
  }
  const un = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? x[0] ?? null : x)
  const lignes = ((brutes ?? []) as Brute[]).filter((s) => un(s.protocole)?.statut === 'en_cours')

  const idsRdv = lignes.map((s) => s.appointment_id).filter((x): x is string => !!x)
  const idsProto = Array.from(new Set(lignes.map((s) => s.protocole_id)))
  const [rdvRes, totRes, typesRes, postesRes] = await Promise.all([
    idsRdv.length
      ? admin.from('appointments').select('id, date, time, status, attendance').in('id', idsRdv).eq('doctor_id', medecin.id)
      : Promise.resolve({ data: [] as RdvSeance[] }),
    idsProto.length
      ? admin.from('seances_protocole').select('protocole_id, numero').in('protocole_id', idsProto)
      : Promise.resolve({ data: [] as { protocole_id: string; numero: number }[] }),
    ctx.confidential
      ? Promise.resolve({ data: [] as unknown[] })
      : admin.from('consultation_types').select('id, name, duration_minutes, rdv, acte')
          .eq('doctor_id', medecin.id).eq('active', true)
          .order('created_at', { ascending: true }).order('name', { ascending: true }),
    admin.from('cabinet_postes').select('id, nom').eq('doctor_id', medecin.id).eq('actif', true).order('ordre', { ascending: true }),
  ])
  const rdvs = new Map(((rdvRes.data ?? []) as RdvSeance[]).map((r) => [r.id, r]))
  const totaux = new Map<string, number>()
  for (const t of (totRes.data ?? []) as { protocole_id: string; numero: number }[]) {
    totaux.set(t.protocole_id, Math.max(totaux.get(t.protocole_id) ?? 0, t.numero))
  }
  const motifs = ((typesRes.data ?? []) as { id: string; name: string; duration_minutes: number | null; rdv?: boolean | null; acte?: boolean | null }[])
    .filter(posableAuCabinet).map((m) => ({ id: m.id, name: m.name, duration_minutes: m.duration_minutes }))

  const medecinVoit = ctx.role === 'medecin'
  const seances = lignes.map((s) => {
    const rdv = s.appointment_id ? rdvs.get(s.appointment_id) ?? null : null
    const etat = etatAgendaSeance(s, rdv, jour)
    const p = un(s.protocole)
    const pt = un(s.patient)
    return {
      id: s.id,
      protocole_id: s.protocole_id,
      patient_id: s.patient_id,
      numero: s.numero,
      total: totaux.get(s.protocole_id) ?? null,
      date_prevue: s.date_prevue,
      etat,
      type: ctx.confidential ? null : libelleType(p?.type_acte),
      // L'intitulé (« Laser — taches brunes de la joue ») reste au médecin.
      intitule: medecinVoit ? p?.intitule ?? null : null,
      patient: { nom: `${pt?.first_name ?? ''} ${pt?.last_name ?? ''}`.trim() || 'Patient', phone: pt?.phone ?? null },
      rdv: rdv ? { date: rdv.date, time: rdv.time } : null,
    }
  })
    // « Rendez-vous passé, séance non enregistrée » : c'est au médecin de dire
    // ce qui s'est passé. La secrétaire ne le voit pas comme à reprogrammer.
    .filter((s) => medecinVoit || s.etat !== 'non_enregistree')

  return NextResponse.json({ actif: true, seances, motifs, postes: postesRes.data ?? [] })
}

export async function POST(req: NextRequest) {
  const ctx = await getContexteAccueil(req)
  if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  if (!ctx.permissions.manage_appointments) {
    return NextResponse.json({ error: 'Le médecin ne vous a pas donné la permission de créer des RDV.' }, { status: 403 })
  }
  const medecin = await cabinetDermato(ctx)
  if (!medecin) return NextResponse.json({ error: 'Réservé aux cabinets de dermatologie.' }, { status: 403 })

  const jour = aujourdhui()
  const lu = lireDemandeProgrammation(await req.json().catch(() => ({})), jour)
  if ('erreur' in lu) return NextResponse.json({ error: lu.erreur }, { status: 400 })
  const { demande } = lu
  const admin = createAdminClient()

  // Les séances demandées : du cabinet, d'un même patient.
  const { data: seances, error } = await admin.from('seances_protocole')
    .select('id, numero, patient_id').eq('doctor_id', medecin.id).in('id', demande.seances.map((s) => s.id))
  if (error) {
    if (colonneAbsente(error.code) || tableAbsente(error.code)) {
      return NextResponse.json({ error: 'Fonction pas encore activée sur la base (migration v119).' }, { status: 503 })
    }
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }
  if ((seances ?? []).length !== demande.seances.length) return NextResponse.json({ error: 'Séance introuvable.' }, { status: 404 })
  const patients = new Set((seances ?? []).map((s) => s.patient_id))
  if (patients.size !== 1) return NextResponse.json({ error: 'Une demande ne concerne qu’un patient.' }, { status: 400 })
  const numeros = new Map((seances ?? []).map((s) => [s.id, s.numero as number]))

  // Durée : celle du motif choisi, sinon la durée standard du médecin (comme l'agenda).
  let duree = medecin.appointment_duration ?? 30
  if (demande.consultation_type_id) {
    if (ctx.confidential) return NextResponse.json({ error: 'Motif invalide' }, { status: 400 })
    const { data: motif } = await admin.from('consultation_types').select('id, duration_minutes')
      .eq('id', demande.consultation_type_id).eq('doctor_id', medecin.id).eq('active', true).maybeSingle()
    if (!motif) return NextResponse.json({ error: 'Motif invalide' }, { status: 400 })
    if (motif.duration_minutes) duree = motif.duration_minutes
  }
  if (demande.poste_id) {
    const { data: poste } = await admin.from('cabinet_postes').select('id')
      .eq('id', demande.poste_id).eq('doctor_id', medecin.id).eq('actif', true).maybeSingle()
    if (!poste) return NextResponse.json({ error: 'Poste introuvable' }, { status: 404 })
  }

  // Jours fermés : congé posé pour la journée entière, ou jour non travaillé.
  const dates = demande.seances.map((s) => s.date)
  const { data: blocs } = await admin.from('blocked_dates').select('date, start_time')
    .eq('doctor_id', medecin.id).in('date', dates)
  const fermes = new Set((blocs ?? []).filter((b) => !b.start_time).map((b) => String(b.date)))
  const horaires = medecin.working_hours ?? {}

  const specs = specialitesDu(medecin)
  const specialite = specs.length === 1 ? specs[0] : null
  const crees: (ResultatSeance & { token: string; time: string })[] = []
  const refus: ResultatSeance[] = []
  const ordre = [...demande.seances].sort((a, b) => a.date.localeCompare(b.date))
  for (const s of ordre) {
    const numero = numeros.get(s.id) ?? null
    if (fermes.has(s.date)) { refus.push({ seance_id: s.id, numero, date: s.date, detail: 'cabinet fermé ce jour-là' }); continue }
    if (horaires[getDayKey(parseISO(s.date))]?.enabled === false) {
      refus.push({ seance_id: s.id, numero, date: s.date, detail: 'jour non travaillé' }); continue
    }
    const token = generateCancelToken()
    const { error: e } = await admin.rpc('programmer_seance', {
      p_seance: s.id, p_doctor: medecin.id, p_date: s.date, p_time: demande.time,
      p_type: demande.consultation_type_id, p_duree: duree, p_specialty: specialite,
      p_token: token, p_poste: demande.poste_id,
    })
    if (e) {
      if (e.code === 'PGRST202' || e.code === '42883') {
        return NextResponse.json({ error: 'Fonction pas encore activée sur la base (migration v119).' }, { status: 503 })
      }
      const r = raisonRefus(e)
      if (r.raison === 'erreur') console.error('[Séances] programmation impossible :', e.code, e.message)
      refus.push({ seance_id: s.id, numero, date: s.date, detail: r.detail })
      continue
    }
    crees.push({ seance_id: s.id, numero, date: s.date, token, time: demande.time })
  }

  // Confirmation au patient : UN e-mail, pour le premier rendez-vous (comme une
  // série récurrente de l'agenda). Le message ne dit ni le motif ni le soin.
  if (crees.length) {
    const { data: patient } = await admin.from('patients').select('first_name, last_name, email')
      .eq('id', Array.from(patients)[0]).eq('doctor_id', medecin.id).maybeSingle()
    if (patient?.email) {
      await sendWithTimeout(sendAppointmentConfirmationToPatient({
        patientEmail: patient.email,
        patientName: `${patient.first_name ?? ''} ${patient.last_name ?? ''}`.trim(),
        doctorName: medecin.name ?? '',
        specialty: specialite ?? medecin.specialty ?? '',
        date: crees[0].date,
        time: crees[0].time,
        cancelToken: crees[0].token,
      }), 'confirmation patient (séances)')
    }
  }

  const sansJeton = crees.map(({ token: _t, time: _h, ...r }) => r)
  const message = resumeProgrammation(sansJeton, refus, formatDateShort)
  return NextResponse.json({ crees: sansJeton, refus, message }, { status: crees.length ? 201 : 409 })
}
