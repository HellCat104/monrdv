// Types principaux de l'application MonRDV

export interface Doctor {
  id: string
  name: string
  email: string
  phone: string
  specialty: string          // spécialité principale (titre)
  specialties?: string[] | null  // toutes les spécialités (inclut la principale)
  slug: string
  city?: string
  address?: string
  // Coordonnées GPS du cabinet (v60) — publiées dans le balisage schema.org
  // `geo` de la fiche publique. Nulles tant que le médecin ne les a pas
  // renseignées : jamais devinées.
  latitude?: number | null
  longitude?: number | null
  // Lien de carte du cabinet (v61) — alimente le bouton « Y aller ». Posé même
  // quand les coordonnées n'ont pas pu être lues du lien partagé.
  map_url?: string | null
  photo_url?: string
  bio?: string | null
  status?: string
  subscription_status?: string
  // Forfait : 'agenda' (149 DH, RDV seuls) | 'complet' (249 DH, cabinet complet)
  plan?: 'agenda' | 'complet'
  pending_plan?: 'agenda' | 'complet' | null  // demande de changement à confirmer
  price_hidden?: boolean                       // masque les tarifs (médecins pilotes)
  cnom_number?: string
  // Identifiants légaux (facture marocaine)
  ice?: string | null
  inpe?: string | null
  // Coordonnées de contact publiques (affichées aux patients)
  whatsapp?: string | null
  public_email?: string | null
  has_secretary?: boolean
  prescription_favorites?: string[] | null
  // Constantes vitales suivies (null = défaut selon spécialité, [] = aucune)
  enabled_vitals?: string[] | null
  // Constantes personnalisées créées par le médecin (ex. HbA1c, INR, créatinine…)
  custom_vitals?: VitalDef[] | null
  working_hours: WorkingHours
  appointment_duration: number // en minutes : 15, 20 ou 30
  // Heures d'avance minimum pour réserver en ligne (0 = immédiat, 24 = dès demain)
  booking_lead_hours?: number
  // Tarifs des motifs visibles des patients sur la page de réservation
  show_prices?: boolean
  // Liste d'attente (v56) : prévenir par e-mail quand un créneau se libère plus tôt
  waitlist_enabled?: boolean
  created_at: string
}

export interface BlockedDate {
  id: string
  doctor_id: string
  date: string   // YYYY-MM-DD
  // Horaires (v28) : les deux nuls = journée entière fermée (congé) ;
  // renseignés = seule cette plage est bloquée.
  start_time: string | null
  end_time: string | null
  reason: string | null
  created_at: string
}

export interface WorkingHours {
  monday: DaySchedule
  tuesday: DaySchedule
  wednesday: DaySchedule
  thursday: DaySchedule
  friday: DaySchedule
  saturday: DaySchedule
  sunday: DaySchedule
}

export interface TimeBreak {
  start: string // format HH:mm
  end: string   // format HH:mm
}

export interface DaySchedule {
  enabled: boolean
  start: string // format HH:mm
  end: string   // format HH:mm
  breaks?: TimeBreak[] // pauses multiples (déjeuner, etc.)
  // Ancien format (compatibilité) — ne plus utiliser, lu via getDayBreaks()
  breakStart?: string
  breakEnd?: string
}

// Pourquoi une adresse e-mail ne reçoit plus rien (migration v59), rapporté
// par le webhook Resend. Un code, pas une phrase : l'écran choisit les mots
// (components/shared/AlerteAdresseEmail.tsx).
//   bounced    : refus définitif du serveur destinataire (adresse inexistante)
//   complained : le destinataire a classé un message comme indésirable
//   suppressed : Resend n'a pas tenté l'envoi, l'adresse ayant déjà échoué
export type EmailBounceReason = 'bounced' | 'complained' | 'suppressed'

export interface Patient {
  id: string
  doctor_id: string
  first_name: string
  last_name: string
  phone: string
  email?: string | null
  // Posés par le webhook Resend, effacés par la base dès que l'adresse change
  // (trigger v59). Absents tant que la migration n'est pas passée.
  email_bounced_at?: string | null
  email_bounce_reason?: EmailBounceReason | null
  age?: number | null
  birth_date?: string | null // date de naissance (YYYY-MM-DD) — âge précis + courbes
  sex?: 'M' | 'F' | null    // sexe (couloirs OMS des courbes de croissance)
  gestational_age_weeks?: number | null // terme de naissance (SA) — âge corrigé si < 37
  is_child?: boolean | null  // fiche enfant créée depuis un compte parent
  parent1_name?: string | null // parent / tuteur 1 (pédiatrie, facultatif)
  parent2_name?: string | null // parent / tuteur 2 (pédiatrie, facultatif)
  parent1_phone?: string | null
  parent2_phone?: string | null
  primary_contact?: 'parent1' | 'parent2' | null // qui prévenir en priorité
  family_id?: string | null    // fratrie : même family_id = même famille
  blood_group?: string | null // A+, A-, B+, … O-
  cin?: string | null       // carte d'identité nationale (Maroc)
  address?: string | null   // adresse postale (courriers, factures)
  mutuelle?: string | null  // CNSS / CNOPS / assurance privée…
  // Dossier médical enrichi (antécédents structurés)
  allergies?: string | null
  chronic_conditions?: string | null      // maladies chroniques
  // Étiquettes de pathologie (v72) : elles servent à RETROUVER une cohorte
  // (« tous mes diabétiques »), là où chronic_conditions garde la nuance
  // clinique en texte libre. Les deux coexistent, aucune ne remplace l'autre.
  // Facultatif : la colonne est absente tant que la v72 n'est pas passée.
  conditions?: string[] | null
  surgeries?: string | null               // antécédents chirurgicaux
  current_treatments?: string | null      // traitements de fond
  // Anamnèse médicale structurée (v87) : { "<question>": { "r": "oui|non|inconnu", "p": "précision" } }.
  // Les champs de texte libre ci-dessus restent la source principale ; celle-ci
  // est RELUE PAR LE LOGICIEL pour alerter avant un acte. Facultatif : la
  // colonne est absente tant que la v87 n'est pas passée.
  anamnese?: Record<string, { r?: string; p?: string }> | null
  anamnese_maj?: string | null            // date de dernière confirmation
  vaccinations?: string | null            // vaccins / statut vaccinal (texte libre)
  vaccines?: Record<string, string> | null // calendrier vaccinal structuré (pédiatrie)
  milestones?: Record<string, { s: 'ok' | 'ko'; d: string }> | null // repères de développement (pédiatrie)
  notes?: string | null
  created_at: string
}

