// Chantier des onze spécialités (14 déc. 2026) — phase 11 : compléments de pédiatrie.
import test from 'node:test'
import assert from 'node:assert/strict'
import { DEPISTAGES, etatDepistages, fenetre, ajouterMoisJour, DOSES_POIDS, doseAuPoids, poidsAncien } from './pediatrie.js'

const dp = (cle) => DOSES_POIDS.find((d) => d.cle === cle)
const etat = (liste, cle) => liste.find((e) => e.depistage.cle === cle)

test('fenêtres lisibles', () => {
  const f = (cle) => fenetre(DEPISTAGES.find((d) => d.cle === cle))
  assert.equal(f('audition_neonatale'), 'avant 1 mois')
  assert.equal(f('hemoglobine'), 'entre 9 et 12 mois')
  assert.equal(f('dentaire'), 'entre 12 mois et 3 ans')
  assert.equal(f('tension'), 'entre 3 et 4 ans')
  assert.equal(f('scoliose'), 'entre 10 et 14 ans')
})

test('ajouter des mois : fin de mois respectée', () => {
  assert.equal(ajouterMoisJour('2026-01-31', 1), '2026-02-28')
  assert.equal(ajouterMoisJour('2026-03-08', 9), '2026-12-08')
})

test('dépistages d’un nourrisson de 10 mois', () => {
  const faits = [
    { type: 'depistage', fait_le: '2026-02-20', donnees: { cle: 'audition_neonatale' }, annule_le: null },
    { type: 'depistage', fait_le: '2026-03-01', donnees: { cle: 'hanches' }, annule_le: '2026-03-01T10:00:00Z' }, // annulé
  ]
  const e = etatDepistages('2026-02-14', faits, '2026-12-14')
  assert.equal(etat(e, 'audition_neonatale').statut, 'fait')
  assert.equal(etat(e, 'audition_neonatale').faitLe, '2026-02-20')
  assert.equal(etat(e, 'tsh_neonatale').statut, 'en_retard')
  assert.equal(etat(e, 'hanches').statut, 'en_retard') // l'annulation ne compte pas
  assert.equal(etat(e, 'strabisme').statut, 'maintenant')
  assert.equal(etat(e, 'hemoglobine').statut, 'maintenant')
  assert.equal(etat(e, 'dentaire').statut, 'a_venir')
  assert.equal(etat(e, 'hemoglobine').du, '2026-11-14')
})

test('un enfant de 10 ans vu pour la première fois : pas de rouge pour la maternité', () => {
  const e = etatDepistages('2016-12-01', [], '2026-12-14')
  assert.equal(etat(e, 'tsh_neonatale').statut, 'non_renseigne')
  assert.equal(etat(e, 'tension').statut, 'non_renseigne')
  assert.equal(etat(e, 'scoliose').statut, 'maintenant')
})

test('paracétamol 12 kg : 180 mg par prise, 7,5 mL de 24 mg/mL', () => {
  const p = dp('paracetamol')
  const r = doseAuPoids(p, 12, 4, p.mgKgJour, p.formes[0], 18)
  assert.equal(r.mgPrise, 180) // 60 × 12 / 4
  assert.equal(r.mgJour, 720)
  assert.equal(r.mlPrise, 7.5)
  assert.equal(r.plafonne, false)
})

test('amoxicilline 15 kg en 2 prises, 250 mg/5 mL', () => {
  const a = dp('amoxicilline')
  const r = doseAuPoids(a, 15, 2, a.mgKgJour, a.formes[0], 48)
  assert.equal(r.mgPrise, 600) // 80 × 15 / 2
  assert.equal(r.mlPrise, 12)
  const r3 = doseAuPoids(a, 15, 3, a.mgKgJour, a.formes[1], 48)
  assert.equal(r3.mgPrise, 400)
  assert.equal(r3.mlPrise, 4)
})

test('plafond adulte : amoxicilline 45 kg plafonnée à 3 g/j', () => {
  const a = dp('amoxicilline')
  const r = doseAuPoids(a, 45, 2, a.mgKgJour, null, 144)
  assert.equal(r.plafonne, true)
  assert.equal(r.mgJour, 3000)
  assert.equal(r.mgPrise, 1500)
  assert.equal(r.mlPrise, null)
})

test('ibuprofène : 10 mg/kg par prise, signalé avant 3 mois', () => {
  const i = dp('ibuprofene')
  const r = doseAuPoids(i, 8, 3, i.mgKgJour, i.formes[0], 6)
  assert.equal(r.mgPrise, 80)
  assert.equal(r.mlPrise, 4)
  assert.equal(r.tropJeune, false)
  assert.equal(doseAuPoids(i, 5, 3, i.mgKgJour, i.formes[0], 2).tropJeune, true)
})

test('azithromycine 20 mg/kg/j, une prise ; dose modifiable', () => {
  const z = dp('azithromycine')
  assert.equal(doseAuPoids(z, 18, 1, z.mgKgJour, z.formes[0], 60).mgPrise, 360)
  assert.equal(doseAuPoids(z, 18, 1, z.mgKgJour, z.formes[0], 60).mlPrise, 9)
  const pr = dp('prednisolone')
  assert.equal(doseAuPoids(pr, 18, 1, 2, null, 60).mgPrise, 36)
  assert.equal(doseAuPoids(pr, 0, 1), null)
})

test('poids trop ancien : 1 mois avant 2 ans, 3 mois après', () => {
  assert.equal(poidsAncien('2026-11-10', '2026-12-14', 10), true)
  assert.equal(poidsAncien('2026-11-20', '2026-12-14', 10), false)
  assert.equal(poidsAncien('2026-10-01', '2026-12-14', 60), false)
  assert.equal(poidsAncien('2026-08-01', '2026-12-14', 60), true)
})
