// LES SCORES DERMATOLOGIQUES VALIDÉS.
//
// Chaque score est calculé selon SA méthode publiée, citée ci-dessous, et
// nulle part ailleurs. Règles :
//
//   · un score incomplet n'a PAS de valeur : on ne remplace jamais une case
//     vide par 0 (un PASI « calculé » sur trois régions sur quatre est faux) ;
//   · ce qu'on enregistre, ce sont les ÉLÉMENTS saisis ; la valeur est
//     recalculée à chaque affichage — une valeur stockée qui contredirait ses
//     éléments ne peut pas exister ;
//   · les classes de sévérité ne sont affichées que lorsqu'elles sont publiées
//     pour ce score (EASI, SCORAD, SALT, DLQI) ; aucune n'est inventée ;
//   · le DLQI n'est pas reproduit (licence de l'université de Cardiff) : le
//     patient remplit le questionnaire officiel, le médecin saisit le total.
//
// Rien ici ne pose de diagnostic ni ne propose de traitement.

export type TypeScore = 'pasi' | 'bsa' | 'dlqi' | 'easi' | 'scorad' | 'salt' | 'gea'

export type Champ = {
  cle: string
  libelle: string
  min: number
  max: number
  /** Valeurs permises : pas (1 = entiers) ou liste explicite. */
  pas?: number
  valeurs?: number[]
  /** Libellés des valeurs (échelles ordinales). */
  echelle?: Record<number, string>
  groupe?: string
  aide?: string
  facultatif?: boolean
}

export type DefinitionScore = {
  type: TypeScore
  nom: string
  sousTitre: string
  max: number
  unite?: string
  reference: string
  consigne: string
  champs: Champ[]
  /** Champs d'options (non numériques au sens du score) : âge pour l'EASI. */
  options?: { cle: string; libelle: string; valeurs: { valeur: number; libelle: string }[] }[]
}

// ── Échelles communes ───────────────────────────────────────────────────────

const SEVERITE_0_4: Record<number, string> = { 0: '0 · absent', 1: '1 · léger', 2: '2 · modéré', 3: '3 · sévère', 4: '4 · très sévère' }
const SEVERITE_0_3: Record<number, string> = { 0: '0 · absent', 1: '1 · léger', 2: '2 · modéré', 3: '3 · sévère' }
const AIRE_0_6_PASI: Record<number, string> = { 0: '0 · 0 %', 1: '1 · < 10 %', 2: '2 · 10–29 %', 3: '3 · 30–49 %', 4: '4 · 50–69 %', 5: '5 · 70–89 %', 6: '6 · 90–100 %' }
const AIRE_0_6_EASI: Record<number, string> = { 0: '0 · aucune', 1: '1 · 1–9 %', 2: '2 · 10–29 %', 3: '3 · 30–49 %', 4: '4 · 50–69 %', 5: '5 · 70–89 %', 6: '6 · 90–100 %' }

const REGIONS = [
  { cle: 'tete', libelle: 'Tête et cou' },
  { cle: 'ms', libelle: 'Membres supérieurs' },
  { cle: 'tronc', libelle: 'Tronc' },
  { cle: 'mi', libelle: 'Membres inférieurs' },
] as const

// ── PASI ────────────────────────────────────────────────────────────────────
// Fredriksson T, Pettersson U. Severe psoriasis — oral therapy with a new
// retinoid. Dermatologica 1978;157:238-44.
// PASI = Σ poids × (érythème + infiltration + desquamation) × aire ;
// poids : tête 0,1 · membres supérieurs 0,2 · tronc 0,3 · membres inférieurs 0,4.
const POIDS_PASI: Record<string, number> = { tete: 0.1, ms: 0.2, tronc: 0.3, mi: 0.4 }

const champsPasi: Champ[] = REGIONS.flatMap((r) => [
  { cle: `${r.cle}_aire`, libelle: 'Surface atteinte', min: 0, max: 6, pas: 1, echelle: AIRE_0_6_PASI, groupe: r.libelle },
  { cle: `${r.cle}_e`, libelle: 'Érythème', min: 0, max: 4, pas: 1, echelle: SEVERITE_0_4, groupe: r.libelle },
  { cle: `${r.cle}_i`, libelle: 'Infiltration (épaisseur)', min: 0, max: 4, pas: 1, echelle: SEVERITE_0_4, groupe: r.libelle },
  { cle: `${r.cle}_d`, libelle: 'Desquamation', min: 0, max: 4, pas: 1, echelle: SEVERITE_0_4, groupe: r.libelle },
])

