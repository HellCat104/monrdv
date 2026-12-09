// Phase 9 dermatologie : secrétariat et automatisations (séances dans
// l'agenda, patients à rappeler, « À suivre »). Données entièrement fictives.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  etatAgendaSeance, rdvRetientSeance, aProgrammer, dateProposee, libelleNumero, libelleHeure,
  lireDemandeProgrammation, raisonRefus, resumeProgrammation, compterASuivre, MAX_SEANCES_PAR_DEMANDE,
} from './seances-agenda.js'
import { lireSeance } from './actes-dermato.js'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (p) => readFileSync(join(racine, p), 'utf8')
const J = '2027-01-15'
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222'

// ── État d'une séance côté agenda ───────────────────────────────────────────

test('état agenda : séance faite ou annulée → plus rien à programmer', () => {
  assert.equal(etatAgendaSeance({ statut: 'realisee', date_prevue: '2027-01-01' }, null, J), null)
  assert.equal(etatAgendaSeance({ statut: 'annulee', date_prevue: '2027-02-01' }, null, J), null)
})

test('état agenda : sans rendez-vous, à programmer ou en retard selon la date prévue', () => {
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: '2027-01-20' }, null, J), 'a_programmer')
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: J }, null, J), 'a_programmer')
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: '2027-01-10' }, null, J), 'en_retard')
})

test('état agenda : rendez-vous actif → pris ; passé et non enregistré → au médecin de dire', () => {
  const rdv = (date, extra = {}) => ({ id: 'r', date, time: '10:00:00', status: 'confirmed', attendance: null, ...extra })
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: '2027-01-20' }, rdv('2027-01-20'), J), 'programmee')
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: J }, rdv(J), J), 'programmee')
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: '2027-01-12' }, rdv('2027-01-12', { attendance: 'present' }), J), 'non_enregistree')
  // Annulé ou patient absent : le rendez-vous ne retient plus la séance (même règle que la base).
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: '2027-01-12' }, rdv('2027-01-12', { attendance: 'absent' }), J), 'en_retard')
  assert.equal(etatAgendaSeance({ statut: 'prevue', date_prevue: '2027-01-20' }, rdv('2027-01-20', { status: 'cancelled' }), J), 'a_programmer')
  assert.equal(rdvRetientSeance(rdv(J, { attendance: 'late' })), true)
  assert.equal(rdvRetientSeance(null), false)
})

test('la secrétaire ne reprogramme que les séances sans rendez-vous', () => {
  assert.deepEqual(['a_programmer', 'en_retard', 'programmee', 'non_enregistree', null].map(aProgrammer), [true, true, false, false, false])
})

test('date proposée, numéro et heure lisibles', () => {
  assert.equal(dateProposee('2027-01-10', J), J)
  assert.equal(dateProposee('2027-02-01', J), '2027-02-01')
  assert.equal(libelleNumero(3, 6), 'Séance 3 sur 6')
  assert.equal(libelleNumero(7, 6), 'Séance 7')
  assert.equal(libelleNumero(2, null), 'Séance 2')
  assert.equal(libelleHeure('09:30:00'), '09h30')
  assert.equal(libelleHeure(null), '')
})

test('séance lue avec son rendez-vous (v119), et sans la migration', () => {
  assert.equal(lireSeance({ id: 's', protocole_id: 'p', numero: 1, date_prevue: J, statut: 'prevue', appointment_id: U1 }).appointment_id, U1)
  assert.equal(lireSeance({ id: 's', protocole_id: 'p', numero: 1, date_prevue: J, statut: 'prevue' }).appointment_id, null)
})

// ── Demande de programmation ────────────────────────────────────────────────

test('demande valide : séances, heure, motif et poste facultatifs', () => {
  const r = lireDemandeProgrammation({ seances: [{ id: U1, date: '2027-01-20' }, { id: U2, date: '2027-02-17' }], time: '10:30' }, J)
  assert.deepEqual(r, { demande: { seances: [{ id: U1, date: '2027-01-20' }, { id: U2, date: '2027-02-17' }], time: '10:30', consultation_type_id: null, poste_id: null } })
  assert.equal(lireDemandeProgrammation({ seances: [{ id: U1, date: J }], time: '08:00', consultation_type_id: U2 }, J).demande.consultation_type_id, U2)
})

