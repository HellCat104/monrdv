// Les FINANCES du dermatologue (phase 8) — ce que l'onglet « Rentabilité »
// des Statistiques affiche, calculé en un seul endroit.
//
// ── DEUX CHIFFRES QU'ON NE CONFOND JAMAIS ───────────────────────────────────
//
// • FACTURÉ : ce qui est dû pour les rendez-vous de la période (le montant
//   attendu, actes ajoutés compris), plus les versements sur devis (facturés
//   au moment où ils sont payés), moins les avoirs émis. Rattaché à la DATE
//   DU RENDEZ-VOUS.
// • ENCAISSÉ : l'argent réellement reçu, rattaché à la DATE DU PAIEMENT —
//   exactement les « Recettes » de l'onglet Comptabilité.
//
// Un rendez-vous de décembre payé en janvier est facturé en décembre et
// encaissé en janvier. Les deux chiffres ne se soustraient donc pas l'un de
// l'autre ; le reste à encaisser se lit sur les rendez-vous eux-mêmes.
//
// ── LE COÛT DES CONSOMMABLES ────────────────────────────────────────────────
//
// Ce qui est SORTI du stock, au prix d'achat figé au moment de la sortie
// (v118 : celui du lot, sinon de l'article ; avant la v118, le prix actuel de
// l'article) : les produits des actes, plus les autres sorties (consultations,
// pertes, périmés jetés). Ce n'est pas la même chose que les ACHATS, qui sont
// des dépenses (onglet Comptabilité). Un prix inconnu n'est pas un prix nul :
// les lignes sans prix sont comptées à part, jamais additionnées à zéro.

import { LIBELLES_CATEGORIE, libelleType } from '@/lib/actes-dermato'

export interface RdvFinance {
  date: string
  amount_due: number | null
  amount_paid: number | null
  paid_at: string | null
}

export interface VersementDevis { amount: number; paid_at: string }
export interface AvoirEmis { amount: number; created_at: string }

export interface ActeFinance {
  id: string
  date_acte: string
  type_acte: string | null
  categorie_acte: string | null
  prix: number
  /** Autres frais saisis (machine, sous-traitance…). */
  cout: number | null
  statut: string | null
}

export interface ProduitFinance {
  acte_id: string
  article_id: string | null
  quantite: number
  cout_unitaire: number | null
  retire_le: string | null
}

export interface SortieStock {
  created_at: string
  quantite: number
  cout_unitaire: number | null
  article_id: string
  motif: string | null
  /** v118 : la sortie a été faite pour un produit d'acte (déjà compté). */
  acte_produit_id: string | null
}

const arrondi = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

