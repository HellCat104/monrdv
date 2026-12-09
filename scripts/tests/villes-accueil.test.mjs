// Page d'accueil (9 déc. 2026) : cartes des villes et vitrine des spécialités.
// Les cartes doivent mener à la VRAIE recherche avec une valeur que la page
// de recherche et /api/search reconnaissent exactement ; aucune liste de
// médecins n'est fabriquée sur l'accueil.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { VILLES_ACCUEIL, lienVille, lienSpecialite } from './villes-accueil.js'

// Copié dans .tests-tmp/lib/ pour s'exécuter : le dépôt est deux niveaux plus haut.
const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (f) => readFileSync(join(racine, f), 'utf8')
const liste = (src, nom) => {
  const bloc = src.slice(src.indexOf(`export const ${nom}`))
  return [...bloc.slice(0, bloc.indexOf(']')).matchAll(/'([^']+)'/g)].map((m) => m[1])
}

test('les huit villes demandées, chacune une valeur exacte de VILLES_MAROC', () => {
  const villes = liste(lire('types/index.ts'), 'VILLES_MAROC')
  assert.deepEqual(VILLES_ACCUEIL.map((v) => v.nom), ['Rabat', 'Casablanca', 'Marrakech', 'Tanger', 'Fès', 'Agadir', 'Meknès', 'Oujda'])
  for (const v of VILLES_ACCUEIL) assert.ok(villes.includes(v.nom), `${v.nom} absent de VILLES_MAROC`)
  assert.equal(new Set(VILLES_ACCUEIL.map((v) => v.cle)).size, 8)
})

test('une carte mène à la recherche, ville présélectionnée (accents encodés)', () => {
  assert.equal(lienVille('Fès'), '/recherche?ville=F%C3%A8s')
  assert.equal(new URLSearchParams(lienVille('Meknès').split('?')[1]).get('ville'), 'Meknès')
  assert.equal(lienSpecialite('Gastro-entérologue'), '/recherche?specialite=Gastro-ent%C3%A9rologue')
  // La page de recherche lit bien ce paramètre et le transmet à /api/search.
  const recherche = lire('app/recherche/page.tsx')
  assert.match(recherche, /searchParams\.get\('ville'\)/)
  assert.match(recherche, /params\.set\('ville', ville\)/)
  // Ville sans praticien : on le dit, sans perdre la spécialité choisie.
  assert.match(recherche, /pour l’instant sur MonRDV/)
})

test('chaque ville a sa maquette ; la vitrine utilise des spécialités exactes', () => {
  const monuments = lire('components/home/Monuments.tsx')
  for (const v of VILLES_ACCUEIL) assert.match(monuments, new RegExp(`\\b${v.cle}: `), `maquette manquante : ${v.cle}`)
  const specialites = liste(lire('types/index.ts'), 'SPECIALITES_LIST')
  const accueil = lire('app/HomePageClient.tsx')
  const vitrine = [...accueil.matchAll(/specialite: '([^']+)'/g)].map((m) => m[1])
  assert.equal(vitrine.length, 8)
  for (const sp of [...vitrine, 'Médecin généraliste']) assert.ok(specialites.includes(sp), `${sp} absent de SPECIALITES_LIST`)
  for (const sp of ['Cardiologue', 'Dermatologue', 'Pédiatre', 'Dentiste', 'Ophtalmologue', 'Gynécologue', 'Psychiatre', 'Gastro-entérologue']) {
    assert.ok(vitrine.includes(sp), `${sp} manque à la vitrine`)
  }
})

test('plus de fiches de médecins sur l’accueil : la section mène à la recherche', () => {
  assert.equal(existsSync(join(racine, 'components/home/MedecinsProches.tsx')), false)
  const accueil = lire('app/HomePageClient.tsx')
  assert.match(accueil, /<VillesAccueil \/>/)
  assert.doesNotMatch(accueil, /MedecinsProches|onglets/)
  // Aucune image à télécharger pour ces sections : tout est dessiné.
  assert.doesNotMatch(lire('components/home/VillesAccueil.tsx') + lire('components/home/Monuments.tsx'), /<img|next\/image|\.jpe?g|\.webp|\.png/)
})
