// L'ordre de la salle d'attente : le même sur TOUS les écrans (accueil,
// salle d'attente du médecin, bandeau de son agenda). Trois écrans triaient
// chacun à sa façon ; l'urgence n'apparaissait en tête que chez l'accueil.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ordreFile, retardMinutes } from './file-attente.js'

test('ordreFile : urgences d’abord, puis ordre d’arrivée, puis heure du RDV', () => {
  const liste = [
    { id: 'b', time: '09:00', queue_arrived_at: '2026-12-06T09:10:00Z' },
    { id: 'c', time: '08:30', queue_arrived_at: null },
    { id: 'u', time: '11:00', queue_arrived_at: '2026-12-06T09:40:00Z', urgent: true },
    { id: 'a', time: '10:00', queue_arrived_at: '2026-12-06T09:05:00Z' },
    { id: 'd', time: '08:00', queue_arrived_at: null },
  ]
  assert.deepEqual(ordreFile(liste).map((x) => x.id), ['u', 'a', 'b', 'd', 'c'])
})

test('ordreFile ne modifie pas la liste reçue', () => {
  const liste = [{ id: 'x', time: '10:00' }, { id: 'y', time: '09:00' }]
  ordreFile(liste)
  assert.deepEqual(liste.map((x) => x.id), ['x', 'y'])
})

test('retardMinutes : rien une fois le patient dans la file, rien un autre jour', () => {
  const maintenant = new Date(2026, 11, 6, 10, 0)
  assert.equal(retardMinutes({ date: '2026-12-06', time: '09:00', queue_status: 'arrive' }, maintenant), null)
  assert.equal(retardMinutes({ date: '2026-12-05', time: '09:00' }, maintenant), null)
})
