// BRANCHE ONCOLOGIE (chantier du 14 déc. 2026, phase 10).
//
// Ce que l'oncologue cherche en ouvrant un dossier :
//
//   1. la maladie : localisation, histologie, TNM, stade, date du diagnostic,
//      date de la RCP ;
//   2. le traitement en cours : protocole, cure n sur N, date de la dernière
//      et de la prochaine — et les doses, calculées et SIGNÉES ;
//   3. de quoi décider la cure du jour : NFS (PNN, plaquettes), créatinine,
//      poids, état général (ECOG) ;
//   4. les marqueurs, en courbe.
//
// Les cures et le calcul des doses sont dans lib/onco-doses.ts et
// components/specialite/BlocCures.tsx. Une cure signée est un fait de
// `suivi_specialite` (type 'cure') : elle ne se modifie pas, elle s'annule.
import type { ConfigSpecialite, FaitSuivi, ScoreSuivi } from '@/lib/specialites'
import { ligneDose, type DoseCalculee } from '@/lib/onco-doses'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const texte = (v: unknown) => String(v ?? '').trim()
const ajouterJours = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * MS_JOUR).toISOString().slice(0, 10)

export const ECOG: ScoreSuivi = {
  cle: 'ecog',
  nom: 'État général (ECOG)',
  max: 4,
  reference: 'Échelle de performance ECOG/OMS (Oken et al., 1982), domaine public.',
  items: [{
    cle: 'ecog', label: 'Activité du patient', options: [
      { label: 'Activité normale', points: 0 },
      { label: 'Gêné pour les efforts, travaux légers possibles', points: 1 },
      { label: 'Autonome, ne travaille pas, alité moins de 50 % du jour', points: 2 },
      { label: 'Autonomie limitée, alité plus de 50 % du jour', points: 3 },
      { label: 'Grabataire', points: 4 },
    ],
  }],
  lecture: (t) => ['Activité normale (ECOG 0).', 'Gêne aux efforts (ECOG 1).', 'Autonome, alité moins de la moitié du jour (ECOG 2).',
    'Alité plus de la moitié du jour (ECOG 3).', 'Grabataire (ECOG 4).'][t] ?? '',
  // Chaque évaluation est un nouveau regard : on ne repart pas de la précédente.
  repartDeZero: true,
}

/** Une cure signée, telle que l'enregistre le bloc des cures. */
export interface DonneesCure {
  protocole: string
  protocole_cle: string
  numero: number
  prevues?: number | null
  cycle: number
  date: string
  poids: number | null
  taille: number | null
  surface: number | null
  creatinine: number | null
  clairance: number | null
  doses: DoseCalculee[]
  alertes: string[]
  pnn?: number | null
  plaquettes?: number | null
  nfs_le?: string | null
  verifie: true
}

export function curesSignees(faits: FaitSuivi[]): (FaitSuivi & { donnees: DonneesCure })[] {
  return faits
    .filter((f) => f.type === 'cure' && !f.annule_le && f.donnees && estDate((f.donnees as Record<string, unknown>).date))
    .map((f) => f as FaitSuivi & { donnees: DonneesCure })
    .sort((a, b) => b.donnees.date.localeCompare(a.donnees.date) || b.created_at.localeCompare(a.created_at))
}

/** « mFOLFOX6 · cure 3 sur 12 le 01/12/2026 · prochaine prévue le
 *  15/12/2026 » — la ligne de la carte et de la consultation. */
export function resumeCures(faits: FaitSuivi[], aujourdhui: string): string {
  const [derniere] = curesSignees(faits)
  if (!derniere) return ''
  const d = derniere.donnees
  const prochaine = d.cycle > 0 ? ajouterJours(d.date, d.cycle) : null
  const quand = prochaine
    ? prochaine < aujourdhui
      ? `prochaine prévue le ${jjmmaaaa(prochaine)} (dépassée de ${joursEntre(prochaine, aujourdhui)} jours)`
      : `prochaine prévue le ${jjmmaaaa(prochaine)}`
    : ''
  const fin = d.prevues && d.numero >= d.prevues ? 'dernière cure prévue' : quand
  return [`${d.protocole} · cure ${d.numero}${d.prevues ? ` sur ${d.prevues}` : ''} le ${jjmmaaaa(d.date)}`, fin].filter(Boolean).join(' · ')
}

