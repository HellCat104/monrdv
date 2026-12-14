// BRANCHE PNEUMOLOGIE (chantier du 14 déc. 2026, phase 4).
//
// Ce que le pneumologue cherche en ouvrant un dossier :
//
//   1. la fonction respiratoire : VEMS (% de la théorique), rapport
//      VEMS/CVF, SpO₂ — avec leur évolution ;
//   2. le contrôle de la maladie, par le questionnaire qui lui correspond :
//      ACT pour l'asthme, CAT et mMRC pour la BPCO, Epworth pour l'apnée du
//      sommeil — chacun n'apparaît que si son suivi est activé ;
//   3. le tabac (paquets-années), le traitement inhalé et la TECHNIQUE
//      d'inhalation, première cause d'échec ;
//   4. au Maroc, la TUBERCULOSE : le mois de traitement en cours et les
//      bacilloscopies de contrôle (fin du 2e, du 5e et du 6e mois).
//
// ── LICENCES — À VÉRIFIER AVANT LA MISE EN SERVICE ─────────────────────────
//
// L'ACT (© QualityMetric / GSK), le CAT (© GSK) et l'échelle d'Epworth
// (© M. W. Johns, diffusée par Mapi Research Trust) sont protégés : leur
// usage dans un logiciel demande en principe une autorisation. Le texte
// ci-dessous reprend la structure et le sens des versions françaises ; il
// devra être remplacé par la version validée fournie avec la licence. Le
// mMRC est libre d'usage.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas de connexion au spiromètre ni au polygraphe : le médecin reporte les
// valeurs. Pas de calcul des valeurs théoriques (GLI 2012) : elles dépendent
// de l'ethnie, et le spiromètre les donne déjà — on saisit le % qu'il affiche.
import type { ConfigSpecialite, ScoreSuivi } from '@/lib/specialites'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

const QUATRE_SEMAINES = 'Au cours des 4 dernières semaines, '

/** Les seuils du plan d'action de l'asthme : 80 % et 50 % du meilleur débit
 *  de pointe du patient, arrondis à 10 L/min (la graduation d'un débitmètre). */
export function seuilsDEP(meilleur: unknown): { orange: number; rouge: number } | null {
  const m = Number(String(meilleur ?? '').replace(',', '.'))
  if (!Number.isFinite(m) || m < 60 || m > 900) return null
  return { orange: Math.round((m * 0.8) / 10) * 10, rouge: Math.round((m * 0.5) / 10) * 10 }
}

export const ACT: ScoreSuivi = {
  cle: 'act',
  nom: 'ACT — contrôle de l’asthme',
  programme: 'asthme',
  max: 25,
  reference: 'Asthma Control Test (Nathan et al., 2004). Licence à vérifier avant mise en service.',
  items: [
    { cle: 'activites', label: `${QUATRE_SEMAINES}l’asthme a-t-il gêné vos activités (travail, études, maison) ?`, options: [
      { label: 'Tout le temps', points: 1 }, { label: 'La plupart du temps', points: 2 }, { label: 'Quelquefois', points: 3 },
      { label: 'Rarement', points: 4 }, { label: 'Jamais', points: 5 }] },
    { cle: 'essoufflement', label: `${QUATRE_SEMAINES}avez-vous été essoufflé(e) ?`, options: [
      { label: 'Plus d’une fois par jour', points: 1 }, { label: 'Une fois par jour', points: 2 }, { label: '3 à 6 fois par semaine', points: 3 },
      { label: '1 ou 2 fois par semaine', points: 4 }, { label: 'Jamais', points: 5 }] },
    { cle: 'nuits', label: `${QUATRE_SEMAINES}les symptômes vous ont-ils réveillé(e) la nuit ou plus tôt que d’habitude ?`, options: [
      { label: '4 nuits ou plus par semaine', points: 1 }, { label: '2 à 3 nuits par semaine', points: 2 }, { label: 'Une nuit par semaine', points: 3 },
      { label: 'Une ou deux fois', points: 4 }, { label: 'Jamais', points: 5 }] },
    { cle: 'secours', label: `${QUATRE_SEMAINES}avez-vous utilisé votre traitement de secours ?`, options: [
      { label: '3 fois par jour ou plus', points: 1 }, { label: '1 ou 2 fois par jour', points: 2 }, { label: '2 ou 3 fois par semaine', points: 3 },
      { label: 'Une fois par semaine ou moins', points: 4 }, { label: 'Jamais', points: 5 }] },
    { cle: 'evaluation', label: `${QUATRE_SEMAINES}comment évalueriez-vous le contrôle de votre asthme ?`, options: [
      { label: 'Pas contrôlé du tout', points: 1 }, { label: 'Très peu contrôlé', points: 2 }, { label: 'Un peu contrôlé', points: 3 },
      { label: 'Bien contrôlé', points: 4 }, { label: 'Totalement contrôlé', points: 5 }] },
  ],
  lecture: (t) => t >= 20 ? 'Asthme contrôlé (20 à 25).'
    : t >= 16 ? 'Asthme insuffisamment contrôlé (16 à 19).'
      : 'Asthme très mal contrôlé (15 ou moins).',
}

