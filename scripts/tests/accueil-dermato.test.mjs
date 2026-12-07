// L'accueil dermatologique compte la journée à partir des rendez-vous déjà chargés.
import test from 'node:test'
import assert from 'node:assert/strict'
import { compterJournee } from './dermato.js'

test('compteurs de la journée : attente, consultation, à venir, terminées', () => {
  const j = compterJournee([
    { queue_status: null }, { queue_status: null },
    { queue_status: 'arrive' },
    { queue_status: 'en_consultation' },
    { queue_status: 'parti' }, { queue_status: 'parti' },
    { queue_status: 'hopital' },
  ])
  assert.deepEqual(j, { total: 7, attente: 1, consultation: 1, terminees: 2, aVenir: 2 })
})

test('journée vide : tout à zéro', () => {
  assert.deepEqual(compterJournee([]), { total: 0, attente: 0, consultation: 0, terminees: 0, aVenir: 0 })
})
