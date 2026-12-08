// LA BASE MAROCAINE DES MÉDICAMENTS, CÔTÉ ORDONNANCE.
//
// Les données viennent de cabdivin.com et med.ma (relevé daté, fichier
// lib/data/medicaments-maroc.json, script scripts/donnees/medicaments-maroc.mjs).
// Ce module ne fait que CHERCHER et METTRE EN FORME : il n'ajoute ni ne
// complète rien. Deux règles en découlent :
//
//   · un statut de commercialisation s'affiche tel que la source le donne,
//     avec sa source et sa date. Une fiche sans statut est dite « statut non
//     renseigné » — jamais « disponible » ;
//   · la ligne d'ordonnance n'a pas de posologie par défaut : c'est le
//     médecin qui l'écrit. On l'aide à la composer, on ne la propose pas.
//
// Le moteur d'ordonnance reste celui de MonRDV (texte libre, versions,
// finalisation v107) : une ligne composée ici est du texte déposé dans
// l'éditeur, que le médecin relit et peut corriger.

export type Medicament = {
  nom: string
  substance: string
  dci: string
  dosage: string
  forme: string
  presentation: string
  labo: string
  statut: string
  ppv: number | null
  classe: string
  classeDetail: string
  famille: string
  sources: string[]
  lien: string
  lien2: string
}

export type BaseMedicaments = {
  sources: string[]
  collecte_le: string
  note: string
  colonnes: string[]
  lignes: unknown[][]
}

export function depuisBase(base: BaseMedicaments): Medicament[] {
  const i = (c: string) => base.colonnes.indexOf(c)
  const idx = Object.fromEntries(['nom', 'substance', 'dci', 'dosage', 'forme', 'presentation', 'labo', 'statut', 'ppv', 'classe', 'classeDetail', 'famille', 'sources', 'lien', 'lien2'].map((c) => [c, i(c)]))
  const s = (l: unknown[], c: string) => (idx[c] >= 0 ? String(l[idx[c]] ?? '') : '')
  return base.lignes.map((l) => ({
    nom: s(l, 'nom'), substance: s(l, 'substance'), dci: s(l, 'dci'), dosage: s(l, 'dosage'),
    forme: s(l, 'forme'), presentation: s(l, 'presentation'), labo: s(l, 'labo'), statut: s(l, 'statut'),
    ppv: typeof l[idx.ppv] === 'number' ? (l[idx.ppv] as number) : null,
    classe: s(l, 'classe'), classeDetail: s(l, 'classeDetail'), famille: s(l, 'famille'),
    sources: s(l, 'sources').split('+').filter(Boolean), lien: s(l, 'lien'), lien2: s(l, 'lien2'),
  }))
}

// ── Statut de commercialisation ─────────────────────────────────────────────

export type ClasseStatut = 'commercialise' | 'restreint' | 'non_commercialise' | 'retire' | 'inconnu'

/** Le statut brut de cabdivin.com, rangé en cinq familles. On ne déduit rien
 *  d'autre : « Commercialisé AO » reste « appels d'offres », pas « en
 *  pharmacie ». */
export function classeStatut(statut: string): ClasseStatut {
  const s = statut.trim().toLowerCase()
  if (!s) return 'inconnu'
  if (s.startsWith('retiré') || s.startsWith('retire') || s.startsWith('suspendu')) return 'retire'
  if (s === 'commercialisé' || s === 'commercialise') return 'commercialise'
  if (s.startsWith('commercialisé') || s.startsWith('commercialise')) return 'restreint'
  return 'non_commercialise'
}

export const LIBELLES_CLASSE_STATUT: Record<ClasseStatut, string> = {
  commercialise: 'Commercialisé',
  restreint: 'Commercialisé hors officine (appels d’offres ou export)',
  non_commercialise: 'Non commercialisé',
  retire: 'Retiré ou suspendu',
  inconnu: 'Statut non renseigné par les sources',
}

/** La phrase qui accompagne TOUJOURS un statut : d'où il vient, et quand. */
export function mentionStatut(m: Pick<Medicament, 'statut' | 'sources'>, collecteLe: string): string {
  const jour = collecteLe.split('-').reverse().join('/')
  if (!m.statut.trim()) return `Statut non renseigné (fiche ${m.sources.join(' et ') || 'sans source'}, relevé du ${jour})`
  return `« ${m.statut} » selon cabdivin.com, relevé du ${jour}`
}

