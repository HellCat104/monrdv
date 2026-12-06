// API de l'espace cabinet (secrétaire). Toutes les opérations passent par le
// client admin APRÈS vérification de l'appartenance à cabinet_staff et des
// permissions accordées par le médecin (getStaffContext).
import { NextRequest, NextResponse } from 'next/server'

// Projection unique pour tout ce que la secrétaire reçoit. Les écritures
// répondaient en select('*'), donc renvoyaient `doctor_notes` — les notes
// privées du médecin — et `cancel_token`, y compris en mode confidentiel où
// ces informations lui sont explicitement refusées à la lecture.
/** Le mode confidentiel masque le motif : il doit valoir aussi en écriture. */
function filtreConfidentiel<T extends { notes?: unknown; consultation_type?: unknown }>(
  ligne: T, confidentiel: boolean,
): T {
  return confidentiel ? { ...ligne, notes: null, consultation_type: [] } : ligne
}
import { createAdminClient } from '@/lib/supabase/server'
import { getStaffContext, getContexteAccueil } from '@/lib/cabinet'
import { sendAppointmentConfirmationToPatient, sendRescheduleEmailToPatient, sendCancellationEmailToPatient, sendCancellationEmailToDoctor, sendWithTimeout } from '@/lib/email'
import { displayName } from '@/lib/profession'
import { formatDateShort } from '@/lib/utils'
import { formatPhoneMaroc, isValidPhoneMaroc, generateCancelToken, getNowInMaroc, getDayKey, ageFromBirthDate } from '@/lib/utils'
import { retardMinutes } from '@/lib/file-attente'
import { posableAuCabinet } from '@/lib/motifs-dentaires'
import { colonneAbsente } from '@/lib/migrations'
import { format, parseISO, addDays, addMonths } from 'date-fns'
import { proposerCreneauLibere, creneauDuRdv } from '@/lib/waitlist'
import { randomUUID } from 'crypto'

export const dynamic = 'force-dynamic'

const sanitize = (s: string) => s.trim().replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
// Neutralise les jokers LIKE (% et _) dans les recherches de doublon
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

