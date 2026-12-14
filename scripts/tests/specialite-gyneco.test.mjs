// Chantier des onze spécialités (14 déc. 2026) — phase 3 : la gynécologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheSpecialite, etatJalons, dateAncre, phraseJalon, resumeFiche, etatEcheances, avecIndicateursDeSpecialite } from './specialites.js'
import { GYNECO, termeEnSA, datePrevueAccouchement } from './specialite-gyneco.js'
import { brancheDeveloppee } from './plan.js'
import { VITAL_DEFS } from '../types/index.js'

const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })
const fiche = (cle) => GYNECO.fiches.find((f) => f.cle === cle)
const grossesse = GYNECO.programmes.find((p) => p.cle === 'grossesse')
const ddr = (jour, cree = jour, plus = { risque_dg: 'Présents' }) => fait(`g${jour}`, 'fiche:grossesse', cree, { ddr: jour, ...plus }, `${cree}T08:00:00Z`)
const fr = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

test('branche : gynécologue et obstétricien reconnus', () => {
  for (const s of ['Gynécologue', 'Gynécologue-obstétricien', 'gynecologie', 'Obstétricien']) {
    assert.equal(brancheSpecialite([s])?.cle, 'gyneco', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Sage-femme', 'Néphrologue']) assert.equal(brancheDeveloppee([s]), false, s)
})

test('terme : SA révolues + jours, date prévue = DDR + 280 j', () => {
  assert.deepEqual(termeEnSA('2026-06-01', '2026-06-01'), { semaines: 0, jours: 0 })
  assert.deepEqual(termeEnSA('2026-06-01', '2026-11-19'), { semaines: 24, jours: 3 })
  assert.equal(termeEnSA('2026-12-20', '2026-12-14'), null, 'DDR dans le futur')
  assert.equal(termeEnSA('n’importe quoi', '2026-12-14'), null)
  assert.equal(datePrevueAccouchement('2026-06-01'), '2027-03-08')
  // Passage d'année bissextile.
  assert.equal(datePrevueAccouchement('2027-06-01'), '2028-03-07')
})

test('fiche grossesse : terme du jour, gémellaire et particularités ; au-delà de 42 SA, on le dit', () => {
  const f = fiche('grossesse')
  assert.equal(resumeFiche(f, { ddr: '2026-06-01' }, '2026-11-19'), '24 SA + 3 j · terme prévu le 08/03/2027')
  assert.equal(resumeFiche(f, { ddr: '2026-06-01', type: 'Gémellaire', particularites: 'utérus cicatriciel' }, '2026-11-19'),
    '24 SA + 3 j · terme prévu le 08/03/2027 · gémellaire · utérus cicatriciel')
  assert.match(resumeFiche(f, { ddr: '2025-12-01' }, '2026-12-14'), /plus de 42 SA/)
  assert.equal(resumeFiche(f, {}, '2026-12-14'), '', 'fiche close (« Grossesse terminée ») : rien en cours')
  assert.equal(f.libelleArret, 'Grossesse terminée')
})

test('suivi de grossesse : il n’existe que par la DDR de la fiche en vigueur', () => {
  assert.equal(dateAncre(grossesse, [], '2026-12-14'), null)
  assert.equal(dateAncre(grossesse, [ddr('2026-06-01')], '2026-12-14'), '2026-06-01')
  // Grossesse terminée : version vide de la fiche → plus d'ancre.
  const close = fait('x', 'fiche:grossesse', '2026-12-10', {}, '2026-12-10T10:00:00Z')
  assert.equal(dateAncre(grossesse, [ddr('2026-06-01'), close], '2026-12-14'), null)
  assert.deepEqual(etatJalons(grossesse, [ddr('2026-06-01'), close], '2026-12-14'), [])
  // DDR dans le futur : erreur de saisie, pas d'étapes.
  assert.equal(dateAncre(grossesse, [ddr('2027-01-01', '2026-12-14')], '2026-12-14'), null)
})

test('étapes : fenêtres en SA, en retard / maintenant / à venir / fait — la grossesse d’avant ne compte pas', () => {
  // DDR 01/06/2026 ; aujourd'hui 19/11 = 24 SA + 3 j.
  const faits = [
    ddr('2026-06-01'),
    fait('e0', 'examen', '2025-09-01', { echeance: 'echo_t2' }), // grossesse précédente
    fait('e1', 'examen', '2026-08-20', { echeance: 'echo_t1' }),
    fait('e2', 'examen', '2026-07-01', { echeance: 'bilan_initial' }),
  ]
  const etats = etatJalons(grossesse, faits, '2026-11-19')
  const par = Object.fromEntries(etats.map((e) => [e.jalon.cle, e]))
  assert.equal(par.echo_t1.statut, 'fait')
  assert.equal(par.bilan_initial.statut, 'fait')
  assert.equal(par.echo_t2.statut, 'maintenant', 'fenêtre 20–25 SA ouverte, l’écho de 2025 ignorée')
  assert.equal(par.echo_t2.au, '2026-11-29', '25 SA + 6 j')
  assert.equal(par.hgpo.statut, 'maintenant')
  assert.equal(par.echo_t3.statut, 'a_venir')
  assert.equal(par.echo_t3.du, '2026-12-28', '30 SA')
  // Ordre : ce qui presse d'abord.
  assert.deepEqual(etats.map((e) => e.statut), ['maintenant', 'maintenant', 'a_venir', 'a_venir', 'fait', 'fait'])
  // Le 29/11 (25 SA + 6 j), il est encore temps ; le 30/11, en retard.
  assert.equal(etatJalons(grossesse, faits, '2026-11-29').find((e) => e.jalon.cle === 'echo_t2').statut, 'maintenant')
  const plusTard = etatJalons(grossesse, faits, '2026-11-30')
  assert.equal(plusTard.find((e) => e.jalon.cle === 'echo_t2').statut, 'en_retard')
  assert.equal(phraseJalon(plusTard[0], fr), 'Non noté — prévu entre le 19/10/2026 et le 29/11/2026')
})

test('étapes : « sans objet » vaut fait, et se dit ; un examen annulé ne compte pas', () => {
  const faits = [
    ddr('2026-06-01'),
    fait('h', 'examen', '2026-11-19', { echeance: 'hgpo', sans_objet: true }),
    fait('t', 'examen', '2026-11-18', { echeance: 'echo_t2' }, '2026-11-18T09:00:00Z', '2026-11-18T10:00:00Z'),
  ]
  const par = Object.fromEntries(etatJalons(grossesse, faits, '2026-11-19').map((e) => [e.jalon.cle, e]))
  assert.equal(par.hgpo.statut, 'fait')
  assert.equal(phraseJalon(par.hgpo, fr), 'Sans objet')
  assert.equal(par.echo_t2.statut, 'maintenant')
})

test('HGPO seulement en cas de facteurs de risque de diabète gestationnel', () => {
  const cles = (plus) => etatJalons(grossesse, [ddr('2026-06-01', '2026-06-01', plus)], '2026-11-19').map((e) => e.jalon.cle)
  assert.ok(cles({ risque_dg: 'Présents' }).includes('hgpo'))
  assert.ok(!cles({ risque_dg: 'Aucun' }).includes('hgpo'), 'aucun facteur : pas d’HGPO')
  assert.ok(!cles({}).includes('hgpo'), 'non renseigné : pas d’HGPO')
  assert.equal(cles({}).length, 5, 'les autres étapes restent')
  const f = fiche('grossesse')
  assert.match(resumeFiche(f, { ddr: '2026-06-01', risque_dg: 'Présents' }, '2026-11-19'), /facteurs de risque de diabète gestationnel/)
  assert.doesNotMatch(resumeFiche(f, { ddr: '2026-06-01', risque_dg: 'Aucun' }, '2026-11-19'), /diabète/)
})

test('gestité et parité en une ligne', () => {
  const f = fiche('obstetrique')
  assert.equal(resumeFiche(f, { gestite: '3', parite: '2', cesariennes: '1', fausses_couches: '1' }), 'G3 P2 · 1 césarienne · 1 fausse couche')
  assert.equal(resumeFiche(f, { gestite: '4', parite: '2', cesariennes: '2', fausses_couches: '0' }), 'G4 P2 · 2 césariennes')
  assert.equal(resumeFiche(f, { gestite: '1', parite: '0' }), 'G1 P0')
})

test('contraception : depuis quand, et date de changement dépassée dite clairement', () => {
  const f = fiche('contraception')
  assert.equal(resumeFiche(f, { methode: 'Implant', depuis: '2024-02-03', changer: '2027-02-03' }, '2026-12-14'),
    'Implant · depuis le 03/02/2024 · à changer avant le 03/02/2027')
  assert.equal(resumeFiche(f, { methode: 'DIU au cuivre', changer: '2026-10-01' }, '2026-12-14'),
    'DIU au cuivre · à changer : date dépassée (01/10/2026)')
  assert.equal(resumeFiche(f, { methode: 'Pilule progestative' }, '2026-12-14'), 'Pilule progestative')
  assert.ok(f.champs.find((c) => c.cle === 'changer').futur, 'seule date qui peut être dans le futur')
  assert.ok(!fiche('grossesse').champs.find((c) => c.cle === 'ddr').futur)
})

test('dépistage : frottis 3 ans, mammographie 2 ans', () => {
  const p = GYNECO.programmes.find((x) => x.cle === 'depistage')
  const faits = [fait('f', 'examen', '2023-11-01', { echeance: 'frottis' })]
  const par = Object.fromEntries(etatEcheances(p, [], faits, '2026-12-14').map((e) => [e.echeance.cle, e]))
  assert.equal(par.frottis.statut, 'en_retard')
  assert.equal(par.mammographie.statut, 'jamais')
})

test('constantes : hémoglobine et hauteur utérine chez la gynécologue seulement', () => {
  const cles = avecIndicateursDeSpecialite(VITAL_DEFS, ['Gynécologue']).map((d) => d.key)
  for (const k of ['hemoglobine', 'hauteur_uterine']) assert.ok(cles.includes(k), k)
  assert.ok(!avecIndicateursDeSpecialite(VITAL_DEFS, ['Cardiologue']).some((d) => d.key === 'hauteur_uterine'))
})
