// Chantier des onze spécialités (14 déc. 2026) — phase 9 : la psychiatrie.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheSpecialite, totalScore, scoreComplet, scoreVisible, etatEcheances, resumeFiche, lignesConsultation } from './specialites.js'
import { PSYCHIATRIE, PHQ9, GAD7 } from './specialite-psy.js'
import { brancheDeveloppee } from './plan.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => PSYCHIATRIE.fiches.find((f) => f.cle === cle)
const prog = (cle) => PSYCHIATRIE.programmes.find((p) => p.cle === cle)
const toutes = (score, i) => Object.fromEntries(score.items.map((it) => [it.cle, String(i)]))

test('branche : psychiatre et pédopsychiatre reconnus, psychologue non', () => {
  for (const s of ['Psychiatre', 'Pédopsychiatre', 'Neuropsychiatre', 'psychiatrie']) {
    assert.equal(brancheSpecialite([s])?.cle, 'psy', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Psychologue', 'Psychomotricien', 'Neurologue', 'Psychothérapeute']) {
    assert.equal(brancheSpecialite([s]), null, s)
    assert.equal(brancheDeveloppee([s]), false, s)
  }
})

test('PHQ-9 : 9 questions de 0 à 3, seuils 5/10/15/20', () => {
  assert.equal(PHQ9.items.length, 9)
  assert.equal(totalScore(PHQ9, toutes(PHQ9, 3)), 27)
  assert.equal(scoreComplet(PHQ9, { ...toutes(PHQ9, 1), idees: undefined }), false)
  assert.match(PHQ9.lecture(4, {}), /minimes/)
  assert.match(PHQ9.lecture(5, {}), /légers/)
  assert.match(PHQ9.lecture(10, {}), /modérés \(10/)
  assert.match(PHQ9.lecture(15, {}), /modérément sévères/)
  assert.match(PHQ9.lecture(20, {}), /sévères \(20/)
})

test('PHQ-9 : la question 9 alerte quel que soit le total', () => {
  // Total 1 (léger), mais « Plusieurs jours » à la question 9.
  const r = { ...toutes(PHQ9, 0), idees: '1' }
  assert.equal(totalScore(PHQ9, r), 1)
  assert.match(PHQ9.alerte(r), /Question 9 positive/)
  assert.equal(PHQ9.alerte({ ...toutes(PHQ9, 3), idees: '0' }), null)
  assert.equal(PHQ9.alerte({}), null)
  // Reprise dans la consultation, après la lecture.
  const faits = [fait('s', 'score', '2026-12-10', { score: 'phq9', total: 1, reponses: r })]
  const l = lignesConsultation(PSYCHIATRIE, faits, '2026-12-14', {})
  assert.ok(l.some((x) => /PHQ-9.*1 \/ 27.*minimes.*Question 9 positive/.test(x)), l.join('\n'))
})

test('GAD-7 : 7 questions, max 21, seuils', () => {
  assert.equal(GAD7.items.length, 7)
  assert.equal(totalScore(GAD7, toutes(GAD7, 3)), 21)
  assert.match(GAD7.lecture(9, {}), /légère/)
  assert.match(GAD7.lecture(15, {}), /sévère/)
  assert.equal(GAD7.alerte, undefined)
})

test('questionnaires visibles seulement avec leur suivi', () => {
  const sans = []
  const avec = [fait('p', 'programme', '2026-12-01', { programme: 'depression', actif: true })]
  assert.equal(scoreVisible(PHQ9, sans), false)
  assert.equal(scoreVisible(PHQ9, avec), true)
  assert.equal(scoreVisible(GAD7, avec), false)
})

test('fiche traitement : molécules, ancienneté, observance', () => {
  const r = resumeFiche(fiche('traitement'), { molecules: 'Sertraline 50 mg', depuis: '2026-09-01', observance: 'Partielle' }, '2026-12-14')
  assert.equal(r, 'Sertraline 50 mg · depuis le 01/09/2026 (3 mois) · observance partielle')
  assert.equal(fiche('traitement').dansConsultation, true)
})

test('fiche risque suicidaire : résumé, rouge si élevé ou avec plan', () => {
  const f = fiche('risque')
  assert.equal(f.facultative, true)
  assert.equal(resumeFiche(f, { niveau: 'Modéré', idees: 'Passives', plan_securite: 'Oui', entourage: 'Non' }, '2026-12-14'),
    'Risque modéré · idées : passives · plan de sécurité remis')
  assert.equal(f.alerte({ niveau: 'Modéré', idees: 'Passives' }), false)
  assert.equal(f.alerte({ niveau: 'Élevé' }), true)
  assert.equal(f.alerte({ niveau: 'Faible', idees: 'Avec plan' }), true)
})

test('surveillance du lithium : lithiémie saisie = échéance à jour', () => {
  const faits = [fait('p', 'programme', '2026-01-01', { programme: 'lithium', actif: true })]
  const mesures = [{ id: '1', measured_at: '2026-11-01T10:00:00Z', values: { lithiemie: 0.72 } }]
  const e = etatEcheances(prog('lithium'), mesures, faits, '2026-12-14')
  assert.equal(e.find((x) => x.echeance.cle === 'lithiemie').statut, 'a_jour')
  assert.equal(e.find((x) => x.echeance.cle === 'tsh').statut, 'jamais')
})

test('trames : chacune demande l’évaluation du risque suicidaire', () => {
  for (const t of PSYCHIATRIE.trames) assert.match(t.champs.hypotheses, /Risque suicidaire/, t.cle)
})
