// Consultation structurée — BRANCHES DE SPÉCIALITÉ (chantier du 14 déc. 2026).
//
// La page du généraliste, à trois différences près :
//   - les rubriques et les trames viennent de la configuration de la
//     spécialité (lib/specialite-*.ts) ;
//   - pas de « résumé avant de commencer » : ses règles sont celles de la
//     médecine générale (tension haute deux fois, vaccins…), et ce qu'un
//     spécialiste doit voir d'abord est déjà dans la carte « Suivi » du
//     dossier ;
//   - pas d'arrêt de travail en rubrique : il s'établit, s'il y a lieu,
//     depuis « Certificat ou arrêt ».
// Le reste — le dossier autour du formulaire, la reprise par rendez-vous, le
// compte rendu figé une fois validé — est identique, et pour les mêmes
// raisons (voir app/generaliste/consultation/[patientId]/page.tsx).
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { VITAL_DEFS, specialitesDu, RECALL_OUVERTS } from '@/types'
import { formatDateFr, formatDateShort, getNowInMaroc, ageFromBirthDate } from '@/lib/utils'
import { format } from 'date-fns'
import ConsultationStructuree from '@/components/consultation/ConsultationStructuree'
import DossierDeConsultation, { type DonneesDossier } from '@/components/consultation/DossierDeConsultation'
import { brancheSpecialite, avecIndicateursDeSpecialite, serie, arrondir, lignesConsultation, avecUnite, ligneCotes, ligneFraction, type Mesure, type FaitSuivi } from '@/lib/specialites'
import { lireSansRetires } from '@/lib/motifs-dossier'

/** D'où l'on vient. Une adresse du site, jamais une URL externe : un `back`
 *  venu de la barre d'adresse ne doit pas pouvoir servir de tremplin. */
