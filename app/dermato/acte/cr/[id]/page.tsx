// Compte rendu d'un acte dermatologique — imprimable, exportable en PDF par
// l'impression du navigateur. Même en-tête et même mise en page que les autres
// documents du cabinet (DocumentGastro). Composé par lib/actes-dermato
// (compteRenduActe) : les rubriques vides n'apparaissent pas, les produits
// retirés non plus.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { COLONNES_ACTE_DERMATO, compteRenduActe, lireActeDermato, lireProduit } from '@/lib/actes-dermato'
import { identifiantLesion, libelleZone } from '@/lib/cartographie'
import DocumentGastro from '@/components/gastro/DocumentGastro'

function retourSurDoc(back?: string): string | null {
  // « /\site.com » vaut « //site.com » pour le navigateur : refusé aussi.
  if (back && /^\/(?![/\\])/.test(back) && !/[\u0000-\u001f]/.test(back)) return back
  return null
}

export const dynamic = 'force-dynamic'

export default async function PageCrActeDermato({ params, searchParams }: { params: { id: string }; searchParams: { back?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select(`id, plan, specialty, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  if (!isDermatoDoctor(specialitesDu(doctor))) redirect('/appointments')

  const { data: brut } = await supabase
    .from('actes_patient').select(COLONNES_ACTE_DERMATO)
    .eq('id', params.id).eq('doctor_id', doctor.id).not('type_acte', 'is', null).maybeSingle()
  if (!brut) notFound()
  const a = lireActeDermato(brut as Record<string, unknown>)

  const [{ data: pat }, { data: prods }, { data: les }] = await Promise.all([
    supabase.from('patients').select('first_name, last_name, age, cin').eq('id', a.patient_id).maybeSingle(),
    supabase.from('acte_produits').select('*').eq('acte_id', a.id).order('created_at', { ascending: true }),
    a.lesion_id
      ? supabase.from('lesions_cutanees').select('numero, vue, zone').eq('id', a.lesion_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const l = les as { numero: number | null; vue: string; zone: string } | null
  const lesion = l ? `lésion ${identifiantLesion(l)} (${libelleZone(l.vue, l.zone)})` : null
  const blocs = compteRenduActe(a, (prods ?? []).map((x) => lireProduit(x as Record<string, unknown>)), lesion)

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  const p = pat as { first_name: string; last_name: string; age?: number | null; cin?: string | null } | null
  const identite = p
    ? `${p.first_name} ${p.last_name}${p.age != null ? `, ${p.age} ans` : ''}${p.cin ? `, CIN ${p.cin}` : ''}`
    : 'Patient'

  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre={a.categorie_acte === 'esthetique' ? 'Compte rendu d’acte esthétique' : 'Compte rendu d’acte dermatologique'}
      ville={doctor.city}
      date={a.date_acte}
      patient={identite}
      blocs={blocs}
      backHref={retourSurDoc(searchParams.back) ?? `/patients/${a.patient_id}`}
    />
  )
}
