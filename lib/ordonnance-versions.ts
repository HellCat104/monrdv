// Les versions d'une ordonnance (migration v107) : ce que l'écran en dit.
//
// Module PUR, testé seul (scripts/tests/ordonnance-versions.test.mjs). La
// règle elle-même (texte figé, motif obligatoire, auteur et heure posés par
// la base) est imposée par la base : ce module ne fait que l'EXPLIQUER, il
// ne la garantit pas.

export type StatutOrdonnance = 'brouillon' | 'finalisee' | 'remplacee' | 'annulee'

/** Les colonnes de versions. Toutes facultatives : avant la v107, une
 *  ordonnance n'en a aucune, et se lit comme un brouillon d'une version. */
export interface VersionOrdonnance {
  id: string
  content: string
  created_at: string
  statut?: StatutOrdonnance | null
  version?: number | null
  remplace_id?: string | null
  racine_id?: string | null
  motif_correction?: string | null
  finalisee_le?: string | null
  finalisee_par_nom?: string | null
  finalisation_origine?: string | null
  empreinte?: string | null
  annulee_le?: string | null
  motif_annulation?: string | null
}

export function statutDe(o: Pick<VersionOrdonnance, 'statut'>): StatutOrdonnance {
  const s = o.statut
  return s === 'finalisee' || s === 'remplacee' || s === 'annulee' ? s : 'brouillon'
}

/** Le texte ne se touche plus dès la finalisation. */
export function estModifiable(o: Pick<VersionOrdonnance, 'statut'>): boolean {
  return statutDe(o) === 'brouillon'
}

/** Seule la version en vigueur se corrige ou s'annule. */
export function peutCorriger(o: Pick<VersionOrdonnance, 'statut'>): boolean {
  return statutDe(o) === 'finalisee'
}

export const LIBELLES_STATUT: Record<StatutOrdonnance, string> = {
  brouillon: 'Brouillon',
  finalisee: 'Finalisée',
  remplacee: 'Version remplacée',
  annulee: 'Annulée',
}

/** Pastille de la liste : rien pour la version en vigueur d'origine (le cas
 *  courant), un mot sinon. */
export function pastille(o: Pick<VersionOrdonnance, 'statut' | 'version'>): string | null {
  const s = statutDe(o)
  const v = o.version ?? 1
  if (s === 'finalisee') return v > 1 ? `Version ${v}` : null
  if (s === 'brouillon') return v > 1 ? `Correction en cours (v${v})` : 'Brouillon'
  return LIBELLES_STATUT[s]
}

/**
 * La mention IMPRIMÉE en tête de l'ordonnance, ou null. Une version remplacée
 * ou annulée peut être réimprimée (pour le dossier, un litige) : elle doit
 * alors dire, sur le papier même, qu'elle n'est plus à délivrer.
 */
export function mentionImpression(
  o: Pick<VersionOrdonnance, 'statut' | 'version'>,
  dateVersionPrecedente?: string | null,
  formaterDate: (iso: string) => string = (iso) => iso.slice(0, 10),
): { texte: string; alerte: boolean } | null {
  const s = statutDe(o)
  if (s === 'remplacee') return { texte: 'VERSION REMPLACÉE — NE PAS DÉLIVRER', alerte: true }
  if (s === 'annulee') return { texte: 'ORDONNANCE ANNULÉE — NE PAS DÉLIVRER', alerte: true }
  const v = o.version ?? 1
  if (v > 1) {
    const depuis = dateVersionPrecedente ? ` du ${formaterDate(dateVersionPrecedente)}` : ''
    return { texte: `Version ${v} — remplace l’ordonnance${depuis}`, alerte: false }
  }
  return null
}

/** Un motif saisi : obligatoire, sans espaces autour, 1000 caractères au plus. */
export function motifValide(motif: string): { ok: true; motif: string } | { ok: false; erreur: string } {
  const m = motif.trim()
  if (m.length < 3) return { ok: false, erreur: 'Indiquez le motif (quelques mots suffisent).' }
  if (m.length > 1000) return { ok: false, erreur: 'Le motif ne peut pas dépasser 1000 caractères.' }
  return { ok: true, motif: m }
}

/** Les versions d'une même ordonnance, de la plus ancienne à la plus récente. */
export function chaineDeVersions<T extends VersionOrdonnance>(toutes: T[], depuis: T): T[] {
  const racine = depuis.racine_id ?? depuis.id
  return toutes
    .filter((o) => o.id === racine || o.racine_id === racine)
    .sort((a, b) => (a.version ?? 1) - (b.version ?? 1))
}

/** Dans une liste, la seule version à montrer par défaut : la plus récente de
 *  chaque chaîne (les anciennes restent consultables depuis celle-ci). */
export function dernieresVersions<T extends VersionOrdonnance>(toutes: T[]): T[] {
  const meilleure = new Map<string, T>()
  for (const o of toutes) {
    const cle = o.racine_id ?? o.id
    const deja = meilleure.get(cle)
    if (!deja || (o.version ?? 1) > (deja.version ?? 1)) meilleure.set(cle, o)
  }
  const gardes = new Set(Array.from(meilleure.values()).map((o) => o.id))
  return toutes.filter((o) => gardes.has(o.id))
}

// ── Comparaison de deux versions, ligne à ligne ─────────────────────────────

export interface LigneDiff {
  type: 'identique' | 'retiree' | 'ajoutee'
  texte: string
}

/** Différence ligne à ligne (plus longue sous-suite commune). Une ordonnance
 *  fait quelques dizaines de lignes : le calcul quadratique est sans enjeu. */
export function comparerVersions(avant: string, apres: string): LigneDiff[] {
  const a = avant.replace(/\r\n/g, '\n').split('\n')
  const b = apres.replace(/\r\n/g, '\n').split('\n')
  const n = a.length
  const m = b.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const sortie: LigneDiff[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { sortie.push({ type: 'identique', texte: a[i] }); i++; j++ }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { sortie.push({ type: 'retiree', texte: a[i] }); i++ }
    else { sortie.push({ type: 'ajoutee', texte: b[j] }); j++ }
  }
  while (i < n) sortie.push({ type: 'retiree', texte: a[i++] })
  while (j < m) sortie.push({ type: 'ajoutee', texte: b[j++] })
  return sortie
}

/** Ce que le dossier imprimé ou exporté ajoute après la date d'une
 *  ordonnance : son sort, pour qu'une version remplacée ou annulée ne se lise
 *  jamais comme une ordonnance en vigueur. Chaîne vide pour le cas courant. */
export function etiquetteDossier(o: Pick<VersionOrdonnance, 'statut' | 'version' | 'motif_correction' | 'motif_annulation'>): string {
  const s = statutDe(o)
  const v = o.version ?? 1
  const morceaux: string[] = []
  if (v > 1) morceaux.push(`version ${v}${o.motif_correction ? ` (correction : ${o.motif_correction})` : ''}`)
  if (s === 'brouillon') morceaux.push('brouillon, non remis')
  if (s === 'remplacee') morceaux.push('VERSION REMPLACÉE')
  if (s === 'annulee') morceaux.push(`ANNULÉE${o.motif_annulation ? ` : ${o.motif_annulation}` : ''}`)
  return morceaux.length ? ` · ${morceaux.join(' · ')}` : ''
}
