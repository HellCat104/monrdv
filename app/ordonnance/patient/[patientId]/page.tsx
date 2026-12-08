// Nouvelle ordonnance créée directement depuis la fiche patient (sans passer
// par un RDV). La prescription n'est liée à aucun rendez-vous (appointment_id null).
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { getOrdonnanceAReprendre, getRecentPrescriptionLines } from '@/lib/ordonnance'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { COLONNES_EN_TETE } from '@/lib/document-entete'
import { OrdonnanceEditor } from '../../[id]/OrdonnanceEditor'
import { specialitesDu, isDermatoDoctor } from '@/types'
import { chargerModeles, aDesModeles } from '@/lib/ordonnance'
import { risquesActifs, aVerifier, anamneseRemplie, anamneseAncienne } from '@/lib/anamnese'
import { format } from 'date-fns'

// N'accepte qu'un chemin interne (évite les redirections ouvertes)
function safeBack(back?: string): string | undefined {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return undefined
}

interface Props {
  params: { patientId: string }
  searchParams: { back?: string; reprendre?: string }
}

export const dynamic = 'force-dynamic'

export default async function OrdonnancePatientPage({ params, searchParams }: Props) {
  const supabase = createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors')
    .select(`id, prescription_favorites, plan, specialty, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email)
    .single()
  if (!doctor) notFound()
  // Ordonnances réservées au forfait Cabinet complet
  if (!canAccess(doctor.plan, 'prescriptions')) redirect('/appointments')

  // Le patient doit appartenir au médecin
  const { data: patient } = await supabase
    .from('patients')
    .select('id, first_name, last_name, age, allergies')
    .eq('id', params.patientId)
    .eq('doctor_id', doctor.id)
    .single()
  if (!patient) notFound()

  const favorites = ((doctor.prescription_favorites as string[] | null) ?? []).filter((f) => typeof f === 'string')
  // Logo lu à part de la fiche : sans la migration v57, pas de logo, pas de 404.
  const [recentLines, logoUrl, reprise] = await Promise.all([
    getRecentPrescriptionLines(supabase, doctor.id, favorites),
    getCabinetLogoUrl(supabase, doctor.id),
    // ?reprendre=<id> → renouvellement depuis la fiche patient, hors RDV
    getOrdonnanceAReprendre(supabase, doctor.id, patient.id, searchParams.reprendre),
  ])

  const specialites = specialitesDu(doctor)
  const modeles = await chargerModeles(supabase, specialites)

  // L'anamnèse (v87), lue à part : une colonne de plus dans le select du
  // patient ferait disparaître l'écran d'ordonnance tant que la migration
  // n'est pas passée.
  const { data: anam } = await supabase
    .from('patients').select('anamnese, anamnese_maj')
    .eq('id', patient.id).eq('doctor_id', doctor.id).maybeSingle()

  return (
    <OrdonnanceEditor
      modeles={modeles}
      modelesDisponibles={aDesModeles(specialites)}
      rechercheMedicaments={isDermatoDoctor(specialites)}
      doctor={doctor}
      patient={patient}
      appointmentId={null}
      appointmentDate={format(new Date(), 'yyyy-MM-dd')}
      existingId={null}
      existingContent={reprise?.content ?? ''}
      repriseDu={reprise?.created_at ?? null}
      favorites={favorites}
      recentLines={recentLines}
      backHref={safeBack(searchParams.back)}
      logoUrl={logoUrl}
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