export const ONCOLOGIE: ConfigSpecialite = {
  cle: 'onco',
  nom: 'Oncologie',
  reconnait: /oncolog|canc[ée]rolog/i,
  categoriesOrdonnance: ['Antiémétiques', 'Douleur', 'Soins de support', 'Après une cure', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'pnn', label: 'Neutrophiles (PNN)', unit: '/mm³', step: 10, decimales: 0 },
    { key: 'plaquettes', label: 'Plaquettes', unit: '/mm³', step: 1000, decimales: 0 },
    { key: 'hemoglobine', label: 'Hémoglobine', unit: 'g/dL', step: 0.1, decimales: 1 },
    { key: 'creatinine', label: 'Créatinine', unit: 'mg/L', step: 0.1, decimales: 1 },
    { key: 'ace', label: 'ACE', unit: 'ng/mL', step: 0.1, decimales: 1 },
    { key: 'ca15_3', label: 'CA 15-3', unit: 'U/mL', step: 0.1, decimales: 1 },
    { key: 'ca125', label: 'CA 125', unit: 'U/mL', step: 0.1, decimales: 1 },
    { key: 'ca19_9', label: 'CA 19-9', unit: 'U/mL', step: 0.1, decimales: 1 },
  ],
  carte: ['weight', 'pnn', 'plaquettes', 'hemoglobine'],
  carteSiMesure: ['ace', 'ca15_3', 'ca125', 'ca19_9'],
  scores: [ECOG],
  cures: true,
  typesConsultation: ['cure'],
  resumeConsultation: (faits, aujourdhui) => {
    const r = resumeCures(faits, aujourdhui)
    if (!r) return []
    const [derniere] = curesSignees(faits)
    return [
      `Chimiothérapie : ${r}`,
      ...derniere.donnees.doses.map((d) => `   ${ligneDose(d)}`),
    ]
  },
  fiches: [
    {
      cle: 'diagnostic',
      titre: 'Diagnostic',
      dansConsultation: true,
      champs: [
        { cle: 'localisation', label: 'Localisation', aide: 'Ex : sein gauche, côlon sigmoïde' },
        { cle: 'histologie', label: 'Histologie', aide: 'Ex : carcinome canalaire infiltrant, RH+ HER2−' },
        { cle: 'tnm', label: 'TNM', aide: 'Ex : pT2 N1 M0' },
        { cle: 'stade', label: 'Stade', choix: ['0', 'I', 'II', 'III', 'IV'] },
        { cle: 'diagnostic_le', label: 'Diagnostiqué le', date: true },
        { cle: 'rcp_le', label: 'RCP du', date: true },
      ],
      resumer: (d, aujourdhui) => {
        const depuis = estDate(d.diagnostic_le) && aujourdhui && d.diagnostic_le <= aujourdhui
          ? `diagnostiqué le ${jjmmaaaa(d.diagnostic_le)}${joursEntre(d.diagnostic_le, aujourdhui) >= 31 ? ` (${Math.floor(joursEntre(d.diagnostic_le, aujourdhui) / 30.4375)} mois)` : ''}`
          : ''
        return [
          texte(d.localisation), texte(d.histologie), texte(d.tnm), texte(d.stade) && `stade ${texte(d.stade)}`,
          depuis, estDate(d.rcp_le) ? `RCP du ${jjmmaaaa(d.rcp_le)}` : '',
        ].filter(Boolean).join(' · ')
      },
    },
    {
      cle: 'radiotherapie',
      titre: 'Radiothérapie',
      facultative: true,
      dansConsultation: true,
      libelleArret: 'Terminée',
      champs: [
        { cle: 'site', label: 'Site irradié' },
        { cle: 'dose', label: 'Dose et fractionnement', aide: 'Ex : 50 Gy en 25 fractions' },
        { cle: 'debut', label: 'Début', date: true, futur: true },
        { cle: 'fin', label: 'Fin prévue', date: true, futur: true },
      ],
      resumer: (d, aujourdhui) => {
        const debut = estDate(d.debut) ? d.debut : null
        const fin = estDate(d.fin) ? d.fin : null
        const periode = debut && fin
          ? (aujourdhui && fin < aujourdhui ? `du ${jjmmaaaa(debut)} au ${jjmmaaaa(fin)}`
            : aujourdhui && debut > aujourdhui ? `à partir du ${jjmmaaaa(debut)}, jusqu’au ${jjmmaaaa(fin)}`
              : `en cours jusqu’au ${jjmmaaaa(fin)}`)
          : debut ? `depuis le ${jjmmaaaa(debut)}` : ''
        return [texte(d.site) || 'Site à préciser', texte(d.dose), periode].filter(Boolean).join(' · ')
      },
    },
  ],
  programmes: [
    {
      cle: 'surveillance',
      nom: 'Surveillance après traitement',
      aide: 'Marqueurs tous les 3 mois, imagerie tous les 6 mois.',
      echeances: [
        { cle: 'marqueurs', label: 'Marqueurs tumoraux', mois: 3, source: 'examen' },
        { cle: 'imagerie', label: 'Imagerie (scanner)', mois: 6, source: 'examen' },
      ],
    },
    {
      cle: 'coeur',
      nom: 'Surveillance cardiaque (anthracyclines, trastuzumab)',
      aide: 'Échographie cardiaque (FEVG) tous les 3 mois.',
      echeances: [
        { cle: 'fevg', label: 'Échographie cardiaque (FEVG)', mois: 3, source: 'examen' },
      ],
    },
  ],
  aideConsultation: 'Motif, examen, tolérance, décision, prescription',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et évolution', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 3, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 4 },
    { cle: 'hypotheses', label: 'Tolérance et toxicités', lignes: 3, aide: 'Grade CTCAE de chaque toxicité' },
    { cle: 'diagnostic', label: 'Décision', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 2 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'initiale', nom: 'Première consultation',
      champs: {
        motif: 'Première consultation d’oncologie',
        histoire: 'Adressé par :\nCirconstances de découverte :\nBilan d’extension réalisé :\nComorbidités :\nSituation familiale et sociale :',
        examen_clinique: 'État général, ECOG :\nPoids, taille :\nExamen de la tumeur et des aires ganglionnaires :',
        diagnostic: 'Décision de la RCP :\nIntention (curative, palliative) :',
        examens_demandes: 'Bilan pré-thérapeutique :',
        conduite: 'Pose de chambre implantable :\nConsultation d’annonce :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'precure', nom: 'Avant une cure',
      champs: {
        motif: 'Consultation avant cure',
        histoire: 'Tolérance de la cure précédente :',
        examen_clinique: 'État général, ECOG :\nPoids :\nExamen :',
        hypotheses: 'Nausées, vomissements (grade) :\nMucite (grade) :\nDiarrhée (grade) :\nNeuropathie (grade) :\nFatigue (grade) :\nFièvre, infection :',
        diagnostic: 'Cure autorisée, reportée ou adaptée :',
        conduite: 'Prochaine cure :',
      },
    },
    {
      cle: 'toxicite', nom: 'Toxicité',
      champs: {
        motif: 'Toxicité sous traitement',
        histoire: 'Symptôme, date de début :\nDernière cure (protocole, date) :\nTraitements pris :',
        examen_clinique: 'Température :\nÉtat d’hydratation :\nExamen :',
        hypotheses: 'Toxicité et grade CTCAE :',
        examens_demandes: 'NFS, ionogramme, créatinine :',
        conduite: 'Prise en charge :\nAdaptation de la prochaine cure :',
      },
    },
    {
      cle: 'surveillance', nom: 'Surveillance après traitement',
      champs: {
        motif: 'Surveillance après traitement',
        histoire: 'Fin du traitement le :\nPlaintes :\nSéquelles :',
        examen_clinique: 'État général, ECOG :\nExamen :',
        diagnostic: 'Pas d’argument pour une rechute :',
        examens_demandes: 'Marqueurs :\nImagerie :',
        conduite: 'Prochain contrôle :',
      },
    },
    {
      cle: 'douleur', nom: 'Douleur et soins de support',
      champs: {
        motif: 'Douleur et soins de support',
        histoire: 'Douleur (siège, intensité sur 10, horaire) :\nAntalgiques en cours :\nAppétit, poids :\nSommeil, moral :',
        examen_clinique: 'État général, ECOG :\nExamen :',
        traitement: 'Antalgiques :\nTraitements de support :',
        conduite: 'Soins palliatifs, accompagnement :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'annonce', nom: 'Annonce et décision',
      champs: {
        motif: 'Consultation d’annonce',
        histoire: 'Ce que le patient sait de sa maladie :\nPersonnes présentes :',
        diagnostic: 'Décision de la RCP expliquée :\nProtocole proposé :\nIntention du traitement :',
        conduite: 'Effets indésirables expliqués :\nConsentement :\nProchain rendez-vous :',
      },
    },
  ],
}
