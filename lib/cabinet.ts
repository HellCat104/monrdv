// Résout le contexte « secrétaire » de l'utilisateur connecté.
// Une secrétaire n'est pas dans `doctors` : ses données passent par le client
// admin (service_role) après vérification de son appartenance à cabinet_staff.
import { createClient, createAdminClient, type ActeurServeur } from '@/lib/supabase/server'
import { DEFAULT_STAFF_PERMISSIONS, type CabinetStaff, type StaffPermissions } from '@/types'
import { canAccess } from '@/lib/plan'

/**
 * Levée quand un contrôle d'accès n'a PAS PU être effectué : la base n'a pas
 * répondu. À ne jamais confondre avec « cette personne n'a pas ce droit ».
 *
 * Auparavant les deux cas donnaient `null`, et l'espace cabinet en concluait
 * « non autorisée » : il renvoyait vers /login, qui renvoyait vers /dashboard,
 * qui renvoyait vers l'espace cabinet. Pour une secrétaire dont les droits
 * étaient parfaitement en règle, cela se voyait comme une page qui charge sans
 * fin. Une exception force chaque appelant à traiter la panne pour ce qu'elle
 * est : les routes API répondent 500 (erreur serveur) et non 401 (refus), et
 * les pages affichent « réessayez ».
 */
export class BaseInjoignable extends Error {
  constructor(public readonly detail: string) {
    super('Contrôle d\'accès impossible : ' + detail)
    this.name = 'BaseInjoignable'
  }
}

export interface StaffContext {
  email: string
  staff: CabinetStaff
  doctor: { id: string; name: string; specialty: string | null; city: string | null }
  permissions: StaffPermissions
  /** Mode confidentiel du médecin : masque tout le contenu clinique à la secrétaire. */
  confidential: boolean
}

export async function getStaffContext(): Promise<StaffContext | null> {
  const supabase = createClient()
  const { data: { user }, error: errUser } = await supabase.auth.getUser()
  // `AuthRetryableFetchError` est l'erreur que supabase-js produit quand le
  // serveur d'authentification ne répond pas (réseau, délai dépassé). Toutes
  // les autres — session absente, jeton invalide — sont de vrais refus et
  // doivent continuer à mener à la page de connexion.
  if (errUser?.name === 'AuthRetryableFetchError') throw new BaseInjoignable(errUser.message)
  if (!user?.email) return null

  const admin = createAdminClient()
  const { data: staff, error: errStaff } = await admin
    .from('cabinet_staff')
    .select('*')
    .eq('email', user.email.toLowerCase())
    .eq('status', 'active')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (errStaff) throw new BaseInjoignable(errStaff.message)
  if (!staff) return null

  // `maybeSingle` : une ligne manquante n'est plus déguisée en erreur, donc
  // `errDoctor` ne signale plus qu'une chose — la base n'a pas répondu.
  const { data: doctor, error: errDoctor } = await admin
    .from('doctors')
    .select('id, name, specialty, city, confidential_mode, plan')
    .eq('id', staff.doctor_id)
    .maybeSingle()
  if (errDoctor) throw new BaseInjoignable(errDoctor.message)
  if (!doctor) return null

  // Fusion avec les défauts : les permissions ajoutées après l'invitation
  // d'une secrétaire existante prennent leur valeur par défaut.
  const permissions = { ...DEFAULT_STAFF_PERMISSIONS, ...((staff.permissions ?? {}) as Partial<StaffPermissions>) }

  // Mode confidentiel : quelles que soient les permissions accordées, on coupe
  // l'accès au clinique (antécédents + ordonnances). Le motif et le type de
  // consultation sont retirés côté route agenda.
  // Forfait du praticien : une secrétaire n'hérite jamais de plus de droits que
  // le cabinet n'en possède. Neutraliser ici plutôt que route par route garantit
  // que TOUT chemin cabinet en hérite, y compris ceux écrits plus tard — c'est
  // déjà le principe retenu pour le mode confidentiel juste en dessous.
  if (!canAccess(doctor.plan, 'records')) {
    permissions.patients_medical = false
    permissions.vitals_entry = false
    // Les devis (v54) suivent la même règle : un plan de traitement chiffré est
    // une pièce du dossier de soins. Dans le forfait Agenda il n'existe pas du
    // tout — la secrétaire ne peut donc ni le lire ni encaisser dessus.
    permissions.quotes_view = false
    permissions.quotes_payment = false
  }
  if (!canAccess(doctor.plan, 'prescriptions')) permissions.prescriptions_view = false
  if (!canAccess(doctor.plan, 'stock')) permissions.stock = false
  if (!canAccess(doctor.plan, 'invoicing')) permissions.factures = false

  const confidential = doctor.confidential_mode === true
  if (confidential) {
    // Mode confidentiel = la secrétaire ne voit RIEN de clinique. On coupe donc
    // aussi les constantes (poids/tension…), qui sont des données de santé au même
    // titre que les antécédents et les ordonnances — sinon elles fuyaient malgré
    // le mode confidentiel (détail patient + saisie).
    permissions.patients_medical = false
    permissions.prescriptions_view = false
    permissions.vitals_entry = false
    // Les devis tombent aussi, LECTURE ET ENCAISSEMENT. Un devis énumère les
    // actes et les dents : « extraction 36, couronne 16 » en dit davantage sur
    // le patient que le motif de rendez-vous, que ce mode masque déjà. On aurait
    // pu n'effacer que les libellés et laisser encaisser à l'aveugle, mais le
    // médecin qui active ce mode attend un rideau, pas un filtre : un demi-accès
    // lui ferait croire le clinique coupé alors qu'il resterait devinable
    // (montants, nombre d'actes, dates). Conséquence assumée : dans un cabinet
    // en mode confidentiel, les versements de devis se saisissent par le
    // médecin. C'est le prix du mode, et il est réversible d'un clic.
    permissions.quotes_view = false
    permissions.quotes_payment = false
    // Le stock, lui, SURVIT au mode confidentiel, et c'est délibéré : une
    // boîte de gants ne nomme aucun patient. Ce mode tire un rideau sur le
    // clinique, pas sur le ménage de l'étagère — et le couper obligerait le
    // médecin à recompter lui-même des cartouches pour protéger un secret
    // qu'elles ne portent pas.
  }

  const doctorPublic = { id: doctor.id, name: doctor.name, specialty: doctor.specialty, city: doctor.city }
  return { email: user.email, staff: staff as CabinetStaff, doctor: doctorPublic, permissions, confidential }
}

