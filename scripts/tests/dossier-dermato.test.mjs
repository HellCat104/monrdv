// Phase 2 de la branche Dermatologie : le dossier patient.
// Données entièrement fictives — aucune donnée médicale réelle.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PHOTOTYPES, libellePhototype, phototypeDepuisSaisie, syntheseDermato, tranche, TRANCHE_HISTORIQUE,
} from './dermato.js'
import { champsRetires, libelleChampSensible, CHAMPS_SENSIBLES } from './motifs-dossier.js'
import { CHAMPS_ANTECEDENTS } from './journal-medical.js'

test('phototypes : six valeurs de I à VI, dans l’ordre', () => {
  assert.equal(PHOTOTYPES.length, 6)
  assert.deepEqual(PHOTOTYPES.map((p) => p.code), ['I', 'II', 'III', 'IV', 'V', 'VI'])
  assert.deepEqual(PHOTOTYPES.map((p) => p.valeur), [1, 2, 3, 4, 5, 6])
})

test('libellé du phototype : nombre ou texte du menu ; rien pour une valeur invalide', () => {
  assert.match(libellePhototype(3), /^Phototype III — /)
  assert.match(libellePhototype('6'), /^Phototype VI — /)
  for (const v of [null, undefined, '', ' ', 0, 7, '2.5', 'III', 'abc']) assert.equal(libellePhototype(v), null)
})

test('saisie du phototype : un entier de 1 à 6, sinon null (jamais une valeur que la base refuserait)', () => {
  assert.equal(phototypeDepuisSaisie('4'), 4)
  assert.equal(phototypeDepuisSaisie(' 1 '), 1)
  for (const v of ['', null, undefined, '0', '7', '3.5', 'IV', '-2']) assert.equal(phototypeDepuisSaisie(v), null)
})

const vide = { prescriptions: [], notes: [], documents: [] }

test('synthèse : dernière visite honorée, prochain rendez-vous ; annulés et absents écartés', () => {
  const s = syntheseDermato({
    ...vide, aujourdhui: '2026-12-07',
    appointments: [
      { date: '2026-11-02', time: '10:00', status: 'confirmed', attendance: 'present' },
      { date: '2026-11-20', time: '09:00', status: 'cancelled' },                    // annulé
      { date: '2026-11-25', time: '09:00', status: 'confirmed', attendance: 'absent' }, // absent
      { date: '2026-10-01', time: '11:00', status: 'confirmed' },
      { date: '2027-01-10', time: '14:30:00', status: 'pending' },
      { date: '2026-12-20', time: '08:15', status: 'confirmed' },
      { date: '2026-12-15', time: '10:00', status: 'cancelled' },                    // annulé
    ],
  })
  assert.equal(s.derniereVisite, '2026-11-02')
  assert.deepEqual(s.prochainRdv, { jour: '2026-12-20', heure: '08:15' })
  assert.equal(s.visites, 2)
  assert.deepEqual(s.joursVisites, ['2026-11-02', '2026-10-01'])
})

test('synthèse : un rendez-vous du jour compte comme visite une fois le patient reparti, sinon il est « prochain »', () => {
  const parti = syntheseDermato({ ...vide, aujourdhui: '2026-12-07',
    appointments: [{ date: '2026-12-07', time: '10:00', status: 'confirmed', queue_status: 'parti' }] })
  assert.equal(parti.derniereVisite, '2026-12-07')
  assert.equal(parti.prochainRdv, null)
  const enAttente = syntheseDermato({ ...vide, aujourdhui: '2026-12-07',
    appointments: [{ date: '2026-12-07', time: '16:00', status: 'confirmed', queue_status: 'arrive' }] })
  assert.equal(enAttente.derniereVisite, null)
  assert.deepEqual(enAttente.prochainRdv, { jour: '2026-12-07', heure: '16:00' })
})

test('synthèse : les ordonnances annulées ou remplacées ne datent pas le dernier traitement', () => {
  const s = syntheseDermato({
    aujourdhui: '2026-12-07', appointments: [], notes: [{ created_at: '2026-11-01T10:00:00Z' }],
    documents: [{ created_at: '2026-10-01T10:00:00Z' }, { created_at: '2026-09-01T10:00:00Z' }],
    prescriptions: [
      { created_at: '2026-12-01T09:00:00Z', statut: 'annulee' },
      { created_at: '2026-11-28T09:00:00Z', statut: 'remplacee' },
      { created_at: '2026-11-15T09:00:00Z', statut: 'finalisee' },
      { created_at: '2026-06-15T09:00:00Z', statut: null }, // avant la v107
    ],
  })
  assert.equal(s.derniereOrdonnance, '2026-11-15')
  assert.equal(s.ordonnances, 2)
  assert.equal(s.notes, 1)
  assert.equal(s.documents, 2)
})

test('synthèse d’un dossier vide : rien d’inventé', () => {
  const s = syntheseDermato({ ...vide, aujourdhui: '2026-12-07', appointments: [] })
  assert.deepEqual(s, {
    derniereVisite: null, prochainRdv: null, derniereOrdonnance: null,
    visites: 0, joursVisites: [], ordonnances: 0, notes: 0, documents: 0,
  })
})

test('affichage par tranches : ce qu’on montre et ce qui reste', () => {
  const l = Array.from({ length: 23 }, (_, i) => i)
  assert.deepEqual(tranche(l, TRANCHE_HISTORIQUE), { affiches: l.slice(0, 10), restants: 13 })
  assert.equal(tranche(l, 20).restants, 3)
  assert.deepEqual(tranche(l, 30), { affiches: l, restants: 0 })
  assert.deepEqual(tranche([], 10), { affiches: [], restants: 0 })
  assert.deepEqual(tranche(l, -5), { affiches: [], restants: 23 })
})

test('effacer ou changer le terrain dermatologique demande un motif ; le compléter, non', () => {
  assert.ok(CHAMPS_SENSIBLES.includes('phototype'))
  const avant = { phototype: 3, antecedents_dermato: 'Acné sévère à 16 ans', traitements_anterieurs: 'Isotrétinoïne 2023' }
  assert.deepEqual(champsRetires(avant, { phototype: 4 }), ['phototype'])
  assert.deepEqual(champsRetires(avant, { phototype: null }), ['phototype'])
  assert.deepEqual(champsRetires(avant, { phototype: 3 }), [])
  assert.deepEqual(champsRetires(avant, { antecedents_dermato: 'Acné sévère à 16 ans ; eczéma de l’enfance' }), [])
  assert.deepEqual(champsRetires(avant, { traitements_anterieurs: null }), ['traitements_anterieurs'])
  // Une fiche d'une autre spécialité n'envoie pas ces champs : rien à demander.
  assert.deepEqual(champsRetires(avant, { allergies: null }), [])
  assert.equal(libelleChampSensible('antecedents_dermato'), 'Antécédents dermatologiques')
})

test('journal des modifications : le filtre « Antécédents » couvre le terrain dermatologique', () => {
  for (const c of ['phototype', 'antecedents_dermato', 'traitements_anterieurs']) assert.ok(CHAMPS_ANTECEDENTS.includes(c), c)
})
