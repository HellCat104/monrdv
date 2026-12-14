// LES BRANCHES DE SPÉCIALITÉ — le socle commun (chantier du 14 déc. 2026).
//
// ── POURQUOI UN SOCLE, ET PAS ONZE ÉCRANS ───────────────────────────────────
//
// Cardiologue, endocrinologue, pneumologue, urologue… lisent leurs dossiers
// de la même façon : QUELQUES CHIFFRES suivis dans le temps (HbA1c, tension,
// VEMS, PSA), un SCORE à refaire à chaque visite, et des EXAMENS À NE PAS
// LAISSER PASSER (fond d'œil annuel du diabétique, contrôles d'une
// biothérapie). Seul le contenu change. Onze copies du même écran, ce
// seraient onze endroits à corriger, et onze écrans qui divergent.
//
// Chaque spécialité est donc une CONFIGURATION (lib/specialite-*.ts) : ses
// chiffres, ses échéances, ses fiches, ses rubriques et ses trames. Ce
// fichier ne connaît aucune spécialité en particulier ; il calcule.
//
// ── OÙ VIVENT LES DONNÉES ───────────────────────────────────────────────────
//
// Les CHIFFRES sont des constantes : `vital_signs.values` est un JSONB
// clé → nombre (v7, v18). HbA1c, LDL ou PSA s'y rangent comme le poids, et la
// courbe d'évolution du dossier les trace sans rien ajouter.
//
// Les FAITS (examen réalisé, suivi activé, fiche de traitement) vivent dans
// `suivi_specialite` (v121) : une ligne par fait, jamais modifiée, annulée au
// besoin — un dossier médical ne s'efface pas.
//
// ── CE QUE LE LOGICIEL NE FAIT JAMAIS ───────────────────────────────────────
//
// Il n'affiche aucune norme comme un diagnostic : une flèche dit « a monté »,
// pas « c'est mauvais ». Les seules interprétations sont celles des scores
// publiés, avec leurs seuils publiés. Les échéances sont des rappels
// d'organisation, et le médecin les active patient par patient.
import type { VitalDef } from '@/types'
import type { RubriqueConsultation, TrameConsultation } from '@/lib/gastro'
import { ENDOCRINO } from '@/lib/specialite-endocrino'
import { CARDIO } from '@/lib/specialite-cardio'
import { GYNECO } from '@/lib/specialite-gyneco'
import { PNEUMO } from '@/lib/specialite-pneumo'
import { RHUMATO } from '@/lib/specialite-rhumato'
import { OPHTALMO } from '@/lib/specialite-ophtalmo'
import { ORL } from '@/lib/specialite-orl'
import { UROLOGIE } from '@/lib/specialite-uro'
import { PSYCHIATRIE } from '@/lib/specialite-psy'
import { ONCOLOGIE } from '@/lib/specialite-onco'

export type CleBranche =
  | 'endocrino' | 'cardio' | 'gyneco' | 'pneumo' | 'rhumato'
  | 'ophtalmo' | 'orl' | 'uro' | 'psy' | 'onco'

/** Un chiffre suivi. C'est une constante comme les autres (même table, même
 *  courbe), avec deux précisions pour la carte. */
export interface IndicateurSuivi extends VitalDef {
  /** Lu en couple avec cet autre indicateur : la tension (sys/dia), l'œil
   *  droit et l'œil gauche. */
  avec?: string
  /** Le titre de la tuile du couple (« Tension » par défaut). */
  titreCouple?: string
  /** Un couple de CÔTÉS (OD/OG) plutôt qu'une fraction : « OD 16 · OG 18 ».
   *  Chaque côté garde sa dernière valeur, même mesurée un autre jour. */
  cotes?: [string, string]
  /** Nombre de décimales à l'affichage. */
  decimales?: number
}

/** Un examen à refaire à intervalle fixe. */
export interface EcheanceSuivi {
  cle: string
  label: string
  /** Tous les combien de mois. */
  mois: number
  /** 'mesure' : une valeur de l'indicateur suffit (une HbA1c saisie vaut
   *  « HbA1c faite ») ; 'examen' : le médecin coche « fait le ». */
  source: 'mesure' | 'examen' | 'score'
  /** Pour 'mesure' : la clé de la constante. */
  indicateur?: string
  /** Pour 'score' : la clé du score (un ACT tous les 3 mois). */
  score?: string
}

/** Un suivi qu'on ACTIVE pour un patient (« suivi du diabète »). Sans
 *  activation, aucune échéance : un patient thyroïdien ne doit pas voir
 *  « fond d'œil en retard ». */
export interface ProgrammeSuivi {
  cle: string
  nom: string
  /** Une phrase sous le bouton d'activation. */
  aide: string
  echeances: EcheanceSuivi[]
  /** Un suivi ANCRÉ sur une date d'une fiche (la DDR d'une grossesse) : il
   *  n'a pas de bouton « Activer » — il existe tant que la fiche porte cette
   *  date, et ses étapes (`jalons`) se placent à partir d'elle. */
  ancre?: { fiche: string; champ: string }
  jalons?: JalonSuivi[]
}