// Motif de consultation configurable par le médecin (durée propre)
export interface ConsultationType {
  id: string
  doctor_id: string
  name: string
  duration_minutes: number
  default_price?: number | null // tarif pré-rempli à l'encaissement
  /** Clé de couleur du motif dans l'agenda (v98). Absente = pas de couleur :
   *  le rendez-vous garde son apparence par défaut. Voir lib/motifs-couleurs. */
  couleur?: string | null
  /** La famille du motif (v86) : « Endodontie », « Prothèse et esthétique »…
   *  Elle range la liste des Paramètres et le menu « Motif » de la création
   *  d'un rendez-vous ; elle porte aussi la couleur de toute la famille. */
  categorie?: string | null
  /** Ce rendez-vous dépend d'un travail de laboratoire (v86). */
  labo?: boolean | null
  /** Réservable EN LIGNE par le patient (v86). Faux = le cabinet seul le
   *  pose. À ne pas confondre avec `acte`, qui désigne une ligne de
   *  facturation et non un rendez-vous. */
  rdv?: boolean | null
  /** Ligne du catalogue d'actes facturables (v86), pas un motif d'agenda. */
  acte?: boolean | null
  active: boolean
  created_at: string
}

// Note de consultation (historique chronologique du dossier patient)
export interface ConsultationNote {
  id: string
  doctor_id: string
  patient_id: string
  appointment_id?: string | null
  note: string
  signed_at?: string | null  // signée = verrouillée (non modifiable/supprimable)
  created_at: string
}

// Ordonnance imprimable
export interface Prescription {
  id: string
  doctor_id: string
  patient_id: string
  appointment_id?: string | null
  content: string
  created_at: string
  // Versions (v107) — absentes avant la migration.
  statut?: 'brouillon' | 'finalisee' | 'remplacee' | 'annulee' | null
  version?: number | null
  racine_id?: string | null
  remplace_id?: string | null
  motif_correction?: string | null
  finalisee_le?: string | null
  finalisee_par_nom?: string | null
  annulee_le?: string | null
  motif_annulation?: string | null
}

// Certificat médical émis (contenu figé à l'émission — archive)
export interface Certificate {
  id: string
  doctor_id: string
  patient_id: string
  type: string
  title: string
  motif?: string | null
  content: string
  created_at: string
}

// Dépense / charge du cabinet
export interface Expense {
  id: string
  doctor_id: string
  date: string        // YYYY-MM-DD
  label: string
  category?: string | null
  receipt_path?: string | null   // pièce justificative (bucket expense-receipts)
  amount: number
  // Échéance issue d'une charge fixe : modèle d'origine et mois couvert.
  recurring_id?: string | null
  period_month?: string | null   // 1er du mois, YYYY-MM-DD
  created_at: string
}

// Charge fixe (loyer, salaires, eau…) : le modèle, dont chaque mois découle
// une dépense ordinaire. Voir migration v48.
export interface RecurringExpense {
  id: string
  doctor_id: string
  label: string
  amount: number
  category?: string | null
  day_of_month: number   // 1 à 28
  start_month: string    // 1er du premier mois couvert
  end_month?: string | null
  active: boolean
  last_generated_month?: string | null
  created_at: string
}

// Facture d'avoir (annule/corrige une facture émise — conformité fiscale MA)
export interface CreditNote {
  id: string
  doctor_id: string
  appointment_id?: string | null
  credit_no?: string | null         // AV-AAAA-NNNN (attribué par trigger)
  original_invoice_no: string       // facture annulée
  patient_name?: string | null
  amount: number
  reason?: string | null
  created_at: string
}

// Rappel de suivi ("revenez dans X mois")
// 'a_rappeler' (v71) : le rappel est dû mais le patient n'a pas d'adresse —
// personne ne le préviendra à notre place, c'est au cabinet d'appeler. Il est
// donc OUVERT, au même titre que 'pending', partout où le praticien agit.
export type RecallStatus = 'pending' | 'a_rappeler' | 'sent' | 'done' | 'cancelled'

/** Les statuts sur lesquels il reste quelque chose à faire. */
export const RECALL_OUVERTS: RecallStatus[] = ['pending', 'a_rappeler']
export interface Recall {
  id: string
  doctor_id: string
  patient_id: string
  due_date: string        // YYYY-MM-DD
  reason: string | null
  status: RecallStatus
  sent_at: string | null
  created_at: string
}

// Mesure de constantes vitales (valeurs flexibles en JSON)
export interface VitalSign {
  id: string
  doctor_id: string
  patient_id: string
  measured_at: string
  values: Record<string, number>
  created_at: string
}

