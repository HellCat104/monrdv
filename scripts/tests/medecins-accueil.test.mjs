// Page d'accueil : les onglets « Les médecins près de chez vous » sont tirés
// des praticiens réels, jamais d'une liste écrite à la main ; la phrase de
// recherche reste grammaticale quelle que soit la spécialité.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  construireOnglets, pluriel, motRecherche, correspond, joursAVenir, villesPourvues,
} from './medecins-accueil.js'

const p = (id, specialty, city, extra = {}) => ({
  id, name: `Nom ${id}`, specialty, specialties: null, slug: `dr-${id}`, city,
  address: 'Rue 1', photo_url: null, ...extra,
})
const nom = (x) => `Dr. ${x.name}`

test('construireOnglets : priorités de MonRDV, une spécialité par onglet d’abord', () => {
  const liste = [
    p('a', 'Cardiologue', 'Rabat'), p('b', 'Cardiologue', 'Rabat'), p('c', 'Cardiologue', 'Rabat'),
    p('d', 'Pédiatre', 'Casablanca'),
    p('e', 'Médecin généraliste', 'Rabat'), p('f', 'Médecin généraliste', 'Fès'),
  ]
  const o = construireOnglets(liste, nom, 3)
  assert.equal(o.length, 3)
  // Le généraliste passe avant le pédiatre, puis le cardiologue ; un seul onglet généraliste.
  assert.equal(o[0].libelle.startsWith('Généralistes'), true)
  assert.equal(o[1].libelle, 'Pédiatres à Casablanca')
  assert.equal(o[2].libelle, 'Cardiologues à Rabat')
  assert.equal(o[2].fiches.length, 3)
  assert.equal(o[1].lienTous, '/medecin/pediatre/casablanca')
})

test('construireOnglets : complète avec une même spécialité quand il ne reste rien d’autre', () => {
  const o = construireOnglets([p('a', 'Pédiatre', 'Rabat'), p('b', 'Pédiatre', 'Tanger')], nom, 4)
  assert.equal(o.length, 2)
})

test('construireOnglets : ignore une ville ou une spécialité sans page, et met les photos d’abord', () => {
  const o = construireOnglets([
    p('a', 'Dentiste', 'Ville inconnue'),
    p('b', 'Spécialité inconnue', 'Rabat'),
    p('c', 'Dentiste', 'Marrakech'),
    p('d', 'Dentiste', 'Marrakech', { photo_url: 'https://x/photo.jpg', name: 'Zed' }),
  ], nom)
  assert.equal(o.length, 1)
  assert.equal(o[0].fiches[0].photo, 'https://x/photo.jpg')
  assert.equal(o[0].fiches[1].adresse, 'Rue 1, Marrakech')
  assert.equal(o[0].fiches[0].nom, 'Dr. Zed')
})

test('construireOnglets : aucun praticien, aucun onglet', () => {
  assert.deepEqual(construireOnglets([], nom), [])
})

test('pluriel et motRecherche restent lisibles', () => {
  assert.equal(pluriel('Pédiatre'), 'Pédiatres')
  assert.equal(pluriel('Chirurgien orthopédique'), 'Chirurgiens orthopédiques')
  assert.equal(pluriel('ORL (Oto-rhino-laryngologiste)'), 'ORL')
  assert.equal(motRecherche(''), 'médecin')
  assert.equal(motRecherche('Médecin généraliste'), 'médecin généraliste')
  assert.equal(motRecherche('ORL (Oto-rhino-laryngologiste)'), 'ORL')
  assert.equal(motRecherche('Médecine esthétique'), 'médecin esthétique')
})

test('correspond : sans accents ni casse', () => {
  assert.equal(correspond('Fès', 'fes'), true)
  assert.equal(correspond('Béni Mellal', 'mella'), true)
  assert.equal(correspond('Rabat', 'tan'), false)
})

test('joursAVenir : jour du Maroc, libellés, passage de mois', () => {
  // 30 nov. 2026, 23:30 UTC = 1er déc. 00:30 au Maroc (UTC+1).
  const j = joursAVenir(new Date('2026-11-30T23:30:00Z'), 3)
  assert.deepEqual(j.map((x) => x.iso), ['2026-12-01', '2026-12-02', '2026-12-03'])
  assert.equal(j[0].libelle, 'Aujourd’hui')
  assert.equal(j[1].libelle, 'Demain')
  assert.equal(j[2].libelle, 'Jeudi 3')
})

test('villesPourvues : les villes les plus fournies, vers /medecins/{ville}', () => {
  const v = villesPourvues([p('a', 'Dentiste', 'Rabat'), p('b', 'Pédiatre', 'Rabat'), p('c', 'Dentiste', 'Fès')])
  assert.deepEqual(v, [{ href: '/medecins/rabat', nom: 'Rabat' }, { href: '/medecins/fes', nom: 'Fès' }])
})