// GET /api/cabinet/appointments?date=YYYY-MM-DD — agenda du jour + motifs actifs
export async function GET(req: NextRequest) {
  // Le médecin y lit sa propre salle d'attente (?en_tant_que=medecin).
  const ctx = await getContexteAccueil(req)
  if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  if (!ctx.permissions.agenda) return NextResponse.json({ error: 'Permission manquante' }, { status: 403 })

  // Vue semaine : ?from=YYYY-MM-DD&to=YYYY-MM-DD renvoie la plage.
  // Sinon ?date= (ou aujourd'hui) pour la vue jour.
  const from = req.nextUrl.searchParams.get('from')
  const to = req.nextUrl.searchParams.get('to')
  const isRange = !!from && !!to
  const date = req.nextUrl.searchParams.get('date') || format(getNowInMaroc(), 'yyyy-MM-dd')
  const dateRe = /^\d{4}-\d{2}-\d{2}$/
  if (isRange) {
    if (!dateRe.test(from!) || !dateRe.test(to!) || to! < from!) return NextResponse.json({ error: 'Plage invalide' }, { status: 400 })
    // Borne de durée. La validation ne contrôlait que le format et l'ordre :
    // il suffisait de demander du 1er janvier au 31 décembre pour recevoir
    // l'année entière, montants compris, et reconstituer n'importe quel
    // cumul — alors que les écrans affichent au plus une semaine. Un verrou
    // posé sur l'écran seul reste décoratif.
    const jours = (Date.parse(to!) - Date.parse(from!)) / 86400000
    if (jours > 31) return NextResponse.json({ error: 'Plage trop longue (31 jours maximum)' }, { status: 400 })
  } else if (!dateRe.test(date)) {
    return NextResponse.json({ error: 'Date invalide' }, { status: 400 })
  }

  const admin = createAdminClient()
  let aptQuery = admin.from('appointments')
    .select('id, date, time, status, attendance, queue_status, urgent, amount_paid, amount_due, payment_method, quote_id, notes, duration_minutes, consultation_type_id, consultation_type:consultation_types(name, couleur), patient:patients(first_name, last_name, phone)')
    .eq('doctor_id', ctx.doctor.id)
  aptQuery = isRange
    ? aptQuery.gte('date', from!).lte('date', to!).order('date', { ascending: true }).order('time', { ascending: true })
    : aptQuery.eq('date', date).order('time', { ascending: true })

  const [aptRes, typesRes, docRes, blocksRes] = await Promise.all([
    aptQuery,
    // Tout ce que LE CABINET peut poser en rendez-vous.
    //
    // La requête ne gardait que `rdv = true`, c'est-à-dire les motifs ouverts
    // à la réservation EN LIGNE. La secrétaire, qui pose la quasi-totalité des
    // rendez-vous, ne trouvait donc pas « Couronne — 2e séance : essayage » —
    // le motif qu'elle fixe justement en sortant de la première séance. Le
    // tri (`posableAuCabinet`) écarte les lignes purement comptables du
    // catalogue d'actes : un composite se facture, il ne se réserve pas.
    admin.from('consultation_types')
      .select('id, name, duration_minutes, default_price, categorie, couleur, rdv, acte')
      .eq('doctor_id', ctx.doctor.id).eq('active', true)
      // Départage à date de création égale (catalogue créé d'un bloc) : sans
      // lui, l'ordre du menu change d'une ouverture à l'autre.
      .order('created_at', { ascending: true }).order('name', { ascending: true }),
    // Les horaires d'ouverture servent à dessiner la grille horaire de la
    // secrétaire : sans eux, la grille s'ouvre à 8 h et ferme à 19 h pour tout
    // le monde, et les cases hors ouverture ne se distinguent pas des trous.
    admin.from('doctors').select('appointment_duration, working_hours').eq('id', ctx.doctor.id).single(),
    isRange
      ? admin.from('blocked_dates').select('id, date, start_time, end_time, reason').eq('doctor_id', ctx.doctor.id).gte('date', from!).lte('date', to!)
      : Promise.resolve({ data: [] as unknown[] }),
  ])

  // Mode confidentiel : on retire le motif et le type de consultation
  // (la secrétaire ne voit que nom, heure, tél. et ses actions).
  let appointments = aptRes.data ?? []
  if (ctx.confidential) {
    appointments = appointments.map((a) => ({ ...a, notes: null, consultation_type: [] }))
  }

  // L'ARGENT ne sort que pour qui peut le voir. Le select renvoyait les
  // montants et les modes de règlement à toute secrétaire ayant l'agenda —
  // et la vue Semaine chargeait déjà cette réponse sans rien en afficher.
  // Masquer un chiffre à l'écran en le laissant dans la réponse, c'est un
  // verrou qui ne ferme rien.
  if (!ctx.permissions.payments && !ctx.permissions.caisse_day) {
    appointments = appointments.map((a) => ({ ...a, amount_paid: null, amount_due: null, payment_method: null }))
  }

  // ── Ce qui vient du cabinet vers l'accueil (v76) ──────────────────────
  //
  // Lu À PART du rendez-vous, et pas ajouté au select principal : tant que la
  // migration n'est pas passée, ces colonnes n'existent pas et l'agenda entier
  // de la secrétaire tomberait en erreur. Règle de la maison — pas de
  // migration, pas de fonctionnalité, mais jamais d'écran cassé.
  // Les postes (v89), lus eux aussi À PART, et pour la même raison.
  const postesRes = await admin
    .from('cabinet_postes').select('id, nom, ordre, couleur')
    .eq('doctor_id', ctx.doctor.id).eq('actif', true)
    .order('ordre', { ascending: true }).order('nom', { ascending: true })

  const ids = appointments.map((a) => (a as { id: string }).id)
  if (ids.length > 0 && ids.length <= 300) {
    const [fileRes, ordRes, certRes, motsRes, posteRes] = await Promise.all([
      admin.from('appointments')
        .select('id, queue_arrived_at, queue_started_at, reprogrammer_jours, appel_suivant_le')
        .in('id', ids),
      // Documents à remettre : on ne renvoie QUE des compteurs. La secrétaire
      // doit savoir qu'il y a quelque chose à imprimer ; elle n'a pas à lire
      // le contenu d'une ordonnance pour ça.
      admin.from('prescriptions').select('appointment_id').in('appointment_id', ids),
      admin.from('certificates').select('appointment_id').in('appointment_id', ids),
      // Les mots échangés avec le médecin (v77). Pas de table, pas de mots :
      // l'agenda s'affiche quand même.
      admin.from('appointment_messages')
        .select('id, appointment_id, auteur, auteur_nom, contenu, created_at')
        .in('appointment_id', ids)
        .order('created_at', { ascending: true }),
      // Requête à part et non colonne ajoutée au select principal : sans la
      // v89, `poste_id` n'existe pas et c'est TOUT l'agenda de la secrétaire
      // qui tomberait pour une colonne d'affichage.
      admin.from('appointments').select('id, poste_id').in('id', ids),
    ])

    const file = new Map<string, Record<string, unknown>>()
    for (const r of (fileRes.data ?? []) as { id: string }[]) file.set(r.id, r)

    const compte = (lignes: { appointment_id?: string | null }[] | null) => {
      const m = new Map<string, number>()
      for (const l of lignes ?? []) {
        if (l.appointment_id) m.set(l.appointment_id, (m.get(l.appointment_id) ?? 0) + 1)
      }
      return m
    }
    const nbOrd = compte(ordRes.data as { appointment_id?: string | null }[] | null)
    const nbCert = compte(certRes.data as { appointment_id?: string | null }[] | null)

    const mots = new Map<string, unknown[]>()
    for (const m of (motsRes.data ?? []) as { appointment_id: string }[]) {
      const l = mots.get(m.appointment_id) ?? []
      l.push(m)
      mots.set(m.appointment_id, l)
    }

    const postes = new Map<string, string | null>()
    for (const r of (posteRes.data ?? []) as { id: string; poste_id: string | null }[]) {
      postes.set(r.id, r.poste_id)
    }

    appointments = appointments.map((a) => {
      const id = (a as { id: string }).id
      return {
        ...a,
        ...(file.get(id) ?? {}),
        poste_id: postes.get(id) ?? null,
        documents_a_remettre: (nbOrd.get(id) ?? 0) + (nbCert.get(id) ?? 0),
        mots: mots.get(id) ?? [],
      }
    })
  }

  // Les motifs, triés en mémoire plutôt qu'en SQL (voir la requête).
  // Si la v86 ou la v98 ne sont pas passées, la projection échoue sur une
  // colonne inconnue : on relit alors les motifs sous leur forme d'avant,
  // plutôt que de rendre un menu vide — une migration en retard ne doit pas
  // empêcher la secrétaire de poser un rendez-vous.
  type MotifCabinet = {
    id: string; name: string; duration_minutes: number | null; default_price: number | null
    categorie?: string | null; couleur?: string | null; rdv?: boolean | null; acte?: boolean | null
  }
  let motifs: MotifCabinet[] = (typesRes.data ?? []) as MotifCabinet[]
  if (typesRes.error && colonneAbsente(typesRes.error.code)) {
    const repli = await admin.from('consultation_types')
      .select('id, name, duration_minutes, default_price')
      .eq('doctor_id', ctx.doctor.id).eq('active', true)
      .order('created_at', { ascending: true }).order('name', { ascending: true })
    motifs = (repli.data ?? []) as MotifCabinet[]
  }

  return NextResponse.json({
    appointments,
    consultationTypes: ctx.confidential ? [] : motifs.filter(posableAuCabinet),
    defaultDuration: docRes.data?.appointment_duration ?? 30,
    workingHours: docRes.data?.working_hours ?? null,
    blocks: blocksRes.data ?? [],
    permissions: ctx.permissions,
    confidential: ctx.confidential,
    // Les fauteuils du cabinet. Vide = cabinet à un seul poste, et l'écran
    // n'en parle pas : une colonne unique n'apprend rien.
    postes: postesRes.data ?? [],
    // Pour signer les mots du médecin sur l'écran de la secrétaire.
    doctorName: ctx.doctor.name,
    // Qui regarde : le médecin y échange avec l'accueil, pas avec lui-même.
    role: ctx.role,
    ...(ctx.role === 'medecin' ? { doctorId: ctx.doctor.id } : {}),
  })
}

