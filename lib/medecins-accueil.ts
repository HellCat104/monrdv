// Page d'accueil : la section « Les médecins près de chez vous » et la phrase
// de recherche. Module PUR, testé seul (scripts/tests/medecins-accueil.test.mjs).
//
// Les onglets ne sont JAMAIS une liste écrite à la main (« pédiatres à
// Casablanca »…) : un onglet sans médecin derrière serait une promesse vide.
// Ils sont tirés des praticiens réellement réservables, les spécialités
// prioritaires de MonRDV d'abord.

import { SPECIALITE_SLUGS, VILLE_SLUGS } from './seo-slugs'

export interface PraticienAccueil {
  id: string
  name: string
  specialty: string | null
  specialties: string[] | null
  slug: string
  city: string | null
  address: string | null
  photo_url: string | null
}

export interface FicheAccueil {
  id: string
  slug: string
  nom: string
  specialite: string
  adresse: string
  photo: string | null
  initiales: string
}

export interface OngletAccueil {
  cle: string
  libelle: string
  lienTous: string
  fiches: FicheAccueil[]
}

/** Ordre d'apparition : les cibles de MonRDV d'abord. */
const PRIORITE = [
  'Médecin généraliste', 'Pédiatre', 'Dentiste', 'Dermatologue',
  'Gynécologue', 'Cardiologue', 'Ophtalmologue',
]

const COURT: Record<string, string> = {
  'Médecin généraliste': 'Généralistes',
  'Médecine esthétique': 'Médecine esthétique',
  'ORL (Oto-rhino-laryngologiste)': 'ORL',
  'Nutritionniste / Diététicien': 'Nutritionnistes',
}

/** « Pédiatre » → « Pédiatres », « Chirurgien général » → « Chirurgiens généraux »
 *  n'est pas visé : on ajoute un s aux mots qui n'en ont pas, sans plus. */
export function pluriel(specialite: string): string {
  if (COURT[specialite]) return COURT[specialite]
  return specialite
    .split(' ')
    .map((m) => (/[sxz]$/i.test(m) ? m : `${m}s`))
    .join(' ')
}

/** Ce que la phrase « Je cherche un … » affiche pour une spécialité. */
export function motRecherche(specialite: string): string {
  if (!specialite) return 'médecin'
  if (specialite === 'Médecine esthétique') return 'médecin esthétique'
  if (specialite === 'ORL (Oto-rhino-laryngologiste)') return 'ORL'
  if (specialite === 'Nutritionniste / Diététicien') return 'nutritionniste'
  // Minuscule initiale, sauf sigle (deux majuscules de suite).
  if (/^[A-ZÀ-Ý]{2}/.test(specialite)) return specialite
  return specialite.charAt(0).toLowerCase() + specialite.slice(1)
}

/** Recherche tolérante : sans accents, sans casse, n'importe où dans le mot. */
export function correspond(libelle: string, saisie: string): boolean {
  const n = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  return n(libelle).includes(n(saisie.trim()))
}

function initiales(nom: string): string {
  const mots = nom.replace(/^(Dr|Pr)\.?\s+/i, '').split(/\s+/).filter(Boolean)
  return ((mots[0]?.[0] ?? '') + (mots[1]?.[0] ?? '')).toUpperCase() || 'M'
}

/**
 * Jusqu'à `max` onglets (spécialité × ville), chacun avec jusqu'à `parOnglet`
 * fiches. Une spécialité n'occupe qu'un onglet tant que d'autres attendent :
 * quatre onglets « généraliste » dans quatre villes montreraient moins.
 * `nomAffiche` met le titre (« Dr », « Pr ») selon la profession.
 */
