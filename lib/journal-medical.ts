// Le journal des modifications médicales (migration v106) : ce que l'écran
// en dit, et comment il se filtre.
//
// Module PUR (ni base ni écran) : la route /api/journal/* et la rubrique
// « Historique des modifications » du dossier s'en servent, et il se teste
// seul (scripts/tests/journal-medical.test.mjs).
//
// Le journal stocke des codes (table, colonne, action) ; l'écran doit parler
// français. Une colonne inconnue ici s'affiche sous son nom technique plutôt
// que de disparaître : une modification ne doit jamais être cachée parce
// qu'on a oublié de lui donner un libellé.

// ── Les événements ──────────────────────────────────────────────────────────

export type ActionJournal =
  | 'creation' | 'modification' | 'suppression' | 'signature' | 'validation'
  | 'finalisation' | 'realisation' | 'correction' | 'annulation' | 'restauration'

export type RoleActeur = 'medecin' | 'secretaire' | 'patient' | 'systeme' | 'sql' | 'inconnu'

export interface EvenementJournal {
  id: string
  entite: string
  table_source: string
  entite_id: string
  action: ActionJournal
  champs: string[]
  motif: string | null
  motif_type: string | null
  acteur_user_id: string | null
  acteur_role: RoleActeur
  acteur_nom: string | null
  acteur_email: string | null
  origine: string
  cree_le: string
  avant?: Record<string, unknown> | null
  apres?: Record<string, unknown> | null
}

// ── Les filtres de l'écran ──────────────────────────────────────────────────

/** Les colonnes de la fiche qui relèvent des ANTÉCÉDENTS (hors allergies,
 *  qui ont leur propre filtre : c'est la donnée qui conditionne une
 *  prescription). */
export const CHAMPS_ANTECEDENTS = [
  'chronic_conditions', 'surgeries', 'family_history', 'current_treatments',
  'conditions', 'anamnese', 'vaccinations', 'vaccines', 'blood_group',
  'milestones', 'notes', 'gestational_age_weeks',
  'phototype', 'antecedents_dermato', 'traitements_anterieurs',
] as const

export type FiltreJournal =
  | 'tout' | 'consultations' | 'ordonnances' | 'antecedents' | 'allergies'
  | 'odontogramme' | 'plans' | 'documents'

export const FILTRES: { cle: FiltreJournal; libelle: string }[] = [
  { cle: 'tout', libelle: 'Toutes les modifications' },
  { cle: 'consultations', libelle: 'Consultations' },
  { cle: 'ordonnances', libelle: 'Ordonnances' },
  { cle: 'antecedents', libelle: 'Antécédents' },
  { cle: 'allergies', libelle: 'Allergies' },
  { cle: 'odontogramme', libelle: 'Odontogramme' },
  { cle: 'plans', libelle: 'Plans de traitement' },
  { cle: 'documents', libelle: 'Documents' },
]

/** Ce qu'un filtre retient : des entités, et pour la fiche, des colonnes. */
export interface CritereFiltre {
  entites?: string[]
  /** La fiche (entité « dossier ») : l'événement touche AU MOINS une de ces colonnes. */
  champsUnParmi?: string[]
}

export function critereDuFiltre(filtre: FiltreJournal): CritereFiltre {
  switch (filtre) {
    case 'consultations':
      return { entites: ['note', 'consultation', 'constantes', 'endoscopie', 'resultat', 'pathologie', 'vaccination', 'lesion'] }
    case 'ordonnances':
      return { entites: ['ordonnance'] }
    case 'antecedents':
      return { entites: ['dossier'], champsUnParmi: [...CHAMPS_ANTECEDENTS] }
    case 'allergies':
      return { entites: ['dossier'], champsUnParmi: ['allergies'] }
    case 'odontogramme':
      return { entites: ['odontogramme', 'parodontie'] }
    case 'plans':
      return { entites: ['plan_traitement', 'ligne_plan', 'acte', 'orthodontie', 'visite_ortho', 'prothese_labo', 'feuille_soins', 'produit_acte', 'protocole', 'seance'] }
    case 'documents':
      return { entites: ['document', 'certificat', 'consentement_photo'] }
    default:
      return {}
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const JOUR = /^\d{4}-\d{2}-\d{2}$/
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:\d{2})?)$/
const ROLES: RoleActeur[] = ['medecin', 'secretaire', 'patient', 'systeme', 'sql', 'inconnu']