// POST — créer un RDV (permission « Gérer les rendez-vous »)
export async function POST(req: NextRequest) {
  const ctx = await getStaffContext()
  if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  if (!ctx.permissions.manage_appointments) {
    return NextResponse.json({ error: 'Le médecin ne vous a pas donné la permission de créer des RDV.' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))

  // ── Patient sans RDV (walk-in) : ajout direct à la file du jour ──
  if (body.walk_in === true) {
    const admin0 = createAdminClient()
    const doctorId0 = ctx.doctor.id
    let patientId0 = body.patient_id ? String(body.patient_id) : ''
    if (patientId0) {
      const { data: p } = await admin0.from('patients').select('id').eq('id', patientId0).eq('doctor_id', doctorId0).maybeSingle()
      if (!p) return NextResponse.json({ error: 'Patient introuvable' }, { status: 404 })
    } else {
      const f = sanitize(String(body.first_name ?? '')).substring(0, 100)
      const l = sanitize(String(body.last_name ?? '')).substring(0, 100)
      const ph = sanitize(String(body.phone ?? '')).substring(0, 20)
      if (!f || !l || !ph) return NextResponse.json({ error: 'Prénom, nom et téléphone requis' }, { status: 400 })
      if (!isValidPhoneMaroc(ph)) return NextResponse.json({ error: 'Numéro invalide' }, { status: 400 })
      const bd0 = /^\d{4}-\d{2}-\d{2}$/.test(String(body.birth_date ?? '')) ? String(body.birth_date) : null
      const { data: created, error: pErr } = await admin0.from('patients')
        .insert({ doctor_id: doctorId0, first_name: f, last_name: l, phone: formatPhoneMaroc(ph), birth_date: bd0, age: ageFromBirthDate(bd0) }).select('id').single()
      if (pErr || !created) return NextResponse.json({ error: 'Erreur création patient' }, { status: 500 })
      patientId0 = created.id
    }
    const { data: doc0 } = await admin0.from('doctors').select('appointment_duration, specialty, specialties').eq('id', doctorId0).single()
    const specs0 = (doc0?.specialties && doc0.specialties.length > 0) ? doc0.specialties : (doc0?.specialty ? [doc0.specialty] : [])
    const now0 = getNowInMaroc()
    const { data: appt0, error: aErr } = await admin0.from('appointments').insert({
      doctor_id: doctorId0, patient_id: patientId0,
      date: format(now0, 'yyyy-MM-dd'), time: format(now0, 'HH:mm'),
      status: 'confirmed', walk_in: true, queue_status: 'arrive', attendance: 'present',
      cancel_token: generateCancelToken(), specialty: specs0.length === 1 ? specs0[0] : null,
      duration_minutes: doc0?.appointment_duration ?? 30, consent_at: null,
    }).select('id, date, time, status, attendance, queue_status, urgent, amount_paid, amount_due, payment_method, quote_id, notes, duration_minutes, consultation_type_id, consultation_type:consultation_types(name, couleur), patient:patients(first_name, last_name, phone)').single()
    if (aErr || !appt0) return NextResponse.json({ error: 'Échec de l\'ajout à la file' }, { status: 500 })
    return NextResponse.json({ appointment: filtreConfidentiel(appt0, ctx.confidential) }, { status: 201 })
  }

  const first = sanitize(String(body.first_name ?? '')).substring(0, 100)
  const last = sanitize(String(body.last_name ?? '')).substring(0, 100)
  const phone = sanitize(String(body.phone ?? '')).substring(0, 20)
  const notes = body.notes ? sanitize(String(body.notes)).substring(0, 500) : null
  const date = String(body.date ?? '')
  const time = String(body.time ?? '')
  const typeId = body.consultation_type_id ? String(body.consultation_type_id) : null
  // Date de naissance : alimente d'emblée les modules pédiatriques (courbes, vaccins)
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.birth_date ?? '')) ? String(body.birth_date) : null

  // La secrétaire choisit soit une fiche existante (patient_id), soit elle en
  // crée une nouvelle. L'e-mail conditionne l'envoi du rappel automatique.
  const existingId = body.patient_id ? String(body.patient_id) : ''
  const email = body.email ? sanitize(String(body.email)).substring(0, 254) : null

  if (!date || !time) {
    return NextResponse.json({ error: 'Date et heure requises' }, { status: 400 })
  }
  if (!existingId) {
    if (!first || !last || !phone) {
      return NextResponse.json({ error: 'Champs requis manquants' }, { status: 400 })
    }
    if (!isValidPhoneMaroc(phone)) {
      return NextResponse.json({ error: 'Numéro de téléphone invalide (format marocain, ex : 0612345678)' }, { status: 400 })
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'E-mail invalide' }, { status: 400 })
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    return NextResponse.json({ error: 'Format de date ou heure invalide' }, { status: 400 })
  }
  // La secrétaire répond au téléphone : le jour même est autorisé, le passé non.
  const today = format(getNowInMaroc(), 'yyyy-MM-dd')
  if (date < today) {
    return NextResponse.json({ error: 'Impossible de créer un RDV dans le passé' }, { status: 400 })
  }

  const admin = createAdminClient()
  const doctorId = ctx.doctor.id

  // Durée : celle du motif choisi, sinon la durée standard du médecin
  const { data: doc } = await admin.from('doctors')
    .select('name, appointment_duration, specialty, specialties, working_hours').eq('id', doctorId).single()
  let duration = doc?.appointment_duration ?? 30
  if (typeId) {
    const { data: ctype } = await admin.from('consultation_types')
      .select('id, duration_minutes').eq('id', typeId).eq('doctor_id', doctorId).eq('active', true).maybeSingle()
    if (!ctype) return NextResponse.json({ error: 'Motif invalide' }, { status: 400 })
    if (ctype.duration_minutes) duration = ctype.duration_minutes
  }

  let patientId: string
  // Destinataire de la confirmation : renseigné selon la branche empruntée
  let patientEmail: string | null = email
  let patientName = `${first} ${last}`.trim()
  if (existingId) {
    // Fiche choisie dans la liste : on vérifie qu'elle appartient bien à CE
    // médecin, sinon la secrétaire pourrait rattacher un RDV au patient d'un
    // autre cabinet en devinant un identifiant.
    const { data: owned } = await admin.from('patients')
      .select('id, first_name, last_name, email').eq('id', existingId).eq('doctor_id', doctorId).maybeSingle()
    if (!owned) return NextResponse.json({ error: 'Patient introuvable' }, { status: 404 })
    patientId = owned.id
    patientEmail = owned.email ?? null
    patientName = `${owned.first_name ?? ''} ${owned.last_name ?? ''}`.trim()
  } else {
    // Dédoublonnage patient : téléphone + prénom + nom (même logique que la route principale)
    const formattedPhone = formatPhoneMaroc(phone)
    const { data: existing } = await admin.from('patients')
      .select('id').eq('doctor_id', doctorId).eq('phone', formattedPhone)
      .ilike('first_name', escapeLike(first)).ilike('last_name', escapeLike(last)).limit(1).maybeSingle()
    if (existing) {
      patientId = existing.id
      // Complète les champs que la fiche n'avait pas encore
      if (birthDate) await admin.from('patients').update({ birth_date: birthDate, age: ageFromBirthDate(birthDate) }).eq('id', patientId).is('birth_date', null)
      if (email) await admin.from('patients').update({ email }).eq('id', patientId).is('email', null)
      // Une adresse connue comme rebondie (v59) est remplacée par la nouvelle
      // saisie ; une adresse valide ne l'est jamais. Non bloquant : sans la
      // migration, la colonne n'existe pas et la prise de rendez-vous continue.
      if (email) {
        const { error: corrErr } = await admin.from('patients')
          .update({ email }).eq('id', patientId).not('email_bounced_at', 'is', null)
        if (corrErr) console.error('[cabinet] correction de l\'adresse rebondie impossible :', corrErr.message)
      }
    } else {
      const { data: created, error: pErr } = await admin.from('patients')
        .insert({ doctor_id: doctorId, first_name: first, last_name: last, phone: formattedPhone, email, birth_date: birthDate, age: ageFromBirthDate(birthDate) })
        .select('id').single()
      if (pErr || !created) return NextResponse.json({ error: 'Erreur création patient' }, { status: 500 })
      patientId = created.id
    }
  }

  // Spécialité : mono-spécialité → celle du médecin, sinon null (comme la route principale)
  const docSpecs = (doc?.specialties && doc.specialties.length > 0)
    ? doc.specialties : (doc?.specialty ? [doc.specialty] : [])
  const specialty = docSpecs.length === 1 ? docSpecs[0] : null

  // RDV récurrents : chaque occurrence est un vrai RDV, déplaçable/annulable
  // individuellement. Sans récurrence -> une seule date (comportement d'origine).
  const rec = body.recurrence as { freq?: string; count?: number } | undefined
  const freq = rec && ['weekly', 'biweekly', 'monthly'].includes(String(rec.freq)) ? String(rec.freq) : null
  const count = freq ? Math.min(26, Math.max(2, Math.floor(Number(rec?.count) || 0))) : 1
  const groupId = count > 1 ? randomUUID() : null

  const base = parseISO(date)
  const workingHours = (doc?.working_hours ?? {}) as Record<string, { enabled?: boolean } | undefined>
  const occurrences: string[] = []
  for (let k = 0; k < count; k++) {
    const d = freq === 'monthly' ? addMonths(base, k) : addDays(base, (freq === 'biweekly' ? 14 : 7) * k)
    // La 1re occurrence (le créneau choisi) est toujours tentée ; les suivantes
    // sont ignorées si le médecin ne travaille pas ce jour-là.
    if (k > 0 && workingHours[getDayKey(d)]?.enabled === false) continue
    occurrences.push(format(d, 'yyyy-MM-dd'))
  }

  // POSTE (v89) : la secrétaire PLACE un rendez-vous sur un fauteuil, elle ne
  // crée pas les fauteuils. L'identifiant est validé contre ceux du cabinet —
  // le client admin court-circuite la RLS, et un identifiant deviné poserait
  // un rendez-vous dans le fauteuil d'un confrère.
  let postePose: string | null = null
  if (body.poste_id) {
    const { data: poste } = await admin
      .from('cabinet_postes').select('id')
      .eq('id', String(body.poste_id)).eq('doctor_id', doctorId).eq('actif', true).maybeSingle()
    if (!poste) return NextResponse.json({ error: 'Poste introuvable' }, { status: 404 })
    postePose = poste.id
  }

  const created: Record<string, unknown>[] = []
  const skipped: string[] = []
  let hardError = false
  for (const ds of occurrences) {
    const { data: appt, error: e } = await admin.from('appointments')
      .insert({
        doctor_id: doctorId,
        patient_id: patientId,
        date: ds,
        time,
        status: 'confirmed',
        notes,
        cancel_token: generateCancelToken(),
        consultation_type_id: typeId,
        specialty,
        duration_minutes: duration,
        consent_at: null,
        recurrence_group_id: groupId,
        ...(postePose ? { poste_id: postePose } : {}),
      })
      .select('id, date, time, status, attendance, queue_status, urgent, amount_paid, amount_due, payment_method, quote_id, notes, duration_minutes, consultation_type_id, consultation_type:consultation_types(name, couleur), patient:patients(first_name, last_name, phone)').single()
    if (e || !appt) {
      // 23505 = même heure de départ ; 23P01 = chevauchement (contrainte d'exclusion)
      if (e?.code === '23505' || e?.code === '23P01') { skipped.push(ds); continue }
      hardError = true; continue
    }
    created.push(appt)
  }

  if (created.length === 0) {
    if (hardError) return NextResponse.json({ error: 'Erreur création RDV' }, { status: 500 })
    return NextResponse.json({ error: 'Ce créneau est déjà pris. Choisissez-en un autre.' }, { status: 409 })
  }

  // Confirmation au patient — comme pour une réservation en ligne, avec son
  // lien d'annulation. Une série récurrente ne déclenche qu'UN e-mail (celui
  // de la première séance) : en envoyer huit d'un coup serait du spam.
  const firstAppt = created[0] as { cancel_token?: string; date?: string; time?: string }
  if (patientEmail && firstAppt?.cancel_token) {
    await sendWithTimeout(sendAppointmentConfirmationToPatient({
      patientEmail,
      patientName,
      doctorName: doc?.name ?? '',
      specialty: specialty ?? doc?.specialty ?? '',
      date: String(firstAppt.date ?? ''),
      time: String(firstAppt.time ?? ''),
      cancelToken: firstAppt.cancel_token,
    }), 'confirmation patient (cabinet)')
  }

  return NextResponse.json({ appointment: filtreConfidentiel(created[0], ctx.confidential), created: created.length, skipped }, { status: 201 })
}

