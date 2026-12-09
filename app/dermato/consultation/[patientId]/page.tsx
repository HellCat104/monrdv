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
import { identifiantLesion, libelleZone } from '@/lib/cartographie'
import {
  RUBRIQUES_DERMATO, COLONNES_V113, COLONNES_V115, rubriquesSansV113, rubriquesSansV115, tramesDuMedecin, repriseDuDossierDermato,
  type ModeleConsultation,
} from '@/lib/dermato'

/** D'où l'on vient. Une adresse du site, jamais une URL externe. */
function retourSur(back?: string): string | null {
  // « /\site.com » vaut « //site.com » pour le navigateur : refusé aussi.
  if (back && /^\/(?![/\\])/.test(back) && !/[\u0000-\u001f]/.test(back)) return back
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
  const [sonde, sonde115, modeles, lesionsRes, photosRes] = await Promise.all([
    supabase.from('consultations').select(COLONNES_V113.join(', ')).limit(1),
    // La v115 (codage CIM-11, scores) : même sonde, même repli.
    supabase.from('consultations').select(COLONNES_V115.join(', ')).limit(1),
    supabase.from('consultation_modeles').select('id, nom, remplace, champs')
      .eq('doctor_id', doctor.id).eq('branche', 'dermatologie').is('archive_le', null)
      .order('nom'),
    // La cartographie (v114) : les lésions suivies, rappelées en tête de la
    // consultation. Sans la migration, la requête échoue seule : pas d'encart.
    supabase.from('lesions_cutanees').select('id, numero, vue, zone, type, taille')
      .eq('patient_id', patient.id).eq('statut', 'suivie').order('numero'),
    supabase.from('patient_documents').select('id', { count: 'exact', head: true })
      .eq('patient_id', patient.id).eq('categorie', 'photo_clinique').is('archive_le', null),
  ])
  const v113 = !colonneAbsente(sonde.error?.code) && !tableAbsente(sonde.error?.code)
  const v115 = !colonneAbsente(sonde115.error?.code) && !tableAbsente(sonde115.error?.code)
  const rubriques = v113 ? (v115 ? RUBRIQUES_DERMATO : rubriquesSansV115()) : rubriquesSansV113()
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
    { label: 'Ordonnance', href: aptId ? `/ordonnance/${aptId}` : `/ordonnance/patient/${patient.id}` },
    { label: 'Demande d’examen', href: `/certificat/nouveau/${patient.id}?famille=examen${apt}` },
    { label: 'Certificat', href: `/certificat/nouveau/${patient.id}?famille=certificat${apt}` },
    { label: 'Courrier au confrère', href: `/certificat/nouveau/${patient.id}?famille=courrier${apt}` },
  ]

  const lesions = lesionsRes.error ? null : (lesionsRes.data ?? [])
  const nbPhotos = photosRes.error ? 0 : (photosRes.count ?? 0)
  const enTete = lesions && (
    <EncartLesions patientId={patient.id} lesions={lesions as LesionCourte[]} nbPhotos={nbPhotos} />
  )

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
        avertissement={!v113
          ? 'La description des lésions, le type de visite et plusieurs rubriques attendent une mise à jour de la base (v113). Le reste s’enregistre normalement.'
          : !v115 ? 'Le codage CIM-11 et les scores attendent une mise à jour de la base (v115). Le reste s’enregistre normalement.' : null}
        adresseConsultation={`/dermato/consultation/${patient.id}`}
        liensDocuments={liensDocuments}
        enTete={enTete}
      />
    </div>
  )
}

type LesionCourte = { id: string; numero: number | null; vue: string; zone: string; type: string | null; taille: string | null }

/** Les lésions suivies du patient, en une ligne chacune, et l'accès au schéma
 *  et aux photos — dans un nouvel onglet, pour ne rien perdre de la saisie. */
function EncartLesions({ patientId, lesions, nbPhotos }: { patientId: string; lesions: LesionCourte[]; nbPhotos: number }) {
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-primary-600 mr-auto">
          Lésions suivies {lesions.length > 0 && <span className="text-gray-400 font-normal">({lesions.length})</span>}
        </h2>
        <a href={`/patients/${patientId}?onglet=cartographie`} target="_blank" rel="noopener"
          className="text-xs px-2.5 py-1 rounded-lg border border-primary-200 text-primary-700 hover:bg-primary-50">
          Cartographie
        </a>
        <a href={`/patients/${patientId}?onglet=photos`} target="_blank" rel="noopener"
          className="text-xs px-2.5 py-1 rounded-lg border border-primary-200 text-primary-700 hover:bg-primary-50">
          Photos{nbPhotos > 0 ? ` (${nbPhotos})` : ''}
        </a>
      </div>
      {lesions.length === 0 ? (
        <p className="text-xs text-gray-500">Aucune lésion suivie. Placez-les sur le schéma pour les retrouver d’une consultation à l’autre.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {lesions.map((l) => (
            <li key={l.id} className="text-xs rounded-lg bg-rose-50 text-rose-800 px-2 py-1">
              <strong>{identifiantLesion(l)}</strong>{l.type ? ` · ${l.type}` : ''} · {libelleZone(l.vue, l.zone)}{l.taille ? ` · ${l.taille}` : ''}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-gray-400">S’ouvrent dans un nouvel onglet : la consultation reste ici, telle quelle.</p>
    </div>
  )
}
