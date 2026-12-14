// PRESCRIPTION DE CHIMIOTHÉRAPIE — branche oncologie (chantier du 14 déc. 2026).
//
// La feuille imprimable d'une cure SIGNÉE : protocole, paramètres du patient
// (poids, taille, surface, clairance), doses calculées, bilan pré-cure et ses
// alertes, mention de la validation. Même en-tête que le compte rendu. Une
// cure annulée s'imprime barrée de la mention « ANNULÉE ».
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { specialitesDu } from '@/types'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { brancheSpecialite } from '@/lib/specialites'
import type { DonneesCure } from '@/lib/specialite-onco'
import { ligneDose } from '@/lib/onco-doses'
import { displayName } from '@/lib/profession'
import DocumentGastro, { type BlocDocument } from '@/components/gastro/DocumentGastro'

export const dynamic = 'force-dynamic'

const fr = (v: number, dec = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: dec })
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

function retourSur(back?: string): string | null {
  if (back && back.startsWith('/') && !back.startsWith('//')) return back
  return null
}

export default async function PagePrescriptionCure({ params, searchParams }: { params: { id: string }; searchParams: { back?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select(`id, plan, specialties, ${COLONNES_EN_TETE}`)
    .eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  const branche = brancheSpecialite(specialitesDu(doctor))
  if (!branche?.cures) redirect('/appointments')

  const { data: fait } = await supabase.from('suivi_specialite')
    .select('id, type, fait_le, donnees, created_at, annule_le, patient_id')
    .eq('id', params.id).eq('doctor_id', doctor.id).eq('type', 'cure').maybeSingle()
  if (!fait) notFound()
  const { data: p } = await supabase.from('patients').select('first_name, last_name, age, cin')
    .eq('id', fait.patient_id).eq('doctor_id', doctor.id).maybeSingle()

  const c = fait.donnees as DonneesCure
  const signee = new Date(fait.created_at)
  const heure = signee.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })
  const jourSigne = signee.toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' })

  const blocs: BlocDocument[] = []
  if (fait.annule_le) {
    blocs.push({ titre: 'PRESCRIPTION ANNULÉE', texte: `Annulée le ${new Date(fait.annule_le).toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' })}. Ne pas administrer.` })
  }
  blocs.push({
    titre: 'Protocole',
    texte: `${c.protocole} — cure ${c.numero}${c.prevues ? ` sur ${c.prevues}` : ''} — cycle de ${c.cycle} jours\nCure du ${jjmmaaaa(c.date)}`,
  })
  blocs.push({
    titre: 'Paramètres',
    texte: [
      `Poids ${c.poids != null ? `${fr(c.poids, 1)} kg` : '—'} · Taille ${c.taille != null ? `${fr(c.taille, 0)} cm` : '—'} · Surface corporelle (Mosteller) ${c.surface != null ? `${fr(c.surface)} m²` : '—'}`,
      c.creatinine != null ? `Créatinine ${fr(c.creatinine, 1)} mg/L · clairance (Cockcroft-Gault) ${c.clairance != null ? `${c.clairance} mL/min` : '—'}` : '',
    ].filter(Boolean).join('\n'),
  })
  blocs.push({ titre: 'Prescription', texte: c.doses.map((d) => ligneDose(d)).join('\n') })
  blocs.push({
    titre: 'Bilan pré-cure',
    texte: [
      `PNN ${c.pnn != null ? `${c.pnn.toLocaleString('fr-FR')}/mm³` : '—'} · Plaquettes ${c.plaquettes != null ? `${c.plaquettes.toLocaleString('fr-FR')}/mm³` : '—'}${c.nfs_le ? ` (NFS du ${jjmmaaaa(c.nfs_le)})` : ''}`,
      ...(c.alertes.length ? ['Signalé lors de la prescription :', ...c.alertes.map((a) => `– ${a}`)] : []),
    ].join('\n'),
  })
  blocs.push({
    titre: 'Validation',
    texte: `Doses vérifiées ; prescription validée et signée par ${displayName(doctor.name ?? '', doctor.specialty)} le ${jourSigne} à ${heure.replace(':', ' h ')}.`,
  })

  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)
  const identite = p
    ? `${p.first_name} ${p.last_name}${p.age != null ? `, ${p.age} ans` : ''}${p.cin ? `, CIN ${p.cin}` : ''}`
    : 'Patient'

  return (
    <DocumentGastro
      lignes={lignesEnTete(doctor)}
      logoUrl={logoUrl}
      titre="Prescription de chimiothérapie"
      ville={doctor.city}
      date={c.date}
      patient={identite}
      blocs={blocs}
      backHref={retourSur(searchParams.back) ?? `/patients/${fait.patient_id}`}
    />
  )
}
