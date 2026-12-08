// Les MOTIFS des gestes sensibles sur le dossier (lot 4 du journal médical).
//
// Module PUR, testé seul (scripts/tests/motifs-dossier.test.mjs).
//
// Le journal (v106) garde déjà l'ancienne valeur de tout ce qui change. Ce
// qu'il ne peut pas deviner, c'est POURQUOI : une allergie effacée parce
// qu'elle était fausse n'a pas le sens d'une allergie qui n'est plus
// d'actualité. Le motif est donc demandé au moment du geste, et part avec la
// modification elle-même (en-tête lu par la base, dans la même transaction).

import { motifValide } from './ordonnance-versions'

export type TypeMotif = 'erronee' | 'obsolete' | 'correction' | 'autre'

export interface ChoixMotif { cle: TypeMotif; libelle: string; aide: string }

/** Une information du dossier (allergie, antécédent, traitement) retirée ou réécrite. */
export const MOTIFS_INFO_CLINIQUE: ChoixMotif[] = [
  { cle: 'obsolete', libelle: 'N’est plus d’actualité', aide: 'Elle était vraie : traitement arrêté, pathologie guérie…' },
  { cle: 'erronee', libelle: 'Était erronée', aide: 'Elle n’aurait jamais dû être là : erreur de saisie, mauvais patient…' },
  { cle: 'correction', libelle: 'Précision ou correction', aide: 'La même information, mieux dite.' },
]

/** Un document retiré du dossier. */
export const MOTIFS_RETRAIT_DOCUMENT: ChoixMotif[] = [
  { cle: 'erronee', libelle: 'Erroné ou mal classé', aide: 'Mauvais patient, doublon, mauvais fichier…' },
  { cle: 'obsolete', libelle: 'N’est plus d’actualité', aide: 'Remplacé par un document plus récent.' },
  { cle: 'autre', libelle: 'Autre', aide: 'Précisez ci-dessous.' },
]

/** Une note de consultation supprimée (non signée : une note signée ne se supprime pas). */
export const MOTIFS_SUPPRESSION_NOTE: ChoixMotif[] = [
  { cle: 'erronee', libelle: 'Saisie par erreur', aide: 'Mauvais patient, note en double…' },
  { cle: 'autre', libelle: 'Autre', aide: 'Précisez ci-dessous.' },
]

/** Les colonnes de la fiche dont le RETRAIT demande un motif. */
export const CHAMPS_SENSIBLES = [
  'allergies', 'chronic_conditions', 'surgeries', 'family_history',
  'current_treatments', 'vaccinations', 'blood_group', 'conditions',
  // Dermatologie (v112) : envoyés seulement par le dossier du dermatologue.
  'phototype', 'antecedents_dermato', 'traitements_anterieurs',
] as const

const LIBELLES: Record<string, string> = {
  allergies: 'Allergies',
  chronic_conditions: 'Maladies chroniques',
  surgeries: 'Antécédents chirurgicaux',
  family_history: 'Antécédents familiaux',
  current_treatments: 'Traitements en cours',
  vaccinations: 'Vaccinations',
  blood_group: 'Groupe sanguin',
  conditions: 'Pathologies suivies',
  phototype: 'Phototype',
  antecedents_dermato: 'Antécédents dermatologiques',
  traitements_anterieurs: 'Traitements déjà essayés',
}

const normal = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Les champs dont une information a été RETIRÉE ou réécrite. Compléter
 * (« Pénicilline » → « Pénicilline, aspirine ») ne demande rien : rien n'est
 * perdu. Effacer, raccourcir ou remplacer en demande un.
 */
export function champsRetires(
  avant: Record<string, unknown>,
  apres: Record<string, unknown>,
  champs: readonly string[] = CHAMPS_SENSIBLES,
): string[] {
  const touches: string[] = []
  for (const c of champs) {
    if (!(c in apres)) continue // non envoyé : inchangé
    const a = avant[c]
    const b = apres[c]
    if (Array.isArray(a)) {
      const nouveaux = new Set((Array.isArray(b) ? b : []).map((x) => normal(String(x))))
      if (a.some((x) => !nouveaux.has(normal(String(x))))) touches.push(c)
      continue
    }
    const va = a == null ? '' : normal(String(a))
    if (!va) continue
    const vb = b == null ? '' : normal(String(b))
    if (!vb.includes(va)) touches.push(c)
  }
  return touches
}

