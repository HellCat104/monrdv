// Écran « consultation en cours » : dossier à gauche, note + constantes au centre,
// actions (ordonnance / certificat / encaisser / facture) à droite. Un seul écran.
import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { allVitalDefs, resolveEnabledVitals, isPsychiatricDoctor, VITALS_DENTISTE, type VitalDef } from '@/types'
import { canAccess } from '@/lib/plan'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import { isDentalDoctor } from '@/lib/dental'
import { risquesActifs, aVerifier, anamneseRemplie, anamneseAncienne } from '@/lib/anamnese'
import { isGeneralDoctor, isGastroDoctor, isDermatoDoctor, specialitesDu } from '@/types'
import { brancheSpecialite, avecIndicateursDeSpecialite } from '@/lib/specialites'
import { preparerUn } from '@/lib/preparation-serveur'
import { getNowInMaroc } from '@/lib/utils'
import { format } from 'date-fns'
import ConsultationClient from './ConsultationClient'
import { chargerEspaceDentaire } from '@/lib/espace-dentaire-serveur'

export const dynamic = 'force-dynamic'

export default async function ConsultationPage({ params }: { params: { id: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors')
    .select('id, name, enabled_vitals, specialty, specialties, custom_vitals, plan, inpe')
    .eq('email', user.email)
    .single()
  if (!doctor) notFound()
  // L'écran consultation est réservé au forfait Cabinet complet
  if (!canAccess(doctor.plan, 'consultation')) redirect('/appointments')

  const { data: apt } = await supabase
    .from('appointments')
    .select('id, date, time, queue_status, attendance, amount_paid, amount_due, payment_method, invoice_no, quote_id, consultation_type:consultation_types(id, name, default_price), patient:patients(id, first_name, last_name, age, birth_date, blood_group, phone, cin, mutuelle, allergies, chronic_conditions, surgeries, current_treatments, vaccinations)')
    .eq('id', params.id)
    .eq('doctor_id', doctor.id)
    .single()
  if (!apt || !apt.patient) notFound()

  const patient = Array.isArray(apt.patient) ? apt.patient[0] : apt.patient
  const consultationType = Array.isArray(apt.consultation_type) ? apt.consultation_type[0] : apt.consultation_type

  // Données médicales pour le panneau gauche
  const [notesRes, presRes, vitalsRes, thisAptPresRes, thisAptCertRes, thisAptNoteRes] = await Promise.all([
    supabase.from('consultation_notes').select('id, note, created_at, appointment_id').eq('patient_id', patient.id).order('created_at', { ascending: false }).limit(5),
    supabase.from('prescriptions').select('id, content, created_at').eq('patient_id', patient.id).order('created_at', { ascending: false }).limit(3),
    supabase.from('vital_signs').select('id, values, measured_at').eq('patient_id', patient.id).order('measured_at', { ascending: false }).limit(3),
    // Ordonnances rédigées PENDANT cette consultation (ce RDV)
    supabase.from('prescriptions').select('id, content, created_at').eq('appointment_id', apt.id).order('created_at', { ascending: true }),
    // Certificats établis PENDANT cette consultation. Ils étaient enregistrés
    // avec le rendez-vous depuis toujours, mais rien ne les affichait : on
    // créait un arrêt de travail et l'écran restait identique, sans moyen de
    // le relire ni de le réimprimer sans sortir de la consultation.
    supabase.from('certificates').select('id, title, motif, created_at').eq('appointment_id', apt.id).order('created_at', { ascending: true }),
    // Note de CE rdv, cherchée directement par appointment_id (et non parmi les 5
    // dernières notes du patient : un chronique en cumule plus, on créait un doublon).
    supabase.from('consultation_notes').select('id, note, signed_at').eq('appointment_id', apt.id).order('created_at', { ascending: true }).limit(1).maybeSingle(),
  ])

  const existingNote = thisAptNoteRes.data ?? null

  // ── Le résumé et la porte vers la consultation structurée ────────────────
  //
  // Les branches qui ont une consultation structurée ont chacune sa route : on
  // ne devine pas, on associe. Une spécialité absente de cette liste garde la
  // note libre, et aucun bouton ne promet un écran qui n'existe pas.
  const specialites = specialitesDu(doctor)
  //
  // On emporte l'adresse de CET écran : une fois sa consultation écrite, le
  // praticien est encore au milieu de sa séance — il lui reste à encaisser et
  // à clôturer. Sans ce retour, il atterrissait sur un compte rendu
  // imprimable sans aucun chemin pour revenir.
  const retourIci = `&back=${encodeURIComponent(`/consultation/${apt.id}`)}`
  const estDentiste = isDentalDoctor(specialites)
  const lienStructuree =
    // La dermatologie EN PREMIER : un médecin à la fois dermatologue et
    // généraliste travaille dans l'interface de dermatologie (choix du 7 déc.
    // 2026). Avant la phase 3, il n'avait que la note libre.
    isDermatoDoctor(specialites) ? `/dermato/consultation/${patient.id}?apt=${apt.id}${retourIci}`
    // Les branches de spécialité (14 déc. 2026) passent avant le généraliste,
    // pour la même raison que la dermatologie.
    : brancheSpecialite(specialites) ? `/specialite/consultation/${patient.id}?apt=${apt.id}${retourIci}`
    : isGeneralDoctor(specialites) ? `/generaliste/consultation/${patient.id}?apt=${apt.id}${retourIci}`
    : isGastroDoctor(specialites) ? `/gastro/consultation/${patient.id}?apt=${apt.id}${retourIci}`
    // Le dentiste avait sa consultation structurée (motif, examen, diagnostic,
    // actes, matériaux, dents), mais seulement depuis le dossier et sans lien
    // avec la séance : depuis le fauteuil, rien n'y menait.
    : estDentiste ? `/dentaire/consultation/${patient.id}?apt=${apt.id}${retourIci}`
    : null
  // Généraliste seulement, même raison que dans le dossier : les règles du
  // moteur sont celles de la médecine générale. Les autres branches gardent
  // leur panneau d'identité, inchangé.
  const preparation = isGeneralDoctor(specialites)
    ? await preparerUn(supabase, doctor.id, patient.id as string, format(getNowInMaroc(), 'yyyy-MM-dd'))
    : null

  // Feuille de soins : les lignes arrivent pré-remplies avec les actes du plan
  // de traitement marqués « réalisés » AUJOURD'HUI. À défaut, l'acte du jour
  // est la consultation elle-même. Le praticien relit au lieu de ressaisir.
  // Le jour AU MAROC : toISOString() donne le jour UTC, qui n'est pas le même
  // après 23 h l'heure d'été.
  const aujourdhui = format(getNowInMaroc(), 'yyyy-MM-dd')
  const { data: devisPatient } = await supabase
    .from('quotes')
    .select('items:quote_items(tooth, label, unit_price, quantity, done, done_at)')
    .eq('doctor_id', doctor.id)
    .eq('patient_id', patient.id)
  const actesDuJour = (devisPatient ?? [])
    .flatMap((q) => (q.items ?? []) as { tooth: string | null; label: string; unit_price: number; quantity: number; done: boolean; done_at: string | null }[])
    .filter((it) => it.done && (it.done_at ?? '').slice(0, 10) === aujourdhui)
    .map((it) => ({ tooth: it.tooth, label: it.label, amount: Number(it.unit_price) * (it.quantity || 1) }))

  const suggestionsFeuille = actesDuJour.length > 0
    ? actesDuJour
    : [{
        tooth: null,
        label: consultationType?.name ?? 'Consultation',
        amount: Number(apt.amount_due ?? consultationType?.default_price ?? 0),
      }]

  // Colonnes de la v76, lues À PART du rendez-vous : les mettre dans le select
  // principal ferait tomber TOUT l'écran de consultation tant que la migration
  // n'est pas passée. Règle de la maison — une fonctionnalité sans sa migration
  // se désactive, elle ne casse rien.
  const { data: v76Row, error: v76Err } = await supabase
    .from('appointments')
    .select('reprogrammer_jours')
    .eq('id', apt.id)
    .maybeSingle()
  const v76 = !colonneAbsente(v76Err?.code)
  const reprogrammerJours = (v76Row as { reprogrammer_jours?: number | null } | null)?.reprogrammer_jours ?? null

  // Le prochain rendez-vous DÉJÀ donné à ce patient.
  //
  // Le bandeau de confirmation n'existait que dans la mémoire de l'écran :
  // sortir faire un certificat et revenir le faisait disparaître, et le bouton
  // « Prochain rendez-vous » réapparaissait comme si rien n'avait été fait.
  // Un praticien distrait pouvait en donner un second. On relit donc.
  const { data: suivants } = await supabase
    .from('appointments')
    .select('date, time')
    .eq('patient_id', patient.id)
    .eq('doctor_id', doctor.id)
    .neq('id', apt.id)
    .neq('status', 'cancelled')
    .gte('date', aujourdhui)
    .order('date', { ascending: true })
    .order('time', { ascending: true })
    .limit(5)
  // Un rendez-vous du matin alors qu'on consulte l'après-midi n'est pas « le
  // prochain » : on ne garde que ce qui vient APRÈS celui-ci.
  const prochainRdv = (suivants ?? []).find(
    (r) => r.date > apt.date || (r.date === apt.date && String(r.time) > String(apt.time)),
  ) ?? null

  // Les mots échangés avec l'accueil au sujet de ce rendez-vous (v77). Lus à
  // part, comme le reste : pas de table, pas de fil, mais l'écran s'affiche.
  const { data: motsRows, error: motsErr } = await supabase
    .from('appointment_messages')
    .select('id, auteur, auteur_nom, contenu, created_at')
    .eq('appointment_id', apt.id)
    .order('created_at', { ascending: true })
  const v77 = !tableAbsente(motsErr?.code)

  // L'anamnèse (v87), lue à part comme le reste : une colonne de plus dans le
  // select du rendez-vous ferait tomber tout l'écran tant que la migration
  // n'est pas passée.
  const { data: anam } = await supabase
    .from('patients').select('anamnese, anamnese_maj')
    .eq('id', patient.id).maybeSingle()

  // ── DENTISTE : la synthèse avant consultation, et le rendez-vous du jour
  // pour la barre des modes. Lue ici, côté serveur, pour qu'elle s'affiche
  // avec l'écran.
  const espaceDentaire = estDentiste
    ? await chargerEspaceDentaire(
        supabase, doctor.id,
        { id: patient.id as string, allergies: patient.allergies as string | null, current_treatments: patient.current_treatments as string | null },
        risquesActifs({ anamnese: anam?.anamnese, allergies: patient.allergies }).map((r) => r.titre),
        aujourdhui,
      )
    : null

  const vitalDefsAll = avecIndicateursDeSpecialite(allVitalDefs((doctor.custom_vitals as VitalDef[] | null) ?? []), specialites)
  // Chez le dentiste, la carte « Constantes » s'affiche toujours : sans
  // réglage (ou avec une liste vide), il reçoit ses constantes par défaut —
  // tension, pouls, glycémie, douleur — celles qu'on vérifie avant d'anesthésier.
  const choisies = resolveEnabledVitals(doctor.enabled_vitals, doctor.specialty)
  const enabled = estDentiste && choisies.length === 0 ? VITALS_DENTISTE : choisies
  const vitalDefs = vitalDefsAll.filter((v) => enabled.includes(v.key))

  return (
    <ConsultationClient
      doctorId={doctor.id}
      appointmentId={apt.id}
      appointmentDate={apt.date}
      appointmentPaid={apt.amount_paid != null}
      regleSurDevis={(apt as { quote_id?: string | null }).quote_id != null}
      amountPaid={apt.amount_paid ?? null}
      amountDue={apt.amount_due ?? null}
      // Même priorité que l'agenda : le montant déjà fixé sur le RDV prime sur le
      // tarif du motif — sinon le « Total dû » pré-rempli diffère selon l'écran.
      defaultPrice={apt.amount_due ?? consultationType?.default_price ?? null}
      patient={patient}
      recentNotes={notesRes.data ?? []}
      recentPrescriptions={presRes.data ?? []}
      consultationPrescriptions={thisAptPresRes.data ?? []}
      recentVitals={vitalsRes.data ?? []}
      consultationCertificates={thisAptCertRes.data ?? []}
      consultationTypeId={consultationType?.id ?? null}
      motifNom={consultationType?.name ?? null}
      queueStatus={(apt as { queue_status?: string | null }).queue_status ?? null}
      attendanceActuelle={(apt as { attendance?: string | null }).attendance ?? null}
      reprogrammerJours={reprogrammerJours}
      v76={v76}
      prochainRdv={prochainRdv}
      mots={motsRows ?? []}
      v77={v77}
      doctorName={doctor.name}
      existingNoteId={existingNote?.id ?? null}
      existingNote={existingNote?.note ?? ''}
      noteSigned={!!existingNote?.signed_at}
      vitalDefs={vitalDefs}
      vitalDefsAll={vitalDefsAll}
      isPsy={isPsychiatricDoctor([doctor.specialty, ...((doctor.specialties as string[] | null) ?? [])])}
      // Dentistes : le schéma dentaire se modifie PENDANT la consultation, pas
      // seulement depuis la fiche patient. Pas de test sur le forfait ici — cet
      // écran est déjà réservé au Cabinet complet par le canAccess ci-dessus.
      isDental={isDentalDoctor([doctor.specialty, ...((doctor.specialties as string[] | null) ?? [])])}
      // Feuille de soins : affichée seulement si le patient a une couverture —
      // sans organisme, il n'y a rien à faire rembourser, et la carte
      // encombrerait l'écran de consultation pour rien.
      mutuelle={(patient.mutuelle as string | null) ?? null}
      suggestionsFeuille={suggestionsFeuille}
      // L'INPE du praticien. Sans lui, la feuille de soins établie au fauteuil
      // alertait sur un INPE manquant qui était en réalité renseigné : l'écran
      // de consultation ne le lisait simplement pas.
      doctorInpe={doctor.inpe ?? null}
      // Ce qui doit se voir pendant que le patient est AU FAUTEUIL. La fiche
      // patient porte la même bannière, mais on n'y est pas à ce moment-là.
      // Le résumé du dossier : antécédents, traitement en cours, dernières
      // constantes avec leur écart, et ce qui mérite un regard aujourd'hui.
      // Calculé ici — cinq lectures depuis le navigateur auraient retardé
      // l'ouverture de l'écran sur lequel le patient attend.
      preparation={preparation}
      // Vers la consultation structurée de la branche, quand il y en a une.
      // Le rendez-vous est passé en paramètre : c'est lui qui rattache la
      // consultation à la séance et évite de ressaisir qui, quand, pourquoi.
      lienConsultationStructuree={lienStructuree}
      syntheseDentaire={espaceDentaire?.synthese ?? null}
      alertes={{
        risques: risquesActifs({ anamnese: anam?.anamnese, allergies: patient.allergies }),
        verifier: aVerifier(anam?.anamnese),
        remplie: anamneseRemplie(anam?.anamnese),
        ancienne: anamneseAncienne(anam?.anamnese_maj),
        maj: anam?.anamnese_maj ?? null,
      }}
    />
  )
}