/** Une étape à faire UNE fois, dans une fenêtre comptée en semaines depuis la
 *  date d'ancrage (« échographie du 2e trimestre : 20 à 25 SA »). */
export interface JalonSuivi {
  cle: string
  label: string
  /** Début et fin de la fenêtre, en semaines révolues depuis l'ancre. La fin
   *  est incluse jusqu'au dernier jour de cette semaine (25 SA → 25 SA + 6 j). */
  debut: number
  fin: number
  /** 'jours' : debut et fin comptés en JOURS depuis l'ancre, fin incluse
   *  (le contrôle du lendemain d'une opération : J1 à J2). */
  unite?: 'semaines' | 'jours'
  aide?: string
  /** Étape conditionnelle : elle n'existe que si la fiche d'ancrage porte une
   *  de ces valeurs (l'HGPO seulement s'il y a des facteurs de risque). */
  si?: { champ: string; valeurs: string[] }
}

/** Un petit formulaire dont seule la DERNIÈRE version compte (schéma
 *  d'insuline, biothérapie en cours, contraception…). Les versions
 *  précédentes restent : c'est l'historique du traitement. */
export interface ChampFiche {
  cle: string
  label: string
  /** Boutons à choix unique ; absent → texte libre. */
  choix?: string[]
  /** Une case « présent / absent » (facteur de risque) : le résumé ne cite
   *  que ce qui est présent, par son libellé — « HTA · Tabac actif », pas
   *  « Oui · Non · Oui ». */
  ouiNon?: boolean
  /** Une date (AAAA-MM-JJ), saisie par un calendrier. Jamais dans le futur,
   *  sauf `futur` (« à changer avant le… »). */
  date?: boolean
  futur?: boolean
  aide?: string
}
export interface FicheSuivi {
  cle: string
  titre: string
  champs: ChampFiche[]
  /** Un résumé calculé (« 24 SA + 3 j · terme le 12/03/2027 ») à la place de
   *  la simple liste des valeurs. */
  resumer?: (donnees: Record<string, unknown>, aujourdhui: string) => string
  /** Le libellé du bouton qui clôt la fiche (« Arrêté » par défaut). */
  libelleArret?: string
  /** Fiche qui ne concerne qu'une partie des patients (PPC, tuberculose) :
   *  vide, elle n'occupe pas une ligne « Rien en cours » — elle se propose
   *  en un lien « + Ventilation (PPC) » sous les autres. */
  facultative?: boolean
  /** Son résumé ouvre la rubrique « Constantes et résultats » d'une
   *  nouvelle consultation (le terme d'une grossesse, le mois d'un
   *  traitement antituberculeux) — et donc le compte rendu. */
  dansConsultation?: boolean
  /** Le résumé s'affiche en ROUGE quand ceci est vrai (une sonde double J
   *  dont la date de retrait est dépassée). */
  alerte?: (donnees: Record<string, unknown>, aujourdhui: string) => boolean
  /** Un document imprimable tiré de la fiche (le consentement d'une
   *  intervention) : lien vers `${chemin}/${patientId}`. */
  document?: { libelle: string; chemin: string }
}

export interface ConfigSpecialite {
  cle: CleBranche
  /** « Endocrinologie » — le titre des blocs. */
  nom: string
  /** Reconnaît la spécialité dans le libellé du médecin. */
  reconnait: RegExp
  /** Les chiffres saisissables (dans l'ordre du formulaire). */
  indicateurs: IndicateurSuivi[]
  /** Ceux qu'affiche la carte, toujours (3 ou 4). */
  carte: string[]
  /** Ceux qu'elle affiche SEULEMENT s'ils ont une valeur (la TSH d'un
   *  thyroïdien, sans encombrer la carte d'un diabétique). */
  carteSiMesure?: string[]
  programmes: ProgrammeSuivi[]
  fiches: FicheSuivi[]
  /** Les scores publiés de la spécialité (facultatif). */
  scores?: ScoreSuivi[]
  rubriques: RubriqueConsultation[]
  trames: TrameConsultation[]
  /** L'aide du bouton « Consultation » du menu Nouveau. */
  aideConsultation: string
  /** La carte porte le bloc des cures de chimiothérapie (oncologie). */
  cures?: boolean
  /** Des lignes propres à la spécialité, en fin de l'en-tête de consultation
   *  (la dernière cure et ses doses). Reçoit TOUS les faits demandés par
   *  `typesConsultation`. */
  resumeConsultation?: (faits: FaitSuivi[], aujourdhui: string) => string[]
  /** Les types de faits à charger en plus pour `resumeConsultation`. */
  typesConsultation?: string[]
  /** La carte rappelle au médecin qui a une secrétaire que son mode
   *  confidentiel est désactivé (psychiatrie). */
  rappelConfidentialite?: boolean
  /** La carte porte l'audiogramme tonal, fréquence par fréquence (ORL). */
  audiogramme?: boolean
  /** Des gestes notés un par un (les infiltrations du rhumatologue). */
  registres?: RegistreSuivi[]
  /** Les catégories PROPOSÉES pour ranger « Mes modèles » d'ordonnance
   *  (des étiquettes, jamais une posologie : rien n'est livré pré-rempli). */
  categoriesOrdonnance: string[]
}