// Catalogue des constantes disponibles
export interface VitalDef {
  key: string
  label: string
  unit: string
  step?: number
}

export const VITAL_DEFS: VitalDef[] = [
  { key: 'weight',             label: 'Poids',                unit: 'kg',   step: 0.1 },
  { key: 'height',             label: 'Taille',               unit: 'cm',   step: 0.5 },
  { key: 'temperature',        label: 'Température',          unit: '°C',   step: 0.1 },
  { key: 'systolic',           label: 'Tension systolique',  unit: 'mmHg', step: 1 },
  { key: 'diastolic',          label: 'Tension diastolique', unit: 'mmHg', step: 1 },
  { key: 'heart_rate',         label: 'Fréquence cardiaque', unit: 'bpm',  step: 1 },
  { key: 'respiratory_rate',   label: 'Fréquence respiratoire', unit: '/min', step: 1 },
  { key: 'spo2',               label: 'SpO₂',                 unit: '%',    step: 1 },
  { key: 'blood_glucose',      label: 'Glycémie',             unit: 'g/L',  step: 0.01 },
  { key: 'head_circumference', label: 'Périmètre crânien',   unit: 'cm',   step: 0.5 },
  { key: 'pain',               label: 'Douleur',              unit: '/10',  step: 1 },
]

// Constantes proposées par défaut selon la spécialité.
// Spécialité absente de la table → aucune constante par défaut (ex: dentiste,
// dermatologue, psychiatre…). Le médecin peut toujours les activer dans Réglages.
export const DEFAULT_VITALS_BY_SPECIALTY: Record<string, string[]> = {
  'Médecin généraliste':          ['weight', 'height', 'systolic', 'diastolic', 'heart_rate', 'temperature', 'spo2'],
  'Cardiologue':                  ['weight', 'height', 'systolic', 'diastolic', 'heart_rate', 'spo2'],
  'Pédiatre':                     ['weight', 'height', 'head_circumference', 'temperature'],
  'Pneumologue':                  ['spo2', 'respiratory_rate', 'heart_rate'],
  'Endocrinologue':               ['weight', 'height', 'blood_glucose', 'systolic', 'diastolic'],
  'Nutritionniste / Diététicien': ['weight', 'height'],
  'Médecin du sport':             ['weight', 'height', 'heart_rate', 'systolic', 'diastolic'],
  'Gériatre':                     ['weight', 'height', 'systolic', 'diastolic', 'heart_rate', 'spo2'],
  'Néphrologue':                  ['weight', 'systolic', 'diastolic'],
  'Médecin urgentiste':           ['systolic', 'diastolic', 'heart_rate', 'spo2', 'temperature', 'respiratory_rate'],
  // Le dentiste prend la tension et la glycémie avant une anesthésie ou une
  // extraction (cardiaques, diabétiques, patients sous anticoagulants), et
  // cote la douleur à l'arrivée d'une urgence.
  'Dentiste':                     ['systolic', 'diastolic', 'heart_rate', 'blood_glucose', 'pain'],
  'Stomatologiste':               ['systolic', 'diastolic', 'heart_rate', 'blood_glucose', 'pain'],
}

/** Les constantes du dentiste, quand il n'en a choisi aucune. */
export const VITALS_DENTISTE = ['systolic', 'diastolic', 'heart_rate', 'blood_glucose', 'pain']

// Résout les constantes à afficher pour un médecin (config ou défaut spécialité)
export function resolveEnabledVitals(enabled: string[] | null | undefined, specialty?: string): string[] {
  if (enabled != null) return enabled
  return (specialty && DEFAULT_VITALS_BY_SPECIALTY[specialty]) || []
}

// Catalogue complet des constantes disponibles pour un médecin :
// les constantes standard + celles qu'il a créées lui-même.
export function allVitalDefs(custom?: VitalDef[] | null): VitalDef[] {
  return [...VITAL_DEFS, ...(custom ?? [])]
}

export type AppointmentStatus = 'pending' | 'confirmed' | 'cancelled'
export type AppointmentAttendance = 'present' | 'absent' | 'late' | null

export interface Appointment {
  id: string
  doctor_id: string
  patient_id: string
  date: string         // format YYYY-MM-DD
  time: string         // format HH:mm
  status: AppointmentStatus
  notes: string | null
  doctor_notes: string | null
  attendance: AppointmentAttendance
  cancel_token: string | null
  // Motif + durée (variable selon le motif choisi)
  consultation_type_id?: string | null
  duration_minutes?: number | null
  specialty?: string | null     // spécialité choisie (médecin multi-spécialités)
  /** Fauteuil ou salle occupé (v89). NULL = non précisé — ce qui est le cas
   *  de tous les rendez-vous d'un cabinet à un seul poste, et un poste à part
   *  entière pour les contraintes de chevauchement. */
  poste_id?: string | null
  // Paiement
  amount_paid?: number | null   // total déjà encaissé
  amount_due?: number | null    // montant total attendu
  payment_method?: PaymentMethod | null
  invoice_no?: string | null    // n° de facture séquentiel (F-AAAA-NNNN)
  paid_at?: string | null
  /** Devis dont ce RDV exécute les actes. Renseigné ⇒ l'argent se saisit sur le
   *  devis, jamais ici : `amount_paid` doit rester vide (verrou en base, v54). */
  quote_id?: string | null
  consent_at?: string | null
  walk_in?: boolean | null      // patient sans RDV ajouté à la file du jour
  queue_status?: string | null  // salle d'attente : arrive | en_consultation | parti
  /** Passe devant toute la file, chez l'accueil comme chez le médecin. */
  urgent?: boolean | null
  /** Heures posées par la BASE (déclencheur trg_horodate_file, v76), jamais par
   *  l'application : quatre chemins écrivent `queue_status`, un seul oubli
   *  rendrait la durée d'attente affichée fausse. Absentes tant que la v76
   *  n'est pas passée. */
  queue_arrived_at?: string | null
  queue_started_at?: string | null
  /** Le médecin demande à l'accueil de reprogrammer dans N jours (v76).
   *  NULL = rien à faire. Effacé par la secrétaire une fois le RDV donné. */
  reprogrammer_jours?: number | null
  /** « Faites entrer le suivant » (v76). Signal fugace : effacé d'un clic, et
   *  ignoré par l'écran passé un quart d'heure. */
  appel_suivant_le?: string | null
  // Résumé de consultation (chargés pour l'agenda sur les RDV clôturés)
  consultation_summary?: string | null                              // note de consultation
  consultation_prescriptions?: { id: string; content: string }[]    // ordonnances du RDV
  consultation_certificates?: { id: string; title: string; motif: string | null }[] // certificats du RDV
  consultation_vitals?: Record<string, number> | null               // constantes prises pendant le RDV
  created_at: string
  // Relations jointes
  patient?: Patient
  consultation_type?: ConsultationType | null
}

