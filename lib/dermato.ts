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
import type { RubriqueConsultation, TrameConsultation } from '@/lib/gastro'
import { scoresDepuis, phraseScore, type TypeScore } from '@/lib/scores-dermato'
import { diagnosticsDepuis, libelleDiagnostic } from '@/lib/cim11'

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

// ── Le dossier patient dermatologique (phase 2) ─────────────────────────────

/** Les six phototypes de Fitzpatrick, tels qu'on les dit au patient : la
 *  réaction au soleil, pas une couleur de peau. Le médecin choisit ; le
 *  logiciel ne déduit rien. */
export const PHOTOTYPES: { valeur: number; code: string; description: string }[] = [
  { valeur: 1, code: 'I',   description: 'Brûle toujours, ne bronze jamais' },
  { valeur: 2, code: 'II',  description: 'Brûle facilement, bronze peu' },
  { valeur: 3, code: 'III', description: 'Brûle parfois, bronze progressivement' },
  { valeur: 4, code: 'IV',  description: 'Brûle rarement, bronze bien' },
  { valeur: 5, code: 'V',   description: 'Brûle très rarement, bronze facilement' },
  { valeur: 6, code: 'VI',  description: 'Ne brûle jamais' },
]

/** « Phototype III — Brûle parfois, bronze progressivement », ou null si la
 *  valeur n'est pas un phototype (vide, hors bornes, texte). */
export function libellePhototype(v: unknown): string | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  const p = PHOTOTYPES.find((x) => x.valeur === n)
  return p ? `Phototype ${p.code} — ${p.description}` : null
}

/** Ce qu'on saisit dans le formulaire (texte du menu) vers la colonne : un
 *  entier de 1 à 6, ou null. Jamais une valeur que la base refuserait. */
export function phototypeDepuisSaisie(s: string | null | undefined): number | null {
  const n = Number(String(s ?? '').trim())
  return Number.isInteger(n) && n >= 1 && n <= 6 ? n : null
}

type RdvSynthese = {
  date: string
  time?: string | null
  status?: string | null      // pending | confirmed | cancelled
  attendance?: string | null  // present | absent | late
  queue_status?: string | null
}
type DateeSynthese = { created_at: string }

export type EntreeSyntheseDermato = {
  aujourdhui: string // yyyy-MM-dd
  appointments: RdvSynthese[]
  /** Les ordonnances telles que la liste du dossier les montre (dernière
   *  version de chacune) : une correction ne compte pas pour deux. */
  prescriptions: (DateeSynthese & { statut?: string | null })[]
  notes: DateeSynthese[]
  documents: DateeSynthese[]
}

export type SyntheseDermato = {
  derniereVisite: string | null // yyyy-MM-dd
  prochainRdv: { jour: string; heure: string | null } | null
  derniereOrdonnance: string | null // yyyy-MM-dd
  visites: number
  /** Les jours des visites honorées, pour compter « depuis le diagnostic ». */
  joursVisites: string[]
  ordonnances: number
  notes: number
  documents: number
}

/** Les repères du dossier, COMPTÉS sur ce que le dossier a déjà chargé : la
 *  dernière visite honorée, le prochain rendez-vous, la dernière ordonnance,
 *  et les volumes. Aucune appréciation clinique, aucune requête.
 *
 *  Une visite « honorée » : un rendez-vous ni annulé ni marqué absent, passé
 *  — ou d’aujourd’hui et déjà reparti de la salle d’attente. Une ordonnance
 *  annulée ou remplacée n’a pas été remise : elle ne compte pas. */