/** Un REGISTRE : des gestes datés, notés un par un, jamais modifiés (une
 *  erreur s'annule). Faits de type `registre:<cle>`. */
export interface RegistreSuivi {
  cle: string
  titre: string
  /** Le libellé du bouton d'ajout : « Noter une infiltration ». */
  ajout: string
  champs: ChampFiche[]
  /** Une entrée en une ligne : « Genou droit — bétaméthasone 7 mg ». */
  ligne: (donnees: Record<string, unknown>) => string
  /** Ce qui mérite d'être signalé sur l'ensemble (orange) : « Genou droit :
   *  3 infiltrations en 12 mois ». */
  signaux?: (entrees: { jour: string; donnees: Record<string, unknown> }[], aujourdhui: string) => string[]
}

// ════════════════════════════════════════════════════════════════════════════
// Les dates
// ════════════════════════════════════════════════════════════════════════════

/** Le JOUR au Maroc d'un horodatage (ou une date déjà « AAAA-MM-JJ »). */
export function jourDe(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** « AAAA-MM-JJ » + n mois. Le 31 janvier + 1 mois donne le 28 (ou 29)
 *  février, pas le 3 mars. */
export function ajouterMois(jour: string, n: number): string {
  const [a, m, j] = jour.split('-').map(Number)
  const total = (m - 1) + n
  const an = a + Math.floor(total / 12)
  const mois = ((total % 12) + 12) % 12
  const dernier = new Date(Date.UTC(an, mois + 1, 0)).getUTCDate()
  const jj = Math.min(j, dernier)
  return `${an}-${String(mois + 1).padStart(2, '0')}-${String(jj).padStart(2, '0')}`
}

export function ajouterJours(jour: string, n: number): string {
  const d = new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000)
  return d.toISOString().slice(0, 10)
}

export function joursEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
}

// ════════════════════════════════════════════════════════════════════════════
// Les chiffres
// ════════════════════════════════════════════════════════════════════════════

export interface Mesure { measured_at: string; values: Record<string, unknown> }
export interface Point { jour: string; valeur: number }

/** Toutes les valeurs d'une clé, de la plus ancienne à la plus récente. Une
 *  valeur non numérique (saisie corrompue) est ignorée, jamais tracée à 0. */
export function serie(mesures: Mesure[], cle: string): Point[] {
  return mesures
    .map((m) => ({ jour: jourDe(m.measured_at), horo: m.measured_at, v: m.values?.[cle] }))
    .filter((p): p is { jour: string; horo: string; v: number } => typeof p.v === 'number' && Number.isFinite(p.v))
    .sort((a, b) => a.horo.localeCompare(b.horo))
    .map((p) => ({ jour: p.jour, valeur: p.v }))
}

export type Sens = 'hausse' | 'baisse' | 'stable'

export interface EtatIndicateur {
  cle: string
  derniere: number | null
  jour: string | null
  precedente: number | null
  /** Dernière − précédente, arrondi à la précision de l'indicateur. */
  ecart: number | null
  sens: Sens | null
  nombre: number
}

export function arrondir(v: number, decimales = 1): number {
  const f = 10 ** decimales
  return Math.round(v * f) / f
}

/** Où en est un chiffre : la dernière valeur, l'écart avec la précédente et
 *  son sens. Un écart nul est « stable » — on ne qualifie jamais une hausse
 *  de bonne ou de mauvaise. */
export function etatIndicateur(mesures: Mesure[], cle: string, decimales = 1): EtatIndicateur {
  const s = serie(mesures, cle)
  const der = s[s.length - 1] ?? null
  const pre = s[s.length - 2] ?? null
  const ecart = der && pre ? arrondir(der.valeur - pre.valeur, decimales) : null
  return {
    cle,
    derniere: der?.valeur ?? null,
    jour: der?.jour ?? null,
    precedente: pre?.valeur ?? null,
    ecart,
    sens: ecart == null ? null : ecart > 0 ? 'hausse' : ecart < 0 ? 'baisse' : 'stable',
    nombre: s.length,
  }
}

/** IMC = poids / taille². La taille est la DERNIÈRE connue, même ancienne :
 *  un adulte ne la remesure pas à chaque visite. Null si l'un manque ou si la
 *  taille est invraisemblable (saisie en mètres, par exemple). */
