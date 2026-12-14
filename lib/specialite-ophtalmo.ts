// BRANCHE OPHTALMOLOGIE (chantier du 14 déc. 2026, phase 6).
//
// Ce que l'ophtalmologiste cherche en ouvrant un dossier — et toujours ŒIL
// PAR ŒIL, droit puis gauche, comme il l'écrit :
//
//   1. l'acuité visuelle corrigée (échelle de Monoyer, en dixièmes) ;
//   2. la pression intra-oculaire ;
//   3. la correction optique en cours (sphère, cylindre, axe, addition) ;
//   4. le traitement en cours (collyres) et sa cible de pression ;
//   5. une cataracte opérée : à quel jour post-opératoire on en est, et les
//      contrôles du lendemain, de la première semaine, du premier mois ;
//   6. ce qui est dû : champ visuel et OCT d'un glaucome, fond d'œil d'un
//      diabétique, OCT d'une DMLA, réfraction d'un enfant.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas de connexion aux appareils (réfractomètre, OCT, champ visuel) ni
// d'import d'images ; pas de schéma du fond d'œil à dessiner. Le médecin
// note la conclusion de l'examen, comme sur son compte rendu.
import type { ConfigSpecialite } from '@/lib/specialites'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const texte = (v: unknown) => String(v ?? '').trim()

/** « J13 » le treizième jour après l'opération (J0 = le jour même). */
export function jourPostOperatoire(operation: unknown, aujourdhui: string): number | null {
  if (!estDate(operation) || operation > aujourdhui) return null
  return joursEntre(operation, aujourdhui)
}

/** Le jour où le suivi post-opératoire est considéré comme terminé. */
const FIN_SUIVI_POSTOP = 90

// L'examen ophtalmologique, œil par œil — repris dans chaque trame (une
// seule trame se pose à la fois : chacune doit se suffire).
// « (OD / OG) : » — le médecin écrit « 8/10 / 6/10 », comme sur papier ; une
// ligne laissée vide disparaît du compte rendu.
const EXAMEN = [
  'AV sans correction (OD / OG) :',
  'AV avec correction (OD / OG) :',
  'Réfraction (OD / OG) :',
  'PIO (OD / OG) :',
  'Segment antérieur (OD / OG) :',
  'Fond d’œil (OD / OG) :',
].join('\n')

