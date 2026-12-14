// Chantier des onze spécialités (14 déc. 2026) — phase 8 : l'urologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheSpecialite, totalScore, scoreComplet, scoreVisible, etatEcheances, resumeFiche, lignesConsultation } from './specialites.js'
import { UROLOGIE, IPSS, IIEF5 } from './specialite-uro.js'
import { brancheDeveloppee } from './plan.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => UROLOGIE.fiches.find((f) => f.cle === cle)
const prog = (cle) => UROLOGIE.programmes.find((p) => p.cle === cle)
const toutes = (score, i) => Object.fromEntries(score.items.map((it) => [it.cle, String(i)]))

test('branche : urologue reconnu, néphrologue non', () => {
  for (const s of ['Urologue', 'Chirurgien urologue', 'urologie']) {
    assert.equal(brancheSpecialite([s])?.cle, 'uro', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  // « Neurologue » contient « urolog » : piège trouvé par l'essai de la v128.
  for (const s of ['Néphrologue', 'Neurologue', 'Neuro-chirurgien']) {
    assert.equal(brancheSpecialite([s]), null, s)
    assert.equal(brancheDeveloppee([s]), false, s)
  }
})

test('IPSS : 7 questions de 0 à 5, seuils 8 et 20', () => {
  assert.equal(IPSS.items.length, 7)
  assert.equal(totalScore(IPSS, toutes(IPSS, 0)), 0)
  assert.equal(totalScore(IPSS, toutes(IPSS, 5)), 35)
  assert.equal(scoreComplet(IPSS, { ...toutes(IPSS, 1), nycturie: undefined }), false)
  assert.match(IPSS.lecture(7, {}), /légers/)
  assert.match(IPSS.lecture(8, {}), /modérés/)
  assert.match(IPSS.lecture(19, {}), /modérés/)
  assert.match(IPSS.lecture(20, {}), /sévères/)
})

test('IIEF-5 : de 1 (sans rapport) à 25, seuils publiés', () => {
  // Indice 0 = « Très faible » (1 point) pour la confiance, « Pas de rapport » (0) pour les autres.
  assert.equal(totalScore(IIEF5, toutes(IIEF5, 0)), 1)
  assert.equal(totalScore(IIEF5, toutes(IIEF5, 4)), 5 + 4 * 4)
  assert.equal(totalScore(IIEF5, { confiance: '4', rigidite: '5', maintien: '5', difficulte: '5', satisfaction: '5' }), 25)
  assert.match(IIEF5.lecture(22, {}), /Pas de dysfonction/)
  assert.match(IIEF5.lecture(21, {}), /légère \(/)
  assert.match(IIEF5.lecture(12, {}), /légère à modérée/)
  assert.match(IIEF5.lecture(8, {}), /modérée \(8/)
  assert.match(IIEF5.lecture(5, {}), /sévère/)
  assert.match(IIEF5.reference, /Licence à vérifier/)
})

test('scores visibles avec leur suivi seulement', () => {
  assert.equal(scoreVisible(IPSS, []), false)
  assert.equal(scoreVisible(IIEF5, [fait('p', 'programme', '2026-01-01', { programme: 'erection', actif: true })]), true)
})

test('sonde double J : date de retrait annoncée, rapprochée, puis dépassée', () => {
  const f = fiche('sonde')
  const d = { cote: 'Gauche', pose: '2026-11-10', retrait: '2027-02-10' }
  assert.equal(resumeFiche(f, d, '2026-12-14'), 'En place à gauche · posée le 10/11/2026 (1 mois) · à retirer avant le 10/02/2027')
  assert.equal(resumeFiche(f, d, '2027-02-03'), 'En place à gauche · posée le 10/11/2026 (2 mois) · à retirer avant le 10/02/2027 (dans 7 jours)')
  assert.equal(resumeFiche(f, d, '2027-02-11'), 'En place à gauche · posée le 10/11/2026 (3 mois) · RETRAIT DÉPASSÉ : prévu avant le 10/02/2027')
  assert.equal(resumeFiche(f, { cote: 'Droite', pose: '2026-12-01' }, '2026-12-14'), 'En place à droite · posée le 01/12/2026 · date de retrait à fixer')
  assert.ok(f.champs.find((c) => c.cle === 'retrait').futur)
  assert.equal(f.libelleArret, 'Sonde retirée')
  // En rouge sur la carte une fois la date passée, pas avant.
  assert.equal(f.alerte(d, '2027-02-10'), false)
  assert.equal(f.alerte(d, '2027-02-11'), true)
  assert.equal(f.alerte({ pose: '2026-12-01' }, '2027-02-11'), false)
})

test('cancer de la prostate et lithiase : une ligne chacun', () => {
  assert.equal(resumeFiche(fiche('prostate'), { isup: '2', stade: 'cT1c', traitement: 'Surveillance active', depuis: '2025-12-01' }, '2026-12-14'),
    'ISUP 2 · cT1c · Surveillance active · depuis le 01/12/2025 (12 mois)')
  assert.equal(resumeFiche(fiche('lithiase'), { siege: 'Rein gauche, calice inférieur', taille: '8', nature: 'Oxalate de calcium' }, '2026-12-14'),
    'Rein gauche, calice inférieur · 8 mm · Oxalate de calcium')
})

test('consultation : la sonde JJ et l’IPSS en tête', () => {
  const faits = [
    fait('s', 'fiche:sonde', '2026-11-10', { cote: 'Gauche', pose: '2026-11-10', retrait: '2026-12-01' }),
    fait('i', 'score', '2026-12-14', { score: 'ipss', total: 14, reponses: {} }),
  ]
  assert.deepEqual(lignesConsultation(UROLOGIE, faits, '2026-12-14', {}), [
    'Sonde double J : En place à gauche · posée le 10/11/2026 (1 mois) · RETRAIT DÉPASSÉ : prévu avant le 01/12/2026',
    'IPSS : 14 / 35 — Symptômes modérés (8 à 19).',
  ])
})

test('suivi de la prostate : PSA annuel, IPSS tous les 6 mois', () => {
  const faits = [fait('p', 'programme', '2026-01-01', { programme: 'hbp', actif: true }),
    fait('i', 'score', '2026-05-01', { score: 'ipss', total: 12, reponses: {} })]
  const mesures = [{ measured_at: '2026-03-01T10:00:00Z', values: { psa: 2.4, qmax: 9.5 } }]
  const par = Object.fromEntries(etatEcheances(prog('hbp'), mesures, faits, '2026-12-14').map((e) => [e.echeance.cle, e]))
  assert.equal(par.ipss.statut, 'en_retard')
  assert.equal(par.psa.statut, 'a_jour')
  assert.equal(par.debitmetrie.statut, 'a_jour')
})
