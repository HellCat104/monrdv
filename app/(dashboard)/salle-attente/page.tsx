// Salle d'attente côté médecin : le MÊME écran que la secrétaire.
//
// Deux écrans qui disent la même file chacun à sa façon finissent par se
// contredire (ordre, urgences, retards). Le médecin voit donc exactement la
// vue de l'accueil, servie par les mêmes routes avec ?en_tant_que=medecin :
// seuls changent le bouton « Écrire à l'accueil » (au lieu de « Écrire au
// médecin ») et l'ouverture de la consultation depuis la carte.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import WaitingRoomClient from '@/components/cabinet/WaitingRoomClient'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'

export const dynamic = 'force-dynamic'

export default async function PageSalleAttenteMedecin() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select('id, plan, specialty, specialties').eq('email', user.email).single()
  if (!doctor) notFound()

  const dermato = canAccess(doctor.plan, 'records') && isDermatoDoctor(specialitesDu(doctor))
  return <WaitingRoomClient role="medecin" consultationsOuvertes={doctor.plan === 'complet'} dermato={dermato} />
}
