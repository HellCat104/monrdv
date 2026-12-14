// BRANCHE GYNÉCOLOGIE-OBSTÉTRIQUE (chantier du 14 déc. 2026, phase 3).
//
// Ce que le gynécologue cherche en ouvrant un dossier :
//
//   1. si elle est ENCEINTE : le terme du jour (« 24 SA + 3 j ») et la date
//      prévue d'accouchement — calculés, jamais recopiés à la main ;
//   2. ce qui est dû dans cette grossesse : les trois échographies, l'HGPO,
//      le prélèvement vaginal — chaque étape dans sa fenêtre en semaines ;
//   3. hors grossesse : la contraception en cours (et quand changer le
//      stérilet ou l'implant), le dépistage (frottis, mammographie) ;
//   4. la gestité et la parité, en une ligne : « G3 P2 · 1 césarienne ».
//
// ── CE QUE NOUS NE FAISONS PAS ──────────────────────────────────────────────
//
// Pas de partogramme ni de suivi de salle de naissance (c'est la maternité).
// Pas d'import d'images de l'échographe : l'échographie faite au cabinet se
// décrit dans la consultation (rubrique dédiée, trames par trimestre). Pas de
// courbes de biométrie fœtale : leurs références varient d'un échographiste à
// l'autre, un percentile faux serait pire qu'aucun.
//
// ── LE TERME ────────────────────────────────────────────────────────────────
//
// En semaines d'aménorrhée (SA) révolues depuis la DDR — ou la DDR corrigée
// par l'échographie du 1er trimestre, que le médecin saisit à sa place. Date
// prévue d'accouchement : DDR + 280 jours (règle de Naegele, 40 SA).
import type { ConfigSpecialite } from '@/lib/specialites'

