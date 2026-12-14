// BRANCHE ORL (chantier du 14 déc. 2026, phase 7).
//
// Ce que l'ORL cherche en ouvrant un dossier :
//
//   1. l'audition, OREILLE PAR OREILLE : la perte auditive moyenne de
//      l'audiogramme tonal, droite et gauche sur la même tuile ;
//   2. l'appareillage auditif (côté, depuis quand) ;
//   3. les aérateurs transtympaniques d'un enfant : posés quand, de quel
//      côté, et les contrôles qui en découlent ;
//   4. le ronflement et l'apnée : somnolence (Epworth), index d'apnées ;
//   5. ce qui est dû : audiogramme annuel d'un appareillé, contrôle d'une
//      otite séromuqueuse.
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas de saisie de l'audiogramme fréquence par fréquence (l'audiomètre
// l'imprime ; le médecin reporte la moyenne et la conclusion), pas d'images
// de nasofibroscopie. Pas de SNOT-22 ni de THI : questionnaires protégés,
// sans version française validée libre — à ajouter si les licences suivent.
import type { ConfigSpecialite, ScoreSuivi } from '@/lib/specialites'
import { ficheIntervention, PROGRAMME_POSTOP } from '@/lib/chirurgie'
import { EPWORTH } from '@/lib/specialite-pneumo'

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

/** La même échelle d'Epworth que la pneumologie, rattachée ici au suivi du
 *  ronflement (un seul texte, une seule licence à vérifier). */
export const EPWORTH_ORL: ScoreSuivi = { ...EPWORTH, programme: 'ronflement' }

const EXAMEN = [
  'Otoscopie (OD / OG) :',
  'Rhinoscopie, fosses nasales :',
  'Oropharynx :',
  'Cou, adénopathies :',
].join('\n')

