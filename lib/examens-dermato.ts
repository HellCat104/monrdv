// BIOPSIES ET EXAMENS DERMATOLOGIQUES (phase 7, v117).
//
// Règles pures : aucune lecture de base ici. Les examens vivent dans le suivi
// des résultats existant (`resultats`, v81, créé pour la gastro) — les lignes
// du dermatologue portent `branche = 'dermato'`.
//
// L'étape d'un examen (prescrit, prélevé, envoyé, reçu, lu) et ses alertes ne
// se STOCKENT pas : elles se déduisent des dates et du statut, comme le
// « en retard » des suivis gastro. Un champ « en retard » n'est juste que si
// quelqu'un le met à jour tous les matins.

export type TypeExamen = 'anatomopathologie' | 'biologie' | 'microbiologie' | 'imagerie' | 'allergologie' | 'autre'

export const TYPES_EXAMEN: { valeur: TypeExamen; libelle: string; aide: string }[] = [
  { valeur: 'anatomopathologie', libelle: 'Anatomopathologie', aide: 'Biopsie, pièce d’exérèse' },
  { valeur: 'microbiologie', libelle: 'Microbiologie', aide: 'Prélèvement mycologique, bactériologique, viral' },
  { valeur: 'biologie', libelle: 'Biologie', aide: 'Analyses sanguines' },
  { valeur: 'imagerie', libelle: 'Imagerie', aide: 'Échographie, IRM…' },
  { valeur: 'allergologie', libelle: 'Allergologie', aide: 'Tests épicutanés, prick-tests' },
  { valeur: 'autre', libelle: 'Autre examen', aide: '' },
]

export function libelleTypeExamen(t: string | null | undefined): string {
  return TYPES_EXAMEN.find((x) => x.valeur === t)?.libelle ?? 'Examen'
}
export function estTypeExamen(v: unknown): v is TypeExamen {
  return TYPES_EXAMEN.some((t) => t.valeur === v)
}

/** L'annuaire des laboratoires est commun au cabinet (v93) ; « prothese » est
 *  la valeur des laboratoires dentaires existants. */
export type TypeLabo = 'prothese' | 'anatomopathologie' | 'biologie' | 'imagerie' | 'microbiologie' | 'autre'
export const TYPES_LABO: { valeur: TypeLabo; libelle: string }[] = [
  { valeur: 'anatomopathologie', libelle: 'Anatomopathologie' },
  { valeur: 'biologie', libelle: 'Biologie' },
  { valeur: 'microbiologie', libelle: 'Microbiologie' },
  { valeur: 'imagerie', libelle: 'Imagerie' },
  { valeur: 'autre', libelle: 'Autre' },
  { valeur: 'prothese', libelle: 'Prothèse dentaire' },
]
/** Le type de laboratoire proposé pour un type d'examen. */
export function typeLaboPour(t: TypeExamen | ''): TypeLabo {
  if (t === 'anatomopathologie' || t === 'biologie' || t === 'imagerie' || t === 'microbiologie') return t
  return 'autre'
}
/** La catégorie du document joint, dans les catégories existantes du dossier. */
export function categorieDocument(t: TypeExamen): 'biologie' | 'imagerie' | 'anatomopathologie' | 'autre' {
  if (t === 'anatomopathologie' || t === 'imagerie' || t === 'biologie') return t
  if (t === 'microbiologie') return 'biologie'
  return 'autre'
}

export interface Laboratoire {
  id: string
  nom: string
  telephone: string | null
  delai_jours: number | null
  type_labo: TypeLabo
}

export const COLONNES_EXAMEN =
  'id, patient_id, branche, type_resultat, libelle, statut, indication, laboratoire_id, laboratoire_nom, prescrit_le, preleve_le, envoye_le, attendu_le, recu_le, examine_le, lesion_id, acte_id, consultation_id, document_id, resultat, conclusion_medecin, decision, suivi_complementaire, suivi_fait_le, annule_le, motif_annulation, notes, created_at'

