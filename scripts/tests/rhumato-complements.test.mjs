// Rhumatologie : calendrier de biothérapie et registre des infiltrations
// (compléments GestiCab, 15 déc. 2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { resumeFiche } from './specialites.js'
import { RHUMATO, prochaineInjection, injectionEnRetard, ligneInfiltration, signauxInfiltrations } from './specialite-rhumato.js'

const AUJ = '2026-12-15'
const fond = RHUMATO.fiches.find((f) => f.cle === 'fond')

test('biothérapie : la prochaine injection se calcule, le retard se voit', () => {
  const d = { type: 'Biothérapie', molecule: 'Adalimumab 40 mg SC', rythme: 'Toutes les 2 semaines', derniere: '2026-12-08' }
  assert.equal(prochaineInjection(d), '2026-12-22')
  assert.match(resumeFiche(fond, d, AUJ), /Adalimumab 40 mg SC · prochaine injection le 22\/12\/2026$/)
  assert.equal(injectionEnRetard(d, AUJ), false)
  const vieille = { ...d, derniere: '2026-11-20' } // prochaine le 04/12 : 11 j de retard
  assert.match(resumeFiche(fond, vieille, AUJ), /EN RETARD de 11 j/)
  assert.equal(injectionEnRetard(vieille, AUJ), true)
  assert.equal(injectionEnRetard({ ...d, derniere: '2026-11-26' }, AUJ), false, '5 j de retard : toléré')
  assert.equal(prochaineInjection({ molecule: 'Méthotrexate' }), null, 'sans rythme : rien')
  assert.equal(prochaineInjection({ rythme: 'Tous les 6 mois', derniere: '2026-06-01' }), '2026-11-30')
})

test('infiltrations : une ligne lisible', () => {
  assert.equal(ligneInfiltration({ articulation: 'genou', cote: 'Droit', produit: 'bétaméthasone 7 mg', guidage: 'Échographique' }),
    'Genou droit — bétaméthasone 7 mg, guidage échographique')
  assert.equal(ligneInfiltration({ articulation: 'Canal carpien', guidage: 'Sans' }), 'Canal carpien')
})

test('infiltrations : signal dès la 3e de la même articulation en 12 mois', () => {
  const e = (jour, articulation, cote) => ({ jour, donnees: { articulation, cote } })
  const entrees = [
    e('2026-02-01', 'Genou', 'Droit'), e('2026-06-01', 'genou', 'Droit'), e('2026-11-30', 'Génou ', 'Droit'),
    e('2026-11-30', 'Genou', 'Gauche'), e('2025-10-01', 'Épaule', 'Gauche'), e('2026-03-01', 'Épaule', 'Gauche'), e('2026-09-01', 'Épaule', 'Gauche'),
  ]
  assert.deepEqual(signauxInfiltrations(entrees, AUJ), ['Genou droit : 3 infiltrations en 12 mois (dernière le 30/11/2026)'])
})

test('plan d’action asthme : seuils à 80 % et 50 % du meilleur débit, au 10 près', async () => {
  const { seuilsDEP } = await import('./specialite-pneumo.js')
  assert.deepEqual(seuilsDEP('450'), { orange: 360, rouge: 230 })
  assert.deepEqual(seuilsDEP('380,0'), { orange: 300, rouge: 190 })
  assert.equal(seuilsDEP(''), null)
  assert.equal(seuilsDEP('12'), null, 'valeur absurde : pas de seuil imprimé')
})
