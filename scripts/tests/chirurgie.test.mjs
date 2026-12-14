// Dossier chirurgical ORL et urologie (compléments GestiCab, 15 déc. 2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { resumerIntervention, alerteIntervention, piecesManquantes, joursAvantBloc, PROGRAMME_POSTOP } from './chirurgie.js'
import { etatJalons } from './specialites.js'

const AUJ = '2026-12-15'

test('avant le bloc : quoi, quand, où, et ce qui manque', () => {
  const d = { intervention: 'Amygdalectomie', date_bloc: '2027-01-20', lieu: 'Clinique Atlas', bilan: 'Demandé', consentement: 'Remis' }
  assert.equal(joursAvantBloc(d, AUJ), 36)
  assert.equal(resumerIntervention(d, AUJ),
    'Amygdalectomie · bloc le 20/01/2027 (dans 36 j) · Clinique Atlas · bilan préopératoire incomplet, consentement non signé')
  assert.equal(alerteIntervention(d, AUJ), false, 'à 36 jours : pas encore d’alerte')
})

test('à une semaine du bloc, une pièce manquante passe en rouge', () => {
  const d = { intervention: 'RTUP', date_bloc: '2026-12-20', bilan: 'Complet', consentement: 'Remis' }
  assert.deepEqual(piecesManquantes(d), ['consentement non signé'])
  assert.equal(alerteIntervention(d, AUJ), true)
  assert.equal(alerteIntervention({ ...d, consentement: 'Signé' }, AUJ), false, 'tout est prêt')
  assert.match(resumerIntervention({ ...d, consentement: 'Signé' }, AUJ), /bilan complet, consentement signé/)
  assert.match(resumerIntervention({ ...d, date_bloc: '2026-12-16' }, AUJ), /bloc DEMAIN \(16\/12\/2026\)/)
  assert.equal(alerteIntervention({ ...d, date_bloc: '2026-12-15' }, AUJ), true, 'le jour même')
})

test('après le bloc : jour post-opératoire, plus d’alerte, contrôles placés', () => {
  const d = { intervention: 'Septoplastie', date_bloc: '2026-12-10', bilan: 'Demandé' }
  assert.equal(resumerIntervention(d, AUJ), 'Septoplastie · opéré le 10/12/2026 (J5)')
  assert.equal(alerteIntervention(d, AUJ), false)
  assert.match(resumerIntervention(d, '2027-04-01'), /plus de 3 mois/)
  const faits = [{ id: 'f', type: 'fiche:intervention', fait_le: '2026-11-01', donnees: d, created_at: '2026-11-01T08:00:00Z', annule_le: null }]
  const etats = etatJalons(PROGRAMME_POSTOP, faits, AUJ)
  assert.deepEqual(etats.map((e) => [e.jalon.cle, e.statut]), [['j8', 'a_venir'], ['m1', 'a_venir']])
  assert.equal(etats[0].du, '2026-12-17')
  // Bloc dans le futur : pas encore de contrôles.
  assert.equal(etatJalons(PROGRAMME_POSTOP, [{ ...faits[0], donnees: { date_bloc: '2027-01-20' } }], AUJ).length, 0)
})

test('sans date : rien d’inventé', () => {
  assert.equal(resumerIntervention({ intervention: 'Urétéroscopie' }, AUJ), 'Urétéroscopie · date du bloc à préciser')
  assert.equal(alerteIntervention({}, AUJ), false)
})
