// CALCUL DES DOSES DE CHIMIOTHÉRAPIE (chantier du 14 déc. 2026, phase 10).
//
// Décision d'Asmaa : « calcul complet », validé et signé par le médecin.
// Ce module ne fait QUE des calculs — sans écran, sans base — pour pouvoir
// les tester un par un :
//
//   - surface corporelle de Mosteller : √(taille cm × poids kg / 3600) ;
//   - clairance de la créatinine de Cockcroft-Gault, créatinine en mg/L
//     (l'unité des laboratoires marocains) : (140 − âge) × poids / (7,2 × Cr),
//     × 0,85 chez la femme ;
//   - carboplatine, formule de Calvert : AUC × (DFG + 25), le DFG estimé
//     PLAFONNÉ à 125 mL/min (pratique recommandée depuis 2010) ;
//   - dose = dose de référence × (surface | poids) × (1 − réduction).
//
// Les protocoles proposés portent les doses de RÉFÉRENCE usuelles publiées.
// Elles se modifient toutes à l'écran : c'est le médecin qui prescrit, vérifie
// et signe. Rien ne se valide sans sa case « J'ai vérifié ».
//
// Ce que le module SIGNALE sans jamais bloquer (la décision reste médicale) :
// PNN < 1 500/mm³, plaquettes < 100 000/mm³, NFS absente ou de plus de 7
// jours, poids différent de plus de 10 % de celui de la cure 1, créatinine
// manquante ou ancienne avec un sel de platine, clairance < 60 mL/min sous
// cisplatine, surface > 2,2 m², cure avancée par rapport au cycle.

export type UniteDose = 'mg/m2' | 'mg/kg' | 'AUC' | 'mg'

export const LIBELLE_UNITE: Record<UniteDose, string> = {
  'mg/m2': 'mg/m²', 'mg/kg': 'mg/kg', AUC: 'AUC', mg: 'mg (dose fixe)',
}

export interface LigneProtocole {
  molecule: string
  dose: number
  unite: UniteDose
  /** « IV 2 h », « perfusion continue 46 h », « per os ». */
  administration: string
  /** « J1 », « J1 à J14 ». */
  jours: string
  /** Arrondi de la dose calculée (150 mg pour les comprimés de
   *  capécitabine). 1 mg par défaut. */
  arrondi?: number
  /** Ce qu'il faut savoir en la prescrivant (dose de charge, par prise). */
  note?: string
}

export interface Protocole {
  cle: string
  nom: string
  /** Durée du cycle en jours. */
  cycle: number
  /** Nombre de cures habituel (indicatif). */
  cures?: number
  lignes: LigneProtocole[]
}

const iv = (duree: string) => `IV ${duree}`

/** Doses de référence usuelles. À VÉRIFIER par le prescripteur : elles se
 *  modifient à l'écran, ligne par ligne. */