export interface Curseur { instant: string; id: string }

/** « 2026-12-06T10:00:00.000Z_<uuid> » ↔ { instant, id }. */
export function encoderCurseur(c: Curseur): string {
  return `${c.instant}_${c.id}`
}

export function lireCurseur(texte: string | null): Curseur | null {
  if (!texte) return null
  const i = texte.lastIndexOf('_')
  if (i <= 0) return null
  const instant = texte.slice(0, i)
  const id = texte.slice(i + 1)
  // L'instant est gardé TEL QUEL (microsecondes comprises) : le repasser
  // par Date le tronquerait à la milliseconde, et les événements tombés dans
  // la milliseconde coupée seraient sautés d'une page à l'autre.
  if (!UUID.test(id) || !INSTANT.test(instant)) return null
  return { instant, id }
}

export interface Requete {
  filtre: FiltreJournal
  /** Un utilisateur précis (son identifiant)… */
  acteur: string | null
  /** …ou un rôle (« systeme » n'a pas d'identifiant). */
  role: RoleActeur | null
  du: string | null
  au: string | null
  /** Pagination : les événements STRICTEMENT plus anciens que le dernier lu
   *  (instant, puis identifiant pour départager deux événements simultanés). */
  curseur: Curseur | null
  taille: number
}

/** Lit et VALIDE les paramètres de la requête : rien d'arbitraire ne part en base. */
export function lireRequete(params: URLSearchParams): Requete {
  const filtre = params.get('filtre') as FiltreJournal | null
  const acteur = params.get('acteur')
  const role = params.get('role') as RoleActeur | null
  const du = params.get('du')
  const au = params.get('au')
  const curseur = params.get('curseur')
  const taille = Number(params.get('taille'))
  return {
    filtre: filtre && FILTRES.some((f) => f.cle === filtre) ? filtre : 'tout',
    acteur: acteur && UUID.test(acteur) ? acteur : null,
    role: role && ROLES.includes(role) ? role : null,
    du: du && JOUR.test(du) ? du : null,
    au: au && JOUR.test(au) ? au : null,
    curseur: lireCurseur(curseur),
    taille: Number.isInteger(taille) && taille >= 5 && taille <= 100 ? taille : 30,
  }
}

/** Bornes d'une période saisie en jours du Maroc, en instants UTC.
 *  « Au 6 décembre » inclut toute la journée du 6. Le Maroc est en UTC+1
 *  toute l'année depuis 2018 (sauf pendant le ramadan, UTC+0) : on prend +1,
 *  l'écart d'une heure en ramadan ne fait déborder la période que d'une heure. */
export function bornesPeriode(du: string | null, au: string | null): { depuis: string | null; jusqua: string | null } {
  const depuis = du ? new Date(`${du}T00:00:00+01:00`).toISOString() : null
  let jusqua: string | null = null
  if (au) {
    const fin = new Date(`${au}T00:00:00+01:00`)
    fin.setUTCDate(fin.getUTCDate() + 1)
    jusqua = fin.toISOString()
  }
  return { depuis, jusqua }
}

// ── Les libellés ────────────────────────────────────────────────────────────

const ENTITES: Record<string, string> = {
  dossier: 'Dossier médical',
  note: 'Note de consultation',
  ordonnance: 'Ordonnance',
  consultation: 'Consultation',
  endoscopie: 'Endoscopie',
  resultat: 'Résultat d’examen',
  pathologie: 'Pathologie suivie',
  constantes: 'Constantes',
  certificat: 'Certificat',
  vaccination: 'Vaccination',
  document: 'Document',
  odontogramme: 'Odontogramme',
  acte: 'Acte',
  plan_traitement: 'Plan de traitement',
  ligne_plan: 'Ligne du plan de traitement',
  parodontie: 'Relevé parodontal',
  orthodontie: 'Traitement orthodontique',
  visite_ortho: 'Visite d’orthodontie',
  prothese_labo: 'Travail de laboratoire',
  feuille_soins: 'Feuille de soins',
  lesion: 'Lésion suivie (cartographie)',
  consentement_photo: 'Consentement à la photographie',
  produit_acte: 'Produit utilisé pendant un acte',
  protocole: 'Protocole de soins',
  seance: 'Séance de protocole',
}

