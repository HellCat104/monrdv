// API droits patients (loi 09-08) : accès, rectification, effacement
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getNowInMaroc } from '@/lib/utils'
import { format } from 'date-fns'
import {
  proposerCreneauLibere, creneauDuRdv, effacerInscriptionsDesPatients, type CreneauLibere,
} from '@/lib/waitlist'

// GET — Droit d'accès : retourne toutes les données du patient
//
// L'export ne contenait que l'identité de base et les rendez-vous. L'écran
// promet pourtant « toutes les données que MonRDV détient sur vous », et la
// politique de confidentialité « l'ensemble des données vous concernant » —
// alors que « Mon dossier » affiche au même patient ses ordonnances, ses
// constantes et ses vaccins. Un export qui montre moins que l'application
// elle-même ne tient pas la promesse d'un droit d'accès.
//
// Ce qui reste volontairement dehors : `appointments.doctor_notes`, les notes
// personnelles du praticien. Elles ne sont pas destinées au dossier et
// n'entrent pas dans le droit d'accès ; la projection ci-dessous ne les
// demande pas. Les fichiers eux-mêmes ne sont pas embarqués non plus — trop
// lourds pour un JSON — mais leur inventaire l'est, pour que le patient sache
// ce qui existe et puisse le réclamer.
export async function GET() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const adminDb = createAdminClient()

  // Fiche complète : l'identité étendue et le contenu médical saisi par le
  // cabinet font partie des données personnelles du patient.
  //
  // CETTE LISTE EST À TENIR À JOUR. Énumérer les colonnes protège des fuites
  // involontaires, mais elle se périme en silence : cinq colonnes ajoutées
  // depuis — l'anamnèse structurée et sa date, les étiquettes de pathologie,
  // les antécédents familiaux, les données d'organisme — n'étaient pas
  // remises au patient qui demandait son dossier. Toute colonne ajoutée à
  // `patients` doit arriver ici le même jour.
  const colonnesFiche = `id, first_name, last_name, phone, email, is_child, created_at,
             birth_date, age, sex, blood_group, cin, mutuelle, address, notes,
             allergies, chronic_conditions, current_treatments, surgeries,
             vaccines, vaccinations, milestones, gestational_age_weeks,
             parent1_name, parent2_name, parent1_phone, parent2_phone,
             anamnese, anamnese_maj, conditions, family_history, insurer_data`
  // Dermatologie (v112). Tant que la migration n'est pas passée, demander
  // ces colonnes ferait échouer TOUTE la lecture — et le patient recevrait un
  // dossier vide. On les demande, et on se replie sans elles si la base ne
  // les connaît pas encore.
  const colonnesDermato = ', phototype, antecedents_dermato, traitements_anterieurs'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Lecture = { data: any[] | null; error: { code?: string } | null }
  let lecture: Lecture = await adminDb.from('patients').select(colonnesFiche + colonnesDermato).eq('user_id', user.id) as unknown as Lecture
  if (lecture.error && (lecture.error.code === '42703' || lecture.error.code === 'PGRST204')) {
    lecture = await adminDb.from('patients').select(colonnesFiche).eq('user_id', user.id) as unknown as Lecture
  }
  const patients = lecture.data

  const patientIds = (patients ?? []).map((p: any) => p.id)

  const vide = { data: [] as any[] }
  const [
    aptRes, presRes, certRes, notesRes, vitalsRes, docsRes, recallsRes,
    dentRes, histRes, devisRes, versRes, packsRes, lesionsRes, consentRes, photosRes,
    actesDermRes, produitsRes, protocolesRes, seancesRes, examensDermRes,
  ] = patientIds.length === 0
    ? [vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide, vide]
    : await Promise.all([
      adminDb.from('appointments')
        .select('id, date, time, status, notes, created_at, doctor:doctors(name, specialty)')
        .in('patient_id', patientIds).order('date', { ascending: false }),
      adminDb.from('prescriptions')
        // Droit d'accès : TOUTES les versions, avec leur statut (v107).
        .select('id, content, created_at, statut, version, motif_correction, finalisee_le, annulee_le, motif_annulation, doctor:doctors(name, specialty)')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      adminDb.from('certificates')
        .select('id, type, title, motif, content, created_at, doctor:doctors(name, specialty)')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      adminDb.from('consultation_notes')
        .select('id, note, signed_at, created_at, doctor:doctors(name, specialty)')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      adminDb.from('vital_signs')
        .select('id, measured_at, values, created_at')
        .in('patient_id', patientIds).order('measured_at', { ascending: false }),
      // Inventaire des fichiers, pas les fichiers : nom, type, date.
      //
      // `file_size` a longtemps été demandé ici alors que la colonne n'existait
      // pas : la requête échouait à chaque appel et, le résultat étant lu en
      // `docsRes.data ?? []`, l'inventaire des documents arrivait VIDE chez le
      // patient, en silence. La colonne existe depuis la v62 (2026-10-01) ;
      // la taille est donc de nouveau rendue. Une colonne retirée de la base
      // reproduirait la panne : toute modification de cette projection doit
      // s'accompagner d'une migration.
      adminDb.from('patient_documents')
        .select('id, file_name, file_type, file_size, created_at, dents, type_image, date_examen')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      adminDb.from('recalls')
        .select('id, due_date, reason, status, sent_at, created_at')
        .in('patient_id', patientIds).order('due_date', { ascending: false }),
      adminDb.from('dental_charts').select('patient_id, teeth, updated_at').in('patient_id', patientIds),
      adminDb.from('tooth_history')
        .select('id, tooth, states_before, states_after, note, created_at')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      adminDb.from('quotes')
        .select('id, label, status, notes, created_at, items:quote_items(tooth, label, unit_price, quantity, done, done_at)')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      adminDb.from('quote_payments')
        .select('id, amount, payment_method, paid_at, invoice_no, note')
        .in('patient_id', patientIds).order('paid_at', { ascending: false }),
      adminDb.from('session_packages')
        .select('id, label, total_sessions, used_sessions, amount, status, created_at')
        .in('patient_id', patientIds).order('created_at', { ascending: false }),
      // Dermatologie (v114). Requêtes à part : sans la migration, elles
      // échouent seules et rendent une liste vide, sans emporter le reste.
      adminDb.from('lesions_cutanees')
        .select('numero, vue, zone, type, description, taille, decouverte_le, statut, retiree_le, motif_retrait, created_at')
        .in('patient_id', patientIds).order('numero', { ascending: true }),
      adminDb.from('consentements_photo')
        .select('mode, portee, recueilli_le, note, retire_le, motif_retrait, created_at')
        .in('patient_id', patientIds).order('recueilli_le', { ascending: false }),
      // Les photographies : leur description, pas les images (comme les
      // documents, l'inventaire seul part dans l'export).
      adminDb.from('patient_documents')
        .select('id, date_examen, vue, zone, legende, mesure, created_at')
        .in('patient_id', patientIds).eq('categorie', 'photo_clinique').order('date_examen', { ascending: false }),
      // Actes et protocoles dermatologiques (v116). Requêtes à part, comme
      // ci-dessus : sans la migration, une liste vide et rien d'autre.
      adminDb.from('actes_patient')
        .select('id, date_acte, libelle, type_acte, categorie_acte, indication, localisation, description, compte_rendu, prix, statut, motif_annulation, created_at')
        .in('patient_id', patientIds).not('type_acte', 'is', null).order('date_acte', { ascending: false }),
      adminDb.from('acte_produits')
        .select('acte_id, nom, lot, peremption, quantite, unite, retire_le, motif_retrait, created_at')
        .in('patient_id', patientIds).order('created_at', { ascending: true }),
      adminDb.from('protocoles_dermato')
        .select('id, intitule, type_acte, categorie_acte, indication, localisation, frequence_jours, date_debut, prix_convenu, observations, statut, motif_arret, created_at')
        .in('patient_id', patientIds).order('date_debut', { ascending: false }),
      adminDb.from('seances_protocole')
        .select('protocole_id, numero, date_prevue, statut, acte_id, realisee_le, observation, motif_annulation')
        .in('patient_id', patientIds).order('numero', { ascending: true }),
      // Biopsies et examens dermatologiques (v117). Sans la migration, une liste vide.
      adminDb.from('resultats')
        .select('id, type_resultat, libelle, statut, indication, laboratoire_nom, prescrit_le, preleve_le, envoye_le, attendu_le, recu_le, examine_le, resultat, conclusion_medecin, decision, suivi_complementaire, suivi_fait_le, acte_id, lesion_id, document_id, annule_le, motif_annulation, notes, created_at')
        .in('patient_id', patientIds).eq('branche', 'dermato').order('created_at', { ascending: false }),
    ])

  return NextResponse.json({
    account: { email: user.email, created_at: user.created_at },
    patients: patients ?? [],
    appointments: aptRes.data ?? [],
    ordonnances: presRes.data ?? [],
    certificats: certRes.data ?? [],
    notes_de_consultation: notesRes.data ?? [],
    constantes: vitalsRes.data ?? [],
    documents: docsRes.data ?? [],
    rappels_de_suivi: recallsRes.data ?? [],
    schema_dentaire: dentRes.data ?? [],
    historique_dentaire: histRes.data ?? [],
    devis: devisRes.data ?? [],
    versements: versRes.data ?? [],
    forfaits_de_seances: packsRes.data ?? [],
    lesions_cutanees_suivies: lesionsRes.data ?? [],
    consentements_photographie: consentRes.data ?? [],
    photographies_cliniques: photosRes.data ?? [],
    actes_dermatologiques: actesDermRes.data ?? [],
    produits_utilises_pendant_les_actes: produitsRes.data ?? [],
    protocoles_de_soins: protocolesRes.data ?? [],
    seances_des_protocoles: seancesRes.data ?? [],
    biopsies_et_examens: examensDermRes.data ?? [],
  })
}