/** Le jour au Maroc d'un horodatage (« AAAA-MM-JJ »). */
export function jourMarocDe(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

export const dansPeriode = (jour: string, debut: string, fin: string) => jour >= debut && jour <= fin

/** Ce que le rendez-vous facture : le montant attendu, ou, s'il n'a jamais
 *  été fixé, ce qui a été payé. */
export function factureDuRdv(r: RdvFinance): number {
  return num(r.amount_due) ?? num(r.amount_paid) ?? 0
}

/** Le jour de l'encaissement : celui du paiement, à défaut celui du rendez-vous
 *  (même règle que l'onglet Comptabilité). */
export function jourEncaissement(r: RdvFinance): string {
  return r.paid_at ? jourMarocDe(r.paid_at) : r.date
}

/** Une sortie d'avant la v118 faite pour un acte : son coût est déjà dans
 *  celui de l'acte. On la reconnaît à son motif, écrit par la base. */
export function sortieDejaDansUnActe(s: SortieStock): boolean {
  return !!s.acte_produit_id || /^Acte du \d\d\/\d\d\/\d{4} — /.test(s.motif ?? '')
}

/** Le prix unitaire retenu : figé (v118), sinon le prix actuel de l'article. */
export function prixRetenu(coutUnitaire: number | null, articleId: string | null, prixArticles: Record<string, number | null>): number | null {
  if (coutUnitaire !== null && coutUnitaire !== undefined) return Number(coutUnitaire)
  if (!articleId) return null
  const p = prixArticles[articleId]
  return p === null || p === undefined ? null : Number(p)
}

// ── Facturé, encaissé, reste ────────────────────────────────────────────────

export interface Synthese {
  facture: number
  avoirs: number
  encaisse: number
  resteAEncaisser: number
  rdvAvecReste: number
}

export function syntheseArgent(
  rdvs: RdvFinance[], versements: VersementDevis[], avoirs: AvoirEmis[], debut: string, fin: string,
): Synthese {
  let facture = 0, encaisse = 0, reste = 0, avecReste = 0
  for (const r of rdvs) {
    if (dansPeriode(r.date, debut, fin)) {
      facture += factureDuRdv(r)
      const du = num(r.amount_due) ?? 0
      const paye = num(r.amount_paid) ?? 0
      if (du > paye) { reste += du - paye; avecReste++ }
    }
    if (num(r.amount_paid) !== null && dansPeriode(jourEncaissement(r), debut, fin)) encaisse += Number(r.amount_paid)
  }
  for (const v of versements) {
    if (dansPeriode(jourMarocDe(v.paid_at), debut, fin)) {
      facture += Number(v.amount ?? 0)
      encaisse += Number(v.amount ?? 0)
    }
  }
  const totalAvoirs = avoirs
    .filter((a) => dansPeriode(jourMarocDe(a.created_at), debut, fin))
    .reduce((s, a) => s + Number(a.amount ?? 0), 0)
  return {
    facture: arrondi(facture - totalAvoirs),
    avoirs: arrondi(totalAvoirs),
    encaisse: arrondi(encaisse),
    resteAEncaisser: arrondi(reste),
    rdvAvecReste: avecReste,
  }
}

// ── Coût des consommables ───────────────────────────────────────────────────

export interface CoutConsommables {
  actes: number
  autres: number
  total: number
  /** Lignes (produits d'actes ou sorties) sans prix d'achat connu. */
  sansPrix: number
}

export function coutConsommables(
  actes: ActeFinance[], produits: ProduitFinance[], sorties: SortieStock[],
  prixArticles: Record<string, number | null>, debut: string, fin: string,
): CoutConsommables {
  const actesRetenus = new Set(actes.filter((a) => a.statut !== 'annule' && dansPeriode(a.date_acte, debut, fin)).map((a) => a.id))
  let cActes = 0, cAutres = 0, sansPrix = 0
  for (const p of produits) {
    if (p.retire_le || !p.article_id || !actesRetenus.has(p.acte_id)) continue
    const u = prixRetenu(p.cout_unitaire, p.article_id, prixArticles)
    if (u === null) { sansPrix++; continue }
    cActes += u * Number(p.quantite)
  }
  for (const s of sorties) {
    if (sortieDejaDansUnActe(s) || !dansPeriode(jourMarocDe(s.created_at), debut, fin)) continue
    const u = prixRetenu(s.cout_unitaire, s.article_id, prixArticles)
    if (u === null) { sansPrix++; continue }
    cAutres += u * Number(s.quantite)
  }
  return { actes: arrondi(cActes), autres: arrondi(cAutres), total: arrondi(cActes + cAutres), sansPrix }
}

// ── Rentabilité des actes ───────────────────────────────────────────────────

export interface LigneRentabilite {
  cle: string
  libelle: string
  nombre: number
  /** Somme des prix des actes réalisés (pas forcément encaissés). */
  prix: number
  coutProduits: number
  autresFrais: number
  cout: number
  marge: number
  /** Marge / prix, en %. null si le prix total est nul. */
  tauxMarge: number | null
  /** Actes dont un produit du stock n'a pas de prix d'achat connu : leur
   *  coût est sous-estimé, on le dit. */
  coutIncomplet: number
}

function ligneVide(cle: string, libelle: string): LigneRentabilite {
  return { cle, libelle, nombre: 0, prix: 0, coutProduits: 0, autresFrais: 0, cout: 0, marge: 0, tauxMarge: null, coutIncomplet: 0 }
}

function finir(l: LigneRentabilite): LigneRentabilite {
  const prix = arrondi(l.prix), cp = arrondi(l.coutProduits), af = arrondi(l.autresFrais)
  const cout = arrondi(cp + af)
  const marge = arrondi(prix - cout)
  return { ...l, prix, coutProduits: cp, autresFrais: af, cout, marge, tauxMarge: prix > 0 ? Math.round((marge / prix) * 100) : null }
}

export interface Rentabilite {
  parType: LigneRentabilite[]
  parCategorie: LigneRentabilite[]
  total: LigneRentabilite
}

export function rentabiliteActes(
  actes: ActeFinance[], produits: ProduitFinance[], prixArticles: Record<string, number | null>, debut: string, fin: string,
): Rentabilite {
  const parActe = new Map<string, ProduitFinance[]>()
  for (const p of produits) {
    if (p.retire_le || !p.article_id) continue
    if (!parActe.has(p.acte_id)) parActe.set(p.acte_id, [])
    parActe.get(p.acte_id)!.push(p)
  }
  const types = new Map<string, LigneRentabilite>()
  const cats = new Map<string, LigneRentabilite>()
  const total = ligneVide('total', 'Tous les actes')

  for (const a of actes) {
    if (a.statut === 'annule' || !a.type_acte || !dansPeriode(a.date_acte, debut, fin)) continue
    let cp = 0, incomplet = false
    for (const p of parActe.get(a.id) ?? []) {
      const u = prixRetenu(p.cout_unitaire, p.article_id, prixArticles)
      if (u === null) { incomplet = true; continue }
      cp += u * Number(p.quantite)
    }
    const af = num(a.cout) ?? 0
    const cleCat = a.categorie_acte === 'esthetique' ? 'esthetique' : 'medical'
    const lignes = [
      types.get(a.type_acte) ?? (types.set(a.type_acte, ligneVide(a.type_acte, libelleType(a.type_acte))), types.get(a.type_acte)!),
      cats.get(cleCat) ?? (cats.set(cleCat, ligneVide(cleCat, LIBELLES_CATEGORIE[cleCat])), cats.get(cleCat)!),
      total,
    ]
    for (const l of lignes) {
      l.nombre++
      l.prix += Number(a.prix ?? 0)
      l.coutProduits += cp
      l.autresFrais += af
      if (incomplet) l.coutIncomplet++
    }
  }
  const tri = (x: LigneRentabilite, y: LigneRentabilite) => y.prix - x.prix || x.libelle.localeCompare(y.libelle, 'fr')
  return {
    parType: Array.from(types.values()).map(finir).sort(tri),
    parCategorie: Array.from(cats.values()).map(finir).sort(tri),
    total: finir(total),
  }
}

// ── Évolution mensuelle ─────────────────────────────────────────────────────

export interface Mois { mois: string; facture: number; encaisse: number; consommables: number }

/** Les `n` mois qui se terminent par `dernierMois` (« AAAA-MM »), du plus
 *  ancien au plus récent. Calcul de calendrier pur : aucun fuseau. */
export function moisPrecedents(dernierMois: string, n: number): string[] {
  const [y, m] = dernierMois.split('-').map(Number)
  const out: string[] = []
  for (let k = n - 1; k >= 0; k--) {
    const t = y * 12 + (m - 1) - k
    out.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`)
  }
  return out
}

/** Dernier jour d'un mois « AAAA-MM ». */
export function finDeMois(mois: string): string {
  const [y, m] = mois.split('-').map(Number)
  const j = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${mois}-${String(j).padStart(2, '0')}`
}

export function serieMensuelle(
  donnees: {
    rdvs: RdvFinance[]; versements: VersementDevis[]; avoirs: AvoirEmis[]
    actes: ActeFinance[]; produits: ProduitFinance[]; sorties: SortieStock[]
    prixArticles: Record<string, number | null>
  },
  dernierMois: string, n = 6,
): Mois[] {
  return moisPrecedents(dernierMois, n).map((mois) => {
    const debut = `${mois}-01`, fin = finDeMois(mois)
    const s = syntheseArgent(donnees.rdvs, donnees.versements, donnees.avoirs, debut, fin)
    const c = coutConsommables(donnees.actes, donnees.produits, donnees.sorties, donnees.prixArticles, debut, fin)
    return { mois, facture: s.facture, encaisse: s.encaisse, consommables: c.total }
  })
}