// ── EASI ────────────────────────────────────────────────────────────────────
// Hanifin JM et al. The eczema area and severity index (EASI): assessment of
// reliability in atopic dermatitis. Exp Dermatol 2001;10:11-8.
// Classes : Leshem YA et al. Br J Dermatol 2015;172:1353-7.
// Demi-points permis (1,5 · 2,5), mais pas 0,5 : un signe présent vaut au moins 1.
// Poids : ≥ 8 ans 0,1 / 0,2 / 0,3 / 0,4 ; 0–7 ans 0,2 / 0,2 / 0,3 / 0,3.
const POIDS_EASI_ADULTE: Record<string, number> = { tete: 0.1, ms: 0.2, tronc: 0.3, mi: 0.4 }
const POIDS_EASI_ENFANT: Record<string, number> = { tete: 0.2, ms: 0.2, tronc: 0.3, mi: 0.3 }
const DEMI_POINTS = [0, 1, 1.5, 2, 2.5, 3]

const champsEasi: Champ[] = REGIONS.flatMap((r) => [
  { cle: `${r.cle}_aire`, libelle: 'Surface atteinte', min: 0, max: 6, pas: 1, echelle: AIRE_0_6_EASI, groupe: r.libelle },
  { cle: `${r.cle}_e`, libelle: 'Érythème', min: 0, max: 3, valeurs: DEMI_POINTS, echelle: SEVERITE_0_3, groupe: r.libelle },
  { cle: `${r.cle}_p`, libelle: 'Œdème / papulation', min: 0, max: 3, valeurs: DEMI_POINTS, echelle: SEVERITE_0_3, groupe: r.libelle },
  { cle: `${r.cle}_x`, libelle: 'Excoriation', min: 0, max: 3, valeurs: DEMI_POINTS, echelle: SEVERITE_0_3, groupe: r.libelle },
  { cle: `${r.cle}_l`, libelle: 'Lichénification', min: 0, max: 3, valeurs: DEMI_POINTS, echelle: SEVERITE_0_3, groupe: r.libelle },
])

// ── SCORAD ──────────────────────────────────────────────────────────────────
// European Task Force on Atopic Dermatitis. Severity scoring of atopic
// dermatitis: the SCORAD index. Dermatology 1993;186:23-31.
// SCORAD = A/5 + 7B/2 + C ; SCORAD objectif = A/5 + 7B/2.
// Classes : SCORAD — Kunz B et al. Dermatology 1997;195:10-9 (< 25 léger,
// 25–50 modéré, > 50 sévère) ; SCORAD objectif — Oranje AP et al. Br J
// Dermatol 2007;157:645-8 (< 15 léger, 15–40 modéré, > 40 sévère).
const INTENSITE_SCORAD = [
  { cle: 'erytheme', libelle: 'Érythème' },
  { cle: 'oedeme', libelle: 'Œdème / papules' },
  { cle: 'suintement', libelle: 'Suintement / croûtes' },
  { cle: 'excoriation', libelle: 'Excoriations' },
  { cle: 'lichenification', libelle: 'Lichénification' },
  { cle: 'secheresse', libelle: 'Sécheresse (zone non atteinte)' },
]
const champsScorad: Champ[] = [
  { cle: 'etendue', libelle: 'Étendue (A), en % de la surface corporelle', min: 0, max: 100, pas: 0.5, groupe: 'A · Étendue', aide: 'Règle des 9 ; chez l’enfant de moins de 2 ans, tête 17 % et chaque membre inférieur 12 %.' },
  ...INTENSITE_SCORAD.map((c) => ({ cle: c.cle, libelle: c.libelle, min: 0, max: 3, pas: 1, echelle: SEVERITE_0_3, groupe: 'B · Intensité (zone représentative)' })),
  { cle: 'prurit', libelle: 'Prurit (moyenne des 3 derniers jours)', min: 0, max: 10, pas: 0.5, groupe: 'C · Symptômes (échelle visuelle 0–10)', facultatif: true },
  { cle: 'sommeil', libelle: 'Perte de sommeil (3 dernières nuits)', min: 0, max: 10, pas: 0.5, groupe: 'C · Symptômes (échelle visuelle 0–10)', facultatif: true },
]

