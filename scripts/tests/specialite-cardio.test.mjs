// Chantier des onze spécialités (14 déc. 2026) — phase 2 : la cardiologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  totalScore, scoreComplet, resultatsScore, reponsesDeDepart, resumeFiche,
  brancheSpecialite, avecIndicateursDeSpecialite, etatEcheances,
} from './specialites.js'
import { CARDIO, CHA2DS2_VA, HAS_BLED } from './specialite-cardio.js'
import { brancheDeveloppee } from './plan.js'
import { VITAL_DEFS } from '../types/index.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })

test('branche : le cardiologue est reconnu, le chirurgien cardiaque non', () => {
  for (const s of ['Cardiologue', 'cardiologie', 'Cardiologue interventionnel']) {
    assert.equal(brancheSpecialite([s])?.cle, 'cardio', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Chirurgien cardiaque', 'Chirurgien cardio-vasculaire']) {
    assert.equal(brancheSpecialite([s]), null, s)
    assert.equal(brancheDeveloppee([s]), false, s)
  }
  assert.equal(brancheSpecialite(['Endocrinologue'])?.cle, 'endocrino', 'l’endocrinologue ne bascule pas')
})

test('CHA₂DS₂-VA (ESC 2024) : points, âge à trois tranches, seuils 1 et 2', () => {
  assert.equal(totalScore(CHA2DS2_VA, {}), 0)
  assert.equal(scoreComplet(CHA2DS2_VA, {}), false, 'l’âge est une question à choix : obligatoire')
  assert.equal(scoreComplet(CHA2DS2_VA, { age: '0' }), true)
  // Femme de 78 ans hypertendue, sans autre facteur : 3 (le sexe ne compte plus).
  assert.equal(totalScore(CHA2DS2_VA, { age: '2', hta: 'oui' }), 3)
  // Tout présent : 1 + 1 + 2 + 1 + 2 + 1 = 8.
  assert.equal(totalScore(CHA2DS2_VA, { ic: 'oui', hta: 'oui', age: '2', diabete: 'oui', avc: 'oui', vasculaire: 'oui' }), 8)
  assert.match(CHA2DS2_VA.lecture(0, {}), /faible/)
  assert.match(CHA2DS2_VA.lecture(1, {}), /à envisager/)
  assert.match(CHA2DS2_VA.lecture(2, {}), /recommandée/)
  // Réponse illisible : ignorée, pas comptée.
  assert.equal(totalScore(CHA2DS2_VA, { age: '9', hta: 'non' }), 0)
  assert.equal(scoreComplet(CHA2DS2_VA, { age: '9' }), false)
})

test('HAS-BLED : neuf cases d’un point, risque élevé à partir de 3', () => {
  assert.equal(HAS_BLED.items.length, 9)
  assert.equal(scoreComplet(HAS_BLED, {}), true, 'que des cases : rien de coché = 0, complet')
  assert.equal(totalScore(HAS_BLED, { age: 'oui', medicaments: 'oui' }), 2)
  assert.match(HAS_BLED.lecture(2, {}), /faible/)
  assert.match(HAS_BLED.lecture(3, {}), /élevé/)
})

test('pré-remplissage : l’âge du dossier et les facteurs de risque déjà notés', () => {
  assert.deepEqual(CHA2DS2_VA.preremplir({ age: 64 }), { age: '0' })
  assert.deepEqual(CHA2DS2_VA.preremplir({ age: 65 }), { age: '1' })
  assert.deepEqual(CHA2DS2_VA.preremplir({ age: 75, fiches: { facteurs: { hta: 'Oui', tabac: 'Tabac actif' } } }), { age: '2', hta: 'oui' })
  assert.deepEqual(CHA2DS2_VA.preremplir({}), {}, 'âge inconnu : on ne devine pas')
  assert.deepEqual(HAS_BLED.preremplir({ age: 65 }), {}, 'HAS-BLED : plus de 65 ans, pas 65')
  assert.deepEqual(HAS_BLED.preremplir({ age: 66 }), { age: 'oui' })
})

test('recalcul : repart du dernier calcul, l’âge du jour l’emporte ; un calcul annulé ne compte pas', () => {
  const faits = [
    fait('1', 'score', '2025-01-10', { score: 'cha2ds2va', total: 2, reponses: { age: '1', avc: 'oui' } }),
    fait('2', 'score', '2026-03-02', { score: 'cha2ds2va', total: 4, reponses: { age: '1', avc: 'oui', ic: 'oui' } }, '2026-03-02T09:00:00Z', '2026-03-02T10:00:00Z'),
    fait('3', 'score', '2025-06-01', { score: 'hasbled', total: 1, reponses: { age: 'oui' } }),
  ]
  const r = resultatsScore(faits, 'cha2ds2va')
  assert.deepEqual(r.map((x) => x.total), [2], 'l’annulé est ignoré, HAS-BLED à part')
  assert.deepEqual(reponsesDeDepart(CHA2DS2_VA, faits, { age: 76 }), { age: '2', avc: 'oui' })
  assert.deepEqual(reponsesDeDepart(HAS_BLED, [], {}), {})
})

test('fiche des facteurs de risque : le résumé ne cite que ce qui est présent', () => {
  const f = CARDIO.fiches.find((x) => x.cle === 'facteurs')
  assert.equal(resumeFiche(f, { hta: 'Oui', diabete: '', dyslipidemie: 'Oui', tabac: 'Tabac sevré' }), 'HTA · Dyslipidémie · Tabac sevré')
  assert.equal(resumeFiche(f, {}), '')
})

test('suivi sous AVK : INR mensuel, en retard après un mois', () => {
  const p = CARDIO.programmes.find((x) => x.cle === 'avk')
  const mesures = [{ measured_at: '2026-11-02T10:00:00Z', values: { inr: 2.4 } }]
  const [inr] = etatEcheances(p, mesures, [], '2026-12-14')
  assert.equal(inr.statut, 'en_retard')
  assert.equal(inr.prochain, '2026-12-02')
  const [ok] = etatEcheances(p, [{ measured_at: '2026-12-01T10:00:00Z', values: { inr: 2.6 } }], [], '2026-12-14')
  assert.equal(ok.statut, 'bientot')
})

test('constantes : INR et FEVG s’ajoutent chez le cardiologue seulement', () => {
  const cles = avecIndicateursDeSpecialite(VITAL_DEFS, ['Cardiologue']).map((d) => d.key)
  for (const k of ['inr', 'fevg', 'ldl', 'creatinine']) assert.ok(cles.includes(k), k)
  assert.equal(new Set(cles).size, cles.length)
  assert.ok(!avecIndicateursDeSpecialite(VITAL_DEFS, ['Endocrinologue']).some((d) => d.key === 'inr'))
})
