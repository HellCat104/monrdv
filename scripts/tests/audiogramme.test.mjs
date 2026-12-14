// Audiogramme tonal ORL (compléments GestiCab, 15 déc. 2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { perteMoyenne, degre, resumeAudiogramme, lireSaisie } from './audiogramme.js'

test('moyenne BIAP : 500, 1000, 2000, 4000 Hz', () => {
  // (30 + 35 + 40 + 45) / 4 = 37,5 → 38
  assert.equal(perteMoyenne({ 250: 20, 500: 30, 1000: 35, 2000: 40, 4000: 45, 8000: 70 }), 38)
  assert.equal(perteMoyenne({ 500: 30, 1000: 35, 2000: 40 }), null, 'il manque 4000 Hz')
  assert.equal(perteMoyenne(undefined), null)
})

test('degrés BIAP aux limites', () => {
  assert.equal(degre(20), 'audition normale')
  assert.equal(degre(21), 'surdité légère')
  assert.equal(degre(40), 'surdité légère')
  assert.equal(degre(41), 'surdité moyenne')
  assert.equal(degre(70), 'surdité moyenne')
  assert.equal(degre(90), 'surdité sévère')
  assert.equal(degre(91), 'surdité profonde')
  assert.equal(degre(null), '')
})

test('résumé et saisie', () => {
  const { donnees, erreurs } = lireSaisie({
    od: { 250: '25', 500: '30', 1000: '35', 2000: '40', 4000: '45,0', 8000: '' },
    og: { 500: '10', 1000: '15', 2000: '20', 4000: '25' },
  })
  assert.deepEqual(erreurs, [])
  assert.deepEqual(donnees.od, { 250: 25, 500: 30, 1000: 35, 2000: 40, 4000: 45 })
  assert.equal(resumeAudiogramme(donnees), 'OD 38 dB (surdité légère) · OG 18 dB (audition normale)')
  assert.deepEqual(lireSaisie({ od: { 1000: '130' }, og: { 500: 'abc' } }).erreurs,
    ['OD 1000 Hz : entre -10 et 120 dB', 'OG 500 Hz : entre -10 et 120 dB'])
  assert.equal(resumeAudiogramme({ od: { 1000: 30 }, og: {} }), 'OD incomplet · OG incomplet')
})