export type PaymentMethod = 'especes' | 'carte' | 'cheque' | 'virement'

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  especes:  'Espèces',
  carte:    'Carte',
  cheque:   'Chèque',
  virement: 'Virement',
}

// Document rattaché à un patient (analyses, radios, etc.)
export interface PatientDocument {
  id: string
  doctor_id: string
  patient_id: string
  file_path: string
  file_name: string
  file_type?: string | null
  file_size?: number | null   // octets (quota de stockage par médecin)
  /** Nature du document (v80). NULL sur tout ce qui a été importé avant :
   *  on ne reclasse pas à la place du praticien. */
  categorie?: CategorieDocument | null
  created_at: string
  /** Retiré du dossier (v108) : la ligne et le fichier restent, avec qui,
   *  quand et pourquoi. NULL = visible. */
  archive_le?: string | null
  archive_par_nom?: string | null
  motif_archive?: string | null
  motif_archive_type?: string | null
  /** Montré au patient dans son espace (v110). Absent = migration non passée. */
  visible_patient?: boolean
}

// Ce qu'un dossier reçoit de l'extérieur. Rangés dans une seule liste de noms
// de fichiers, ces documents deviennent introuvables au bout d'un an — et
// c'est l'anapath qu'on cherche, trois ans après la polypectomie.
export type CategorieDocument = 'biologie' | 'imagerie' | 'anatomopathologie' | 'compte_rendu' | 'autre'

export const CATEGORIES_DOCUMENT: { cle: CategorieDocument; label: string }[] = [
  { cle: 'biologie',          label: 'Analyses biologiques' },
  { cle: 'imagerie',          label: 'Imagerie' },
  { cle: 'anatomopathologie', label: 'Anatomopathologie' },
  { cle: 'compte_rendu',      label: 'Compte rendu externe' },
  { cle: 'autre',             label: 'Autre' },
]

// Pour les créneaux disponibles
export interface TimeSlot {
  time: string    // format HH:mm
  available: boolean
}

// Pour la réservation publique
export interface BookingFormData {
  first_name: string
  last_name: string
  phone: string
  email?: string
  age?: number
  date: string
  time: string
  notes?: string
}

// Statistiques du tableau de bord
export interface DashboardStats {
  today_count: number
  month_count: number
  cancelled_count: number
  absence_rate: number
}

// Jours de congé
export interface VacationDay {
  date: string // format YYYY-MM-DD
  label: string
}

// Horaires par défaut (Maroc, lundi-vendredi 9h-18h)
export const DEFAULT_WORKING_HOURS: WorkingHours = {
  monday:    { enabled: true,  start: '09:00', end: '18:00' },
  tuesday:   { enabled: true,  start: '09:00', end: '18:00' },
  wednesday: { enabled: true,  start: '09:00', end: '18:00' },
  thursday:  { enabled: true,  start: '09:00', end: '18:00' },
  friday:    { enabled: true,  start: '09:00', end: '13:00' },
  saturday:  { enabled: true,  start: '09:00', end: '13:00' },
  sunday:    { enabled: false, start: '09:00', end: '18:00' },
}

// Ordre fixe des jours (Lundi → Dimanche)
export const DAY_ORDER: (keyof WorkingHours)[] = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]

// Correspondance noms des jours français
export const DAY_NAMES_FR: Record<keyof WorkingHours, string> = {
  monday:    'Lundi',
  tuesday:   'Mardi',
  wednesday: 'Mercredi',
  thursday:  'Jeudi',
  friday:    'Vendredi',
  saturday:  'Samedi',
  sunday:    'Dimanche',
}

// Liste complète des spécialités médicales
// Triée par ordre alphabétique (« Autre » en dernier)
export const SPECIALITES_LIST = [
  'Allergologue',
  'Anesthésiste-réanimateur',
  'Biologiste médical',
  'Cardiologue',
  'Chirurgien cardiaque',
  'Chirurgien général',
  'Chirurgien orthopédique',
  'Chirurgien plasticien',
  'Dentiste',
  'Dermatologue',
  'Endocrinologue',
  'Gastro-entérologue',
  'Gériatre',
  'Gynécologue',
  'Hématologue',
  'Infectiologue',
  'Kinésithérapeute',
  'Médecin du sport',
  'Médecin généraliste',
  'Médecin urgentiste',
  'Médecine esthétique',
  'Néphrologue',
  'Neurologue',
  'Nutritionniste / Diététicien',
  'Oncologue',
  'Ophtalmologue',
  'ORL (Oto-rhino-laryngologiste)',
  'Orthopédiste',
  'Orthoptiste',
  'Pédiatre',
  'Pneumologue',
  'Psychiatre',
  'Psychologue',
  'Radiologue',
  'Rhumatologue',
  'Stomatologiste',
  'Urologue',
  'Autre',
] as const

