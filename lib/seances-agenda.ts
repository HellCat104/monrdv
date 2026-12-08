// Les séances des protocoles dans l'agenda — BRANCHE DERMATOLOGIE (phase 9).
//
// Une séance prévue sans rendez-vous est une séance que personne n'a
// réservée. Ce module dit, pour chaque séance encore à faire, où elle en est
// côté agenda, et contrôle une demande de programmation avant qu'elle ne
// parte vers la base. Fonctions pures : la base (v119) tient les règles, ce
// module les annonce à l'écran et à la route.

/** Au-delà de cet horizon, une séance n'est pas encore à programmer : la liste
 *  de l'accueil doit rester courte. */
export const HORIZON_SEANCES_JOURS = 60

/** Une demande de programmation : une séance par date, même heure pour toutes. */
export const MAX_SEANCES_PAR_DEMANDE = 30

export type RdvSeance = {
  id: string
  date: string
  time: string | null
  status: string | null
  attendance?: string | null
}

export type EtatAgenda = 'programmee' | 'a_programmer' | 'en_retard' | 'non_enregistree'

export const LIBELLES_ETAT_AGENDA: Record<EtatAgenda, string> = {
  programmee: 'Rendez-vous pris',
  a_programmer: 'À programmer',
  en_retard: 'En retard, sans rendez-vous',
  // Le rendez-vous est passé, le patient n'a pas été marqué absent, mais la
  // séance n'a pas été enregistrée : c'est au médecin de dire ce qui s'est
  // passé (réaliser la séance, ou marquer l'absence). Jamais montré à la
  // secrétaire comme « à reprogrammer » : le patient est peut-être venu.
  non_enregistree: 'Rendez-vous passé, séance non enregistrée',
}

/** Un rendez-vous qui retient encore sa séance : ni annulé, ni manqué. Même
 *  règle que la base (seance_protocole_regles, v119). */
export function rdvRetientSeance(rdv: Pick<RdvSeance, 'status' | 'attendance'> | null | undefined): boolean {
  return !!rdv && rdv.status !== 'cancelled' && rdv.attendance !== 'absent'
}

/** Où en est une séance côté agenda. `null` : la séance n'est plus à faire. */
export function etatAgendaSeance(
  s: { statut: string; date_prevue: string },
  rdv: RdvSeance | null | undefined,
  aujourdhui: string,
): EtatAgenda | null {
  if (s.statut !== 'prevue') return null
  if (rdv && rdvRetientSeance(rdv)) return rdv.date < aujourdhui ? 'non_enregistree' : 'programmee'
  return s.date_prevue < aujourdhui ? 'en_retard' : 'a_programmer'
}

/** La secrétaire peut-elle (re)programmer cette séance ? */
export function aProgrammer(etat: EtatAgenda | null): boolean {
  return etat === 'a_programmer' || etat === 'en_retard'
}

/** Date proposée pour programmer : la date prévue, ou aujourd'hui si elle est passée. */
export function dateProposee(datePrevue: string, aujourdhui: string): string {
  return datePrevue < aujourdhui ? aujourdhui : datePrevue
}

export function libelleNumero(numero: number, total: number | null | undefined): string {
  return total && total >= numero ? `Séance ${numero} sur ${total}` : `Séance ${numero}`
}

export function libelleHeure(time: string | null | undefined): string {
  if (!time) return ''
  const m = /^(\d{2}):(\d{2})/.exec(time)
  return m ? `${m[1]}h${m[2]}` : time
}

// ── Demande de programmation ────────────────────────────────────────────────

export type DemandeProgrammation = {
  seances: { id: string; date: string }[]
  time: string
  consultation_type_id: string | null
  poste_id: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Contrôle d'une demande venue du navigateur. Rend la demande nettoyée, ou
 *  le premier problème en français. */
export function lireDemandeProgrammation(
  body: unknown,
  aujourdhui: string,
): { demande: DemandeProgrammation } | { erreur: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const brutes = Array.isArray(b.seances) ? b.seances : []
  if (brutes.length === 0) return { erreur: 'Choisissez au moins une séance.' }
  if (brutes.length > MAX_SEANCES_PAR_DEMANDE) return { erreur: `${MAX_SEANCES_PAR_DEMANDE} séances au plus à la fois.` }
  const seances: { id: string; date: string }[] = []
  const vues = new Set<string>()
  for (const x of brutes) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const id = String(o.id ?? '')
    const date = String(o.date ?? '')
    if (!UUID.test(id)) return { erreur: 'Séance inconnue.' }
    if (vues.has(id)) return { erreur: 'Une séance apparaît deux fois.' }
    if (!DATE.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) return { erreur: 'Date invalide.' }
    if (date < aujourdhui) return { erreur: 'Impossible de programmer une séance dans le passé.' }
    vues.add(id)
    seances.push({ id, date })
  }
  const dates = new Set(seances.map((s) => s.date))
  if (dates.size !== seances.length) return { erreur: 'Deux séances tombent le même jour : changez l’une des dates.' }
  const time = String(b.time ?? '')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { erreur: 'Indiquez l’heure (ex. 10:30).' }
  const type = b.consultation_type_id ? String(b.consultation_type_id) : null
  if (type && !UUID.test(type)) return { erreur: 'Motif inconnu.' }
  const poste = b.poste_id ? String(b.poste_id) : null
  if (poste && !UUID.test(poste)) return { erreur: 'Poste inconnu.' }
  return { demande: { seances, time, consultation_type_id: type, poste_id: poste } }
}

