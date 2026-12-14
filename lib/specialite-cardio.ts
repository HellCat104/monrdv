// BRANCHE CARDIOLOGIE (chantier du 14 déc. 2026, phase 2).
//
// Ce que le cardiologue cherche en ouvrant un dossier :
//
//   1. la tension, la fréquence, le LDL, le poids — et la FEVG ou l'INR quand
//      il y en a — en un coup d'œil ;
//   2. le TERRAIN : quels facteurs de risque, sous quel antithrombotique ;
//   3. les SCORES de la fibrillation atriale (CHA₂DS₂-VA, HAS-BLED), avec la
//      date du dernier calcul ;
//   4. ce qui est dû : l'INR mensuel sous AVK, la fonction rénale sous AOD.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas d'import de tracé ECG, de Holter ni d'échographe (aucune connexion aux
// appareils). Pas de SCORE2 : ses tables de risque sont calibrées par région
// européenne, et le Maroc n'en fait pas partie — un chiffre faux affiché avec
// assurance serait pire que pas de chiffre. L'ECG et l'échocardiographie
// faits au cabinet se décrivent dans la consultation (chaque trame en pose
// les questions — une seule trame se pose à la fois), et la
// FEVG se saisit comme un résultat, pour sa courbe.
//
// ── CHA₂DS₂-VA, ET NON CHA₂DS₂-VASc ────────────────────────────────────────
//
// Les recommandations ESC 2024 sur la fibrillation atriale ont retiré le sexe
// du score (le « Sc ») : il ne modifiait pas la décision une fois les autres
// facteurs comptés. Seuils : anticoagulation recommandée à partir de 2, à
// envisager à 1.
import type { ConfigSpecialite, ScoreSuivi } from '@/lib/specialites'

const PREFIXE_FA = 'En cas de fibrillation atriale : '

// Une seule trame se pose à la fois : les questions de l'ECG et de l'écho
// faits au cabinet sont donc DANS chaque trame clinique, pas à côté.
const ECG_ECHO = 'ECG — rythme et fréquence :\nConduction (PR, QRS, QTc) :\nRepolarisation :\nÉchocardiographie — FEVG :\nValves :\nPressions pulmonaires :\nConclusion :'

export const CHA2DS2_VA: ScoreSuivi = {
  cle: 'cha2ds2va',
  nom: 'CHA₂DS₂-VA',
  max: 8,
  reference: 'Risque thromboembolique de la fibrillation atriale — recommandations ESC 2024 (le sexe n’est plus compté).',
  items: [
    { cle: 'ic', label: 'Insuffisance cardiaque (ou FEVG ≤ 40 %)', points: 1 },
    { cle: 'hta', label: 'Hypertension artérielle', points: 1 },
    { cle: 'age', label: 'Âge', options: [{ label: 'Moins de 65 ans', points: 0 }, { label: '65 à 74 ans', points: 1 }, { label: '75 ans ou plus', points: 2 }] },
    { cle: 'diabete', label: 'Diabète', points: 1 },
    { cle: 'avc', label: 'AVC, AIT ou embolie artérielle', points: 2 },
    { cle: 'vasculaire', label: 'Maladie vasculaire (infarctus, artériopathie, plaque aortique)', points: 1 },
  ],
  lecture: (total) => PREFIXE_FA + (
    total >= 2 ? 'anticoagulation orale recommandée (ESC 2024, classe I).'
      : total === 1 ? 'anticoagulation orale à envisager (ESC 2024, classe IIa).'
        : 'risque thromboembolique faible.'),
  preremplir: ({ age, fiches }) => {
    const r: Record<string, string> = {}
    if (age != null) r.age = age >= 75 ? '2' : age >= 65 ? '1' : '0'
    const f = fiches?.facteurs
    if (f?.hta === 'Oui') r.hta = 'oui'
    if (f?.diabete === 'Oui') r.diabete = 'oui'
    return r
  },
}