export function syntheseDermato(e: EntreeSyntheseDermato): SyntheseDermato {
  const valides = e.appointments.filter((a) => a.status !== 'cancelled' && a.attendance !== 'absent')
  const cle = (a: RdvSynthese) => a.date + ' ' + (a.time ?? '')
  const passes = valides
    .filter((a) => a.date < e.aujourdhui || (a.date === e.aujourdhui && a.queue_status === 'parti'))
    .sort((a, b) => cle(b).localeCompare(cle(a)))
  const futurs = valides
    .filter((a) => a.date > e.aujourdhui || (a.date === e.aujourdhui && a.queue_status !== 'parti' && a.queue_status !== 'hopital'))
    .sort((a, b) => cle(a).localeCompare(cle(b)))
  const ordos = e.prescriptions.filter((p) => p.statut !== 'annulee' && p.statut !== 'remplacee')
  const derniereOrdo = ordos.reduce<string | null>((m, p) => (!m || p.created_at > m ? p.created_at : m), null)
  return {
    derniereVisite: passes[0]?.date ?? null,
    prochainRdv: futurs[0] ? { jour: futurs[0].date, heure: futurs[0].time ? futurs[0].time.slice(0, 5) : null } : null,
    derniereOrdonnance: derniereOrdo ? derniereOrdo.slice(0, 10) : null,
    visites: passes.length,
    joursVisites: passes.map((a) => a.date),
    ordonnances: ordos.length,
    notes: e.notes.length,
    documents: e.documents.length,
  }
}

/** Afficher une longue liste par tranches : combien en montrer, et combien
 *  il en reste. Pas de requête de plus — on ne déroule que ce qui est lu. */
export const TRANCHE_HISTORIQUE = 10
export function tranche<T>(liste: T[], visibles: number): { affiches: T[]; restants: number } {
  const n = Math.max(0, Math.floor(visibles))
  return { affiches: liste.slice(0, n), restants: Math.max(0, liste.length - n) }
}

// ════════════════════════════════════════════════════════════════════════════
// La consultation dermatologique (phase 3)
// ════════════════════════════════════════════════════════════════════════════
//
// Même formulaire que la gastro, le dentaire et le généraliste (composant
// partagé `ConsultationStructuree`, table `consultations`), rangé en cinq
// blocs : motif, interrogatoire, examen, diagnostic, conduite à tenir.
//
// Même règle des trames : des INTITULÉS suivis de « : », jamais une réponse.
// Et pour l'examen, des listes de mots pour DÉCRIRE plus vite — le médecin
// choisit ou tape le sien ; rien n'est coché d'avance.


export const SECTIONS_CONSULTATION_DERMATO = [
  'Motif de consultation',
  'Interrogatoire',
  'Examen dermatologique',
  'Diagnostic',
  'Conduite à tenir',
] as const

const [S_MOTIF, S_INTERRO, S_EXAMEN, S_DIAG, S_CAT] = SECTIONS_CONSULTATION_DERMATO

export const TYPES_VISITE = [
  { valeur: 'premiere', libelle: 'Première consultation' },
  { valeur: 'suivi', libelle: 'Suivi' },
]

