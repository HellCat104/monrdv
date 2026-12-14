// ORDONNANCE DE LUNETTES — ophtalmologie (compléments GestiCab, 15 déc. 2026).
//
// Imprimée de la fiche « Correction optique » en vigueur : la correction n'est
// saisie qu'une fois, dans le dossier, et l'ordonnance la recopie telle quelle
// (jamais de conversion de cylindre ni d'arrondi : l'opticien lit ce que le
// médecin a écrit).
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { specialitesDu } from '@/types'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { brancheSpecialite, ficheEnVigueur, type FaitSuivi } from '@/lib/specialites'
import { displayName } from '@/lib/profession'
import DocumentGastro, { type BlocDocument } from '@/components/gastro/DocumentGastro'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function retourSur(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export default async function PageOrdonnanceLunettes({ params, searchParams }: { params: { patientId: string }; searchParams: { back?: string } }) {
  if (!UUID.test(params.patientId)) notFound()
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select(`id, plan, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  const branche = brancheSpecialite(specialitesDu(doctor))
  if (!branche?.fiches.some((f) => f.cle === 'correction')) redirect('/appointments')

  const { data: p } = await supabase.from('patients').select('id, first_name, last_name, age')
    .eq('id', params.patientId).eq('doctor_id', doctor.id).maybeSingle()
  if (!p) notFound()
  const { data: faits } = await supabase.from('suivi_specialite')
    .select('id, type, fait_le, donnees, created_at, annule_le')
    .eq('patient_id', p.id).eq('doctor_id', doctor.id).eq('type', 'fiche:correction')
  const d = (ficheEnVigueur((faits ?? []) as FaitSuivi[], 'correction').actuelle?.donnees ?? {}) as Record<string, unknown>
  const t = (v: unknown) => String(v ?? '').trim()

  const correction = [
    `Œil droit (OD) : ${t(d.od) || '—'}`,
    `Œil gauche (OG) : ${t(d.og) || '—'}`,
    t(d.addition) ? `Addition : ${t(d.addition)}` : '',
    t(d.ecart) ? `Écart pupillaire : ${t(d.ecart)} mm` : '',
  ].filter(Boolean).join('\n')

  const blocs: BlocDocument[] = [
    { titre: 'Verres correcteurs', texte: [t(d.verres) || 'Verres correcteurs', correction].join('\n') },
  ]
  if (/lentille/i.test(t(d.type))) {
    blocs.push({ titre: 'Lentilles de contact', texte: 'Adaptation en lentilles de contact : paramètres à déterminer par l’adaptateur à partir de la correction ci-dessus.' })
  }
  if (t(d.remarques)) blocs.push({ titre: 'Remarques', texte: t(d.remarques) })
  blocs.push({ titre: 'Signature', texte: `${displayName(doctor.name ?? '', doctor.specialty)}\n\n` })

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre="Ordonnance de lunettes"
      ville={doctor.city}
      date={new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Casablanca' })}
      patient={`${p.first_name} ${p.last_name}${p.age != null ? `, ${p.age} ans` : ''}`}
      blocs={blocs}
      backHref={retourSur(searchParams.back) ?? `/patients/${p.id}`}
    />
  )
}