export function libelleChampSensible(c: string): string {
  return LIBELLES[c] ?? c
}

/** Le motif saisi, vérifié. Le type doit faire partie des choix proposés. */
export function lireMotif(
  choix: ChoixMotif[], type: string | null, texte: string,
): { ok: true; motif: { motif: string; type: TypeMotif } } | { ok: false; erreur: string } {
  const c = choix.find((x) => x.cle === type)
  if (!c) return { ok: false, erreur: 'Choisissez la raison.' }
  const m = motifValide(texte)
  if (!m.ok) return m
  return { ok: true, motif: { motif: m.motif, type: c.cle } }
}

/** L'en-tête `x-monrdv-motif` : du JSON en base64 (UTF-8), comme côté serveur. */
export function enteteMotif(m: { motif: string; type: TypeMotif }): string {
  const octets = new TextEncoder().encode(JSON.stringify(m))
  let bin = ''
  for (let i = 0; i < octets.length; i++) bin += String.fromCharCode(octets[i])
  return btoa(bin)
}

// ── Documents retirés ──────────────────────────────────────────────────────

export interface DocumentRetirable {
  archive_le?: string | null
  archive_par_nom?: string | null
  motif_archive?: string | null
  motif_archive_type?: string | null
}

export function estRetire(d: DocumentRetirable): boolean {
  return !!d.archive_le
}

/** Sépare les documents visibles des documents retirés (ordre conservé). */
export function separerDocuments<T extends DocumentRetirable>(docs: T[]): { visibles: T[]; retires: T[] } {
  const visibles: T[] = []
  const retires: T[] = []
  for (const d of docs) (estRetire(d) ? retires : visibles).push(d)
  return { visibles, retires }
}

/** Le message à montrer quand la base refuse. */
export function messageRefusDocument(e: { code?: string; message?: string } | null): string {
  if (!e) return 'L’opération a échoué. Réessayez.'
  if (e.code === '42703' || e.code === 'PGRST204') {
    return 'Le retrait des documents attend une mise à jour de la base (migration v108).'
  }
  if (e.code === 'P0001' && e.message) return e.message
  return 'L’opération a échoué. Réessayez.'
}

/** Colonne `archive_le` absente (v108 pas encore passée) ? */
export function colonneRetraitAbsente(e: { code?: string; message?: string } | null | undefined): boolean {
  return !!e && (e.code === '42703' || e.code === 'PGRST204' || /archive_le/.test(e.message ?? ''))
}

/**
 * Lit des documents SANS les retirés. Si la v108 n'est pas passée, la colonne
 * manque : on relit sans le filtre — et c'est exact, puisque sans la v108
 * aucun document n'a pu être retiré. Une migration en retard ne vide donc
 * aucune liste.
 */
export async function lireSansRetires<R extends { error: { code?: string; message?: string } | null }>(
  construire: (filtrer: boolean) => PromiseLike<R>,
): Promise<R> {
  const r = await construire(true)
  return colonneRetraitAbsente(r.error) ? construire(false) : r
}

/**
 * Lit les documents que le PATIENT peut voir : ni retirés (v108), ni gardés
 * au cabinet (`visible_patient`, v110). Si une de ces colonnes manque, on
 * relit comme avant la migration correspondante : avant la v110, tout
 * document non retiré était montré — la liste ne se vide donc pas pendant
 * l'attente de la migration, elle reste ce qu'elle était.
 */
export async function lireDocumentsPartages<R extends { error: { code?: string; message?: string } | null }>(
  construire: (filtrerRetires: boolean, filtrerPartage: boolean) => PromiseLike<R>,
): Promise<R> {
  const r = await construire(true, true)
  if (!colonneRetraitAbsente(r.error)) return r
  return lireSansRetires((f) => construire(f, false))
}
