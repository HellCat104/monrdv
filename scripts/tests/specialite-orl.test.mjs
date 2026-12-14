// Chantier des onze spécialités (14 déc. 2026) — phase 7 : l'ORL.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheSpecialite, etatJalons, etatEcheances, resumeFiche, scoreVisible, lignesConsultation } from './specialites.js'
import { ORL, EPWORTH_ORL } from './specialite-orl.js'
import { EPWORTH } from './specialite-pneumo.js'
import { brancheDeveloppee } from './plan.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => ORL.fiches.find((f) => f.cle === cle)
const prog = (cle) => ORL.programmes.find((p) => p.cle === cle)

test('branche : l’ORL reconnu sous ses noms, pas les métiers voisins', () => {
  for (const s of ['ORL (Oto-rhino-laryngologiste)', 'ORL', 'Oto-rhino-laryngologiste', 'otorhinolaryngologie', 'Chirurgien ORL']) {
    assert.equal(brancheSpecialite([s])?.cle, 'orl', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Orthophoniste', 'Audioprothésiste', 'Chirurgien orthopédiste']) {
    assert.equal(brancheSpecialite([s]), null, s)
    assert.equal(brancheDeveloppee([s]), false, s)
  }
})

test('audition : oreille droite et gauche sur une même tuile', () => {
  const ind = ORL.indicateurs.find((i) => i.key === 'perte_od')
  assert.deepEqual(ind.cotes, ['OD', 'OG'])
  assert.equal(ind.avec, 'perte_og')
  assert.ok(ORL.carte.includes('perte_od') && !ORL.carte.includes('perte_og'))
})

test('Epworth : le même texte que la pneumologie, rattaché au ronflement', () => {
  assert.equal(EPWORTH_ORL.items, EPWORTH.items)
  assert.equal(EPWORTH_ORL.programme, 'ronflement')
  assert.equal(EPWORTH.programme, 'apnee', 'la pneumologie n’est pas modifiée')
  assert.equal(scoreVisible(EPWORTH_ORL, []), false)
  assert.equal(scoreVisible(EPWORTH_ORL, [fait('p', 'programme', '2026-01-01', { programme: 'ronflement', actif: true })]), true)
})

test('appareillage : côté, type, depuis quand', () => {
  assert.equal(resumeFiche(fiche('appareillage'), { cote: 'Les deux', type: 'Contour d’oreille', depuis: '2025-06-10' }, '2026-12-14'),
    'Contour d’oreille des deux côtés · depuis le 10/06/2025 (18 mois)')
  assert.equal(resumeFiche(fiche('appareillage'), { cote: 'Gauche' }, '2026-12-14'), 'Appareillé à gauche')
  assert.equal(fiche('appareillage').facultative, true)
})

test('aérateurs : en place, depuis quand ; contrôles à 1, 6 et 12 mois', () => {
  const f = fiche('aerateurs')
  assert.equal(resumeFiche(f, { cote: 'Les deux', pose: '2026-09-01' }, '2026-12-14'), 'En place des deux côtés · posés le 01/09/2026 (3 mois)')
  assert.equal(resumeFiche(f, { cote: 'Droite' }, '2026-12-14'), 'En place à droite · date de pose à préciser')
  const faits = [fait('a', 'fiche:aerateurs', '2026-09-01', { cote: 'Les deux', pose: '2026-09-01' }),
    fait('e', 'examen', '2026-10-05', { echeance: 'm1' })]
  const par = Object.fromEntries(etatJalons(prog('aerateurs'), faits, '2026-12-14').map((e) => [e.jalon.cle, e]))
  assert.equal(par.m1.statut, 'fait')
  assert.equal(par.m6.statut, 'a_venir')
  assert.equal(par.m6.du, '2027-02-18')
  assert.equal(par.m12.au, '2027-09-16')
  // Tombés : la fiche est close, les contrôles disparaissent.
  const tombes = [...faits, fait('x', 'fiche:aerateurs', '2026-12-10', {}, '2026-12-10T10:00:00Z')]
  assert.deepEqual(etatJalons(prog('aerateurs'), tombes, '2026-12-14'), [])
})

test('surdité : audiogramme annuel compté par la perte auditive saisie', () => {
  const faits = [fait('p', 'programme', '2026-01-01', { programme: 'surdite', actif: true })]
  const mesures = [{ measured_at: '2026-02-01T10:00:00Z', values: { perte_od: 45, perte_og: 30 } }]
  assert.equal(etatEcheances(prog('surdite'), mesures, faits, '2026-12-14')[0].statut, 'a_jour')
  assert.equal(etatEcheances(prog('surdite'), mesures, faits, '2027-02-02')[0].statut, 'en_retard')
})

test('consultation : appareillage et aérateurs repris en tête', () => {
  const faits = [fait('a', 'fiche:aerateurs', '2026-09-01', { cote: 'Droite', pose: '2026-09-01' })]
  assert.deepEqual(lignesConsultation(ORL, faits, '2026-12-14', {}), ['Aérateurs transtympaniques : En place à droite · posés le 01/09/2026 (3 mois)'])
})

test('chaque trame reprend l’otoscopie oreille par oreille', () => {
  for (const t of ORL.trames) assert.match(t.champs.examen_clinique, /Otoscopie \(OD \/ OG\) :/, t.cle)
})
