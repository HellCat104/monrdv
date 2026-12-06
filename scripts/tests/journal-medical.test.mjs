// Les tests du journal des modifications médicales, côté écran
// (lib/journal-medical.ts). Les garanties de la BASE (aucune modification
// sans trace, journal inaltérable, cloisonnement des cabinets) se testent
// sur une base de test : supabase/tests/journal_medical.sql.
//
// Une règle fausse ici ne casse aucun écran : elle CACHE une modification
// (filtre trop étroit, page sautée) ou en montre une d'un autre type.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  lireRequete, critereDuFiltre, bornesPeriode, encoderCurseur, lireCurseur,
  libelleChamp, libelleEntite, libelleAction, libelleRole, resumeChamps,
  comparatif, valeurLisible, FILTRES, CHAMPS_ANTECEDENTS,
} from './journal-medical.js'

const ID = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b'

// ── Les paramètres reçus ────────────────────────────────────────────────────

test('des paramètres absents donnent la vue par défaut', () => {
  const r = lireRequete(new URLSearchParams(''))
  assert.deepEqual(r, { filtre: 'tout', acteur: null, role: null, du: null, au: null, curseur: null, taille: 30 })
})

test('un paramètre inventé ou malformé est ignoré, jamais transmis à la base', () => {
  const r = lireRequete(new URLSearchParams({
    filtre: 'factures', acteur: "x' or 1=1", role: 'admin', du: '06/12/2026', au: '2026-13', curseur: 'n’importe quoi', taille: '100000',
  }))
  assert.equal(r.filtre, 'tout')
  assert.equal(r.acteur, null)
  assert.equal(r.role, null)
  assert.equal(r.du, null)
  assert.equal(r.au, null)
  assert.equal(r.curseur, null)
  assert.equal(r.taille, 30)
})

test('des paramètres valides sont repris', () => {
  const r = lireRequete(new URLSearchParams({ filtre: 'allergies', acteur: ID, du: '2026-12-01', au: '2026-12-06', taille: '50' }))
  assert.equal(r.filtre, 'allergies')
  assert.equal(r.acteur, ID)
  assert.equal(r.du, '2026-12-01')
  assert.equal(r.taille, 50)
})

// ── La pagination ──────────────────────────────────────────────────────────

test('le curseur garde les microsecondes : aucun événement sauté entre deux pages', () => {
  const instant = '2026-12-06T10:15:42.123456+00:00'
  const c = lireCurseur(encoderCurseur({ instant, id: ID }))
  assert.deepEqual(c, { instant, id: ID })
})

test('un curseur forgé est refusé', () => {
  assert.equal(lireCurseur(`2026-12-06T10:00:00Z_${ID}),id.gt.0`), null)
  assert.equal(lireCurseur(`hier_${ID}`), null)
  assert.equal(lireCurseur('2026-12-06T10:00:00Z_pas-un-uuid'), null)
  assert.equal(lireCurseur(null), null)
})

// ── Les filtres ────────────────────────────────────────────────────────────

test('chaque filtre proposé à l’écran a un critère, sauf « tout »', () => {
  for (const f of FILTRES) {
    const c = critereDuFiltre(f.cle)
    if (f.cle === 'tout') assert.deepEqual(c, {})
    else assert.ok(c.entites && c.entites.length > 0, f.cle)
  }
})

test('allergies et antécédents se séparent sur la fiche, sans recouvrement', () => {
  const a = critereDuFiltre('allergies')
  const b = critereDuFiltre('antecedents')
  assert.deepEqual(a.champsUnParmi, ['allergies'])
  assert.ok(!b.champsUnParmi.includes('allergies'))
  assert.ok(b.champsUnParmi.includes('chronic_conditions'))
  assert.equal(CHAMPS_ANTECEDENTS.length, b.champsUnParmi.length)
})

test('les ordonnances et l’odontogramme ont leur propre filtre', () => {
  assert.deepEqual(critereDuFiltre('ordonnances').entites, ['ordonnance'])
  assert.ok(critereDuFiltre('odontogramme').entites.includes('odontogramme'))
  assert.ok(critereDuFiltre('documents').entites.includes('certificat'))
})

