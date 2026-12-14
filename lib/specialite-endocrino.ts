// BRANCHE ENDOCRINOLOGIE — DIABÉTOLOGIE (chantier du 14 déc. 2026, phase 1).
//
// L'endocrinologue marocain suit une FILE ACTIVE : des diabétiques, des
// thyroïdiens et des obèses revus tous les trois à six mois pendant des
// années. Ce qu'il cherche en ouvrant un dossier tient en trois questions :
//
//   1. l'équilibre bouge-t-il ? → HbA1c, poids, tension, LDL en un coup d'œil ;
//   2. qu'est-ce que j'ai laissé passer ? → les examens annuels du diabétique ;
//   3. sous quoi est-il ? → le schéma d'insuline en vigueur.
//
// C'est tout ce que montre la carte. Le reste (ordonnance, courrier, bilan)
// existe déjà dans le tronc.
//
// ── LES ÉCHÉANCES ───────────────────────────────────────────────────────────
//
// Les examens annuels du suivi d'un diabétique (fond d'œil, pieds, rein,
// lipides, ECG) et l'HbA1c trimestrielle sont ceux des recommandations
// courantes (HAS, ADA). Ils ne s'appliquent qu'aux patients pour lesquels le
// médecin ACTIVE le « suivi du diabète » : un thyroïdien n'a rien à voir avec
// un fond d'œil.
//
// ── LES TRAMES ──────────────────────────────────────────────────────────────
//
// Même règle que partout : des INTITULÉS suivis de « : », jamais une réponse.
import type { ConfigSpecialite } from '@/lib/specialites'

