// Ordonnance imprimable liée à un rendez-vous.
// Accessible uniquement par le médecin propriétaire du RDV.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getOrdonnanceAReprendre, getRecentPrescriptionLines, chargerInfosVersion } from '@/lib/ordonnance'
import { OrdonnanceEditor } from './OrdonnanceEditor'
import { canAccess } from '@/lib/plan'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { COLONNES_EN_TETE } from '@/lib/document-entete'
import { chargerModeles, aDesModeles } from '@/lib/ordonnance'
import { specialitesDu, isDermatoDoctor } from '@/types'
import { risquesActifs, aVerifier, anamneseRemplie, anamneseAncienne } from '@/lib/anamnese'

interface Props {
  params: { id: string }
  searchParams: { back?: string; new?: string; reprendre?: string }
}

export const dynamic = 'force-dynamic'

export default async function OrdonnancePage({ params, searchParams }: Props) {
  const supabase = createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors')
    .select(`id, prescription_favorites, plan, specialty, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email)
    .single()

  if (!doctor) notFound()

  // Le forfait se contrôle ici aussi : la page est atteignable par son URL,
  // même quand l'interface n'affiche plus le lien qui y mène.
  if (!canAccess(doctor.plan, 'prescriptions')) redirect('/appointments')

  // RDV + patient (revérifie l'appartenance au médecin)
  const { data: apt } = await supabase
    .from('appointments')
    .select('id, date, patient:patients(id, first_name, last_name, age, allergies)')
    .eq('id', params.id)
    .eq('doctor_id', doctor.id)
    .single()

  if (!apt || !apt.patient) notFound()

  const patient = Array.isArray(apt.patient) ? apt.patient[0] : apt.patient

  // ?reprendre=<id> → renouvellement : on recopie le texte d'une ordonnance
  // passée dans une ordonnance NEUVE. Donc forcément une création, jamais la
  // reprise de celle du RDV — sans quoi on écraserait l'ordonnance du jour.
  const reprise = await getOrdonnanceAReprendre(supabase, doctor.id, patient.id, searchParams.reprendre)

  // ?new=1 → forcer une NOUVELLE ordonnance (plusieurs par consultation).
  // Sinon, on édite la plus récente de ce RDV.
  const forceNew = searchParams.new === '1' || !!reprise
  const { data: existing } = forceNew
    ? { data: null }
    : await supabase
        .from('prescriptions')
        .select('*')
        .eq('appointment_id', apt.id)
        .eq('doctor_id', doctor.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

  const favorites = ((doctor.prescription_favorites as string[] | null) ?? []).filter((f) => typeof f === 'string')
  // Logo lu à part de la fiche (voir lib/cabinet-logo-server.ts) : si la
  // migration v57 manque, l'ordonnance s'affiche sans logo au lieu de tomber.
  // Les modèles manquaient ICI, c'est-à-dire sur l'ordonnance qu'on rédige
  // PENDANT la consultation — celle qu'on écrit le plus souvent.
  const specialites = specialitesDu(doctor)
  const [recentLines, logoUrl, modeles, infosVersion] = await Promise.all([
    getRecentPrescriptionLines(supabase, doctor.id, favorites),
    getCabinetLogoUrl(supabase, doctor.id),
    chargerModeles(supabase, specialites),
    existing ? chargerInfosVersion(supabase, doctor.id, existing) : Promise.resolve(null),
  ])

  // L'anamnèse (v87), lue à part du rendez-vous : sans la migration, pas
  // d'alerte, mais l'ordonnance s'ouvre.
  const { data: anam } = await supabase
    .from('patients').select('anamnese, anamnese_maj')
    .eq('id', patient.id).maybeSingle()

  return (
    <OrdonnanceEditor
      doctor={doctor}
      patient={patient}
      appointmentId={apt.id}
      appointmentDate={apt.date}
      existingId={existing?.id ?? null}
      existingContent={reprise?.content ?? existing?.content ?? ''}
      repriseDu={reprise?.created_at ?? null}
      infosVersion={infosVersion}
      favorites={favorites}
      recentLines={recentLines}
      backHref={safeBack(searchParams.back)}
      logoUrl={logoUrl}
      modeles={modeles}
      modelesDisponibles={aDesModeles(specialites)}
      rechercheMedicaments={isDermatoDoctor(specialites)}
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

// N'accepte qu'un chemin interne (évite les redirections ouvertes)
function safeBack(back?: string): string | undefined {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return undefined
}
