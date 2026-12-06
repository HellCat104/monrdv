// API : mise à jour et suppression d'un RDV
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { sendCancellationEmailToPatient, sendCancellationEmailToDoctor, sendRescheduleEmailToPatient, sendWithTimeout } from '@/lib/email'
import { displayName } from '@/lib/profession'
import { formatDateShort, getNowInMaroc } from '@/lib/utils'
import { retardMinutes } from '@/lib/file-attente'
import { proposerCreneauLibere, creneauDuRdv } from '@/lib/waitlist'

// PATCH /api/appointments/[id] — modifie le statut (confirm/cancel)
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const body = await req.json()
  const { status, date, time, doctor_notes, attendance, amount_paid, amount_due, payment_method } = body
  // `poste_id` (v89) : déplacer un rendez-vous d'un fauteuil à l'autre. `null`
  // est une valeur VOULUE — « remettre sans poste » — et doit donc se
  // distinguer de « champ non envoyé ».
  const posteFourni = body.poste_id !== undefined
  // Changer le MOTIF d'un rendez-vous déjà pris (agenda du dentiste,
  // 17 nov. 2026). `null` = « sans motif ».
  const motifFourni = body.consultation_type_id !== undefined

  if (!status && date === undefined && time === undefined
      && doctor_notes === undefined && attendance === undefined && !posteFourni && !motifFourni
      && amount_paid === undefined && amount_due === undefined && payment_method === undefined) {
    return NextResponse.json({ error: 'Paramètre manquant' }, { status: 400 })
  }

  // Un statut hors liste était accepté par la route, refusé par la contrainte
  // de la base, et l'échec remontait en « RDV introuvable » — un message qui
  // envoie chercher un rendez-vous manquant alors que c'est la VALEUR qui est
  // mauvaise. On le dit ici, où on le sait.
  //
  // Les trois seuls statuts d'un rendez-vous. Un rendez-vous « terminé » n'en
  // est pas un quatrième : la fin de séance se note par la PRÉSENCE
  // (`attendance`), parce qu'un rendez-vous honoré et un rendez-vous manqué
  // sont tous deux passés, et qu'un statut unique les confondrait.
  const STATUTS_RDV = ['pending', 'confirmed', 'cancelled']
  if (status !== undefined && !STATUTS_RDV.includes(String(status))) {
    return NextResponse.json({
      error: `Statut inconnu : « ${String(status)} ». Attendu : ${STATUTS_RDV.join(', ')}. Une séance terminée se note par la présence du patient.`,
    }, { status: 400 })
  }

  // Déplacement d'un RDV : formats validés ici, le chevauchement est bloqué par
  // la contrainte d'exclusion en base (remontée en 409 plus bas).
  if (date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return NextResponse.json({ error: 'Format de date invalide' }, { status: 400 })
  }
  if (time !== undefined && !/^\d{2}:\d{2}$/.test(String(time))) {
    return NextResponse.json({ error: 'Format d\'heure invalide' }, { status: 400 })
  }

  // Vérifie que le RDV appartient bien au médecin connecté
  const { data: doctor } = await supabase
    .from('doctors')
    .select('id, name, plan')
    .eq('email', user.email)
    .single()

  if (!doctor) return NextResponse.json({ error: 'Médecin introuvable' }, { status: 404 })

  // Encaisser est ouvert aux deux forfaits ; seuls les documents comptables
  // (facture, avoir) restent réservés au Cabinet complet.
  if ((amount_paid !== undefined || amount_due !== undefined || payment_method !== undefined)
      && !canAccess(doctor.plan, 'payments')) {
    return NextResponse.json({ error: 'Votre forfait ne permet pas l\'encaissement' }, { status: 403 })
  }

  // `doctor_notes` est une note clinique libre : elle relève du dossier
  // médical, pas de l'agenda. Le contrôle des montants ci-dessus ne la
  // couvrait pas.
  if (doctor_notes !== undefined && !canAccess(doctor.plan, 'records')) {
    return NextResponse.json(
      { error: 'Votre forfait ne permet pas les notes médicales' }, { status: 403 })
  }

  // Le poste est validé contre CEUX DU CABINET, jamais pris sur parole : un
  // identifiant deviné placerait un rendez-vous dans le fauteuil d'un confrère.
  if (posteFourni && body.poste_id) {
    const { data: poste } = await supabase
      .from('cabinet_postes').select('id')
      .eq('id', String(body.poste_id)).eq('doctor_id', doctor.id).eq('actif', true).maybeSingle()
    if (!poste) return NextResponse.json({ error: 'Poste introuvable' }, { status: 404 })
  }

  const updates: Record<string, unknown> = {}

  // Le motif est validé contre CEUX DU CABINET. Sa durée suit : un
  // « Traitement canalaire » d'une heure ne tient pas dans la demi-heure
  // d'une « Première consultation ». Si la nouvelle durée déborde sur le
  // rendez-vous suivant, la contrainte de non-chevauchement le refuse (409).
  if (motifFourni) {
    if (body.consultation_type_id) {
      const { data: motif } = await supabase
        .from('consultation_types').select('id, duration_minutes')
        .eq('id', String(body.consultation_type_id)).eq('doctor_id', doctor.id).eq('active', true).maybeSingle()
      if (!motif) return NextResponse.json({ error: 'Motif introuvable' }, { status: 404 })
      updates.consultation_type_id = motif.id
      if (motif.duration_minutes) updates.duration_minutes = motif.duration_minutes
    } else {
      updates.consultation_type_id = null
    }
  }
  if (posteFourni)         updates.poste_id     = body.poste_id ? String(body.poste_id) : null
  if (status)              updates.status       = status
  if (date)                updates.date         = date
  if (time)                updates.time         = time
  if (doctor_notes !== undefined) updates.doctor_notes = doctor_notes || null
  if (attendance !== undefined) {
    const allowedAtt = ['present', 'absent', 'late']
    if (attendance !== null && !allowedAtt.includes(attendance)) {
      return NextResponse.json({ error: 'Valeur de présence invalide' }, { status: 400 })
    }
    // Les MÊMES règles que le poste d'accueil (app/api/cabinet/appointments).
    // Le médecin passait par une route qui ne lisait pas la file : « Retirer
    // en retard » sortait le patient de la salle d'attente, « Marquer absent »
    // s'appliquait à un patient assis devant lui, et « Patient arrivé » ou
    // l'ouverture de la consultation effaçaient le retard noté par l'accueil
    // — voire ramenaient « en consultation » à « arrivé ».
    const { data: actuel } = await supabase
      .from('appointments').select('attendance, queue_status, date, time')
      .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
    if (!actuel) return NextResponse.json({ error: 'Rendez-vous introuvable' }, { status: 404 })
    const file = (actuel as { queue_status?: string | null }).queue_status ?? null
    const dejaNote = (actuel as { attendance?: string | null }).attendance ?? null

    if ((attendance === 'absent' || attendance === 'late') && file) {
      return NextResponse.json({ error: 'Ce patient est déjà passé par la salle d’attente : il ne peut plus être marqué absent ni en retard.' }, { status: 409 })
    }
    if (attendance === null && file && file !== 'arrive') {
      return NextResponse.json({ error: 'Ce patient a déjà été reçu : sa présence ne peut plus être effacée.' }, { status: 409 })
    }

    if (attendance === 'present') {
      if (!file) {
        // Il entre dans la file : comme à l'accueil, l'heure dit s'il est
        // en retard (et un retard déjà noté reste noté).
        updates.queue_status = 'arrive'
        const enRetard = dejaNote === 'late'
          || retardMinutes(actuel as { date: string; time: string }, getNowInMaroc()) != null
        updates.attendance = enRetard ? 'late' : 'present'
      } else {
        // Déjà dans la file : rien ne bouge, et surtout pas le retard.
        updates.attendance = dejaNote === 'late' ? 'late' : 'present'
      }
    } else {
      updates.attendance = attendance
      // « Réinitialiser » sur un patient qui attend le sort de la file.
      if (attendance === null && file === 'arrive') updates.queue_status = null
    }
  }
  // Paiement : montant encaissé (null = marquer comme non payé)
  if (amount_paid !== undefined) {
    const amount = amount_paid === null ? null : Number(amount_paid)
    if (amount !== null && (isNaN(amount) || amount < 0 || amount > 100000)) {
      return NextResponse.json({ error: 'Montant invalide' }, { status: 400 })
    }
    updates.amount_paid = amount
    updates.paid_at = amount !== null ? new Date().toISOString() : null
    // Le n° de facture séquentiel est attribué automatiquement par le trigger
    // assign_invoice_no() en base, dans la même transaction (sans trou).
  }
  // Montant total dû (pour les paiements partiels)
  if (amount_due !== undefined) {
    const due = amount_due === null ? null : Number(amount_due)
    if (due !== null && (isNaN(due) || due < 0 || due > 100000)) {
      return NextResponse.json({ error: 'Montant total invalide' }, { status: 400 })
    }
    updates.amount_due = due
  }
  // Mode de règlement
  if (payment_method !== undefined) {
    const allowed = ['especes', 'carte', 'cheque', 'virement']
    updates.payment_method = payment_method && allowed.includes(payment_method) ? payment_method : null
  }

  // ── Une seule source par encaissement (devis, migration v54) ──
  // Un RDV rattaché à un devis est réglé SUR le devis. Lui laisser en plus son
  // propre amount_paid ferait compter la même somme deux fois dans la caisse,
  // dans les factures et dans le chiffre d'affaires. Le verrou existe aussi en
  // base (trigger forbid_paid_amount_on_quoted_appointment) ; on l'intercepte
  // ici pour renvoyer une phrase lisible plutôt qu'une erreur PostgreSQL.
  if (updates.amount_paid != null) {
    const { data: lien } = await supabase
      .from('appointments').select('quote_id')
      .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
    if (lien?.quote_id) {
      return NextResponse.json({
        error: 'Ce rendez-vous est réglé via le devis : saisissez le versement sur le devis, dans le dossier du patient.',
      }, { status: 409 })
    }
  }

  // Cohérence comptable : le montant payé ne peut pas dépasser le montant dû.
  if (updates.amount_paid != null) {
    let effectiveDue: number | null
    if (amount_due !== undefined) {
      effectiveDue = updates.amount_due as number | null
    } else {
      const { data: cur } = await supabase
        .from('appointments').select('amount_due')
        .eq('id', params.id).eq('doctor_id', doctor.id).single()
      effectiveDue = (cur?.amount_due as number | null) ?? null
    }
    if (effectiveDue != null && (updates.amount_paid as number) > effectiveDue) {
      return NextResponse.json({ error: 'Le montant payé dépasse le montant dû' }, { status: 400 })
    }
  }

  // Liste d'attente : le créneau AVANT l'écriture est relu par la lecture des
  // verrous comptables ci-dessous. Si l'annulation passe, c'est lui qui se
  // libère et qu'on proposera aux patients inscrits (lib/waitlist.ts). `status`
  // sert à ne pas relancer d'offre sur un rendez-vous déjà annulé.
  let avantAnnulation: {
    id: string; doctor_id: string; date: string; time: string; status: string
    duration_minutes: number | null; walk_in: boolean | null
  } | null = null

  // ── Verrous comptables (mêmes règles que la route secrétaire) ──
  // Un acte facturé ne peut plus être annulé ni « dépayé » : la piste comptable
  // doit rester intacte, la correction passe par un avoir.
  if (status === 'cancelled' || updates.amount_paid === null) {
    const { data: cur } = await supabase
      .from('appointments').select('id, doctor_id, invoice_no, status, date, time, duration_minutes, walk_in')
      .eq('id', params.id).eq('doctor_id', doctor.id).single()
    if (status === 'cancelled') avantAnnulation = cur ?? null
    if (cur?.invoice_no) {
      return NextResponse.json({
        error: status === 'cancelled'
          ? `Ce rendez-vous est facturé (${cur.invoice_no}) : émettez un avoir au lieu de l'annuler.`
          : `Cet acte est facturé (${cur.invoice_no}) : émettez un avoir au lieu d'annuler le paiement.`,
      }, { status: 409 })
    }
  }

  // Déplacement : on relit l'ancien créneau avant l'écriture, pour pouvoir le
  // rappeler au patient (« ancien » barré / « nouveau » mis en avant).
  const isReschedule = (date !== undefined || time !== undefined) && status !== 'cancelled'
  let previous: {
    id: string; doctor_id: string; date: string; time: string
    duration_minutes: number | null; walk_in: boolean | null
  } | null = null
  if (isReschedule) {
    const { data: prev } = await supabase.from('appointments')
      .select('id, doctor_id, date, time, duration_minutes, walk_in').eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
    previous = prev ?? null
  }

  const { data: appointment, error } = await supabase
    .from('appointments')
    .update(updates)
    .eq('id', params.id)
    .eq('doctor_id', doctor.id)
    .select('*, patient:patients(*)')
    .single()

  if (error || !appointment) {
    // 23505 / 23P01 : le nouveau créneau (reprogrammation) entre en collision
    // avec un RDV existant — index unique ou contrainte d'exclusion.
    if (error?.code === '23505' || error?.code === '23P01') {
      return NextResponse.json({
        error: updates.consultation_type_id !== undefined && !isReschedule
          ? 'Avec la durée de ce motif, le rendez-vous chevaucherait le suivant. Déplacez-le d’abord.'
          : updates.poste_id !== undefined && !isReschedule
          ? 'Ce poste est déjà occupé à cette heure'
          : 'Ce créneau chevauche un rendez-vous existant',
      }, { status: 409 })
    }
    // 42703 : la v89 n'est pas passée. Le reste de la modification — statut,
    // présence, encaissement — doit aboutir quand même : un agenda ne se
    // bloque pas pour un champ que la base ne connaît pas encore.
    if (error?.code === '42703' && updates.poste_id !== undefined) {
      delete updates.poste_id
      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: 'Les postes attendent une migration de la base (v89).' }, { status: 503 })
      }
      const repli = await supabase.from('appointments').update(updates)
        .eq('id', params.id).eq('doctor_id', doctor.id).select('*, patient:patients(*)').single()
      // Même forme de réponse que le chemin normal : l'appelant ne doit pas
      // avoir à deviner qu'il a emprunté un repli.
      if (repli.data) return NextResponse.json(repli.data)
    }
    return NextResponse.json({ error: 'RDV introuvable' }, { status: 404 })
  }

  // Email de déplacement — seulement si le créneau a réellement bougé
  if (isReschedule && previous && appointment.patient?.email
      && (previous.date !== appointment.date || previous.time !== appointment.time)) {
    const { data: docInfo } = await supabase.from('doctors').select('specialty').eq('id', doctor.id).single()
    await sendWithTimeout(sendRescheduleEmailToPatient({
      patientEmail: appointment.patient.email,
      patientName: `${appointment.patient.first_name} ${appointment.patient.last_name}`.trim(),
      doctorName: displayName(doctor.name, docInfo?.specialty),
      specialty: docInfo?.specialty ?? '',
      oldDate: formatDateShort(previous.date),
      oldTime: previous.time,
      newDate: formatDateShort(appointment.date),
      newTime: appointment.time,
      cancelToken: appointment.cancel_token ?? undefined,
    }), 'déplacement patient')
  }

  // LISTE D'ATTENTE — déplacement. L'ancien créneau est libre : c'est une place
  // comme une autre pour les patients qui attendent. Si le nouveau créneau
  // chevauche l'ancien (10 h → 10 h 15), le contrôle de disponibilité de
  // proposerCreneauLibere le voit occupé et ne propose rien.
  if (isReschedule && previous
      && (previous.date !== appointment.date || String(previous.time).substring(0, 5) !== String(appointment.time).substring(0, 5))) {
    await proposerCreneauLibere(creneauDuRdv('deplacement', previous))
  }

  // LISTE D'ATTENTE — annulation par le médecin. Seulement APRÈS l'écriture
  // vérifiée (`appointment` non nul, statut relu en base) et seulement si le
  // rendez-vous n'était pas déjà annulé : sinon la place était libre avant
  // cette requête et son offre est déjà partie. Lancée tout de suite, attendue
  // plus bas : elle court en même temps que les e-mails d'annulation.
  const offreListeAttente =
    status === 'cancelled' && appointment.status === 'cancelled'
      && avantAnnulation && avantAnnulation.status !== 'cancelled'
      ? proposerCreneauLibere(creneauDuRdv('annulation', avantAnnulation))
      : null

  // Emails d'annulation si le statut devient "cancelled"
  if (status === 'cancelled' && appointment.patient) {
    const patientName = `${appointment.patient.first_name} ${appointment.patient.last_name}`
    const { data: doctorFull } = await supabase.from('doctors').select('email, specialty').eq('id', doctor.id).single()

    // AWAIT obligatoire en serverless (sinon tués avant l'envoi)
    const emailTasks: Promise<unknown>[] = []

    if (appointment.patient.email) {
      emailTasks.push(
        sendCancellationEmailToPatient({
          patientEmail: appointment.patient.email,
          patientName,
          doctorName: doctor.name,
          specialty: doctorFull?.specialty ?? '',
          date: appointment.date,
          time: appointment.time,
        }).catch((err) => console.error('[Email] annulation patient:', err))
      )
    }

    if (doctorFull?.email) {
      emailTasks.push(
        sendCancellationEmailToDoctor({
          doctorEmail: doctorFull.email,
          doctorName: doctor.name,
          patientName,
          patientPhone: appointment.patient.phone,
          date: appointment.date,
          time: appointment.time,
        }).catch((err) => console.error('[Email] annulation médecin:', err))
      )
    }

    await Promise.allSettled(emailTasks)
  }

  // L'offre de liste d'attente, lancée plus haut en parallèle des e-mails.
  // proposerCreneauLibere ne lève jamais : l'annulation, déjà enregistrée, ne
  // peut pas être rapportée en échec à cause d'elle.
  if (offreListeAttente) await offreListeAttente

  return NextResponse.json(appointment)
}