export const ENDOCRINO: ConfigSpecialite = {
  cle: 'endocrino',
  nom: 'Endocrinologie',
  reconnait: /endocrin|diab[ée]tolog/i,
  categoriesOrdonnance: ['Diabète de type 2', 'Insulinothérapie', 'Thyroïde', 'Obésité', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'hba1c', label: 'HbA1c', unit: '%', step: 0.1, decimales: 1 },
    { key: 'blood_glucose', label: 'Glycémie à jeun', unit: 'g/L', step: 0.01, decimales: 2 },
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'tour_taille', label: 'Tour de taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'systolic', label: 'Tension systolique', unit: 'mmHg', step: 1, decimales: 0, avec: 'diastolic' },
    { key: 'diastolic', label: 'Tension diastolique', unit: 'mmHg', step: 1, decimales: 0 },
    { key: 'ldl', label: 'LDL-cholestérol', unit: 'g/L', step: 0.01, decimales: 2 },
    { key: 'creatinine', label: 'Créatinine', unit: 'mg/L', step: 0.1, decimales: 1 },
    { key: 'tsh', label: 'TSH', unit: 'mUI/L', step: 0.01, decimales: 2 },
  ],
  carte: ['hba1c', 'weight', 'systolic', 'ldl'],
  carteSiMesure: ['tsh'],
  programmes: [
    {
      cle: 'diabete',
      nom: 'Suivi du diabète',
      aide: 'HbA1c tous les 3 mois ; fond d’œil, pieds, rein, lipides et ECG une fois par an.',
      echeances: [
        { cle: 'hba1c', label: 'HbA1c', mois: 3, source: 'mesure', indicateur: 'hba1c' },
        { cle: 'fond_oeil', label: 'Fond d’œil', mois: 12, source: 'examen' },
        { cle: 'pieds', label: 'Examen des pieds', mois: 12, source: 'examen' },
        { cle: 'microalbuminurie', label: 'Microalbuminurie', mois: 12, source: 'examen' },
        { cle: 'creatinine', label: 'Créatinine', mois: 12, source: 'mesure', indicateur: 'creatinine' },
        { cle: 'lipides', label: 'Bilan lipidique', mois: 12, source: 'mesure', indicateur: 'ldl' },
        { cle: 'ecg', label: 'ECG', mois: 12, source: 'examen' },
      ],
    },
  ],
  fiches: [
    {
      cle: 'insuline',
      titre: 'Insulinothérapie',
      champs: [
        { cle: 'schema', label: 'Schéma', choix: ['Basale', 'Basal-bolus', 'Prémélangée', 'Pompe'] },
        { cle: 'doses', label: 'Doses', aide: 'Ex : 18 UI le soir' },
        { cle: 'objectif', label: 'Objectif glycémique', aide: 'Ex : à jeun 0,80–1,20 g/L' },
      ],
    },
  ],
  aideConsultation: 'Motif, examen, équilibre, traitement',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et évolution depuis la dernière visite', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises de la dernière prise, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 5 },
    { cle: 'diagnostic', label: 'Diagnostic et équilibre', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir et éducation', lignes: 3 },
  ],
  trames: [
    {
      cle: 'dt2', nom: 'Diabète de type 2 — suivi',
      champs: {
        motif: 'Suivi de diabète de type 2',
        histoire: 'Ancienneté du diabète :\nTraitement actuel et observance :\nAutosurveillance glycémique :\nHypoglycémies :\nÉvénements depuis la dernière visite :',
        examen_clinique: 'Poids et IMC :\nTour de taille :\nTension artérielle :\nExamen des pieds (sensibilité, pouls, lésions) :\nPoints d’injection :',
        examens_demandes: 'HbA1c :\nGlycémie à jeun :\nCréatinine et DFG :\nMicroalbuminurie :\nBilan lipidique :',
        conduite: 'Objectif d’HbA1c :\nAlimentation :\nActivité physique :\nAutosurveillance :\nProchain contrôle :',
      },
    },
    {
      cle: 'insuline', nom: 'Insulinothérapie — mise en route ou ajustement',
      champs: {
        motif: 'Insulinothérapie',
        histoire: 'Schéma actuel :\nDoses actuelles :\nGlycémies capillaires (à jeun, post-prandiales) :\nHypoglycémies (fréquence, circonstances) :\nTechnique d’injection :',
        examen_clinique: 'Poids :\nPoints d’injection (lipodystrophies) :',
        traitement: 'Schéma retenu :\nDoses :\nRègle de titration :',
        conduite: 'Objectif glycémique :\nConduite en cas d’hypoglycémie :\nResucrage :\nProchain contrôle :',
      },
    },
    {
      cle: 'hypothyroidie', nom: 'Hypothyroïdie — suivi',
      champs: {
        motif: 'Suivi d’hypothyroïdie',
        histoire: 'Étiologie :\nTraitement et posologie :\nPrise (horaire, à jeun) :\nSymptômes :',
        examen_clinique: 'Poids :\nFréquence cardiaque :\nPalpation thyroïdienne :',
        examens_demandes: 'TSH :\nT4 libre :',
        conduite: 'Posologie retenue :\nProchain contrôle :',
      },
    },
    {
      cle: 'nodule', nom: 'Nodule thyroïdien',
      champs: {
        motif: 'Nodule thyroïdien',
        histoire: 'Circonstances de découverte :\nSignes compressifs :\nAntécédents d’irradiation cervicale :\nAntécédents familiaux thyroïdiens :',
        examen_clinique: 'Palpation thyroïdienne :\nAdénopathies cervicales :',
        examens_demandes: 'TSH :\nÉchographie thyroïdienne (taille, classification) :\nCytoponction :',
        conduite: 'Décision :\nProchain contrôle :',
      },
    },
    {
      cle: 'obesite', nom: 'Obésité — première consultation',
      champs: {
        motif: 'Prise en charge d’un surpoids ou d’une obésité',
        histoire: 'Histoire pondérale :\nRégimes antérieurs :\nHabitudes alimentaires :\nActivité physique :\nSommeil :\nRetentissement :',
        examen_clinique: 'Poids :\nTaille et IMC :\nTour de taille :\nTension artérielle :\nSignes d’hypercorticisme ou d’hypothyroïdie :',
        examens_demandes: 'Glycémie à jeun :\nBilan lipidique :\nTSH :\nBilan hépatique :',
        conduite: 'Objectif fixé avec le patient :\nAlimentation :\nActivité physique :\nOrientation (diététicien, psychologue) :\nProchain contrôle :',
      },
    },
  ],
}
