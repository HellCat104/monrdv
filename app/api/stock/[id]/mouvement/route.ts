// API stock — le JOURNAL d'un article, et le seul chemin vers sa quantité.
//
// ── POURQUOI UNE FONCTION SQL ───────────────────────────────────────────────
//
// Un mouvement, ce sont deux écritures : la ligne de journal et la nouvelle
// quantité. Faites depuis ici, l'une peut réussir et l'autre échouer, et le
// compte ne correspond plus à son histoire. `stock_mouvement()` (v88) les fait
// dans la même transaction, sous verrou de ligne — sans quoi le médecin au
// fauteuil et la secrétaire au comptoir lisent le même « 12 » et écrivent
// tous les deux « 11 ».
//
// Elle est SECURITY INVOKER : la RLS s'applique comme pour n'importe quelle
// requête, et un article d'un autre cabinet reste invisible.
import { NextRequest, NextResponse } from 'next/server'
import { requireStockDoctor, tableStockAbsente, STOCK_NON_ACTIVE, LOTS_NON_ACTIFS, refusMouvement } from '@/lib/stock-server'
import { colonneAbsente, lienAbsent } from '@/lib/migrations'

export const dynamic = 'force-dynamic'

const SENS = ['entree', 'sortie', 'inventaire']

// GET — le journal de l'article, du plus récent au plus ancien.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStockDoctor()
  if ('error' in auth) return auth.error
  const { supabase, doctor } = auth.ctx

  // L'article d'abord : sans ce contrôle, un identifiant inconnu — ou celui
  // d'un autre cabinet — recevait un journal vide avec un 200, là où toutes
  // les autres adresses répondent « introuvable ». Aucune donnée ne fuyait
  // (la requête est cloisonnée), mais deux réponses différentes pour la même
  // situation finissent par tromper celui qui relit le code.
  const { data: article } = await supabase
    .from('stock_articles').select('id')
    .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
  if (!article) return NextResponse.json({ error: 'Article introuvable' }, { status: 404 })

  const lire = (champs: string) => supabase
    .from('stock_mouvements')
    .select(champs)
    .eq('article_id', params.id).eq('doctor_id', doctor.id)
    .order('created_at', { ascending: false })
    .limit(100)

  const BASE = 'id, article_id, sens, quantite, quantite_apres, motif, created_at'
  // Lot, coût, exception (v118) ; sans la migration, le journal d'avant.
  let { data, error } = await lire(`${BASE}, lot_id, cout_unitaire, exception_motif, saisi_par, lot:stock_lots(numero)`)
  if (error && (colonneAbsente(error.code) || lienAbsent(error.code) || error.code === 'PGRST205' || error.code === '42P01')) {
    ;({ data, error } = await lire(BASE))
  }

  if (error) {
    if (tableStockAbsente(error)) return NextResponse.json({ mouvements: [], indisponible: true })
    console.error('[Stock] journal illisible :', error.message)
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }
  const mouvements = ((data ?? []) as unknown as Record<string, unknown>[]).map((m) => {
    const lot = m.lot as { numero?: string } | null | undefined
    const { lot: _l, ...reste } = m
    void _l
    return { ...reste, lot_numero: lot?.numero ?? null }
  })
  return NextResponse.json({ mouvements })
}