export function construireOnglets(
  praticiens: PraticienAccueil[],
  nomAffiche: (p: PraticienAccueil, specialite: string) => string,
  max = 4,
  parOnglet = 3,
): OngletAccueil[] {
  const specSlug = new Map(Object.entries(SPECIALITE_SLUGS).map(([s, nom]) => [nom, s]))
  const villeSlug = new Map(Object.entries(VILLE_SLUGS).map(([s, nom]) => [nom, s]))

  const groupes = new Map<string, { spec: string; ville: string; liste: PraticienAccueil[] }>()
  for (const p of praticiens) {
    if (!p.city || !villeSlug.has(p.city) || !p.slug) continue
    const specs = p.specialties && p.specialties.length > 0 ? p.specialties : (p.specialty ? [p.specialty] : [])
    for (const sp of specs) {
      if (!specSlug.has(sp)) continue
      const cle = `${specSlug.get(sp)}/${villeSlug.get(p.city)}`
      const g = groupes.get(cle)
      if (g) g.liste.push(p)
      else groupes.set(cle, { spec: sp, ville: p.city, liste: [p] })
    }
  }

  const rang = (sp: string) => { const i = PRIORITE.indexOf(sp); return i === -1 ? PRIORITE.length : i }
  const tries = Array.from(groupes.entries()).sort(([ca, a], [cb, b]) =>
    rang(a.spec) - rang(b.spec) || b.liste.length - a.liste.length || ca.localeCompare(cb))

  // D'abord une spécialité par onglet, puis on complète.
  const choisis: typeof tries = []
  const vues = new Set<string>()
  for (const t of tries) {
    if (choisis.length >= max) break
    if (!vues.has(t[1].spec)) { choisis.push(t); vues.add(t[1].spec) }
  }
  for (const t of tries) {
    if (choisis.length >= max) break
    if (!choisis.includes(t)) choisis.push(t)
  }

  return choisis.map(([cle, g]) => ({
    cle,
    libelle: `${pluriel(g.spec)} à ${g.ville}`,
    lienTous: `/medecin/${cle}`,
    fiches: g.liste
      .slice()
      .sort((a, b) => Number(!!b.photo_url) - Number(!!a.photo_url) || a.name.localeCompare(b.name))
      .slice(0, parOnglet)
      .map((p) => {
        const nom = nomAffiche(p, g.spec)
        return {
          id: p.id,
          slug: p.slug,
          nom,
          specialite: g.spec,
          adresse: [p.address, p.city].filter(Boolean).join(', '),
          photo: p.photo_url || null,
          initiales: initiales(p.name),
        }
      }),
  }))
}

/** Villes qui ont au moins un praticien, pour les liens « Médecins à … ». */
export function villesPourvues(praticiens: PraticienAccueil[], max = 6): { href: string; nom: string }[] {
  const villeSlug = new Map(Object.entries(VILLE_SLUGS).map(([s, nom]) => [nom, s]))
  const compte = new Map<string, number>()
  for (const p of praticiens) if (p.city && villeSlug.has(p.city)) compte.set(p.city, (compte.get(p.city) ?? 0) + 1)
  return Array.from(compte.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([nom]) => ({ href: `/medecins/${villeSlug.get(nom)}`, nom }))
}

/**
 * Les `n` prochains jours, à l'heure du Maroc, avec leur libellé :
 * « Aujourd'hui », « Demain », puis « jeudi 11 ».
 */
export function joursAVenir(maintenant: Date, n = 7): { iso: string; libelle: string }[] {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(maintenant)
  const [a, m, j] = iso.split('-').map(Number)
  const base = Date.UTC(a, m - 1, j)
  const jours: { iso: string; libelle: string }[] = []
  for (let i = 0; i < n; i++) {
    const d = new Date(base + i * 86400000)
    const libelle = i === 0 ? 'Aujourd’hui' : i === 1 ? 'Demain'
      : new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric' }).format(d)
    jours.push({ iso: d.toISOString().slice(0, 10), libelle: libelle.charAt(0).toUpperCase() + libelle.slice(1) })
  }
  return jours
}