export const RUBRIQUES_DERMATO: RubriqueConsultation[] = [
  { cle: 'type_visite', label: 'Type de visite', lignes: 1, section: S_MOTIF, type: 'choix', choix: TYPES_VISITE },
  { cle: 'motif', label: 'Motif principal', lignes: 1, section: S_MOTIF, exemple: 'Ex : boutons du visage' },
  { cle: 'motifs_secondaires', label: 'Motifs secondaires', lignes: 1, section: S_MOTIF },
  { cle: 'debut_troubles', label: 'Date ou ancienneté d’apparition', lignes: 1, section: S_MOTIF, exemple: 'Ex : depuis 6 mois, été 2025' },
  { cle: 'evolution', label: 'Évolution', lignes: 2, section: S_MOTIF, exemple: 'Ex : poussées, extension, saisonnalité' },
  { cle: 'symptomes', label: 'Symptômes', lignes: 2, section: S_MOTIF, exemple: 'Ex : prurit, douleur, brûlure, saignement' },
  { cle: 'facteurs_declenchants', label: 'Facteurs déclenchants ou aggravants', lignes: 2, section: S_MOTIF, exemple: 'Ex : soleil, stress, cosmétique, médicament, contact' },

  { cle: 'antecedents', label: 'Antécédents dermatologiques, personnels et familiaux', lignes: 3, section: S_INTERRO, aide: 'Repris du dossier, à amender pour cette consultation' },
  { cle: 'allergies', label: 'Allergies', lignes: 1, section: S_INTERRO },
  { cle: 'traitements_en_cours', label: 'Traitements actuels', lignes: 2, section: S_INTERRO, aide: 'Repris du dossier' },
  { cle: 'traitements_anterieurs', label: 'Traitements antérieurs', lignes: 2, section: S_INTERRO, aide: 'Repris du dossier' },
  { cle: 'reponse_traitements', label: 'Réponse aux traitements', lignes: 2, section: S_INTERRO, exemple: 'Ex : efficace, réponse partielle, échec, rechute à l’arrêt' },
  { cle: 'effets_indesirables', label: 'Effets indésirables', lignes: 2, section: S_INTERRO },

  { cle: 'examen_cutane', label: 'Lésions', lignes: 1, section: S_EXAMEN, type: 'lesions' },
  { cle: 'scores', label: 'Scores', lignes: 1, section: S_EXAMEN, type: 'scores', aide: 'PASI, EASI, SCORAD, SALT, DLQI, GEA, surface atteinte — calculés selon leur méthode publiée.' },
  { cle: 'examen_clinique', label: 'Observations libres', lignes: 3, section: S_EXAMEN, exemple: 'Ex : examen des phanères, des muqueuses, dermoscopie' },

  { cle: 'diagnostics_cim', label: 'Codage CIM-11', lignes: 1, section: S_DIAG, type: 'diagnostics', aide: 'Facultatif. Le diagnostic rédigé reste ci-dessous ; le code le complète.' },
  { cle: 'diagnostic', label: 'Diagnostic principal', lignes: 1, section: S_DIAG },
  { cle: 'diagnostics_secondaires', label: 'Diagnostics secondaires', lignes: 2, section: S_DIAG },
  { cle: 'hypotheses', label: 'Hypothèses diagnostiques', lignes: 2, section: S_DIAG },
  { cle: 'diagnostic_differentiel', label: 'Diagnostic différentiel', lignes: 2, section: S_DIAG },

  { cle: 'traitement', label: 'Traitement', lignes: 3, section: S_CAT, aide: 'L’ordonnance se rédige à part, avec le bouton ci-dessous.' },
  { cle: 'examens_demandes', label: 'Examens complémentaires', lignes: 2, section: S_CAT, exemple: 'Ex : biopsie, prélèvement mycologique, bilan avant isotrétinoïne' },
  { cle: 'actes', label: 'Actes', lignes: 2, section: S_CAT, exemple: 'Ex : cryothérapie, biopsie, électrocoagulation' },
  { cle: 'recommandations', label: 'Recommandations', lignes: 2, section: S_CAT, exemple: 'Ex : photoprotection, émollients, éviction' },
]

/** Les colonnes apportées par la v113. Sans la migration, la consultation
 *  s'enregistre avec les autres rubriques et l'écran dit ce qui manque. */
export const COLONNES_V113 = [
  'type_visite', 'motifs_secondaires', 'debut_troubles', 'evolution', 'facteurs_declenchants',
  'traitements_en_cours', 'traitements_anterieurs', 'reponse_traitements', 'effets_indesirables',
  'examen_cutane', 'diagnostics_secondaires', 'diagnostic_differentiel', 'actes',
]

/** Les colonnes apportées par la v115 (phase 5) : codage et scores. */
export const COLONNES_V115 = ['diagnostics_cim', 'scores']

/** Les rubriques sans celles de la v115, sur une base qui ne l'a pas. */
export function rubriquesSansV115(rubriques: RubriqueConsultation[] = RUBRIQUES_DERMATO): RubriqueConsultation[] {
  return rubriques.filter((r) => !COLONNES_V115.includes(r.cle))
}

/** Les rubriques utilisables sur une base où la v113 n'est pas passée. */
export function rubriquesSansV113(): RubriqueConsultation[] {
  return RUBRIQUES_DERMATO.filter((r) => !COLONNES_V113.includes(r.cle) && !COLONNES_V115.includes(r.cle))
}

/** Les rubriques de texte : celles qu'une trame peut remplir. */
export function rubriquesDeTexte(rubriques: RubriqueConsultation[] = RUBRIQUES_DERMATO): RubriqueConsultation[] {
  return rubriques.filter((r) => !r.type || r.type === 'texte')
}

/** Les trames livrées : des questions, jamais des réponses. Ordre : fréquence
 *  des motifs en cabinet. */
