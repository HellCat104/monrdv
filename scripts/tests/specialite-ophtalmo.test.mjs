// Chantier des onze spécialités (14 déc. 2026) — phase 6 : l'ophtalmologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheSpecialite, etatJalons, etatEcheances, resumeFiche, dateAncre, phraseJalon } from './specialites.js'
import { OPHTALMO, jourPostOperatoire } from './specialite-ophtalmo.js'
import { brancheDeveloppee } from './plan.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => OPHTALMO.fiches.find((f) => f.cle === cle)
const prog = (cle) => OPHTALMO.programmes.find((p) => p.cle === cle)
const fr = (j) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`
const opere = (d, oeil = 'OD') => fait('c', 'fiche:cataracte', d, { oeil, operation: d, implant: 'monofocal 21,5 D' })

test('branche : ophtalmologue reconnu, orthoptiste et opticien non', () => {
  for (const s of ['Ophtalmologue', 'Ophtalmologie', 'ophtalmologiste']) {
    assert.equal(brancheSpecialite([s])?.cle, 'ophtalmo', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Orthoptiste', 'Opticien']) {
    assert.equal(brancheSpecialite([s]), null, s)
    assert.equal(brancheDeveloppee([s]), false, s)
  }
})

test('chiffres : chaque mesure œil droit en couple avec l’œil gauche', () => {
  for (const k of OPHTALMO.carte.concat(OPHTALMO.carteSiMesure ?? [])) {
    const ind = OPHTALMO.indicateurs.find((i) => i.key === k)
    assert.deepEqual(ind.cotes, ['OD', 'OG'], k)
    assert.ok(ind.avec && OPHTALMO.indicateurs.some((i) => i.key === ind.avec), `${k} → ${ind.avec}`)
    assert.ok(ind.titreCouple, k)
  }
  // L'œil gauche n'a pas sa propre tuile : il est lu avec le droit.
  for (const k of ['av_og', 'pio_og']) assert.ok(!OPHTALMO.carte.includes(k))
})

test('correction optique : une ligne, œil droit d’abord', () => {
  assert.equal(resumeFiche(fiche('correction'), { od: '−1,25 (−0,50 à 90°)', og: '−1,00', addition: '+2,00', type: 'Lunettes' }, '2026-12-14'),
    'OD −1,25 (−0,50 à 90°), OG −1,00 · addition +2,00 · Lunettes')
  assert.equal(resumeFiche(fiche('correction'), { og: 'plan' }, '2026-12-14'), 'OG plan')
  assert.equal(fiche('correction').dansConsultation, true)
})

test('collyres : traitement et pression cible', () => {
  assert.equal(resumeFiche(fiche('collyres'), { traitement: 'Latanoprost 1 goutte le soir ODG', cible: '18' }, '2026-12-14'),
    'Latanoprost 1 goutte le soir ODG · PIO cible ≤ 18 mmHg')
  assert.equal(fiche('collyres').facultative, true)
})

test('cataracte : jour post-opératoire, et fin de suivi signalée après 3 mois', () => {
  assert.equal(jourPostOperatoire('2026-12-01', '2026-12-14'), 13)
  assert.equal(jourPostOperatoire('2026-12-14', '2026-12-14'), 0)
  assert.equal(jourPostOperatoire('2026-12-20', '2026-12-14'), null, 'date future')
  const f = fiche('cataracte')
  assert.equal(resumeFiche(f, { oeil: 'OD', operation: '2026-12-01', implant: 'monofocal 21,5 D' }, '2026-12-14'),
    'OD opéré le 01/12/2026 (J13) · monofocal 21,5 D')
  assert.match(resumeFiche(f, { oeil: 'OG', operation: '2026-08-01' }, '2026-12-14'), /plus de 3 mois/)
  assert.equal(resumeFiche(f, { oeil: 'OG' }, '2026-12-14'), 'OG date d’opération à préciser')
  assert.equal(f.libelleArret, 'Suivi post-opératoire terminé')
})

test('après cataracte : contrôles placés en JOURS depuis l’opération', () => {
  const p = prog('postop')
  assert.equal(dateAncre(p, [opere('2026-12-01')], '2026-12-14'), '2026-12-01')
  // J1 = 02/12, toléré jusqu'au 03/12 ; J8 = 07 au 11/12 ; M1 = 29/12 au 15/01.
  const lendemain = etatJalons(p, [opere('2026-12-01')], '2026-12-02')
  const par = Object.fromEntries(lendemain.map((e) => [e.jalon.cle, e]))
  assert.equal(par.j1.statut, 'maintenant')
  assert.equal(par.j1.au, '2026-12-03')
  assert.equal(par.j8.du, '2026-12-07')
  assert.equal(par.j8.au, '2026-12-11')
  assert.equal(par.m1.du, '2026-12-29')
  assert.equal(par.m1.au, '2027-01-15')
  // Le 14/12, sans rien noter : J1 et J8 en retard, M1 à venir.
  const tard = etatJalons(p, [opere('2026-12-01')], '2026-12-14')
  assert.deepEqual(tard.map((e) => [e.jalon.cle, e.statut]), [['j1', 'en_retard'], ['j8', 'en_retard'], ['m1', 'a_venir']])
  assert.equal(phraseJalon(tard[0], fr), 'Non noté — prévu entre le 02/12/2026 et le 03/12/2026')
  // Noté : fait.
  const note = [opere('2026-12-01'), fait('e', 'examen', '2026-12-02', { echeance: 'j1' })]
  assert.equal(etatJalons(p, note, '2026-12-14').find((e) => e.jalon.cle === 'j1').statut, 'fait')
})

test('les étapes de grossesse restent en semaines', async () => {
  const { GYNECO } = await import('./specialite-gyneco.js')
  const g = GYNECO.programmes.find((p) => p.cle === 'grossesse')
  const e = etatJalons(g, [fait('d', 'fiche:grossesse', '2026-06-01', { ddr: '2026-06-01' })], '2026-11-19')
  assert.equal(e.find((x) => x.jalon.cle === 'echo_t2').au, '2026-11-29')
})

test('glaucome : PIO due tous les 4 mois', () => {
  const faits = [fait('p', 'programme', '2026-01-01', { programme: 'glaucome', actif: true })]
  const mesures = [{ measured_at: '2026-07-01T10:00:00Z', values: { pio_od: 19, pio_og: 21 } }]
  const par = Object.fromEntries(etatEcheances(prog('glaucome'), mesures, faits, '2026-12-14').map((e) => [e.echeance.cle, e]))
  assert.equal(par.pio.statut, 'en_retard')
  assert.equal(par.champ_visuel.statut, 'jamais')
})

test('chaque trame reprend l’examen œil par œil', () => {
  for (const t of OPHTALMO.trames) {
    assert.ok(t.champs.motif, t.cle)
    assert.match(t.champs.examen_clinique, /PIO \(OD \/ OG\) :/, t.cle)
  }
})

test('consultation : une ligne par paire d’yeux, le côté ancien daté', async () => {
  const { ligneCotes } = await import('./specialites.js')
  const ind = (k) => OPHTALMO.indicateurs.find((i) => i.key === k)
  const mesures = [
    { measured_at: '2026-03-01T10:00:00Z', values: { av_og: 6, pio_og: 21 } },
    { measured_at: '2026-12-14T10:00:00Z', values: { av_od: 8, av_og: 5, pio_od: 23 } },
  ]
  assert.equal(ligneCotes(ind('av_od'), ind('av_og'), mesures, '2026-12-14'), 'Acuité visuelle corrigée : OD 8/10 · OG 5/10')
  assert.equal(ligneCotes(ind('pio_od'), ind('pio_og'), mesures, '2026-12-14'), 'Pression intra-oculaire : OD 23 mmHg · OG 21 mmHg (le 01/03/2026)')
  assert.equal(ligneCotes(ind('cd_od'), ind('cd_og'), mesures, '2026-12-14'), null)
  assert.equal(ligneCotes(ind('cd_od'), ind('cd_og'), [{ measured_at: '2026-12-14T10:00:00Z', values: { cd_og: 0.5 } }], '2026-12-14'),
    'Excavation papillaire (C/D) : OD — · OG 0,5')
})