export const HAS_BLED: ScoreSuivi = {
  cle: 'hasbled',
  nom: 'HAS-BLED',
  max: 9,
  reference: 'Risque hémorragique sous anticoagulant — Pisters et al., Chest 2010.',
  items: [
    { cle: 'hta', label: 'Hypertension non contrôlée (systolique > 160 mmHg)', points: 1 },
    { cle: 'rein', label: 'Fonction rénale anormale (dialyse, greffe, créatinine ≥ 200 µmol/L)', points: 1 },
    { cle: 'foie', label: 'Fonction hépatique anormale (cirrhose, bilirubine > 2 N, transaminases > 3 N)', points: 1 },
    { cle: 'avc', label: 'Antécédent d’AVC', points: 1 },
    { cle: 'saignement', label: 'Saignement (antécédent ou prédisposition)', points: 1 },
    { cle: 'inr', label: 'INR instable (sous AVK)', points: 1 },
    { cle: 'age', label: 'Âge > 65 ans', points: 1 },
    { cle: 'medicaments', label: 'Antiagrégant plaquettaire ou AINS', points: 1 },
    { cle: 'alcool', label: 'Alcool (8 verres ou plus par semaine)', points: 1 },
  ],
  lecture: (total) => total >= 3
    ? 'Risque hémorragique élevé : surveillance rapprochée et correction des facteurs modifiables.'
    : 'Risque hémorragique faible à modéré.',
  preremplir: ({ age }): Record<string, string> => (age != null && age > 65 ? { age: 'oui' } : {}),
}