test('une période en jours du Maroc inclut toute la dernière journée', () => {
  const { depuis, jusqua } = bornesPeriode('2026-12-01', '2026-12-06')
  assert.equal(depuis, '2026-11-30T23:00:00.000Z')
  assert.equal(jusqua, '2026-12-06T23:00:00.000Z')
  assert.deepEqual(bornesPeriode(null, null), { depuis: null, jusqua: null })
})

// ── Les libellés ───────────────────────────────────────────────────────────

test('les colonnes connues parlent français, les inconnues restent visibles', () => {
  assert.equal(libelleChamp('allergies'), 'Allergies')
  assert.equal(libelleChamp('teeth.16'), 'Dent 16')
  assert.equal(libelleChamp('colonne_ajoutee_demain'), 'colonne_ajoutee_demain')
  assert.equal(libelleEntite('ordonnance'), 'Ordonnance')
  assert.equal(libelleEntite('entite_future'), 'entite_future')
  assert.equal(libelleAction('finalisation'), 'Finalisation')
  assert.equal(libelleRole('secretaire'), 'Secrétaire')
})

test('le résumé des champs se limite à trois, puis compte le reste', () => {
  assert.equal(resumeChamps(['allergies']), 'Allergies')
  assert.equal(resumeChamps(['teeth', 'teeth.11', 'teeth.12']), 'Dent 11, Dent 12')
  assert.equal(resumeChamps(['allergies', 'notes', 'surgeries', 'blood_group', 'anamnese']),
    'Allergies, Notes, Antécédents chirurgicaux +2')
})

// ── Le comparatif avant / après ────────────────────────────────────────────

test('le comparatif marque exactement les champs modifiés', () => {
  const lignes = comparatif(
    { allergies: 'Pénicilline', notes: 'RAS' },
    { allergies: 'Pénicilline, Aspirine', notes: 'RAS' },
  )
  const parChamp = Object.fromEntries(lignes.map((l) => [l.champ, l]))
  assert.equal(parChamp.allergies.change, true)
  assert.equal(parChamp.allergies.avant, 'Pénicilline')
  assert.equal(parChamp.allergies.apres, 'Pénicilline, Aspirine')
  assert.equal(parChamp.notes.change, false)
})

test('une création n’a pas d’avant, une suppression pas d’après', () => {
  const creation = comparatif(null, { content: 'Amoxicilline 1 g' })
  assert.equal(creation[0].avant, '—')
  assert.equal(creation[0].change, true)
  const suppression = comparatif({ content: 'Amoxicilline 1 g' }, null)
  assert.equal(suppression[0].apres, '—')
})

test('l’odontogramme se déplie dent par dent', () => {
  const lignes = comparatif(
    { teeth: { 16: { etat: 'carie' } } },
    { teeth: { 16: { etat: 'obturation' }, 21: { etat: 'couronne' } } },
  )
  assert.deepEqual(lignes.map((l) => l.libelle), ['Dent 16', 'Dent 21'])
  assert.ok(lignes.every((l) => l.change))
  assert.equal(lignes[1].avant, '—')
})

test('les valeurs vides, listes et objets restent lisibles', () => {
  assert.equal(valeurLisible(null), '—')
  assert.equal(valeurLisible(''), '—')
  assert.equal(valeurLisible([]), '—')
  assert.equal(valeurLisible(['asthme', 'HTA']), 'asthme, HTA')
  assert.equal(valeurLisible(false), 'non')
  assert.equal(valeurLisible(0), '0')
  assert.equal(valeurLisible({ a: 1 }), '{\n  "a": 1\n}')
})

// ── Lot 3 : ce que l'écran « Historique des modifications » affiche ────────
import {
  lignesAffichees as _lignes, valeurPourEcran as _ecran, estTexteLong as _long,
  titresColonnes as _titres, requeteJournal as _requete, formaterInstant as _instant,
  libelleOrigine as _origine, comparatif as _comparatif, lireRequete as _lire,
} from './journal-medical.js'

