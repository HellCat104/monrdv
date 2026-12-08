// LES PLANS DE SURVEILLANCE DU MÉDECIN.
//
// Choix d'Asmaa du 8 déc. 2026 : MonRDV ne livre AUCUN contenu de
// surveillance (bilans sous isotrétinoïne, méthotrexate…). Le dermatologue
// écrit ses plans — une liste d'étapes datées depuis le début du traitement —
// et les applique à un patient : chaque date devient un rappel de suivi, dans
// la liste des rappels qui existe déjà (table `recalls`).
//
// Un rappel arrivé à échéance déclenche l'e-mail habituel au patient (« il
// est temps de revenir »), qui ne contient pas le motif. Plusieurs étapes à
// la même date font UN rappel, pas plusieurs e-mails.

export type EtapePlan = { intitule: string; delai_jours: number }

export type PlanSurveillance = {
  id: string
  nom: string
  contexte?: string | null
  etapes: EtapePlan[]
  archive_le?: string | null
}

export const LIMITE_ETAPES = 30
export const DELAI_MAX_JOURS = 3650

/** Les mêmes règles que la base (plan_surveillance_etapes_valides), pour
 *  dire ce qui ne va pas AVANT l'envoi. Renvoie la liste des problèmes. */
export function problemesPlan(nom: string, etapes: EtapePlan[]): string[] {
  const p: string[] = []
  if (!nom.trim()) p.push('Donnez un nom au plan.')
  else if (nom.trim().length > 120) p.push('Nom trop long (120 caractères).')
  if (etapes.length === 0) p.push('Ajoutez au moins une étape.')
  if (etapes.length > LIMITE_ETAPES) p.push(`${LIMITE_ETAPES} étapes au plus.`)
  etapes.forEach((e, i) => {
    if (!e.intitule.trim()) p.push(`Étape ${i + 1} : intitulé manquant.`)
    else if (e.intitule.trim().length > 200) p.push(`Étape ${i + 1} : intitulé trop long (200 caractères).`)
    if (!Number.isInteger(e.delai_jours) || e.delai_jours < 0 || e.delai_jours > DELAI_MAX_JOURS) {
      p.push(`Étape ${i + 1} : délai entre 0 et ${DELAI_MAX_JOURS} jours.`)
    }
  })
  return p
}

export function etapesDepuis(v: unknown): EtapePlan[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    if (!x || typeof x !== 'object') return []
    const o = x as Record<string, unknown>
    const intitule = typeof o.intitule === 'string' ? o.intitule.trim() : ''
    const d = typeof o.delai_jours === 'number' ? o.delai_jours : NaN
    return intitule && Number.isInteger(d) && d >= 0 && d <= DELAI_MAX_JOURS ? [{ intitule, delai_jours: d }] : []
  }).slice(0, LIMITE_ETAPES)
}

// ── Délais lisibles ─────────────────────────────────────────────────────────

export const UNITES_DELAI = [
  { valeur: 1, libelle: 'jours' },
  { valeur: 7, libelle: 'semaines' },
  { valeur: 30, libelle: 'mois (30 j)' },
] as const

/** « J+30 » s'écrit « 1 mois » s'il tombe juste, « 2 semaines »… */
export function libelleDelai(jours: number): string {
  if (jours === 0) return 'au début'
  if (jours % 30 === 0) { const m = jours / 30; return `à ${m} mois` }
  if (jours % 7 === 0) { const s = jours / 7; return `à ${s} semaine${s > 1 ? 's' : ''}` }
  return `à ${jours} jour${jours > 1 ? 's' : ''}`
}

// ── Appliquer un plan ───────────────────────────────────────────────────────

/** AAAA-MM-JJ + n jours, en dates civiles (pas d'heure, pas de fuseau). */
export function ajouterJours(date: string, n: number): string {
  const [a, m, j] = date.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1, j + n))
  return d.toISOString().slice(0, 10)
}

export type RappelPrevu = { due_date: string; etapes: string[] }

/** Les rappels qu'un plan crée à partir d'une date de début : un par date,
 *  regroupant les étapes de ce jour-là, dans l'ordre. Les étapes déjà
 *  passées (avant `aujourdhui`) ne sont pas programmées : un rappel daté
 *  d'hier partirait aussitôt. */
export function rappelsDuPlan(etapes: EtapePlan[], debut: string, aujourdhui: string): { prevus: RappelPrevu[]; passees: EtapePlan[] } {
  const parDate = new Map<string, string[]>()
  const passees: EtapePlan[] = []
  for (const e of [...etapes].sort((a, b) => a.delai_jours - b.delai_jours)) {
    const d = ajouterJours(debut, e.delai_jours)
    if (d < aujourdhui) { passees.push(e); continue }
    if (!parDate.has(d)) parDate.set(d, [])
    parDate.get(d)!.push(e.intitule)
  }
  return { prevus: Array.from(parDate.entries()).map(([due_date, etapes]) => ({ due_date, etapes })), passees }
}

/** Le motif du rappel, lu par le cabinet (jamais envoyé au patient). */
export function motifRappel(plan: Pick<PlanSurveillance, 'nom'>, r: RappelPrevu): string {
  return `Surveillance — ${plan.nom} : ${r.etapes.join(' ; ')}`.slice(0, 500)
}