export type StatutExamen = 'attendu' | 'recu' | 'examine' | 'suivi_requis' | 'annule'

export interface Examen {
  id: string
  patient_id: string
  type_resultat: TypeExamen
  libelle: string
  statut: StatutExamen
  indication: string | null
  laboratoire_id: string | null
  laboratoire_nom: string | null
  prescrit_le: string | null
  preleve_le: string | null
  envoye_le: string | null
  attendu_le: string | null
  recu_le: string | null
  examine_le: string | null
  lesion_id: string | null
  acte_id: string | null
  consultation_id: string | null
  document_id: string | null
  resultat: string | null
  conclusion_medecin: string | null
  decision: string | null
  suivi_complementaire: string | null
  suivi_fait_le: string | null
  annule_le: string | null
  motif_annulation: string | null
  notes: string | null
  created_at: string
}

const STATUTS: StatutExamen[] = ['attendu', 'recu', 'examine', 'suivi_requis', 'annule']
const jour = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 10) : null)
const texte = (v: unknown) => (typeof v === 'string' ? v : null)

export function lireExamen(r: Record<string, unknown>): Examen {
  return {
    id: String(r.id), patient_id: String(r.patient_id),
    type_resultat: estTypeExamen(r.type_resultat) ? r.type_resultat : 'autre',
    libelle: String(r.libelle ?? ''),
    statut: STATUTS.includes(r.statut as StatutExamen) ? (r.statut as StatutExamen) : 'attendu',
    indication: texte(r.indication), laboratoire_id: texte(r.laboratoire_id), laboratoire_nom: texte(r.laboratoire_nom),
    prescrit_le: jour(r.prescrit_le), preleve_le: jour(r.preleve_le), envoye_le: jour(r.envoye_le),
    attendu_le: jour(r.attendu_le), recu_le: jour(r.recu_le), examine_le: texte(r.examine_le),
    lesion_id: texte(r.lesion_id), acte_id: texte(r.acte_id), consultation_id: texte(r.consultation_id),
    document_id: texte(r.document_id), resultat: texte(r.resultat), conclusion_medecin: texte(r.conclusion_medecin),
    decision: texte(r.decision), suivi_complementaire: texte(r.suivi_complementaire), suivi_fait_le: texte(r.suivi_fait_le),
    annule_le: texte(r.annule_le), motif_annulation: texte(r.motif_annulation), notes: texte(r.notes),
    created_at: String(r.created_at ?? ''),
  }
}

// ── Étapes ──────────────────────────────────────────────────────────────────

export type Etape = 'prescrit' | 'preleve' | 'envoye' | 'recu' | 'suivi' | 'lu' | 'annule'

export const LIBELLES_ETAPE: Record<Etape, string> = {
  prescrit: 'Prescrit',
  preleve: 'Prélevé',
  envoye: 'Résultat attendu',
  recu: 'Reçu, à lire',
  suivi: 'Lu, suivi à faire',
  lu: 'Lu',
  annule: 'Annulé',
}
export const COULEURS_ETAPE: Record<Etape, string> = {
  prescrit: 'bg-gray-100 text-gray-700',
  preleve: 'bg-sky-50 text-sky-700',
  envoye: 'bg-blue-50 text-blue-700',
  recu: 'bg-amber-100 text-amber-800',
  suivi: 'bg-red-50 text-red-700',
  lu: 'bg-green-50 text-green-700',
  annule: 'bg-gray-100 text-gray-500',
}

export function etapeExamen(e: Pick<Examen, 'statut' | 'preleve_le' | 'envoye_le' | 'suivi_fait_le'>): Etape {
  if (e.statut === 'annule') return 'annule'
  if (e.statut === 'suivi_requis') return e.suivi_fait_le ? 'lu' : 'suivi'
  if (e.statut === 'examine') return 'lu'
  if (e.statut === 'recu') return 'recu'
  if (e.envoye_le) return 'envoye'
  if (e.preleve_le) return 'preleve'
  return 'prescrit'
}

// ── Alertes ─────────────────────────────────────────────────────────────────

