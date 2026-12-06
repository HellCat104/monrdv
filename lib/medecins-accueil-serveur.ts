// Page d'accueil : les praticiens réservables, lus une fois par heure.
//
// Mêmes critères que les pages publiques par ville et par spécialité :
// compte validé (`approved`) et abonnement actif. Seules des colonnes déjà
// publiques sur la fiche de réservation sont lues — jamais l'e-mail.
//
// Les CRÉNEAUX ne sont pas lus ici : gardés une heure, ils annonceraient des
// places déjà prises. Le navigateur les demande en direct (MedecinsProches).

import { clientGardable } from '@/lib/seo-liens'
import { displayName } from '@/lib/profession'
import { construireOnglets, villesPourvues, type OngletAccueil, type PraticienAccueil } from '@/lib/medecins-accueil'

export interface DonneesAccueil {
  onglets: OngletAccueil[]
  villes: { href: string; nom: string }[]
}

export async function chargerMedecinsAccueil(): Promise<DonneesAccueil> {
  try {
    const { data, error } = await clientGardable()
      .from('doctors')
      .select('id, name, specialty, specialties, slug, city, address, photo_url')
      .eq('status', 'approved')
      .eq('subscription_status', 'actif')
    if (error) {
      console.error('[Accueil] praticiens illisibles :', error.message)
      return { onglets: [], villes: [] }
    }
    const praticiens = (data ?? []) as PraticienAccueil[]
    return {
      onglets: construireOnglets(praticiens, (p) => displayName(p.name, ...(p.specialties ?? []), p.specialty)),
      villes: villesPourvues(praticiens),
    }
  } catch (e) {
    // La section disparaît, l'accueil s'affiche quand même.
    console.error('[Accueil] praticiens non chargés :', e instanceof Error ? e.message : e)
    return { onglets: [], villes: [] }
  }
}
