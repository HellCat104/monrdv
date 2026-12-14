// COMPLÉMENTS DE PÉDIATRIE (chantier du 14 déc. 2026, phase 11).
//
// La pédiatrie avait déjà ses courbes OMS (âge corrigé du prématuré), son
// calendrier vaccinal et ses repères de développement. Il lui manquait :
//
//   1. les DÉPISTAGES par âge — ce qu'un examen systématique doit avoir
//      vérifié à chaque âge, et qu'on oublie faute de liste : audition et TSH
//      néonatales, hanches, reflet rouge, strabisme, anémie, dents, tension,
//      scoliose. La vision à 4 ans et l'audition à 5 ans sont déjà dans les
//      repères de développement : elles n'y sont pas répétées ;
//   2. les DOSES AU POIDS des médicaments les plus prescrits à l'enfant, en mg
//      et en mL de la forme choisie.
//
// Repères usuels (carnet de santé, OMS) et doses de référence : à vérifier et
// à adapter par le médecin. Rien n'est prescrit automatiquement.

// ════════════════════════════════════════════════════════════════════════════
// Les dépistages
// ════════════════════════════════════════════════════════════════════════════

export interface Depistage {
  cle: string
  label: string
  /** Fenêtre en mois depuis la naissance. */
  de: number
  a: number
  aide?: string
}

export const DEPISTAGES: Depistage[] = [
  { cle: 'tsh_neonatale', label: 'Dépistage néonatal de l’hypothyroïdie (TSH)', de: 0, a: 1, aide: 'Vérifier qu’il a été fait à la maternité.' },
  { cle: 'audition_neonatale', label: 'Dépistage auditif néonatal', de: 0, a: 1 },
  { cle: 'reflet_rouge', label: 'Reflet rouge pupillaire (cataracte, rétinoblastome)', de: 0, a: 2 },
  { cle: 'hanches', label: 'Examen des hanches (luxation)', de: 0, a: 4, aide: 'Échographie vers 1 mois s’il y a un facteur de risque.' },
  { cle: 'strabisme', label: 'Recherche d’un strabisme', de: 8, a: 12 },
  { cle: 'hemoglobine', label: 'Hémoglobine (anémie par carence en fer)', de: 9, a: 12 },
  { cle: 'dentaire', label: 'Première visite chez le dentiste', de: 12, a: 36 },
  { cle: 'tension', label: 'Première mesure de la tension, puis chaque année', de: 36, a: 48 },
  { cle: 'scoliose', label: 'Recherche d’une scoliose', de: 120, a: 168 },
]

export type StatutDepistage = 'fait' | 'en_retard' | 'maintenant' | 'a_venir' | 'non_renseigne'

export interface EtatDepistage {
  depistage: Depistage
  statut: StatutDepistage
  /** Jour où il a été noté fait. */
  faitLe: string | null
  /** Début et fin de la fenêtre (AAAA-MM-JJ). */
  du: string
  au: string
}

/** Au-delà de ce délai après la fenêtre, un dépistage jamais noté n'est plus
 *  « en retard » mais « non renseigné » : un enfant de 10 ans vu pour la
 *  première fois a eu ses dépistages néonatals ailleurs ; inutile de les lui
 *  signaler en rouge. */
export const MOIS_RETARD_MAX = 12

export function ajouterMoisJour(jour: string, mois: number): string {
  const d = new Date(`${jour}T00:00:00Z`)
  const entiers = Math.floor(mois)
  const cible = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + entiers, 1))
  const dernierJour = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate()
  cible.setUTCDate(Math.min(d.getUTCDate(), dernierJour))
  return cible.toISOString().slice(0, 10)
}

export interface FaitDepistage { type: string; fait_le: string; donnees: Record<string, unknown> | null; annule_le: string | null }

export function etatDepistages(naissance: string, faits: FaitDepistage[], aujourdhui: string): EtatDepistage[] {
  const faitsLe = new Map<string, string>()
  for (const f of faits) {
    if (f.type !== 'depistage' || f.annule_le) continue
    const cle = String(f.donnees?.cle ?? '')
    if (cle && (!faitsLe.has(cle) || f.fait_le > faitsLe.get(cle)!)) faitsLe.set(cle, f.fait_le)
  }
  return DEPISTAGES.map((d) => {
    const du = ajouterMoisJour(naissance, d.de)
    const au = ajouterMoisJour(naissance, d.a)
    const faitLe = faitsLe.get(d.cle) ?? null
    const statut: StatutDepistage = faitLe ? 'fait'
      : aujourdhui < du ? 'a_venir'
        : aujourdhui <= au ? 'maintenant'
          : aujourdhui <= ajouterMoisJour(au, MOIS_RETARD_MAX) ? 'en_retard'
            : 'non_renseigne'
    return { depistage: d, statut, faitLe, du, au }
  })
}

