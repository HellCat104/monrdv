// Compte rendu de consultation — BRANCHES DE SPÉCIALITÉ.
//
// Celui du généraliste, rubriques de la spécialité. Seules les rubriques
// REMPLIES sont imprimées : une rubrique vide n'est pas « normale », c'est une
// rubrique qu'on n'a pas renseignée.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { specialitesDu } from '@/types'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { brancheSpecialite } from '@/lib/specialites'
import { sansQuestionsVides } from '@/lib/dermato'
import { formatDateFr } from '@/lib/utils'
import DocumentGastro from '@/components/gastro/DocumentGastro'

/** D'où l'on vient : la consultation en cours quand on en vient — il y reste
 *  à encaisser et à clôturer —, le dossier du patient sinon. */
function retourSurDoc(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export const dynamic = 'force-dynamic'

export default async function PageCrSpecialite({ params, searchParams }: { params: { id: string }; searchParams: { back?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select(`id, plan, specialty, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  const branche = brancheSpecialite(specialitesDu(doctor))
  if (!branche) redirect('/appointments')

  const { data: c } = await supabase
    .from('consultations')
    .select('*, patient:patients(first_name, last_name, age, cin)')
    .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
  if (!c) notFound()

  const dossier = c as Record<string, unknown>
  const blocs = branche.rubriques
    // Les questions de trame restées sans réponse ne s'impriment pas : le
    // compte rendu ne contient que ce qui a été dit.
    .map((r) => ({ titre: r.label, texte: sansQuestionsVides(String(dossier[r.cle] ?? '')).trim() }))
    .filter((b) => b.texte)
  if (c.prochain_controle) {
    blocs.push({ titre: 'Prochain contrôle', texte: `Prévu le ${formatDateFr(c.prochain_controle)}.` })
  }

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  const p = c.patient as unknown as { first_name: string; last_name: string; age?: number | null; cin?: string | null } | null
  const identite = p
    ? `${p.first_name} ${p.last_name}${p.age != null ? `, ${p.age} ans` : ''}${p.cin ? `, CIN ${p.cin}` : ''}`
    : 'Patient'

  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre="Compte rendu de consultation"
      ville={doctor.city}
      date={c.date_consultation}
      patient={identite}
      blocs={blocs}
      brouillon={c.statut !== 'validee'}
      backHref={retourSurDoc(searchParams.back) ?? `/patients/${c.patient_id}`}
    />
  )
}