/** La secrétaire connectée, comme AUTEUR d'une écriture faite par le serveur
 *  pour son compte (journal médical, v106). Vient de getStaffContext, donc
 *  d'une session vérifiée. */
export function acteurSecretaire(ctx: StaffContext): ActeurServeur {
  const staff = ctx.staff as CabinetStaff & { auth_user_id?: string | null }
  return { role: 'secretaire', userId: staff.auth_user_id ?? null, email: ctx.email, nom: staff.name ?? null }
}

// ── Le poste d'accueil, ouvert au médecin ──────────────────────────────────
//
// Le médecin a sa propre « Salle d'attente », qui est EXACTEMENT celle de sa
// secrétaire : même écran, mêmes données, mêmes règles de pointage. Plutôt
// que d'écrire une seconde route qui divergerait au premier correctif, les
// routes de l'accueil acceptent le médecin lorsqu'il le DEMANDE
// (`?en_tant_que=medecin`). Sans ce paramètre, rien ne change : une personne
// qui serait à la fois médecin et secrétaire d'un autre cabinet garde, sur
// l'écran de la secrétaire, le cabinet de la secrétaire.
//
// Le médecin est chez lui : toutes les permissions de l'accueil, dans la
// limite de son forfait. Jamais de mode confidentiel contre lui-même.

export interface ContexteAccueil {
  role: 'medecin' | 'secretaire'
  email: string
  doctor: { id: string; name: string; specialty: string | null; city: string | null }
  permissions: StaffPermissions
  confidential: boolean
}

export async function getContexteMedecinAccueil(): Promise<ContexteAccueil | null> {
  const supabase = createClient()
  const { data: { user }, error: errUser } = await supabase.auth.getUser()
  if (errUser?.name === 'AuthRetryableFetchError') throw new BaseInjoignable(errUser.message)
  if (!user?.email) return null
  const { data: doctor, error } = await supabase
    .from('doctors')
    .select('id, name, specialty, city, plan')
    .eq('email', user.email)
    .maybeSingle()
  if (error) throw new BaseInjoignable(error.message)
  if (!doctor) return null

  const tout = Object.fromEntries(
    Object.keys(DEFAULT_STAFF_PERMISSIONS).map((k) => [k, true]),
  ) as unknown as StaffPermissions
  // Le forfait borne le médecin comme il borne sa secrétaire.
  if (!canAccess(doctor.plan, 'payments')) { tout.payments = false; tout.caisse_day = false }
  if (!canAccess(doctor.plan, 'records')) {
    tout.patients_medical = false; tout.vitals_entry = false
    tout.quotes_view = false; tout.quotes_payment = false
  }
  if (!canAccess(doctor.plan, 'prescriptions')) tout.prescriptions_view = false
  if (!canAccess(doctor.plan, 'stock')) tout.stock = false
  if (!canAccess(doctor.plan, 'invoicing')) tout.factures = false

  return {
    role: 'medecin',
    email: user.email,
    doctor: { id: doctor.id, name: doctor.name, specialty: doctor.specialty, city: doctor.city },
    permissions: tout,
    confidential: false,
  }
}

/** Le contexte de l'accueil pour une requête : le médecin s'il le demande,
 *  sinon la secrétaire (comportement inchangé). */
export async function getContexteAccueil(req: { nextUrl: URL }): Promise<ContexteAccueil | null> {
  if (req.nextUrl.searchParams.get('en_tant_que') === 'medecin') return getContexteMedecinAccueil()
  const ctx = await getStaffContext()
  return ctx ? { role: 'secretaire', email: ctx.email, doctor: ctx.doctor, permissions: ctx.permissions, confidential: ctx.confidential } : null
}