const ID3 = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b'

test('création : la ligne entière, sans identifiants ni colonnes vides', () => {
  const l = _lignes(_comparatif(null, { id: ID3, doctor_id: ID3, patient_id: ID3, content: 'Doliprane', note: null }), 'creation')
  assert.deepEqual(l.map((x) => x.champ), ['content'])
  assert.equal(l[0].apres, 'Doliprane')
})

test('modification : un identifiant qui change reste visible, sous une forme lisible', () => {
  const autre = '00000000-0000-4000-8000-0000000abc12'
  const l = _lignes(_comparatif({ appointment_id: ID3 }, { appointment_id: autre }), 'modification')
  assert.equal(l.length, 1)
  assert.equal(l[0].change, true)
  assert.equal(l[0].apres, 'Référence interne …0abc12')
})

test('suppression : la valeur supprimée est montrée, pas la valeur après', () => {
  const l = _lignes(_comparatif({ id: ID3, allergies: 'Pénicilline' }, null), 'suppression')
  assert.deepEqual(l.map((x) => [x.champ, x.avant]), [['allergies', 'Pénicilline']])
  assert.deepEqual(_titres('suppression'), { avant: 'Valeur supprimée', apres: null })
  assert.deepEqual(_titres('creation'), { avant: null, apres: 'Valeur enregistrée' })
  assert.deepEqual(_titres('modification'), { avant: 'Ancienne valeur', apres: 'Nouvelle valeur' })
})

test('les champs modifiés passent en tête', () => {
  const l = _lignes([
    { champ: 'a', libelle: 'a', avant: 'x', apres: 'x', change: false },
    { champ: 'b', libelle: 'b', avant: 'x', apres: 'y', change: true },
  ], 'modification')
  assert.deepEqual(l.map((x) => x.champ), ['b', 'a'])
})

test('un texte de plusieurs lignes se compare ligne à ligne', () => {
  assert.equal(_long({ avant: 'a\nb', apres: 'a' }), true)
  assert.equal(_long({ avant: 'Pénicilline', apres: 'Aucune' }), false)
  assert.equal(_ecran('Doliprane'), 'Doliprane')
})

test('les filtres de l’écran deviennent une requête que la route accepte', () => {
  const q = _requete({ filtre: 'allergies', qui: `u:${ID3}`, du: '2026-12-01', au: '2026-12-06' }, `2026-12-06T10:00:00.123456+00:00_${ID3}`)
  const r = _lire(new URLSearchParams(q))
  assert.equal(r.filtre, 'allergies')
  assert.equal(r.acteur, ID3)
  assert.equal(r.du, '2026-12-01')
  assert.equal(r.au, '2026-12-06')
  assert.equal(r.curseur?.id, ID3)
  assert.equal(_lire(new URLSearchParams(_requete({ filtre: 'tout', qui: 'r:systeme', du: '', au: '' }))).role, 'systeme')
  assert.equal(_requete({ filtre: 'tout', qui: '', du: '', au: '' }), '')
})

test('l’heure affichée est celle du Maroc', () => {
  assert.equal(_instant('2026-12-06T09:42:00Z'), '06/12/2026 à 10:42')
  assert.equal(_instant('pas une date'), 'pas une date')
  assert.equal(_origine('interface'), null)
  assert.ok(_origine('sql'))
})

import { libelleEvenement as _evt, modeComparatif as _mode } from './journal-medical.js'

test('un document retiré se lit « Retrait du dossier », et son comparatif est un avant / après', () => {
  assert.equal(_evt({ action: 'suppression', champs: ['archive_le', 'motif_archive'] }), 'Retrait du dossier')
  assert.equal(_evt({ action: 'restauration', champs: ['archive_le'] }), 'Remise dans le dossier')
  assert.equal(_evt({ action: 'suppression', champs: [] }), 'Suppression')
  assert.equal(_mode({ action: 'suppression' }, { a: 1 }, { a: 2 }), 'modification')
  assert.equal(_mode({ action: 'suppression' }, { a: 1 }, null), 'suppression')
})