// ── SALT ────────────────────────────────────────────────────────────────────
// Olsen EA et al. Alopecia areata investigational assessment guidelines —
// Part II. J Am Acad Dermatol 2004;51:440-7.
// SALT = 0,40 × vertex + 0,18 × côté droit + 0,18 × côté gauche + 0,24 × arrière,
// chaque terme étant le % de perte de cheveux de la zone. Classes S0 à S5 (même source).
const champsSalt: Champ[] = [
  { cle: 'vertex', libelle: 'Vertex (sommet), 40 % du cuir chevelu', min: 0, max: 100, pas: 1, groupe: '% de perte de cheveux par zone' },
  { cle: 'droit', libelle: 'Côté droit, 18 %', min: 0, max: 100, pas: 1, groupe: '% de perte de cheveux par zone' },
  { cle: 'gauche', libelle: 'Côté gauche, 18 %', min: 0, max: 100, pas: 1, groupe: '% de perte de cheveux par zone' },
  { cle: 'arriere', libelle: 'Arrière (occiput), 24 %', min: 0, max: 100, pas: 1, groupe: '% de perte de cheveux par zone' },
]

// ── GEA ─────────────────────────────────────────────────────────────────────
// Dréno B et al. Development and evaluation of a Global Acne Severity Scale
// (GEA Scale) suitable for France and Europe. J Eur Acad Dermatol Venereol
// 2011;25:43-8. Évaluation du VISAGE.
const ECHELLE_GEA: Record<number, string> = {
  0: '0 · Pas de lésion (pigmentation résiduelle ou érythème possibles)',
  1: '1 · Pratiquement pas de lésion : rares comédons et rares papules',
  2: '2 · Léger : moins de la moitié du visage ; quelques comédons et papulo-pustules',
  3: '3 · Moyen : plus de la moitié du visage ; nombreuses papulo-pustules et comédons ; un nodule possible',
  4: '4 · Sévère : tout le visage, nombreuses papulo-pustules et comédons, rares nodules',
  5: '5 · Très sévère : acné très inflammatoire recouvrant le visage, avec nodules',
}

// ── Registre ────────────────────────────────────────────────────────────────

export const SCORES: DefinitionScore[] = [
  {
    type: 'pasi', nom: 'PASI', sousTitre: 'Psoriasis Area and Severity Index', max: 72,
    reference: 'Fredriksson T, Pettersson U. Dermatologica 1978;157:238-44.',
    consigne: 'Pour chacune des 4 régions : surface atteinte (0–6) et sévérité moyenne des plaques (0–4). Une région indemne : surface 0 et sévérités 0.',
    champs: champsPasi,
  },
  {
    type: 'bsa', nom: 'Surface atteinte', sousTitre: 'BSA, % de la surface corporelle', max: 100, unite: '%',
    reference: 'Estimation clinique en % de la surface corporelle. Repère usuel : la main du patient, doigts compris, ≈ 1 % — approximation, non un instrument de mesure.',
    consigne: 'Pourcentage de la surface corporelle atteinte.',
    champs: [{ cle: 'pourcentage', libelle: 'Surface atteinte (%)', min: 0, max: 100, pas: 0.5, aide: '1 paume du patient (doigts compris) ≈ 1 %' }],
  },
  {
    type: 'dlqi', nom: 'DLQI', sousTitre: 'Dermatology Life Quality Index — total saisi', max: 30,
    reference: 'Questionnaire © A.Y. Finlay, G.K. Khan, 1992. Classes : Hongbo Y et al., J Invest Dermatol 2005;125:659-64.',
    consigne: 'Le patient remplit le questionnaire officiel (papier) ; saisissez son total (0 à 30). Les questions ne sont pas reproduites dans MonRDV.',
    champs: [{ cle: 'total', libelle: 'Total du questionnaire', min: 0, max: 30, pas: 1 }],
  },
  {
    type: 'easi', nom: 'EASI', sousTitre: 'Eczema Area and Severity Index', max: 72,
    reference: 'Hanifin JM et al. Exp Dermatol 2001;10:11-8. Classes : Leshem YA et al. Br J Dermatol 2015;172:1353-7.',
    consigne: 'Pour chacune des 4 régions : surface atteinte (0–6) et intensité moyenne de 4 signes (0–3, demi-points 1,5 et 2,5 permis).',
    champs: champsEasi,
    options: [{ cle: 'age', libelle: 'Âge du patient', valeurs: [{ valeur: 8, libelle: '8 ans ou plus' }, { valeur: 0, libelle: '0 à 7 ans' }] }],
  },
  {
    type: 'scorad', nom: 'SCORAD', sousTitre: 'SCORing Atopic Dermatitis', max: 103,
    reference: 'European Task Force on Atopic Dermatitis. Dermatology 1993;186:23-31. Classes : Kunz B et al. Dermatology 1997;195:10-9 ; Oranje AP et al. Br J Dermatol 2007;157:645-8.',
    consigne: 'A : étendue en %. B : 6 signes cotés 0–3 sur une zone représentative. C : prurit et perte de sommeil (0–10), facultatifs — sans eux, seul le SCORAD objectif est calculé.',
    champs: champsScorad,
  },
  {
    type: 'salt', nom: 'SALT', sousTitre: 'Severity of Alopecia Tool', max: 100, unite: '%',
    reference: 'Olsen EA et al. J Am Acad Dermatol 2004;51:440-7.',
    consigne: 'Pourcentage de perte de cheveux dans chacune des 4 zones du cuir chevelu.',
    champs: champsSalt,
  },
  {
    type: 'gea', nom: 'GEA', sousTitre: 'Échelle d’évaluation globale de l’acné (visage)', max: 5,
    reference: 'Dréno B et al. J Eur Acad Dermatol Venereol 2011;25:43-8.',
    consigne: 'Grade global de l’acné du visage. Les comptes de lésions sont facultatifs et ne changent pas le grade.',
    champs: [
      { cle: 'grade', libelle: 'Grade', min: 0, max: 5, pas: 1, echelle: ECHELLE_GEA },
      { cle: 'comedons', libelle: 'Comédons (nombre)', min: 0, max: 999, pas: 1, facultatif: true, groupe: 'Comptes facultatifs' },
      { cle: 'papulopustules', libelle: 'Papules et pustules (nombre)', min: 0, max: 999, pas: 1, facultatif: true, groupe: 'Comptes facultatifs' },
      { cle: 'nodules', libelle: 'Nodules (nombre)', min: 0, max: 999, pas: 1, facultatif: true, groupe: 'Comptes facultatifs' },
    ],
  },
]