// POST — { sens, quantite, motif }.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStockDoctor()
  if ('error' in auth) return auth.error
  const { supabase, doctor } = auth.ctx

  const body = await req.json().catch(() => ({}))
  const sens = String(body.sens ?? '')
  if (!SENS.includes(sens)) return NextResponse.json({ error: 'Sens de mouvement inconnu.' }, { status: 400 })

  const qte = Number(body.quantite)
  if (!Number.isFinite(qte) || qte <= 0) {
    return NextResponse.json({ error: 'La quantité doit être supérieure à zéro.' }, { status: 400 })
  }

  // L'article doit appartenir au cabinet. La RLS le dirait aussi, mais la
  // fonction répondrait par une exception SQL là où on veut un 404 clair.
  const { data: article, error: eLecture } = await supabase
    .from('stock_articles').select('id, nom, quantite, unite')
    .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()

  if (eLecture && tableStockAbsente(eLecture)) {
    return NextResponse.json({ error: STOCK_NON_ACTIVE }, { status: 503 })
  }
  if (!article) return NextResponse.json({ error: 'Article introuvable' }, { status: 404 })

  const motif = body.motif ? String(body.motif).slice(0, 300) : null
  const lotId = typeof body.lot_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.lot_id) ? body.lot_id : null
  const exception = body.exception ? String(body.exception).trim().slice(0, 300) : ''
  const nouveauLot = sens === 'entree' && body.lot && typeof body.lot === 'object' ? body.lot : null

  // Trois appels possibles. Les paramètres de la v118 ne sont transmis que
  // s'ils servent : un mouvement ordinaire reste valide sans la migration.
  let data: unknown
  let error: { code?: string; message?: string } | null
  if (nouveauLot) {
    const numero = String(nouveauLot.numero ?? '').trim()
    if (!numero) return NextResponse.json({ error: 'Indiquez le numéro de lot.' }, { status: 400 })
    const prix = nouveauLot.prix === undefined || nouveauLot.prix === null || nouveauLot.prix === '' ? null : Number(nouveauLot.prix)
    if (prix !== null && (!Number.isFinite(prix) || prix < 0)) {
      return NextResponse.json({ error: 'Prix d’achat illisible.' }, { status: 400 })
    }
    ;({ data, error } = await supabase.rpc('stock_entree_lot', {
      p_article: params.id,
      p_numero: numero.slice(0, 60),
      p_peremption: /^\d{4}-\d{2}-\d{2}$/.test(String(nouveauLot.peremption ?? '')) ? String(nouveauLot.peremption) : null,
      p_qte: qte,
      p_prix: prix,
      p_fournisseur: nouveauLot.fournisseur ? String(nouveauLot.fournisseur).slice(0, 120) : null,
      p_motif: motif,
    }))
  } else {
    ;({ data, error } = await supabase.rpc('stock_mouvement', {
      p_article: params.id,
      p_sens: sens,
      p_qte: qte,
      p_motif: motif,
      ...(lotId ? { p_lot: lotId } : {}),
      ...(exception ? { p_exception: exception } : {}),
    }))
  }

  if (error) {
    const refus = refusMouvement(error)
    if (refus) return refus
    if ((nouveauLot || lotId || exception) && (error.code === 'PGRST202' || error.code === '42883')) {
      return NextResponse.json({ error: LOTS_NON_ACTIFS }, { status: 503 })
    }
    if (tableStockAbsente(error)) return NextResponse.json({ error: STOCK_NON_ACTIVE }, { status: 503 })
    console.error('[Stock] mouvement refusé :', error.message)
    return NextResponse.json({ error: 'Le mouvement n’a pas pu être enregistré' }, { status: 500 })
  }

  // La fonction renvoie l'article à jour. On le relit au besoin : l'écran doit
  // afficher le nombre qui est EN BASE, pas celui qu'il avait calculé.
  const article2 = (Array.isArray(data) ? data[0] : data) as { nom: string; quantite: number } | null
  if (!article2) {
    const { data: relu } = await supabase
      .from('stock_articles').select('id, nom, quantite, unite, seuil_alerte, peremption')
      .eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
    return NextResponse.json({ article: relu })
  }

  // Hors dermatologie, une sortie plus grande que le stock n'est jamais
  // refusée — refuser au fauteuil ferait abandonner le module. Le compte
  // descend sous zéro, ce qui est l'alerte elle-même. Chez le dermatologue,
  // elle n'arrive ici qu'après confirmation motivée (v118) : le message
  // reste juste.
  const avertissement = Number(article2.quantite) < 0
    ? `Le compte de « ${article2.nom} » est passé sous zéro : corrigez-le par un inventaire.`
    : null

  return NextResponse.json({ article: article2, avertissement })
}
