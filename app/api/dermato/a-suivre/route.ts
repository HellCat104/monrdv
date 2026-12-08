// « À suivre » — les compteurs du tableau de bord du dermatologue (phase 9).
//
// Les rappels internes que le cahier des charges demande (séance à venir,
// biopsie en attente, résultat à consulter, suivi) existent chacun dans son
// écran ; ce qui manquait, c'est de les voir sans aller les chercher. Cette
// route ne rend que des NOMBRES : le détail reste dans la salle d'attente
// (séances) et dans « Examens et biopsies ».
import { NextResponse } from 'next/server'
import { format, addDays, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import { getNowInMaroc } from '@/lib/utils'
import { HORIZON_SEANCES_JOURS, compterASuivre, etatAgendaSeance, type RdvSeance } from '@/lib/seances-agenda'

export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const { data: doctor } = await supabase
    .from('doctors').select('id, plan, specialty, specialties').eq('email', user.email).single()
  if (!doctor || !canAccess(doctor.plan, 'records') || !isDermatoDoctor(specialitesDu(doctor))) {
    return NextResponse.json({ error: 'Réservé aux dermatologues' }, { status: 403 })
  }

  const jour = format(getNowInMaroc(), 'yyyy-MM-dd')
  const limite = format(addDays(parseISO(jour), HORIZON_SEANCES_JOURS), 'yyyy-MM-dd')

  type Ligne = { statut: string; date_prevue: string; appointment_id?: string | null; protocole: { statut: string } | { statut: string }[] | null }
  const lire = (colonnes: string) => supabase.from('seances_protocole').select(colonnes)
    .eq('doctor_id', doctor.id).eq('statut', 'prevue').lte('date_prevue', limite).limit(500)
  let s = await lire('statut, date_prevue, appointment_id, protocole:protocoles_dermato(statut)')
  // Sans la v119, pas de lien au rendez-vous : toutes les séances sont « sans rendez-vous ».
  if (s.error && colonneAbsente(s.error.code)) s = await lire('statut, date_prevue, protocole:protocoles_dermato(statut)')
  const lignes = (s.error ? [] : (s.data ?? []) as unknown as Ligne[])
    .filter((x) => (Array.isArray(x.protocole) ? x.protocole[0] : x.protocole)?.statut === 'en_cours')

  const ids = lignes.map((x) => x.appointment_id).filter((x): x is string => !!x)
  const rdvRes = ids.length
    ? await supabase.from('appointments').select('id, date, time, status, attendance').in('id', ids).eq('doctor_id', doctor.id)
    : { data: [] as RdvSeance[] }
  const rdvs = new Map(((rdvRes.data ?? []) as RdvSeance[]).map((r) => [r.id, r]))
  const seances = lignes.map((x) => {
    const r = x.appointment_id ? rdvs.get(x.appointment_id) ?? null : null
    return { etat: etatAgendaSeance(x, r, jour), rdvDate: r?.date ?? null }
  })

  const ex = await supabase.from('resultats').select('statut, attendu_le, suivi_fait_le')
    .eq('doctor_id', doctor.id).eq('branche', 'dermato').in('statut', ['attendu', 'recu', 'suivi_requis']).limit(1000)
  const examens = ex.error && (colonneAbsente(ex.error.code) || tableAbsente(ex.error.code)) ? [] : (ex.data ?? [])
  if (s.error && !tableAbsente(s.error.code)) console.error('[À suivre] séances illisibles :', s.error.message)
  if (ex.error && !colonneAbsente(ex.error.code) && !tableAbsente(ex.error.code)) console.error('[À suivre] examens illisibles :', ex.error.message)

  return NextResponse.json(compterASuivre(seances, examens as { statut: string; attendu_le: string | null; suivi_fait_le: string | null }[], jour))
}