export function libelleEntite(entite: string): string {
  return ENTITES[entite] ?? entite
}

const ACTIONS: Record<ActionJournal, string> = {
  creation: 'Création',
  modification: 'Modification',
  suppression: 'Suppression',
  signature: 'Signature',
  validation: 'Validation',
  finalisation: 'Finalisation',
  realisation: 'Passage à « réalisé »',
  correction: 'Correction',
  annulation: 'Annulation',
  restauration: 'Restauration',
}

export function libelleAction(action: string): string {
  return ACTIONS[action as ActionJournal] ?? action
}

/** Le libellé d'un événement : un document RETIRÉ (v108) n'est pas supprimé,
 *  et l'écran ne doit pas le laisser croire. */
export function libelleEvenement(ev: { action: string; champs?: string[] | null }): string {
  if ((ev.champs ?? []).includes('archive_le')) {
    if (ev.action === 'suppression') return 'Retrait du dossier'
    if (ev.action === 'restauration') return 'Remise dans le dossier'
  }
  return libelleAction(ev.action)
}

/** L'action qui gouverne l'affichage du comparatif : une ligne entière
 *  (création, suppression réelle) ou un avant / après (tout le reste, y
 *  compris le retrait d'un document, qui est une modification). */
export function modeComparatif(ev: { action: string }, avant: unknown, apres: unknown): string {
  if (avant && apres) return 'modification'
  return ev.action
}

const ROLES_LIBELLES: Record<RoleActeur, string> = {
  medecin: 'Médecin',
  secretaire: 'Secrétaire',
  patient: 'Patient',
  systeme: 'Système (automatique)',
  sql: 'Administrateur de la base',
  inconnu: 'Utilisateur non identifié',
}

export function libelleRole(role: string): string {
  return ROLES_LIBELLES[role as RoleActeur] ?? role
}

const MOTIFS: Record<string, string> = {
  obsolete: 'N’est plus d’actualité',
  erronee: 'Saisie erronée',
  correction: 'Correction',
  autre: 'Autre',
}

export function libelleTypeMotif(type: string | null): string | null {
  return type ? (MOTIFS[type] ?? type) : null
}