const ORDRE_STATUT: Record<ClasseStatut, number> = { commercialise: 0, inconnu: 1, restreint: 2, non_commercialise: 3, retire: 4 }

// ── Recherche ───────────────────────────────────────────────────────────────

export type ChampRecherche = 'tout' | 'nom' | 'dci' | 'labo' | 'dosage' | 'forme'
export const CHAMPS_RECHERCHE: { valeur: ChampRecherche; libelle: string }[] = [
  { valeur: 'tout', libelle: 'Tout' },
  { valeur: 'nom', libelle: 'Nom commercial' },
  { valeur: 'dci', libelle: 'DCI / substance' },
  { valeur: 'labo', libelle: 'Laboratoire' },
  { valeur: 'dosage', libelle: 'Dosage' },
  { valeur: 'forme', libelle: 'Forme' },
]

/** Majuscules, sans accents ni ponctuation : « Bétaméthasone 0,05 % » et
 *  « BETAMETHASONE 0.05% » se retrouvent. */
export function normaliser(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/(\d),(\d)/g, '$1.$2').replace(/[^A-Z0-9.%]+/g, ' ').trim()
}

function texteDuChamp(m: Medicament, champ: ChampRecherche): string {
  switch (champ) {
    case 'nom': return m.nom
    case 'dci': return `${m.substance} ${m.dci}`
    case 'labo': return m.labo
    case 'dosage': return `${m.dosage} ${m.nom}`
    case 'forme': return m.forme
    default: return `${m.nom} ${m.substance} ${m.dci} ${m.labo} ${m.dosage} ${m.forme}`
  }
}

export type OptionsRecherche = { champ?: ChampRecherche; tous?: boolean; limite?: number }

/** Les présentations dont le champ contient TOUS les mots tapés. Rang : le nom
 *  qui commence par la saisie, puis le nom qui la contient, puis le reste ;
 *  à rang égal, les commercialisées d'abord. Sans `tous`, les présentations
 *  retirées, suspendues ou non commercialisées sont écartées. */
export function rechercherMedicaments(base: Medicament[], saisie: string, o: OptionsRecherche = {}): Medicament[] {
  const q = normaliser(saisie)
  if (q.length < 2) return []
  const mots = q.split(' ').filter(Boolean)
  const champ = o.champ ?? 'tout'
  const limite = Math.min(Math.max(o.limite ?? 30, 1), 100)
  const trouves: { m: Medicament; rang: number }[] = []
  for (const m of base) {
    const c = classeStatut(m.statut)
    if (!o.tous && (c === 'retire' || c === 'non_commercialise')) continue
    const t = normaliser(texteDuChamp(m, champ))
    if (!mots.every((w) => t.includes(w))) continue
    const n = normaliser(m.nom)
    const rang = (n.startsWith(q) ? 0 : n.includes(q) ? 10 : 20) + ORDRE_STATUT[c]
    trouves.push({ m, rang })
  }
  trouves.sort((a, b) => a.rang - b.rang || a.m.nom.localeCompare(b.m.nom, 'fr') || a.m.presentation.localeCompare(b.m.presentation, 'fr'))
  return trouves.slice(0, limite).map((x) => x.m)
}

// ── Composer une ligne d'ordonnance ─────────────────────────────────────────

const FORMES_LOCALES = /cr[eè]me|pommade|gel|lotion|[eé]mulsion|mousse|shampo|vernis|pâte|pate|application cutan|usage local|solution pour application|spray cutan|poudre pour application|dispositif transdermique|collodion|baume|onguent/i
const FORMES_BUVABLES = /comprim|g[eé]lule|capsule|sirop|buvable|sachet|granul/i

export type Voie = 'locale' | 'orale' | 'autre'
export function voieDeLaForme(forme: string): Voie {
  if (FORMES_LOCALES.test(forme)) return 'locale'
  if (FORMES_BUVABLES.test(forme)) return 'orale'
  return 'autre'
}

/** L'unité de délivrance la plus probable, pour le champ « quantité ». Le
 *  médecin la change d'un mot s'il le faut. */
