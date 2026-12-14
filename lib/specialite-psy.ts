// BRANCHE PSYCHIATRIE (chantier du 14 déc. 2026, phase 9).
//
// Ce que le psychiatre cherche en ouvrant un dossier :
//
//   1. le traitement psychotrope en cours, depuis quand, et l'observance ;
//   2. la dernière évaluation du risque suicidaire — et DE QUAND elle date ;
//   3. l'intensité des symptômes, chiffrée et comparable d'une fois sur
//      l'autre : PHQ-9 (dépression), GAD-7 (anxiété) ;
//   4. la surveillance biologique qu'imposent certains traitements :
//      lithiémie, créatinine et TSH sous lithium ; poids, tension, glycémie
//      et lipides sous antipsychotique.
//
// ── LES QUESTIONNAIRES ──────────────────────────────────────────────────────
//
// PHQ-9 et GAD-7 (Spitzer, Kroenke, Williams et al.) : diffusés par Pfizer,
// reproduction et traduction sans autorisation requise. La question 9 du
// PHQ-9 (idées de mort ou de se faire du mal) déclenche une ALERTE quel que
// soit le total : un patient peut avoir un score « léger » et y répondre oui.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas d'échelle protégée (MADRS, échelles de Hamilton en version éditée), pas
// de diagnostic proposé, pas de « score de risque suicidaire » calculé : le
// risque s'évalue en entretien ; l'outil le date et le rappelle.
import type { ConfigSpecialite, ScoreSuivi } from '@/lib/specialites'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const texte = (v: unknown) => String(v ?? '').trim()

function depuis(d: unknown, aujourdhui: string): string {
  if (!estDate(d) || d > aujourdhui) return ''
  const mois = Math.floor(joursEntre(d, aujourdhui) / 30.4375)
  return `depuis le ${jjmmaaaa(d)}${mois >= 1 ? ` (${mois} mois)` : ''}`
}

// Les deux semaines écoulées, quatre réponses (0 à 3) — commun au PHQ-9 et
// au GAD-7.
const FREQUENCE = ['Jamais', 'Plusieurs jours', 'Plus de la moitié du temps', 'Presque tous les jours']
  .map((label, points) => ({ label, points }))
const question = (cle: string, label: string) => ({ cle, label, options: FREQUENCE })

export const PHQ9: ScoreSuivi = {
  cle: 'phq9',
  nom: 'PHQ-9 — dépression',
  programme: 'depression',
  max: 27,
  reference: 'PHQ-9 (Kroenke, Spitzer, Williams, 2001) — sur les deux dernières semaines. Diffusé par Pfizer, sans autorisation requise. Minime 0–4, léger 5–9, modéré 10–14, modérément sévère 15–19, sévère 20–27.',
  items: [
    question('plaisir', 'Peu d’intérêt ou de plaisir à faire les choses'),
    question('tristesse', 'Tristesse, déprime ou désespoir'),
    question('sommeil', 'Difficultés à s’endormir ou à rester endormi, ou dormir trop'),
    question('fatigue', 'Fatigue ou manque d’énergie'),
    question('appetit', 'Peu d’appétit ou manger trop'),
    question('estime', 'Mauvaise opinion de soi-même, sentiment d’être nul ou d’avoir déçu ses proches'),
    question('concentration', 'Difficultés de concentration (lire, regarder la télévision)'),
    question('ralentissement', 'Lenteur à bouger ou à parler, ou au contraire agitation inhabituelle'),
    question('idees', 'Penser qu’il vaudrait mieux mourir, ou envisager de se faire du mal'),
  ],
  lecture: (t) => t >= 20 ? 'Symptômes dépressifs sévères (20 à 27).'
    : t >= 15 ? 'Symptômes modérément sévères (15 à 19).'
      : t >= 10 ? 'Symptômes modérés (10 à 14).'
        : t >= 5 ? 'Symptômes légers (5 à 9).'
          : 'Symptômes minimes (0 à 4).',
  // Toute réponse autre que « Jamais » à la question 9.
  alerte: (r) => r.idees != null && r.idees !== '' && r.idees !== '0'
    ? 'Question 9 positive (idées de mort ou de se faire du mal) : évaluer le risque suicidaire.'
    : null,
}