export function definitionScore(type: string): DefinitionScore | undefined {
  return SCORES.find((s) => s.type === type)
}

// ── Saisie et validation ────────────────────────────────────────────────────

export type ScoreSaisi = {
  type: TypeScore
  /** Les éléments saisis. Une clé absente = case non remplie. */
  donnees: Record<string, number>
  options?: Record<string, number>
  note?: string
}

export const LIMITE_SCORES = 20

function valeurPermise(c: Champ, v: number): boolean {
  if (!Number.isFinite(v) || v < c.min || v > c.max) return false
  if (c.valeurs) return c.valeurs.includes(v)
  const pas = c.pas ?? 1
  return Math.abs(v / pas - Math.round(v / pas)) < 1e-9
}

/** Relit un score : les valeurs hors échelle ou hors pas sont ÉCARTÉES (la
 *  case redevient vide), jamais ramenées dans l'intervalle. */
export function scoreDepuis(v: unknown): ScoreSaisi | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const def = definitionScore(String(o.type))
  if (!def) return null
  const donnees: Record<string, number> = {}
  const brutes = (o.donnees && typeof o.donnees === 'object' ? o.donnees : {}) as Record<string, unknown>
  for (const c of def.champs) {
    const x = brutes[c.cle]
    if (typeof x === 'number' && valeurPermise(c, x)) donnees[c.cle] = x
  }
  const options: Record<string, number> = {}
  const bo = (o.options && typeof o.options === 'object' ? o.options : {}) as Record<string, unknown>
  for (const op of def.options ?? []) {
    const x = bo[op.cle]
    if (typeof x === 'number' && op.valeurs.some((w) => w.valeur === x)) options[op.cle] = x
  }
  const note = typeof o.note === 'string' ? o.note.trim().slice(0, 300) : ''
  return { type: def.type, donnees, ...(Object.keys(options).length ? { options } : {}), ...(note ? { note } : {}) }
}

export function scoresDepuis(v: unknown): ScoreSaisi[] {
  if (!Array.isArray(v)) return []
  return v.slice(0, LIMITE_SCORES).map(scoreDepuis).filter((s): s is ScoreSaisi => s !== null)
}

