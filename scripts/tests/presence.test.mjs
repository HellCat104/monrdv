// Page d'administration : les jours où chaque cabinet utilise MonRDV.
import test from 'node:test'
import assert from 'node:assert/strict'
import { jourMaroc, derniersJours, resumerPresence } from './presence.js'

test('jourMaroc : la date au Maroc, pas celle de Londres', () => {
  // 23 h 30 UTC le 6 décembre = 0 h 30 le 7 au Maroc (UTC+1).
  assert.equal(jourMaroc(new Date('2026-12-06T23:30:00Z')), '2026-12-07')
  assert.equal(jourMaroc(new Date('2026-12-06T22:30:00Z')), '2026-12-06')
})

test('derniersJours : n jours, du plus ancien à aujourd’hui, à travers les mois', () => {
  assert.deepEqual(derniersJours('2026-12-02', 4), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
  assert.equal(derniersJours('2026-12-07', 30).length, 30)
})

test('resumerPresence : le médecin l’emporte sur la secrétaire le même jour', () => {
  const l = (doctor_id, jour, role, derniere) => ({ doctor_id, jour, role, derniere })
  const r = resumerPresence([
    l('A', '2026-12-07', 'secretaire', '2026-12-07T08:00:00+00:00'),
    l('A', '2026-12-07', 'medecin', '2026-12-07T07:00:00+00:00'),
    l('A', '2026-12-05', 'secretaire', '2026-12-05T10:00:00+00:00'),
    l('A', '2026-10-01', 'medecin', '2026-10-01T10:00:00+00:00'), // hors période
    l('B', '2026-12-06', 'medecin', '2026-12-06T17:00:00+00:00'),
  ], '2026-12-07', 3)
  assert.deepEqual(r.A.jours, ['secretaire', 'absent', 'medecin'])
  assert.equal(r.A.joursActifs, 2)
  assert.equal(r.A.joursMedecin, 1)
  assert.equal(r.A.derniere, '2026-12-07T08:00:00+00:00')
  assert.equal(r.A.derniereRole, 'secretaire')
  assert.deepEqual(r.B.jours, ['absent', 'medecin', 'absent'])
  assert.equal(r.C, undefined)
})