export function imc(mesures: Mesure[]): number | null {
  const poids = etatIndicateur(mesures, 'weight').derniere
  const taille = etatIndicateur(mesures, 'height').derniere
  if (poids == null || taille == null || taille < 50 || taille > 250) return null
  return arrondir(poids / ((taille / 100) ** 2), 1)
}

/** Les valeurs saisies dans le formulaire de la carte → l'objet à ranger
 *  dans `vital_signs.values`. La virgule décimale est acceptée ; une case
 *  vide ou illisible est ignorée, jamais enregistrée à 0. */
export function valeursSaisies(saisie: Record<string, string>, cles: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k of cles) {
    const brut = (saisie[k] ?? '').trim().replace(',', '.')
    if (!brut) continue
    const n = Number(brut)
    if (Number.isFinite(n)) out[k] = n
  }
  return out
}

// ════════════════════════════════════════════════════════════════════════════
// Les faits de suivi (table suivi_specialite)
// ════════════════════════════════════════════════════════════════════════════

export interface FaitSuivi {
  id: string
  type: string
  fait_le: string
  donnees: Record<string, unknown> | null
  created_at: string
  annule_le?: string | null
}

const actifs = (faits: FaitSuivi[]) => faits.filter((f) => !f.annule_le)

/** Le suivi est-il activé pour ce patient ? C'est la DERNIÈRE décision qui
 *  compte : activé, désactivé, réactivé. */
export function programmeActif(faits: FaitSuivi[], cle: string): boolean {
  const lignes = actifs(faits)
    .filter((f) => f.type === 'programme' && f.donnees?.programme === cle)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  const der = lignes[lignes.length - 1]
  return der ? der.donnees?.actif === true : false
}

/** La version en vigueur d'une fiche, et combien d'autres l'ont précédée. */
export function ficheEnVigueur(faits: FaitSuivi[], cle: string): { actuelle: FaitSuivi | null; anciennes: FaitSuivi[] } {
  const lignes = actifs(faits)
    .filter((f) => f.type === `fiche:${cle}`)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  return { actuelle: lignes[0] ?? null, anciennes: lignes.slice(1) }
}

export type StatutEcheance = 'en_retard' | 'jamais' | 'bientot' | 'a_jour'

export interface EtatEcheance {
  echeance: EcheanceSuivi
  /** Le dernier jour où c'est fait, s'il y en a un. */
  dernier: string | null
  /** Le jour où il faudra le refaire. */
  prochain: string | null
  statut: StatutEcheance
}

/** « Bientôt » : dans le mois qui vient. Assez tôt pour prescrire au
 *  rendez-vous d'aujourd'hui ce qui sera dû avant le suivant. */
export const JOURS_BIENTOT = 30

const ORDRE_STATUT: Record<StatutEcheance, number> = { en_retard: 0, jamais: 1, bientot: 2, a_jour: 3 }

/** Ce qui est fait, ce qui est dû, ce qui est en retard — trié pour que le
 *  premier élément soit le plus urgent. */
export function etatEcheances(
  programme: ProgrammeSuivi, mesures: Mesure[], faits: FaitSuivi[], aujourdhui: string,
): EtatEcheance[] {
  const examens = actifs(faits).filter((f) => f.type === 'examen')
  return programme.echeances
    .map((e): EtatEcheance => {
      const jours = e.source === 'mesure' && e.indicateur
        ? serie(mesures, e.indicateur).map((p) => p.jour)
        : e.source === 'score' && e.score
          ? resultatsScore(faits, e.score).map((r) => r.fait.fait_le)
          : examens.filter((f) => f.donnees?.echeance === e.cle).map((f) => f.fait_le)
      // Un examen « fait » dans le futur est une erreur de saisie : il ne
      // doit pas faire passer l'échéance pour respectée.
      const passes = jours.filter((j) => j <= aujourdhui).sort()
      const dernier = passes[passes.length - 1] ?? null
      if (!dernier) return { echeance: e, dernier: null, prochain: null, statut: 'jamais' }
      const prochain = ajouterMois(dernier, e.mois)
      const statut: StatutEcheance = prochain < aujourdhui ? 'en_retard'
        : joursEntre(aujourdhui, prochain) <= JOURS_BIENTOT ? 'bientot'
        : 'a_jour'
      return { echeance: e, dernier, prochain, statut }
    })
    // À statut égal, la date la plus ancienne d'abord : le retard le plus
    // long, puis l'échéance la plus proche.
    .sort((a, b) => ORDRE_STATUT[a.statut] - ORDRE_STATUT[b.statut]
      || (a.prochain ?? '').localeCompare(b.prochain ?? ''))
}

