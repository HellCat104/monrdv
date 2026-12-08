// API stock — l'HISTORIQUE de tous les mouvements du cabinet (v118).
//
// Le journal d'un article répond à « pourquoi ce chiffre ? » ; celui-ci à
// « que s'est-il passé cette semaine ? », et surtout « quelles sorties ont
// été confirmées sous zéro, par qui, pourquoi ? » (`?exceptions=1`).
import { NextRequest, NextResponse } from 'next/server'
import { requireStockDoctor, tableStockAbsente } from '@/lib/stock-server'
import { colonneAbsente, lienAbsent } from '@/lib/migrations'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await requireStockDoctor()
  if ('error' in auth) return auth.error
  const { supabase, doctor } = auth.ctx

  let q = supabase
    .from('stock_mouvements')
    .select('id, article_id, sens, quantite, quantite_apres, motif, created_at, lot_id, cout_unitaire, exception_motif, saisi_par, lot:stock_lots(numero), article:stock_articles(nom, unite)')
    .eq('doctor_id', doctor.id)
  if (req.nextUrl.searchParams.get('exceptions') === '1') q = q.not('exception_motif', 'is', null)
  const { data, error } = await q.order('created_at', { ascending: false }).limit(200)

  if (error) {
    if (colonneAbsente(error.code) || lienAbsent(error.code) || tableStockAbsente(error)) {
      return NextResponse.json({ mouvements: [], indisponible: true })
    }
    console.error('[Stock] historique illisible :', error.message)
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }

  const mouvements = ((data ?? []) as unknown as Record<string, unknown>[]).map((m) => {
    const lot = m.lot as { numero?: string } | null
    const article = m.article as { nom?: string; unite?: string } | null
    const { lot: _l, article: _a, ...reste } = m
    void _l; void _a
    return { ...reste, lot_numero: lot?.numero ?? null, article_nom: article?.nom ?? null, article_unite: article?.unite ?? null }
  })
  return NextResponse.json({ mouvements })
}
