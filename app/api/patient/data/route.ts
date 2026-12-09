// API droits patients (loi 09-08) : accès, rectification, effacement
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { getNowInMaroc } from '@/lib/utils'
import { format } from 'date-fns'
import { nettoyer } from '@/lib/export-patient'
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
// n'entrent pas dans le droit d'accès ; `nettoyer` les retire. Les fichiers eux-mêmes ne sont pas embarqués non plus — trop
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

  // ── TOUT LE DOSSIER (décision du 9 déc. 2026 : « l'export doit tout contenir »)
  //
  // Chaque table est lue en `*` et non par liste de colonnes : une colonne
  // renommée ou pas encore créée faisait échouer la lecture ENTIÈRE, et la
  // section arrivait vide chez le patient, en silence (c'est arrivé deux
  // fois). `*` ne casse pas ; ce qui ne doit pas sortir est retiré après,
  // par nom (voir `nettoyer`). Une section qui échoue quand même n'est plus
  // muette : elle est nommée dans `sections_indisponibles`.
  const indisponibles: string[] = []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Reponse = { data: any[] | null; error: { code?: string; message?: string } | null }
  async function lire(
    section: string, table: string, colonnes: string,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    filtre: (q: any) => any, repli?: string,
  ): Promise<any[]> {
    if (patientIds.length === 0) return []
    let r = await filtre(adminDb.from(table).select(colonnes)) as Reponse
    // Une jointure refusée (relation absente sur cette base) : on relit la
    // table seule plutôt que de perdre la section.
    if (r.error && repli) r = await filtre(adminDb.from(table).select(repli)) as Reponse
    if (r.error) {
      // Table absente : branche non installée sur cette base, rien à rendre.
      if (r.error.code === '42P01' || r.error.code === 'PGRST205') return []
      console.error(`[export patient] ${section} :`, r.error.code, r.error.message)
      indisponibles.push(section)
      return []
    }
    return nettoyer(r.data ?? [])
  }
  const duPatient = (tri: string, asc = false) => (q: any) => q.in('patient_id', patientIds).order(tri, { ascending: asc })

  const [
    rendezVous, ordonnances, certificats, notes, constantes, fichiers, rappels,
    schemaDentaire, histDentaire, devis, versements, forfaits, lesions, consentements,
    actes, produits, protocoles, seances, resultats, consultations, pathologies,
    vaccinations, endoscopies, parodonte, orthodontie, feuillesSoins, laboratoire,
    conversations, journal,
  ] = await Promise.all([
    lire('rendez-vous', 'appointments', '*, doctor:doctors(name, specialty)', duPatient('date'), '*'),
    // Droit d'accès : TOUTES les versions des ordonnances, avec leur statut (v107).
    lire('ordonnances', 'prescriptions', '*, doctor:doctors(name, specialty)', duPatient('created_at'), '*'),
    lire('certificats', 'certificates', '*, doctor:doctors(name, specialty)', duPatient('created_at'), '*'),
    lire('notes de consultation', 'consultation_notes', '*, doctor:doctors(name, specialty)', duPatient('created_at'), '*'),
    lire('constantes', 'vital_signs', '*', duPatient('measured_at')),
    // Inventaire des fichiers, pas les fichiers (trop lourds pour un JSON).
    lire('documents', 'patient_documents', '*', duPatient('created_at')),
    lire('rappels de suivi', 'recalls', '*', duPatient('due_date')),
    lire('schéma dentaire', 'dental_charts', '*', duPatient('updated_at')),
    lire('historique dentaire', 'tooth_history', '*', duPatient('created_at')),
    lire('devis', 'quotes', '*, items:quote_items(*), echeances:quote_installments(*)', duPatient('created_at'), '*, items:quote_items(*)'),
    lire('versements', 'quote_payments', '*', duPatient('paid_at')),
    lire('forfaits de séances', 'session_packages', '*, utilisations:session_package_uses(*)', duPatient('created_at'), '*'),
    lire('lésions suivies', 'lesions_cutanees', '*', duPatient('numero', true)),
    lire('consentements photo', 'consentements_photo', '*', duPatient('recueilli_le')),
    // Tous les actes : dentaires (v101) ET dermatologiques (v116). Le filtre
    // « type_acte non nul » d'avant ne rendait que les seconds.
    lire('actes', 'actes_patient', '*', duPatient('created_at')),
    lire('produits utilisés', 'acte_produits', '*', duPatient('created_at', true)),
    lire('protocoles de soins', 'protocoles_dermato', '*', duPatient('date_debut')),
    lire('séances des protocoles', 'seances_protocole', '*', duPatient('numero', true)),
    // Tous les résultats d'examens, toutes branches (et plus seulement la dermatologie).
    lire('résultats d’examens', 'resultats', '*', duPatient('created_at')),
    lire('consultations', 'consultations', '*, doctor:doctors(name, specialty)', duPatient('date_consultation'), '*'),
    lire('pathologies suivies', 'patient_pathologies', '*', duPatient('created_at')),
    lire('vaccinations', 'vaccinations', '*', duPatient('administre_le')),
    lire('endoscopies', 'endoscopies', '*', duPatient('date_examen')),
    lire('relevés parodontaux', 'perio_charts', '*', duPatient('charted_at')),
    lire('orthodontie', 'ortho_treatments', '*, visites:ortho_visits(*)', duPatient('created_at'), '*'),
    lire('feuilles de soins', 'care_sheets', '*, lignes:care_sheet_items(*)', duPatient('care_date'), '*'),
    lire('travaux de laboratoire', 'lab_works', '*', duPatient('created_at')),
    lire('conversations WhatsApp', 'whatsapp_conversations', '*, messages:whatsapp_messages(*)', duPatient('created_at'), '*'),
    // L'historique des modifications de son dossier (v106) : qui a changé
    // quoi, quand, et pourquoi.
    lire('journal des modifications', 'journal_medical', '*', duPatient('created_at')),
  ])

  // Les avoirs n'ont pas de colonne patient : ils se retrouvent par rendez-vous.
  const idsRdv = rendezVous.map((r: any) => r.id).filter(Boolean)
  const avoirs = idsRdv.length === 0 ? [] : await lire('avoirs', 'credit_notes', '*', (q: any) => q.in('appointment_id', idsRdv).order('created_at', { ascending: false }))

  // Les photographies sont des documents de catégorie « photo_clinique » :
  // elles ont leur propre section, on ne les répète pas dans les documents.
  const photos = fichiers.filter((d: any) => d.categorie === 'photo_clinique')
  const documents = fichiers.filter((d: any) => d.categorie !== 'photo_clinique')
  const actesDermato = actes.filter((a: any) => a.type_acte != null)
  const actesDentaires = actes.filter((a: any) => a.type_acte == null)

  return NextResponse.json({
    account: { email: user.email, created_at: user.created_at },
    patients: patients ?? [],
    appointments: rendezVous,
    consultations,
    ordonnances,
    certificats,
    notes_de_consultation: notes,
    constantes,
    pathologies_suivies: pathologies,
    vaccinations,
    documents,
    rappels_de_suivi: rappels,
    resultats_d_examens: resultats,
    endoscopies,
    schema_dentaire: schemaDentaire,
    historique_dentaire: histDentaire,
    actes_dentaires: actesDentaires,
    releves_parodontaux: parodonte,
    orthodontie,
    travaux_de_laboratoire: laboratoire,
    feuilles_de_soins: feuillesSoins,
    devis,
    versements,
    avoirs,
    forfaits_de_seances: forfaits,
    lesions_cutanees_suivies: lesions,
    consentements_photographie: consentements,
    photographies_cliniques: photos,
    actes_dermatologiques: actesDermato,
    produits_utilises_pendant_les_actes: produits,
    protocoles_de_soins: protocoles,
    seances_des_protocoles: seances,
    // Rétrocompatibilité : l'ancienne clé ne contenait que la dermatologie.
    biopsies_et_examens: resultats.filter((r: any) => r.branche === 'dermato'),
    conversations_whatsapp: conversations,
    journal_des_modifications: journal,
    sections_indisponibles: indisponibles,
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