/** Une ligne lisible pour une échéance. */
export function phraseEcheance(e: EtatEcheance, formater: (jour: string) => string): string {
  switch (e.statut) {
    case 'jamais': return 'Jamais renseigné'
    case 'en_retard': return `En retard depuis le ${formater(e.prochain!)}`
    case 'bientot': return `À refaire avant le ${formater(e.prochain!)}`
    case 'a_jour': return `Fait le ${formater(e.dernier!)} · prochain vers le ${formater(e.prochain!)}`
  }
}

/** La date d'ancrage d'un suivi ancré : la date portée par sa fiche en
 *  vigueur, si elle est lisible et pas dans le futur. Null sinon — et le
 *  suivi n'existe pas. */
export function dateAncre(programme: ProgrammeSuivi, faits: FaitSuivi[], aujourdhui: string): string | null {
  if (!programme.ancre) return null
  const d = ficheEnVigueur(faits, programme.ancre.fiche).actuelle?.donnees?.[programme.ancre.champ]
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) return null
  return d <= aujourdhui ? d : null
}

export type StatutJalon = 'en_retard' | 'maintenant' | 'a_venir' | 'fait'

export interface EtatJalon {
  jalon: JalonSuivi
  /** Premier et dernier jour de la fenêtre. */
  du: string
  au: string
  fait_le: string | null
  /** Noté « sans objet » par le médecin (une HGPO non indiquée…). */
  sansObjet: boolean
  statut: StatutJalon
}

const ORDRE_JALON: Record<StatutJalon, number> = { en_retard: 0, maintenant: 1, a_venir: 2, fait: 3 }

/** Où en sont les étapes d'un suivi ancré. Une étape n'est « faite » que par
 *  un examen noté APRÈS l'ancre : l'échographie de la grossesse précédente ne
 *  compte pas pour celle-ci. */
export function etatJalons(programme: ProgrammeSuivi, faits: FaitSuivi[], aujourdhui: string): EtatJalon[] {
  const ancre = dateAncre(programme, faits, aujourdhui)
  if (!ancre || !programme.jalons) return []
  const examens = actifs(faits).filter((f) => f.type === 'examen' && f.fait_le >= ancre && f.fait_le <= aujourdhui)
  const donneesAncre = programme.ancre ? ficheEnVigueur(faits, programme.ancre.fiche).actuelle?.donnees ?? {} : {}
  return programme.jalons
    .filter((j) => !j.si || j.si.valeurs.includes(String(donneesAncre[j.si.champ] ?? '')))
    .map((j): EtatJalon => {
      const enJours = j.unite === 'jours'
      const du = ajouterJours(ancre, enJours ? j.debut : j.debut * 7)
      const au = ajouterJours(ancre, enJours ? j.fin : j.fin * 7 + 6)
      const notes = examens.filter((f) => f.donnees?.echeance === j.cle)
        .sort((a, b) => a.fait_le.localeCompare(b.fait_le) || a.created_at.localeCompare(b.created_at))
      const dernier = notes[notes.length - 1] ?? null
      const fait = dernier?.fait_le ?? null
      const statut: StatutJalon = fait ? 'fait' : aujourdhui > au ? 'en_retard' : aujourdhui >= du ? 'maintenant' : 'a_venir'
      return { jalon: j, du, au, fait_le: fait, sansObjet: dernier?.donnees?.sans_objet === true, statut }
    })
    .sort((a, b) => ORDRE_JALON[a.statut] - ORDRE_JALON[b.statut] || a.du.localeCompare(b.du))
}

/** Une ligne lisible pour une étape. */
export function phraseJalon(e: EtatJalon, formater: (jour: string) => string): string {
  switch (e.statut) {
    case 'en_retard': return `Non noté — prévu entre le ${formater(e.du)} et le ${formater(e.au)}`
    case 'maintenant': return `À faire d’ici le ${formater(e.au)}`
    case 'a_venir': return `À partir du ${formater(e.du)}`
    case 'fait': return e.sansObjet ? 'Sans objet' : `Fait le ${formater(e.fait_le!)}`
  }
}