export const PROTOCOLES: Protocole[] = [
  { cle: 'ac60', nom: 'AC 60', cycle: 21, cures: 4, lignes: [
    { molecule: 'Doxorubicine', dose: 60, unite: 'mg/m2', administration: iv('15 min'), jours: 'J1' },
    { molecule: 'Cyclophosphamide', dose: 600, unite: 'mg/m2', administration: iv('30 min'), jours: 'J1' },
  ] },
  { cle: 'ec90', nom: 'EC 90', cycle: 21, cures: 4, lignes: [
    { molecule: 'Épirubicine', dose: 90, unite: 'mg/m2', administration: iv('15 min'), jours: 'J1' },
    { molecule: 'Cyclophosphamide', dose: 600, unite: 'mg/m2', administration: iv('30 min'), jours: 'J1' },
  ] },
  { cle: 'fec100', nom: 'FEC 100', cycle: 21, cures: 3, lignes: [
    { molecule: '5-fluorouracile', dose: 500, unite: 'mg/m2', administration: iv('15 min'), jours: 'J1' },
    { molecule: 'Épirubicine', dose: 100, unite: 'mg/m2', administration: iv('15 min'), jours: 'J1' },
    { molecule: 'Cyclophosphamide', dose: 500, unite: 'mg/m2', administration: iv('30 min'), jours: 'J1' },
  ] },
  { cle: 'paclitaxel_hebdo', nom: 'Paclitaxel hebdomadaire', cycle: 7, cures: 12, lignes: [
    { molecule: 'Paclitaxel', dose: 80, unite: 'mg/m2', administration: iv('1 h'), jours: 'J1' },
  ] },
  { cle: 'docetaxel', nom: 'Docétaxel', cycle: 21, cures: 6, lignes: [
    { molecule: 'Docétaxel', dose: 75, unite: 'mg/m2', administration: iv('1 h'), jours: 'J1' },
  ] },
  { cle: 'tc', nom: 'TC (docétaxel, cyclophosphamide)', cycle: 21, cures: 4, lignes: [
    { molecule: 'Docétaxel', dose: 75, unite: 'mg/m2', administration: iv('1 h'), jours: 'J1' },
    { molecule: 'Cyclophosphamide', dose: 600, unite: 'mg/m2', administration: iv('30 min'), jours: 'J1' },
  ] },
  { cle: 'trastuzumab', nom: 'Trastuzumab toutes les 3 semaines', cycle: 21, cures: 18, lignes: [
    { molecule: 'Trastuzumab', dose: 6, unite: 'mg/kg', administration: iv('30 à 90 min'), jours: 'J1',
      note: 'Dose de charge de 8 mg/kg à la première injection.' },
  ] },
  { cle: 'mfolfox6', nom: 'mFOLFOX6', cycle: 14, cures: 12, lignes: [
    { molecule: 'Oxaliplatine', dose: 85, unite: 'mg/m2', administration: iv('2 h'), jours: 'J1' },
    { molecule: 'Acide folinique', dose: 400, unite: 'mg/m2', administration: iv('2 h'), jours: 'J1' },
    { molecule: '5-fluorouracile bolus', dose: 400, unite: 'mg/m2', administration: 'IV directe', jours: 'J1' },
    { molecule: '5-fluorouracile continu', dose: 2400, unite: 'mg/m2', administration: 'Perfusion continue 46 h', jours: 'J1 à J3' },
  ] },
  { cle: 'folfiri', nom: 'FOLFIRI', cycle: 14, cures: 12, lignes: [
    { molecule: 'Irinotécan', dose: 180, unite: 'mg/m2', administration: iv('90 min'), jours: 'J1' },
    { molecule: 'Acide folinique', dose: 400, unite: 'mg/m2', administration: iv('2 h'), jours: 'J1' },
    { molecule: '5-fluorouracile bolus', dose: 400, unite: 'mg/m2', administration: 'IV directe', jours: 'J1' },
    { molecule: '5-fluorouracile continu', dose: 2400, unite: 'mg/m2', administration: 'Perfusion continue 46 h', jours: 'J1 à J3' },
  ] },
  { cle: 'xelox', nom: 'XELOX (CAPOX)', cycle: 21, cures: 8, lignes: [
    { molecule: 'Oxaliplatine', dose: 130, unite: 'mg/m2', administration: iv('2 h'), jours: 'J1' },
    { molecule: 'Capécitabine', dose: 1000, unite: 'mg/m2', administration: 'Per os, matin et soir', jours: 'J1 à J14', arrondi: 150,
      note: 'Dose PAR PRISE, deux prises par jour.' },
  ] },
  { cle: 'capecitabine', nom: 'Capécitabine seule', cycle: 21, cures: 8, lignes: [
    { molecule: 'Capécitabine', dose: 1250, unite: 'mg/m2', administration: 'Per os, matin et soir', jours: 'J1 à J14', arrondi: 150,
      note: 'Dose PAR PRISE, deux prises par jour.' },
  ] },
  { cle: 'carbo_paclitaxel', nom: 'Carboplatine, paclitaxel', cycle: 21, cures: 6, lignes: [
    { molecule: 'Paclitaxel', dose: 175, unite: 'mg/m2', administration: iv('3 h'), jours: 'J1' },
    { molecule: 'Carboplatine', dose: 5, unite: 'AUC', administration: iv('30 min'), jours: 'J1' },
  ] },
  { cle: 'cis_pemetrexed', nom: 'Cisplatine, pémétrexed', cycle: 21, cures: 4, lignes: [
    { molecule: 'Pémétrexed', dose: 500, unite: 'mg/m2', administration: iv('10 min'), jours: 'J1',
      note: 'Acide folique et vitamine B12 avant le traitement.' },
    { molecule: 'Cisplatine', dose: 75, unite: 'mg/m2', administration: iv('1 h, avec hyperhydratation'), jours: 'J1' },
  ] },
  { cle: 'carbo_etoposide', nom: 'Carboplatine, étoposide', cycle: 21, cures: 4, lignes: [
    { molecule: 'Carboplatine', dose: 5, unite: 'AUC', administration: iv('30 min'), jours: 'J1' },
    { molecule: 'Étoposide', dose: 100, unite: 'mg/m2', administration: iv('1 h'), jours: 'J1 à J3' },
  ] },
  { cle: 'cisplatine_hebdo', nom: 'Cisplatine hebdomadaire (radiochimiothérapie)', cycle: 7, cures: 6, lignes: [
    { molecule: 'Cisplatine', dose: 40, unite: 'mg/m2', administration: iv('1 h, avec hyperhydratation'), jours: 'J1' },
  ] },
  { cle: 'gemcitabine', nom: 'Gemcitabine', cycle: 28, cures: 6, lignes: [
    { molecule: 'Gemcitabine', dose: 1000, unite: 'mg/m2', administration: iv('30 min'), jours: 'J1, J8, J15' },
  ] },
]

