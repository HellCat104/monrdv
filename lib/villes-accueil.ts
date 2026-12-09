// Page d'accueil : les huit villes de la section « Les médecins près de chez
// vous », et la spécialité de la vitrine. Module PUR, testé seul
// (scripts/tests/villes-accueil.test.mjs).
//
// Le nom de chaque ville est la valeur EXACTE de VILLES_MAROC (types/index.ts) :
// c'est elle que la page de recherche présélectionne dans sa liste et qu'elle
// envoie à /api/search, qui compare à l'égalité. « Fes » ou « Meknes » sans
// accent ne trouveraient personne.
//
// Aucun nombre de médecins n'est affiché sur les cartes : un « 1 médecin »
// dessert plus qu'il n'aide, et une ville sans praticien mène à une page de
// recherche qui le dit clairement (app/recherche).

export type CleVille = 'rabat' | 'casablanca' | 'marrakech' | 'tanger' | 'fes' | 'agadir' | 'meknes' | 'oujda'

export interface VilleAccueil {
  cle: CleVille
  /** Valeur exacte de VILLES_MAROC. */
  nom: string
  /** Le lieu dessiné sur la carte. */
  monument: string
}

/** Dans l'ordre d'affichage : Rabat en grand, Casablanca en hauteur, puis les autres. */
export const VILLES_ACCUEIL: VilleAccueil[] = [
  { cle: 'rabat', nom: 'Rabat', monument: 'Tour Hassan' },
  { cle: 'casablanca', nom: 'Casablanca', monument: 'Mosquée Hassan II' },
  { cle: 'marrakech', nom: 'Marrakech', monument: 'Koutoubia' },
  { cle: 'tanger', nom: 'Tanger', monument: 'Phare du cap Spartel' },
  { cle: 'fes', nom: 'Fès', monument: 'Bab Boujloud' },
  { cle: 'agadir', nom: 'Agadir', monument: 'Agadir Oufella' },
  { cle: 'meknes', nom: 'Meknès', monument: 'Bab Mansour' },
  { cle: 'oujda', nom: 'Oujda', monument: 'Bab Sidi Abdelwahab' },
]

/** La page de recherche, ville déjà choisie ; la spécialité s'y affine ensuite. */
export function lienVille(nom: string): string {
  return `/recherche?ville=${encodeURIComponent(nom)}`
}

/** La page de recherche, spécialité déjà choisie (comportement inchangé). */
export function lienSpecialite(specialite: string): string {
  return `/recherche?specialite=${encodeURIComponent(specialite)}`
}