/** Le résumé d'une fiche en une ligne : « Basale · 18 UI le soir ». */
export function resumeFiche(fiche: FicheSuivi, donnees: Record<string, unknown> | null | undefined, aujourdhui?: string): string {
  if (!donnees) return ''
  // Une fiche « arrêtée » est une version vide : rien en cours.
  if (!Object.values(donnees).some((v) => String(v ?? '').trim())) return ''
  if (fiche.resumer) return fiche.resumer(donnees, aujourdhui ?? jourDe(new Date().toISOString()))
  return fiche.champs
    .map((c) => {
      const v = String(donnees[c.cle] ?? '').trim()
      if (c.ouiNon) return v === 'Oui' ? c.label : ''
      if (c.date && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `${c.label} : ${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`
      return v
    })
    .filter(Boolean)
    .join(' · ')
}

// ════════════════════════════════════════════════════════════════════════════
// Les scores
// ════════════════════════════════════════════════════════════════════════════
//
// Un score publié, calculé selon sa méthode publiée, et lu avec les seuils de
// sa publication — cités. Les réponses détaillées sont gardées avec le total
// (table suivi_specialite, type 'score') : un score dont on ne sait plus d'où
// il vient ne vaut rien à la visite suivante.

/** Une question. Sans `options`, c'est une case : cochée = `points`. */
export interface ItemScore {
  cle: string
  label: string
  points?: number
  options?: { label: string; points: number }[]
  /** Une valeur saisie (VS, EVA 0–10…), bornée. */
  nombre?: { min: number; max: number; pas?: number; unite?: string }
  /** Un décompte articulaire sur le schéma des 28 articulations (DAS28) :
   *  la réponse est la liste des articulations cochées. */
  articulations?: 'douloureuses' | 'gonflees'
  aide?: string
}

/** Les 28 articulations du DAS28, de chaque côté. */
export const ARTICULATIONS_28: { cle: string; label: string }[] = [
  { cle: 'epaule', label: 'Épaule' }, { cle: 'coude', label: 'Coude' }, { cle: 'poignet', label: 'Poignet' },
  ...[1, 2, 3, 4, 5].map((n) => ({ cle: `mcp${n}`, label: `MCP ${n}` })),
  ...[1, 2, 3, 4, 5].map((n) => ({ cle: `ipp${n}`, label: n === 1 ? 'IP du pouce' : `IPP ${n}` })),
  { cle: 'genou', label: 'Genou' },
]
const CLES_ARTICULATIONS = new Set(ARTICULATIONS_28.flatMap((a) => [`${a.cle}_d`, `${a.cle}_g`]))

/** Les articulations cochées (« epaule_d,mcp2_g ») — inconnues et doublons
 *  écartés. */
export function articulationsCochees(reponse: string | undefined): string[] {
  const cles = (reponse ?? '').split(',').map((c) => c.trim()).filter((c) => CLES_ARTICULATIONS.has(c))
  return cles.filter((c, i) => cles.indexOf(c) === i)
}

/** La valeur numérique d'une réponse « nombre », dans ses bornes ; null
 *  sinon (vide, illisible, hors bornes). */
export function nombreSaisi(item: ItemScore, reponse: string | undefined): number | null {
  if (!item.nombre || reponse == null) return null
  const brut = reponse.trim().replace(',', '.')
  if (!brut) return null
  const n = Number(brut)
  if (!Number.isFinite(n) || n < item.nombre.min || n > item.nombre.max) return null
  return n
}

export interface ContextePatient {
  age?: number | null
  /** 'M' | 'F' */
  sexe?: string | null
  /** La dernière valeur connue de chaque chiffre (VS, CRP…). */
  derniers?: Record<string, number>
  /** Les fiches en vigueur (clé de fiche → données) : un facteur de risque
   *  déjà noté n'a pas à être recoché dans le score. */
  fiches?: Record<string, Record<string, unknown> | undefined>
}

export interface ScoreSuivi {
  cle: string
  nom: string
  items: ItemScore[]
  /** Le maximum d'un score à points (« 3 / 8 »). Absent d'un score calculé
   *  par formule (DAS28), dont on n'affiche pas de « sur ». */
  max?: number
  /** Un score calculé par FORMULE plutôt qu'en additionnant des points :
   *  la valeur, ou null tant qu'une donnée manque. */
  calculer?: (reponses: ReponsesScore) => number | null
  /** Décimales affichées (un DAS28 se lit à 2 décimales). */
  decimales?: number
  /** Une alerte tirée d'une RÉPONSE précise, quel que soit le total (la
   *  question 9 du PHQ-9 : idées de mort) — affichée en rouge sur la carte et
   *  reprise dans la consultation. Null si rien à signaler. */
  alerte?: (reponses: ReponsesScore) => string | null
  /** Ne jamais reprendre les réponses du calcul précédent : un décompte
   *  articulaire ou une EVA d'il y a trois mois ne décrit pas aujourd'hui. */
  repartDeZero?: boolean
  /** La référence publiée, affichée sous le résultat. */
  reference: string
  /** La lecture du total selon les seuils publiés. */
  lecture: (total: number, contexte: ContextePatient) => string
  /** Le suivi auquel ce score appartient (l'ACT → « asthme ») : affiché
   *  seulement si ce suivi est activé, ou si le score a déjà été calculé. */
  programme?: string
  /** Pré-remplit ce que le dossier sait déjà (l'âge, le sexe). Le médecin
   *  peut toujours corriger. */
  preremplir?: (contexte: ContextePatient) => Record<string, string>
}

/** Les réponses : clé → 'oui' pour une case, ou l'indice de l'option choisie. */
export type ReponsesScore = Record<string, string>

export function totalScore(score: ScoreSuivi, reponses: ReponsesScore): number {
  let total = 0
  for (const it of score.items) {
    const r = reponses[it.cle]
    if (it.options) {
      const o = it.options[Number(r)]
      if (r != null && r !== '' && o) total += o.points
    } else if (r === 'oui') {
      total += it.points ?? 1
    }
  }
  return total
}

/** Toutes les questions à options ont-elles une réponse ? (Une case non
 *  cochée est une réponse : « absent ».) */
export function scoreComplet(score: ScoreSuivi, reponses: ReponsesScore): boolean {
  if (score.calculer) return score.calculer(reponses) != null
  return score.items.every((it) => !it.options || (reponses[it.cle] != null && reponses[it.cle] !== '' && !!it.options[Number(reponses[it.cle])]))
}

/** La valeur à enregistrer : la formule pour un score calculé, la somme des
 *  points sinon — null tant que le score n'est pas complet. Arrondie à ses
 *  décimales. */
export function valeurScore(score: ScoreSuivi, reponses: ReponsesScore): number | null {
  if (!scoreComplet(score, reponses)) return null
  const v = score.calculer ? score.calculer(reponses)! : totalScore(score, reponses)
  return arrondir(v, score.decimales ?? 0)
}

/** Un score s'affiche-t-il ? Sans suivi de rattachement, toujours ; sinon,
 *  si ce suivi est activé ou si le score a déjà été calculé (un ACT fait
 *  avant la désactivation du suivi reste lisible). */
export function scoreVisible(score: ScoreSuivi, faits: FaitSuivi[]): boolean {
  return !score.programme || programmeActif(faits, score.programme) || resultatsScore(faits, score.cle).length > 0
}

/** Les réponses de départ d'un (re)calcul : celles du dernier calcul, puis ce
 *  que le dossier sait aujourd'hui (l'âge a pu changer de tranche) — le
 *  dossier l'emporte, le médecin corrige. */
export function reponsesDeDepart(score: ScoreSuivi, faits: FaitSuivi[], contexte: ContextePatient): ReponsesScore {
  const dernier = score.repartDeZero ? undefined : resultatsScore(faits, score.cle)[0]
  const avant = (dernier?.fait.donnees?.reponses ?? {}) as ReponsesScore
  return { ...avant, ...(score.preremplir?.(contexte) ?? {}) }
}

/** Les résultats enregistrés d'un score, du plus récent au plus ancien. */
export function resultatsScore(faits: FaitSuivi[], cle: string): { fait: FaitSuivi; total: number }[] {
  return actifs(faits)
    .filter((f) => f.type === 'score' && f.donnees?.score === cle && typeof f.donnees?.total === 'number')
    .sort((a, b) => b.fait_le.localeCompare(a.fait_le) || b.created_at.localeCompare(a.created_at))
    .map((f) => ({ fait: f, total: f.donnees!.total as number }))
}

/** « 6/10 » mais « 12 mg/L » : une unité qui commence par « / » se colle. */
export function avecUnite(valeur: string, unite: string | undefined): string {
  if (!unite) return valeur
  return unite.startsWith('/') ? `${valeur}${unite}` : `${valeur} ${unite}`
}

const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** Une mesure à deux côtés en UNE ligne de consultation, comme l'écrit le
 *  spécialiste : « Acuité visuelle corrigée : OD 8/10 · OG 5/10 »,
 *  « Pression intra-oculaire : OD 23 · OG 19 mmHg ». Un côté d'un autre jour
 *  est daté ; un côté jamais mesuré s'écrit « — ». Null si aucun des deux. */
export function ligneCotes(ind: IndicateurSuivi, partenaire: IndicateurSuivi, mesures: Mesure[], aujourdhui: string): string | null {
  if (!ind.cotes) return null
  const cotes = [serie(mesures, ind.key), serie(mesures, partenaire.key)].map((s) => s[s.length - 1])
  if (!cotes[0] && !cotes[1]) return null
  const morceaux = cotes.map((d, i) => {
    const dec = (i === 0 ? ind : partenaire).decimales ?? 1
    if (!d) return `${ind.cotes![i]} —`
    const v = avecUnite(d.valeur.toLocaleString('fr-FR', { maximumFractionDigits: dec }), ind.unit)
    return `${ind.cotes![i]} ${v}${d.jour !== aujourdhui ? ` (le ${jjmmaaaa(d.jour)})` : ''}`
  })
  return `${ind.titreCouple ?? ind.label} : ${morceaux.join(' · ')}`
}

/** Un couple qui se lit en fraction (la tension) en UNE ligne de
 *  consultation : « Tension : 118/74 mmHg », daté s'il n'est pas du jour,
 *  avec la précédente : « — précédente : 125/80 le 01/06/2026 ». Seules
 *  comptent les mesures où les DEUX chiffres ont été saisis ensemble. Null
 *  s'il n'y en a aucune (le médecin a noté la systolique seule : on retombe
 *  sur une ligne par chiffre). */
export function ligneFraction(ind: IndicateurSuivi, partenaire: IndicateurSuivi, mesures: Mesure[], aujourdhui: string): string | null {
  if (ind.cotes) return null
  const nb = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const couples = [...mesures]
    .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
    .map((m) => ({ jour: jourDe(m.measured_at), a: nb(m.values[ind.key]), b: nb(m.values[partenaire.key]) }))
    .filter((c): c is { jour: string; a: number; b: number } => c.a != null && c.b != null)
  const der = couples[couples.length - 1]
  if (!der) return null
  const fr = (v: number, dec?: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: dec ?? 1 })
  const ecrire = (c: { a: number; b: number }) => `${fr(c.a, ind.decimales)}/${fr(c.b, partenaire.decimales)}`
  let ligne = `${ind.titreCouple ?? 'Tension'} : ${avecUnite(ecrire(der), ind.unit)}`
  if (der.jour !== aujourdhui) ligne += ` (le ${jjmmaaaa(der.jour)})`
  const pre = couples[couples.length - 2]
  if (pre) ligne += ` — précédente : ${ecrire(pre)} le ${jjmmaaaa(pre.jour)}`
  return ligne
}