const CHAMPS: Record<string, string> = {
  // Fiche patient
  allergies: 'Allergies',
  chronic_conditions: 'Maladies chroniques',
  current_treatments: 'Traitements en cours',
  surgeries: 'Antécédents chirurgicaux',
  family_history: 'Antécédents familiaux',
  vaccinations: 'Vaccinations',
  vaccines: 'Vaccins',
  conditions: 'Pathologies (étiquettes)',
  anamnese: 'Anamnèse',
  blood_group: 'Groupe sanguin',
  milestones: 'Repères de développement',
  notes: 'Notes',
  gestational_age_weeks: 'Terme de naissance (semaines)',
  phototype: 'Phototype',
  antecedents_dermato: 'Antécédents dermatologiques',
  traitements_anterieurs: 'Traitements déjà essayés',
  // Communs
  note: 'Note',
  content: 'Contenu',
  statut: 'Statut',
  status: 'Statut',
  motif: 'Motif',
  signed_at: 'Signée le',
  appointment_id: 'Rendez-vous',
  patient_id: 'Patient',
  // Consultation
  histoire: 'Histoire de la maladie',
  symptomes: 'Symptômes',
  antecedents: 'Antécédents',
  mesures: 'Mesures',
  examen_clinique: 'Examen clinique',
  hypotheses: 'Hypothèses',
  diagnostic: 'Diagnostic',
  examens_demandes: 'Examens demandés',
  traitement: 'Traitement',
  conduite: 'Conduite à tenir',
  recommandations: 'Recommandations',
  prochain_controle: 'Prochain contrôle',
  validee_le: 'Validée le',
  dents: 'Dents',
  materiaux: 'Matériaux',
  // Actes, plans
  libelle: 'Libellé',
  label: 'Libellé',
  code: 'Code',
  prix: 'Prix',
  unit_price: 'Prix unitaire',
  quantity: 'Quantité',
  faces: 'Faces',
  remarque: 'Remarque',
  date_acte: 'Date de l’acte',
  tooth: 'Dent',
  done: 'Réalisé',
  done_at: 'Réalisé le',
  // Documents
  file_name: 'Nom du fichier',
  file_path: 'Fichier',
  file_type: 'Type de fichier',
  type_image: 'Type d’image',
  date_examen: 'Date de l’examen',
  // Constantes
  values: 'Valeurs',
  measured_at: 'Mesurées le',
  // Certificat
  title: 'Titre',
  type: 'Type',
  // Odontogramme
  teeth: 'Dents',
  // Retrait d'un document (v108)
  archive_le: 'Retiré du dossier le',
  archive_par: 'Retiré par (compte)',
  archive_par_nom: 'Retiré par',
  motif_archive: 'Motif du retrait',
  motif_archive_type: 'Raison du retrait',
  // Consultation dermatologique (v113)
  type_visite: 'Type de visite',
  motifs_secondaires: 'Motifs secondaires',
  debut_troubles: 'Début des troubles',
  evolution: 'Évolution',
  facteurs_declenchants: 'Facteurs déclenchants',
  traitements_en_cours: 'Traitements en cours',
  reponse_traitements: 'Réponse aux traitements',
  effets_indesirables: 'Effets indésirables',
  examen_cutane: 'Examen cutané (lésions)',
  // v115 (phase 5 dermatologie)
  diagnostics_cim: 'Diagnostics codés (CIM-11)',
  scores: 'Scores',
  code_cim: 'Code CIM-11',
  libelle_cim: 'Intitulé CIM-11',
  version_cim: 'Version de la CIM',
  diagnostics_secondaires: 'Diagnostics secondaires',
  diagnostic_differentiel: 'Diagnostic différentiel',
  actes: 'Actes',
  // Cartographie et photographies (v114)
  numero: 'Numéro de la lésion',
  vue: 'Vue du schéma',
  zone: 'Zone',
  x: 'Position (horizontale)',
  y: 'Position (verticale)',
  description: 'Description',
  taille: 'Taille',
  decouverte_le: 'Notée le',
  consultation_id: 'Consultation',
  retiree_le: 'Retirée du suivi le',
  motif_retrait: 'Motif du retrait',
  mode: 'Forme du consentement',
  portee: 'Portée du consentement',
  recueilli_le: 'Recueilli le',
  document_id: 'Formulaire joint',
  retire_le: 'Retiré le',
  categorie: 'Catégorie',
  legende: 'Légende',
  mesure: 'Mesure',
  annotations: 'Repères sur la photo',
  sensible: 'Photo sensible (floutée)',
  consentement_id: 'Consentement',
  miniature_path: 'Vignette',
  lesion_id: 'Lésion',
  // Actes et protocoles dermatologiques (v116)
  type_acte: 'Type d’acte',
  categorie_acte: 'Catégorie (médical / esthétique)',
  indication: 'Indication',
  localisation: 'Localisation',
  compte_rendu: 'Compte rendu',
  cout: 'Autres frais',
  ajoute_au_rdv_le: 'Prix ajouté au rendez-vous le',
  motif_annulation: 'Motif de l’annulation',
  acte_id: 'Acte',
  article_id: 'Article du stock',
  nom: 'Nom',
  lot: 'Numéro de lot',
  peremption: 'Péremption',
  quantite: 'Quantité',
  unite: 'Unité',
  sortie_stock: 'Sorti du stock',
  // Lots et coûts (v118)
  stock_lot_id: 'Lot du stock',
  cout_unitaire: 'Prix d’achat unitaire',
  intitule: 'Intitulé',
  frequence_jours: 'Intervalle (jours)',
  date_debut: 'Date de début',
  prix_convenu: 'Prix convenu',
  observations: 'Observations',
  motif_arret: 'Motif de l’arrêt',
  protocole_id: 'Protocole',
  date_prevue: 'Date prévue',
  realisee_le: 'Réalisée le',
  observation: 'Observation',
  // Résultats d'examens (v81) et biopsies et examens dermatologiques (v117)
  type_resultat: 'Type d’examen',
  attendu_le: 'Retour attendu le',
  recu_le: 'Reçu le',
  examine_le: 'Lu le',
  conclusion_medecin: 'Lecture du médecin',
  branche: 'Spécialité',
  laboratoire_id: 'Laboratoire',
  laboratoire_nom: 'Nom du laboratoire',
  prescrit_le: 'Prescrit le',
  preleve_le: 'Prélevé le',
  envoye_le: 'Envoyé le',
  resultat: 'Résultat',
  decision: 'Décision médicale',
  suivi_complementaire: 'Suivi complémentaire',
  suivi_fait_le: 'Suivi fait le',
  annule_le: 'Annulé le',
}

