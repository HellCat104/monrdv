// Compte rendu de consultation dermatologique — imprimable, exportable en PDF
// par l'impression du navigateur. Même en-tête et même mise en page que les
// autres documents du cabinet (DocumentGastro).
//
// Il est COMPOSÉ à partir de ce qui a été saisi (lib/dermato :
// compteRenduDermato) : les lésions deviennent des phrases, les rubriques
// vides n'apparaissent pas. Tant que la consultation n'est pas validée, le
// document porte « brouillon » : la validation est le geste du médecin.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { compteRenduDermato } from '@/lib/dermato'
import { formatDateFr } from '@/lib/utils'
import DocumentGastro from '@/components/gastro/DocumentGastro'

function retourSurDoc(back?: string): string | null {
  // « /\site.com » vaut « //site.com » pour le navigateur : refusé aussi.
  if (back && /^\/(?![/\\])/.test(back) && !/[\u0000-\u001f]/.test(back)) return back
  return null
}

export const dynamic = 'force-dynamic'

export default async function PageCrConsultationDermato({ params, searchParams }: { params: { id: string }; searchParams: { back?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select(`id, plan, specialty, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  if (!isDermatoDoctor(specialitesDu(doctor))) redirect('/appointments')

  const { data: c } = await supabase
    .from('consultations')
    .select('*, patient:patients(first_name, last_name, age, cin)')
    .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
  if (!c) notFound()

  const blocs = compteRenduDermato(c as Record<string, unknown>, undefined, formatDateFr)

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  const p = c.patient as unknown as { first_name: string; last_name: string; age?: number | null; cin?: string | null } | null
  const identite = p
    ? `${p.first_name} ${p.last_name}${p.age != null ? `, ${p.age} ans` : ''}${p.cin ? `, CIN ${p.cin}` : ''}`
    : 'Patient'

  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre="Compte rendu de consultation dermatologique"
      ville={doctor.city}
      date={c.date_consultation}
      patient={identite}
      blocs={blocs}
      brouillon={c.statut !== 'validee'}
      backHref={retourSurDoc(searchParams.back) ?? `/patients/${c.patient_id}`}
    />
  )
}
