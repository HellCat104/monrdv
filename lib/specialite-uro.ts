// BRANCHE UROLOGIE (chantier du 14 déc. 2026, phase 8).
//
// Ce que l'urologue cherche en ouvrant un dossier :
//
//   1. le PSA et sa cinétique, le débit urinaire (Qmax) et le résidu
//      post-mictionnel ; le volume prostatique et la créatinine s'ils sont
//      mesurés ;
//   2. la gêne urinaire chiffrée (IPSS) ; la fonction érectile (IIEF-5) ;
//   3. une sonde double J en place — et surtout LA DATE À LAQUELLE ELLE DOIT
//      ÊTRE RETIRÉE : une sonde oubliée est un accident grave et classique ;
//   4. un cancer de la prostate : grade, traitement, depuis quand ;
//   5. ce qui est dû : PSA, IPSS, débitmétrie, imagerie d'une lithiase.
//
// ── LES QUESTIONNAIRES ──────────────────────────────────────────────────────
//
// IPSS (I-PSS, dérivé de l'AUA Symptom Index, Barry et al., 1992) : libre
// d'usage ; la question de qualité de vie n'entre pas dans le total et n'est
// pas reprise. IIEF-5 (Rosen et al., 1999) : protégé — licence à vérifier
// avant mise en service, comme convenu pour l'ACT, le CAT et l'Epworth.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas de calcul de risque de cancer (nomogrammes), pas de courbe de
// débitmétrie importée, pas de calendrier mictionnel à remplir à l'écran.
import type { ConfigSpecialite, ScoreSuivi } from '@/lib/specialites'
import { ficheIntervention, PROGRAMME_POSTOP } from '@/lib/chirurgie'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const texte = (v: unknown) => String(v ?? '').trim()

/** « depuis le 03/02/2026 (10 mois) » — rien si la date manque ou est future. */
function depuis(d: unknown, aujourdhui: string, prefixe = 'depuis le'): string {
  if (!estDate(d) || d > aujourdhui) return ''
  const mois = Math.floor(joursEntre(d, aujourdhui) / 30.4375)
  return `${prefixe} ${jjmmaaaa(d)}${mois >= 1 ? ` (${mois} mois)` : ''}`
}

// ── IPSS ────────────────────────────────────────────────────────────────────

const FREQUENCE = ['Jamais', 'Moins d’1 fois sur 5', 'Moins d’1 fois sur 2', 'Environ 1 fois sur 2', 'Plus d’1 fois sur 2', 'Presque toujours']
const echelle = (libelles: string[]) => libelles.map((label, points) => ({ label, points }))

export const IPSS: ScoreSuivi = {
  cle: 'ipss',
  nom: 'IPSS — symptômes urinaires',
  programme: 'hbp',
  max: 35,
  reference: 'Score international des symptômes prostatiques (I-PSS, d’après Barry et al., 1992) — sur le dernier mois. Léger 0–7, modéré 8–19, sévère 20–35.',
  items: [
    { cle: 'vidange', label: 'Sensation de vessie mal vidée après avoir uriné', options: echelle(FREQUENCE) },
    { cle: 'frequence', label: 'Besoin d’uriner à nouveau moins de 2 heures après', options: echelle(FREQUENCE) },
    { cle: 'intermittence', label: 'Jet qui s’arrête et repart plusieurs fois', options: echelle(FREQUENCE) },
    { cle: 'urgence', label: 'Difficulté à se retenir d’uriner', options: echelle(FREQUENCE) },
    { cle: 'jet', label: 'Jet faible', options: echelle(FREQUENCE) },
    { cle: 'poussee', label: 'Besoin de pousser pour commencer à uriner', options: echelle(FREQUENCE) },
    { cle: 'nycturie', label: 'Levers la nuit pour uriner', options: echelle(['Aucun', '1 fois', '2 fois', '3 fois', '4 fois', '5 fois ou plus']) },
  ],
  lecture: (t) => t >= 20 ? 'Symptômes sévères (20 à 35).' : t >= 8 ? 'Symptômes modérés (8 à 19).' : 'Symptômes légers (0 à 7).',
}

// ── IIEF-5 ──────────────────────────────────────────────────────────────────