export type Alerte = 'retard' | 'non_lu' | 'suivi'

export const LIBELLES_ALERTE: Record<Alerte, string> = {
  retard: 'Résultat en retard',
  non_lu: 'Résultat reçu, pas encore lu',
  suivi: 'Suivi demandé, pas encore fait',
}

/** Les alertes d'un examen au jour donné : un résultat attendu dont la date
 *  de retour est passée ; un résultat reçu que le médecin n'a pas lu ; un
 *  suivi complémentaire demandé et pas encore fait. */
export function alertesExamen(e: Pick<Examen, 'statut' | 'attendu_le' | 'suivi_fait_le'>, aujourdhui: string): Alerte[] {
  const a: Alerte[] = []
  if (e.statut === 'attendu' && e.attendu_le && e.attendu_le < aujourdhui) a.push('retard')
  if (e.statut === 'recu') a.push('non_lu')
  if (e.statut === 'suivi_requis' && !e.suivi_fait_le) a.push('suivi')
  return a
}

export function nombreAlertes(examens: Pick<Examen, 'statut' | 'attendu_le' | 'suivi_fait_le'>[], aujourdhui: string): number {
  return examens.reduce((n, e) => n + (alertesExamen(e, aujourdhui).length > 0 ? 1 : 0), 0)
}

/** Jours de retard (0 s'il n'y en a pas). */
export function joursDeRetard(e: Pick<Examen, 'statut' | 'attendu_le'>, aujourdhui: string): number {
  if (e.statut !== 'attendu' || !e.attendu_le || e.attendu_le >= aujourdhui) return 0
  return Math.round((Date.parse(aujourdhui + 'T00:00:00Z') - Date.parse(e.attendu_le + 'T00:00:00Z')) / 86400000)
}

// ── Tableau de bord ─────────────────────────────────────────────────────────

export type ColonneTableau = 'prescrits' | 'preleves' | 'attendus' | 'recus' | 'consultes'

export const COLONNES_TABLEAU: { cle: ColonneTableau; libelle: string; aide: string }[] = [
  { cle: 'prescrits', libelle: 'Examens prescrits', aide: 'Pas encore prélevés' },
  { cle: 'preleves', libelle: 'Prélèvements effectués', aide: 'Pas encore envoyés au laboratoire' },
  { cle: 'attendus', libelle: 'Résultats attendus', aide: 'Envoyés, en attente du laboratoire' },
  { cle: 'recus', libelle: 'Résultats reçus', aide: 'À lire et valider' },
  { cle: 'consultes', libelle: 'Résultats consultés', aide: 'Lus ; suivis à faire en tête' },
]

const COLONNE_DE: Record<Etape, ColonneTableau | null> = {
  prescrit: 'prescrits', preleve: 'preleves', envoye: 'attendus', recu: 'recus', suivi: 'consultes', lu: 'consultes', annule: null,
}

/** Range les examens par colonne du tableau de bord. Dans chaque colonne :
 *  ceux qui ont une alerte d'abord, puis par date (la plus ancienne en tête,
 *  sauf les consultés : les plus récents en tête). */
export function rangerTableau<T extends Examen>(examens: T[], aujourdhui: string): Record<ColonneTableau, T[]> {
  const r: Record<ColonneTableau, T[]> = { prescrits: [], preleves: [], attendus: [], recus: [], consultes: [] }
  for (const e of examens) {
    const c = COLONNE_DE[etapeExamen(e)]
    if (c) r[c].push(e)
  }
  const cle = (e: Examen) => e.attendu_le ?? e.envoye_le ?? e.preleve_le ?? e.prescrit_le ?? e.created_at.slice(0, 10)
  for (const c of Object.keys(r) as ColonneTableau[]) {
    r[c].sort((a, b) => {
      const aa = alertesExamen(a, aujourdhui).length > 0 ? 0 : 1
      const bb = alertesExamen(b, aujourdhui).length > 0 ? 0 : 1
      if (aa !== bb) return aa - bb
      if (c === 'consultes') return (b.examine_le ?? '').localeCompare(a.examine_le ?? '')
      return cle(a).localeCompare(cle(b))
    })
  }
  return r
}