// ── Calcul ──────────────────────────────────────────────────────────────────

export type ResultatScore = {
  valeur: number
  max: number
  /** « PASI 12,4 / 72 » */
  texte: string
  /** Classe publiée, s'il en existe une pour ce score. */
  classe?: string
  /** Résultat secondaire (SCORAD objectif). */
  complement?: string
  /** SCORAD : la valeur du SCORAD objectif (A/5 + 7B/2), toujours calculée. */
  objectif?: number
}

export type Calcul = { complet: true; resultat: ResultatScore } | { complet: false; manquants: string[] }

const arrondi1 = (x: number) => Math.round(x * 10) / 10
export const formatNombre = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1)).replace('.', ',')

function manquants(def: DefinitionScore, s: ScoreSaisi): string[] {
  const m = def.champs.filter((c) => !c.facultatif && s.donnees[c.cle] === undefined)
    .map((c) => (c.groupe ? `${c.groupe} — ${c.libelle}` : c.libelle))
  for (const op of def.options ?? []) if (s.options?.[op.cle] === undefined) m.push(op.libelle)
  return m
}

function classeEasi(v: number): string {
  if (v === 0) return 'Blanchi (0)'
  if (v <= 1) return 'Presque blanchi (0,1–1)'
  if (v <= 7) return 'Léger (1,1–7)'
  if (v <= 21) return 'Modéré (7,1–21)'
  if (v <= 50) return 'Sévère (21,1–50)'
  return 'Très sévère (50,1–72)'
}
function classeScorad(v: number): string { return v < 25 ? 'Léger (< 25)' : v <= 50 ? 'Modéré (25–50)' : 'Sévère (> 50)' }
function classeOScorad(v: number): string { return v < 15 ? 'Léger (< 15)' : v <= 40 ? 'Modéré (15–40)' : 'Sévère (> 40)' }
function classeSalt(v: number): string {
  if (v === 0) return 'S0 · aucune perte'
  if (v < 25) return 'S1 · < 25 %'
  if (v < 50) return 'S2 · 25–49 %'
  if (v < 75) return 'S3 · 50–74 %'
  if (v < 100) return 'S4 · 75–99 %'
  return 'S5 · 100 %'
}
function classeDlqi(v: number): string {
  if (v <= 1) return 'Aucun effet sur la vie du patient (0–1)'
  if (v <= 5) return 'Effet faible (2–5)'
  if (v <= 10) return 'Effet modéré (6–10)'
  if (v <= 20) return 'Effet très important (11–20)'
  return 'Effet extrêmement important (21–30)'
}

export function calculerScore(s: ScoreSaisi): Calcul {
  const def = definitionScore(s.type)
  if (!def) return { complet: false, manquants: ['score inconnu'] }
  const manque = manquants(def, s)
  if (manque.length) return { complet: false, manquants: manque }
  const d = s.donnees
  const res = (valeur: number, extra: Partial<ResultatScore> = {}): Calcul => ({
    complet: true,
    resultat: { valeur, max: def.max, texte: `${def.nom} ${formatNombre(valeur)}${def.unite ? ' ' + def.unite : ''} / ${def.max}${def.unite ? ' ' + def.unite : ''}`, ...extra },
  })
  switch (s.type) {
    case 'pasi': {
      let total = 0
      for (const r of REGIONS) total += POIDS_PASI[r.cle] * (d[`${r.cle}_e`] + d[`${r.cle}_i`] + d[`${r.cle}_d`]) * d[`${r.cle}_aire`]
      return res(arrondi1(total))
    }
    case 'easi': {
      const poids = s.options?.age === 0 ? POIDS_EASI_ENFANT : POIDS_EASI_ADULTE
      let total = 0
      for (const r of REGIONS) total += poids[r.cle] * (d[`${r.cle}_e`] + d[`${r.cle}_p`] + d[`${r.cle}_x`] + d[`${r.cle}_l`]) * d[`${r.cle}_aire`]
      const v = arrondi1(total)
      return res(v, { classe: classeEasi(v) })
    }
    case 'scorad': {
      const b = INTENSITE_SCORAD.reduce((t, c) => t + d[c.cle], 0)
      const objectif = arrondi1(d.etendue / 5 + (7 * b) / 2)
      const aC = d.prurit !== undefined && d.sommeil !== undefined
      if (!aC) {
        return {
          complet: true,
          resultat: { valeur: objectif, max: 83, texte: `SCORAD objectif ${formatNombre(objectif)} / 83`, classe: classeOScorad(objectif), objectif },
        }
      }
      const total = arrondi1(objectif + d.prurit + d.sommeil)
      return res(total, { classe: classeScorad(total), complement: `SCORAD objectif ${formatNombre(objectif)} / 83 — ${classeOScorad(objectif)}`, objectif })
    }
    case 'salt': {
      const v = arrondi1(0.4 * d.vertex + 0.18 * d.droit + 0.18 * d.gauche + 0.24 * d.arriere)
      return res(v, { classe: classeSalt(v) })
    }
    case 'bsa': return res(d.pourcentage)
    case 'dlqi': return res(d.total, { classe: classeDlqi(d.total) })
    case 'gea': {
      const comptes = [['comedons', 'comédons'], ['papulopustules', 'papulo-pustules'], ['nodules', 'nodules']]
        .filter(([k]) => d[k] !== undefined).map(([k, l]) => `${d[k]} ${l}`)
      return res(d.grade, { classe: ECHELLE_GEA[d.grade]?.replace(/^\d · /, ''), ...(comptes.length ? { complement: comptes.join(', ') } : {}) })
    }
  }
}