export type Specialite = typeof SPECIALITES_LIST[number]

// Liste des villes du Maroc — ordre alphabétique
export const VILLES_MAROC = [
  'Agadir',
  'Al Hoceïma',
  'Azrou',
  'Béni Mellal',
  'Berrechid',
  'Casablanca',
  'Dakhla',
  'El Jadida',
  'Errachidia',
  'Essaouira',
  'Fès',
  'Guelmim',
  'Ifrane',
  'Kénitra',
  'Khémisset',
  'Khénifra',
  'Khouribga',
  'Laâyoune',
  'Larache',
  'Marrakech',
  'Meknès',
  'Mohammedia',
  'Nador',
  'Ouarzazate',
  'Oujda',
  'Rabat',
  'Safi',
  'Salé',
  'Settat',
  'Tanger',
  'Taourirt',
  'Taroudant',
  'Taza',
  'Témara',
  'Tétouan',
  'Tiznit',
] as const

// Statuts en français
export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending:   'À confirmer',
  confirmed: 'Confirmé',
  cancelled: 'Annulé',
}

export const STATUS_COLORS: Record<AppointmentStatus, string> = {
  pending:   'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
}

export const ATTENDANCE_LABELS: Record<NonNullable<AppointmentAttendance>, string> = {
  present: 'Présent',
  absent:  'Absent',
  late:    'En retard',
}

export const ATTENDANCE_COLORS: Record<NonNullable<AppointmentAttendance>, string> = {
  present: 'bg-green-100 text-green-700',
  absent:  'bg-red-100 text-red-700',
  late:    'bg-orange-100 text-orange-700',
}

// ── Comptes secrétaire (personnel du cabinet) ───────────────────────────────
// Forfait de séances prépayées (psychologues, kinés, suivis réguliers)
export interface SessionPackage {
  id: string
  doctor_id: string
  patient_id: string
  label: string | null
  total_sessions: number
  used_sessions: number
  amount: number | null
  status: 'actif' | 'termine' | 'annule'
  created_at: string
}

// ── Devis / plan de traitement chiffré (migration v54) ──────────────────────
// Quatre types pour quatre notions qu'il ne faut jamais confondre : ce qui est
// proposé (Quote + QuoteItem), ce qui est prévu (QuoteInstallment) et ce qui
// est réellement encaissé (QuotePayment). Seul le dernier est du chiffre
// d'affaires — voir l'en-tête de supabase/migration_v54_devis.sql.
export type QuoteStatus = 'brouillon' | 'propose' | 'accepte' | 'refuse' | 'termine' | 'annule'

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  brouillon: 'Brouillon',
  propose:   'Proposé au patient',
  accepte:   'Accepté',
  refuse:    'Refusé',
  termine:   'Terminé',
  annule:    'Annulé',
}

export const QUOTE_STATUS_COLORS: Record<QuoteStatus, string> = {
  brouillon: 'bg-gray-100 text-gray-600',
  propose:   'bg-blue-100 text-blue-700',
  accepte:   'bg-green-100 text-green-700',
  refuse:    'bg-red-100 text-red-700',
  termine:   'bg-primary-100 text-primary-700',
  annule:    'bg-gray-100 text-gray-400',
}

export interface Quote {
  id: string
  doctor_id: string
  patient_id: string
  label: string | null
  status: QuoteStatus
  notes: string | null
  /** Validité, texte libre du médecin imprimé après « Valable » (v58). NULL :
   *  aucune ligne sur le devis. Facultatif dans le type : absent tant que la
   *  migration v58 n'est pas passée. */
  validity_text?: string | null
  proposed_at: string | null
  accepted_at: string | null
  created_at: string
  updated_at: string
  // Relations chargées par les routes /api/quotes
  items?: QuoteItem[]
  payments?: QuotePayment[]
  installments?: QuoteInstallment[]
}

export interface QuoteItem {
  id: string
  quote_id: string
  doctor_id: string
  /** Numéro FDI (11-48) ou null : tous les actes ne visent pas une dent. */
  tooth: string | null
  label: string
  unit_price: number
  quantity: number
  done: boolean
  done_at: string | null
  /** Séance PRÉVUE du plan de traitement (v67). NULL : pas encore planifié.
   *  À ne pas confondre avec `appointment_id`, qui est le rendez-vous RÉEL
   *  auquel la séance a été rattachée. */
  session_no?: number | null
  appointment_id: string | null
  position: number
  created_at: string
}

/** Argent RÉELLEMENT reçu. La seule des quatre tables qui fasse du CA. */
export interface QuotePayment {
  id: string
  quote_id: string
  doctor_id: string
  patient_id: string
  amount: number
  payment_method: PaymentMethod | null
  paid_at: string
  invoice_no: string | null
  note: string | null
  created_at: string
}

/** Prévisionnel : ce que le patient doit payer et quand. Ne crée aucun revenu. */
export interface QuoteInstallment {
  id: string
  quote_id: string
  doctor_id: string
  due_date: string
  amount: number
  label: string | null
  created_at: string
}