const SANS_RAPPORT = { label: 'Pas de rapport', points: 0 }

export const IIEF5: ScoreSuivi = {
  cle: 'iief5',
  nom: 'IIEF-5 — fonction érectile',
  programme: 'erection',
  max: 25,
  reference: 'IIEF-5 (Rosen et al., 1999) — sur les 6 derniers mois. Licence à vérifier avant mise en service.',
  items: [
    { cle: 'confiance', label: 'Confiance dans la capacité à avoir et garder une érection', options: echelle(['', 'Très faible', 'Faible', 'Moyenne', 'Bonne', 'Très bonne']).slice(1) },
    { cle: 'rigidite', label: 'Érection assez rigide pour la pénétration', options: [SANS_RAPPORT, ...echelle(['', 'Presque jamais', 'Quelquefois', 'Une fois sur deux', 'La plupart du temps', 'Presque toujours']).slice(1)] },
    { cle: 'maintien', label: 'Érection maintenue après la pénétration', options: [SANS_RAPPORT, ...echelle(['', 'Presque jamais', 'Quelquefois', 'Une fois sur deux', 'La plupart du temps', 'Presque toujours']).slice(1)] },
    { cle: 'difficulte', label: 'Difficulté à garder l’érection jusqu’à la fin du rapport', options: [SANS_RAPPORT, ...echelle(['', 'Extrêmement difficile', 'Très difficile', 'Difficile', 'Un peu difficile', 'Pas difficile']).slice(1)] },
    { cle: 'satisfaction', label: 'Rapports satisfaisants', options: [SANS_RAPPORT, ...echelle(['', 'Presque jamais', 'Quelquefois', 'Une fois sur deux', 'La plupart du temps', 'Presque toujours']).slice(1)] },
  ],
  lecture: (t) => t >= 22 ? 'Pas de dysfonction érectile (22 à 25).'
    : t >= 17 ? 'Dysfonction légère (17 à 21).'
      : t >= 12 ? 'Dysfonction légère à modérée (12 à 16).'
        : t >= 8 ? 'Dysfonction modérée (8 à 11).'
          : 'Dysfonction sévère (7 ou moins).',
}

// ── La configuration ────────────────────────────────────────────────────────