// Calcul de dates en UTC pur (pas de fuseau, pas d'heure d'été). Local à ce
// fichier : lib/specialites l'importe, l'inverse ferait une boucle.
const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const ajouterJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T00:00:00Z`) + n * MS_JOUR).toISOString().slice(0, 10)

/** Le terme en SA révolues + jours, à une date donnée. Null si la DDR est
 *  illisible ou dans le futur. */
export function termeEnSA(ddr: string, jour: string): { semaines: number; jours: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ddr) || Number.isNaN(Date.parse(ddr))) return null
  const n = joursEntre(ddr, jour)
  if (n < 0) return null
  return { semaines: Math.floor(n / 7), jours: n % 7 }
}

/** Date prévue d'accouchement : DDR + 280 jours. */
export const datePrevueAccouchement = (ddr: string) => ajouterJours(ddr, 280)

const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** Au-delà, la grossesse est forcément terminée : on le dit plutôt que
 *  d'afficher « 47 SA ». */
const SA_MAX = 42

export const GYNECO: ConfigSpecialite = {
  cle: 'gyneco',
  nom: 'Gynécologie',
  reconnait: /gyn[ée]co|obst[ée]tri/i,
  categoriesOrdonnance: ['Grossesse', 'Contraception', 'Infections gynécologiques', 'Ménopause', 'Prescriptions courantes'],
  indicateurs: [
    { key: 'weight', label: 'Poids', unit: 'kg', step: 0.1, decimales: 1 },
    { key: 'height', label: 'Taille', unit: 'cm', step: 1, decimales: 0 },
    { key: 'systolic', label: 'Tension systolique', unit: 'mmHg', step: 1, decimales: 0, avec: 'diastolic' },
    { key: 'diastolic', label: 'Tension diastolique', unit: 'mmHg', step: 1, decimales: 0 },
    { key: 'hemoglobine', label: 'Hémoglobine', unit: 'g/dL', step: 0.1, decimales: 1 },
    { key: 'hauteur_uterine', label: 'Hauteur utérine', unit: 'cm', step: 1, decimales: 0 },
  ],
  carte: ['weight', 'systolic'],
  carteSiMesure: ['hemoglobine', 'hauteur_uterine'],
  fiches: [
    {
      cle: 'grossesse',
      titre: 'Grossesse en cours',
      libelleArret: 'Grossesse terminée',
      dansConsultation: true,
      champs: [
        { cle: 'ddr', label: 'DDR', date: true, aide: 'Ou la DDR corrigée par l’échographie du 1er trimestre' },
        { cle: 'type', label: 'Grossesse', choix: ['Unique', 'Gémellaire'] },
        { cle: 'particularites', label: 'Particularités', aide: 'Ex : utérus cicatriciel, Rh négatif, HTA' },
        {
          cle: 'risque_dg', label: 'Facteurs de risque de diabète gestationnel', choix: ['Aucun', 'Présents'],
          aide: 'IMC ≥ 25, âge ≥ 35 ans, diabète chez un parent du 1er degré, diabète gestationnel ou bébé de plus de 4 kg antérieurs. « Présents » ajoute l’HGPO aux étapes.',
        },
      ],
      resumer: (d, aujourdhui) => {
        const ddr = String(d.ddr ?? '')
        const t = termeEnSA(ddr, aujourdhui)
        const extras = [
          d.type === 'Gémellaire' ? 'gémellaire' : '',
          String(d.particularites ?? '').trim(),
          d.risque_dg === 'Présents' ? 'facteurs de risque de diabète gestationnel' : '',
        ].filter(Boolean)
        if (!t) return ['DDR à préciser', ...extras].join(' · ')
        if (t.semaines >= SA_MAX) return `DDR du ${jjmmaaaa(ddr)} — plus de ${SA_MAX} SA : grossesse terminée ? Mettez la fiche à jour.`
        return [`${t.semaines} SA + ${t.jours} j`, `terme prévu le ${jjmmaaaa(datePrevueAccouchement(ddr))}`, ...extras].join(' · ')
      },
    },
    {
      cle: 'obstetrique',
      titre: 'Gestité et parité',
      champs: [
        { cle: 'gestite', label: 'Grossesses (G)', aide: 'Nombre' },
        { cle: 'parite', label: 'Accouchements (P)', aide: 'Nombre' },
        { cle: 'cesariennes', label: 'Césariennes', aide: 'Nombre' },
        { cle: 'fausses_couches', label: 'Fausses couches', aide: 'Nombre' },
      ],
      resumer: (d) => {
        const v = (k: string) => String(d[k] ?? '').trim()
        const n = (k: string) => Number(v(k).replace(',', '.'))
        const parts = [v('gestite') && `G${v('gestite')}`, v('parite') && `P${v('parite')}`].filter(Boolean).join(' ')
        const plus = [
          n('cesariennes') > 0 ? `${v('cesariennes')} césarienne${n('cesariennes') > 1 ? 's' : ''}` : '',
          n('fausses_couches') > 0 ? `${v('fausses_couches')} fausse${n('fausses_couches') > 1 ? 's' : ''} couche${n('fausses_couches') > 1 ? 's' : ''}` : '',
        ].filter(Boolean)
        return [parts, ...plus].filter(Boolean).join(' · ')
      },
    },
    {
      cle: 'contraception',
      titre: 'Contraception',
      champs: [
        { cle: 'methode', label: 'Méthode', choix: ['Pilule œstroprogestative', 'Pilule progestative', 'DIU au cuivre', 'DIU hormonal', 'Implant', 'Injectable', 'Préservatif', 'Aucune'] },
        { cle: 'depuis', label: 'Posé ou débuté le', date: true },
        { cle: 'changer', label: 'À changer avant le', date: true, futur: true, aide: 'Pour un DIU ou un implant' },
      ],
      resumer: (d, aujourdhui) => {
        const m = String(d.methode ?? '').trim()
        const depuis = String(d.depuis ?? '')
        const changer = String(d.changer ?? '')
        const parts = [m || 'Méthode à préciser']
        if (/^\d{4}-\d{2}-\d{2}$/.test(depuis)) parts.push(`depuis le ${jjmmaaaa(depuis)}`)
        if (/^\d{4}-\d{2}-\d{2}$/.test(changer)) {
          parts.push(changer < aujourdhui ? `à changer : date dépassée (${jjmmaaaa(changer)})` : `à changer avant le ${jjmmaaaa(changer)}`)
        }
        return parts.join(' · ')
      },
    },
  ],
  programmes: [
    {
      cle: 'grossesse',
      nom: 'Suivi de grossesse',
      aide: 'Les étapes se placent d’elles-mêmes à partir de la DDR.',
      echeances: [],
      ancre: { fiche: 'grossesse', champ: 'ddr' },
      // Le calendrier usuel du suivi prénatal. Chaque étape peut être notée
      // « sans objet ». L'HGPO n'est proposée qu'en cas de facteurs de risque
      // de diabète gestationnel (décision d'Asmaa, 14 déc. 2026) : la glycémie
      // à jeun du bilan initial reste le dépistage de toutes.
      jalons: [
        { cle: 'bilan_initial', label: 'Bilan prénatal initial', debut: 0, fin: 14, aide: 'Groupe, rhésus, RAI, NFS, glycémie, sérologies' },
        { cle: 'echo_t1', label: 'Échographie du 1er trimestre', debut: 11, fin: 13 },
        { cle: 'echo_t2', label: 'Échographie morphologique', debut: 20, fin: 25 },
        { cle: 'hgpo', label: 'HGPO 75 g (diabète gestationnel)', debut: 24, fin: 28, si: { champ: 'risque_dg', valeurs: ['Présents'] } },
        { cle: 'echo_t3', label: 'Échographie du 3e trimestre', debut: 30, fin: 35 },
        { cle: 'pv_strepto', label: 'Prélèvement vaginal (streptocoque B)', debut: 34, fin: 38 },
      ],
    },
    {
      cle: 'depistage',
      nom: 'Dépistage gynécologique',
      aide: 'Frottis ou test HPV tous les 3 ans ; mammographie tous les 2 ans, selon l’âge et le risque.',
      echeances: [
        { cle: 'frottis', label: 'Frottis ou test HPV', mois: 36, source: 'examen' },
        { cle: 'mammographie', label: 'Mammographie', mois: 24, source: 'examen' },
      ],
    },
  ],
  aideConsultation: 'Motif, examen, échographie, conduite',
  rubriques: [
    { cle: 'motif', label: 'Motif de consultation', lignes: 2 },
    { cle: 'histoire', label: 'Histoire et interrogatoire', lignes: 4 },
    { cle: 'antecedents', label: 'Antécédents et traitements', lignes: 3, aide: 'Repris du dossier, à amender pour cette consultation' },
    { cle: 'allergies', label: 'Allergies', lignes: 2 },
    { cle: 'mesures', label: 'Constantes et résultats', lignes: 2, aide: 'Reprises du dossier, à corriger si vous remesurez' },
    { cle: 'examen_clinique', label: 'Examen clinique', lignes: 5 },
    { cle: 'hypotheses', label: 'Échographie au cabinet', lignes: 4, aide: 'Les trames de grossesse et de saignements posent les questions' },
    { cle: 'diagnostic', label: 'Diagnostic', lignes: 2 },
    { cle: 'examens_demandes', label: 'Examens demandés', lignes: 3 },
    { cle: 'traitement', label: 'Traitement', lignes: 3 },
    { cle: 'conduite', label: 'Conduite à tenir', lignes: 3 },
  ],
  trames: [
    {
      cle: 'grossesse_debut', nom: 'Grossesse — première consultation',
      champs: {
        motif: 'Première consultation de grossesse',
        histoire: 'DDR :\nCycles :\nSignes sympathiques de grossesse :\nMétrorragies :\nDouleurs :',
        examen_clinique: 'Poids :\nTension artérielle :\nExamen des seins :\nExamen au spéculum :\nToucher vaginal :',
        hypotheses: 'Sac gestationnel :\nEmbryon et activité cardiaque :\nLongueur cranio-caudale :\nTerme échographique :\nNombre d’embryons :',
        examens_demandes: 'Groupe sanguin, rhésus et RAI :\nNFS :\nGlycémie à jeun :\nSérologies (toxoplasmose, rubéole, syphilis, VIH, hépatite B) :\nECBU :',
        conduite: 'Acide folique :\nRègles hygiéno-diététiques :\nProchain rendez-vous :',
      },
    },
    {
      cle: 'grossesse_suivi', nom: 'Grossesse — suivi',
      champs: {
        motif: 'Suivi de grossesse',
        histoire: 'Mouvements actifs fœtaux :\nContractions :\nMétrorragies :\nPertes de liquide :\nSignes urinaires :\nCéphalées ou troubles visuels :',
        examen_clinique: 'Poids :\nTension artérielle :\nHauteur utérine :\nBruits du cœur fœtal :\nŒdèmes :\nBandelette urinaire :',
        hypotheses: 'Biométrie :\nPrésentation :\nPlacenta :\nLiquide amniotique :\nActivité cardiaque :',
      },
    },
    {
      cle: 'contraception', nom: 'Contraception',
      champs: {
        motif: 'Contraception',
        histoire: 'Méthode souhaitée :\nContraception antérieure et tolérance :\nTabac :\nAntécédents thromboemboliques :\nMigraines :\nDate des dernières règles :',
        examen_clinique: 'Tension artérielle :\nPoids :\nExamen des seins :\nExamen gynécologique :',
        conduite: 'Méthode choisie :\nInformation donnée :\nContrôle :',
      },
    },
    {
      cle: 'saignements', nom: 'Saignements ou douleurs pelviennes',
      champs: {
        motif: 'Saignements ou douleurs pelviennes',
        histoire: 'Date des dernières règles :\nTest de grossesse :\nAbondance et durée :\nDouleurs :\nFièvre :\nPertes :',
        examen_clinique: 'Tension artérielle :\nFréquence cardiaque :\nPalpation abdominale :\nExamen au spéculum :\nToucher vaginal :',
        hypotheses: 'Utérus :\nEndomètre :\nOvaires :\nCul-de-sac de Douglas :',
      },
    },
    {
      cle: 'menopause', nom: 'Ménopause',
      champs: {
        motif: 'Ménopause',
        histoire: 'Date des dernières règles :\nBouffées de chaleur :\nTroubles du sommeil :\nSécheresse vaginale :\nSaignements après la ménopause :\nAntécédents de cancer du sein (personnels, familiaux) :',
        examen_clinique: 'Tension artérielle :\nPoids :\nExamen des seins :\nExamen gynécologique :',
        examens_demandes: 'Mammographie :\nFrottis ou test HPV :\nOstéodensitométrie :\nBilan lipidique :\nGlycémie à jeun :',
      },
    },
    {
      cle: 'infertilite', nom: 'Infertilité — bilan',
      champs: {
        motif: 'Désir de grossesse non abouti',
        histoire: 'Durée :\nCycles :\nAntécédents gynécologiques et chirurgicaux :\nConjoint (âge, antécédents, spermogramme) :',
        examen_clinique: 'Poids et IMC :\nExamen gynécologique :',
        hypotheses: 'Utérus :\nEndomètre :\nOvaires (follicules antraux) :',
        examens_demandes: 'Bilan hormonal à J3 :\nAMH :\nHystérosalpingographie :\nSpermogramme du conjoint :',
      },
    },
  ],
}