export interface StaffPermissions {
  // Agenda & accueil
  agenda: boolean               // voir l'agenda
  manage_appointments: boolean  // créer / modifier / annuler des RDV
  mark_attendance: boolean      // salle d'attente : arrivé / en consultation / parti
  patients_contact: boolean     // fiches patients (coordonnées, CIN, mutuelle) + création
  // Bloc médical
  patients_medical: boolean     // antécédents, allergies, traitements
  prescriptions_view: boolean   // afficher les ordonnances
  vitals_entry: boolean         // saisir les constantes (poids, tension…)
  // Un devis nomme des ACTES et des DENTS avant d'énoncer des dirhams : sa
  // consultation est rangée dans le bloc médical, pas dans les finances.
  quotes_view: boolean          // consulter les devis d'un patient (actes, total, versé, reste dû)
  // C'est la secrétaire qui appelle le prothésiste. Elle doit donc pouvoir
  // suivre un travail — dates, statut — sans accéder au dossier médical ni
  // au coût facturé par le laboratoire, qui regarde le médecin seul.
  lab_works: boolean            // suivre les travaux de laboratoire (dentistes)
  // C'est souvent elle qui tient l'étagère : elle range la livraison, elle
  // voit la boîte se vider. Un stock que seul le médecin peut décompter est
  // un stock faux au bout d'une semaine. Elle COMPTE donc, et c'est tout :
  // créer un article, fixer un seuil ou lire un prix d'achat restent des
  // décisions de cabinet, qui regardent le praticien.
  stock: boolean                // compter le stock : entrées, sorties, inventaire
  // Bloc finances
  payments: boolean             // saisir les encaissements (espèces, chèque…)
  // Volontairement distinct de `payments`, qui ne règle QU'UN rendez-vous : un
  // versement de devis s'impute sur un plan de traitement en cours, déclenche
  // son propre numéro de facture et ne peut plus être défait ensuite. Le
  // médecin doit pouvoir confier l'un sans confier l'autre.
  quotes_payment: boolean       // saisir un versement sur un devis
  edit_prices: boolean          // modifier le prix d'un acte au moment de l'encaissement
  caisse_day: boolean           // voir le journal de caisse du jour
  view_revenue: boolean         // voir le chiffre d'affaires global (mois / année)
  /** Déclarée, stockée, mais AUCUN écran ni aucune route ne la lit : il
   *  n'existe pas de liste de factures côté cabinet, et /factures appartient
   *  à l'espace médecin, dont le layout renvoie toute non-médecin vers
   *  /cabinet. La case a donc quitté l'écran des permissions — le médecin
   *  croyait accorder un accès qui n'existe pas. Le champ reste pour ne rien
   *  casser des fiches déjà enregistrées. */
  factures: boolean
  // Bloc sécurité
  delete_patient: boolean       // supprimer un dossier patient
  export_patients: boolean      // exporter la base patients (Excel)
}

export interface CabinetStaff {
  id: string
  doctor_id: string
  email: string
  name: string
  permissions: StaffPermissions
  status: 'active' | 'disabled'
  created_at: string
  // Même drapeau que sur Patient (v59) : l'invitation n'a pas pu être remise.
  email_bounced_at?: string | null
  email_bounce_reason?: EmailBounceReason | null
}

export const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  agenda: true,
  manage_appointments: true,
  mark_attendance: true,
  patients_contact: true,
  patients_medical: false,
  prescriptions_view: false,
  vitals_entry: false,
  // Argent et clinique : refusés tant que le médecin ne les a pas cochés
  // lui-même. Un devis cumule les deux.
  quotes_view: false,
  lab_works: false,
  stock: false,
  quotes_payment: false,
  payments: false,
  edit_prices: false,
  caisse_day: false,
  view_revenue: false,
  factures: false,
  delete_patient: false,
  export_patients: false,
}