export const CARDIO: ConfigSpecialite = {
  cle: 'cardio',
  nom: 'Cardiologie',
  // « cardiolog » et non « cardi » : un chirurgien cardiaque n'est pas de
  // cette branche.
  reconnait: /cardiolog/i,
  categoriesOrdonnance: ['Hypertension artérielle', 'Fibrillation atriale', 'Insuffisance cardiaque', 'Après un infarctus ou une angioplastie', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'systolic', label: 'Tension systolique', unit: 'mmHg', step: 1, decimales: 0, avec: 'diastolic' },
    { key: 'diastolic', label: 'Tension diastolique', unit: 'mmHg', step: 1, decimales: 0 },
    { key: 'heart_rate', label: 'Fréquence cardiaque', unit: 'bpm', step: 1, decimales: 0 },
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'ldl', label: 'LDL-cholestérol', unit: 'g/L', step: 0.01, decimales: 2 },
    { key: 'creatinine', label: 'Créatinine', unit: 'mg/L', step: 0.1, decimales: 1 },
    { key: 'inr', label: 'INR', unit: '', step: 0.1, decimales: 1 },
    { key: 'fevg', label: 'FEVG', unit: '%', step: 1, decimales: 0 },
  ],
  carte: ['systolic', 'heart_rate', 'ldl', 'weight'],
  carteSiMesure: ['fevg', 'inr'],
  scores: [CHA2DS2_VA, HAS_BLED],
  programmes: [
    {
      cle: 'avk',
      nom: 'Suivi sous AVK',
      aide: 'INR au moins une fois par mois.',
      echeances: [{ cle: 'inr', label: 'INR', mois: 1, source: 'mesure', indicateur: 'inr' }],
    },
    {
      cle: 'aod',
      nom: 'Suivi sous anticoagulant oral direct',
      aide: 'Fonction rénale (créatinine) au moins une fois par an.',
      echeances: [{ cle: 'creatinine', label: 'Créatinine', mois: 12, source: 'mesure', indicateur: 'creatinine' }],
    },
  ],
  fiches: [
    {
      cle: 'facteurs',
      titre: 'Facteurs de risque',
      champs: [
        { cle: 'hta', label: 'HTA', ouiNon: true },
        { cle: 'diabete', label: 'Diabète', ouiNon: true },
        { cle: 'dyslipidemie', label: 'Dyslipidémie', ouiNon: true },
        { cle: 'tabac', label: 'Tabac', choix: ['Tabac actif', 'Tabac sevré', 'Non-fumeur'] },
        { cle: 'heredite', label: 'Hérédité coronaire précoce', ouiNon: true },
        { cle: 'obesite', label: 'Obésité', ouiNon: true },
      ],
    },
    {
      cle: 'antithrombotique',
      titre: 'Traitement antithrombotique',
      champs: [
        { cle: 'type', label: 'Type', choix: ['AVK', 'AOD', 'Antiagrégant', 'Double antiagrégation'] },
        { cle: 'molecule', label: 'Molécule et dose', aide: 'Ex : apixaban 5 mg × 2/j' },
        { cle: 'duree', label: 'Durée prévue', aide: 'Ex : 12 mois après l’angioplastie' },
      ],
    },
  ],
  aideConsultation: 'Motif, examen, ECG, diagnostic, traitement',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire de la maladie', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 5 },
    { cle: 'hypotheses', label: 'ECG et échocardiographie au cabinet', lignes: 4, aide: 'Chaque trame en pose les questions' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'douleur', nom: 'Douleur thoracique',
      champs: {
        motif: 'Douleur thoracique',
        histoire: 'Début et circonstances :\nType de douleur :\nIrradiation :\nDurée :\nFacteurs déclenchants (effort, repos) :\nSignes associés :',
        examen_clinique: 'Tension artérielle (bras droit / bras gauche) :\nFréquence cardiaque :\nAuscultation cardiaque :\nAuscultation pulmonaire :\nPouls périphériques :',
        hypotheses: ECG_ECHO,
        examens_demandes: 'Troponine :\nÉpreuve d’effort :\nÉchocardiographie :\nCoroscanner :',
      },
    },
    {
      cle: 'hta', nom: 'Hypertension — bilan ou suivi',
      champs: {
        motif: 'Hypertension artérielle',
        histoire: 'Ancienneté :\nTraitement et observance :\nAutomesure ou MAPA :\nSymptômes :',
        examen_clinique: 'Tension artérielle (bras droit / bras gauche) :\nFréquence cardiaque :\nPoids et IMC :\nSouffles vasculaires :\nŒdèmes :',
        hypotheses: ECG_ECHO,
        examens_demandes: 'Créatinine et DFG :\nKaliémie :\nBilan lipidique :\nGlycémie à jeun :\nProtéinurie :',
        conduite: 'Objectif tensionnel :\nRègles hygiéno-diététiques :\nProchain contrôle :',
      },
    },
    {
      cle: 'fa', nom: 'Fibrillation atriale — suivi',
      champs: {
        motif: 'Suivi de fibrillation atriale',
        histoire: 'Type (paroxystique, persistante, permanente) :\nSymptômes :\nAnticoagulant et observance :\nSaignements :\nStratégie (rythme ou fréquence) :',
        examen_clinique: 'Fréquence cardiaque :\nRythme à l’auscultation :\nTension artérielle :\nSignes d’insuffisance cardiaque :',
        hypotheses: ECG_ECHO,
        examens_demandes: 'Créatinine :\nNFS :\nINR (sous AVK) :\nÉchocardiographie :',
      },
    },
    {
      cle: 'ic', nom: 'Insuffisance cardiaque — suivi',
      champs: {
        motif: 'Suivi d’insuffisance cardiaque',
        histoire: 'Dyspnée (stade NYHA) :\nOrthopnée :\nPrise de poids :\nTraitement et tolérance :\nHospitalisations :',
        examen_clinique: 'Poids :\nTension artérielle :\nFréquence cardiaque :\nCrépitants :\nTurgescence jugulaire :\nŒdèmes :',
        hypotheses: ECG_ECHO,
        examens_demandes: 'NT-proBNP :\nCréatinine et kaliémie :\nÉchocardiographie (FEVG) :',
      },
    },
    {
      cle: 'palpitations', nom: 'Palpitations ou malaise',
      champs: {
        motif: 'Palpitations ou malaise',
        histoire: 'Circonstances :\nDébut et fin (brutal, progressif) :\nDurée :\nPerte de connaissance :\nProdromes :\nTraumatisme :',
        examen_clinique: 'Tension artérielle couché / debout :\nFréquence cardiaque :\nAuscultation cardiaque :',
        hypotheses: ECG_ECHO,
        examens_demandes: 'Holter ECG :\nÉchocardiographie :\nBilan biologique :',
      },
    },
    {
      cle: 'preop', nom: 'Bilan préopératoire',
      champs: {
        motif: 'Bilan cardiologique préopératoire',
        histoire: 'Intervention prévue :\nCapacité fonctionnelle (2 étages sans s’arrêter) :\nDouleur thoracique ou dyspnée :\nAntécédents cardiovasculaires :\nTraitement antithrombotique :',
        examen_clinique: 'Tension artérielle :\nFréquence cardiaque :\nAuscultation cardiaque :\nSouffles vasculaires :',
        hypotheses: ECG_ECHO,
        conduite: 'Aptitude cardiologique :\nGestion des antithrombotiques :\nPrécautions :',
      },
    },
  ],
}