export type RaisonRefus = 'creneau_pris' | 'ferme' | 'non_travaille' | 'refusee' | 'erreur'

/** Traduit le refus de la base pour UNE séance. */
export function raisonRefus(e: { code?: string | null; message?: string | null } | null | undefined): { raison: RaisonRefus; detail: string } {
  const code = e?.code ?? ''
  if (code === '23505' || code === '23P01') return { raison: 'creneau_pris', detail: 'créneau déjà pris' }
  if (code === '23514' || code === 'P0002') {
    // Messages écrits en français par la base (v119), sans donnée médicale.
    const m = (e?.message ?? '').replace(/\.$/, '')
    return { raison: 'refusee', detail: m ? m.charAt(0).toLowerCase() + m.slice(1) : 'refusée' }
  }
  return { raison: 'erreur', detail: 'erreur, réessayez' }
}

export type ResultatSeance = { seance_id: string; numero: number | null; date: string; detail?: string }

/** Une phrase pour l'écran : ce qui a été pris, ce qui ne l'a pas été. */
export function resumeProgrammation(crees: ResultatSeance[], refus: ResultatSeance[], formatDate: (d: string) => string): string {
  const morceaux: string[] = []
  if (crees.length) morceaux.push(crees.length === 1 ? `Rendez-vous pris le ${formatDate(crees[0].date)}.` : `${crees.length} rendez-vous pris.`)
  for (const r of refus) {
    morceaux.push(`${r.numero ? `Séance ${r.numero}` : 'Séance'} du ${formatDate(r.date)} non programmée : ${r.detail ?? 'refusée'}.`)
  }
  return morceaux.join(' ')
}

// ── « À suivre » du tableau de bord du dermatologue ─────────────────────────

export type CompteursASuivre = {
  aProgrammer: number      // séances sans rendez-vous dans l'horizon (dont en retard)
  enRetard: number         // … dont la date prévue est passée
  nonEnregistrees: number  // rendez-vous passé, séance non enregistrée
  semaine: number          // séances avec rendez-vous dans les 7 prochains jours
  resultatsALire: number   // examens reçus, pas encore lus
  examensEnRetard: number  // retour attendu dépassé
  suivisAFaire: number     // suivi demandé à la lecture, pas encore fait
}

export function compterASuivre(
  seances: { etat: EtatAgenda | null; rdvDate: string | null }[],
  examens: { statut: string; attendu_le: string | null; suivi_fait_le: string | null }[],
  aujourdhui: string,
): CompteursASuivre {
  const dans7 = new Date(Date.parse(aujourdhui + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10)
  const c: CompteursASuivre = { aProgrammer: 0, enRetard: 0, nonEnregistrees: 0, semaine: 0, resultatsALire: 0, examensEnRetard: 0, suivisAFaire: 0 }
  for (const s of seances) {
    if (s.etat === 'a_programmer' || s.etat === 'en_retard') c.aProgrammer++
    if (s.etat === 'en_retard') c.enRetard++
    if (s.etat === 'non_enregistree') c.nonEnregistrees++
    if (s.etat === 'programmee' && s.rdvDate && s.rdvDate < dans7) c.semaine++
  }
  // Mêmes règles que les alertes du tableau des examens (alertesExamen).
  for (const e of examens) {
    if (e.statut === 'recu') c.resultatsALire++
    if (e.statut === 'attendu' && e.attendu_le && e.attendu_le < aujourdhui) c.examensEnRetard++
    if (e.statut === 'suivi_requis' && !e.suivi_fait_le) c.suivisAFaire++
  }
  return c
}
