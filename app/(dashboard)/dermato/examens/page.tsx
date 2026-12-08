// Biopsies et examens — BRANCHE DERMATOLOGIE (phase 7).
//
// Le tableau de bord de tout ce qui est parti au laboratoire et n'est pas
// encore revenu, lu ou suivi : un examen se perd quand il n'est inscrit nulle
// part où l'on regarde. Le travail sur un examen se fait dans le dossier du
// patient (onglet Examens) ; ici, on voit l'ensemble et les alertes.
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import ExamensClient from './ExamensClient'

export const dynamic = 'force-dynamic'

export default async function PageExamensDermato() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors').select('id, plan, specialty, specialties').eq('email', user.email).single()
  if (!doctor) notFound()
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')
  if (!isDermatoDoctor(specialitesDu(doctor))) redirect('/appointments')

  return <ExamensClient doctorId={doctor.id} />
}
