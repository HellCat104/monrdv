// Les tests des versions d'ordonnance, côté écran (lib/ordonnance-versions.ts).
// La règle elle-même (texte figé, motif obligatoire) est imposée par la base :
// supabase/tests/journal_medical.sql, tests 3 à 6.
//
// Une règle fausse ici ne casse aucun écran : elle laisse croire qu'une
// version remplacée est en vigueur, ou cache une ordonnance du dossier.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  statutDe, estModifiable, peutCorriger, pastille, mentionImpression, motifValide,
  chaineDeVersions, dernieresVersions, comparerVersions, etiquetteDossier,
} from './ordonnance-versions.js'

const o = (id, extra = {}) => ({ id, content: 'x', created_at: '2026-12-06T10:00:00Z', ...extra })

test('une ordonnance sans colonne de version (avant la v107) se lit comme un brouillon', () => {
  assert.equal(statutDe({}), 'brouillon')
  assert.equal(statutDe({ statut: 'inconnu' }), 'brouillon')
  assert.equal(estModifiable({}), true)
})

test('seul le brouillon se modifie, seule la finalisée se corrige', () => {
  for (const s of ['finalisee', 'remplacee', 'annulee']) assert.equal(estModifiable({ statut: s }), false, s)
  assert.equal(peutCorriger({ statut: 'finalisee' }), true)
  for (const s of ['brouillon', 'remplacee', 'annulee']) assert.equal(peutCorriger({ statut: s }), false, s)
})

test('une version remplacée ou annulée porte, imprimée, « ne pas délivrer »', () => {
  assert.deepEqual(mentionImpression({ statut: 'remplacee', version: 1 }), { texte: 'VERSION REMPLACÉE — NE PAS DÉLIVRER', alerte: true })
  assert.equal(mentionImpression({ statut: 'annulee' }).alerte, true)
  assert.equal(mentionImpression({ statut: 'finalisee', version: 1 }), null)
  const v2 = mentionImpression({ statut: 'finalisee', version: 2 }, '2026-12-01T09:00:00Z', () => '01/12/2026')
  assert.deepEqual(v2, { texte: 'Version 2 — remplace l’ordonnance du 01/12/2026', alerte: false })
})

test('la pastille ne dit rien pour une ordonnance ordinaire', () => {
  assert.equal(pastille({ statut: 'finalisee', version: 1 }), null)
  assert.equal(pastille({ statut: 'finalisee', version: 3 }), 'Version 3')
  assert.equal(pastille({ statut: 'brouillon', version: 1 }), 'Brouillon')
  assert.equal(pastille({ statut: 'brouillon', version: 2 }), 'Correction en cours (v2)')
  assert.equal(pastille({ statut: 'annulee' }), 'Annulée')
})

test('le motif est obligatoire et borné', () => {
  assert.equal(motifValide('  ').ok, false)
  assert.equal(motifValide('ok').ok, false)
  assert.deepEqual(motifValide('  Erreur de posologie '), { ok: true, motif: 'Erreur de posologie' })
  assert.equal(motifValide('x'.repeat(1001)).ok, false)
})

test('la liste du dossier ne garde que la dernière version de chaque ordonnance', () => {
  const v1 = o('a', { statut: 'remplacee', version: 1 })
  const v2 = o('b', { statut: 'remplacee', version: 2, racine_id: 'a', remplace_id: 'a' })
  const v3 = o('c', { statut: 'finalisee', version: 3, racine_id: 'a', remplace_id: 'b' })
  const seule = o('d', { statut: 'finalisee', version: 1 })
  assert.deepEqual(dernieresVersions([v3, seule, v2, v1]).map((x) => x.id), ['c', 'd'])
  assert.deepEqual(chaineDeVersions([v3, seule, v2, v1], v2).map((x) => x.id), ['a', 'b', 'c'])
})

test('la comparaison de deux versions montre les lignes retirées et ajoutées', () => {
  const d = comparerVersions('Amoxicilline 1 g x3\nParacétamol 1 g', 'Amoxicilline 500 mg x3\nParacétamol 1 g\nRepos')
  assert.deepEqual(d, [
    { type: 'retiree', texte: 'Amoxicilline 1 g x3' },
    { type: 'ajoutee', texte: 'Amoxicilline 500 mg x3' },
    { type: 'identique', texte: 'Paracétamol 1 g' },
    { type: 'ajoutee', texte: 'Repos' },
  ])
  assert.ok(comparerVersions('a\nb', 'a\nb').every((l) => l.type === 'identique'))
})

test('le dossier exporté dit le sort de chaque version', () => {
  assert.equal(etiquetteDossier({ statut: 'finalisee', version: 1 }), '')
  assert.equal(etiquetteDossier({ statut: 'annulee', version: 1, motif_annulation: 'mauvais patient' }), ' · ANNULÉE : mauvais patient')
  assert.equal(etiquetteDossier({ statut: 'finalisee', version: 2, motif_correction: 'posologie' }), ' · version 2 (correction : posologie)')
  assert.equal(etiquetteDossier({ statut: 'remplacee', version: 1 }), ' · VERSION REMPLACÉE')
})