test('demande refusée : vide, trop longue, doublon, passé, même jour, heure ou identifiants invalides', () => {
  const err = (b) => lireDemandeProgrammation(b, J).erreur
  assert.match(err({ time: '10:00' }), /au moins une séance/)
  assert.match(err({ seances: Array.from({ length: MAX_SEANCES_PAR_DEMANDE + 1 }, (_, i) => ({ id: U1, date: J })), time: '10:00' }), /au plus/)
  assert.match(err({ seances: [{ id: U1, date: '2027-01-20' }, { id: U1, date: '2027-01-21' }], time: '10:00' }), /deux fois/)
  assert.match(err({ seances: [{ id: U1, date: '2027-01-14' }], time: '10:00' }), /passé/)
  assert.match(err({ seances: [{ id: U1, date: '2027-01-20' }, { id: U2, date: '2027-01-20' }], time: '10:00' }), /même jour/)
  assert.match(err({ seances: [{ id: U1, date: '2027-01-20' }], time: '25:00' }), /heure/)
  assert.match(err({ seances: [{ id: U1, date: '20/01/2027' }], time: '10:00' }), /Date invalide/)
  assert.match(err({ seances: [{ id: 'x', date: '2027-01-20' }], time: '10:00' }), /Séance inconnue/)
  assert.match(err({ seances: [{ id: U1, date: '2027-01-20' }], time: '10:00', consultation_type_id: 'motif' }), /Motif inconnu/)
})

test('refus de la base traduit séance par séance', () => {
  assert.equal(raisonRefus({ code: '23505' }).raison, 'creneau_pris')
  assert.equal(raisonRefus({ code: '23P01' }).detail, 'créneau déjà pris')
  assert.deepEqual(raisonRefus({ code: '23514', message: 'Cette séance a déjà un rendez-vous.' }), { raison: 'refusee', detail: 'cette séance a déjà un rendez-vous' })
  assert.equal(raisonRefus({ code: 'XX000', message: 'détail technique' }).detail, 'erreur, réessayez')
})

test('résumé : ce qui est pris, ce qui ne l’est pas, et pourquoi', () => {
  const f = (d) => d.split('-').reverse().join('/')
  assert.equal(resumeProgrammation([{ seance_id: U1, numero: 1, date: '2027-01-20' }], [], f), 'Rendez-vous pris le 20/01/2027.')
  assert.equal(
    resumeProgrammation([{ seance_id: U1, numero: 1, date: '2027-01-20' }, { seance_id: U2, numero: 2, date: '2027-02-17' }],
      [{ seance_id: 'x', numero: 3, date: '2027-03-17', detail: 'créneau déjà pris' }], f),
    '2 rendez-vous pris. Séance 3 du 17/03/2027 non programmée : créneau déjà pris.')
})

// ── « À suivre » ────────────────────────────────────────────────────────────

test('compteurs « À suivre » : séances et examens', () => {
  const c = compterASuivre(
    [{ etat: 'a_programmer', rdvDate: null }, { etat: 'en_retard', rdvDate: null }, { etat: 'non_enregistree', rdvDate: '2027-01-10' },
     { etat: 'programmee', rdvDate: '2027-01-18' }, { etat: 'programmee', rdvDate: '2027-01-30' }, { etat: null, rdvDate: null }],
    [{ statut: 'recu', attendu_le: null, suivi_fait_le: null }, { statut: 'attendu', attendu_le: '2027-01-10', suivi_fait_le: null },
     { statut: 'attendu', attendu_le: '2027-01-20', suivi_fait_le: null }, { statut: 'suivi_requis', attendu_le: null, suivi_fait_le: null },
     { statut: 'suivi_requis', attendu_le: null, suivi_fait_le: '2027-01-12' }],
    J)
  assert.deepEqual(c, { aProgrammer: 2, enRetard: 1, nonEnregistrees: 1, semaine: 1, resultatsALire: 1, examensEnRetard: 1, suivisAFaire: 1 })
})

