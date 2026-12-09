// API — la RENTABILITÉ du cabinet de dermatologie (phase 8).
//
// Lit, pour la période demandée et les six derniers mois : les rendez-vous
// (facturé, encaissé, reste), les versements sur devis, les avoirs, les actes
// dermatologiques et leurs produits, les sorties de stock. Tout le calcul est
// dans lib/finances-dermato.ts ; cette route ne fait que lire, cloisonnée au
// médecin connecté (RLS + `.eq('doctor_id', …)`).
//
// Réservé au forfait qui ouvre les Statistiques, et aux dermatologues.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { specialitesDu, isDermatoDoctor } from '@/types'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import {
  coutConsommables, jourMarocDe, moisPrecedents, rentabiliteActes, serieMensuelle, syntheseArgent,
  type ActeFinance, type AvoirEmis, type ProduitFinance, type RdvFinance, type SortieStock, type VersementDevis,
} from '@/lib/finances-dermato'

export const dynamic = 'force-dynamic'

const JOUR = /^\d{4}-\d{2}-\d{2}$/
const LIMITE = 5000

export async function GET(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const { data: doctor } = await supabase
    .from('doctors').select('id, plan, specialty, specialties').eq('email', user.email).single()
  if (!doctor) return NextResponse.json({ error: 'Médecin introuvable' }, { status: 404 })
  if (!canAccess(doctor.plan, 'records') || !isDermatoDoctor(specialitesDu(doctor))) {
    return NextResponse.json({ error: 'Réservé aux dermatologues' }, { status: 403 })
  }

  const aujourdhui = jourMarocDe(new Date().toISOString())
  const p = req.nextUrl.searchParams
  const debut = JOUR.test(p.get('debut') ?? '') ? p.get('debut')! : `${aujourdhui.slice(0, 7)}-01`
  const finDemandee = JOUR.test(p.get('fin') ?? '') ? p.get('fin')! : aujourdhui
  if (debut > finDemandee) return NextResponse.json({ error: 'Période invalide' }, { status: 400 })
  // Une période ouverte (« Tout ») se borne à ce qui existe : rien après aujourd'hui.
  const fin = finDemandee > aujourdhui ? aujourdhui : finDemandee

  // La fenêtre lue couvre la période ET les six derniers mois de l'évolution.
  const mois = moisPrecedents(aujourdhui.slice(0, 7), 6)
  // « Tout » commence en 2000 : MonRDV n'a rien d'antérieur, et une date de
  // l'an 0 ne se convertit pas proprement en horodatage.
  const debutCalcul = debut < '2000-01-01' ? '2000-01-01' : debut
  const de = [debutCalcul, `${mois[0]}-01`].sort()[0]
  const a = aujourdhui
  // Les horodatages se bornent large (un jour de marge de chaque côté) : le
  // tri fin par jour marocain se fait dans le calcul.
  const veille = (j: string) => new Date(Date.parse(`${j}T00:00:00Z`) - 86400000).toISOString()
  const lendemain = (j: string) => new Date(Date.parse(`${j}T00:00:00Z`) + 2 * 86400000).toISOString()

  const [rdvRes, devRes, avRes, actRes, artRes] = await Promise.all([
    supabase.from('appointments').select('date, amount_due, amount_paid, paid_at')
      .eq('doctor_id', doctor.id).neq('status', 'cancelled').gte('date', de).lte('date', a).limit(LIMITE),
    supabase.from('quote_payments').select('amount, paid_at')
      .eq('doctor_id', doctor.id).gte('paid_at', veille(de)).lte('paid_at', lendemain(a)).limit(LIMITE),
    supabase.from('credit_notes').select('amount, created_at')
      .eq('doctor_id', doctor.id).gte('created_at', veille(de)).lte('created_at', lendemain(a)).limit(LIMITE),
    supabase.from('actes_patient').select('id, date_acte, type_acte, categorie_acte, prix, cout, statut')
      .eq('doctor_id', doctor.id).not('type_acte', 'is', null).gte('date_acte', de).lte('date_acte', a).limit(LIMITE),
    supabase.from('stock_articles').select('id, prix_achat').eq('doctor_id', doctor.id).limit(LIMITE),
  ])
  if (rdvRes.error) {
    console.error('[Rentabilité] rendez-vous illisibles :', rdvRes.error.message)
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }
  // Des encaissements de rendez-vous payés AVANT la fenêtre mais réglés
  // dedans existent ; on relit donc aussi les rendez-vous payés dans la
  // fenêtre, quelle que soit leur date.
  const payesRes = await supabase.from('appointments').select('date, amount_due, amount_paid, paid_at')
    .eq('doctor_id', doctor.id).neq('status', 'cancelled').lt('date', de)
    .gte('paid_at', veille(de)).limit(LIMITE)

  const actes: ActeFinance[] = ((actRes.data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: String(x.id), date_acte: String(x.date_acte), type_acte: (x.type_acte as string) ?? null,
    categorie_acte: (x.categorie_acte as string) ?? null, prix: Number(x.prix ?? 0),
    cout: x.cout === null || x.cout === undefined ? null : Number(x.cout), statut: (x.statut as string) ?? null,
  }))
  if (actRes.error && !colonneAbsente(actRes.error.code)) console.error('[Rentabilité] actes illisibles :', actRes.error.message)

  // Les produits des actes, par paquets (une URL trop longue serait refusée).
  const produits: ProduitFinance[] = []
  const ids = actes.map((x) => x.id)
  let coutFige = true
  for (let i = 0; i < ids.length; i += 150) {
    const paquet = ids.slice(i, i + 150)
    let r = await supabase.from('acte_produits').select('acte_id, article_id, quantite, cout_unitaire, retire_le')
      .eq('doctor_id', doctor.id).in('acte_id', paquet)
    if (r.error && colonneAbsente(r.error.code)) {
      coutFige = false
      r = await supabase.from('acte_produits').select('acte_id, article_id, quantite, retire_le')
        .eq('doctor_id', doctor.id).in('acte_id', paquet) as typeof r
    }
    if (r.error) { if (!tableAbsente(r.error.code)) console.error('[Rentabilité] produits illisibles :', r.error.message); break }
    for (const x of (r.data ?? []) as Record<string, unknown>[]) {
      produits.push({
        acte_id: String(x.acte_id), article_id: (x.article_id as string) ?? null, quantite: Number(x.quantite ?? 0),
        cout_unitaire: x.cout_unitaire === null || x.cout_unitaire === undefined ? null : Number(x.cout_unitaire),
        retire_le: (x.retire_le as string) ?? null,
      })
    }
  }

  // Les sorties de stock hors actes (v118 : reliées ou non à un acte).
  let sorties: SortieStock[] = []
  let sortiesLues = true
  {
    let r = await supabase.from('stock_mouvements').select('created_at, quantite, cout_unitaire, article_id, motif, acte_produit_id')
      .eq('doctor_id', doctor.id).eq('sens', 'sortie').gte('created_at', veille(de)).lte('created_at', lendemain(a)).limit(LIMITE)
    if (r.error && colonneAbsente(r.error.code)) {
      r = await supabase.from('stock_mouvements').select('created_at, quantite, article_id, motif')
        .eq('doctor_id', doctor.id).eq('sens', 'sortie').gte('created_at', veille(de)).lte('created_at', lendemain(a)).limit(LIMITE) as typeof r
    }
    if (r.error) { sortiesLues = false; if (!tableAbsente(r.error.code)) console.error('[Rentabilité] sorties illisibles :', r.error.message) }
    sorties = ((r.data ?? []) as Record<string, unknown>[]).map((x) => ({
      created_at: String(x.created_at), quantite: Number(x.quantite ?? 0),
      cout_unitaire: x.cout_unitaire === null || x.cout_unitaire === undefined ? null : Number(x.cout_unitaire),
      article_id: String(x.article_id), motif: (x.motif as string) ?? null,
      acte_produit_id: (x.acte_produit_id as string) ?? null,
    }))
  }

  const prixArticles: Record<string, number | null> = {}
  for (const x of (artRes.data ?? []) as { id: string; prix_achat: number | null }[]) {
    prixArticles[x.id] = x.prix_achat === null ? null : Number(x.prix_achat)
  }

  const rdvs = [...((rdvRes.data ?? []) as RdvFinance[]), ...((payesRes.data ?? []) as RdvFinance[])]
  const versements = (devRes.data ?? []) as VersementDevis[]
  const avoirs = (avRes.data ?? []) as AvoirEmis[]

  return NextResponse.json({
    periode: { debut: debutCalcul, fin },
    argent: syntheseArgent(rdvs, versements, avoirs, debutCalcul, fin),
    consommables: coutConsommables(actes, produits, sorties, prixArticles, debutCalcul, fin),
    rentabilite: rentabiliteActes(actes, produits, prixArticles, debutCalcul, fin),
    evolution: serieMensuelle({ rdvs, versements, avoirs, actes, produits, sorties, prixArticles }, aujourdhui.slice(0, 7), 6),
    // Ce qui manque pour des chiffres complets, dit à l'écran.
    limites: {
      coutFige,
      sortiesLues,
      tronque: [rdvRes, actRes].some((r) => (r.data?.length ?? 0) >= LIMITE),
      depuis: de,
    },
  })
}