/** « teeth.16 » → « Dent 16 » ; une colonne inconnue garde son nom. */
export function libelleChamp(champ: string): string {
  const dent = /^teeth\.(\d{2})$/.exec(champ)
  if (dent) return `Dent ${dent[1]}`
  return CHAMPS[champ] ?? champ
}

// ── Le résumé d'une ligne ──────────────────────────────────────────────────

/** « Allergies, Traitements en cours » — au plus trois, puis « +2 ». */
export function resumeChamps(champs: string[], max = 3): string {
  const lisibles = champs.filter((c) => c !== 'teeth').map(libelleChamp)
  if (lisibles.length <= max) return lisibles.join(', ')
  return `${lisibles.slice(0, max).join(', ')} +${lisibles.length - max}`
}

// ── Le comparatif avant / après ────────────────────────────────────────────

export interface LigneComparatif {
  champ: string
  libelle: string
  avant: string
  apres: string
  change: boolean
}

/** Une valeur lisible : texte tel quel, vide = « — », objet en JSON indenté. */
export function valeurLisible(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return v ? String(v) : (v === false ? 'non' : '0')
  if (Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number')) {
    return v.length === 0 ? '—' : v.join(', ')
  }
  return JSON.stringify(v, null, 2)
}

/**
 * Les lignes du comparatif. L'odontogramme est déplié dent par dent : la
 * colonne `teeth` du journal ne porte que les dents qui ont changé.
 */
export function comparatif(
  avant: Record<string, unknown> | null | undefined,
  apres: Record<string, unknown> | null | undefined,
): LigneComparatif[] {
  const a = avant ?? {}
  const b = apres ?? {}
  const lignes: LigneComparatif[] = []
  const cles = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
  for (const cle of cles) {
    if (cle === 'teeth' && isObjet(a[cle] ?? b[cle])) {
      const da = (a[cle] ?? {}) as Record<string, unknown>
      const db = (b[cle] ?? {}) as Record<string, unknown>
      const dents = Array.from(new Set([...Object.keys(da), ...Object.keys(db)])).sort()
      for (const d of dents) {
        const va = valeurLisible(da[d])
        const vb = valeurLisible(db[d])
        lignes.push({ champ: `teeth.${d}`, libelle: libelleChamp(`teeth.${d}`), avant: va, apres: vb, change: va !== vb })
      }
      continue
    }
    const va = valeurLisible(a[cle])
    const vb = valeurLisible(b[cle])
    lignes.push({ champ: cle, libelle: libelleChamp(cle), avant: va, apres: vb, change: va !== vb })
  }
  return lignes
}

function isObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// ── Ce que l'écran montre d'un événement ───────────────────────────────────

/** Les colonnes qui ne disent rien au praticien : des identifiants, des
 *  empreintes. Masquées à la CRÉATION et à la SUPPRESSION, où le journal
 *  porte la ligne entière ; une MODIFICATION les montre toujours — un
 *  changement ne doit jamais disparaître de l'écran. */