function retourSur(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export const dynamic = 'force-dynamic'

export default async function PageConsultationSpecialite({
  params, searchParams,
}: {
  params: { patientId: string }
  searchParams: { apt?: string; id?: string; back?: string }
}) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select('id, name, plan, specialty, specialties')
    .eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  const branche = brancheSpecialite(specialitesDu(doctor))
  if (!branche) redirect('/appointments')

  const { data: patient } = await supabase
    .from('patients')
    .select('id, first_name, last_name, age, birth_date, sex, cin, phone, email, address, mutuelle, blood_group, allergies, chronic_conditions, surgeries, current_treatments, family_history')
    .eq('id', params.patientId).eq('doctor_id', doctor.id).single()
  if (!patient) notFound()

  let aptId: string | null = null
  if (searchParams.apt) {
    const { data: apt } = await supabase.from('appointments').select('id')
      .eq('id', searchParams.apt).eq('doctor_id', doctor.id).eq('patient_id', patient.id).maybeSingle()
    aptId = apt?.id ?? null
  }

  // La consultation qu'on reprend.
  //
  // Par son identifiant quand on l'a — on vient de la liste du dossier. Sinon
  // par le RENDEZ-VOUS : le praticien qui écrit, retourne encaisser, puis
  // rouvre « Consultation » repartait d'une page blanche et laissait deux
  // consultations du même jour dans le dossier.
  let existant = null
  if (searchParams.id) {
    const { data } = await supabase.from('consultations').select('*')
      .eq('id', searchParams.id).eq('doctor_id', doctor.id).eq('patient_id', patient.id).maybeSingle()
    existant = data
  } else if (aptId) {
    const { data } = await supabase.from('consultations').select('*')
      .eq('appointment_id', aptId).eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    existant = data
  }
  // Validée, elle ne se modifie plus : on montre le compte rendu, en gardant
  // le chemin du retour s'il y en a un.
  if (existant && existant.statut === 'validee') {
    const suite = searchParams.back ? `?back=${encodeURIComponent(searchParams.back)}` : ''
    redirect(`/specialite/consultation/cr/${existant.id}${suite}`)
  }

  const aujourdhui = format(getNowInMaroc(), 'yyyy-MM-dd')

  // Tout le dossier en une fois. Les colonnes de v72 (`conditions`) et v87
  // (`anamnese_maj`) sont lues À PART : sur une base pas à jour, leur absence
  // viderait sinon toute la fiche patient.
  const [recentes, urgence, cst, rappels, consultations, documents, vaccins, ordonnances] = await Promise.all([
    supabase.from('patients').select('conditions, anamnese_maj').eq('id', patient.id).eq('doctor_id', doctor.id).maybeSingle(),
    // Encore à part, et pas avec les précédentes : la v97 peut être passée
    // sans la v72, ou l'inverse. Groupées, l'absence d'une colonne viderait
    // l'autre.
    supabase.from('patients').select('emergency_contact, emergency_phone').eq('id', patient.id).eq('doctor_id', doctor.id).maybeSingle(),
    supabase.from('vital_signs').select('values, measured_at')
      .eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      // Assez de prises pour retrouver la dernière valeur de chaque chiffre
      // (un LDL d'il y a quatre mois, une TSH annuelle).
      .order('measured_at', { ascending: false }).limit(60),
    supabase.from('recalls').select('id, due_date, reason')
      .eq('doctor_id', doctor.id).eq('patient_id', patient.id).in('status', RECALL_OUVERTS)
      .order('due_date', { ascending: true }),
    supabase.from('consultations').select('id, date_consultation, motif, diagnostic, statut')
      .eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      .order('date_consultation', { ascending: false }).limit(15),
    lireSansRetires((f) => {
      let q = supabase.from('patient_documents').select('id, file_name, file_path, categorie, created_at')
        .eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      if (f) q = q.is('archive_le', null)
      return q.order('created_at', { ascending: false }).limit(20)
    }),
    supabase.from('vaccinations').select('id, libelle, administre_le, rappel_le')
      .eq('patient_id', patient.id).order('administre_le', { ascending: false }),
    supabase.from('prescriptions').select('id, content, created_at')
      .eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      .order('created_at', { ascending: false }).limit(3),
  ])

  // Dernières constantes, proposées et non imposées : le médecin les corrige
  // s'il remesure. Chez le généraliste c'est la TENSION qui compte le plus —
  // on affiche donc l'écart avec la prise précédente pour elle aussi, pas
  // seulement pour le poids.
  // Les CHIFFRES DE LA SPÉCIALITÉ, chacun à sa dernière valeur connue — pas
  // seulement ceux de la dernière prise : un LDL du bilan d'août compte encore
  // en décembre. Daté s'il n'est pas d'aujourd'hui, avec l'écart à la valeur
  // précédente (un report, jamais une interprétation). Virgule décimale.
  const mesures = (cst.data ?? []) as unknown as Mesure[]
  // Ce que la spécialité ajoute en tête des constantes : les fiches qui
  // datent la consultation (« Grossesse en cours : 26 SA + 0 j… », « Traitement
  // de fond : … depuis 10 mois ») et le dernier résultat de chaque score
  // (« DAS28 : 4,71 — Activité modérée »). Lu à part : sans la table (v121),
  // la consultation s'ouvre quand même.
  const typesSuivi = [...branche.fiches.filter((f) => f.dansConsultation).map((f) => `fiche:${f.cle}`), ...((branche.scores ?? []).length ? ['score'] : []), ...(branche.typesConsultation ?? [])]
  let lignesFiches: string[] = []
  if (typesSuivi.length > 0) {
    const { data: faitsSuivi } = await supabase.from('suivi_specialite')
      .select('id, type, fait_le, donnees, created_at, annule_le')
      .eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      .in('type', typesSuivi)
    lignesFiches = lignesConsultation(branche, (faitsSuivi ?? []) as FaitSuivi[], aujourdhui,
      { age: ageFromBirthDate(patient.birth_date) ?? patient.age ?? null, sexe: patient.sex ?? null })
  }

  // Les mesures à deux côtés (œil, oreille) s'écrivent en une ligne ; le côté
  // gauche n'a pas de ligne à lui.
  // De même la tension : « Tension : 118/74 mmHg », pas deux lignes
  // « systolique » puis « diastolique » — sauf si elles n'ont jamais été
  // saisies ensemble.
  const couple = (i: { avec?: string }) => branche.indicateurs.find((x) => x.key === i.avec)
  const fractions = new Map(branche.indicateurs
    .filter((i) => i.avec && !i.cotes && couple(i))
    .map((i) => [i.key, ligneFraction(i, couple(i)!, mesures, aujourdhui)] as const)
    .filter((x): x is readonly [string, string] => !!x[1]))
  const gauches = new Set([
    ...branche.indicateurs.filter((i) => i.cotes && i.avec).map((i) => i.avec!),
    ...branche.indicateurs.filter((i) => fractions.has(i.key)).map((i) => i.avec!),
  ])
  const lignes = avecIndicateursDeSpecialite(VITAL_DEFS, specialitesDu(doctor))
    .filter((d) => !gauches.has(d.key))
    .map((d) => {
      if (fractions.has(d.key)) return fractions.get(d.key)!
      const ind = branche.indicateurs.find((i) => i.key === d.key)
      const partenaire = ind?.cotes && ind.avec ? branche.indicateurs.find((i) => i.key === ind.avec) : undefined
      if (ind && partenaire) return ligneCotes(ind, partenaire, mesures, aujourdhui)
      const dec = branche.indicateurs.find((i) => i.key === d.key)?.decimales ?? 1
      const s = serie(mesures, d.key)
      const der = s[s.length - 1]
      if (!der) return null
      const fr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: dec })
      let ligne = `${d.label} : ${avecUnite(fr(der.valeur), d.unit)}`
      if (der.jour !== aujourdhui) ligne += ` (le ${formatDateShort(der.jour)})`
      const pre = s[s.length - 2]
      if (pre) {
        const ecart = arrondir(der.valeur - pre.valeur, dec)
        ligne += ecart === 0
          ? ` — stable depuis le ${formatDateShort(pre.jour)}`
          : ` — ${ecart > 0 ? '+' : ''}${fr(ecart)} depuis le ${formatDateShort(pre.jour)}`
      }
      return ligne
    })
    .filter((l): l is string => !!l)

  const antecedents = [
    (patient.chronic_conditions ?? '').trim(),
    (patient.surgeries ?? '').trim() ? `Chirurgicaux : ${(patient.surgeries ?? '').trim()}` : '',
    (patient.current_treatments ?? '').trim() ? `Traitement en cours : ${(patient.current_treatments ?? '').trim()}` : '',
    (patient.family_history ?? '').trim() ? `Familiaux : ${(patient.family_history ?? '').trim()}` : '',
  ].filter(Boolean).join('\n')

  // L'ADMINISTRATIF, en quatre listes. Seulement ce qui est renseigné : une
  // ligne « Mutuelle : — » occupe autant de place qu'une vraie et n'apprend
  // rien.
  //
  // Le groupe sanguin n'est pas ici : c'est une donnée de santé, elle se lit
  // avec les antécédents. L'état civil et la mutuelle, eux, ne disent rien
  // de ce que le patient a.
  const renseignes = (champs: { label: string; valeur: string }[]) =>
    champs.filter((c) => c.valeur.trim())

  const identite = renseignes([
    { label: 'Nom', valeur: `${patient.last_name ?? ''} ${patient.first_name ?? ''}`.trim() },
    { label: 'Né(e) le', valeur: patient.birth_date ? formatDateFr(patient.birth_date) : '' },
    { label: 'Âge', valeur: patient.age != null ? `${patient.age} ans` : '' },
    { label: 'Sexe', valeur: patient.sex === 'M' ? 'Masculin' : patient.sex === 'F' ? 'Féminin' : '' },
    { label: 'CIN', valeur: patient.cin ?? '' },
  ])
  const contact = renseignes([
    { label: 'Téléphone', valeur: patient.phone ?? '' },
    { label: 'E-mail', valeur: patient.email ?? '' },
    { label: 'Adresse', valeur: patient.address ?? '' },
  ])
  const contactUrgence = renseignes([
    { label: 'Personne', valeur: (urgence.data?.emergency_contact as string | null) ?? '' },
    { label: 'Téléphone', valeur: (urgence.data?.emergency_phone as string | null) ?? '' },
  ])
  const couverture = renseignes([
    { label: 'Mutuelle', valeur: patient.mutuelle ?? '' },
  ])

  const donnees: DonneesDossier = {
    identite,
    contact,
    urgence: contactUrgence,
    couverture,
    allergies: (patient.allergies ?? '').trim(),
    etiquettes: ((recentes.data?.conditions ?? []) as string[]).filter((e) => typeof e === 'string' && e.trim()),
    groupeSanguin: (patient.blood_group ?? '').trim(),
    chroniques: (patient.chronic_conditions ?? '').trim(),
    chirurgies: (patient.surgeries ?? '').trim(),
    familiaux: (patient.family_history ?? '').trim(),
    anamneseMaj: (recentes.data?.anamnese_maj as string | null) ?? null,
    traitements: (patient.current_treatments ?? '').trim(),
    ordonnances: (ordonnances.data ?? []) as DonneesDossier['ordonnances'],
    rappels: (rappels.data ?? []) as DonneesDossier['rappels'],
    // Celle qu'on est en train d'écrire n'a rien à faire dans l'historique.
    consultations: ((consultations.data ?? []) as DonneesDossier['consultations'])
      .filter((c) => c.id !== (existant?.id ?? null)),
    documents: (documents.data ?? []) as DonneesDossier['documents'],
    vaccins: (vaccins.data ?? []) as DonneesDossier['vaccins'],
    constantes: cst.data?.[0] ? { mesureLe: cst.data[0].measured_at, lignes } : null,
    aujourdhui,
  }

  // La gouttière est posée ICI : le gabarit racine ne met aucun retrait, et
  // sans elle le rail et les zones de saisie touchent le bord de l'écran —
  // insupportable sur un téléphone.
  return (
    <div className="max-w-6xl mx-auto px-4 py-4 space-y-4">
      <DossierDeConsultation
        patient={patient}
        donnees={donnees}
        retourCr="/specialite/consultation/cr"
      >
        <ConsultationStructuree
          doctorId={doctor.id}
          patient={patient}
          appointmentId={aptId}
          existant={existant}
          dossier={{ antecedents, allergies: (patient.allergies ?? '').trim(), mesures: [...lignesFiches, ...lignes].join('\n') }}
          rubriques={branche.rubriques}
          trames={branche.trames}
          titre={`Consultation — ${branche.nom}`}
          retourCr="/specialite/consultation/cr"
          retour={retourSur(searchParams.back)}
          pleineLargeur
        />
      </DossierDeConsultation>
    </div>
  )
}