export const GAD7: ScoreSuivi = {
  cle: 'gad7',
  nom: 'GAD-7 — anxiété',
  programme: 'anxiete',
  max: 21,
  reference: 'GAD-7 (Spitzer, Kroenke, Williams, Löwe, 2006) — sur les deux dernières semaines. Diffusé par Pfizer, sans autorisation requise. Minime 0–4, léger 5–9, modéré 10–14, sévère 15–21.',
  items: [
    question('nervosite', 'Nervosité, anxiété ou tension'),
    question('controle', 'Incapacité à arrêter de s’inquiéter ou à contrôler ses inquiétudes'),
    question('inquietudes', 'Inquiétudes excessives à propos de tout et de rien'),
    question('detente', 'Difficulté à se détendre'),
    question('agitation', 'Agitation telle qu’il est difficile de tenir en place'),
    question('irritabilite', 'Contrariété ou irritabilité faciles'),
    question('peur', 'Peur que quelque chose de terrible arrive'),
  ],
  lecture: (t) => t >= 15 ? 'Anxiété sévère (15 à 21).'
    : t >= 10 ? 'Anxiété modérée (10 à 14).'
      : t >= 5 ? 'Anxiété légère (5 à 9).'
        : 'Anxiété minime (0 à 4).',
}

const RISQUE = 'Risque suicidaire (idées, intentionnalité, plan, moyens, antécédents) :'