const echelleCAT = (gauche: string, droite: string) => ({
  label: `${gauche} → ${droite}`,
  options: [0, 1, 2, 3, 4, 5].map((n) => ({ label: String(n), points: n })),
})

export const CAT: ScoreSuivi = {
  cle: 'cat',
  nom: 'CAT — retentissement de la BPCO',
  programme: 'bpco',
  max: 40,
  reference: 'COPD Assessment Test (Jones et al., 2009) ; seuil de 10 retenu par GOLD. Licence à vérifier avant mise en service.',
  items: [
    { cle: 'toux', ...echelleCAT('Je ne tousse jamais', 'Je tousse tout le temps') },
    { cle: 'glaires', ...echelleCAT('Pas de glaires dans les poumons', 'Poumons encombrés de glaires') },
    { cle: 'oppression', ...echelleCAT('Pas de poitrine oppressée', 'Poitrine très oppressée') },
    { cle: 'essoufflement', ...echelleCAT('Pas essoufflé(e) en montant une côte ou un étage', 'Très essoufflé(e)') },
    { cle: 'activites', ...echelleCAT('Pas limité(e) dans mes activités à la maison', 'Très limité(e)') },
    { cle: 'sortir', ...echelleCAT('Pas inquiet(e) de sortir de chez moi', 'Très inquiet(e)') },
    { cle: 'sommeil', ...echelleCAT('Je dors bien', 'Je dors mal à cause de mes poumons') },
    { cle: 'energie', ...echelleCAT('Plein(e) d’énergie', 'Pas d’énergie du tout') },
  ],
  lecture: (t) => t > 30 ? 'Retentissement très important (plus de 30).'
    : t > 20 ? 'Retentissement important (21 à 30).'
      : t >= 10 ? 'Retentissement moyen (10 à 20) : patient symptomatique selon GOLD.'
        : 'Retentissement faible (moins de 10).',
}

export const MMRC: ScoreSuivi = {
  cle: 'mmrc',
  nom: 'mMRC — dyspnée',
  programme: 'bpco',
  max: 4,
  reference: 'Échelle de dyspnée du Medical Research Council modifiée ; seuil de 2 retenu par GOLD.',
  items: [
    { cle: 'stade', label: 'Le patient est essoufflé…', options: [
      { label: '0 — seulement à l’effort intense', points: 0 },
      { label: '1 — en marchant vite ou en montant une légère pente', points: 1 },
      { label: '2 — marche plus lentement que les gens de son âge, ou s’arrête à son propre pas', points: 2 },
      { label: '3 — s’arrête après une centaine de mètres ou quelques minutes de marche', points: 3 },
      { label: '4 — trop essoufflé pour sortir, ou en s’habillant', points: 4 }] },
  ],
  lecture: (t) => t >= 2 ? 'Dyspnée significative (2 ou plus) : patient symptomatique selon GOLD.' : 'Dyspnée faible (0 ou 1).',
}

const situationEpworth = (cle: string, label: string) => ({
  cle, label,
  options: [
    { label: 'Jamais', points: 0 }, { label: 'Faible chance', points: 1 },
    { label: 'Chance moyenne', points: 2 }, { label: 'Forte chance', points: 3 }],
})

