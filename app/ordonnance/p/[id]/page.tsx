// Ordonnance imprimable par identifiant d'ORDONNANCE (hors rendez-vous —
// renouvellements depuis la fiche patient). Réservée au médecin propriétaire.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getRecentPrescriptionLines, chargerInfosVersion } from '@/lib/ordonnance'
import { OrdonnanceEditor } from '../../[id]/OrdonnanceEditor'
import { canAccess } from '@/lib/plan'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { COLONNES_EN_TETE } from '@/lib/document-entete'
import { chargerModeles, aDesModeles } from '@/lib/ordonnance'
import { specialitesDu, isDermatoDoctor } from '@/types'
import { risquesActifs, aVerifier, anamneseRemplie, anamneseAncienne } from '@/lib/anamnese'

export const dynamic = 'force-dynamic'

// N'accepte qu'un chemin interne (évite les redirections ouvertes)
function safeBack(back?: string): string {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return '/patients'
}

export default async function OrdonnanceByIdPage({ params, searchParams }: { params: { id: string }; searchParams: { back?: string } }) {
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

  const { data: prescription } = await supabase
    .from('prescriptions')
    .select('*, patient:patients(id, first_name, last_name, age, allergies)')
    .eq('id', params.id)
    .eq('doctor_id', doctor.id)
    .single()
  if (!prescription || !prescription.patient) notFound()

  const patient = Array.isArray(prescription.patient) ? prescription.patient[0] : prescription.patient
  const favorites = ((doctor.prescription_favorites as string[] | null) ?? []).filter((f) => typeof f === 'string')
  // Logo lu à part de la fiche : sans la migration v57, pas de logo, pas de 404.
  const specialites = specialitesDu(doctor)
  const [recentLines, logoUrl, modeles, infosVersion] = await Promise.all([
    getRecentPrescriptionLines(supabase, doctor.id, favorites),
    getCabinetLogoUrl(supabase, doctor.id),
    chargerModeles(supabase, specialites),
    chargerInfosVersion(supabase, doctor.id, prescription),
  ])

  // L'ordonnance rouverte est modifiable tant qu'elle est en brouillon (v107) :
  // l'alerte a donc sa place ici aussi.
  // Lue à part, comme partout : sans la v87, pas d'alerte, mais l'écran
  // s'ouvre.
  const { data: anam } = await supabase
    .from('patients').select('anamnese, anamnese_maj')
    .eq('id', patient.id).maybeSingle()

  return (
    <OrdonnanceEditor
      doctor={doctor}
      patient={patient}
      appointmentId={prescription.appointment_id ?? null}
      appointmentDate={prescription.created_at}
      existingId={prescription.id}
      existingContent={prescription.content}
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