export const CHAMPS_TECHNIQUES = [
  'id', 'doctor_id', 'patient_id', 'cabinet_id', 'racine_id', 'remplace_id',
  'empreinte', 'finalisee_par', 'annulee_par', 'created_by', 'auth_user_id',
  'user_id', 'version_precedente_id',
] as const

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Un identifiant interne se lit « référence interne …a1b2c3 » : assez pour
 *  voir qu'il a changé, sans faire croire qu'il veut dire quelque chose. */
export function valeurPourEcran(v: string): string {
  return RE_UUID.test(v) ? `Référence interne …${v.slice(-6)}` : v
}

/** Les lignes du comparatif à AFFICHER pour une action donnée. */
export function lignesAffichees(lignes: LigneComparatif[], action: string): LigneComparatif[] {
  const ligneEntiere = action === 'creation' || action === 'suppression'
  return lignes
    .filter((l) => !ligneEntiere || (
      !(CHAMPS_TECHNIQUES as readonly string[]).includes(l.champ)
      && (action === 'creation' ? l.apres : l.avant) !== '—'
    ))
    .map((l) => ({ ...l, avant: valeurPourEcran(l.avant), apres: valeurPourEcran(l.apres) }))
    // Ce qui a changé d'abord : c'est ce qu'on vient chercher.
    .sort((a, b) => Number(b.change) - Number(a.change))
}

/** Un texte de plusieurs lignes (une ordonnance, une note) se compare ligne à
 *  ligne ; une valeur courte se lit d'un coup d'œil dans deux colonnes. */
export function estTexteLong(l: Pick<LigneComparatif, 'avant' | 'apres'>): boolean {
  return l.avant.includes('\n') || l.apres.includes('\n') || l.avant.length > 120 || l.apres.length > 120
}

/** Les titres des deux colonnes selon l'action. */
export function titresColonnes(action: string): { avant: string | null; apres: string | null } {
  if (action === 'creation') return { avant: null, apres: 'Valeur enregistrée' }
  if (action === 'suppression') return { avant: 'Valeur supprimée', apres: null }
  return { avant: 'Ancienne valeur', apres: 'Nouvelle valeur' }
}

/** Le filtre « utilisateur » de l'écran : une personne (u:<id>) ou un rôle
 *  sans compte (r:systeme). Vide = tout le monde. */
export interface FiltresEcran {
  filtre: FiltreJournal
  qui: string
  du: string
  au: string
}

/** La requête envoyée à /api/journal/patient/[id] pour ces filtres. */
export function requeteJournal(f: FiltresEcran, curseur: string | null = null): string {
  const p = new URLSearchParams()
  if (f.filtre !== 'tout') p.set('filtre', f.filtre)
  if (f.qui.startsWith('u:')) p.set('acteur', f.qui.slice(2))
  else if (f.qui.startsWith('r:')) p.set('role', f.qui.slice(2))
  if (f.du) p.set('du', f.du)
  if (f.au) p.set('au', f.au)
  if (curseur) p.set('curseur', curseur)
  return p.toString()
}

/** « 06/12/2026 à 10:42 », à l'heure du Maroc quel que soit l'appareil. */
export function formaterInstant(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const opts = { timeZone: 'Africa/Casablanca' } as const
  const jour = d.toLocaleDateString('fr-FR', { ...opts, day: '2-digit', month: '2-digit', year: 'numeric' })
  const heure = d.toLocaleTimeString('fr-FR', { ...opts, hour: '2-digit', minute: '2-digit' })
  return `${jour} à ${heure}`
}

/** D'où vient le geste, quand ce n'est pas l'écran : utile pour lire une
 *  modification que personne ne se souvient d'avoir faite. */
export function libelleOrigine(origine: string): string | null {
  if (origine === 'serveur') return 'via le serveur de l’application'
  if (origine === 'automatisme') return 'traitement automatique'
  if (origine === 'sql') return 'directement dans la base'
  return null
}