export const EPWORTH: ScoreSuivi = {
  cle: 'epworth',
  nom: 'Epworth — somnolence',
  programme: 'apnee',
  max: 24,
  reference: 'Échelle de somnolence d’Epworth (Johns, 1991) — risque de s’assoupir dans chaque situation. Licence à vérifier avant mise en service.',
  items: [
    situationEpworth('lecture', 'Assis en train de lire'),
    situationEpworth('television', 'En regardant la télévision'),
    situationEpworth('public', 'Assis, inactif, dans un lieu public (salle d’attente, réunion)'),
    situationEpworth('passager', 'Passager d’une voiture roulant sans arrêt pendant une heure'),
    situationEpworth('allonge', 'Allongé l’après-midi quand les circonstances le permettent'),
    situationEpworth('conversation', 'Assis en parlant avec quelqu’un'),
    situationEpworth('repas', 'Assis au calme après un repas sans alcool'),
    situationEpworth('voiture', 'Au volant, arrêté quelques minutes dans un embouteillage'),
  ],
  lecture: (t) => t >= 16 ? 'Somnolence diurne sévère (16 ou plus).'
    : t > 10 ? 'Somnolence diurne excessive (plus de 10).'
      : 'Pas de somnolence excessive (10 ou moins).',
}

const SPIRO = 'Spirométrie — VEMS (L et % de la théorique) :\nCVF :\nVEMS/CVF :\nRéversibilité après bronchodilatateur :\nSpO₂ au repos :\nConclusion :'