export const AUTRE_PROTOCOLE = 'autre'

// ════════════════════════════════════════════════════════════════════════════
// Les formules
// ════════════════════════════════════════════════════════════════════════════

const positif = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/** Surface corporelle de Mosteller, en m², à deux décimales. */
export function surfaceCorporelle(poidsKg: number | null, tailleCm: number | null): number | null {
  if (!positif(poidsKg) || !positif(tailleCm)) return null
  return Math.round(Math.sqrt((tailleCm * poidsKg) / 3600) * 100) / 100
}

/** Clairance de la créatinine de Cockcroft-Gault (mL/min, entier), la
 *  créatinine en mg/L. Null s'il manque une donnée. */
export function clairanceCockcroft(age: number | null, poidsKg: number | null, creatinineMgL: number | null, sexe: string | null): number | null {
  if (!positif(age) || !positif(poidsKg) || !positif(creatinineMgL)) return null
  const femme = sexeFeminin(sexe)
  if (femme == null) return null
  const brute = ((140 - age) * poidsKg) / (7.2 * creatinineMgL) * (femme ? 0.85 : 1)
  return Math.max(0, Math.round(brute))
}

export function sexeFeminin(sexe: string | null | undefined): boolean | null {
  const s = String(sexe ?? '').trim().toLowerCase()
  if (/^(f|femme|féminin|feminin|female)$/.test(s)) return true
  if (/^(m|h|homme|masculin|male)$/.test(s)) return false
  return null
}

export const PLAFOND_DFG_CALVERT = 125

/** Formule de Calvert : AUC × (DFG + 25), DFG plafonné à 125 mL/min. */
export function doseCalvert(auc: number, clairance: number | null): number | null {
  if (!positif(auc) || clairance == null || !Number.isFinite(clairance)) return null
  return auc * (Math.min(clairance, PLAFOND_DFG_CALVERT) + 25)
}

// ════════════════════════════════════════════════════════════════════════════
// Une cure
// ════════════════════════════════════════════════════════════════════════════

export interface LigneCure extends LigneProtocole {
  /** Réduction de dose en pour cent (0 = pleine dose). */
  reduction: number
}

export interface EntreeCure {
  lignes: LigneCure[]
  poids: number | null
  taille: number | null
  age: number | null
  sexe: string | null
  creatinine: number | null
  /** Jour du dosage de créatinine (AAAA-MM-JJ). */
  creatinineLe?: string | null
  pnn?: number | null
  plaquettes?: number | null
  /** Jour de la NFS. */
  nfsLe?: string | null
  /** Jour de la cure. */
  date: string
  cycle: number
  /** Poids de la cure 1 du même protocole, s'il y en a une. */
  poidsCure1?: number | null
  /** Jour de la cure précédente du même protocole. */
  precedenteLe?: string | null
}

export interface DoseCalculee extends LigneCure {
  /** En mg, arrondie ; null si incalculable (donnée manquante). */
  doseMg: number | null
  /** Pourquoi null. */
  manque?: string
}

export interface ResultatCure {
  surface: number | null
  clairance: number | null
  /** Clairance retenue pour Calvert (plafonnée). */
  dfgCalvert: number | null
  doses: DoseCalculee[]
  alertes: string[]
}

const MS_JOUR = 86_400_000
const ecartJours = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const jjmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const milliers = (v: number) => Math.round(v).toLocaleString('fr-FR').replace(/ | /g, ' ')

const SELS_DE_PLATINE = /carboplatine|cisplatine|oxaliplatine/i

