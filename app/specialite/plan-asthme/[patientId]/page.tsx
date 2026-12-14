// PLAN D'ACTION ÉCRIT DE L'ASTHME — pneumologie (compléments GestiCab, 15 déc.
// 2026).
//
// La feuille que le patient garde chez lui : que faire quand ça va, quand ça
// s'aggrave, quand c'est grave. Tirée de la fiche « Traitement inhalé » (fond,
// secours, traitement de la crise, meilleur débit de pointe) : rien n'est
// ressaisi. Les seuils de débit de pointe (80 % et 50 % du meilleur) ne
// s'impriment que si le meilleur débit est noté.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { specialitesDu } from '@/types'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { brancheSpecialite, ficheEnVigueur, type FaitSuivi } from '@/lib/specialites'
import { seuilsDEP } from '@/lib/specialite-pneumo'
import { displayName } from '@/lib/profession'
import DocumentGastro, { type BlocDocument } from '@/components/gastro/DocumentGastro'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const POINTILLES = '……………………………………………………………'

function retourSur(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export default async function PagePlanAsthme({ params, searchParams }: { params: { patientId: string }; searchParams: { back?: string } }) {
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
  if (!branche?.fiches.some((f) => f.cle === 'inhale')) redirect('/appointments')

  const { data: p } = await supabase.from('patients').select('id, first_name, last_name, age')
    .eq('id', params.patientId).eq('doctor_id', doctor.id).maybeSingle()
  if (!p) notFound()
  const { data: faits } = await supabase.from('suivi_specialite')
    .select('id, type, fait_le, donnees, created_at, annule_le')
    .eq('patient_id', p.id).eq('doctor_id', doctor.id).eq('type', 'fiche:inhale')
  const d = (ficheEnVigueur((faits ?? []) as FaitSuivi[], 'inhale').actuelle?.donnees ?? {}) as Record<string, unknown>
  const t = (v: unknown) => String(v ?? '').trim()
  const s = seuilsDEP(d.dep_meilleur)
  const fond = t(d.traitement) || POINTILLES
  const secours = t(d.secours) || POINTILLES

  const blocs: BlocDocument[] = [
    {
      titre: 'ZONE VERTE — Mon asthme est contrôlé',
      texte: [
        'Je respire bien, je ne tousse pas, je dors sans me réveiller, je fais mes activités normalement.',
        s ? `Mon débit de pointe est au-dessus de ${s.orange} L/min (meilleur : ${t(d.dep_meilleur)} L/min).` : '',
        `Je prends mon traitement de fond TOUS LES JOURS, même quand je vais bien : ${fond}`,
        `Avant un effort, si besoin : ${secours}`,
      ].filter(Boolean).join('\n'),
    },
    {
      titre: 'ZONE ORANGE — Mon asthme s’aggrave',
      texte: [
        'Je tousse, je siffle, je suis essoufflé(e), je me réveille la nuit, ou j’ai besoin de mon traitement de secours plus souvent.',
        s ? `Mon débit de pointe est entre ${s.rouge} et ${s.orange} L/min.` : '',
        `1. Je prends mon traitement de secours : ${secours}`,
        '2. Je continue mon traitement de fond.',
        t(d.crise) ? `3. Si je ne vais pas mieux en 24 à 48 heures : ${t(d.crise)}, et j’appelle le cabinet.` : '3. Si je ne vais pas mieux en 24 à 48 heures, j’appelle le cabinet.',
      ].filter(Boolean).join('\n'),
    },
    {
      titre: 'ZONE ROUGE — URGENCE',
      texte: [
        'Je suis très essoufflé(e) même au repos, j’ai du mal à parler, mes lèvres ou mes ongles bleuissent, ou mon traitement de secours ne fait plus effet.',
        s ? `Mon débit de pointe est en dessous de ${s.rouge} L/min.` : '',
        `1. Je prends tout de suite mon traitement de secours : ${secours} — je peux le répéter en attendant les secours.`,
        '2. J’appelle le SAMU (141) ou la Protection civile (150), ou je vais aux urgences les plus proches.',
      ].filter(Boolean).join('\n'),
    },
    { titre: 'Médecin', texte: `${displayName(doctor.name ?? '', doctor.specialty)}${doctor.phone ? ` — cabinet : ${doctor.phone}` : ''}` },
  ]

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre="Mon plan d’action contre l’asthme"
      ville={doctor.city}
      date={new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Casablanca' })}
      patient={`${p.first_name} ${p.last_name}${p.age != null ? `, ${p.age} ans` : ''}`}
      blocs={blocs}
      backHref={retourSur(searchParams.back) ?? `/patients/${p.id}`}
    />
  )
}
