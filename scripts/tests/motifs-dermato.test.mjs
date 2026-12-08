// Le catalogue dermatologique de motifs de rendez-vous (défaut 6 de la
// journée simulée du 8 déc. 2026). Aucune donnée médicale.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MOTIFS_DERMATO, NOMBRE_MOTIFS_DERMATO } from './motifs-dermato.js'
import { MOTIFS_DENTAIRES, motifsAInstaller, couleurDeLaFamille } from './motifs-dentaires.js'

test('catalogue dermatologique : court, coloré, sans doublon, sans tarif', () => {
  assert.equal(NOMBRE_MOTIFS_DERMATO, MOTIFS_DERMATO.length)
  assert.ok(NOMBRE_MOTIFS_DERMATO >= 5 && NOMBRE_MOTIFS_DERMATO <= 10)
  const noms = MOTIFS_DERMATO.flatMap((f) => f.motifs.map((m) => m.nom))
  assert.equal(new Set(noms).size, noms.length)
  for (const f of MOTIFS_DERMATO) {
    assert.ok(couleurDeLaFamille(f), `couleur connue pour ${f.nom}`)
    for (const m of f.motifs) {
      assert.ok(m.minutes > 0 && m.minutes <= 60)
      assert.ok(!('prix' in m) && !('tarif' in m))
    }
  }
  // Une couleur par famille : l'agenda se lit d'un coup d'œil.
  assert.equal(new Set(MOTIFS_DERMATO.map((f) => f.couleur)).size, MOTIFS_DERMATO.length)
  // Laser et petite chirurgie se fixent au cabinet.
  for (const m of MOTIFS_DERMATO.flatMap((f) => f.motifs)) {
    if (/laser|chirurgie/i.test(m.nom)) assert.equal(m.enLigne, false, m.nom)
  }
})

test('poser le catalogue dermatologique : rejouable, rien d’écrasé, le dentaire inchangé', () => {
  // Compte qui a des motifs dentaires d'avant : tout le catalogue dermato reste à poser.
  const dentaires = MOTIFS_DENTAIRES.flatMap((f) => f.motifs.map((m) => ({ name: m.nom })))
  const aPoser = motifsAInstaller(dentaires, MOTIFS_DERMATO)
  // « Première consultation » existe déjà côté dentaire : reconnue, pas doublée.
  assert.ok(!aPoser.some((m) => m.nom === 'Première consultation'))
  assert.equal(aPoser.length, NOMBRE_MOTIFS_DERMATO - 1)
  assert.ok(aPoser.every((m) => m.categorie && m.couleur))
  // Accents et casse ignorés.
  assert.ok(!motifsAInstaller([{ name: 'seance de LASER' }], MOTIFS_DERMATO).some((m) => m.nom === 'Séance de laser'))
  // Tout posé : plus rien.
  const tout = MOTIFS_DERMATO.flatMap((f) => f.motifs.map((m) => ({ name: m.nom })))
  assert.deepEqual(motifsAInstaller(tout, MOTIFS_DERMATO), [])
  // Sans second argument : le catalogue dentaire, comme avant.
  assert.equal(motifsAInstaller([]).length, MOTIFS_DENTAIRES.flatMap((f) => f.motifs).length)
})