export const TRAMES_DERMATO: TrameConsultation[] = [
  {
    cle: 'acne', nom: 'Acné',
    champs: {
      motif: 'Acné',
      evolution: 'Âge de début :\nPoussées (cycle, saison, stress) :',
      facteurs_declenchants: 'Cosmétiques utilisés :\nManipulation des lésions :\nCycle menstruel / contraception :',
      reponse_traitements: 'Traitements locaux essayés et durée :\nTraitements oraux essayés et durée :',
      examen_clinique: 'Lésions rétentionnelles :\nLésions inflammatoires :\nCicatrices :\nHyperpigmentation post-inflammatoire :\nAtteinte du tronc :',
    },
  },
  {
    cle: 'eczema', nom: 'Eczéma, dermatite atopique',
    champs: {
      motif: 'Eczéma',
      evolution: 'Âge de début :\nRythme des poussées :\nRetentissement sur le sommeil :',
      facteurs_declenchants: 'Contacts (savons, bijoux, professionnels) :\nSaison :\nTerrain atopique (asthme, rhinite) :',
      examen_clinique: 'Xérose :\nLichénification :\nSurinfection :\nÉtendue :',
    },
  },
  {
    cle: 'psoriasis', nom: 'Psoriasis — suivi',
    champs: {
      motif: 'Suivi de psoriasis',
      evolution: 'Date du diagnostic :\nPoussées depuis la dernière visite :',
      symptomes: 'Prurit :\nDouleurs articulaires :',
      reponse_traitements: 'Traitement actuel et observance :\nTolérance :',
      examen_clinique: 'Cuir chevelu :\nOngles :\nPlis :\nÉtendue estimée :',
    },
  },
  {
    cle: 'chute_cheveux', nom: 'Chute de cheveux',
    champs: {
      motif: 'Chute de cheveux',
      debut_troubles: 'Début :',
      evolution: 'Chute diffuse ou localisée :\nÉvénement dans les 3 mois précédents (fièvre, accouchement, régime, stress) :',
      facteurs_declenchants: 'Soins capillaires, défrisage, coiffures serrées :\nMédicaments récents :',
      examen_clinique: 'Répartition :\nTest de traction :\nCuir chevelu :\nSourcils, cils, ongles :\nTrichoscopie :',
    },
  },
  {
    cle: 'naevus', nom: 'Grains de beauté — dépistage',
    champs: {
      motif: 'Surveillance de grains de beauté',
      evolution: 'Lésion qui a changé (taille, couleur, forme) :\nLésion nouvelle :',
      antecedents: 'Antécédents personnels ou familiaux de mélanome :\nCoups de soleil dans l’enfance :\nExposition solaire, cabines UV :',
      examen_clinique: 'Nombre de nævus :\nNævus atypiques :\nDermoscopie :',
    },
  },
  {
    cle: 'mycose', nom: 'Mycose cutanée ou unguéale',
    champs: {
      motif: 'Suspicion de mycose',
      facteurs_declenchants: 'Sport, chaussures fermées, piscine :\nAnimaux :\nDiabète :',
      examen_clinique: 'Localisations :\nAtteinte unguéale :\nPrélèvement mycologique :',
    },
  },
  {
    cle: 'urticaire', nom: 'Urticaire',
    champs: {
      motif: 'Urticaire',
      evolution: 'Durée de chaque lésion :\nAncienneté (aiguë, chronique) :\nŒdème des lèvres ou des paupières :',
      facteurs_declenchants: 'Aliments :\nMédicaments :\nPression, froid, effort :\nInfection récente :',
    },
  },
  {
    cle: 'dermatite_atopique', nom: 'Dermatite atopique — suivi',
    champs: {
      motif: 'Suivi de dermatite atopique',
      evolution: 'Poussées depuis la dernière visite :\nIntensité ressentie (prurit, sommeil) :',
      reponse_traitements: 'Dermocorticoïdes : quantité utilisée depuis la dernière visite :\nÉmollients, observance :\nTraitement systémique et tolérance :',
      facteurs_declenchants: 'Facteurs d’aggravation repérés :',
      examen_clinique: 'Topographie :\nSurinfection :\nXérose :',
    },
  },
  {
    cle: 'rosacee', nom: 'Rosacée',
    champs: {
      motif: 'Rosacée',
      symptomes: 'Bouffées vasomotrices (flushs) :\nBrûlures, picotements :\nGêne oculaire :',
      facteurs_declenchants: 'Chaleur, soleil, alcool, épices :\nCosmétiques, dermocorticoïdes appliqués :',
      examen_clinique: 'Érythème permanent :\nTélangiectasies :\nPapulo-pustules :\nPhymatome :\nAtteinte oculaire :',
    },
  },
  {
    cle: 'pelade', nom: 'Pelade',
    champs: {
      motif: 'Pelade',
      debut_troubles: 'Début de l’épisode actuel :\nÉpisodes antérieurs :',
      antecedents: 'Maladies auto-immunes personnelles ou familiales :\nTerrain atopique :',
      examen_clinique: 'Nombre et siège des plaques :\nCheveux en point d’exclamation :\nSourcils, cils, barbe, corps :\nOngles :\nTrichoscopie :',
    },
  },
  {
    cle: 'verrues', nom: 'Verrues',
    champs: {
      motif: 'Verrues',
      debut_troubles: 'Ancienneté :',
      reponse_traitements: 'Traitements déjà faits (kératolytiques, cryothérapie) et résultat :',
      facteurs_declenchants: 'Piscine, sport, contact familial :\nImmunodépression :',
      examen_clinique: 'Type (vulgaires, plantaires, planes) :\nNombre et localisations :\nAtteinte péri-unguéale :',
    },
  },
  {
    cle: 'infection_cutanee', nom: 'Infection cutanée',
    champs: {
      motif: 'Infection cutanée',
      debut_troubles: 'Début :',
      symptomes: 'Fièvre, frissons :\nDouleur :\nExtension depuis le début :',
      facteurs_declenchants: 'Porte d’entrée (plaie, intertrigo, piqûre) :\nDiabète, immunodépression :\nCas dans l’entourage :',
      examen_clinique: 'Aspect et étendue :\nAdénopathies, lymphangite :\nSignes de gravité :',
    },
  },
  {
    cle: 'cancer_cutane', nom: 'Lésion suspecte, cancer cutané',
    champs: {
      motif: 'Lésion cutanée suspecte',
      evolution: 'Ancienneté :\nModification récente (taille, couleur, saignement, ulcération) :',
      antecedents: 'Antécédents personnels de cancer cutané :\nAntécédents familiaux de mélanome :\nExposition solaire, phototype :\nImmunodépression :',
      examen_clinique: 'Siège :\nTaille :\nAspect clinique :\nDermoscopie :\nAdénopathies :\nExamen du reste du tégument :',
    },
  },
  {
    cle: 'pigmentation', nom: 'Taches pigmentaires, mélasma',
    champs: {
      motif: 'Taches pigmentaires',
      facteurs_declenchants: 'Exposition solaire :\nGrossesse, contraception :\nProduits éclaircissants utilisés :',
      examen_clinique: 'Topographie :\nLumière de Wood :',
    },
  },
]

