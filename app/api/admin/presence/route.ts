// GET /api/admin/presence — les 30 derniers jours d'utilisation de chaque
// cabinet (admin seulement). Voir migration v109 et lib/presence.ts.
import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { jourMaroc, derniersJours, resumerPresence, type LignePresence } from '@/lib/presence'

export const dynamic = 'force-dynamic'

const JOURS = 30

export async function GET() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.email !== process.env.ADMIN_EMAIL) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 })
  }

  const fin = jourMaroc()
  const jours = derniersJours(fin, JOURS)
  const admin = createAdminClient()
  const [{ data, error }, { data: premiere }] = await Promise.all([
    admin.from('presence_quotidienne')
      .select('doctor_id, jour, role, derniere')
      .gte('jour', jours[0])
      .limit(20000),
    // Le premier jour suivi : avant lui, une case vide ne veut rien dire.
    admin.from('presence_quotidienne').select('jour').order('jour', { ascending: true }).limit(1).maybeSingle(),
  ])

  const entetes = { 'Cache-Control': 'no-store' }
  if (error) {
    // Migration v109 pas encore passée : la page le dit au lieu d'une erreur.
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return NextResponse.json({ disponible: false }, { headers: entetes })
    }
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }

  return NextResponse.json({
    disponible: true,
    jours,
    premierJour: premiere?.jour ?? fin,
    cabinets: resumerPresence((data ?? []) as LignePresence[], fin, JOURS),
  }, { headers: entetes })
}