export const PSYCHIATRIE: ConfigSpecialite = {
  cle: 'psy',
  nom: 'Psychiatrie',
  // Psychiatre, pédopsychiatre, neuropsychiatre — pas le psychologue.
  reconnait: /psychiatr/i,
  categoriesOrdonnance: ['Antidépresseurs', 'Anxiolytiques et hypnotiques', 'Thymorégulateurs', 'Antipsychotiques', 'Prescriptions courantes'],
  rappelConfidentialite: true,
  indicateurs: [
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'systolic', label: 'Tension systolique', unit: 'mmHg', step: 1, decimales: 0, avec: 'diastolic' },
    { key: 'diastolic', label: 'Tension diastolique', unit: 'mmHg', step: 1, decimales: 0 },
    { key: 'lithiemie', label: 'Lithiémie', unit: 'mmol/L', step: 0.01, decimales: 2 },
    { key: 'blood_glucose', label: 'Glycémie à jeun', unit: 'g/L', step: 0.01, decimales: 2 },
    { key: 'triglycerides', label: 'Triglycérides', unit: 'g/L', step: 0.01, decimales: 2 },
    { key: 'creatinine', label: 'Créatinine', unit: 'mg/L', step: 0.1, decimales: 1 },
    { key: 'tsh', label: 'TSH', unit: 'mUI/L', step: 0.01, decimales: 2 },
  ],
  carte: ['weight', 'systolic'],
  carteSiMesure: ['lithiemie', 'blood_glucose', 'triglycerides'],
  scores: [PHQ9, GAD7],
  fiches: [
    {
      cle: 'traitement',
      titre: 'Traitement psychotrope',
      dansConsultation: true,
      champs: [
        { cle: 'molecules', label: 'Molécules et posologie', aide: 'Ex : sertraline 50 mg le matin ; zolpidem 10 mg si besoin' },
        { cle: 'depuis', label: 'Depuis le', date: true },
        { cle: 'observance', label: 'Observance', choix: ['Bonne', 'Partielle', 'Mauvaise'] },
      ],
      resumer: (d, aujourdhui) => [
        texte(d.molecules) || 'Traitement à préciser', depuis(d.depuis, aujourdhui),
        texte(d.observance) && `observance ${texte(d.observance).toLowerCase()}`,
      ].filter(Boolean).join(' · '),
    },
    {
      cle: 'risque',
      titre: 'Risque suicidaire',
      facultative: true,
      dansConsultation: true,
      libelleArret: 'Plus d’actualité',
      champs: [
        { cle: 'niveau', label: 'Niveau évalué', choix: ['Faible', 'Modéré', 'Élevé'] },
        { cle: 'idees', label: 'Idées suicidaires', choix: ['Absentes', 'Passives', 'Actives sans plan', 'Avec plan'] },
        { cle: 'plan_securite', label: 'Plan de sécurité remis', ouiNon: true },
        { cle: 'entourage', label: 'Entourage informé', ouiNon: true },
      ],
      resumer: (d) => [
        texte(d.niveau) ? `Risque ${texte(d.niveau).toLowerCase()}` : 'Niveau à préciser',
        texte(d.idees) && `idées : ${texte(d.idees).toLowerCase()}`,
        d.plan_securite === 'Oui' ? 'plan de sécurité remis' : '',
        d.entourage === 'Oui' ? 'entourage informé' : '',
      ].filter(Boolean).join(' · '),
      // Élevé, ou des idées avec un plan : en rouge.
      alerte: (d) => d.niveau === 'Élevé' || d.idees === 'Avec plan',
    },
  ],
  programmes: [
    {
      cle: 'depression',
      nom: 'Suivi de la dépression',
      aide: 'PHQ-9 chaque mois en phase aiguë.',
      echeances: [
        { cle: 'phq9', label: 'PHQ-9', mois: 1, source: 'score', score: 'phq9' },
      ],
    },
    {
      cle: 'anxiete',
      nom: 'Suivi des troubles anxieux',
      aide: 'GAD-7 tous les 3 mois.',
      echeances: [
        { cle: 'gad7', label: 'GAD-7', mois: 3, source: 'score', score: 'gad7' },
      ],
    },
    {
      cle: 'lithium',
      nom: 'Surveillance du lithium',
      aide: 'Lithiémie, créatinine et TSH tous les 6 mois — à rapprocher la première année.',
      echeances: [
        { cle: 'lithiemie', label: 'Lithiémie', mois: 6, source: 'mesure', indicateur: 'lithiemie' },
        { cle: 'creatinine', label: 'Créatinine', mois: 6, source: 'mesure', indicateur: 'creatinine' },
        { cle: 'tsh', label: 'TSH', mois: 6, source: 'mesure', indicateur: 'tsh' },
      ],
    },
    {
      cle: 'antipsychotique',
      nom: 'Surveillance sous antipsychotique',
      aide: 'Poids et tension tous les 3 mois ; glycémie, lipides et ECG une fois par an.',
      echeances: [
        { cle: 'poids', label: 'Poids', mois: 3, source: 'mesure', indicateur: 'weight' },
        { cle: 'tension', label: 'Tension artérielle', mois: 3, source: 'mesure', indicateur: 'systolic' },
        { cle: 'glycemie', label: 'Glycémie à jeun', mois: 12, source: 'mesure', indicateur: 'blood_glucose' },
        { cle: 'lipides', label: 'Bilan lipidique', mois: 12, source: 'mesure', indicateur: 'triglycerides' },
        { cle: 'ecg', label: 'ECG (QT)', mois: 12, source: 'examen' },
      ],
    },
  ],
  aideConsultation: 'Motif, entretien, examen psychiatrique, risque, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Entretien', lignes: 5 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen psychiatrique', lignes: 5 },
    { cle: 'hypotheses', label: 'Évaluation du risque', lignes: 3, aide: 'Risque suicidaire, hétéro-agressivité, capacité à consentir' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 2 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'initiale', nom: 'Première consultation',
      champs: {
        motif: 'Première consultation',
        histoire: 'Adressé par :\nPlainte principale :\nHistoire de la maladie :\nÉvénements de vie récents :\nSommeil, appétit :\nConsommations (tabac, alcool, cannabis, autres) :\nAntécédents psychiatriques personnels et familiaux :\nSituation familiale et professionnelle :',
        examen_clinique: 'Présentation, contact :\nHumeur, affects :\nCours et contenu de la pensée :\nPerceptions :\nCognition, orientation :\nConscience des troubles :',
        hypotheses: RISQUE,
        conduite: 'Projet de soins :\nPsychothérapie :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'depression', nom: 'Épisode dépressif',
      champs: {
        motif: 'Suivi d’un épisode dépressif',
        histoire: 'Humeur depuis la dernière consultation :\nSommeil, appétit, énergie :\nPlaisir, intérêt :\nTolérance et observance du traitement :\nFonctionnement (travail, famille) :',
        examen_clinique: 'Présentation :\nHumeur, ralentissement :\nIdées de culpabilité, d’incurabilité :\nÉléments psychotiques :',
        hypotheses: RISQUE,
        conduite: 'Ajustement du traitement :\nArrêt de travail :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'anxiete', nom: 'Troubles anxieux',
      champs: {
        motif: 'Troubles anxieux',
        histoire: 'Anxiété (permanente, par crises) :\nAttaques de panique (fréquence, circonstances) :\nÉvitements :\nRetentissement :\nConsommations (alcool, benzodiazépines) :',
        examen_clinique: 'Présentation :\nTension, signes physiques d’anxiété :\nHumeur :',
        hypotheses: RISQUE,
        conduite: 'Traitement :\nThérapie cognitivo-comportementale :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'bipolaire', nom: 'Trouble bipolaire — suivi',
      champs: {
        motif: 'Suivi d’un trouble bipolaire',
        histoire: 'Humeur depuis la dernière consultation :\nSommeil (réduction du besoin) :\nSignes d’alerte (dépenses, projets, irritabilité) :\nObservance du thymorégulateur :\nEffets indésirables (tremblements, soif, prise de poids) :',
        examen_clinique: 'Présentation :\nHumeur :\nDébit verbal, tachypsychie :\nÉléments psychotiques :',
        hypotheses: RISQUE,
        examens_demandes: 'Lithiémie, créatinine, TSH :',
        conduite: 'Traitement :\nPsychoéducation :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'psychose', nom: 'Psychose — suivi',
      champs: {
        motif: 'Suivi d’un trouble psychotique',
        histoire: 'Symptômes positifs (hallucinations, délire) :\nRetrait, apragmatisme :\nObservance (forme orale ou injectable) :\nEffets indésirables (sédation, prise de poids, troubles moteurs) :\nConsommation de cannabis :\nSoutien familial :',
        examen_clinique: 'Présentation :\nContact :\nDiscours :\nSyndrome extrapyramidal :\nConscience des troubles :',
        hypotheses: RISQUE + '\nHétéro-agressivité :',
        examens_demandes: 'Glycémie, bilan lipidique :\nECG :',
        conduite: 'Traitement :\nProchaine injection :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'addiction', nom: 'Addictions',
      champs: {
        motif: 'Addiction',
        histoire: 'Produits, quantités, mode de consommation :\nDernière consommation :\nSevrages antérieurs :\nRetentissement (santé, famille, travail, justice) :\nMotivation au changement :',
        examen_clinique: 'Présentation :\nSignes d’intoxication ou de sevrage :\nHumeur :',
        hypotheses: RISQUE,
        examens_demandes: 'Bilan hépatique :\nSérologies :',
        conduite: 'Objectif (réduction, arrêt) :\nTraitement de substitution ou de sevrage :\nOrientation :\nProchain rendez-vous :',
      },
    },
  ],
}