// ── Dates ───────────────────────────────────────────────────────────────────

export function ajouterJoursDate(d: string, n: number): string {
  const x = new Date(d + 'T00:00:00Z')
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}

/** La date de retour proposée : envoi (sinon prélèvement) + délai habituel
 *  du laboratoire. Rien si le délai n'est pas connu — une date inventée
 *  serait pire que rien (même règle que l'annuaire v93). */
export function dateRetourProposee(depart: string | null, delaiJours: number | null | undefined): string | null {
  if (!depart || !/^\d{4}-\d{2}-\d{2}$/.test(depart) || delaiJours == null || delaiJours < 0) return null
  return ajouterJoursDate(depart, delaiJours)
}

// ── Saisie ──────────────────────────────────────────────────────────────────

export interface SaisieExamen {
  type_resultat: TypeExamen | ''
  libelle: string
  indication: string
  lesion_id: string
  acte_id: string
  laboratoire_id: string
  laboratoire_nom: string
  prescrit_le: string
  preleve_le: string
  envoye_le: string
  attendu_le: string
  notes: string
}

export function saisieExamenVide(aujourdhui: string): SaisieExamen {
  return {
    type_resultat: '', libelle: '', indication: '', lesion_id: '', acte_id: '', laboratoire_id: '', laboratoire_nom: '',
    prescrit_le: aujourdhui, preleve_le: '', envoye_le: '', attendu_le: '', notes: '',
  }
}