export function uniteDeLaForme(forme: string): string {
  const f = forme.toLowerCase()
  if (/cr[eè]me|pommade|gel|pâte|pate|baume|onguent/.test(f)) return 'tube'
  if (/lotion|solution|shampo|[eé]mulsion|sirop|suspension|mousse|spray/.test(f)) return 'flacon'
  return 'boîte'
}

export const FREQUENCES = [
  '1 fois par jour', '2 fois par jour', '3 fois par jour', 'le matin', 'le soir',
  '1 jour sur 2', '2 fois par semaine', '1 fois par semaine', 'si besoin',
]

export const UNITES_DUREE = ['jours', 'semaines', 'mois'] as const

export type LigneOrdonnance = {
  medicament: string        // nom commercial (avec dosage s'il y figure)
  forme?: string
  posologie?: string        // « 1 comprimé », « une couche mince »
  frequence?: string
  duree?: string            // nombre
  uniteDuree?: (typeof UNITES_DUREE)[number]
  quantite?: string         // nombre
  uniteQuantite?: string    // tube, boîte, flacon…
  instructions?: string     // zone, consignes d'application
}

const pluriel = (n: string, unite: string) => (Number(n.replace(',', '.')) > 1 && !/s$|x$/.test(unite) ? `${unite}s` : unite)

/** La ligne telle qu'elle s'écrira sur l'ordonnance. Seuls les éléments
 *  saisis y figurent : rien n'est ajouté par défaut. */
export function composerLigne(l: LigneOrdonnance): string {
  const nom = l.medicament.trim()
  if (!nom) return ''
  const tete = [nom, (l.forme ?? '').trim().toLowerCase()].filter(Boolean).join(', ')
  const voie = voieDeLaForme(l.forme ?? '')
  const morceaux: string[] = []
  const poso = (l.posologie ?? '').trim()
  const freq = (l.frequence ?? '').trim()
  if (poso || freq) {
    const verbe = voie === 'locale' && poso && !/^appliqu/i.test(poso) ? 'Appliquer ' : ''
    const debut = poso ? `${verbe}${verbe ? poso.charAt(0).toLowerCase() + poso.slice(1) : poso.charAt(0).toUpperCase() + poso.slice(1)}` : ''
    morceaux.push([debut, freq].filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase()))
  }
  const instr = (l.instructions ?? '').trim()
  if (instr) morceaux.push(instr.replace(/\.$/, ''))
  const duree = (l.duree ?? '').trim()
  if (duree && Number(duree.replace(',', '.')) > 0) morceaux.push(`pendant ${duree} ${l.uniteDuree ?? 'jours'}`)
  let ligne = tete
  if (morceaux.length) ligne += ` — ${morceaux.join(', ')}.`
  const qte = (l.quantite ?? '').trim()
  if (qte && Number(qte.replace(',', '.')) > 0) {
    const unite = (l.uniteQuantite ?? '').trim() || 'boîte'
    ligne += `${morceaux.length ? '' : ' —'} Quantité : ${qte} ${pluriel(qte, unite)}.`
  }
  return ligne.replace(/\s+/g, ' ').trim()
}

/** Le nom d'une présentation tel qu'on l'écrit : le nom commercial, et son
 *  dosage s'il n'y figure pas déjà. */
export function nomPrescrit(m: Pick<Medicament, 'nom' | 'dosage'>): string {
  const nom = m.nom.trim()
  const d = m.dosage.trim()
  if (!d || normaliser(nom).includes(normaliser(d))) return nom
  return `${nom} ${d}`
}

/** Ce que l'API renvoie : une projection, jamais la base entière. */
export type ResultatMedicament = Pick<Medicament, 'nom' | 'substance' | 'dci' | 'dosage' | 'forme' | 'presentation' | 'labo' | 'statut' | 'ppv' | 'sources' | 'lien' | 'lien2'> & {
  classe_statut: ClasseStatut
  mention_statut: string
}

export function projeter(m: Medicament, collecteLe: string): ResultatMedicament {
  return {
    nom: m.nom, substance: m.substance, dci: m.dci, dosage: m.dosage, forme: m.forme,
    presentation: m.presentation, labo: m.labo, statut: m.statut, ppv: m.ppv,
    sources: m.sources, lien: m.lien, lien2: m.lien2,
    classe_statut: classeStatut(m.statut), mention_statut: mentionStatut(m, collecteLe),
  }
}
