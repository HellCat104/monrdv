// Spécialités discrètes : rien ne part vers le patient qui nomme la psychiatrie.
import test from 'node:test'
import assert from 'node:assert/strict'
import { specialiteDiscrete, specialitePourPatient } from './discretion.js'

test('psychiatrie et voisines : spécialité tue', () => {
  for (const s of ['Psychiatre', 'Pédopsychiatre', 'Neuropsychiatre', 'Psychologue', 'Psychothérapeute', 'Addictologue', 'Sexologue']) {
    assert.ok(specialiteDiscrete(s), s)
    assert.equal(specialitePourPatient(s), '', s)
  }
})

test('les autres spécialités restent écrites', () => {
  for (const s of ['Cardiologue', 'Dentiste', 'Gynécologue', 'Médecin généraliste', 'Urologue', 'Neurologue']) {
    assert.ok(!specialiteDiscrete(s), s)
    assert.equal(specialitePourPatient(s), s)
  }
  assert.equal(specialitePourPatient(null), '')
  assert.equal(specialitePourPatient('  Pédiatre '), 'Pédiatre')
})