export const UROLOGIE: ConfigSpecialite = {
  cle: 'uro',
  nom: 'Urologie',
  // En début de mot : « Neurologue » contient « urolog ».
  reconnait: /\burolog/i,
  categoriesOrdonnance: ['Hypertrophie de la prostate', 'Colique néphrétique', 'Infection urinaire', 'Après une intervention', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'psa', label: 'PSA total', unit: 'ng/mL', step: 0.01, decimales: 2 },
    { key: 'qmax', label: 'Débit maximal (Qmax)', unit: 'mL/s', step: 0.1, decimales: 1 },
    { key: 'rpm', label: 'Résidu post-mictionnel', unit: 'mL', step: 1, decimales: 0 },
    { key: 'volume_prostate', label: 'Volume prostatique', unit: 'mL', step: 1, decimales: 0 },
    { key: 'creatinine', label: 'Créatinine', unit: 'mg/L', step: 0.1, decimales: 1 },
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
  ],
  carte: ['psa', 'qmax', 'rpm'],
  carteSiMesure: ['volume_prostate', 'creatinine'],
  scores: [IPSS, IIEF5],
  fiches: [
    {
      cle: 'sonde',
      titre: 'Sonde double J',
      facultative: true,
      dansConsultation: true,
      libelleArret: 'Sonde retirée',
      alerte: (d, aujourdhui) => estDate(d.retrait) && d.retrait < aujourdhui,
      champs: [
        { cle: 'cote', label: 'Côté', choix: ['Droite', 'Gauche', 'Les deux'] },
        { cle: 'pose', label: 'Posée le', date: true },
        { cle: 'retrait', label: 'À retirer avant le', date: true, futur: true },
      ],
      resumer: (d, aujourdhui) => {
        const cote = texte(d.cote)
        const ou = cote === 'Les deux' ? 'des deux côtés' : cote ? `à ${cote.toLowerCase()}` : ''
        const tete = [['En place', ou].filter(Boolean).join(' '), depuis(d.pose, aujourdhui, 'posée le')].filter(Boolean).join(' · ')
        if (!estDate(d.retrait)) return `${tete} · date de retrait à fixer`
        if (d.retrait < aujourdhui) return `${tete} · RETRAIT DÉPASSÉ : prévu avant le ${jjmmaaaa(d.retrait)}`
        const reste = joursEntre(aujourdhui, d.retrait)
        return `${tete} · à retirer avant le ${jjmmaaaa(d.retrait)}${reste <= 14 ? ` (dans ${reste} jour${reste > 1 ? 's' : ''})` : ''}`
      },
    },
    {
      cle: 'prostate',
      titre: 'Cancer de la prostate',
      facultative: true,
      dansConsultation: true,
      champs: [
        { cle: 'isup', label: 'Grade ISUP', choix: ['1', '2', '3', '4', '5'] },
        { cle: 'stade', label: 'Stade', aide: 'Ex : cT2a N0 M0' },
        { cle: 'traitement', label: 'Prise en charge', choix: ['Surveillance active', 'Prostatectomie', 'Radiothérapie', 'Hormonothérapie'] },
        { cle: 'depuis', label: 'Depuis le', date: true },
      ],
      resumer: (d, aujourdhui) => [
        texte(d.isup) && `ISUP ${texte(d.isup)}`, texte(d.stade), texte(d.traitement), depuis(d.depuis, aujourdhui),
      ].filter(Boolean).join(' · '),
    },
    {
      cle: 'lithiase',
      titre: 'Lithiase urinaire',
      facultative: true,
      champs: [
        { cle: 'siege', label: 'Siège et côté', aide: 'Ex : rein gauche, calice inférieur' },
        { cle: 'taille', label: 'Taille (mm)', aide: 'Ex : 8' },
        { cle: 'nature', label: 'Nature (analyse)', aide: 'Ex : oxalate de calcium' },
      ],
      resumer: (d) => [texte(d.siege), texte(d.taille) && `${texte(d.taille)} mm`, texte(d.nature)].filter(Boolean).join(' · '),
    },
    ficheIntervention('résection de prostate, urétéroscopie gauche'),
  ],
  programmes: [
    {
      cle: 'hbp',
      nom: 'Suivi de l’hypertrophie de prostate',
      aide: 'IPSS tous les 6 mois ; PSA, débitmétrie et résidu une fois par an.',
      echeances: [
        { cle: 'ipss', label: 'IPSS', mois: 6, source: 'score', score: 'ipss' },
        { cle: 'psa', label: 'PSA', mois: 12, source: 'mesure', indicateur: 'psa' },
        { cle: 'debitmetrie', label: 'Débitmétrie', mois: 12, source: 'mesure', indicateur: 'qmax' },
      ],
    },
    {
      cle: 'cancer',
      nom: 'Suivi du cancer de la prostate',
      aide: 'PSA tous les 6 mois ; IRM prostatique une fois par an en surveillance active.',
      echeances: [
        { cle: 'psa', label: 'PSA', mois: 6, source: 'mesure', indicateur: 'psa' },
        { cle: 'irm', label: 'IRM prostatique', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'lithiase',
      nom: 'Suivi de la lithiase',
      aide: 'Imagerie et créatinine une fois par an.',
      echeances: [
        { cle: 'imagerie', label: 'Échographie ou scanner', mois: 12, source: 'examen' },
        { cle: 'creatinine', label: 'Créatinine', mois: 12, source: 'mesure', indicateur: 'creatinine' },
      ],
    },
    {
      cle: 'erection',
      nom: 'Suivi de la dysfonction érectile',
      aide: 'IIEF-5 tous les 6 mois.',
      echeances: [
        { cle: 'iief5', label: 'IIEF-5', mois: 6, source: 'score', score: 'iief5' },
      ],
    },
    PROGRAMME_POSTOP,
  ],
  aideConsultation: 'Motif, examen, échographie, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et symptômes', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 5 },
    { cle: 'hypotheses', label: 'Échographie et examens au cabinet', lignes: 3, aide: 'Échographie, débitmétrie, résidu, bandelette' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'mictions', nom: 'Troubles urinaires (prostate)',
      champs: {
        motif: 'Troubles urinaires du bas appareil',
        histoire: 'Dysurie, jet faible :\nPollakiurie diurne :\nNycturie :\nUrgenturies, fuites :\nRétention antérieure :\nHématurie :\nTraitement en cours :',
        examen_clinique: 'Globe vésical :\nToucher rectal (volume, consistance, nodule) :\nOrganes génitaux externes :',
        hypotheses: 'Échographie (volume prostatique, résidu, haut appareil) :\nDébitmétrie (Qmax) :\nBandelette urinaire :',
        conduite: 'Traitement médical :\nIndication chirurgicale :\nProchain contrôle :',
      },
    },
    {
      cle: 'psa', nom: 'PSA élevé, dépistage',
      champs: {
        motif: 'PSA élevé',
        histoire: 'PSA antérieurs :\nAntécédents familiaux de cancer de la prostate :\nSymptômes urinaires :\nInfection urinaire récente :\nTraitement par inhibiteur de la 5-alpha-réductase :',
        examen_clinique: 'Toucher rectal (volume, consistance, nodule) :',
        hypotheses: 'Échographie (volume prostatique) :\nDensité du PSA :',
        examens_demandes: 'IRM prostatique multiparamétrique :\nBiopsies prostatiques :',
        conduite: 'Information du patient :\nContrôle du PSA :',
      },
    },
    {
      cle: 'lithiase', nom: 'Colique néphrétique, lithiase',
      champs: {
        motif: 'Colique néphrétique',
        histoire: 'Côté :\nDébut :\nIrradiation :\nFièvre, frissons :\nHématurie :\nÉpisodes antérieurs :\nRein unique, grossesse :',
        examen_clinique: 'Température :\nFosses lombaires :\nAbdomen :',
        hypotheses: 'Échographie (dilatation, calcul) :\nBandelette urinaire :',
        examens_demandes: 'Scanner sans injection :\nCréatinine, ECBU :\nAnalyse du calcul :',
        conduite: 'Antalgiques :\nTamisage des urines :\nSignes de gravité devant faire consulter en urgence :\nIndication de drainage ou de traitement :',
      },
    },
    {
      cle: 'hematurie', nom: 'Hématurie',
      champs: {
        motif: 'Hématurie',
        histoire: 'Initiale, terminale ou totale :\nCaillots :\nDouleurs :\nTroubles mictionnels :\nTabac, exposition professionnelle :\nAnticoagulants :',
        examen_clinique: 'Fosses lombaires :\nToucher rectal :\nOrganes génitaux externes :',
        hypotheses: 'Échographie (vessie, reins) :\nBandelette urinaire :',
        examens_demandes: 'ECBU, cytologie urinaire :\nUroscanner :\nCystoscopie :',
        conduite: 'Résultats à revoir :\nProchain contrôle :',
      },
    },
    {
      cle: 'infection', nom: 'Infection urinaire, prostatite',
      champs: {
        motif: 'Infection urinaire',
        histoire: 'Brûlures mictionnelles, pollakiurie :\nFièvre, frissons :\nDouleurs lombaires ou périnéales :\nÉpisodes antérieurs :\nSonde, geste urologique récent :',
        examen_clinique: 'Température :\nFosses lombaires :\nToucher rectal (prostate douloureuse) :',
        hypotheses: 'Bandelette urinaire :\nÉchographie (résidu, abcès) :',
        examens_demandes: 'ECBU :\nCréatinine, CRP :',
        conduite: 'Antibiothérapie et durée :\nECBU de contrôle :\nBilan des récidives :',
      },
    },
    {
      cle: 'erection', nom: 'Dysfonction érectile',
      champs: {
        motif: 'Dysfonction érectile',
        histoire: 'Depuis :\nÉrections matinales :\nLibido :\nÉjaculation :\nFacteurs de risque (diabète, tabac, HTA, cholestérol) :\nMédicaments :\nRetentissement dans le couple :',
        examen_clinique: 'Tension artérielle :\nOrganes génitaux externes :\nCaractères sexuels secondaires :\nToucher rectal :',
        examens_demandes: 'Glycémie, bilan lipidique :\nTestostérone totale (le matin) :',
        conduite: 'Traitement :\nHygiène de vie :\nAvis cardiologique avant traitement :\nProchain contrôle :',
      },
    },
  ],
}