/** Ce que la spécialité ajoute en tête de « Constantes et résultats » d'une
 *  nouvelle consultation (et donc du compte rendu) :
 *  - les fiches marquées `dansConsultation` (terme de grossesse, traitement
 *    de fond…), calculées au jour de la consultation ;
 *  - le dernier résultat de chaque score, daté s'il n'est pas du jour :
 *    « DAS28 : 4,71 — Activité modérée (3,2 à 5,1). » */
export function lignesConsultation(config: ConfigSpecialite, faits: FaitSuivi[], aujourdhui: string, contexte: ContextePatient): string[] {
  const fiches = config.fiches
    .filter((f) => f.dansConsultation)
    .map((f) => {
      const r = resumeFiche(f, ficheEnVigueur(faits, f.cle).actuelle?.donnees, aujourdhui)
      return r ? `${f.titre} : ${r}` : ''
    })
  const scores = (config.scores ?? []).map((sc) => {
    const dernier = resultatsScore(faits, sc.cle)[0]
    if (!dernier) return ''
    const dec = sc.decimales ?? 0
    const v = dernier.total.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec })
    const nom = sc.nom.split(' — ')[0]
    const quand = dernier.fait.fait_le !== aujourdhui ? ` (le ${jjmmaaaa(dernier.fait.fait_le)})` : ''
    const alerte = sc.alerte?.((dernier.fait.donnees?.reponses ?? {}) as ReponsesScore)
    return `${nom} : ${v}${sc.max != null ? ` / ${sc.max}` : ''}${quand} — ${sc.lecture(dernier.total, contexte)}${alerte ? ` ${alerte}` : ''}`
  })
  return [...fiches, ...scores, ...(config.resumeConsultation?.(faits, aujourdhui) ?? [])].filter(Boolean)
}

