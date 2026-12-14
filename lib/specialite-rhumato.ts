// BRANCHE RHUMATOLOGIE (chantier du 14 déc. 2026, phase 5).
//
// Ce que le rhumatologue cherche en ouvrant un dossier :
//
//   1. l'inflammation : CRP, VS — et la douleur (EVA) ;
//   2. l'ACTIVITÉ de la maladie, par son score : DAS28 pour la polyarthrite
//      (avec le schéma des 28 articulations, décompte automatique), BASDAI
//      pour la spondyloarthrite ;
//   3. le traitement de fond (méthotrexate, biothérapie…) et depuis quand,
//      la corticothérapie et depuis combien de mois ;
//   4. ce qui est dû : bilan de tolérance, dépistage de la tuberculose sous
//      biothérapie (pays d'endémie), densitométrie, uricémie.
//
// ── LES SCORES ──────────────────────────────────────────────────────────────
//
// DAS28 (Prevoo et al., 1995) et BASDAI (Garrett et al., 1994) : formules
// publiées, libres d'usage. Le DAS28 se calcule avec la VS ou la CRP, au
// choix ; les seuils de lecture sont ceux de l'EULAR (2,6 ; 3,2 ; 5,1). Les
// deux repartent de zéro à chaque calcul : le décompte articulaire d'il y a
// trois mois ne décrit pas aujourd'hui.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas de FRAX : l'outil est protégé (Université de Sheffield) et ne se
// reproduit pas ; on note la densitométrie (T-scores) et le médecin calcule
// le FRAX sur le site officiel. Pas d'import d'images d'échographie.
import type { ConfigSpecialite, ScoreSuivi, ReponsesScore } from '@/lib/specialites'
import { articulationsCochees, nombreSaisi } from '@/lib/specialites'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** « depuis le 03/02/2026 (10 mois) » — rien si la date manque. */
function depuis(d: unknown, aujourdhui: string): string {
  if (!estDate(d) || d > aujourdhui) return ''
  const mois = Math.floor(joursEntre(d, aujourdhui) / 30.4375)
  return `depuis le ${jjmmaaaa(d)}${mois >= 1 ? ` (${mois} mois)` : ''}`
}

const ITEM_BIO = { cle: 'bio', label: 'Valeur', nombre: { min: 0, max: 300, pas: 1 } }
const ITEM_EGP = { cle: 'egp', label: 'Appréciation globale du patient (EVA)', nombre: { min: 0, max: 100, pas: 1, unite: '/100 mm' } }

export const DAS28: ScoreSuivi = {
  cle: 'das28',
  nom: 'DAS28 — activité de la polyarthrite',
  programme: 'pr',
  decimales: 2,
  repartDeZero: true,
  reference: 'DAS28 (Prevoo et al., 1995), avec la VS ou la CRP ; seuils EULAR : rémission < 2,6 ; faible ≤ 3,2 ; modérée ≤ 5,1 ; forte au-delà.',
  items: [
    { cle: 'nad', label: 'Douloureuses', articulations: 'douloureuses' },
    { cle: 'nag', label: 'Gonflées', articulations: 'gonflees' },
    { cle: 'marqueur', label: 'Marqueur', options: [{ label: 'VS (mm/h)', points: 0 }, { label: 'CRP (mg/L)', points: 0 }] },
    ITEM_BIO,
    ITEM_EGP,
  ],
  calculer: (r: ReponsesScore) => {
    const t = articulationsCochees(r.nad).length
    const g = articulationsCochees(r.nag).length
    const bio = nombreSaisi(ITEM_BIO, r.bio)
    const egp = nombreSaisi(ITEM_EGP, r.egp)
    if (bio == null || egp == null) return null
    if (r.marqueur === '0') {
      // ln(VS) : une VS nulle n'existe pas — on refuse plutôt que d'inventer.
      if (bio < 1) return null
      return 0.56 * Math.sqrt(t) + 0.28 * Math.sqrt(g) + 0.70 * Math.log(bio) + 0.014 * egp
    }
    if (r.marqueur === '1') return 0.56 * Math.sqrt(t) + 0.28 * Math.sqrt(g) + 0.36 * Math.log(bio + 1) + 0.014 * egp + 0.96
    return null
  },
  lecture: (v) => v > 5.1 ? 'Activité forte (plus de 5,1).'
    : v > 3.2 ? 'Activité modérée (3,2 à 5,1).'
      : v >= 2.6 ? 'Activité faible (2,6 à 3,2).'
        : 'Rémission (moins de 2,6).',
  // La dernière VS (sinon la dernière CRP) du dossier ; le médecin corrige
  // si elle n'est pas du jour.
  preremplir: ({ derniers }): Record<string, string> => {
    if (derniers?.vs != null) return { marqueur: '0', bio: String(derniers.vs) }
    if (derniers?.crp != null) return { marqueur: '1', bio: String(derniers.crp).replace('.', ',') }
    return {}
  },
}