// Matrice de permissions groupée par bloc (page « Mon équipe »)
// `requiert` : droit de forfait sans lequel la permission n'a aucun sens. Une
// secrétaire ne peut pas saisir de constantes dans un cabinet qui n'héberge
// aucune donnée de santé. Absent = disponible dans les deux forfaits.
export const STAFF_PERMISSION_GROUPS: {
  title: string
  items: { key: keyof StaffPermissions; label: string; hint: string; requiert?: 'records' | 'prescriptions' | 'invoicing' | 'stock' }[]
}[] = [
  {
    title: 'Agenda & accueil',
    items: [
      { key: 'agenda',              label: 'Voir l’agenda',                 hint: 'Consulter les rendez-vous du cabinet' },
      { key: 'manage_appointments', label: 'Gérer les rendez-vous',         hint: 'Ajouter, déplacer, annuler des RDV' },
      { key: 'mark_attendance',     label: 'Salle d’attente / présences',   hint: 'Arrivé, en consultation, parti' },
      { key: 'patients_contact',    label: 'Fiches patients (coordonnées)', hint: 'Créer des fiches : nom, téléphone, CIN, mutuelle' },
    ],
  },
  {
    title: 'Bloc médical',
    items: [
      { key: 'patients_medical',    label: 'Afficher les antécédents médicaux', hint: 'Allergies, maladies chroniques, traitements', requiert: 'records' },
      { key: 'prescriptions_view',  label: 'Afficher les ordonnances',          hint: 'Consultation des ordonnances émises', requiert: 'prescriptions' },
      { key: 'vitals_entry',        label: 'Saisir les constantes',             hint: 'Poids, tension, température…', requiert: 'records' },
      // `records` et non `invoicing` : le devis vit dans le dossier de soins
      // (acte, dent, plan de traitement) et n'existe pas dans le forfait Agenda.
      // La secrétaire ne peut que LIRE : créer un devis, en modifier une ligne,
      // un prix ou un statut reste au médecin, sans case pour l'ouvrir.
      { key: 'quotes_view',         label: 'Afficher les devis',                hint: 'Actes prévus, total, déjà versé, reste dû — sans pouvoir les modifier', requiert: 'records' },
      { key: 'lab_works',           label: 'Suivre les travaux de laboratoire', hint: 'Dates et statut d\'un travail de prothèse — sans le coût facturé par le labo', requiert: 'records' },
    ],
  },
  {
    // Ni médical ni financier : un tube de composite ne dit rien d'un patient,
    // et compter des boîtes n'est pas tenir une caisse. Lui forcer la place
    // dans un bloc existant aurait mal nommé ce qu'on accorde.
    title: 'Matériel',
    items: [
      { key: 'stock', label: 'Tenir le stock', hint: 'Entrées, sorties et inventaires — sans les prix d\'achat ni la valeur du stock, et sans pouvoir créer ni modifier un article', requiert: 'stock' },
    ],
  },
  {
    title: 'Bloc finances',
    items: [
      { key: 'payments',      label: 'Saisir les encaissements',    hint: 'Espèces, carte, chèque, virement' },
      { key: 'edit_prices',   label: 'Modifier le prix des actes',  hint: 'Ajuster le montant dû lors de l’encaissement' },
      // Encaisser suppose de lire le devis pour connaître le reste dû : cette
      // case n'a d'effet que si « Afficher les devis » est cochée aussi, et le
      // libellé le dit plutôt que de laisser le médecin découvrir un bouton
      // absent. Encaisser, oui ; supprimer un versement ou faire un avoir, non.
      { key: 'quotes_payment', label: 'Encaisser sur un devis',     hint: 'Saisir un versement reçu — nécessite « Afficher les devis ». Aucune suppression ni avoir.', requiert: 'records' },
      { key: 'caisse_day',    label: 'Journal de caisse du jour',   hint: 'Total encaissé aujourd’hui, par mode de règlement' },
      { key: 'view_revenue',  label: 'Chiffre d’affaires global',   hint: 'Totaux du mois et de l’année' },
    ],
  },
  {
    title: 'Bloc sécurité',
    items: [
      { key: 'delete_patient',  label: 'Supprimer un dossier patient', hint: 'Suppression définitive — à réserver aux personnes de confiance' },
      { key: 'export_patients', label: 'Exporter la base patients',    hint: 'Téléchargement de la liste (Excel)' },
    ],
  },
]

// Liste à plat (compatibilité avec l'affichage compact des badges)
export const STAFF_PERMISSION_LABELS = STAFF_PERMISSION_GROUPS.flatMap((g) => g.items)

// Types de mutuelle courants au Maroc (fiche patient)
export const MUTUELLES_MAROC = ['CNSS (AMO)', 'CNOPS', 'FAR', 'RMA Watanya', 'Assurance privée', 'Aucune'] as const

// Groupes sanguins (fiche patient)
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const

// Spécialités « pédiatriques » → active courbes de croissance + calendrier vaccinal
/** Médecine générale — la branche sur laquelle on travaille.
 *
 *  Il n'existait pas de détecteur pour elle : le généraliste était le chemin
 *  PAR DÉFAUT, celui qu'on obtient quand aucune greffe de spécialité ne
 *  s'applique. Or le pédiatre suit ce même chemin, avec ses courbes et ses
 *  vaccins en plus : modifier « le défaut » touchait donc aussi son écran.
 *  Une garde explicite est la seule façon de ne toucher qu'une branche.
 *
 *  « Médecin généraliste » en toutes lettres, et non « général » seul :
 *  « Chirurgien général » contient le mot sans être de cette branche. */
/** Les spécialités d'un praticien, quelle que soit la forme où elles sont
 *  rangées.
 *
 *  `specialties` est la liste, `specialty` l'ancien champ unique. L'écriture
 *  naturelle — `specialties ?? [specialty]` — a un trou : `??` ne rattrape que
 *  NULL, et un tableau VIDE passe à travers. Le praticien gardait alors sa
 *  spécialité à l'écran (elle vient de `specialty`) tout en étant traité comme
 *  n'en ayant aucune : écrans de branche masqués, et forfait ramené à Agenda
 *  par le déclencheur, au moment où il enregistrait tout autre chose. */
export function specialitesDu(d: { specialty?: string | null; specialties?: string[] | null }): string[] {
  const liste = d.specialties ?? []
  if (liste.length > 0) return liste
  return d.specialty ? [d.specialty] : []
}

export function isGeneralDoctor(specialties: (string | null | undefined)[]): boolean {
  return specialties.some((s) => !!s && /m[ée]decin g[ée]n[ée]raliste/i.test(s))
}

export function isPediatricDoctor(specialties: (string | null | undefined)[]): boolean {
  return specialties.some((s) => !!s && /p[ée]diatr/i.test(s))
}

// Spécialités « psy » (psychiatre, pédopsychiatre) → active la fiche de synthèse
// et le modèle de note structuré (Motif / Histoire / Évolution / Traitement / RDV)
// Gastro-entérologie. Le dossier y est long : un patient surveillé après
// polypectomie revient dix ans, et c'est l'enchaînement des événements qu'on
// lit, pas chaque pièce isolée.
export function isGastroDoctor(specialties: (string | null | undefined)[]): boolean {
  return specialties.some((s) => !!s && /gastro/i.test(s))
}

