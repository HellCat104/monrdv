// Lot 4 du journal médical : quand demander un motif, et les documents retirés.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  champsRetires, lireMotif, enteteMotif, separerDocuments, messageRefusDocument,
  colonneRetraitAbsente, lireSansRetires,
  MOTIFS_INFO_CLINIQUE, MOTIFS_RETRAIT_DOCUMENT,
} from './motifs-dossier.js'

test('compléter une allergie ne demande rien ; l’effacer ou la réécrire, si', () => {
  const avant = { allergies: 'Pénicilline', chronic_conditions: null, conditions: ['HTA', 'Diabète'] }
  assert.deepEqual(champsRetires(avant, { allergies: 'Pénicilline, aspirine' }), [])
  assert.deepEqual(champsRetires(avant, { allergies: '  pénicilline   ' }), [])
  assert.deepEqual(champsRetires(avant, { allergies: null }), ['allergies'])
  assert.deepEqual(champsRetires(avant, { allergies: 'Amoxicilline' }), ['allergies'])
  // Un champ vide qu'on remplit : rien n'est retiré.
  assert.deepEqual(champsRetires(avant, { chronic_conditions: 'Asthme' }), [])
  // Une étiquette retirée de la liste.
  assert.deepEqual(champsRetires(avant, { conditions: ['HTA'] }), ['conditions'])
  assert.deepEqual(champsRetires(avant, { conditions: ['diabète', 'HTA', 'Asthme'] }), [])
  // Un champ non envoyé est inchangé.
  assert.deepEqual(champsRetires(avant, {}), [])
})

test('le motif est obligatoire, et sa raison doit être l’une des proposées', () => {
  assert.equal(lireMotif(MOTIFS_INFO_CLINIQUE, null, 'Erreur de saisie').ok, false)
  assert.equal(lireMotif(MOTIFS_INFO_CLINIQUE, 'erronee', ' ').ok, false)
  assert.equal(lireMotif(MOTIFS_INFO_CLINIQUE, 'autre', 'Erreur de saisie').ok, false) // pas proposé ici
  const r = lireMotif(MOTIFS_RETRAIT_DOCUMENT, 'erronee', '  Radio d’un autre patient ')
  assert.deepEqual(r, { ok: true, motif: { motif: 'Radio d’un autre patient', type: 'erronee' } })
})

test('l’en-tête du motif se relit en UTF-8, accents compris', () => {
  const m = { motif: 'Allergie à la pénicilline levée — test négatif', type: 'obsolete' }
  const relu = JSON.parse(Buffer.from(enteteMotif(m), 'base64').toString('utf8'))
  assert.deepEqual(relu, m)
})

test('les documents retirés sont mis à part, sans changer l’ordre', () => {
  const docs = [{ id: 'a' }, { id: 'b', archive_le: '2026-12-06T10:00:00Z' }, { id: 'c', archive_le: null }]
  const { visibles, retires } = separerDocuments(docs)
  assert.deepEqual(visibles.map((d) => d.id), ['a', 'c'])
  assert.deepEqual(retires.map((d) => d.id), ['b'])
})

test('les refus de la base deviennent des phrases', () => {
  assert.match(messageRefusDocument({ code: '42703' }), /v108/)
  assert.equal(messageRefusDocument({ code: 'P0001', message: 'Indiquez pourquoi ce document est retiré du dossier.' }),
    'Indiquez pourquoi ce document est retiré du dossier.')
  assert.match(messageRefusDocument(null), /Réessayez/)
})

test('sans la v108, la lecture relit sans filtre au lieu de rendre une liste vide', async () => {
  const appels = []
  const r = await lireSansRetires(async (filtrer) => {
    appels.push(filtrer)
    return filtrer
      ? { data: null, error: { code: '42703', message: 'column patient_documents.archive_le does not exist' } }
      : { data: [{ id: 'x' }], error: null }
  })
  assert.deepEqual(appels, [true, false])
  assert.deepEqual(r.data, [{ id: 'x' }])
  // Avec la v108 : une seule lecture, filtrée.
  const appels2 = []
  await lireSansRetires(async (f) => { appels2.push(f); return { data: [], error: null } })
  assert.deepEqual(appels2, [true])
  // Une autre erreur n'est pas maquillée.
  assert.equal(colonneRetraitAbsente({ code: '42501', message: 'permission denied' }), false)
})