/** Les scores à proposer en premier pour une trame (simple suggestion : tous
 *  restent disponibles). Chaque association suit l'usage du score publié :
 *  PASI/surface/DLQI au psoriasis, SCORAD/EASI à la dermatite atopique, SALT
 *  à la pelade, GEA à l'acné. */
export const SCORES_PAR_TRAME: Record<string, TypeScore[]> = {
  acne: ['gea'],
  psoriasis: ['pasi', 'bsa', 'dlqi'],
  eczema: ['scorad', 'easi'],
  dermatite_atopique: ['scorad', 'easi', 'dlqi'],
  pelade: ['salt'],
  chute_cheveux: ['salt'],
}

/** Les trames proposées au médecin : les siennes d'abord, puis les trames
 *  livrées qu'il n'a pas personnalisées. Une trame personnalisée REMPLACE la
 *  livrée du même nom — sinon on aurait deux « Acné » côte à côte, et on ne
 *  saurait jamais laquelle on pose. Une trame vide est écartée. */
export type ModeleConsultation = { id: string; nom: string; remplace?: string | null; champs?: unknown }
export function tramesDuMedecin(modeles: ModeleConsultation[], livrees: TrameConsultation[] = TRAMES_DERMATO): TrameConsultation[] {
  const autorisees = new Set(rubriquesDeTexte().map((r) => r.cle))
  const propres: TrameConsultation[] = []
  for (const m of modeles) {
    const champs: Record<string, string> = {}
    const brut = m.champs && typeof m.champs === 'object' && !Array.isArray(m.champs) ? (m.champs as Record<string, unknown>) : {}
    for (const [k, v] of Object.entries(brut)) {
      if (autorisees.has(k) && typeof v === 'string' && v.trim()) champs[k] = v
    }
    if (!m.nom.trim() || Object.keys(champs).length === 0) continue
    propres.push({ cle: `perso-${m.id}`, nom: m.nom.trim(), champs })
  }
  const remplacees = new Set(modeles.map((m) => m.remplace).filter(Boolean))
  return [...propres, ...livrees.filter((t) => !remplacees.has(t.cle))]
}