export function calculerCure(e: EntreeCure): ResultatCure {
  const surface = surfaceCorporelle(e.poids, e.taille)
  const clairance = clairanceCockcroft(e.age, e.poids, e.creatinine, e.sexe)
  const dfgCalvert = clairance == null ? null : Math.min(clairance, PLAFOND_DFG_CALVERT)
  const alertes: string[] = []

  const doses: DoseCalculee[] = e.lignes.map((l) => {
    const facteur = 1 - Math.min(Math.max(l.reduction || 0, 0), 100) / 100
    let brute: number | null = null
    let manque: string | undefined
    if (!positif(l.dose)) manque = 'dose de référence à saisir'
    else if (l.unite === 'mg/m2') { if (surface == null) manque = 'poids et taille nécessaires'; else brute = l.dose * surface }
    else if (l.unite === 'mg/kg') { if (!positif(e.poids)) manque = 'poids nécessaire'; else brute = l.dose * e.poids }
    else if (l.unite === 'AUC') {
      brute = doseCalvert(l.dose, clairance)
      if (brute == null) manque = 'âge, sexe, poids et créatinine nécessaires'
    } else brute = l.dose
    const pas = positif(l.arrondi) ? l.arrondi : 1
    const doseMg = brute == null ? null : Math.round((brute * facteur) / pas) * pas
    return { ...l, doseMg, ...(manque ? { manque } : {}) }
  })

  // ── Bilan pré-cure ──
  if (e.pnn == null || e.plaquettes == null || !e.nfsLe) alertes.push('Pas de NFS récente enregistrée (PNN, plaquettes).')
  else {
    const age = ecartJours(e.nfsLe, e.date)
    if (age > 7) alertes.push(`NFS du ${jjmm(e.nfsLe)}, de plus de 7 jours.`)
    if (e.pnn < 1500) alertes.push(`PNN à ${milliers(e.pnn)}/mm³, sous le seuil habituel de 1 500/mm³.`)
    if (e.plaquettes < 100000) alertes.push(`Plaquettes à ${milliers(e.plaquettes)}/mm³, sous le seuil habituel de 100 000/mm³.`)
  }
  if (e.lignes.some((l) => SELS_DE_PLATINE.test(l.molecule) || l.unite === 'AUC')) {
    if (e.creatinine == null || !e.creatinineLe) alertes.push('Sel de platine sans créatinine enregistrée.')
    else if (ecartJours(e.creatinineLe, e.date) > 30) alertes.push(`Créatinine du ${jjmm(e.creatinineLe)}, de plus d’un mois, avec un sel de platine.`)
  }
  if (clairance != null && clairance < 60 && e.lignes.some((l) => /cisplatine/i.test(l.molecule))) {
    alertes.push(`Clairance à ${clairance} mL/min, sous 60 mL/min, avec du cisplatine.`)
  }
  if (clairance != null && clairance > PLAFOND_DFG_CALVERT && e.lignes.some((l) => l.unite === 'AUC')) {
    alertes.push(`Clairance de ${clairance} mL/min plafonnée à ${PLAFOND_DFG_CALVERT} mL/min pour la formule de Calvert.`)
  }
  if (positif(e.poidsCure1) && positif(e.poids)) {
    const ecart = Math.round(((e.poids - e.poidsCure1) / e.poidsCure1) * 100)
    if (Math.abs(ecart) >= 10) alertes.push(`Poids de ${String(e.poids).replace('.', ',')} kg : ${ecart > 0 ? '+' : ''}${ecart} % par rapport à la cure 1 (${String(e.poidsCure1).replace('.', ',')} kg).`)
  }
  if (surface != null && surface > 2.2) alertes.push(`Surface corporelle de ${String(surface).replace('.', ',')} m² : vérifier un éventuel plafonnement.`)
  if (e.precedenteLe && positif(e.cycle)) {
    const ecart = ecartJours(e.precedenteLe, e.date)
    if (ecart < e.cycle) alertes.push(`Cure à J${ecart} de la précédente (${jjmm(e.precedenteLe)}), pour un cycle de ${e.cycle} jours.`)
  }

  return { surface, clairance, dfgCalvert, doses, alertes }
}

/** « Oxaliplatine 85 mg/m² → 156 mg · IV 2 h · J1 (réduite de 20 %) ». */
export function ligneDose(d: DoseCalculee): string {
  const ref = d.unite === 'AUC' ? `AUC ${String(d.dose).replace('.', ',')}` : `${String(d.dose).replace('.', ',')} ${LIBELLE_UNITE[d.unite]}`
  const dose = d.doseMg == null ? `non calculée (${d.manque})` : `${milliers(d.doseMg)} mg`
  const reduction = d.reduction > 0 ? ` (réduite de ${d.reduction} %)` : ''
  return [`${d.molecule} ${d.unite === 'mg' ? '' : `${ref} → `}${dose}${reduction}`, d.administration, d.jours].filter(Boolean).join(' · ')
    + (d.note ? ` — ${d.note}` : '')
}
