// Le STOCK du cabinet — ce qu'on en déduit, en un seul endroit.
//
// L'intérêt d'un stock n'est pas de connaître un chiffre, c'est de savoir
// QUAND IL FAUT COMMANDER. Tout ce module sert à répondre à cette question, et
// les écrans ne font que l'afficher : l'état d'un article est calculé ici, pas
// recopié dans trois composants qui finiraient par ne plus dire la même chose.
//
// Aucun catalogue, aucun fournisseur, aucun tarif n'est livré. Les catégories
// ci-dessous servent à RANGER ; le praticien peut en saisir une autre.

import { CATEGORIES_STOCK_DERMATO } from '@/lib/dermato'

export interface ArticleStock {
  id: string
  nom: string
  categorie?: string | null
  reference?: string | null
  fournisseur?: string | null
  unite: string
  quantite: number
  seuil_alerte?: number | null
  peremption?: string | null
  prix_achat?: number | null
  notes?: string | null
  actif?: boolean
  updated_at?: string | null
  /** v118 : chaque entrée porte un n° de lot (dermatologie). */
  suivi_lots?: boolean
}

export type SensMouvement = 'entree' | 'sortie' | 'inventaire'

export interface MouvementStock {
  id: string
  article_id: string
  sens: SensMouvement
  quantite: number
  quantite_apres: number
  motif?: string | null
  created_at: string
  /** v118 */
  lot_id?: string | null
  lot_numero?: string | null
  cout_unitaire?: number | null
  exception_motif?: string | null
  saisi_par?: string | null
  article_nom?: string | null
  article_unite?: string | null
}

export const SENS_LABEL: Record<SensMouvement, string> = {
  entree: 'Entrée',
  sortie: 'Sortie',
  inventaire: 'Inventaire',
}

// ── LES UNITÉS ──────────────────────────────────────────────────────────────
//
// On ne compte pas les cartouches d'anesthésique comme les gants. Des
// suggestions, pas une liste fermée : le praticien écrit la sienne.
export const UNITES_STOCK = [
  'unité', 'boîte', 'seringue', 'cartouche', 'flacon', 'tube',
  'paire', 'sachet', 'rouleau', 'blister', 'kit', 'gramme', 'millilitre',
]

// ── LES CATÉGORIES (cabinet dentaire) ───────────────────────────────────────
export const CATEGORIES_STOCK_DENTAIRE = [
  'Anesthésie',
  'Restauration et composites',
  'Endodontie',
  'Empreintes et prothèse',
  'Chirurgie et sutures',
  'Rotatif et instruments',
  'Hygiène et stérilisation',
  'Consommables',
  'Radiologie',
  'Pharmacie et urgence',
  'Administratif',
]

/** Les catégories proposées à cette spécialité. Le module est générique : seuls
 *  les intitulés changent, et un cabinet qui n'est pas dentaire garde une liste
 *  neutre plutôt qu'« Endodontie ». */
export function categoriesStock(dentaire: boolean, dermato = false): string[] {
  if (dermato) return CATEGORIES_STOCK_DERMATO
  return dentaire
    ? CATEGORIES_STOCK_DENTAIRE
    : ['Consommables', 'Hygiène et stérilisation', 'Pharmacie et urgence', 'Administratif']
}

// ── L'ÉTAT D'UN ARTICLE ─────────────────────────────────────────────────────
//
// 'negatif'  : le compte est descendu sous zéro. Ce n'est pas un stock, c'est
//              un comptage faux — une sortie au fauteuil n'est jamais refusée
//              (voir la v88), et le nombre négatif est l'alerte elle-même.
// 'rupture'  : il n'en reste rien.
// 'bas'      : au seuil que LE PRATICIEN a fixé, ou en dessous.
// 'ok'       : rien à signaler.
export type EtatStock = 'negatif' | 'rupture' | 'bas' | 'ok'

export function etatArticle(a: ArticleStock): EtatStock {
  const q = Number(a.quantite ?? 0)
  if (q < 0) return 'negatif'
  if (q === 0) return 'rupture'
  const seuil = a.seuil_alerte == null ? null : Number(a.seuil_alerte)
  if (seuil != null && q <= seuil) return 'bas'
  return 'ok'
}

/** Faut-il commander cet article ? La question que pose le praticien. */
export function aCommander(a: ArticleStock): boolean {
  return etatArticle(a) !== 'ok'
}

export const ETAT_LABEL: Record<EtatStock, string> = {
  negatif: 'Compte à corriger',
  rupture: 'Épuisé',
  bas: 'À commander',
  ok: 'En stock',
}

