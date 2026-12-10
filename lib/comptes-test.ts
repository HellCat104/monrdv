// Comptes de test : ils restent utilisables (connexion, page de réservation
// par lien direct, essais), mais n'apparaissent dans aucune liste publique —
// recherche, pages ville et ville/spécialité, plan du site, accueil.
//
// Aujourd'hui un seul : Dr Mohammed Ben Ali (Rabat). Tous les autres comptes
// sont de vrais praticiens.

export const COMPTES_TEST_IDS: readonly string[] = [
  '0aec8fe2-a5cd-41da-807c-8775e7c7f375', // Mohammed Ben Ali
]

export function estCompteTest(id: string | null | undefined): boolean {
  return !!id && COMPTES_TEST_IDS.includes(id)
}

/** Retire les comptes de test d'une liste déjà lue. */
export function sansComptesTest<T extends { id?: string | null }>(lignes: T[]): T[] {
  return lignes.filter((l) => !estCompteTest(l.id))
}

/** Filtre PostgREST à poser sur une requête `doctors` :
 *  `.not('id', 'in', FILTRE_COMPTES_TEST)`. */
export const FILTRE_COMPTES_TEST = `(${COMPTES_TEST_IDS.join(',')})`