// Dermatologie (phase 1, 7 déc. 2026). « dermato » couvre « Dermatologue »,
// « Dermatologie » et « Dermato-vénérologue ».
export function isDermatoDoctor(specialties: (string | null | undefined)[]): boolean {
  return specialties.some((s) => !!s && /dermato/i.test(s))
}

export function isPsychiatricDoctor(specialties: (string | null | undefined)[]): boolean {
  return specialties.some((s) => !!s && /psychiatr|pédopsy|pedopsy/i.test(s))
}

// Modèle de note structuré (psychiatrie) — pré-remplit une note vierge
// Trame de note pour la médecine générale et les spécialités cliniques.
//
// Le psychiatre avait la sienne depuis longtemps ; les autres retapaient les
// mêmes quatre en-têtes à chaque consultation — trente fois par jour chez un
// généraliste. L'ordre est celui du raisonnement clinique, et c'est aussi
// celui qu'un confrère ou un expert s'attend à lire dans un dossier.
//
// Comme la trame psy, elle n'est PAS enregistrée tant qu'elle n'a pas été
// modifiée : une consultation sans note ne doit pas laisser quatre titres
// vides dans le dossier du patient.
export const NOTE_TEMPLATE = `Motif :

Examen clinique :

Diagnostic :

Conduite à tenir : `

export const PSY_NOTE_TEMPLATE = `Motif :

Histoire :

Évolution :

Traitement :

Prochain RDV : `

// ════════════════════════════════════════════════════════════════════════════
// BRANCHE GASTRO-ENTÉROLOGIE (v81)
// ════════════════════════════════════════════════════════════════════════════
//
// Toutes les rubriques cliniques sont FACULTATIVES, et c'est la règle qui
// gouverne ces écrans : une rubrique vide ne s'imprime pas. Un compte rendu
// qui annoncerait « œsophage normal » parce que le médecin n'a rien tapé
// serait un faux, et il serait signé.

export type StatutDocument = 'brouillon' | 'validee' | 'valide'

export interface Consultation {
  id: string
  doctor_id: string
  patient_id: string
  appointment_id?: string | null
  date_consultation: string
  motif?: string | null
  histoire?: string | null
  symptomes?: string | null
  antecedents?: string | null
  allergies?: string | null
  mesures?: string | null
  examen_clinique?: string | null
  hypotheses?: string | null
  diagnostic?: string | null
  examens_demandes?: string | null
  traitement?: string | null
  conduite?: string | null
  recommandations?: string | null
  prochain_controle?: string | null
  statut: 'brouillon' | 'validee'
  validee_le?: string | null
  created_at: string
}

export type TypeEndoscopie = 'gastroscopie' | 'coloscopie'

export interface Polype {
  localisation?: string
  taille_mm?: string
  morphologie?: string
  geste?: string
}

export interface Endoscopie {
  id: string
  doctor_id: string
  patient_id: string
  appointment_id?: string | null
  consultation_id?: string | null
  type_examen: TypeEndoscopie
  date_examen: string
  indication?: string | null
  conditions?: string | null
  preparation?: string | null
  qualite_preparation?: string | null
  etendue?: string | null
  qualite_visualisation?: string | null
  /** Seules les régions RÉELLEMENT explorées y figurent. Une clé absente ne
   *  vaut pas constatation normale. */
  observations: Record<string, string>
  lesions?: string | null
  polypes: Polype[]
  prelevements?: string | null
  conclusion?: string | null
  recommandations?: string | null
  surveillance_le?: string | null
  statut: 'brouillon' | 'valide'
  valide_le?: string | null
  created_at: string
}

export interface LigneOrdonnance {
  medicament?: string
  dosage?: string
  voie?: string
  frequence?: string
  duree?: string
}

export interface ModeleOrdonnance {
  id: string
  doctor_id: string
  nom: string
  categorie?: string | null
  lignes: LigneOrdonnance[]
  examens?: string | null
  notes?: string | null
  archive_le?: string | null
  created_at: string
}

export interface HoraireePreparation {
  quand?: string
  quoi?: string
}

export interface ProtocolePreparation {
  id: string
  doctor_id: string
  nom: string
  produit?: string | null
  regime?: string | null
  modalites?: string | null
  horaires: HoraireePreparation[]
  consignes_medicaments?: string | null
  consignes_pratiques?: string | null
  archive_le?: string | null
  created_at: string
}

export type StatutResultat = 'attendu' | 'recu' | 'examine' | 'suivi_requis'

export interface Resultat {
  id: string
  doctor_id: string
  patient_id: string
  endoscopie_id?: string | null
  consultation_id?: string | null
  document_id?: string | null
  type_resultat: 'biologie' | 'anatomopathologie' | 'imagerie' | 'autre'
  libelle: string
  statut: StatutResultat
  attendu_le?: string | null
  recu_le?: string | null
  examine_le?: string | null
  conclusion_medecin?: string | null
  notes?: string | null
  created_at: string
}

export const STATUTS_RESULTAT: { cle: StatutResultat; label: string; couleur: string }[] = [
  { cle: 'attendu',      label: 'Attendu',            couleur: 'bg-gray-100 text-gray-600' },
  { cle: 'recu',         label: 'Reçu, à examiner',   couleur: 'bg-amber-100 text-amber-700' },
  { cle: 'examine',      label: 'Examiné',            couleur: 'bg-green-100 text-green-700' },
  { cle: 'suivi_requis', label: 'Suivi nécessaire',   couleur: 'bg-red-100 text-red-700' },
]

