// CONSENTEMENT ÉCLAIRÉ À UNE INTERVENTION — ORL et urologie (compléments
// GestiCab, 15 déc. 2026).
//
// La feuille que le patient lit, date et signe avant le bloc. Tirée de la fiche
// « Intervention chirurgicale » en vigueur (intervention, date, lieu). Les
// risques propres à l'intervention restent à écrire à la main par le
// chirurgien, devant le patient : ce sont ses mots, pas ceux du logiciel.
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
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const LIGNE = '…………………………………………………………………………………………………………'

function retourSur(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export default async function PageConsentement({ params, searchParams }: { params: { patientId: string }; searchParams: { back?: string } }) {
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
  if (!branche?.fiches.some((f) => f.cle === 'intervention')) redirect('/appointments')

  const { data: p } = await supabase.from('patients').select('id, first_name, last_name, age, cin')
    .eq('id', params.patientId).eq('doctor_id', doctor.id).maybeSingle()
  if (!p) notFound()
  const { data: faits } = await supabase.from('suivi_specialite')
    .select('id, type, fait_le, donnees, created_at, annule_le')
    .eq('patient_id', p.id).eq('doctor_id', doctor.id).eq('type', 'fiche:intervention')
  const d = (ficheEnVigueur((faits ?? []) as FaitSuivi[], 'intervention').actuelle?.donnees ?? {}) as Record<string, unknown>

  const t = (v: unknown) => String(v ?? '').trim()
  const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  const medecin = displayName(doctor.name ?? '', doctor.specialty)
  const nom = `${p.first_name} ${p.last_name}`
  // Un enfant ne signe pas son consentement : son représentant légal le fait
  // (essai réel du 15 déc. 2026 — « Je soussigné(e) Yassine, 5 ans »).
  const mineur = p.age != null && Number(p.age) < 18
  const identite = `${nom}${p.age != null ? `, ${p.age} ans` : ''}${p.cin ? `, CIN ${p.cin}` : ''}`

  const blocs: BlocDocument[] = [
    {
      titre: 'Intervention proposée',
      texte: [
        t(d.intervention) || LIGNE,
        `Date prévue : ${estDate(d.date_bloc) ? jjmmaaaa(d.date_bloc) : '……/……/…………'}${t(d.lieu) ? ` — ${t(d.lieu)}` : ''}`,
      ].join('\n'),
    },
    {
      titre: 'Information reçue',
      texte: [
        mineur
          ? `Je soussigné(e) ……………………………………, représentant légal de ${nom}, reconnais avoir reçu de ${medecin} une information claire, loyale et compréhensible sur :`
          : `Je soussigné(e) ${nom}, reconnais avoir reçu de ${medecin} une information claire, loyale et compréhensible sur :`,
        '– la nature et le but de l’intervention, son déroulement et le type d’anesthésie ;',
        '– les bénéfices attendus et les autres traitements possibles, y compris l’abstention ;',
        '– les risques fréquents et les risques graves, même exceptionnels ;',
        '– les suites opératoires, les soins et la surveillance après l’intervention.',
        'J’ai pu poser toutes mes questions et j’ai disposé d’un délai de réflexion suffisant.',
      ].join('\n'),
    },
    {
      titre: 'Risques et précautions expliqués par le chirurgien',
      texte: [LIGNE, LIGNE, LIGNE, LIGNE].join('\n'),
    },
    {
      titre: 'Consentement',
      texte: [
        'J’accepte que cette intervention soit réalisée, ainsi que les gestes complémentaires que pourrait imposer une découverte ou une complication en cours d’opération.',
        'Je sais que je peux revenir sur ma décision à tout moment avant l’intervention.',
        'Patient mineur ou protégé : signature du représentant légal.',
      ].join('\n'),
    },
    {
      titre: 'Signatures',
      texte: [
        'Fait à ……………………………, le ……/……/…………',
        '',
        `${mineur ? 'Signature du représentant légal' : 'Signature du patient'} (précédée de la mention « lu et approuvé »)                    Signature du médecin`,
        '',
        '',
      ].join('\n'),
    },
  ]

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre="Consentement éclairé à une intervention chirurgicale"
      ville={doctor.city}
      date={new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Casablanca' })}
      patient={identite}
      blocs={blocs}
      backHref={retourSur(searchParams.back) ?? `/patients/${p.id}`}
    />
  )
}