// ── L'examen : les lésions décrites une à une ───────────────────────────────

export type Lesion = {
  localisation?: string
  type?: string
  nombre?: string
  dimensions?: string
  couleur?: string
  forme?: string
  bordures?: string
  surface?: string
  repartition?: string
  symptomes?: string
  evolution?: string
  observation?: string
}

export const CHAMPS_LESION: (keyof Lesion)[] = [
  'localisation', 'type', 'nombre', 'dimensions', 'couleur', 'forme',
  'bordures', 'surface', 'repartition', 'symptomes', 'evolution', 'observation',
]

export const LIBELLES_LESION: Record<keyof Lesion, string> = {
  localisation: 'Localisation', type: 'Type de lésion', nombre: 'Nombre', dimensions: 'Dimensions',
  couleur: 'Couleur', forme: 'Forme', bordures: 'Bordures', surface: 'Surface',
  repartition: 'Répartition', symptomes: 'Symptômes associés', evolution: 'Évolution', observation: 'Observation',
}

/** Des mots pour aller vite — le médecin en choisit un ou tape le sien. */
export const VOCABULAIRE_LESION: Partial<Record<keyof Lesion, string[]>> = {
  localisation: [
    'Cuir chevelu', 'Visage', 'Front', 'Joues', 'Nez', 'Menton', 'Lèvres', 'Paupières', 'Oreilles',
    'Cou', 'Décolleté', 'Thorax', 'Abdomen', 'Dos', 'Région lombaire', 'Fesses', 'Région génitale',
    'Aisselles', 'Plis', 'Bras', 'Avant-bras', 'Coudes', 'Mains', 'Paumes', 'Doigts', 'Ongles des mains',
    'Cuisses', 'Genoux', 'Jambes', 'Pieds', 'Plantes', 'Orteils', 'Ongles des pieds', 'Muqueuse buccale', 'Diffus',
  ],
  type: [
    'Macule', 'Papule', 'Plaque', 'Nodule', 'Vésicule', 'Bulle', 'Pustule', 'Kyste', 'Comédon',
    'Papule ortiée', 'Squame', 'Croûte', 'Érosion', 'Ulcération', 'Fissure', 'Excoriation',
    'Lichénification', 'Atrophie', 'Cicatrice', 'Sclérose', 'Télangiectasie', 'Purpura',
    'Lésion pigmentée', 'Tumeur', 'Plaque alopécique',
  ],
  couleur: [
    'Érythémateuse', 'Rosée', 'Violacée', 'Brune', 'Noire', 'Bleutée', 'Polychrome',
    'Hyperpigmentée', 'Hypopigmentée', 'Achromique', 'Jaunâtre', 'Couleur de peau normale',
  ],
  forme: ['Ronde', 'Ovalaire', 'Annulaire', 'Arciforme', 'Polycyclique', 'Linéaire', 'En cible', 'Ombiliquée', 'Irrégulière'],
  bordures: ['Nettes', 'Floues', 'Régulières', 'Irrégulières', 'Surélevées', 'Encochées'],
  surface: ['Lisse', 'Squameuse', 'Croûteuse', 'Kératosique', 'Verruqueuse', 'Érodée', 'Ulcérée', 'Suintante'],
  repartition: [
    'Unique', 'Localisée', 'Disséminée', 'Généralisée', 'Symétrique', 'Asymétrique',
    'Zones photo-exposées', 'Zones séborrhéiques', 'Plis', 'Extrémités', 'En bouquet', 'Zostériforme', 'Folliculaire',
  ],
  symptomes: ['Prurit', 'Douleur', 'Brûlure', 'Saignement', 'Asymptomatique'],
  evolution: ['Récente', 'Chronique', 'Stable', 'En extension', 'En régression', 'Récidivante', 'Modification récente'],
}