export const ORL: ConfigSpecialite = {
  cle: 'orl',
  nom: 'ORL',
  // « ORL » en mot entier (pas « Orléans »), ou l'oto-rhino-laryngologie.
  reconnait: /\bORL\b|oto-?rhino/i,
  categoriesOrdonnance: ['Otite', 'Sinusite et rhinite', 'Angine', 'Après une intervention', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'perte_od', label: 'Perte auditive OD', unit: 'dB', step: 1, decimales: 0, avec: 'perte_og', titreCouple: 'Perte auditive moyenne', cotes: ['OD', 'OG'] },
    { key: 'perte_og', label: 'Perte auditive OG', unit: 'dB', step: 1, decimales: 0 },
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'iah', label: 'Index d’apnées-hypopnées', unit: '/h', step: 1, decimales: 0 },
  ],
  carte: ['perte_od', 'weight'],
  audiogramme: true,
  carteSiMesure: ['iah'],
  scores: [EPWORTH_ORL],
  fiches: [
    {
      cle: 'appareillage',
      titre: 'Appareillage auditif',
      facultative: true,
      dansConsultation: true,
      libelleArret: 'Appareillage arrêté',
      champs: [
        { cle: 'cote', label: 'Côté', choix: ['Droite', 'Gauche', 'Les deux'] },
        { cle: 'type', label: 'Type', choix: ['Contour d’oreille', 'Intra-auriculaire', 'Implant cochléaire', 'Prothèse à ancrage osseux'] },
        { cle: 'depuis', label: 'Depuis le', date: true },
      ],
      resumer: (d, aujourdhui) => {
        const cote = texte(d.cote)
        const ou = cote === 'Les deux' ? 'des deux côtés' : cote ? `à ${cote.toLowerCase()}` : ''
        return [[texte(d.type) || 'Appareillé', ou].filter(Boolean).join(' '), depuis(d.depuis, aujourdhui)].filter(Boolean).join(' · ')
      },
    },
    {
      cle: 'aerateurs',
      titre: 'Aérateurs transtympaniques',
      facultative: true,
      dansConsultation: true,
      libelleArret: 'Aérateurs tombés ou retirés',
      champs: [
        { cle: 'cote', label: 'Côté', choix: ['Droite', 'Gauche', 'Les deux'] },
        { cle: 'pose', label: 'Posés le', date: true },
      ],
      resumer: (d, aujourdhui) => {
        const cote = texte(d.cote)
        const ou = cote === 'Les deux' ? 'des deux côtés' : cote ? `à ${cote.toLowerCase()}` : ''
        return [['En place', ou].filter(Boolean).join(' '), depuis(d.pose, aujourdhui, 'posés le') || 'date de pose à préciser'].join(' · ')
      },
    },
    ficheIntervention('amygdalectomie, septoplastie'),
  ],
  programmes: [
    {
      cle: 'surdite',
      nom: 'Suivi de la surdité',
      aide: 'Audiogramme une fois par an (appareillé ou non).',
      echeances: [
        { cle: 'audiogramme', label: 'Audiogramme', mois: 12, source: 'mesure', indicateur: 'perte_od' },
      ],
    },
    {
      cle: 'osm',
      nom: 'Suivi d’une otite séromuqueuse',
      aide: 'Otoscopie et tympanométrie tous les 3 mois ; audiogramme tous les 6 mois.',
      echeances: [
        { cle: 'tympanometrie', label: 'Tympanométrie', mois: 3, source: 'examen' },
        { cle: 'audiogramme', label: 'Audiogramme', mois: 6, source: 'mesure', indicateur: 'perte_od' },
      ],
    },
    {
      cle: 'ronflement',
      nom: 'Suivi du ronflement et de l’apnée',
      aide: 'Epworth une fois par an.',
      echeances: [
        { cle: 'epworth', label: 'Epworth', mois: 12, source: 'score', score: 'epworth' },
      ],
    },
    {
      cle: 'aerateurs',
      nom: 'Suivi des aérateurs',
      aide: 'Les contrôles se placent d’eux-mêmes à partir de la date de pose.',
      echeances: [],
      ancre: { fiche: 'aerateurs', champ: 'pose' },
      jalons: [
        { cle: 'm1', label: 'Contrôle à un mois', debut: 28, fin: 45, unite: 'jours', aide: 'Aérateurs en place et perméables ; audiogramme' },
        { cle: 'm6', label: 'Contrôle à six mois', debut: 170, fin: 200, unite: 'jours' },
        { cle: 'm12', label: 'Contrôle à un an', debut: 350, fin: 380, unite: 'jours', aide: 'Aérateurs tombés ? Tympans fermés ?' },
      ],
    },
    PROGRAMME_POSTOP,
  ],
  aideConsultation: 'Motif, examen ORL, examens au cabinet, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et symptômes', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen ORL', lignes: 5 },
    { cle: 'hypotheses', label: 'Examens au cabinet', lignes: 3, aide: 'Nasofibroscopie, audiométrie, tympanométrie : conclusion' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'oreille', nom: 'Otalgie ou otite',
      champs: {
        motif: 'Otalgie',
        histoire: 'Oreille :\nDébut :\nFièvre :\nOtorrhée :\nBaisse d’audition :\nÉpisodes antérieurs :\nBaignades, coton-tige :',
        examen_clinique: EXAMEN + '\nMastoïde :',
        hypotheses: 'Tympanométrie (OD / OG) :',
        conduite: 'Traitement :\nGouttes auriculaires :\nContrôle :',
      },
    },
    {
      cle: 'audition', nom: 'Baisse d’audition, acouphènes',
      champs: {
        motif: 'Baisse d’audition',
        histoire: 'Oreille(s) :\nBrutale ou progressive, depuis :\nAcouphènes :\nVertiges :\nExposition au bruit :\nMédicaments ototoxiques :\nAntécédents familiaux :',
        examen_clinique: EXAMEN + '\nAcoumétrie, Weber, Rinne :',
        hypotheses: 'Audiogramme tonal (OD / OG) :\nAudiométrie vocale :\nTympanométrie (OD / OG) :',
        conduite: 'Appareillage :\nIRM des conduits auditifs internes :\nContrôle :',
      },
    },
    {
      cle: 'vertige', nom: 'Vertige',
      champs: {
        motif: 'Vertige',
        histoire: 'Rotatoire ou non :\nDurée des crises :\nDéclenché par les mouvements de tête :\nSurdité, acouphènes, plénitude d’oreille :\nCéphalées, signes neurologiques :\nNausées, vomissements :',
        examen_clinique: EXAMEN + '\nNystagmus :\nDix-Hallpike (droite / gauche) :\nHead impulse test :\nRomberg, marche :\nExamen neurologique :',
        hypotheses: 'Vidéonystagmoscopie :\nAudiogramme :',
        conduite: 'Manœuvre libératoire :\nTraitement :\nRééducation vestibulaire :\nSignes devant faire reconsulter :',
      },
    },
    {
      cle: 'nez', nom: 'Nez et sinus',
      champs: {
        motif: 'Obstruction nasale',
        histoire: 'Côté :\nDepuis :\nRhinorrhée (aspect) :\nÉternuements, prurit :\nAnosmie :\nÉpistaxis :\nDouleurs faciales :\nTerrain allergique, asthme :',
        examen_clinique: EXAMEN + '\nCloison :\nCornets :\nPolypes :',
        hypotheses: 'Nasofibroscopie :',
        examens_demandes: 'Scanner des sinus :\nTests allergologiques :',
        conduite: 'Lavages de nez :\nCorticoïde nasal :\nChirurgie :',
      },
    },
    {
      cle: 'gorge', nom: 'Gorge et voix',
      champs: {
        motif: 'Dysphonie',
        histoire: 'Dysphonie, dysphagie, angines à répétition :\nDepuis :\nTabac, alcool :\nUsage professionnel de la voix :\nReflux :\nOtalgie réflexe :\nAmaigrissement :',
        examen_clinique: EXAMEN + '\nAmygdales :\nCavité buccale :',
        hypotheses: 'Nasofibroscopie, larynx :\nMobilité des cordes vocales :',
        conduite: 'Orthophonie :\nAmygdalectomie :\nBiopsie, panendoscopie :\nContrôle :',
      },
    },
    {
      cle: 'ronflement', nom: 'Ronflement, apnées',
      champs: {
        motif: 'Ronflement',
        histoire: 'Ronflement :\nPauses respiratoires constatées :\nSomnolence (voir Epworth) :\nRéveils, nycturie :\nCéphalées matinales :\nEnfant — sommeil agité, respiration buccale :',
        examen_clinique: EXAMEN + '\nPoids, tour de cou :\nAmygdales (grade) :\nVoile du palais, luette :\nRétrognathie :',
        hypotheses: 'Nasofibroscopie (Müller) :',
        examens_demandes: 'Polygraphie ventilatoire :',
        conduite: 'Règles d’hygiène du sommeil :\nOrthèse d’avancée mandibulaire :\nPPC :\nChirurgie :',
      },
    },
  ],
}
