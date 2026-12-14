// Chantier des onze spécialités (14 déc. 2026) — phase 10 : l'oncologie.
// Les doses attendues sont calculées À LA MAIN dans les commentaires.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheSpecialite, totalScore, resumeFiche, lignesConsultation } from './specialites.js'
import { ONCOLOGIE, ECOG, resumeCures, curesSignees } from './specialite-onco.js'
import {
  surfaceCorporelle, clairanceCockcroft, doseCalvert, calculerCure, ligneDose, PROTOCOLES, sexeFeminin,
} from './onco-doses.js'
import { brancheDeveloppee } from './plan.js'

const proto = (cle) => PROTOCOLES.find((p) => p.cle === cle)
const lignes = (cle, reductions = {}) => proto(cle).lignes.map((l) => ({ ...l, reduction: reductions[l.molecule] ?? 0 }))
const base = { poids: 70, taille: 170, age: 60, sexe: 'M', creatinine: 10, creatinineLe: '2026-12-10', pnn: 2300, plaquettes: 210000, nfsLe: '2026-12-12', date: '2026-12-14', cycle: 14 }
const dose = (r, molecule) => r.doses.find((d) => d.molecule === molecule).doseMg

test('branche : oncologue et cancérologue reconnus', () => {
  for (const s of ['Oncologue', 'Oncologue médical', 'Cancérologue', 'Oncologie']) {
    assert.equal(brancheSpecialite([s])?.cle, 'onco', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Hématologue', 'Radiologue', 'Néphrologue']) {
    assert.equal(brancheSpecialite([s]), null, s)
    assert.equal(brancheDeveloppee([s]), false, s)
  }
})

test('surface corporelle de Mosteller', () => {
  // √(170 × 70 / 3600) = √3,3056 = 1,818 → 1,82
  assert.equal(surfaceCorporelle(70, 170), 1.82)
  // √(160 × 55 / 3600) = √2,4444 = 1,563 → 1,56
  assert.equal(surfaceCorporelle(55, 160), 1.56)
  assert.equal(surfaceCorporelle(null, 170), null)
  assert.equal(surfaceCorporelle(70, 0), null)
})

test('clairance de Cockcroft-Gault, créatinine en mg/L', () => {
  // Homme 60 ans, 70 kg, 10 mg/L : 80 × 70 / 72 = 77,8 → 78
  assert.equal(clairanceCockcroft(60, 70, 10, 'M'), 78)
  // Femme : × 0,85 = 66,1 → 66
  assert.equal(clairanceCockcroft(60, 70, 10, 'F'), 66)
  assert.equal(clairanceCockcroft(60, 70, 10, null), null)
  assert.equal(clairanceCockcroft(60, 70, null, 'M'), null)
  assert.equal(sexeFeminin('Femme'), true)
  assert.equal(sexeFeminin('H'), false)
})

test('Calvert : AUC × (DFG + 25), DFG plafonné à 125', () => {
  assert.equal(doseCalvert(5, 78), 515)
  assert.equal(doseCalvert(5, 204), 750)
  assert.equal(doseCalvert(6, 125), 900)
  assert.equal(doseCalvert(5, null), null)
})

test('mFOLFOX6 à pleine dose, surface 1,82 m²', () => {
  const r = calculerCure({ ...base, lignes: lignes('mfolfox6') })
  assert.equal(r.surface, 1.82)
  assert.equal(dose(r, 'Oxaliplatine'), 155) // 85 × 1,82 = 154,7
  assert.equal(dose(r, 'Acide folinique'), 728) // 400 × 1,82
  assert.equal(dose(r, '5-fluorouracile bolus'), 728)
  assert.equal(dose(r, '5-fluorouracile continu'), 4368) // 2400 × 1,82
  assert.deepEqual(r.alertes, [])
})

test('réduction de dose : oxaliplatine à 80 %', () => {
  const r = calculerCure({ ...base, lignes: lignes('mfolfox6', { Oxaliplatine: 20 }) })
  assert.equal(dose(r, 'Oxaliplatine'), 124) // 154,7 × 0,8 = 123,8
  assert.match(ligneDose(r.doses[0]), /^Oxaliplatine 85 mg\/m² → 124 mg \(réduite de 20 %\) · IV 2 h · J1$/)
})

test('XELOX : capécitabine arrondie à 150 mg, par prise', () => {
  const r = calculerCure({ ...base, cycle: 21, lignes: lignes('xelox') })
  assert.equal(dose(r, 'Oxaliplatine'), 237) // 130 × 1,82 = 236,6
  assert.equal(dose(r, 'Capécitabine'), 1800) // 1000 × 1,82 = 1820 → 12 × 150
  assert.match(ligneDose(r.doses[1]), /PAR PRISE/)
})

test('carboplatine AUC 5 + paclitaxel, et plafond de Calvert signalé', () => {
  const r = calculerCure({ ...base, cycle: 21, lignes: lignes('carbo_paclitaxel') })
  assert.equal(r.clairance, 78)
  assert.equal(dose(r, 'Carboplatine'), 515)
  assert.equal(dose(r, 'Paclitaxel'), 319) // 175 × 1,82 = 318,5 → 319
  const jeune = calculerCure({ ...base, age: 30, poids: 80, creatinine: 6, cycle: 21, lignes: lignes('carbo_paclitaxel') })
  assert.equal(jeune.clairance, 204) // 110 × 80 / 43,2 = 203,7
  assert.equal(dose(jeune, 'Carboplatine'), 750)
  assert.ok(jeune.alertes.some((a) => /plafonnée à 125/.test(a)))
})

test('trastuzumab en mg/kg', () => {
  const r = calculerCure({ ...base, cycle: 21, lignes: lignes('trastuzumab') })
  assert.equal(dose(r, 'Trastuzumab'), 420)
  assert.match(ligneDose(r.doses[0]), /Dose de charge de 8 mg\/kg/)
})

test('incalculable : dit ce qui manque, ne devine jamais', () => {
  const r = calculerCure({ ...base, taille: null, sexe: null, cycle: 21, lignes: lignes('carbo_paclitaxel') })
  assert.equal(dose(r, 'Paclitaxel'), null)
  assert.equal(r.doses[0].manque, 'poids et taille nécessaires')
  assert.equal(dose(r, 'Carboplatine'), null)
  assert.match(ligneDose(r.doses[1]), /non calculée \(âge, sexe, poids et créatinine nécessaires\)/)
})

test('bilan pré-cure : seuils, NFS ancienne, créatinine, poids, cycle', () => {
  const bas = calculerCure({ ...base, pnn: 1200, plaquettes: 85000, lignes: lignes('mfolfox6') })
  assert.ok(bas.alertes.some((a) => a === 'PNN à 1 200/mm³, sous le seuil habituel de 1 500/mm³.'), bas.alertes.join('\n'))
  assert.ok(bas.alertes.some((a) => /Plaquettes à 85 000\/mm³/.test(a)))
  const vieille = calculerCure({ ...base, nfsLe: '2026-12-01', lignes: lignes('mfolfox6') })
  assert.ok(vieille.alertes.some((a) => /NFS du 01\/12\/2026, de plus de 7 jours/.test(a)))
  const sansNfs = calculerCure({ ...base, pnn: null, lignes: lignes('mfolfox6') })
  assert.ok(sansNfs.alertes.some((a) => /Pas de NFS/.test(a)))
  const sansCreat = calculerCure({ ...base, creatinine: null, creatinineLe: null, lignes: lignes('mfolfox6') })
  assert.ok(sansCreat.alertes.some((a) => /Sel de platine sans créatinine/.test(a)))
  const cis = calculerCure({ ...base, age: 75, creatinine: 13, cycle: 21, lignes: lignes('cis_pemetrexed') })
  assert.equal(cis.clairance, 49) // 65 × 70 / 93,6 = 48,6
  assert.ok(cis.alertes.some((a) => /49 mL\/min, sous 60 mL\/min, avec du cisplatine/.test(a)))
  const maigri = calculerCure({ ...base, poids: 62, poidsCure1: 70, lignes: lignes('mfolfox6') })
  assert.ok(maigri.alertes.some((a) => /−?-11 % par rapport à la cure 1 \(70 kg\)/.test(a)), maigri.alertes.join('\n'))
  const avancee = calculerCure({ ...base, precedenteLe: '2026-12-05', lignes: lignes('mfolfox6') })
  assert.ok(avancee.alertes.some((a) => /Cure à J9 de la précédente \(05\/12\/2026\), pour un cycle de 14 jours/.test(a)))
  const aTemps = calculerCure({ ...base, precedenteLe: '2026-11-30', lignes: lignes('mfolfox6') })
  assert.equal(aTemps.alertes.length, 0)
})

test('protocoles : doses de référence complètes, cycles plausibles', () => {
  assert.ok(PROTOCOLES.length >= 15)
  for (const p of PROTOCOLES) {
    assert.ok([7, 14, 21, 28].includes(p.cycle), p.nom)
    for (const l of p.lignes) assert.ok(l.dose > 0 && l.molecule && l.administration && l.jours, `${p.nom} ${l.molecule}`)
  }
})

test('cure signée : résumé de la carte et lignes de la consultation', () => {
  const r = calculerCure({ ...base, lignes: lignes('mfolfox6') })
  const donnees = { protocole: 'mFOLFOX6', protocole_cle: 'mfolfox6', numero: 3, prevues: 12, cycle: 14, date: '2026-12-01',
    poids: 70, taille: 170, surface: r.surface, creatinine: 10, clairance: r.clairance, doses: r.doses, alertes: [], verifie: true }
  const faits = [
    { id: 'c3', type: 'cure', fait_le: '2026-12-01', donnees, created_at: '2026-12-01T09:00:00Z', annule_le: null },
    { id: 'c4', type: 'cure', fait_le: '2026-12-10', donnees: { ...donnees, numero: 4, date: '2026-12-10' }, created_at: '2026-12-10T09:00:00Z', annule_le: '2026-12-10T10:00:00Z' },
  ]
  assert.equal(curesSignees(faits).length, 1) // l'annulée ne compte pas
  assert.equal(resumeCures(faits, '2026-12-14'), 'mFOLFOX6 · cure 3 sur 12 le 01/12/2026 · prochaine prévue le 15/12/2026')
  assert.equal(resumeCures(faits, '2026-12-20'), 'mFOLFOX6 · cure 3 sur 12 le 01/12/2026 · prochaine prévue le 15/12/2026 (dépassée de 5 jours)')
  const l = lignesConsultation(ONCOLOGIE, faits, '2026-12-14', {})
  assert.equal(l[0], 'Chimiothérapie : mFOLFOX6 · cure 3 sur 12 le 01/12/2026 · prochaine prévue le 15/12/2026')
  assert.match(l[1], /^ {3}Oxaliplatine 85 mg\/m² → 155 mg · IV 2 h · J1$/)
  const derniere = [{ ...faits[0], donnees: { ...donnees, numero: 12 } }]
  assert.match(resumeCures(derniere, '2026-12-14'), /cure 12 sur 12 .* · dernière cure prévue$/)
})

test('ECOG et fiches', () => {
  assert.equal(totalScore(ECOG, { ecog: '2' }), 2)
  assert.match(ECOG.lecture(2, {}), /ECOG 2/)
  const diag = ONCOLOGIE.fiches.find((f) => f.cle === 'diagnostic')
  assert.equal(resumeFiche(diag, { localisation: 'Sein gauche', histologie: 'Carcinome canalaire infiltrant', tnm: 'pT2 N1 M0', stade: 'II', diagnostic_le: '2026-06-10', rcp_le: '2026-06-24' }, '2026-12-14'),
    'Sein gauche · Carcinome canalaire infiltrant · pT2 N1 M0 · stade II · diagnostiqué le 10/06/2026 (6 mois) · RCP du 24/06/2026')
  const rt = ONCOLOGIE.fiches.find((f) => f.cle === 'radiotherapie')
  assert.equal(resumeFiche(rt, { site: 'Sein gauche', dose: '50 Gy en 25 fractions', debut: '2026-12-01', fin: '2027-01-05' }, '2026-12-14'),
    'Sein gauche · 50 Gy en 25 fractions · en cours jusqu’au 05/01/2027')
})