const eva = (cle: string, label: string) => ({ cle, label, nombre: { min: 0, max: 10, pas: 0.5, unite: '/10' } })
const ITEMS_BASDAI = [
  eva('fatigue', 'Fatigue'),
  eva('rachis', 'Douleur du cou, du dos ou des hanches'),
  eva('peripherique', 'Douleur ou gonflement des autres articulations'),
  eva('entheses', 'Gêne des zones sensibles au toucher ou à la pression'),
  eva('raideur', 'Intensité de la raideur matinale'),
  eva('duree', 'Durée de la raideur matinale (0 = aucune, 10 = 2 h ou plus)'),
]

export const BASDAI: ScoreSuivi = {
  cle: 'basdai',
  nom: 'BASDAI — activité de la spondyloarthrite',
  programme: 'spa',
  decimales: 1,
  repartDeZero: true,
  reference: 'BASDAI (Garrett et al., 1994) — six EVA de 0 à 10 sur la dernière semaine ; maladie active à partir de 4.',
  items: ITEMS_BASDAI,
  calculer: (r) => {
    const v = ITEMS_BASDAI.map((it) => nombreSaisi(it, r[it.cle]))
    if (v.some((x) => x == null)) return null
    const [q1, q2, q3, q4, q5, q6] = v as number[]
    return (q1 + q2 + q3 + q4 + (q5 + q6) / 2) / 5
  },
  lecture: (v) => v >= 4 ? 'Maladie active (4 ou plus).' : 'Maladie peu active (moins de 4).',
}

// ── Biothérapie : le calendrier des injections ou perfusions ──────────────
// (compléments GestiCab, 15 déc. 2026). Le rythme et la dernière date
// suffisent : la prochaine se calcule, et passe en rouge après une semaine de
// retard (un oubli de perfusion se rattrape vite, il ne se voit pas seul).
export const RYTHMES: Record<string, number> = {
  'Chaque semaine': 7,
  'Toutes les 2 semaines': 14,
  'Toutes les 4 semaines': 28,
  'Toutes les 8 semaines': 56,
  'Tous les 6 mois': 182,
}
const TOLERANCE_RETARD = 7

/** La prochaine injection (AAAA-MM-JJ), ou null sans rythme ni dernière date. */
export function prochaineInjection(d: Record<string, unknown>): string | null {
  const pas = RYTHMES[String(d.rythme ?? '')]
  if (!pas || !estDate(d.derniere)) return null
  return new Date(Date.parse(`${d.derniere}T00:00:00Z`) + pas * MS_JOUR).toISOString().slice(0, 10)
}

export function injectionEnRetard(d: Record<string, unknown>, aujourdhui: string): boolean {
  const p = prochaineInjection(d)
  return !!p && joursEntre(p, aujourdhui) > TOLERANCE_RETARD
}

function phraseInjection(d: Record<string, unknown>, aujourdhui: string): string {
  const p = prochaineInjection(d)
  if (!p) return ''
  const r = joursEntre(p, aujourdhui)
  if (r > 0) return `prochaine injection prévue le ${jjmmaaaa(p)} : EN RETARD de ${r} j`
  return r === 0 ? 'prochaine injection AUJOURD’HUI' : `prochaine injection le ${jjmmaaaa(p)}`
}

