// Chantier des onze spécialités (14 déc. 2026) — phase 4 : la pneumologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  brancheSpecialite, totalScore, scoreComplet, scoreVisible, etatEcheances, etatJalons, resumeFiche,
} from './specialites.js'
import { PNEUMO, ACT, CAT, MMRC, EPWORTH } from './specialite-pneumo.js'
import { brancheDeveloppee } from './plan.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => PNEUMO.fiches.find((f) => f.cle === cle)
const prog = (cle) => PNEUMO.programmes.find((p) => p.cle === cle)
const toutes = (score, i) => Object.fromEntries(score.items.map((it) => [it.cle, String(i)]))

test('branche : pneumologue et pneumo-phtisiologue reconnus', () => {
  for (const s of ['Pneumologue', 'Pneumo-phtisiologue', 'pneumologie', 'Phtisiologue']) {
    assert.equal(brancheSpecialite([s])?.cle, 'pneumo', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
})

test('ACT : 5 à 25, seuils 20 et 16', () => {
  assert.equal(totalScore(ACT, toutes(ACT, 0)), 5, 'la pire réponse partout vaut 5')
  assert.equal(totalScore(ACT, toutes(ACT, 4)), 25)
  assert.equal(scoreComplet(ACT, { activites: '4' }), false)
  assert.match(ACT.lecture(20, {}), /contrôlé \(20/)
  assert.match(ACT.lecture(19, {}), /insuffisamment/)
  assert.match(ACT.lecture(15, {}), /très mal/)
})

test('CAT : huit échelles de 0 à 5, seuils 10, 21 et 31', () => {
  assert.equal(totalScore(CAT, toutes(CAT, 0)), 0)
  assert.equal(totalScore(CAT, toutes(CAT, 5)), 40)
  assert.equal(totalScore(CAT, { ...toutes(CAT, 1), toux: '3' }), 10)
  assert.match(CAT.lecture(9, {}), /faible/)
  assert.match(CAT.lecture(10, {}), /moyen/)
  assert.match(CAT.lecture(21, {}), /important \(21/)
  assert.match(CAT.lecture(31, {}), /très important/)
})

test('mMRC et Epworth', () => {
  assert.equal(totalScore(MMRC, { stade: '2' }), 2)
  assert.match(MMRC.lecture(2, {}), /significative/)
  assert.match(MMRC.lecture(1, {}), /faible/)
  assert.equal(totalScore(EPWORTH, toutes(EPWORTH, 3)), 24)
  assert.match(EPWORTH.lecture(10, {}), /Pas de somnolence/)
  assert.match(EPWORTH.lecture(11, {}), /excessive/)
  assert.match(EPWORTH.lecture(16, {}), /sévère/)
})

test('les questionnaires sous licence le disent', () => {
  for (const s of [ACT, CAT, EPWORTH]) assert.match(s.reference, /Licence à vérifier/, s.cle)
  assert.doesNotMatch(MMRC.reference, /Licence/)
})

test('un questionnaire n’apparaît qu’avec son suivi — ou s’il a déjà servi', () => {
  assert.equal(scoreVisible(ACT, []), false)
  const asthme = [fait('p', 'programme', '2026-01-01', { programme: 'asthme', actif: true })]
  assert.equal(scoreVisible(ACT, asthme), true)
  assert.equal(scoreVisible(CAT, asthme), false, 'la BPCO n’est pas activée')
  const desactive = [...asthme,
    fait('s', 'score', '2026-02-01', { score: 'act', total: 18, reponses: {} }),
    fait('q', 'programme', '2026-03-01', { programme: 'asthme', actif: false }, '2026-03-01T10:00:00Z')]
  assert.equal(scoreVisible(ACT, desactive), true, 'un ACT déjà fait reste lisible')
})

test('suivi de l’asthme : l’ACT est une échéance tenue par le score lui-même', () => {
  const p = prog('asthme')
  const faits = [fait('s', 'score', '2026-08-01', { score: 'act', total: 21, reponses: {} })]
  const mesures = [{ measured_at: '2026-03-10T10:00:00Z', values: { vems_pct: 82 } }]
  const par = Object.fromEntries(etatEcheances(p, mesures, faits, '2026-12-14').map((e) => [e.echeance.cle, e]))
  assert.equal(par.act.statut, 'en_retard')
  assert.equal(par.act.prochain, '2026-11-01')
  assert.equal(par.spirometrie.statut, 'a_jour')
  // Un ACT annulé ne compte pas.
  const annule = [fait('s', 'score', '2026-12-01', { score: 'act', total: 21, reponses: {} }, '2026-12-01T09:00:00Z', '2026-12-01T09:05:00Z')]
  assert.equal(etatEcheances(p, [], annule, '2026-12-14').find((e) => e.echeance.cle === 'act').statut, 'jamais')
})

test('tuberculose : mois de traitement, contrôles de fin de 2e, 5e et 6e mois', () => {
  const f = fiche('tuberculose')
  assert.equal(resumeFiche(f, { debut: '2026-10-01', schema: '2RHZE/4RH' }, '2026-12-14'), '3e mois de traitement (depuis le 01/10/2026) · 2RHZE/4RH')
  assert.equal(resumeFiche(f, { debut: '2026-12-14' }, '2026-12-14'), '1er mois de traitement (depuis le 14/12/2026)')
  assert.match(resumeFiche(f, { debut: '2027-01-01' }, '2026-12-14'), /à préciser/)
  const faits = [fait('t', 'fiche:tuberculose', '2026-10-01', { debut: '2026-10-01' })]
  const par = Object.fromEntries(etatJalons(prog('tuberculose'), faits, '2026-12-14').map((e) => [e.jalon.cle, e]))
  assert.equal(par.bk_m2.statut, 'en_retard', 'semaines 8–9 : du 26/11 au 09/12')
  assert.equal(par.bk_m2.au, '2026-12-09')
  assert.equal(par.bk_m5.statut, 'a_venir')
  assert.equal(f.facultative, true)
  assert.equal(f.libelleArret, 'Traitement terminé')
})

test('tabac et traitement inhalé en une ligne', () => {
  assert.equal(resumeFiche(fiche('tabac'), { statut: 'Sevré', pa: '30' }), 'Sevré · 30 paquets-années')
  assert.equal(resumeFiche(fiche('tabac'), { statut: 'Non-fumeur', pa: '0', autre: 'biomasse' }), 'Non-fumeur · biomasse')
  assert.equal(resumeFiche(fiche('inhale'), { traitement: 'budésonide-formotérol 200', technique: 'À revoir' }),
    'budésonide-formotérol 200 · technique à revoir')
})