// ── Confidentialité et cloisonnement (lecture du code) ──────────────────────

test('séances côté accueil : jamais d’indication, de localisation ni de lésion ; intitulé au médecin seul', () => {
  const src = lire('app/api/cabinet/seances/route.ts')
  const selects = [...src.matchAll(/\.select\('([^']*)'\)/g)].map((m) => m[1]).join(' | ')
  assert.doesNotMatch(selects, /indication|localisation|lesion|observation|motif_annulation/)
  assert.match(src, /intitule: medecinVoit \? /)
  assert.match(src, /type: ctx\.confidential \? null/)
  assert.match(src, /medecinVoit \|\| s\.etat !== 'non_enregistree'/)
  assert.match(src, /isDermatoDoctor\(specialitesDu\(data\)\)/)
  assert.match(src, /permissions\.manage_appointments/)
})

test('patients à rappeler : jamais le motif du rappel, réservé aux cabinets de dermatologie', () => {
  const src = lire('app/api/cabinet/rappels/route.ts')
  const selects = [...src.matchAll(/\.select\('([^']*)'\)/g)].map((m) => m[1]).join(' | ')
  assert.doesNotMatch(selects, /reason|source/)
  assert.match(src, /isDermatoDoctor/)
  assert.match(src, /permissions\.patients_contact/)
  assert.match(src, /\.in\('status', RAPPELS_OUVERTS\)/)
  // Le médecin garde son encart (avec motif) : celui-ci n'est montré qu'à l'accueil.
  // Phase 10 : et seulement dans un cabinet de dermatologie au Cabinet complet
  // (les autres cabinets ne montent ni l'encart ni ses requêtes).
  const salle = lire('components/cabinet/WaitingRoomClient.tsx')
  assert.match(salle, /\{dermato && !medecin && <RappelsAAppeler \/>\}/)
  assert.match(salle, /\{dermato && <SeancesAProgrammer /)
  assert.match(lire('app/cabinet/attente/page.tsx'), /<WaitingRoomClient dermato=\{dermato\} \/>/)
  assert.match(lire('app/(dashboard)/salle-attente/page.tsx'), /dermato=\{dermato\}/)
})

test('migration v119 : additive, programmation réservée au serveur', () => {
  const sql = lire('supabase/migration_v119_seances_agenda_dermato.sql').replace(/--.*$/gm, '')
  assert.doesNotMatch(sql, /drop\s+table|delete\s+from|truncate|drop\s+column/i)
  assert.match(sql, /add column if not exists appointment_id uuid references public\.appointments\(id\) on delete set null/)
  assert.match(sql, /revoke all on function public\.programmer_seance\([^)]*\) from public, anon, authenticated/)
  assert.match(sql, /grant execute on function public\.programmer_seance\([^)]*\) to service_role;/)
  // Les règles de la v116 sont toutes reprises dans la nouvelle version de la fonction.
  for (const regle of ['Une séance se réalise en enregistrant son acte', 'Pour défaire une séance réalisée, annulez son acte',
    'Une séance réalisée ne change ni d', 'Une séance ne change pas de protocole', 'fusion_en_cours']) {
    assert.ok(sql.includes(regle), regle)
  }
})

test('les autres spécialités ne voient rien : encarts et compteurs réservés au dermatologue', () => {
  assert.match(lire('app/(dashboard)/dashboard/page.tsx'), /\{acces && estDermato && <ASuivreDermato \/>\}/)
  assert.match(lire('app/api/dermato/a-suivre/route.ts'), /isDermatoDoctor\(specialitesDu\(doctor\)\)/)
  assert.match(lire('components/dermato/ProgrammerSeances.tsx'), /\/api\/cabinet\/seances/)
})