export function saisieDepuisExamen(e: Examen): SaisieExamen {
  return {
    type_resultat: e.type_resultat, libelle: e.libelle, indication: e.indication ?? '', lesion_id: e.lesion_id ?? '',
    acte_id: e.acte_id ?? '', laboratoire_id: e.laboratoire_id ?? '', laboratoire_nom: e.laboratoire_nom ?? '',
    prescrit_le: e.prescrit_le ?? '', preleve_le: e.preleve_le ?? '', envoye_le: e.envoye_le ?? '',
    attendu_le: e.attendu_le ?? '', notes: e.notes ?? '',
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function problemesExamen(s: SaisieExamen): string[] {
  const p: string[] = []
  if (!estTypeExamen(s.type_resultat)) p.push('Choisissez le type d’examen.')
  if (!s.libelle.trim()) p.push('Donnez un intitulé à l’examen.')
  else if (s.libelle.trim().length > 200) p.push('Intitulé trop long (200 caractères).')
  if (s.indication.length > 500) p.push('Indication trop longue (500 caractères).')
  for (const [v, nom] of [[s.prescrit_le, 'prescription'], [s.preleve_le, 'prélèvement'], [s.envoye_le, 'envoi'], [s.attendu_le, 'retour attendu']] as const) {
    if (v && !DATE.test(v)) p.push(`Date de ${nom} invalide.`)
  }
  if (s.prescrit_le && s.preleve_le && s.preleve_le < s.prescrit_le) p.push('Le prélèvement ne peut pas précéder la prescription.')
  if (s.preleve_le && s.envoye_le && s.envoye_le < s.preleve_le) p.push('L’envoi ne peut pas précéder le prélèvement.')
  if (s.envoye_le && !s.preleve_le) p.push('Indiquez la date du prélèvement avant celle de l’envoi.')
  if (s.notes.length > 2000) p.push('Notes trop longues (2 000 caractères).')
  return p
}

/** La ligne écrite dans `resultats`. Le statut n'y figure pas : il avance par
 *  les gestes du médecin (résultat reçu, lecture validée, annulation). */
export function ligneExamen(s: SaisieExamen, doctorId: string, patientId: string): Record<string, unknown> {
  const t = (x: string) => x.trim() || null
  return {
    doctor_id: doctorId, patient_id: patientId, branche: 'dermato',
    type_resultat: s.type_resultat || 'autre', libelle: s.libelle.trim(),
    indication: t(s.indication), lesion_id: s.lesion_id || null, acte_id: s.acte_id || null,
    laboratoire_id: s.laboratoire_id || null, laboratoire_nom: t(s.laboratoire_nom),
    prescrit_le: s.prescrit_le || null, preleve_le: s.preleve_le || null, envoye_le: s.envoye_le || null,
    attendu_le: s.attendu_le || null, notes: t(s.notes),
  }
}

/** L'examen d'anatomopathologie proposé à l'enregistrement d'une biopsie :
 *  prescrit et prélevé le jour de l'acte, rattaché à l'acte et à sa lésion. */
export function examenDepuisBiopsie(
  acte: { id: string; libelle: string; date_acte: string; lesion_id: string | null; indication: string | null; localisation: string | null },
  doctorId: string, patientId: string,
): Record<string, unknown> {
  return {
    doctor_id: doctorId, patient_id: patientId, branche: 'dermato', statut: 'attendu',
    type_resultat: 'anatomopathologie',
    libelle: `Anatomopathologie — ${acte.libelle}`.slice(0, 200),
    indication: acte.indication || (acte.localisation ? `Biopsie : ${acte.localisation}` : null),
    acte_id: acte.id, lesion_id: acte.lesion_id,
    prescrit_le: acte.date_acte, preleve_le: acte.date_acte,
  }
}

// ── Lecture du résultat ─────────────────────────────────────────────────────

export interface SaisieLecture {
  conclusion: string
  decision: string
  suivi: string
  rappelLe: string
}

export function problemesLecture(s: SaisieLecture, aujourdhui: string): string[] {
  const p: string[] = []
  if (!s.conclusion.trim()) p.push('Notez votre lecture du résultat.')
  if (s.decision.length > 2000) p.push('Décision trop longue (2 000 caractères).')
  if (s.suivi.length > 1000) p.push('Suivi trop long (1 000 caractères).')
  if (s.rappelLe) {
    if (!DATE.test(s.rappelLe)) p.push('Date du rappel invalide.')
    else if (s.rappelLe < aujourdhui) p.push('Le rappel doit être daté d’aujourd’hui ou plus tard.')
    if (!s.suivi.trim()) p.push('Un rappel accompagne un suivi complémentaire : décrivez-le.')
  }
  return p
}

/** Les champs écrits à la validation de la lecture. Avec un suivi
 *  complémentaire, l'examen reste signalé tant que le suivi n'est pas fait. */
export function champsLecture(s: SaisieLecture): Record<string, unknown> {
  const suivi = s.suivi.trim() || null
  return {
    statut: suivi ? 'suivi_requis' : 'examine',
    conclusion_medecin: s.conclusion.trim(),
    decision: s.decision.trim() || null,
    suivi_complementaire: suivi,
  }
}

/** Le rappel de suivi (table des rappels existante) né d'un résultat. */
export function ligneRappelSuivi(e: Pick<Examen, 'id' | 'libelle'>, suivi: string, date: string, doctorId: string, patientId: string): Record<string, unknown> {
  return {
    doctor_id: doctorId, patient_id: patientId, due_date: date, status: 'pending',
    reason: `${suivi.trim()} (après : ${e.libelle})`.slice(0, 300), source_type: 'resultat', source_id: e.id,
  }
}

/** Messages lisibles pour les refus de la base (v117). */
export function messageErreurExamen(e: { code?: string; message?: string } | null | undefined, defaut: string): string {
  const m = e?.message ?? ''
  if (/a été lu/.test(m)) return 'Ce résultat a été lu : il ne se modifie plus.'
  if (/ne revient pas/.test(m)) return 'Un résultat lu ne revient pas en arrière.'
  if (/Seul un examen en attente/.test(m)) return 'Seul un examen dont le résultat n’est pas arrivé peut être annulé.'
  if (/précéder/.test(m)) return m
  if (/appartient pas|pas celui du cabinet/.test(m)) return 'Une référence choisie n’appartient pas à ce dossier.'
  return defaut
}