// PATCH — présence / paiement / annulation, selon les permissions
export async function PATCH(req: NextRequest) {
  const ctx = await getContexteAccueil(req)
  if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const id = String(body.id ?? '')
  if (!id) return NextResponse.json({ error: 'RDV manquant' }, { status: 400 })

  const admin = createAdminClient()
  // Le RDV doit appartenir au cabinet de la secrétaire
  const { data: apt } = await admin.from('appointments')
    .select('id, doctor_id, attendance, queue_status, amount_due, invoice_no, quote_id, consultation_type_id, date, time, status, duration_minutes, walk_in, cancel_token, patient:patients(first_name, last_name, email, phone)').eq('id', id).eq('doctor_id', ctx.doctor.id).maybeSingle()
  if (!apt) return NextResponse.json({ error: 'RDV introuvable' }, { status: 404 })

  const patch: Record<string, unknown> = {}

  // Pointage présence
  if ('attendance' in body) {
    if (!ctx.permissions.mark_attendance) return NextResponse.json({ error: 'Permission manquante (présences)' }, { status: 403 })
    const allowed = ['present', 'absent', 'late', null]
    if (!allowed.includes(body.attendance)) return NextResponse.json({ error: 'Valeur de présence invalide' }, { status: 400 })
    patch.attendance = body.attendance
  }

  // Consignes du médecin : la secrétaire les SOLDE, elle ne les crée pas.
  // Même permission que la salle d'attente — c'est le poste d'accueil qui
  // reprogramme et qui fait entrer. Seule la valeur `null` est acceptée : rien
  // ici ne doit permettre de s'auto-attribuer une consigne.
  if ('reprogrammer_jours' in body) {
    if (!ctx.permissions.mark_attendance) return NextResponse.json({ error: 'Permission manquante (accueil)' }, { status: 403 })
    if (body.reprogrammer_jours !== null) return NextResponse.json({ error: 'Seul le médecin fixe un délai de reprogrammation.' }, { status: 400 })
    patch.reprogrammer_jours = null
  }
  if ('appel_suivant_le' in body) {
    if (!ctx.permissions.mark_attendance) return NextResponse.json({ error: 'Permission manquante (accueil)' }, { status: 403 })
    if (body.appel_suivant_le !== null) return NextResponse.json({ error: 'Seul le médecin appelle le patient suivant.' }, { status: 400 })
    patch.appel_suivant_le = null
  }

  // Urgence : la secrétaire la coche en prenant l'appel. Rattaché à la
  // permission « agenda » et non à « salle d'attente » : c'est au téléphone
  // qu'on l'apprend, avant même que le patient soit là.
  if ('urgent' in body) {
    if (!ctx.permissions.manage_appointments) {
      return NextResponse.json({ error: 'Permission manquante (rendez-vous)' }, { status: 403 })
    }
    patch.urgent = body.urgent === true
  }

  // Salle d'attente : arrivé / en consultation / parti / adressé à l'hôpital
  if ('queue_status' in body) {
    if (!ctx.permissions.mark_attendance) return NextResponse.json({ error: 'Permission manquante (salle d\'attente)' }, { status: 403 })
    // « hopital » : le patient a été adressé aux urgences. C'est une SORTIE du
    // circuit, au même titre que « parti », mais elle ne dit pas la même
    // chose — et les statistiques ne doivent pas la compter comme une
    // consultation qui s'est terminée normalement.
    const allowed = ['arrive', 'en_consultation', 'parti', 'hopital', null]
    if (!allowed.includes(body.queue_status)) return NextResponse.json({ error: 'Statut de file invalide' }, { status: 400 })
    patch.queue_status = body.queue_status

    // Entrer dans la file PROUVE que le patient est venu : le bilan de présence
    // doit suivre, sinon un patient reçu n'est compté nulle part. Il l'était
    // seulement pour « arrivé » — cliquer directement « En consultation » ou
    // « Parti », ce qui arrive quand le médecin le prend tout de suite,
    // laissait la présence vide et le patient absent des statistiques.
    //
    // Mais on n'ÉCRASE PAS un « en retard » : il a été posé en connaissance de
    // cause, et c'est la seule trace que le patient est arrivé après l'heure.
    // Il disparaissait silencieusement au pointage d'arrivée, ce qui rendait
    // le compteur des retards structurellement proche de zéro.
    //
    // « Absent », en revanche, devient faux dès qu'il franchit la porte.
    //
    // LE RETARD SE CONSTATE TOUT SEUL. Il fallait le cocher à la main, c'est
    // dire le constater au moment précis où l'on accueille quelqu'un — donc
    // jamais, et le compteur des retards restait structurellement à zéro.
    // L'heure du rendez-vous et l'heure du pointage suffisent à le savoir.
    //
    // Seulement sur « arrivé » : c'est le seul pointage qui dit « il est là,
    // maintenant ». Cliquer « Parti » à 13 h sur un patient de 12 h reçu à
    // l'heure aurait inventé un retard d'une heure.
    if (body.queue_status && !('attendance' in body)) {
      const dejaNote = (apt as { attendance?: string | null }).attendance
      if (dejaNote == null || dejaNote === 'absent') {
        const enRetard = body.queue_status === 'arrive'
          && retardMinutes(apt as { date: string; time: string }, getNowInMaroc()) != null
        patch.attendance = enRetard ? 'late' : 'present'
      }
    }

    // Sortir de la file (« Réinitialiser ») efface aussi le bilan qu'elle
    // avait posé : garder « Présent » sur un patient retiré de la file est la
    // contradiction que le bouton prétend défaire.
    if (body.queue_status === null && !('attendance' in body)) {
      const dejaNote = (apt as { attendance?: string | null }).attendance
      if (dejaNote === 'present') patch.attendance = null
    }
  }

  // Encaissement
  if ('amount_paid' in body) {
    if (!ctx.permissions.payments) return NextResponse.json({ error: 'Permission manquante (encaissements)' }, { status: 403 })
    // Une seule source par encaissement (devis, v54) : un RDV rattaché à un
    // devis est réglé sur le devis. Encaisser ici en plus compterait la même
    // somme deux fois. Depuis la v55 la secrétaire peut avoir le droit
    // d'encaisser sur le devis : on l'y envoie plutôt que de la renvoyer au
    // médecin, mais on ne lui indique cet écran que si elle peut vraiment
    // l'ouvrir — un conseil qui mène à une porte fermée est pire que rien.
    if (apt.quote_id) {
      return NextResponse.json({
        error: ctx.permissions.quotes_payment && ctx.permissions.quotes_view
          ? 'Ce rendez-vous est réglé via le devis du patient : ouvrez sa fiche patient et saisissez le versement sur le devis.'
          : 'Ce rendez-vous est réglé via le devis du patient : le versement se saisit sur le devis, par le médecin.',
      }, { status: 409 })
    }
    if (body.amount_paid === null) {
      patch.amount_paid = null; patch.amount_due = null; patch.payment_method = null; patch.paid_at = null
    } else {
      const paid = Number(body.amount_paid)
      let due = body.amount_due != null ? Number(body.amount_due) : null
      // Sans le droit « Modifier le prix des actes », la secrétaire encaisse
      // au tarif officiel du médecin : on ignore un total dû envoyé par le client.
      if (!ctx.permissions.edit_prices) {
        let official = apt.amount_due ?? null
        if (official == null && apt.consultation_type_id) {
          const { data: ct } = await admin.from('consultation_types').select('default_price').eq('id', apt.consultation_type_id).maybeSingle()
          official = ct?.default_price ?? null
        }
        due = official
      }
      if (!Number.isFinite(paid) || paid < 0 || paid > 100000) return NextResponse.json({ error: 'Montant invalide' }, { status: 400 })
      if (due != null && (!Number.isFinite(due) || due < paid)) return NextResponse.json({ error: 'Le total dû doit être ≥ au montant payé' }, { status: 400 })
      const method = body.payment_method ? String(body.payment_method) : null
      if (method && !['especes', 'carte', 'cheque', 'virement'].includes(method)) return NextResponse.json({ error: 'Mode de règlement invalide' }, { status: 400 })
      patch.amount_paid = paid
      patch.amount_due = due
      patch.payment_method = method
      patch.paid_at = new Date().toISOString()
    }
  }

  // Annulation
  if (body.status === 'cancelled') {
    if (!ctx.permissions.manage_appointments) return NextResponse.json({ error: 'Permission manquante (gestion des RDV)' }, { status: 403 })
    if (apt.invoice_no) return NextResponse.json({ error: 'RDV facturé : demandez au médecin d\'émettre un avoir.' }, { status: 409 })
    patch.status = 'cancelled'
  }

  // Changer le motif (agenda du dentiste, 17 nov. 2026). Même règle que la
  // route médecin : un motif DU CABINET, et sa durée suit.
  if ('consultation_type_id' in body) {
    if (!ctx.permissions.manage_appointments) return NextResponse.json({ error: 'Permission manquante (gestion des RDV)' }, { status: 403 })
    if (body.consultation_type_id) {
      const { data: motif } = await admin.from('consultation_types').select('id, duration_minutes')
        .eq('id', String(body.consultation_type_id)).eq('doctor_id', ctx.doctor.id).eq('active', true).maybeSingle()
      if (!motif) return NextResponse.json({ error: 'Motif introuvable' }, { status: 404 })
      patch.consultation_type_id = motif.id
      if (motif.duration_minutes) patch.duration_minutes = motif.duration_minutes
    } else {
      patch.consultation_type_id = null
    }
  }

  // Déplacement (nouvelle date / heure)
  if ('date' in body || 'time' in body) {
    if (!ctx.permissions.manage_appointments) return NextResponse.json({ error: 'Permission manquante (gestion des RDV)' }, { status: 403 })
    const nd = String(body.date ?? ''), nt = String(body.time ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nd) || !/^\d{2}:\d{2}$/.test(nt)) return NextResponse.json({ error: 'Date ou heure invalide' }, { status: 400 })
    const today = format(getNowInMaroc(), 'yyyy-MM-dd')
    if (nd < today) return NextResponse.json({ error: 'Impossible de déplacer dans le passé' }, { status: 400 })
    patch.date = nd
    patch.time = nt
  }

  if (Object.keys(patch).length === 0) return NextResponse.json({ error: 'Aucune modification' }, { status: 400 })

  const { data: updated, error } = await admin.from('appointments')
    .update(patch).eq('id', id).eq('doctor_id', ctx.doctor.id).select('id, date, time, status, attendance, queue_status, urgent, amount_paid, amount_due, payment_method, quote_id, notes, duration_minutes, consultation_type_id, cancel_token, consultation_type:consultation_types(name, couleur), patient:patients(first_name, last_name, phone)').single()
  if (error) {
    if (error.code === '23505' || error.code === '23P01') {
      return NextResponse.json({
        error: 'consultation_type_id' in patch && !('date' in body || 'time' in body)
          ? 'Avec la durée de ce motif, le rendez-vous chevaucherait le suivant. Déplacez-le d’abord.'
          : 'Ce créneau chevauche un rendez-vous existant.',
      }, { status: 409 })
    }
    return NextResponse.json({ error: 'Échec de la mise à jour' }, { status: 500 })
  }
  if (!updated) return NextResponse.json({ error: 'Échec de la mise à jour' }, { status: 500 })

  // Déplacement : prévenir le patient, comme le fait la route médecin.
  const moved = ('date' in body || 'time' in body) && body.status !== 'cancelled'
  const pat = apt.patient as { first_name?: string; last_name?: string; email?: string } | null
  if (moved && pat?.email && (apt.date !== updated.date || apt.time !== updated.time)) {
    const { data: docInfo } = await admin.from('doctors').select('name, specialty').eq('id', ctx.doctor.id).single()
    await sendWithTimeout(sendRescheduleEmailToPatient({
      patientEmail: pat.email,
      patientName: `${pat.first_name ?? ''} ${pat.last_name ?? ''}`.trim(),
      doctorName: displayName(docInfo?.name ?? '', docInfo?.specialty),
      specialty: docInfo?.specialty ?? '',
      oldDate: formatDateShort(String(apt.date)),
      oldTime: String(apt.time),
      newDate: formatDateShort(String(updated.date)),
      newTime: String(updated.time),
      cancelToken: updated.cancel_token ?? undefined,
    }), 'déplacement patient (cabinet)')
  }

  // LISTE D'ATTENTE — déplacement par la secrétaire. `apt` a été lu AVANT
  // l'écriture : c'est l'ancien créneau, celui qui se libère. Même règle que
  // la route médecin (voir app/api/appointments/[id]).
  if (moved && updated.status !== 'cancelled'
      && (apt.date !== updated.date || String(apt.time).substring(0, 5) !== String(updated.time).substring(0, 5))) {
    await proposerCreneauLibere(creneauDuRdv('deplacement', apt))
  }

  // Annulation : prévenir le patient ET le médecin.
  //
  // Cette branche n'envoyait rien. Or dans un cabinet marocain, c'est la
  // secrétaire qui annule : le patient gardait son e-mail de confirmation, ne
  // recevait aucun rappel (le cron saute les annulés) et se présentait devant
  // une porte close. Les deux autres chemins d'annulation — route médecin et
  // lien reçu par e-mail — préviennent tous les deux depuis toujours.
  if (body.status === 'cancelled' && updated.status === 'cancelled') {
    const nomPatient = `${pat?.first_name ?? ''} ${pat?.last_name ?? ''}`.trim()
    const { data: docInfo } = await admin
      .from('doctors').select('name, email, specialty').eq('id', ctx.doctor.id).single()

    const envois: Promise<unknown>[] = []
    if (pat?.email) {
      envois.push(sendWithTimeout(sendCancellationEmailToPatient({
        patientEmail: pat.email,
        patientName: nomPatient,
        doctorName: displayName(docInfo?.name ?? '', docInfo?.specialty),
        specialty: docInfo?.specialty ?? '',
        date: String(apt.date),
        time: String(apt.time),
      }), 'annulation patient (cabinet)'))
    }
    // Le médecin est prévenu lui aussi : c'est son agenda qui change, et il
    // n'est pas forcément derrière l'épaule de sa secrétaire.
    if (docInfo?.email) {
      envois.push(sendWithTimeout(sendCancellationEmailToDoctor({
        doctorEmail: docInfo.email,
        doctorName: docInfo.name ?? '',
        patientName: nomPatient,
        patientPhone: (pat as { phone?: string } | null)?.phone ?? '',
        date: String(apt.date),
        time: String(apt.time),
      }), 'annulation médecin (cabinet)'))
    }
    // LISTE D'ATTENTE — annulation par la secrétaire : c'est le cas le plus
    // courant au Maroc (le patient appelle le cabinet). Uniquement si le
    // rendez-vous n'était pas déjà annulé avant cette requête, et après
    // l'écriture vérifiée (`updated.status === 'cancelled'` ci-dessus).
    if (apt.status !== 'cancelled') {
      envois.push(proposerCreneauLibere(creneauDuRdv('annulation', apt)))
    }
    await Promise.allSettled(envois)
  }

  // Le jeton d'annulation sert à composer l'e-mail ci-dessus ; il n'a rien à
  // faire dans la réponse — la route médecin prend le même soin.
  const { cancel_token: _jeton, ...sansJeton } = updated
  return NextResponse.json(filtreConfidentiel(sansJeton, ctx.confidential))
}