// ── Infiltrations : le registre ────────────────────────────────────────────
// Chaque geste noté ; signalé dès la 3e infiltration d'une même articulation
// en 12 mois. Pas de « maximum » affiché comme une règle : le chiffre est
// donné, le médecin juge.
const SEUIL_INFILTRATIONS = 3
const texteRh = (v: unknown) => String(v ?? '').trim()
const cleArticulation = (d: Record<string, unknown>) =>
  `${texteRh(d.articulation).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}|${texteRh(d.cote).toLowerCase()}`
const nomArticulation = (d: Record<string, unknown>) =>
  [texteRh(d.articulation), texteRh(d.cote).toLowerCase()].filter(Boolean).join(' ')

export function ligneInfiltration(d: Record<string, unknown>): string {
  const a = nomArticulation(d)
  const guidage = ['Échographique', 'Radiologique'].includes(texteRh(d.guidage)) ? `guidage ${texteRh(d.guidage).toLowerCase()}` : ''
  return [a ? a.charAt(0).toUpperCase() + a.slice(1) : 'Articulation à préciser', [texteRh(d.produit), guidage].filter(Boolean).join(', ')]
    .filter(Boolean).join(' — ')
}

export function signauxInfiltrations(entrees: { jour: string; donnees: Record<string, unknown> }[], aujourdhui: string): string[] {
  const parArticulation = new Map<string, { nom: string; jours: string[] }>()
  for (const e of entrees) {
    if (!texteRh(e.donnees.articulation)) continue
    const j = joursEntre(e.jour, aujourdhui)
    if (j < 0 || j > 365) continue
    const k = cleArticulation(e.donnees)
    const g = parArticulation.get(k) ?? { nom: nomArticulation(e.donnees), jours: [] }
    g.jours.push(e.jour)
    parArticulation.set(k, g)
  }
  return Array.from(parArticulation.values())
    .filter((g) => g.jours.length >= SEUIL_INFILTRATIONS)
    .map((g) => {
      const tries = g.jours.sort(); const derniere = tries[tries.length - 1]
      const nom = g.nom.charAt(0).toUpperCase() + g.nom.slice(1)
      return `${nom} : ${g.jours.length} infiltrations en 12 mois (dernière le ${jjmmaaaa(derniere)})`
    })
}

const ECHO = 'Échographie — articulation et constatations :\nGeste (ponction, infiltration) — produit et dose :\nConclusion :'