// ════════════════════════════════════════════════════════════════════════════
// Le registre
// ════════════════════════════════════════════════════════════════════════════

/** Les branches OUVERTES, dans l'ordre où elles l'ont été. Une spécialité
 *  absente de cette liste garde l'interface d'avant : rien n'apparaît tant
 *  que sa phase n'est pas terminée.
 *
 *  Doit rester synchronisée avec brancheDeveloppee() (lib/plan.ts) et la
 *  fonction SQL branche_developpee (v121 et suivantes). */
export const BRANCHES_SPECIALITE: ConfigSpecialite[] = [ENDOCRINO, CARDIO, GYNECO, PNEUMO, RHUMATO, OPHTALMO, ORL, UROLOGIE, PSYCHIATRIE, ONCOLOGIE]

/** La branche de spécialité d'un médecin, s'il en a une. Un médecin à deux
 *  spécialités prend la première reconnue dans l'ordre de ses libellés. */
export function brancheSpecialite(specialites: (string | null | undefined)[]): ConfigSpecialite | null {
  for (const s of specialites) {
    if (!s) continue
    const b = BRANCHES_SPECIALITE.find((c) => c.reconnait.test(s))
    if (b) return b
  }
  return null
}

/** Le catalogue de constantes d'un médecin, augmenté des chiffres de sa
 *  spécialité. Sans doublon : une constante personnelle de même clé (un
 *  « hba1c » créé à la main avant cette branche) garde la place de la
 *  première. */
export function avecIndicateursDeSpecialite(defs: VitalDef[], specialites: (string | null | undefined)[]): VitalDef[] {
  const b = brancheSpecialite(specialites)
  if (!b) return defs
  const vues = new Set(defs.map((d) => d.key))
  const ajout = b.indicateurs
    .filter((i) => !vues.has(i.key))
    .map(({ key, label, unit, step }) => ({ key, label, unit, step }))
  return [...defs, ...ajout]
}
