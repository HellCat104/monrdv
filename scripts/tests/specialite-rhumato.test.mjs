// Chantier des onze spécialités (14 déc. 2026) — phase 5 : la rhumatologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  brancheSpecialite, valeurScore, scoreComplet, scoreVisible, reponsesDeDepart, etatEcheances, resumeFiche,
  articulationsCochees, nombreSaisi, ARTICULATIONS_28,
} from './specialites.js'
import { RHUMATO, DAS28, BASDAI } from './specialite-rhumato.js'
import { brancheDeveloppee } from './plan.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => RHUMATO.fiches.find((f) => f.cle === cle)
const prog = (cle) => RHUMATO.programmes.find((p) => p.cle === cle)
const joints = (n, cote = 'd') => ARTICULATIONS_28.slice(0, n).map((a) => `${a.cle}_${cote}`).join(',')

test('branche : rhumatologue reconnu, les autres non', () => {
  for (const s of ['Rhumatologue', 'rhumatologie']) {
    assert.equal(brancheSpecialite([s])?.cle, 'rhumato', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Médecin rééducateur', 'Orthopédiste']) assert.equal(brancheSpecialite([s]), null, s)
})

test('schéma articulaire : 28 articulations, inconnues et doublons écartés', () => {
  assert.equal(ARTICULATIONS_28.length * 2, 28)
  assert.deepEqual(articulationsCochees('genou_d,genou_d,cheville_g, mcp2_g,'), ['genou_d', 'mcp2_g'])
  assert.deepEqual(articulationsCochees(undefined), [])
})

test('valeurs saisies : virgule acceptée, hors bornes refusé', () => {
  const it = { cle: 'x', label: 'x', nombre: { min: 0, max: 10 } }
  assert.equal(nombreSaisi(it, '4,5'), 4.5)
  assert.equal(nombreSaisi(it, '11'), null)
  assert.equal(nombreSaisi(it, ''), null)
  assert.equal(nombreSaisi(it, 'abc'), null)
})

test('DAS28-VS : formule de Prevoo, exemple publié', () => {
  // 4 douloureuses, 2 gonflées, VS 28, EVA 50 → 0,56×2 + 0,28×√2 + 0,70×ln 28 + 0,7 = 4,55
  const r = { nad: joints(4), nag: joints(2, 'g'), marqueur: '0', bio: '28', egp: '50' }
  assert.equal(valeurScore(DAS28, r), 4.55)
  assert.equal(DAS28.lecture(4.55, {}), 'Activité modérée (3,2 à 5,1).')
  // Aucune articulation, VS 5, EVA 0 → rémission
  const calme = { nad: '', nag: '', marqueur: '0', bio: '5', egp: '0' }
  assert.ok(valeurScore(DAS28, calme) < 2.6)
  assert.match(DAS28.lecture(valeurScore(DAS28, calme), {}), /Rémission/)
})

test('DAS28-CRP : formule à la CRP ; incomplet sans marqueur ni EVA', () => {
  // 0,56×√9 + 0,28×√4 + 0,36×ln(21) + 0,014×60 + 0,96 = 1,68+0,56+1,096+0,84+0,96 = 5,14
  const r = { nad: joints(9), nag: joints(4, 'g'), marqueur: '1', bio: '20', egp: '60' }
  assert.equal(valeurScore(DAS28, r), 5.14)
  assert.match(DAS28.lecture(5.14, {}), /forte/)
  assert.equal(scoreComplet(DAS28, { ...r, egp: '' }), false)
  assert.equal(scoreComplet(DAS28, { ...r, marqueur: undefined }), false)
  assert.equal(valeurScore(DAS28, { ...r, marqueur: '0', bio: '0' }), null, 'ln(0) refusé')
})

test('seuils EULAR exacts', () => {
  assert.match(DAS28.lecture(2.59, {}), /Rémission/)
  assert.match(DAS28.lecture(2.6, {}), /faible/)
  assert.match(DAS28.lecture(3.2, {}), /faible/)
  assert.match(DAS28.lecture(3.21, {}), /modérée/)
  assert.match(DAS28.lecture(5.1, {}), /modérée/)
  assert.match(DAS28.lecture(5.11, {}), /forte/)
})

test('DAS28 : repart de zéro, la dernière VS du dossier pré-remplie', () => {
  const faits = [fait('p', 'programme', '2026-01-01', { programme: 'pr', actif: true }),
    fait('s', 'score', '2026-09-01', { score: 'das28', total: 4.1, reponses: { nad: joints(5), egp: '40', marqueur: '0', bio: '30' } })]
  const r = reponsesDeDepart(DAS28, faits, { age: 50, sexe: 'F', derniers: { vs: 22, crp: 8 } })
  assert.equal(r.nad, undefined, 'pas le décompte d’il y a trois mois')
  assert.equal(r.egp, undefined)
  assert.deepEqual([r.marqueur, r.bio], ['0', '22'])
  const crp = reponsesDeDepart(DAS28, [], { derniers: { crp: 12.5 } })
  assert.deepEqual([crp.marqueur, crp.bio], ['1', '12,5'])
})

test('BASDAI : formule de Garrett, seuil 4', () => {
  const r = { fatigue: '6', rachis: '5', peripherique: '2', entheses: '3', raideur: '6', duree: '4' }
  // (6+5+2+3+(6+4)/2)/5 = 21/5 = 4,2
  assert.equal(valeurScore(BASDAI, r), 4.2)
  assert.match(BASDAI.lecture(4.2, {}), /active/)
  assert.equal(valeurScore(BASDAI, { ...r, duree: '' }), null)
  assert.equal(valeurScore(BASDAI, { ...r, duree: '12' }), null, 'hors bornes')
})

test('scores visibles seulement avec leur suivi', () => {
  assert.equal(scoreVisible(DAS28, []), false)
  assert.equal(scoreVisible(BASDAI, [fait('p', 'programme', '2026-01-01', { programme: 'spa', actif: true })]), true)
})

test('échéances : DAS28 en retard après 3 mois', () => {
  const faits = [fait('p', 'programme', '2026-01-01', { programme: 'pr', actif: true }),
    fait('s', 'score', '2026-08-01', { score: 'das28', total: 3.4, reponses: {} })]
  const e = etatEcheances(prog('pr'), [], faits, '2026-12-14').find((x) => x.echeance.cle === 'das28')
  assert.equal(e.dernier, '2026-08-01')
  assert.equal(e.statut, 'en_retard')
})

test('fiches : traitement de fond et corticothérapie datés en mois', () => {
  assert.equal(resumeFiche(fiche('fond'), { type: 'Classique (méthotrexate…)', molecule: 'Méthotrexate 15 mg/sem', debut: '2026-02-03' }, '2026-12-14'),
    'Méthotrexate 15 mg/sem · depuis le 03/02/2026 (10 mois)')
  assert.equal(resumeFiche(fiche('fond'), { type: 'Biothérapie' }, '2026-12-14'), 'Biothérapie')
  assert.equal(resumeFiche(fiche('cortico'), { dose: 'Prednisone 5 mg/j', debut: '2026-12-01' }, '2026-12-14'),
    'Prednisone 5 mg/j · depuis le 01/12/2026')
  assert.equal(fiche('cortico').facultative, true)
})

test('consultation : traitement de fond puis dernier DAS28, daté s’il n’est pas du jour', async () => {
  const { lignesConsultation, avecUnite } = await import('./specialites.js')
  const faits = [
    fait('f', 'fiche:fond', '2026-03-01', { molecule: 'Méthotrexate 15 mg/sem', debut: '2026-02-03' }),
    fait('a', 'score', '2026-08-01', { score: 'das28', total: 4.55, reponses: {} }),
    fait('b', 'score', '2026-12-14', { score: 'das28', total: 4.7, reponses: {} }),
  ]
  assert.deepEqual(lignesConsultation(RHUMATO, faits, '2026-12-14', {}), [
    'Traitement de fond : Méthotrexate 15 mg/sem · depuis le 03/02/2026 (10 mois)',
    'DAS28 : 4,70 — Activité modérée (3,2 à 5,1).',
  ])
  assert.deepEqual(lignesConsultation(RHUMATO, faits.slice(0, 2), '2026-12-14', {})[1],
    'DAS28 : 4,55 (le 01/08/2026) — Activité modérée (3,2 à 5,1).')
  assert.deepEqual(lignesConsultation(RHUMATO, [], '2026-12-14', {}), [])
  assert.equal(avecUnite('6', '/10'), '6/10')
  assert.equal(avecUnite('12,4', 'mg/L'), '12,4 mg/L')
  assert.equal(avecUnite('0,4', ''), '0,4')
})

test('consultation : un score à points garde son « / max »', async () => {
  const { lignesConsultation } = await import('./specialites.js')
  const { PNEUMO } = await import('./specialite-pneumo.js')
  const faits = [fait('a', 'score', '2026-12-14', { score: 'act', total: 17, reponses: {} })]
  assert.deepEqual(lignesConsultation(PNEUMO, faits, '2026-12-14', {}), ['ACT : 17 / 25 — Asthme insuffisamment contrôlé (16 à 19).'])
})