export const RHUMATO: ConfigSpecialite = {
  cle: 'rhumato',
  nom: 'Rhumatologie',
  reconnait: /rhumato/i,
  categoriesOrdonnance: ['Polyarthrite et biothérapie', 'Arthrose et douleur', 'Ostéoporose', 'Goutte', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'crp', label: 'CRP', unit: 'mg/L', step: 0.1, decimales: 1 },
    { key: 'vs', label: 'VS', unit: 'mm/h', step: 1, decimales: 0 },
    { key: 'pain', label: 'Douleur (EVA)', unit: '/10', step: 1, decimales: 0 },
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'uricemie', label: 'Uricémie', unit: 'mg/L', step: 1, decimales: 0 },
    { key: 'tscore_rachis', label: 'T-score rachis', unit: '', step: 0.1, decimales: 1 },
    { key: 'tscore_hanche', label: 'T-score col fémoral', unit: '', step: 0.1, decimales: 1 },
    { key: 'vitd', label: '25-OH vitamine D', unit: 'ng/mL', step: 1, decimales: 0 },
  ],
  carte: ['crp', 'vs', 'pain', 'weight'],
  carteSiMesure: ['uricemie', 'tscore_rachis', 'tscore_hanche', 'vitd'],
  scores: [DAS28, BASDAI],
  fiches: [
    {
      cle: 'fond',
      titre: 'Traitement de fond',
      champs: [
        { cle: 'type', label: 'Type', choix: ['Classique (méthotrexate…)', 'Biothérapie', 'Inhibiteur de JAK'] },
        { cle: 'molecule', label: 'Molécule et dose', aide: 'Ex : méthotrexate 15 mg par semaine + acide folique' },
        { cle: 'debut', label: 'Débuté le', date: true },
        { cle: 'rythme', label: 'Injections ou perfusions', choix: Object.keys(RYTHMES), aide: 'Pour une biothérapie : la prochaine se calcule' },
        { cle: 'derniere', label: 'Dernière injection ou perfusion le', date: true },
      ],
      dansConsultation: true,
      resumer: (d, aujourdhui) => [String(d.molecule ?? '').trim() || String(d.type ?? '').trim(), depuis(d.debut, aujourdhui), phraseInjection(d, aujourdhui)]
        .filter(Boolean).join(' · '),
      alerte: injectionEnRetard,
    },
    {
      cle: 'cortico',
      titre: 'Corticothérapie',
      facultative: true,
      champs: [
        { cle: 'dose', label: 'Molécule et dose', aide: 'Ex : prednisone 5 mg par jour' },
        { cle: 'debut', label: 'Débutée le', date: true },
      ],
      dansConsultation: true,
      resumer: (d, aujourdhui) => [String(d.dose ?? '').trim() || 'Dose à préciser', depuis(d.debut, aujourdhui)].filter(Boolean).join(' · '),
    },
  ],
  registres: [
    {
      cle: 'infiltration',
      titre: 'Infiltrations',
      ajout: 'Noter une infiltration',
      champs: [
        { cle: 'articulation', label: 'Articulation', aide: 'Ex : genou, épaule, canal carpien' },
        { cle: 'cote', label: 'Côté', choix: ['Droit', 'Gauche'] },
        { cle: 'produit', label: 'Produit et dose', aide: 'Ex : bétaméthasone 7 mg, acide hyaluronique' },
        { cle: 'guidage', label: 'Guidage', choix: ['Sans', 'Échographique', 'Radiologique'] },
      ],
      ligne: ligneInfiltration,
      signaux: signauxInfiltrations,
    },
  ],
  programmes: [
    {
      cle: 'pr',
      nom: 'Suivi de la polyarthrite',
      aide: 'DAS28 et bilan de tolérance tous les 3 mois ; radiographies des mains et des pieds une fois par an.',
      echeances: [
        { cle: 'das28', label: 'DAS28', mois: 3, source: 'score', score: 'das28' },
        { cle: 'tolerance', label: 'Bilan de tolérance (NFS, transaminases, créatinine)', mois: 3, source: 'examen' },
        { cle: 'radios', label: 'Radiographies des mains et des pieds', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'spa',
      nom: 'Suivi de la spondyloarthrite',
      aide: 'BASDAI tous les 3 mois ; CRP tous les 6 mois.',
      echeances: [
        { cle: 'basdai', label: 'BASDAI', mois: 3, source: 'score', score: 'basdai' },
        { cle: 'crp', label: 'CRP', mois: 6, source: 'mesure', indicateur: 'crp' },
      ],
    },
    {
      cle: 'biotherapie',
      nom: 'Suivi sous biothérapie',
      aide: 'Bilan de tolérance tous les 3 mois ; dépistage de la tuberculose et vaccin antigrippal une fois par an.',
      echeances: [
        { cle: 'tolerance', label: 'Bilan de tolérance (NFS, transaminases, créatinine)', mois: 3, source: 'examen' },
        { cle: 'tuberculose', label: 'Dépistage de la tuberculose (Quantiféron ou IDR)', mois: 12, source: 'examen' },
        { cle: 'grippe', label: 'Vaccin antigrippal', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'osteoporose',
      nom: 'Suivi de l’ostéoporose',
      aide: 'Densitométrie tous les 2 ans ; vitamine D une fois par an.',
      echeances: [
        { cle: 'densitometrie', label: 'Densitométrie', mois: 24, source: 'mesure', indicateur: 'tscore_hanche' },
        { cle: 'vitd', label: 'Vitamine D', mois: 12, source: 'mesure', indicateur: 'vitd' },
      ],
    },
    {
      cle: 'goutte',
      nom: 'Suivi de la goutte',
      aide: 'Uricémie tous les 6 mois (cible sous traitement : moins de 60 mg/L).',
      echeances: [
        { cle: 'uricemie', label: 'Uricémie', mois: 6, source: 'mesure', indicateur: 'uricemie' },
      ],
    },
  ],
  aideConsultation: 'Motif, examen, échographie, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et symptômes', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 5 },
    { cle: 'hypotheses', label: 'Échographie et gestes au cabinet', lignes: 3, aide: 'Ponction, infiltration : articulation, produit, dose' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'lombalgie', nom: 'Lombalgie ou sciatique',
      champs: {
        motif: 'Lombalgie',
        histoire: 'Début et circonstances :\nHoraire (mécanique ou inflammatoire) :\nIrradiation :\nSignes neurologiques :\nTroubles sphinctériens :\nFièvre, amaigrissement, antécédent de cancer :',
        examen_clinique: 'Raideur rachidienne (distance doigts-sol) :\nLasègue :\nForce motrice :\nRéflexes :\nSensibilité :',
        examens_demandes: 'Radiographies :\nIRM ou scanner :\nBilan inflammatoire :',
        conduite: 'Antalgiques :\nActivité et arrêt de travail :\nKinésithérapie :\nSignes devant faire reconsulter :',
      },
    },
    {
      cle: 'pr', nom: 'Polyarthrite — suivi',
      champs: {
        motif: 'Suivi de polyarthrite rhumatoïde',
        histoire: 'Raideur matinale (durée) :\nArticulations douloureuses :\nFatigue :\nTolérance du traitement de fond :\nInfections :',
        examen_clinique: 'Articulations douloureuses et gonflées (voir DAS28) :\nDéformations :\nNodules :\nAuscultation pulmonaire :',
        hypotheses: ECHO,
        examens_demandes: 'NFS, transaminases, créatinine :\nVS, CRP :\nRadiographies des mains et des pieds :',
      },
    },
    {
      cle: 'spa', nom: 'Spondyloarthrite — suivi',
      champs: {
        motif: 'Suivi de spondyloarthrite',
        histoire: 'Douleurs rachidiennes inflammatoires :\nRéveils nocturnes :\nRaideur matinale :\nArthrites périphériques :\nEnthésites :\nUvéite, psoriasis, troubles digestifs :',
        examen_clinique: 'Schober :\nDistance occiput-mur :\nExpansion thoracique :\nArticulations sacro-iliaques :\nEnthèses :',
        hypotheses: ECHO,
        examens_demandes: 'CRP :\nIRM des sacro-iliaques :',
      },
    },
    {
      cle: 'arthrose', nom: 'Arthrose (genou, hanche)',
      champs: {
        motif: 'Douleur arthrosique',
        histoire: 'Articulation :\nHoraire de la douleur :\nPérimètre de marche :\nBlocages, dérobements :\nGêne aux escaliers :\nTraitements essayés :',
        examen_clinique: 'Poids et IMC :\nÉpanchement :\nMobilité :\nDéformation :\nMarche :',
        hypotheses: ECHO,
        conduite: 'Perte de poids :\nActivité physique adaptée :\nKinésithérapie :\nInfiltration :',
      },
    },
    {
      cle: 'osteoporose', nom: 'Ostéoporose',
      champs: {
        motif: 'Ostéoporose',
        histoire: 'Fractures (siège, date, traumatisme) :\nCorticothérapie :\nMénopause :\nChutes :\nPerte de taille :\nAntécédents familiaux de fracture de hanche :',
        examen_clinique: 'Taille et poids :\nCyphose :\nÉquilibre (appui unipodal) :',
        examens_demandes: 'Densitométrie :\nCalcémie, phosphorémie, vitamine D :\nCréatinine :\nRadiographies du rachis :',
        conduite: 'FRAX (site officiel) :\nCalcium et vitamine D :\nTraitement anti-ostéoporotique :\nPrévention des chutes :',
      },
    },
    {
      cle: 'goutte', nom: 'Goutte ou arthrite aiguë',
      champs: {
        motif: 'Arthrite aiguë',
        histoire: 'Articulation :\nDébut :\nAccès antérieurs :\nFièvre :\nAlimentation et alcool :\nTraitements (diurétiques) :',
        examen_clinique: 'Articulation (rougeur, chaleur, épanchement) :\nTophus :\nTempérature :',
        hypotheses: ECHO,
        examens_demandes: 'Ponction articulaire (cristaux, culture) :\nUricémie :\nCréatinine :\nCRP :',
        conduite: 'Traitement de la crise :\nTraitement hypo-uricémiant et cible :\nRègles hygiéno-diététiques :',
      },
    },
  ],
}