export const PNEUMO: ConfigSpecialite = {
  cle: 'pneumo',
  nom: 'Pneumologie',
  reconnait: /pneumo|phtisio/i,
  categoriesOrdonnance: ['Asthme', 'BPCO', 'Tuberculose', 'Sevrage tabagique', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'vems_pct', label: 'VEMS', unit: '% théo.', step: 1, decimales: 0 },
    { key: 'vems', label: 'VEMS (litres)', unit: 'L', step: 0.01, decimales: 2 },
    { key: 'cvf', label: 'CVF', unit: 'L', step: 0.01, decimales: 2 },
    { key: 'tiffeneau', label: 'VEMS/CVF', unit: '%', step: 1, decimales: 0 },
    { key: 'spo2', label: 'SpO₂', unit: '%', step: 1, decimales: 0 },
    { key: 'dep', label: 'Débit de pointe', unit: 'L/min', step: 10, decimales: 0 },
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'iah', label: 'Index d’apnées-hypopnées', unit: '/h', step: 1, decimales: 0 },
  ],
  carte: ['vems_pct', 'tiffeneau', 'spo2', 'weight'],
  carteSiMesure: ['dep', 'iah'],
  scores: [ACT, CAT, MMRC, EPWORTH],
  fiches: [
    {
      cle: 'tabac',
      titre: 'Tabagisme',
      champs: [
        { cle: 'statut', label: 'Statut', choix: ['Fumeur actif', 'Sevré', 'Non-fumeur'] },
        { cle: 'pa', label: 'Paquets-années', aide: 'Ex : 30' },
        { cle: 'autre', label: 'Autre exposition', aide: 'Ex : chicha, cannabis, biomasse, profession' },
      ],
      resumer: (d) => {
        const statut = String(d.statut ?? '').trim()
        const pa = String(d.pa ?? '').trim()
        const autre = String(d.autre ?? '').trim()
        return [statut, pa && statut !== 'Non-fumeur' ? `${pa} paquets-années` : '', autre].filter(Boolean).join(' · ')
      },
    },
    {
      cle: 'inhale',
      titre: 'Traitement inhalé',
      champs: [
        { cle: 'traitement', label: 'Traitement de fond et dispositif', aide: 'Ex : budésonide-formotérol 200, Turbuhaler, 2 bouffées × 2' },
        { cle: 'secours', label: 'Traitement de secours', aide: 'Ex : salbutamol à la demande' },
        { cle: 'technique', label: 'Technique d’inhalation vérifiée', choix: ['Correcte', 'À revoir'] },
        // Pour le plan d'action écrit de l'asthme (compléments GestiCab, 15 déc. 2026).
        { cle: 'dep_meilleur', label: 'Meilleur débit de pointe (L/min)', aide: 'Pour le plan d’action de l’asthme — ex : 450' },
        { cle: 'crise', label: 'En cas de crise, ajouter', aide: 'Ex : prednisolone 40 mg par jour pendant 5 jours' },
      ],
      document: { libelle: 'Imprimer le plan d’action (asthme)', chemin: '/specialite/plan-asthme' },
      resumer: (d) => {
        const v = (k: string) => String(d[k] ?? '').trim()
        return [v('traitement'), v('secours') && `secours : ${v('secours')}`, v('technique') && `technique ${v('technique').toLowerCase()}`]
          .filter(Boolean).join(' · ')
      },
    },
    {
      cle: 'ppc',
      titre: 'Ventilation (PPC)',
      facultative: true,
      libelleArret: 'PPC arrêtée',
      champs: [
        { cle: 'reglage', label: 'Pression', aide: 'Ex : autopilotée 6–12 cmH₂O' },
        { cle: 'masque', label: 'Masque', choix: ['Nasal', 'Narinaire', 'Facial'] },
        { cle: 'observance', label: 'Observance', aide: 'Ex : 6 h par nuit, 28 nuits sur 30' },
      ],
    },
    {
      cle: 'tuberculose',
      titre: 'Tuberculose en traitement',
      facultative: true,
      libelleArret: 'Traitement terminé',
      dansConsultation: true,
      champs: [
        { cle: 'debut', label: 'Début du traitement', date: true },
        { cle: 'forme', label: 'Forme', choix: ['Pulmonaire, bacilloscopie positive', 'Pulmonaire, autre', 'Extra-pulmonaire'] },
        { cle: 'schema', label: 'Schéma', aide: 'Ex : 2RHZE/4RH' },
      ],
      resumer: (d, aujourdhui) => {
        const debut = d.debut
        const extras = [String(d.forme ?? '').trim(), String(d.schema ?? '').trim()].filter(Boolean)
        if (!estDate(debut) || debut > aujourdhui) return ['Date de début à préciser', ...extras].join(' · ')
        const jours = joursEntre(debut, aujourdhui)
        const mois = Math.floor(jours / 30.4375) + 1
        return [`${mois === 1 ? '1er' : `${mois}e`} mois de traitement (depuis le ${jjmmaaaa(debut)})`, ...extras].join(' · ')
      },
    },
  ],
  programmes: [
    {
      cle: 'asthme',
      nom: 'Suivi de l’asthme',
      aide: 'ACT tous les 3 mois ; spirométrie une fois par an.',
      echeances: [
        { cle: 'act', label: 'ACT', mois: 3, source: 'score', score: 'act' },
        { cle: 'spirometrie', label: 'Spirométrie', mois: 12, source: 'mesure', indicateur: 'vems_pct' },
      ],
    },
    {
      cle: 'bpco',
      nom: 'Suivi de la BPCO',
      aide: 'CAT tous les 3 mois ; spirométrie et vaccin antigrippal une fois par an.',
      echeances: [
        { cle: 'cat', label: 'CAT', mois: 3, source: 'score', score: 'cat' },
        { cle: 'spirometrie', label: 'Spirométrie', mois: 12, source: 'mesure', indicateur: 'vems_pct' },
        { cle: 'grippe', label: 'Vaccin antigrippal', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'apnee',
      nom: 'Suivi de l’apnée du sommeil',
      aide: 'Epworth et relevé d’observance de la PPC une fois par an.',
      echeances: [
        { cle: 'epworth', label: 'Epworth', mois: 12, source: 'score', score: 'epworth' },
        { cle: 'observance', label: 'Relevé d’observance de la PPC', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'tuberculose',
      nom: 'Contrôles de la tuberculose',
      aide: 'Bacilloscopies de contrôle, placées depuis le début du traitement.',
      echeances: [],
      ancre: { fiche: 'tuberculose', champ: 'debut' },
      // Programme national de lutte antituberculeuse : contrôles en fin de
      // 2e, de 5e et de 6e mois (semaines comptées depuis le début).
      jalons: [
        { cle: 'bk_m2', label: 'Bacilloscopie de fin de 2e mois', debut: 8, fin: 9 },
        { cle: 'bk_m5', label: 'Bacilloscopie de fin de 5e mois', debut: 21, fin: 22 },
        { cle: 'bk_m6', label: 'Bacilloscopie de fin de traitement', debut: 25, fin: 26 },
      ],
    },
  ],
  aideConsultation: 'Motif, examen, spirométrie, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et symptômes', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 4 },
    { cle: 'hypotheses', label: 'Explorations au cabinet', lignes: 4, aide: 'Chaque trame pose les questions de la spirométrie' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'asthme', nom: 'Asthme — suivi',
      champs: {
        motif: 'Suivi d’asthme',
        histoire: 'Symptômes diurnes :\nRéveils nocturnes :\nUtilisation du traitement de secours :\nExacerbations depuis la dernière visite :\nFacteurs déclenchants :\nObservance et technique d’inhalation :',
        examen_clinique: 'Fréquence respiratoire :\nAuscultation :\nSpO₂ :',
        hypotheses: SPIRO,
        conduite: 'Palier de traitement :\nPlan d’action écrit :\nProchain contrôle :',
      },
    },
    {
      cle: 'bpco', nom: 'BPCO — suivi',
      champs: {
        motif: 'Suivi de BPCO',
        histoire: 'Dyspnée :\nToux et expectoration :\nExacerbations depuis la dernière visite (dont hospitalisations) :\nTabac :\nObservance et technique d’inhalation :',
        examen_clinique: 'Fréquence respiratoire :\nAuscultation :\nSpO₂ :\nSignes d’insuffisance cardiaque droite :',
        hypotheses: SPIRO,
        conduite: 'Traitement de fond :\nRéhabilitation respiratoire :\nVaccinations :\nSevrage tabagique :',
      },
    },
    {
      cle: 'toux', nom: 'Toux chronique',
      champs: {
        motif: 'Toux chronique',
        histoire: 'Ancienneté :\nToux sèche ou productive :\nHémoptysie :\nReflux, rhinorrhée postérieure :\nMédicaments (IEC) :\nTabac et expositions :\nFièvre, amaigrissement, sueurs nocturnes :',
        examen_clinique: 'Auscultation :\nExamen ORL :\nAdénopathies :\nHippocratisme digital :',
        hypotheses: SPIRO,
        examens_demandes: 'Radiographie thoracique :\nBacilloscopies :\nScanner thoracique :',
      },
    },
    {
      cle: 'dyspnee', nom: 'Dyspnée — bilan',
      champs: {
        motif: 'Dyspnée',
        histoire: 'Ancienneté et mode d’installation :\nStade (mMRC) :\nOrthopnée :\nDouleur thoracique :\nŒdèmes :\nTabac et expositions professionnelles :',
        examen_clinique: 'Fréquence respiratoire :\nAuscultation pulmonaire :\nAuscultation cardiaque :\nSpO₂ :\nŒdèmes :',
        hypotheses: SPIRO,
        examens_demandes: 'Radiographie thoracique :\nEFR complètes :\nGaz du sang :\nÉchocardiographie :\nScanner thoracique :',
      },
    },
    {
      cle: 'apnee', nom: 'Apnée du sommeil',
      champs: {
        motif: 'Suspicion d’apnée du sommeil',
        histoire: 'Ronflement :\nApnées constatées par l’entourage :\nSomnolence diurne :\nNycturie :\nCéphalées matinales :\nAccidents ou somnolence au volant :',
        examen_clinique: 'Poids et IMC :\nTour de cou :\nTension artérielle :\nExamen ORL (amygdales, rétrognathie) :',
        examens_demandes: 'Polygraphie ventilatoire :\nPolysomnographie :',
        conduite: 'Règles hygiéno-diététiques :\nIndication de PPC :\nConduite automobile :',
      },
    },
    {
      cle: 'tuberculose', nom: 'Tuberculose',
      champs: {
        motif: 'Tuberculose',
        histoire: 'Toux et durée :\nHémoptysie :\nFièvre et sueurs nocturnes :\nAmaigrissement :\nContage :\nAntécédent de tuberculose traitée :\nSérologie VIH :',
        examen_clinique: 'Poids :\nAuscultation :\nAdénopathies :',
        examens_demandes: 'Bacilloscopies :\nGeneXpert :\nRadiographie thoracique :\nBilan hépatique :',
        conduite: 'Schéma thérapeutique :\nDéclaration :\nDépistage de l’entourage :\nProchain contrôle :',
      },
    },
  ],
}
