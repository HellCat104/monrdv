// Recherche publique (10 déc. 2026) : le compte de test n'apparaît dans
// aucune liste publique, le titre « Dr. » n'est jamais doublé, et une
// recherche par spécialité seule sans résultat le dit clairement.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { COMPTES_TEST_IDS, estCompteTest, sansComptesTest, FILTRE_COMPTES_TEST } from './comptes-test.js'
import { displayName } from './profession.js'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (f) => readFileSync(join(racine, f), 'utf8')
const BEN_ALI = '0aec8fe2-a5cd-41da-807c-8775e7c7f375'

test('Ben Ali est le seul compte de test, retiré des listes', () => {
  assert.deepEqual([...COMPTES_TEST_IDS], [BEN_ALI])
  assert.ok(estCompteTest(BEN_ALI))
  assert.ok(!estCompteTest('a4579bbb-45fa-4229-9eb6-75a033889cfb'))
  assert.ok(!estCompteTest(null))
  const r = sansComptesTest([{ id: BEN_ALI, name: 'Ben Ali' }, { id: 'x', name: 'Nachid' }])
  assert.deepEqual(r.map((d) => d.name), ['Nachid'])
  assert.equal(FILTRE_COMPTES_TEST, `(${BEN_ALI})`)
})

test('toutes les listes publiques de médecins excluent les comptes de test', () => {
  for (const f of [
    'app/api/search/route.ts',
    'app/sitemap.ts',
    'lib/seo-liens.ts',
    'app/medecins/[ville]/page.tsx',
    'app/medecin/[specialite]/[ville]/page.tsx',
    'lib/medecins-accueil-serveur.ts',
  ]) {
    assert.match(lire(f), /\.not\('id', 'in', FILTRE_COMPTES_TEST\)/, f)
  }
  assert.match(lire('app/api/search/route.ts'), /sansComptesTest\(/)
  assert.match(lire('app/[slug]/page.tsx'), /estCompteTest\(doctor\.id\)/)
})

test('« Dr. » n’est jamais doublé', () => {
  assert.equal(displayName('Lamiae Arbaoui', 'Dermatologue'), 'Dr. Lamiae Arbaoui')
  assert.equal(displayName('Dr. Maryam Ghaleb', 'Dermatologue'), 'Dr. Maryam Ghaleb')
  assert.equal(displayName('dr Maryam', 'Dermatologue'), 'dr Maryam')
  assert.equal(displayName('Docteur Alami', 'Pédiatre'), 'Docteur Alami')
  assert.equal(displayName('Pr. Bennani', 'Cardiologue'), 'Pr. Bennani')
  // Un nom qui commence simplement par ces lettres garde son titre.
  assert.equal(displayName('Drissi Karim', 'Dentiste'), 'Dr. Drissi Karim')
  assert.equal(displayName('Prévost Anne', 'Dentiste'), 'Dr. Prévost Anne')
  // Profession sans titre : inchangé.
  assert.equal(displayName('Sara Idrissi', 'Psychologue'), 'Sara Idrissi')
  assert.doesNotMatch(lire('app/[slug]/BookingPageClient.tsx'), /Dr\. \{doctor\.name\}/)
})

test('recherche par spécialité seule sans résultat : message clair', () => {
  const src = lire('app/recherche/page.tsx')
  assert.match(src, /inscrit sur MonRDV pour l’instant/)
  assert.match(src, /Voir tous les médecins/)
})
