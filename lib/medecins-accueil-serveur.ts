// Page d'accueil : les villes pourvues du pied de page, lues une fois par heure.
//
// Depuis le 9 déc. 2026, la section « Les médecins près de chez vous » ne
// montre plus de fiches de praticiens : ce sont huit cartes de villes qui
// mènent à la recherche (components/home/VillesAccueil.tsx). Seules les villes
// sont encore lues ici.
//
// Mêmes critères que les pages publiques par ville et par spécialité :
// compte validé (`approved`) et abonnement actif. Seules des colonnes déjà
// publiques sur la fiche de réservation sont lues — jamais l'e-mail.

import { clientGardable } from '@/lib/seo-liens'
import { villesPourvues, type PraticienAccueil } from '@/lib/medecins-accueil'
import { FILTRE_COMPTES_TEST } from '@/lib/comptes-test'

export interface DonneesAccueil {
  villes: { href: string; nom: string }[]
}

export async function chargerMedecinsAccueil(): Promise<DonneesAccueil> {
  try {
    const { data, error } = await clientGardable()
      .from('doctors')
      .select('city')
      .eq('status', 'approved')
      .eq('subscription_status', 'actif')
      .not('id', 'in', FILTRE_COMPTES_TEST)
    if (error) {
      console.error('[Accueil] praticiens illisibles :', error.message)
      return { villes: [] }
    }
    return { villes: villesPourvues((data ?? []) as PraticienAccueil[]) }
  } catch (e) {
    // La section disparaît, l'accueil s'affiche quand même.
    console.error('[Accueil] praticiens non chargés :', e instanceof Error ? e.message : e)
    return { villes: [] }
  }
}
