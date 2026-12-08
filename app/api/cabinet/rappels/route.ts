// Les patients à rappeler, côté SECRÉTAIRE — BRANCHE DERMATOLOGIE (phase 9).
//
// Les rappels de suivi (« revoir dans 6 mois », contrôle après traitement,
// suivi d'un examen) ne s'affichaient que chez le médecin, sur son tableau de
// bord. Or c'est la secrétaire qui décroche et qui fixe le rendez-vous — et un
// patient sans e-mail (statut « à rappeler ») ne sera prévenu par personne
// d'autre que le cabinet.
//
// Ce qu'elle voit : le nom, le téléphone, l'échéance. JAMAIS le motif du
// rappel : « surveillance mélanome » est une information médicale, que le
// médecin seul lit sur son tableau de bord. Ce qu'elle fait : « Traité »,
// quand le patient est joint ou son rendez-vous pris — la même écriture que le
// bouton du médecin.
import { NextResponse, type NextRequest } from 'next/server'
import { format, addDays } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/server'
import { getContexteAccueil } from '@/lib/cabinet'
import { canAccess } from '@/lib/plan'
import { isDermatoDoctor, specialitesDu } from '@/types'
import { tableAbsente, colonneAbsente } from '@/lib/migrations'
import { getNowInMaroc } from '@/lib/utils'

export const dynamic = 'force-dynamic'

/** Mêmes bornes que l'encart du médecin (api/recalls). */
const RAPPELS_OUVERTS = ['pending', 'a_rappeler']
const HORIZON_JOURS = 7

async function contexte(req: NextRequest) {
  const ctx = await getContexteAccueil(req)
  if (!ctx) return { erreur: NextResponse.json({ error: 'Non autorisé' }, { status: 401 }) }
  const admin = createAdminClient()
  const { data: doc } = await admin.from('doctors').select('plan, specialty, specialties').eq('id', ctx.doctor.id).maybeSingle()
  const dermato = !!doc && canAccess(doc.plan, 'records') && isDermatoDoctor(specialitesDu(doc))
  return { ctx, admin, dermato }
}

export async function GET(req: NextRequest) {
  const c = await contexte(req)
  if ('erreur' in c) return c.erreur
  const { ctx, admin, dermato } = c
  // Le téléphone du patient est une coordonnée : il faut la permission des
  // fiches patients, en plus de l'agenda.
  if (!dermato || !ctx.permissions.agenda || !ctx.permissions.patients_contact) return NextResponse.json({ rappels: [] })

  const limite = format(addDays(getNowInMaroc(), HORIZON_JOURS), 'yyyy-MM-dd')
  const { data, error } = await admin.from('recalls')
    .select('id, due_date, status, patient:patients(first_name, last_name, phone)')
    .eq('doctor_id', ctx.doctor.id).in('status', RAPPELS_OUVERTS).lte('due_date', limite)
    .order('due_date', { ascending: true }).limit(100)
  if (error) {
    if (tableAbsente(error.code) || colonneAbsente(error.code)) return NextResponse.json({ rappels: [] })
    console.error('[Cabinet] rappels illisibles :', error.message)
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }
  return NextResponse.json({ rappels: data ?? [], peutTraiter: ctx.permissions.manage_appointments })
}

export async function PATCH(req: NextRequest) {
  const c = await contexte(req)
  if ('erreur' in c) return c.erreur
  const { ctx, admin, dermato } = c
  if (!dermato || !ctx.permissions.agenda || !ctx.permissions.patients_contact || !ctx.permissions.manage_appointments) {
    return NextResponse.json({ error: 'Permission manquante' }, { status: 403 })
  }
  const body = await req.json().catch(() => ({}))
  const id = /^[0-9a-f-]{36}$/i.test(String(body.id ?? '')) ? String(body.id) : ''
  if (!id) return NextResponse.json({ error: 'Rappel manquant' }, { status: 400 })

  // Cabinet ET statut ouvert : un identifiant deviné ne touche rien ailleurs,
  // et deux clics ne referment pas deux fois.
  const { data, error } = await admin.from('recalls').update({ status: 'done' })
    .eq('id', id).eq('doctor_id', ctx.doctor.id).in('status', RAPPELS_OUVERTS)
    .select('id, status').maybeSingle()
  if (error) {
    console.error('[Cabinet] rappel non modifié :', error.message)
    return NextResponse.json({ error: 'Modification impossible' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Rappel introuvable ou déjà traité' }, { status: 404 })
  return NextResponse.json(data)
}