/** Une lésion est-elle décrite ? Une carte vide n'est pas une lésion. */
export function lesionRenseignee(l: Lesion | null | undefined): boolean {
  return !!l && CHAMPS_LESION.some((k) => String(l[k] ?? '').trim() !== '')
}

/** Ce qui vient de la base : une liste, dont on garde les lésions décrites,
 *  champ par champ, en texte. Tout le reste est ignoré. */
export function lesionsDepuis(v: unknown): Lesion[] {
  if (!Array.isArray(v)) return []
  const sortie: Lesion[] = []
  for (const brut of v) {
    if (!brut || typeof brut !== 'object') continue
    const l: Lesion = {}
    for (const k of CHAMPS_LESION) {
      const x = (brut as Record<string, unknown>)[k]
      if (typeof x === 'string' && x.trim()) l[k] = x.trim()
    }
    if (lesionRenseignee(l)) sortie.push(l)
  }
  return sortie
}

/** Une lésion en une phrase, sans accorder (« papule, érythémateuse » et non
 *  « papules érythémateuses ») : le logiciel ne connaît ni le genre ni le
 *  nombre de ce que le médecin a tapé, et une faute d'accord dans un compte
 *  rendu signé se voit plus qu'une virgule. Seul ce qui est rempli figure. */
export function phraseLesion(l: Lesion): string {
  const t = (k: keyof Lesion) => String(l[k] ?? '').trim()
  const tete = [t('type'), t('nombre') ? `nombre : ${t('nombre')}` : '', t('dimensions')].filter(Boolean).join(', ')
  const details = [
    t('couleur') ? `couleur ${t('couleur').toLowerCase()}` : '',
    t('forme') ? `forme ${t('forme').toLowerCase()}` : '',
    t('bordures') ? `bordures ${t('bordures').toLowerCase()}` : '',
    t('surface') ? `surface ${t('surface').toLowerCase()}` : '',
    t('repartition') ? `répartition ${t('repartition').toLowerCase()}` : '',
    t('symptomes') ? `symptômes : ${t('symptomes').toLowerCase()}` : '',
    t('evolution') ? `évolution : ${t('evolution').toLowerCase()}` : '',
  ].filter(Boolean)
  const corps = [tete, ...details].filter(Boolean).join(' ; ')
  const debut = t('localisation') ? `${t('localisation')} : ${corps || 'lésion'}` : corps
  const phrase = debut ? (debut.endsWith('.') ? debut : debut + '.') : ''
  return [phrase, t('observation')].filter(Boolean).join(' ')
}

// ── Le compte rendu, composé à partir de ce qui a été saisi ─────────────────

/** Les questions des trames livrées (« Âge de début : »…), pour les
 *  reconnaître dans le texte saisi. */
const QUESTIONS_DES_TRAMES = new Set(
  TRAMES_DERMATO.flatMap((t) => Object.values(t.champs).flatMap((v) => (v ?? '').split('\n')))
    .map((l) => l.trim()).filter((l) => l.endsWith(':')).map((l) => l.slice(0, -1).trim()),
)

const estQuestionSeule = (l: string) => /^[^:\n]+:$/.test(l)
const commenceParUneQuestion = (l: string) => {
  const i = l.indexOf(':')
  if (i <= 0) return false
  // Une question de trame livrée, ou un intitulé « à la française » (espace
  // avant les deux-points) — c'est ainsi que s'écrivent les trames.
  return QUESTIONS_DES_TRAMES.has(l.slice(0, i).trim()) || (i <= 80 && l[i - 1] === ' ')
}

/** Retire d'un texte les questions de trame restées SANS réponse : une ligne
 *  « Question : » suivie de rien, d'une autre question, ou d'une ligne qui
 *  commence elle-même par une question. Une question suivie d'une réponse
 *  libre à la ligne est gardée. Le compte rendu n'imprime que ce qui a été
 *  dit. */
