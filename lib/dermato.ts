// La branche DERMATOLOGIE : ce qui lui est propre, et rien d'autre.
//
// Ouverte le 7 déc. 2026 (phase 1 du chantier, voir
// DERMATOLOGY_IMPLEMENTATION_PLAN.md). Comme pour la gastro et le dentaire,
// la branche réutilise le tronc commun — agenda, salle d'attente, dossier,
// ordonnances, factures, stock — et n'ajoute ici que ses LISTES : les
// catégories pour ranger ses modèles d'ordonnance et ses articles de stock.
//
// Même règle que partout ailleurs : des intitulés pour RANGER, jamais une
// posologie, un protocole ou un produit pré-rempli. Ce que prescrit un
// dermatologue relève de lui.

/** Ranger les ordonnances types du dermatologue. L'ordre suit la fréquence
 *  des motifs de consultation, pas l'alphabet. */
export const CATEGORIES_MODELE_DERMATO = [
  'Acné',
  'Eczéma et dermatite atopique',
  'Psoriasis',
  'Infections cutanées et mycoses',
  'Urticaire et prurit',
  'Rosacée',
  'Cheveux et ongles',
  'Pigmentation',
  'Après un acte ou une biopsie',
  'Prescriptions courantes',
]

/** Ranger le stock d'un cabinet de dermatologie : les injectables et les
 *  consommables d'actes y pèsent plus que la pharmacie d'urgence. */
export const CATEGORIES_STOCK_DERMATO = [
  'Injectables',
  'Consommables d’actes',
  'Biopsie et petite chirurgie',
  'Pansements',
  'Dermocosmétique',
  'Hygiène et stérilisation',
  'Pharmacie et urgence',
  'Administratif',
]

/** La journée vue de la salle d'attente, comptée sur les rendez-vous du
 *  jour (non annulés). « À venir » = pas encore arrivé ; un patient envoyé à
 *  l'hôpital n'entre dans aucune case mais reste dans le total. */
export type RdvDuJourDermato = { queue_status?: string | null }

export function compterJournee(rdvs: RdvDuJourDermato[]) {
  let attente = 0, consultation = 0, terminees = 0, aVenir = 0
  for (const r of rdvs) {
    if (r.queue_status === 'arrive') attente++
    else if (r.queue_status === 'en_consultation') consultation++
    else if (r.queue_status === 'parti') terminees++
    else if (r.queue_status !== 'hopital') aVenir++
  }
  return { total: rdvs.length, attente, consultation, terminees, aVenir }
}

// ── Le dossier patient dermatologique (phase 2) ─────────────────────────────

/** Les six phototypes de Fitzpatrick, tels qu'on les dit au patient : la
 *  réaction au soleil, pas une couleur de peau. Le médecin choisit ; le
 *  logiciel ne déduit rien. */
export const PHOTOTYPES: { valeur: number; code: string; description: string }[] = [
  { valeur: 1, code: 'I',   description: 'Brûle toujours, ne bronze jamais' },
  { valeur: 2, code: 'II',  description: 'Brûle facilement, bronze peu' },
  { valeur: 3, code: 'III', description: 'Brûle parfois, bronze progressivement' },
  { valeur: 4, code: 'IV',  description: 'Brûle rarement, bronze bien' },
  { valeur: 5, code: 'V',   description: 'Brûle très rarement, bronze facilement' },
  { valeur: 6, code: 'VI',  description: 'Ne brûle jamais' },
]

/** « Phototype III — Brûle parfois, bronze progressivement », ou null si la
 *  valeur n'est pas un phototype (vide, hors bornes, texte). */
export function libellePhototype(v: unknown): string | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  const p = PHOTOTYPES.find((x) => x.valeur === n)
  return p ? `Phototype ${p.code} — ${p.description}` : null
}

/** Ce qu'on saisit dans le formulaire (texte du menu) vers la colonne : un
 *  entier de 1 à 6, ou null. Jamais une valeur que la base refuserait. */
export function phototypeDepuisSaisie(s: string | null | undefined): number | null {
  const n = Number(String(s ?? '').trim())
  return Number.isInteger(n) && n >= 1 && n <= 6 ? n : null
}

type RdvSynthese = {
  date: string
  time?: string | null
  status?: string | null      // pending | confirmed | cancelled
  attendance?: string | null  // present | absent | late
  queue_status?: string | null
}
type DateeSynthese = { created_at: string }

export type EntreeSyntheseDermato = {
  aujourdhui: string // yyyy-MM-dd
  appointments: RdvSynthese[]
  /** Les ordonnances telles que la liste du dossier les montre (dernière
   *  version de chacune) : une correction ne compte pas pour deux. */
  prescriptions: (DateeSynthese & { statut?: string | null })[]
  notes: DateeSynthese[]
  documents: DateeSynthese[]
}

export type SyntheseDermato = {
  derniereVisite: string | null // yyyy-MM-dd
  prochainRdv: { jour: string; heure: string | null } | null
  derniereOrdonnance: string | null // yyyy-MM-dd
  visites: number
  /** Les jours des visites honorées, pour compter « depuis le diagnostic ». */
  joursVisites: string[]
  ordonnances: number
  notes: number
  documents: number
}

/** Les repères du dossier, COMPTÉS sur ce que le dossier a déjà chargé : la
 *  dernière visite honorée, le prochain rendez-vous, la dernière ordonnance,
 *  et les volumes. Aucune appréciation clinique, aucune requête.
 *
 *  Une visite « honorée » : un rendez-vous ni annulé ni marqué absent, passé
 *  — ou d’aujourd’hui et déjà reparti de la salle d’attente. Une ordonnance
 *  annulée ou remplacée n’a pas été remise : elle ne compte pas. */
export function syntheseDermato(e: EntreeSyntheseDermato): SyntheseDermato {
  const valides = e.appointments.filter((a) => a.status !== 'cancelled' && a.attendance !== 'absent')
  const cle = (a: RdvSynthese) => a.date + ' ' + (a.time ?? '')
  const passes = valides
    .filter((a) => a.date < e.aujourdhui || (a.date === e.aujourdhui && a.queue_status === 'parti'))
    .sort((a, b) => cle(b).localeCompare(cle(a)))
  const futurs = valides
    .filter((a) => a.date > e.aujourdhui || (a.date === e.aujourdhui && a.queue_status !== 'parti' && a.queue_status !== 'hopital'))
    .sort((a, b) => cle(a).localeCompare(cle(b)))
  const ordos = e.prescriptions.filter((p) => p.statut !== 'annulee' && p.statut !== 'remplacee')
  const derniereOrdo = ordos.reduce<string | null>((m, p) => (!m || p.created_at > m ? p.created_at : m), null)
  return {
    derniereVisite: passes[0]?.date ?? null,
    prochainRdv: futurs[0] ? { jour: futurs[0].date, heure: futurs[0].time ? futurs[0].time.slice(0, 5) : null } : null,
    derniereOrdonnance: derniereOrdo ? derniereOrdo.slice(0, 10) : null,
    visites: passes.length,
    joursVisites: passes.map((a) => a.date),
    ordonnances: ordos.length,
    notes: e.notes.length,
    documents: e.documents.length,
  }
}

/** Afficher une longue liste par tranches : combien en montrer, et combien
 *  il en reste. Pas de requête de plus — on ne déroule que ce qui est lu. */
export const TRANCHE_HISTORIQUE = 10
export function tranche<T>(liste: T[], visibles: number): { affiches: T[]; restants: number } {
  const n = Math.max(0, Math.floor(visibles))
  return { affiches: liste.slice(0, n), restants: Math.max(0, liste.length - n) }
}