/** Le texte d'un score pour le compte rendu : « PASI 12,4 / 72 ». Un score
 *  incomplet n'y figure pas. */
export function phraseScore(s: ScoreSaisi): string | null {
  const c = calculerScore(s)
  if (!c.complet) return null
  const r = c.resultat
  return [r.texte, r.classe, r.complement].filter(Boolean).join(' — ')
}

// ── Évolution ───────────────────────────────────────────────────────────────

export type PointScore = { date: string; valeur: number; consultationId?: string }

/** Variation par rapport à la première mesure : « −75 % ». Utilisée pour les
 *  réponses PASI 50/75/90/100, qui se définissent exactement ainsi
 *  (amélioration ≥ 50 %, 75 %…, par rapport à l'inclusion). Sans mesure
 *  initiale non nulle, pas de pourcentage. */
export function variationDepuisDebut(points: PointScore[]): number | null {
  if (points.length < 2) return null
  const tri = [...points].sort((a, b) => a.date.localeCompare(b.date))
  const debut = tri[0].valeur
  const fin = tri[tri.length - 1].valeur
  if (!(debut > 0)) return null
  return Math.round(((fin - debut) / debut) * 1000) / 10
}

/** PASI 50 / 75 / 90 / 100 atteint, ou rien. */
export function reponsePasi(points: PointScore[]): string | null {
  const v = variationDepuisDebut(points)
  if (v === null || v > -50) return null
  const amelioration = -v
  if (amelioration >= 100) return 'PASI 100'
  if (amelioration >= 90) return 'PASI 90'
  if (amelioration >= 75) return 'PASI 75'
  return 'PASI 50'
}

/** Les points d'un type de score, à partir des consultations (date + colonne
 *  `scores`). Les scores incomplets sont ignorés ; plusieurs scores du même
 *  type dans une consultation : le dernier saisi.
 *
 *  SCORAD : deux séries qu'on ne mélange JAMAIS — le SCORAD complet (sur 103,
 *  seulement quand prurit et sommeil sont saisis) et le SCORAD objectif (sur
 *  83, toujours calculable). Comparer l'un à l'autre fausserait l'écart. */
export function serieDeScores(
  consultations: { id?: string; date_consultation: string; scores?: unknown }[],
  type: TypeScore,
  mode: 'valeur' | 'objectif' = 'valeur',
): PointScore[] {
  const points: PointScore[] = []
  for (const c of consultations) {
    const ss = scoresDepuis(c.scores).filter((s) => s.type === type)
    const dernier = ss[ss.length - 1]
    if (!dernier) continue
    const calc = calculerScore(dernier)
    if (!calc.complet) continue
    if (type === 'scorad') {
      if (mode === 'objectif') { if (calc.resultat.objectif !== undefined) points.push({ date: c.date_consultation, valeur: calc.resultat.objectif, consultationId: c.id }) }
      else if (calc.resultat.max === 103) points.push({ date: c.date_consultation, valeur: calc.resultat.valeur, consultationId: c.id })
      continue
    }
    points.push({ date: c.date_consultation, valeur: calc.resultat.valeur, consultationId: c.id })
  }
  return points.sort((a, b) => a.date.localeCompare(b.date))
}