export function sansQuestionsVides(texte: string): string {
  const lignes = texte.split('\n').map((l) => l.replace(/\s+$/, ''))
  const gardees: string[] = []
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i].trim()
    if (estQuestionSeule(l)) {
      let j = i + 1
      while (j < lignes.length && !lignes[j].trim()) j++
      const suivante = j < lignes.length ? lignes[j].trim() : ''
      if (!suivante || estQuestionSeule(suivante) || commenceParUneQuestion(suivante)) continue
    }
    gardees.push(lignes[i])
  }
  return gardees.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export type BlocCompteRendu = { titre: string; texte: string }

/** Le compte rendu de la consultation, bloc par bloc, dans l'ordre de
 *  l'écran. Il n'écrit QUE ce qui a été saisi : une rubrique vide n'est pas
 *  « normale », elle n'a pas été renseignée, et le document ne tranche pas.
 *
 *  C'est un BROUILLON tant que le médecin n'a pas validé la consultation : la
 *  page l'affiche barré « brouillon », et la validation est son geste. */
export function compteRenduDermato(
  c: Record<string, unknown>,
  rubriques: RubriqueConsultation[] = RUBRIQUES_DERMATO,
  formatDate: (d: string) => string = (d) => d,
): BlocCompteRendu[] {
  const texte = (k: string) => (typeof c[k] === 'string' ? (c[k] as string).trim() : '')
  const blocs: BlocCompteRendu[] = []
  for (const section of SECTIONS_CONSULTATION_DERMATO) {
    const lignes: string[] = []
    for (const r of rubriques.filter((x) => x.section === section)) {
      if (r.type === 'choix') {
        const v = r.choix?.find((x) => x.valeur === texte(r.cle))
        if (v) lignes.push(v.libelle + '.')
        continue
      }
      if (r.type === 'scores') {
        for (const s of scoresDepuis(c[r.cle])) { const p = phraseScore(s); if (p) lignes.push(p + '.') }
        continue
      }
      if (r.type === 'diagnostics') {
        for (const x of diagnosticsDepuis(c[r.cle])) {
          lignes.push(`${x.role === 'principal' ? 'Diagnostic principal codé' : 'Diagnostic secondaire codé'} : ${libelleDiagnostic(x)}${x.code ? ` (CIM-11${x.version ? ' ' + x.version : ''})` : ''}.`)
        }
        continue
      }
      if (r.type === 'lesions') {
        const ls = lesionsDepuis(c[r.cle])
        if (ls.length === 1) lignes.push(phraseLesion(ls[0]))
        else ls.forEach((l, i) => lignes.push(`Lésion ${i + 1} — ${phraseLesion(l)}`))
        continue
      }
      const v = sansQuestionsVides(texte(r.cle))
      if (v) lignes.push(`${r.label} : ${v}`)
    }
    if (section === 'Conduite à tenir' && texte('prochain_controle')) {
      lignes.push(`Prochain contrôle prévu le ${formatDate(texte('prochain_controle'))}.`)
    }
    if (lignes.length) blocs.push({ titre: section, texte: lignes.join('\n') })
  }
  return blocs
}

/** Ce que la consultation reprend du dossier, rubrique par rubrique, pour
 *  une consultation NEUVE. Le médecin l'amende ; rien n'est inventé. */
export function repriseDuDossierDermato(p: Record<string, unknown>): Record<string, string> {
  const t = (k: string) => (typeof p[k] === 'string' ? (p[k] as string).trim() : '')
  const phototype = libellePhototype(p.phototype)
  const antecedents = [
    phototype ?? '',
    t('antecedents_dermato') ? `Dermatologiques : ${t('antecedents_dermato')}` : '',
    t('chronic_conditions') ? `Personnels : ${t('chronic_conditions')}` : '',
    t('surgeries') ? `Chirurgicaux : ${t('surgeries')}` : '',
    t('family_history') ? `Familiaux : ${t('family_history')}` : '',
  ].filter(Boolean).join('\n')
  return {
    antecedents,
    allergies: t('allergies'),
    traitements_en_cours: t('current_treatments'),
    traitements_anterieurs: t('traitements_anterieurs'),
  }
}
