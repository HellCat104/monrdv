// API stock — les LOTS d'un article (v118), et ce qu'ils sont devenus.
//
// Pour chaque lot : ce qu'il en reste, et les actes qui l'ont utilisé, avec
// le patient. C'est la traçabilité qu'on demande le jour où un fabricant
// rappelle un lot : « qui a reçu le lot X ? ». Réservé au médecin, comme tout
// /api/stock — la secrétaire ne voit pas cette page.
import { NextRequest, NextResponse } from 'next/server'
import { requireStockDoctor } from '@/lib/stock-server'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStockDoctor()
  if ('error' in auth) return auth.error
  const { supabase, doctor } = auth.ctx

  const { data: article } = await supabase
    .from('stock_articles').select('id')
    .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
  if (!article) return NextResponse.json({ error: 'Article introuvable' }, { status: 404 })

  const { data: lots, error } = await supabase
    .from('stock_lots')
    .select('id, article_id, numero, peremption, prix_achat, fournisseur, quantite, recu_le')
    .eq('article_id', params.id).eq('doctor_id', doctor.id)
    .order('recu_le', { ascending: false })
    .limit(200)

  if (error) {
    if (tableAbsente(error.code)) return NextResponse.json({ lots: [], utilisations: [], indisponible: true })
    console.error('[Stock] lots illisibles :', error.message)
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }

  const ids = (lots ?? []).map((l) => l.id)
  let utilisations: {
    stock_lot_id: string; quantite: number; date_acte: string | null; libelle: string | null
    patient_id: string; patient: string
  }[] = []
  if (ids.length > 0) {
    const { data: lignes, error: eU } = await supabase
      .from('acte_produits')
      .select('stock_lot_id, quantite, patient_id, acte:actes_patient(date_acte, libelle, statut), patient:patients(first_name, last_name)')
      .eq('doctor_id', doctor.id).in('stock_lot_id', ids).is('retire_le', null)
      .order('created_at', { ascending: false })
      .limit(500)
    if (eU && !colonneAbsente(eU.code)) console.error('[Stock] utilisations des lots illisibles :', eU.message)
    utilisations = ((lignes ?? []) as unknown as {
      stock_lot_id: string; quantite: number; patient_id: string
      acte: { date_acte: string | null; libelle: string | null; statut: string | null } | null
      patient: { first_name: string | null; last_name: string | null } | null
    }[])
      .filter((l) => l.acte?.statut !== 'annule')
      .map((l) => ({
        stock_lot_id: l.stock_lot_id,
        quantite: Number(l.quantite),
        date_acte: l.acte?.date_acte ?? null,
        libelle: l.acte?.libelle ?? null,
        patient_id: l.patient_id,
        patient: `${l.patient?.first_name ?? ''} ${l.patient?.last_name ?? ''}`.trim() || 'Patient',
      }))
  }

  const parLot = new Map<string, number>()
  for (const u of utilisations) parLot.set(u.stock_lot_id, (parLot.get(u.stock_lot_id) ?? 0) + 1)
  return NextResponse.json({
    lots: (lots ?? []).map((l) => ({ ...l, utilisations: parLot.get(l.id) ?? 0 })),
    utilisations,
  })
}