// DELETE /api/appointments/[id]
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const { data: doctor } = await supabase
    .from('doctors')
    .select('id')
    .eq('email', user.email)
    .single()

  if (!doctor) return NextResponse.json({ error: 'Médecin introuvable' }, { status: 404 })

  // `.select()` renvoie la ligne supprimée : c'est à la fois la preuve que la
  // suppression a touché quelque chose et le créneau qui vient de se libérer.
  const { data: supprimes, error } = await supabase
    .from('appointments')
    .delete()
    .eq('id', params.id)
    .eq('doctor_id', doctor.id)
    .select('id, doctor_id, date, time, status, duration_minutes, walk_in')

  if (error) {
    // Le trigger protect_invoiced_appointments bloque la suppression d'un acte
    // déjà facturé : on renvoie un message clair plutôt qu'un 500 générique.
    if (error.message?.includes('facturé')) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    return NextResponse.json({ error: "Erreur serveur interne" }, { status: 500 })
  }
  if (!supprimes || supprimes.length === 0) {
    return NextResponse.json({ error: 'RDV introuvable' }, { status: 404 })
  }

  // LISTE D'ATTENTE — suppression. Aucun écran n'appelle cette méthode
  // aujourd'hui ; si l'un s'y branche demain, la place libérée ne sera pas
  // perdue pour autant. L'inscription du rendez-vous est partie avec lui
  // (ON DELETE CASCADE).
  const supprime = supprimes[0]
  if (supprime.status !== 'cancelled') {
    await proposerCreneauLibere(creneauDuRdv('suppression', supprime))
  }

  return NextResponse.json({ success: true })
}
