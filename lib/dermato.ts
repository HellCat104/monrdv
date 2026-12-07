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
