// Consultation structurée — BRANCHE DERMATOLOGIE (phase 3).
//
// Le formulaire est celui de toutes les branches (ConsultationStructuree,
// table `consultations`) : brouillon, validation qui fige, compte rendu,
// retour vers la consultation en cours pour encaisser. La dermatologie y
// apporte ses rubriques en cinq blocs, la description des lésions, ses trames
// et celles que le médecin a écrites (« Mes modèles »).
//
// Le dossier est LU ICI : antécédents (dont le phototype et l'histoire
// cutanée), allergies, traitements en cours et déjà essayés arrivent dans une
// consultation NEUVE, que le médecin amende. Rien n'est déduit.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import ConsultationStructuree from '@/components/consultation/ConsultationStructuree'
import {
  RUBRIQUES_DERMATO, COLONNES_V113, rubriquesSansV113, tramesDuMedecin, repriseDuDossierDermato,
  type ModeleConsultation,
} from '@/lib/dermato'

/** D'où l'on vient. Une adresse du site, jamais une URL externe. */
function retourSur(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export const dynamic = 'force-dynamic'

export default async function PageConsultationDermato({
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
  if (!isDermatoDoctor(specialitesDu(doctor))) redirect('/appointments')

  // `select('*')` : les colonnes de la v112 (phototype, antécédents
  // dermatologiques, traitements essayés) sont lues si elles existent, sans
  // faire tomber la page sur une base qui ne les a pas.
  const { data: patient } = await supabase
    .from('patients').select('*')
    .eq('id', params.patientId).eq('doctor_id', doctor.id).single()
  if (!patient) notFound()

  // La consultation qu'on reprend : par son identifiant, sinon par le
  // rendez-vous (pas deux consultations le même jour pour une même visite).
  let existant: Record<string, unknown> | null = null
  if (searchParams.id) {
    const { data } = await supabase.from('consultations').select('*')
      .eq('id', searchParams.id).eq('doctor_id', doctor.id).eq('patient_id', patient.id).maybeSingle()
    existant = data
  }

  // Le rendez-vous : celui de l'adresse, ou celui de la consultation reprise.
  // Sans ce second cas, revenir d'une ordonnance (?id=…) détachait la
  // consultation de sa visite au premier enregistrement.
  let aptId: string | null = null
  const aptDemande = searchParams.apt ?? (typeof existant?.appointment_id === 'string' ? existant.appointment_id : undefined)
  if (aptDemande) {
    const { data: apt } = await supabase.from('appointments').select('id')
      .eq('id', aptDemande).eq('doctor_id', doctor.id).eq('patient_id', patient.id).maybeSingle()
    aptId = apt?.id ?? null
  }
  if (!existant && aptId) {
    const { data } = await supabase.from('consultations').select('*')
      .eq('appointment_id', aptId).eq('doctor_id', doctor.id).eq('patient_id', patient.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    existant = data
  }
  if (existant && existant.statut === 'validee') {
    const suite = searchParams.back ? `?back=${encodeURIComponent(searchParams.back)}` : ''
    redirect(`/dermato/consultation/cr/${existant.id}${suite}`)
  }

  // La v113 est-elle passée ? Sans elle, on garde les rubriques que la base
  // connaît déjà, et on le dit — plutôt qu'un enregistrement qui échoue.
  const [sonde, modeles] = await Promise.all([
    supabase.from('consultations').select(COLONNES_V113.join(', ')).limit(1),
    supabase.from('consultation_modeles').select('id, nom, remplace, champs')
      .eq('doctor_id', doctor.id).eq('branche', 'dermatologie').is('archive_le', null)
      .order('nom'),
  ])
  const v113 = !colonneAbsente(sonde.error?.code) && !tableAbsente(sonde.error?.code)
  const rubriques = v113 ? RUBRIQUES_DERMATO : rubriquesSansV113()
  const trames = tramesDuMedecin(modeles.error ? [] : ((modeles.data ?? []) as ModeleConsultation[]))

  const reprise = repriseDuDossierDermato(patient as Record<string, unknown>)
  const dossier = {
    antecedents: reprise.antecedents,
    allergies: reprise.allergies,
    mesures: '',
    // Sans la v113, ces rubriques n'existent pas : on les reverse dans les
    // antécédents plutôt que de les perdre de vue.
    ...(v113
      ? { traitements_en_cours: reprise.traitements_en_cours, traitements_anterieurs: reprise.traitements_anterieurs }
      : {
          antecedents: [
            reprise.antecedents,
            reprise.traitements_en_cours ? `Traitement en cours : ${reprise.traitements_en_cours}` : '',
            reprise.traitements_anterieurs ? `Traitements essayés : ${reprise.traitements_anterieurs}` : '',
          ].filter(Boolean).join('\n'),
        }),
  }

  const apt = aptId ? `&apt=${aptId}` : ''
  const liensDocuments = [
    { label: 'Ordonnance', href: `/ordonnance/patient/${patient.id}` },
    { label: 'Demande d’examen', href: `/certificat/nouveau/${patient.id}?famille=examen${apt}` },
    { label: 'Certificat', href: `/certificat/nouveau/${patient.id}?famille=certificat${apt}` },
    { label: 'Courrier au confrère', href: `/certificat/nouveau/${patient.id}?famille=courrier${apt}` },
  ]

  return (
    <div className="px-4 py-4">
      <ConsultationStructuree
        doctorId={doctor.id}
        patient={patient}
        appointmentId={aptId}
        existant={existant}
        dossier={dossier}
        rubriques={rubriques}
        trames={trames}
        retourCr="/dermato/consultation/cr"
        retour={retourSur(searchParams.back)}
        titre="Consultation dermatologique"
        avertissement={v113 ? null : 'La description des lésions, le type de visite et plusieurs rubriques attendent une mise à jour de la base (v113). Le reste s’enregistre normalement.'}
        adresseConsultation={`/dermato/consultation/${patient.id}`}
        liensDocuments={liensDocuments}
      />
    </div>
  )
}