export const OPHTALMO: ConfigSpecialite = {
  cle: 'ophtalmo',
  nom: 'Ophtalmologie',
  reconnait: /ophtalm/i,
  categoriesOrdonnance: ['Glaucome', 'Après une cataracte', 'Conjonctivite et œil rouge', 'Sécheresse oculaire', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'av_od', label: 'AV corrigée OD', unit: '/10', step: 0.5, decimales: 1, avec: 'av_og', titreCouple: 'Acuité visuelle corrigée', cotes: ['OD', 'OG'] },
    { key: 'av_og', label: 'AV corrigée OG', unit: '/10', step: 0.5, decimales: 1 },
    { key: 'pio_od', label: 'PIO OD', unit: 'mmHg', step: 1, decimales: 0, avec: 'pio_og', titreCouple: 'Pression intra-oculaire', cotes: ['OD', 'OG'] },
    { key: 'pio_og', label: 'PIO OG', unit: 'mmHg', step: 1, decimales: 0 },
    { key: 'cd_od', label: 'Excavation (C/D) OD', unit: '', step: 0.1, decimales: 1, avec: 'cd_og', titreCouple: 'Excavation papillaire (C/D)', cotes: ['OD', 'OG'] },
    { key: 'cd_og', label: 'Excavation (C/D) OG', unit: '', step: 0.1, decimales: 1 },
    { key: 'pachy_od', label: 'Pachymétrie OD', unit: 'µm', step: 1, decimales: 0, avec: 'pachy_og', titreCouple: 'Pachymétrie', cotes: ['OD', 'OG'] },
    { key: 'pachy_og', label: 'Pachymétrie OG', unit: 'µm', step: 1, decimales: 0 },
  ],
  carte: ['av_od', 'pio_od'],
  carteSiMesure: ['cd_od', 'pachy_od'],
  fiches: [
    {
      cle: 'correction',
      titre: 'Correction optique',
      dansConsultation: true,
      // L'ordonnance de lunettes s'imprime de cette fiche (compléments
      // GestiCab, 15 déc. 2026) : la correction n'est saisie qu'une fois.
      document: { libelle: 'Imprimer l’ordonnance de lunettes', chemin: '/specialite/lunettes' },
      champs: [
        { cle: 'od', label: 'OD', aide: 'Sphère (cylindre à axe°) — ex : −1,25 (−0,50 à 90°)' },
        { cle: 'og', label: 'OG', aide: 'Ex : −1,00' },
        { cle: 'addition', label: 'Addition', aide: 'Ex : +2,00' },
        { cle: 'type', label: 'Port', choix: ['Lunettes', 'Lentilles', 'Lunettes et lentilles'] },
        { cle: 'verres', label: 'Verres', choix: ['Vision de loin', 'Vision de près', 'Progressifs', 'Double foyer'] },
        { cle: 'ecart', label: 'Écart pupillaire (mm)', aide: 'Ex : 62' },
        { cle: 'remarques', label: 'Remarques pour l’opticien', aide: 'Ex : antireflet, verres amincis' },
      ],
      resumer: (d) => {
        const yeux = [texte(d.od) && `OD ${texte(d.od)}`, texte(d.og) && `OG ${texte(d.og)}`].filter(Boolean).join(', ')
        return [yeux, texte(d.addition) && `addition ${texte(d.addition)}`, texte(d.type), texte(d.verres).toLowerCase()].filter(Boolean).join(' · ')
      },
    },
    {
      cle: 'collyres',
      titre: 'Traitement en cours',
      facultative: true,
      dansConsultation: true,
      champs: [
        { cle: 'traitement', label: 'Collyres et posologie', aide: 'Ex : latanoprost 1 goutte le soir ODG' },
        { cle: 'cible', label: 'PIO cible (mmHg)', aide: 'Ex : 18' },
      ],
      resumer: (d) => [texte(d.traitement), texte(d.cible) && `PIO cible ≤ ${texte(d.cible)} mmHg`].filter(Boolean).join(' · '),
    },
    {
      cle: 'cataracte',
      titre: 'Cataracte opérée',
      facultative: true,
      dansConsultation: true,
      libelleArret: 'Suivi post-opératoire terminé',
      champs: [
        { cle: 'oeil', label: 'Œil', choix: ['OD', 'OG'] },
        { cle: 'operation', label: 'Opéré le', date: true },
        { cle: 'implant', label: 'Implant', aide: 'Ex : monofocal 21,5 D dans le sac' },
      ],
      resumer: (d, aujourdhui) => {
        const oeil = texte(d.oeil)
        const j = jourPostOperatoire(d.operation, aujourdhui)
        const quand = estDate(d.operation) ? `opéré le ${jjmmaaaa(d.operation)}` : 'date d’opération à préciser'
        const tete = [oeil, quand].filter(Boolean).join(' ')
        if (j != null && j > FIN_SUIVI_POSTOP) return `${tete} — plus de 3 mois : suivi terminé ? Mettez la fiche à jour.`
        return [j != null ? `${tete} (J${j})` : tete, texte(d.implant)].filter(Boolean).join(' · ')
      },
    },
  ],
  programmes: [
    {
      cle: 'glaucome',
      nom: 'Suivi du glaucome',
      aide: 'PIO tous les 4 mois ; champ visuel et OCT des fibres optiques une fois par an.',
      echeances: [
        { cle: 'pio', label: 'PIO', mois: 4, source: 'mesure', indicateur: 'pio_od' },
        { cle: 'champ_visuel', label: 'Champ visuel', mois: 12, source: 'examen' },
        { cle: 'oct_rnfl', label: 'OCT des fibres optiques', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'diabete',
      nom: 'Dépistage de la rétinopathie diabétique',
      aide: 'Fond d’œil ou rétinographie une fois par an.',
      echeances: [
        { cle: 'fond_oeil', label: 'Fond d’œil ou rétinographie', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'dmla',
      nom: 'Suivi de DMLA',
      aide: 'Acuité et OCT maculaire tous les 2 mois — à rapprocher selon le rythme des injections.',
      echeances: [
        { cle: 'av', label: 'Acuité visuelle', mois: 2, source: 'mesure', indicateur: 'av_od' },
        { cle: 'oct_macula', label: 'OCT maculaire', mois: 2, source: 'examen' },
      ],
    },
    {
      cle: 'enfant',
      nom: 'Suivi de l’enfant (amblyopie, myopie)',
      aide: 'Acuité tous les 6 mois ; réfraction sous cycloplégie une fois par an.',
      echeances: [
        { cle: 'av', label: 'Acuité visuelle', mois: 6, source: 'mesure', indicateur: 'av_od' },
        { cle: 'cycloplegie', label: 'Réfraction sous cycloplégie', mois: 12, source: 'examen' },
      ],
    },
    {
      cle: 'postop',
      nom: 'Suivi après cataracte',
      aide: 'Les contrôles se placent d’eux-mêmes à partir de la date d’opération.',
      echeances: [],
      ancre: { fiche: 'cataracte', champ: 'operation' },
      jalons: [
        { cle: 'j1', label: 'Contrôle du lendemain', debut: 1, fin: 2, unite: 'jours', aide: 'AV, PIO, chambre antérieure, cornée' },
        { cle: 'j8', label: 'Contrôle de la première semaine', debut: 6, fin: 10, unite: 'jours' },
        { cle: 'm1', label: 'Contrôle à un mois et prescription des lunettes', debut: 28, fin: 45, unite: 'jours', aide: 'Réfraction finale' },
      ],
    },
  ],
  aideConsultation: 'Motif, examen œil par œil, examens au cabinet, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et symptômes', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen ophtalmologique', lignes: 6 },
    { cle: 'hypotheses', label: 'Examens au cabinet', lignes: 3, aide: 'OCT, champ visuel, rétinographie, topographie : conclusion' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'bav', nom: 'Baisse de vision',
      champs: {
        motif: 'Baisse d’acuité visuelle',
        histoire: 'Œil :\nBrutale ou progressive, depuis :\nDe loin, de près :\nDouleur, rougeur :\nMétamorphopsies :\nDiabète, HTA :',
        examen_clinique: EXAMEN,
        hypotheses: 'OCT maculaire :',
      },
    },
    {
      cle: 'refraction', nom: 'Contrôle de la vue (adulte ou enfant)',
      champs: {
        motif: 'Contrôle de la vue',
        histoire: 'Gêne de loin, de près :\nCéphalées, fatigue visuelle :\nÉcrans, conduite :\nCorrection actuelle et ancienneté :\nEnfant — strabisme, plissement des yeux, résultats scolaires :\nAntécédents familiaux (strabisme, forte myopie) :',
        examen_clinique: EXAMEN + '\nRéfraction sous cycloplégie (OD / OG) :\nOculomotricité, test de l’écran :',
        conduite: 'Prescription de lunettes :\nLentilles :\nOcclusion (œil, heures par jour) :\nProchain contrôle :',
      },
    },
    {
      cle: 'oeil_rouge', nom: 'Œil rouge',
      champs: {
        motif: 'Œil rouge',
        histoire: 'Œil :\nDébut :\nDouleur :\nBaisse de vision :\nSécrétions, prurit :\nPhotophobie :\nLentilles :\nTraumatisme, corps étranger :',
        examen_clinique: EXAMEN + '\nTest à la fluorescéine :',
        conduite: 'Traitement :\nSignes devant faire reconsulter :\nContrôle :',
      },
    },
    {
      cle: 'glaucome', nom: 'Glaucome — suivi',
      champs: {
        motif: 'Suivi de glaucome',
        histoire: 'Observance et tolérance des collyres :\nGêne visuelle :\nAntécédents familiaux :',
        examen_clinique: EXAMEN + '\nGonioscopie :\nPapille, C/D (OD / OG) :',
        hypotheses: 'Champ visuel :\nOCT des fibres optiques :\nPachymétrie :',
        conduite: 'PIO cible :\nTraitement :\nProchain contrôle :',
      },
    },
    {
      cle: 'diabete', nom: 'Rétinopathie diabétique',
      champs: {
        motif: 'Bilan de rétinopathie diabétique',
        histoire: 'Diabète (type, ancienneté) :\nDernière HbA1c :\nTension artérielle :\nGêne visuelle :',
        examen_clinique: EXAMEN,
        hypotheses: 'Rétinographie :\nOCT maculaire (œdème) :',
        diagnostic: 'Stade de rétinopathie (OD / OG) :\nŒdème maculaire (OD / OG) :',
        conduite: 'Laser, injections :\nCourrier au médecin traitant :\nProchain contrôle :',
      },
    },
    {
      cle: 'cataracte', nom: 'Cataracte — avant et après',
      champs: {
        motif: 'Cataracte',
        histoire: 'Gêne (lecture, conduite, éblouissement) :\nŒil à opérer :\nAnticoagulants :\nCe jour : avant l’opération ou contrôle post-opératoire (J…) :\nDouleur, baisse de vision depuis l’opération :',
        examen_clinique: EXAMEN,
        hypotheses: 'Biométrie, calcul d’implant :',
        conduite: 'Date d’intervention :\nCollyres post-opératoires :\nProchain contrôle :',
      },
    },
  ],
}