/** « entre 9 et 12 mois », « avant 1 mois », « entre 3 et 4 ans ». */
export function fenetre(d: Depistage): string {
  const enAns = (m: number) => m >= 24 && m % 12 === 0
  const age = (m: number) => (enAns(m) ? `${m / 12} ans` : `${m} mois`)
  if (d.de === 0) return `avant ${age(d.a)}`
  if (enAns(d.de) && enAns(d.a)) return `entre ${d.de / 12} et ${d.a / 12} ans`
  if (!enAns(d.de) && !enAns(d.a)) return `entre ${d.de} et ${d.a} mois`
  return `entre ${age(d.de)} et ${age(d.a)}`
}

// ════════════════════════════════════════════════════════════════════════════
// Les doses au poids
// ════════════════════════════════════════════════════════════════════════════

export interface FormeGalenique { label: string; mgParMl: number }

export interface DosePoids {
  cle: string
  molecule: string
  /** Dose de référence en mg/kg PAR JOUR. */
  mgKgJour: number
  /** Nombres de prises possibles ; le premier par défaut. */
  prises: number[]
  /** « toutes les 6 h ». */
  rythme: (prises: number) => string
  /** Plafond en mg par jour (dose adulte). */
  plafondJour: number
  /** Âge minimum en mois. */
  ageMinMois?: number
  duree?: string
  formes: FormeGalenique[]
  note?: string
}

const rythmeHoraire = (n: number) => (n === 1 ? 'une fois par jour' : `${n} fois par jour (toutes les ${Math.round(24 / n)} h)`)

export const DOSES_POIDS: DosePoids[] = [
  { cle: 'paracetamol', molecule: 'Paracétamol', mgKgJour: 60, prises: [4], rythme: rythmeHoraire, plafondJour: 3000,
    formes: [{ label: 'Suspension buvable 24 mg/mL (2,4 %)', mgParMl: 24 }],
    note: '15 mg/kg par prise.' },
  { cle: 'ibuprofene', molecule: 'Ibuprofène', mgKgJour: 30, prises: [3], rythme: rythmeHoraire, plafondJour: 1200, ageMinMois: 3,
    formes: [{ label: 'Suspension buvable 20 mg/mL', mgParMl: 20 }],
    note: '10 mg/kg par prise. Pas en cas de varicelle ni de déshydratation.' },
  { cle: 'amoxicilline', molecule: 'Amoxicilline', mgKgJour: 80, prises: [2, 3], rythme: rythmeHoraire, plafondJour: 3000,
    formes: [{ label: 'Suspension 250 mg/5 mL', mgParMl: 50 }, { label: 'Suspension 500 mg/5 mL', mgParMl: 100 }] },
  { cle: 'amox_clav', molecule: 'Amoxicilline + acide clavulanique', mgKgJour: 80, prises: [2, 3], rythme: rythmeHoraire, plafondJour: 3000,
    formes: [{ label: 'Suspension 100 mg/12,5 mg par mL', mgParMl: 100 }],
    note: 'Dose exprimée en amoxicilline.' },
  { cle: 'cefixime', molecule: 'Céfixime', mgKgJour: 8, prises: [2], rythme: rythmeHoraire, plafondJour: 400,
    formes: [{ label: 'Suspension 100 mg/5 mL', mgParMl: 20 }] },
  { cle: 'azithromycine', molecule: 'Azithromycine', mgKgJour: 20, prises: [1], rythme: rythmeHoraire, plafondJour: 500, duree: '3 jours',
    formes: [{ label: 'Suspension 200 mg/5 mL', mgParMl: 40 }] },
  { cle: 'prednisolone', molecule: 'Prednisolone', mgKgJour: 1, prises: [1], rythme: rythmeHoraire, plafondJour: 60,
    formes: [], note: 'Jusqu’à 2 mg/kg/j selon l’indication.' },
]

export interface DoseCalculeePoids {
  /** mg par prise, arrondi au mg. */
  mgPrise: number
  /** mg par jour. */
  mgJour: number
  /** Le plafond adulte a été atteint. */
  plafonne: boolean
  /** mL par prise de la forme choisie, à 0,1 mL près. */
  mlPrise: number | null
  /** L'âge est sous l'âge minimum. */
  tropJeune: boolean
}

export function doseAuPoids(d: DosePoids, poidsKg: number, prises: number, mgKgJour = d.mgKgJour, forme?: FormeGalenique | null, ageMois?: number | null): DoseCalculeePoids | null {
  if (!(poidsKg > 0) || !(prises > 0) || !(mgKgJour > 0)) return null
  const brutJour = mgKgJour * poidsKg
  const plafonne = brutJour > d.plafondJour
  const mgJour = Math.min(brutJour, d.plafondJour)
  const mgPrise = Math.round(mgJour / prises)
  const mlPrise = forme ? Math.round((mgPrise / forme.mgParMl) * 10) / 10 : null
  return {
    mgPrise, mgJour: Math.round(mgJour), plafonne, mlPrise,
    tropJeune: d.ageMinMois != null && ageMois != null && ageMois < d.ageMinMois,
  }
}

/** Le poids est-il assez récent pour prescrire ? Un nourrisson change vite. */
export function poidsAncien(jourPoids: string, aujourdhui: string, ageMois: number | null): boolean {
  const jours = Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${jourPoids}T00:00:00Z`)) / 86_400_000)
  return jours > (ageMois != null && ageMois < 24 ? 30 : 90)
}