// PATCH — Droit de rectification : modifier téléphone ou email
export async function PATCH(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const body = await req.json()
  const { phone, email } = body

  // Validation format
  const phoneRegex = /^\+?[\d\s\-().]{7,20}$/
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  if (phone && !phoneRegex.test(String(phone).trim())) {
    return NextResponse.json({ error: 'Format de téléphone invalide' }, { status: 400 })
  }
  if (email && !emailRegex.test(String(email).trim())) {
    return NextResponse.json({ error: 'Format d\'email invalide' }, { status: 400 })
  }

  const adminDb = createAdminClient()

  const updates: Record<string, string> = {}
  if (phone) updates.phone = String(phone).trim().substring(0, 20)
  if (email) updates.email = String(email).trim().substring(0, 254)

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: 'Aucune donnée à mettre à jour' }, { status: 400 })
  }

  await adminDb
    .from('patients')
    .update(updates)
    .eq('user_id', user.id)

  return NextResponse.json({ success: true })
}

// DELETE — Droit à l'effacement : supprime le compte et les données
export async function DELETE() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const adminDb = createAdminClient()

  // Récupère les IDs patients
  const { data: patients } = await adminDb
    .from('patients')
    .select('id')
    .eq('user_id', user.id)

  const patientIds = (patients ?? []).map((p: any) => p.id)

  // Créneaux libérés par l'effacement, proposés à la liste d'attente en fin de
  // requête (voir plus bas).
  const liberes: CreneauLibere[] = []

  // Annule les RDV futurs
  if (patientIds.length > 0) {
    // Jour calendaire MAROCAIN : `new Date().toISOString()` donnait le jour UTC,
    // décalé d'un jour entre minuit et 1 h du matin à Casablanca.
    const today = format(getNowInMaroc(), 'yyyy-MM-dd')
    // `.select()` : les lignes réellement annulées — preuve que l'écriture a
    // porté, et liste exacte des créneaux libérés. Cette annulation est la
    // PREMIÈRE écriture de l'effacement : si elle échoue, on s'arrête ici, rien
    // n'est encore détruit et le patient peut réessayer. Continuer aurait laissé
    // des rendez-vous futurs réservés au nom d'un « Supprimé », places bloquées.
    const { data: annules, error: errAnnulation } = await adminDb
      .from('appointments')
      .update({ status: 'cancelled' })
      .in('patient_id', patientIds)
      .gte('date', today)
      .neq('status', 'cancelled')
      .select('id, doctor_id, date, time, duration_minutes, walk_in')
    if (errAnnulation) {
      console.error('[effacement] annulation des rendez-vous futurs :', errAnnulation.message)
      return NextResponse.json({ error: 'La suppression n\'a pas pu aboutir. Réessayez.' }, { status: 500 })
    }
    for (const r of annules ?? []) liberes.push(creneauDuRdv('annulation', r))

    // Liste d'attente : les inscriptions (et leurs offres, par cascade) sont
    // SUPPRIMÉES, pas seulement fermées — une ligne fermée dirait encore
    // « cette personne attendait une place chez ce médecin ». Un échec est
    // journalisé par la fonction ; il ne bloque pas l'effacement : l'adresse
    // e-mail est retirée de la fiche juste en dessous, aucune offre ne pourrait
    // donc plus partir vers cette personne.
    await effacerInscriptionsDesPatients(patientIds)

    // Anonymise les données patient (ne supprime pas les RDV passés pour le médecin).
    // Efface aussi tout le dossier médical enrichi (loi 09-08 : suppression réelle
    // des données personnelles à la demande de la personne concernée).
    //
    // ── CE QUI SURVIVAIT À UNE DEMANDE D'EFFACEMENT ────────────────────────
    //
    // La liste s'arrêtait à trois champs médicaux. Tout le reste restait en
    // base sous le nom « Supprimé » : le NUMÉRO DE CIN, la date de naissance,
    // l'adresse, le sexe, le groupe sanguin, les chirurgies, les antécédents
    // familiaux, l'anamnèse structurée, les coordonnées des parents. Avec un
    // numéro de carte d'identité nationale et une date de naissance, la
    // personne était ré-identifiable immédiatement : l'anonymisation n'en
    // était pas une.
    //
    // Les colonnes NOT NULL reprennent leur valeur par défaut plutôt que NULL,
    // qui serait refusé par la base — et un refus silencieux ici laisserait
    // tout en place.
    const { error: errAnonymisation } = await adminDb
      .from('patients')
      .update({
        first_name: 'Supprimé', last_name: '', phone: '', email: null, user_id: null,
        // Identité
        age: null, birth_date: null, sex: null, cin: null, address: null,
        blood_group: null, mutuelle: null, gestational_age_weeks: null,
        family_id: null,
        parent1_name: null, parent2_name: null, parent1_phone: null, parent2_phone: null,
        email_bounced_at: null, email_bounce_reason: null,
        // Dossier médical porté par la fiche elle-même
        notes: null,
        allergies: null, chronic_conditions: null, current_treatments: null,
        surgeries: null, family_history: null, vaccinations: null,
        anamnese: null, anamnese_maj: null,
        milestones: {}, vaccines: {}, conditions: [], insurer_data: {},
        // Marqueur d'effacement (v91). Il est posé AVANT la purge : c'est lui
        // qui autorise la suppression de l'historique dentaire, journal
        // append-only qui refuse toute autre main. Sans la migration, la
        // colonne n'existe pas et l'écriture échouerait pour tout le reste :
        // elle part donc dans une seconde écriture, juste après.
      })
      .in('id', patientIds)
    // L'erreur n'était pas regardée : l'anonymisation pouvait échouer pendant
    // que la suite détruisait le dossier, et la réponse annonçait un succès.
    // On ne s'arrête pas pour autant — les rendez-vous futurs sont déjà
    // annulés — mais la trace existe, et le patient n'est pas trompé.
    if (errAnonymisation) {
      console.error('[effacement] anonymisation de la fiche :', errAnonymisation.message)
      return NextResponse.json({
        error: 'La suppression n\'a pas pu aboutir entièrement. Contactez le cabinet.',
      }, { status: 500 })
    }

    // Le marqueur, à part : sans la v91 la colonne n'existe pas, et la
    // joindre à l'écriture ci-dessus aurait fait échouer TOUTE
    // l'anonymisation pour un champ qui n'en est pas une.
    const { error: errMarqueur } = await adminDb
      .from('patients').update({ efface_le: new Date().toISOString() }).in('id', patientIds)
    const marqueurPose = !errMarqueur
    if (errMarqueur) {
      console.warn('[effacement] marqueur efface_le absent (migration v91 non passée) :', errMarqueur.message)
    }

    // Le terrain dermatologique (v112), à part pour la même raison : sans la
    // migration, ces colonnes n'existent pas et rien n'est à effacer. Avec
    // elle, un échec ici laisserait des données de santé : on le signale.
    const { error: errDermato } = await adminDb.from('patients')
      .update({ phototype: null, antecedents_dermato: null, traitements_anterieurs: null })
      .in('id', patientIds)
    if (errDermato && errDermato.code !== '42703' && errDermato.code !== 'PGRST204') {
      console.error('[effacement] terrain dermatologique :', errDermato.message)
      return NextResponse.json({
        error: 'La suppression n\'a pas pu aboutir entièrement. Contactez le cabinet.',
      }, { status: 500 })
    }

    // ── LA PURGE DU DOSSIER MÉDICAL ───────────────────────────────────────
    //
    // Le principe est celui que ce fichier applique déjà : LE MÉDICAL PART,
    // LE COMPTABLE RESTE. Les devis, leurs versements, les factures et les
    // rendez-vous passés appartiennent à la comptabilité du cabinet et
    // survivent, rattachés à une fiche devenue anonyme. Tout ce qui décrit un
    // corps s'en va.
    //
    // Une table ABSENTE n'est pas une erreur : toutes les migrations ne sont
    // pas passées sur toutes les bases, et une branche non installée ne doit
    // pas faire échouer l'effacement d'un patient. Un échec RÉEL, lui, est
    // retenu et annoncé : mieux vaut dire « contactez le cabinet » que
    // promettre une suppression qui n'a pas eu lieu.
    const tablesMedicales = [
      'consultations',         // la consultation structurée (toutes branches)
      'dental_charts',         // l'odontogramme
      'tooth_history',         // son journal — n'ouvre que sur `efface_le` (v91)
      'perio_charts',          // les relevés parodontaux
      'ortho_treatments',      // l'orthodontie (ses visites partent en cascade)
      'patient_pathologies',   // les pathologies suivies
      'vaccinations',          // le calendrier vaccinal
      'endoscopies',           // les examens endoscopiques
      'resultats',             // les résultats d'examens
      'certificates',          // les certificats — le patient en a sa copie
      'care_sheets',           // les feuilles de soins (leurs actes en cascade)
      'lab_works',             // les travaux de prothèse ; la DÉPENSE reste
      'whatsapp_conversations',// les échanges (leurs messages en cascade)
      'acte_produits',         // les produits tracés des actes dermatologiques (v116)
      'seances_protocole',     // les séances des protocoles (v116)
      'protocoles_dermato',    // les protocoles dermatologiques (v116) — avant les actes
      'actes_patient',         // le registre des actes dentaires (v101) — oublié jusqu'ici
      'lesions_cutanees',      // la cartographie dermatologique (v114)
      'consentements_photo',   // les consentements à la photographie (v114)
    ]
    const echecs: string[] = []
    for (const table of tablesMedicales) {
      const { error } = await adminDb.from(table).delete().in('patient_id', patientIds)
      if (!error) continue
      // 42P01 / PGRST205 : la table n'existe pas sur cette base.
      if (error.code === '42P01' || error.code === 'PGRST205') continue
      console.error(`[effacement] purge de ${table} impossible :`, error.message)
      echecs.push(table)
    }
    if (echecs.length > 0) {
      return NextResponse.json({
        error: marqueurPose
          ? 'Une partie du dossier médical n\'a pas pu être supprimée. Contactez le cabinet.'
          : 'Une partie du dossier médical n\'a pas pu être supprimée (migration v91 en attente). Contactez le cabinet.',
      }, { status: 500 })
    }

    // Efface tout le dossier médical rattaché (loi 09-08 : suppression réelle)
    await adminDb.from('consultation_notes').delete().in('patient_id', patientIds)
    await adminDb.from('prescriptions').delete().in('patient_id', patientIds)
    await adminDb.from('vital_signs').delete().in('patient_id', patientIds)
    await adminDb.from('recalls').delete().in('patient_id', patientIds)

    // Documents : supprime les fichiers du stockage PUIS les lignes en base
    // Les photographies cliniques (v114) ont aussi une vignette : elle part
    // avec l'image. Sans la migration, la colonne n'existe pas : on relit
    // sans elle plutôt que de laisser les fichiers derrière soi.
    const avecVignettes = await adminDb
      .from('patient_documents')
      .select('file_path, miniature_path')
      .in('patient_id', patientIds)
    let docs: { file_path: string; miniature_path?: string | null }[] | null = avecVignettes.data
    if (avecVignettes.error && (avecVignettes.error.code === '42703' || avecVignettes.error.code === 'PGRST204')) {
      docs = (await adminDb.from('patient_documents').select('file_path').in('patient_id', patientIds)).data
    }
    const paths = (docs ?? []).flatMap((d: { file_path: string; miniature_path?: string | null }) => [d.file_path, d.miniature_path ?? null])
      .filter((p): p is string => !!p)
    if (paths.length > 0) {
      await adminDb.storage.from('patient-documents').remove(paths)
    }
    await adminDb.from('patient_documents').delete().in('patient_id', patientIds)

    // Le journal des modifications (v106) EN DERNIER : l'anonymisation
    // ci-dessus y a laissé une trace des valeurs effacées (allergies,
    // antécédents…) ; la garder viderait l'effacement de son sens. Le verrou
    // du journal ne cède que sur une fiche marquée `efface_le` : sans la v91,
    // la suppression est refusée et on le signale.
    const { error: errJournal } = await adminDb.from('journal_medical').delete().in('patient_id', patientIds)
    if (errJournal && errJournal.code !== '42P01' && errJournal.code !== 'PGRST205') {
      console.error('[effacement] journal médical non purgé :', errJournal.code)
    }
  }

  // Supprime le compte auth
  await adminDb.auth.admin.deleteUser(user.id)

  // LISTE D'ATTENTE — chaque rendez-vous futur annulé ci-dessus libère une
  // place. Proposées en dernier : le compte est déjà effacé, et un incident ici
  // ne peut plus rien empêcher. proposerCreneauLibere écarte d'elle-même les
  // créneaux déjà passés (rendez-vous de ce matin) et ne lève jamais.
  await Promise.allSettled(liberes.map((c) => proposerCreneauLibere(c)))

  return NextResponse.json({ success: true })
}