// ── LA PÉREMPTION ──────────────────────────────────────────────────────────
//
// Comparaison de CHAÎNES « AAAA-MM-JJ », jamais de Date. Une date de péremption
// est un jour de calendrier : la passer par toISOString() la décale d'un jour
// dès que le navigateur n'est pas au Maroc, et un produit périmé le 31 serait
// annoncé périmé le 30.
export type EtatPeremption = 'perime' | 'proche' | null

/** `jours` : la fenêtre au-delà de laquelle une date ne mérite pas encore
 *  d'être signalée. Soixante jours, parce qu'une commande met des semaines. */
export function etatPeremption(a: ArticleStock, aujourdhui: string, jours = 60): EtatPeremption {
  const p = (a.peremption ?? '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p)) return null
  if (p < aujourdhui) return 'perime'
  if (p <= ajouteJours(aujourdhui, jours)) return 'proche'
  return null
}

/** Ajoute des jours à un « AAAA-MM-JJ » sans jamais quitter le calendrier
 *  local : new Date(y, m-1, d) construit un midi local, pas un instant UTC. */
export function ajouteJours(jour: string, jours: number): string {
  const [y, m, d] = jour.split('-').map(Number)
  const t = new Date(y, m - 1, d + jours)
  const mm = String(t.getMonth() + 1).padStart(2, '0')
  const dd = String(t.getDate()).padStart(2, '0')
  return `${t.getFullYear()}-${mm}-${dd}`
}

// ── CE QU'IL Y A À SIGNALER ─────────────────────────────────────────────────
//
// Un seul calcul, partagé par l'écran du stock et l'encart du tableau de bord.
// Si les deux comptaient de leur côté, le tableau de bord annoncerait « 3 à
// commander » et la page en montrerait quatre.
export interface AlertesStock {
  aCommander: ArticleStock[]
  perimes: ArticleStock[]
  bientotPerimes: ArticleStock[]
  /** Y a-t-il quoi que ce soit à dire ? Un encart vide est ce qui fait qu'on
   *  cesse de regarder un écran. */
  rien: boolean
}

export function alertesStock(articles: ArticleStock[], aujourdhui: string): AlertesStock {
  const vivants = articles.filter((a) => a.actif !== false)
  const aCmd = vivants.filter(aCommander)
  const perimes = vivants.filter((a) => etatPeremption(a, aujourdhui) === 'perime')
  const proches = vivants.filter((a) => etatPeremption(a, aujourdhui) === 'proche')
  return {
    aCommander: aCmd,
    perimes,
    bientotPerimes: proches,
    rien: aCmd.length === 0 && perimes.length === 0 && proches.length === 0,
  }
}

// ── LE NIVEAU D'ALERTE D'UNE LIGNE ──────────────────────────────────────────
//
// La quantité et la péremption sont deux soucis distincts, et une ligne n'a
// qu'une couleur. Elle prend donc le PIRE des deux : un produit périmé dont il
// reste quatre seringues allait bien à l'œil, alors que c'est le geste à ne
// pas faire. Périmé et épuisé sont rouges ; au seuil et bientôt périmé sont
// orange.
export type NiveauLigne = 'rouge' | 'orange' | 'neutre'

export function niveauLigne(a: ArticleStock, aujourdhui: string): NiveauLigne {
  const q = etatArticle(a)
  const p = etatPeremption(a, aujourdhui)
  if (q === 'negatif' || q === 'rupture' || p === 'perime') return 'rouge'
  if (q === 'bas' || p === 'proche') return 'orange'
  return 'neutre'
}

/** La valeur de ce qui dort sur l'étagère. Seuls les articles dont le prix
 *  d'achat est renseigné y entrent : additionner des zéros pour les autres
 *  donnerait un total faux avec l'autorité d'un chiffre. */
export function valeurStock(articles: ArticleStock[]): { total: number; chiffres: number; total_articles: number } {
  const vivants = articles.filter((a) => a.actif !== false)
  const avecPrix = vivants.filter((a) => a.prix_achat != null && Number(a.quantite) > 0)
  const total = avecPrix.reduce((s, a) => s + Number(a.prix_achat) * Number(a.quantite), 0)
  return { total: Math.round(total * 100) / 100, chiffres: avecPrix.length, total_articles: vivants.length }
}

/** Le jour au Maroc, en « AAAA-MM-JJ ». Le Maroc est à UTC+0 une partie de
 *  l'année : on lit les composantes de la date zonée, on ne la sérialise pas. */
export function jourMaroc(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

// ── LES LOTS (v118, dermatologie) ───────────────────────────────────────────
//
// La quantité de l'article reste LA vérité ; les lots en sont le détail. Ce
// que les lots ne couvrent pas (le stock d'avant l'activation du suivi) se
// lit « hors lot » — calculé ici, jamais enregistré.

export interface LotStock {
  id: string
  article_id: string
  numero: string
  peremption?: string | null
  prix_achat?: number | null
  fournisseur?: string | null
  quantite: number
  recu_le?: string | null
  /** Nombre de lignes d'actes (non retirées) qui ont utilisé ce lot. */
  utilisations?: number
}

/** Les codes renvoyés par la base (v118). */
export const CODE_STOCK_INSUFFISANT = 'MRSTK'
export const CODE_LOT_INSUFFISANT = 'MRLOT'

const arrondi = (n: number) => Math.round(n * 100) / 100

/** Ce que les lots ne couvrent pas. Positif : du stock sans n° de lot ;
 *  négatif : le compte de l'article est en dessous de ses lots (sortie
 *  confirmée sous zéro). */
export function horsLot(article: Pick<ArticleStock, 'quantite'>, lots: Pick<LotStock, 'quantite'>[]): number {
  const dansLesLots = lots.reduce((s, l) => s + Number(l.quantite ?? 0), 0)
  return arrondi(Number(article.quantite ?? 0) - dansLesLots)
}

/** Les lots dans l'ordre où ils sortent : ceux qui restent, du plus proche de
 *  la péremption au plus lointain (sans date en dernier), puis les lots vides,
 *  du plus récent au plus ancien. Même ordre que la base. */
export function lotsTries<T extends Pick<LotStock, 'quantite' | 'peremption' | 'recu_le'>>(lots: T[]): T[] {
  const cle = (p?: string | null) => (p && /^\d{4}-\d{2}-\d{2}/.test(p) ? p.slice(0, 10) : '9999-99-99')
  const pleins = lots.filter((l) => Number(l.quantite) > 0)
    .sort((a, b) => cle(a.peremption).localeCompare(cle(b.peremption)) || (a.recu_le ?? '').localeCompare(b.recu_le ?? ''))
  const vides = lots.filter((l) => !(Number(l.quantite) > 0))
    .sort((a, b) => (b.recu_le ?? '').localeCompare(a.recu_le ?? ''))
  return [...pleins, ...vides]
}

/** Le lot qu'une sortie sans lot désigné entamera en premier. */
export function prochainLot<T extends Pick<LotStock, 'quantite' | 'peremption' | 'recu_le'>>(lots: T[]): T | null {
  const t = lotsTries(lots)
  return t.length > 0 && Number(t[0].quantite) > 0 ? t[0] : null
}

export interface SaisieLot {
  numero: string
  peremption: string
  quantite: string
  prix: string
  fournisseur: string
}

/** Une réception de lot, vérifiée avant l'envoi. Renvoie les problèmes, ou
 *  les valeurs prêtes à envoyer. */
export function lireSaisieLot(s: SaisieLot):
  { ok: false; problemes: string[] } |
  { ok: true; lot: { numero: string; peremption: string | null; quantite: number; prix: number | null; fournisseur: string | null } } {
  const problemes: string[] = []
  const numero = s.numero.trim()
  if (!numero) problemes.push('Indiquez le numéro de lot.')
  if (numero.length > 60) problemes.push('Numéro de lot trop long (60 caractères).')
  const per = s.peremption.trim()
  if (per && !/^\d{4}-\d{2}-\d{2}$/.test(per)) problemes.push('Date de péremption illisible.')
  const q = Number(s.quantite.replace(',', '.'))
  if (!s.quantite.trim() || !Number.isFinite(q) || q <= 0) problemes.push('La quantité doit être supérieure à zéro.')
  let prix: number | null = null
  if (s.prix.trim()) {
    prix = Number(s.prix.replace(',', '.'))
    if (!Number.isFinite(prix) || prix < 0) { problemes.push('Prix d’achat illisible.'); prix = null }
  }
  if (problemes.length) return { ok: false, problemes }
  return {
    ok: true,
    lot: { numero, peremption: per || null, quantite: arrondi(q), prix, fournisseur: s.fournisseur.trim().slice(0, 120) || null },
  }
}

/** Le motif d'une sortie confirmée sous zéro : trois caractères au moins,
 *  comme les autres motifs de MonRDV. */
export function motifExceptionValide(m: string): boolean {
  return m.trim().length >= 3
}
