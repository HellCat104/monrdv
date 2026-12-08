// Phase 6 dermatologie : actes, produits tracés, protocoles et séances.
// Données entièrement fictives (aucun patient réel, aucun produit réel).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TYPES_ACTE, categorieParDefaut, estTypeActe, libelleType, lireActeDermato, saisieVide, lireMontant,
  problemesActe, ligneActe, lireProduit, alertePeremption, phraseProduit, coutProduits, statutPaiement,
  nouveauMontantDu, compteRenduActe, lireSeance, datesSeances, etatProtocole, dateSeanceSuivante,
  problemesProtocole, libelleFrequence, messageErreurActe,
} from './actes-dermato.js'
import { critereDuFiltre, libelleEntite, libelleChamp } from './journal-medical.js'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (p) => readFileSync(join(racine, p), 'utf8')

// ── Types et saisie ─────────────────────────────────────────────────────────

test('types d’acte : la liste de la base, une catégorie par défaut', () => {
  const sql = lire('supabase/migration_v116_actes_protocoles_dermato.sql')
  for (const t of TYPES_ACTE) assert.ok(sql.includes(`'${t.valeur}'`), `type ${t.valeur} absent de la contrainte`)
  assert.equal(categorieParDefaut('peeling'), 'esthetique')
  assert.equal(categorieParDefaut('biopsie'), 'medical')
  assert.equal(estTypeActe('laser'), true)
  assert.equal(estTypeActe('n_importe'), false)
  assert.equal(libelleType(null), 'Acte')
  assert.equal(libelleType('laser'), 'Laser')
})

test('montants : vide, virgule, espaces, illisible', () => {
  assert.equal(lireMontant(''), null)
  assert.equal(lireMontant(' 1 200,50 '), 1200.5)
  assert.ok(Number.isNaN(lireMontant('12,345')))
  assert.ok(Number.isNaN(lireMontant('abc')))
})

test('un acte incomplet est refusé avant la base', () => {
  const s = saisieVide('2026-12-08')
  const p = problemesActe(s)
  assert.ok(p.some((x) => /type/.test(x)))
  assert.ok(p.some((x) => /intitulé/.test(x)))
  const ok = { ...s, type_acte: 'cryotherapie', libelle: 'Cryothérapie test', prix: '300' }
  assert.deepEqual(problemesActe(ok), [])
  assert.ok(problemesActe({ ...ok, prix: '3x' }).some((x) => /Prix/.test(x)))
  assert.ok(problemesActe({ ...ok, compte_rendu: 'x'.repeat(8001) }).length === 1)
})

test('la ligne écrite : textes vides → NULL, prix 0 par défaut, statut fini', () => {
  const s = { ...saisieVide('2026-12-08'), type_acte: 'laser', libelle: ' Laser test ', indication: '  ', cout: '' }
  const l = ligneActe(s, 'doc', 'pat')
  assert.equal(l.libelle, 'Laser test')
  assert.equal(l.indication, null)
  assert.equal(l.prix, 0)
  assert.equal(l.cout, null)
  assert.equal(l.statut, 'fini')
  assert.equal(l.lesion_id, null)
  assert.equal(l.appointment_id, null)
})

test('lecture d’un acte : numeric en chaîne, type inconnu → autre', () => {
  const a = lireActeDermato({ id: '1', patient_id: 'p', date_acte: '2026-12-08T00:00:00', libelle: 'X', prix: '150.00', cout: '40.5', type_acte: 'bizarre', categorie_acte: 'esthetique' })
  assert.equal(a.prix, 150)
  assert.equal(a.cout, 40.5)
  assert.equal(a.type_acte, 'autre')
  assert.equal(a.date_acte, '2026-12-08')
  assert.equal(a.categorie_acte, 'esthetique')
})

// ── Produits ────────────────────────────────────────────────────────────────

test('péremption : périmé, proche (30 jours), lointain, absent', () => {
  assert.equal(alertePeremption('2026-12-01', '2026-12-08'), 'perime')
  assert.equal(alertePeremption('2027-01-05', '2026-12-08'), 'proche')
  assert.equal(alertePeremption('2027-03-01', '2026-12-08'), null)
  assert.equal(alertePeremption(null, '2026-12-08'), null)
})

test('phrase d’un produit et coût au prix d’achat (retirés exclus)', () => {
  const p = lireProduit({ id: 'l1', acte_id: 'a', article_id: 'art', nom: 'Produit fictif', lot: 'L1', peremption: '2027-06-30', quantite: '1.5', unite: 'ml', sortie_stock: true })
  assert.equal(phraseProduit(p), 'Produit fictif — 1,5 ml — lot L1 — pér. 06/2027')
  const r = { ...p, id: 'l2', retire_le: '2026-12-08T10:00:00Z' }
  const libre = { ...p, id: 'l3', article_id: null }
  assert.equal(coutProduits([p, r, libre], { art: 20 }), 30)
  assert.equal(coutProduits([libre], {}), null)
})

// ── Paiement par le rendez-vous ─────────────────────────────────────────────

test('paiement : sans rendez-vous, non ajouté, à encaisser, partiel, réglé', () => {
  const a = { appointment_id: 'r', ajoute_au_rdv_le: null, prix: 500 }
  assert.equal(statutPaiement({ ...a, appointment_id: null }, null), 'sans_rdv')
  assert.equal(statutPaiement(a, { amount_due: 300, amount_paid: 300 }), 'non_ajoute')
  const aj = { ...a, ajoute_au_rdv_le: '2026-12-08T10:00:00Z' }
  assert.equal(statutPaiement(aj, { amount_due: 800, amount_paid: 0 }), 'impaye')
  assert.equal(statutPaiement(aj, { amount_due: 800, amount_paid: 300 }), 'partiel')
  assert.equal(statutPaiement(aj, { amount_due: 800, amount_paid: 800 }), 'paye')
  assert.equal(statutPaiement({ ...a, prix: 0 }, { amount_due: 0, amount_paid: 0 }), 'impaye', 'acte gratuit : rien à ajouter')
})

test('nouveau montant dû : montant fixé, sinon tarif du motif, sinon 0', () => {
  assert.equal(nouveauMontantDu(300, 250, 500), 800)
  assert.equal(nouveauMontantDu(null, 250, 500), 750)
  assert.equal(nouveauMontantDu(null, null, 199.99), 199.99)
  assert.equal(nouveauMontantDu(0.1, null, 0.2), 0.3)
})

// ── Compte rendu ────────────────────────────────────────────────────────────

test('compte rendu : rubriques vides absentes, produits retirés absents, annulation dite', () => {
  const a = lireActeDermato({ id: '1', patient_id: 'p', date_acte: '2026-12-08', libelle: 'Cryothérapie test', prix: 0, type_acte: 'cryotherapie', categorie_acte: 'medical', localisation: 'main droite', statut: 'fini' })
  const p1 = lireProduit({ id: 'l1', acte_id: '1', nom: 'Azote fictif', quantite: 1, unite: 'flacon' })
  const p2 = lireProduit({ id: 'l2', acte_id: '1', nom: 'Retiré fictif', quantite: 1, retire_le: '2026-12-08T10:00:00Z' })
  const b = compteRenduActe(a, [p1, p2], 'lésion L2 (dos)')
  assert.deepEqual(b.map((x) => x.titre), ['Acte', 'Produits utilisés'])
  assert.match(b[0].texte, /Cryothérapie \(médical\) — Cryothérapie test/)
  assert.match(b[0].texte, /Localisation : main droite — lésion L2/)
  assert.doesNotMatch(b[1].texte, /Retiré/)
  const ann = compteRenduActe({ ...a, statut: 'annule', motif_annulation: 'Saisi par erreur' }, [], null)
  assert.equal(ann.at(-1).titre, 'Acte annulé')
})

// ── Protocoles ──────────────────────────────────────────────────────────────

const seance = (numero, date_prevue, statut = 'prevue') => lireSeance({ id: `s${numero}`, protocole_id: 'p', numero, date_prevue, statut })

test('dates des séances : début + k × intervalle, sans glissement de fuseau', () => {
  assert.deepEqual(datesSeances('2026-12-08', 4, 28), ['2026-12-08', '2027-01-05', '2027-02-02', '2027-03-02'])
  assert.deepEqual(datesSeances('2027-03-27', 2, 1), ['2027-03-27', '2027-03-28'])
  assert.deepEqual(datesSeances('2026-12-08', 0, 7), [])
})

test('état d’un protocole : avancement hors annulées, prochaine, retards', () => {
  const ss = [seance(1, '2026-11-01', 'realisee'), seance(2, '2026-11-29'), seance(3, '2026-12-27'), seance(4, '2027-01-24', 'annulee')]
  const e = etatProtocole(ss, '2026-12-08')
  assert.equal(e.total, 4)
  assert.equal(e.realisees, 1)
  assert.equal(e.annulees, 1)
  assert.equal(e.restantes, 2)
  assert.equal(e.prochaine?.numero, 3)
  assert.deepEqual(e.enRetard.map((s) => s.numero), [2])
  assert.equal(Math.round(e.avancement * 100), 33)
  assert.equal(etatProtocole([], '2026-12-08').avancement, 0)
})

test('séance ajoutée : la dernière date + intervalle ; sinon la date de début', () => {
  const p = { date_debut: '2026-12-08', frequence_jours: 14 }
  assert.equal(dateSeanceSuivante([seance(1, '2026-12-08'), seance(2, '2026-12-22')], p), '2027-01-05')
  assert.equal(dateSeanceSuivante([], p), '2026-12-08')
})

test('création d’un protocole : bornes vérifiées avant la base', () => {
  const ok = { intitule: 'Protocole test', type_acte: 'laser', nombre: 4, frequence_jours: 28, date_debut: '2026-12-08', prix_convenu: '' }
  assert.deepEqual(problemesProtocole(ok), [])
  assert.ok(problemesProtocole({ ...ok, nombre: 61 }).length === 1)
  assert.ok(problemesProtocole({ ...ok, frequence_jours: 0 }).length === 1)
  assert.ok(problemesProtocole({ ...ok, type_acte: '' }).length === 1)
  assert.ok(problemesProtocole({ ...ok, prix_convenu: 'x' }).length === 1)
})

test('intervalle en mots', () => {
  assert.equal(libelleFrequence(7), 'chaque semaine')
  assert.equal(libelleFrequence(28), 'toutes les 4 semaines')
  assert.equal(libelleFrequence(30), 'chaque mois')
  assert.equal(libelleFrequence(90), 'tous les 3 mois')
  assert.equal(libelleFrequence(10), 'tous les 10 jours')
})

test('refus de la base traduits (double réalisation, protocole arrêté, conflit)', () => {
  assert.match(messageErreurActe({ code: '40001' }, 'x'), /autre écran/)
  assert.match(messageErreurActe({ message: 'Ce protocole est arrêté : reprenez-le' }, 'x'), /reprenez/)
  assert.match(messageErreurActe({ code: '23505' }, 'x'), /autre écran/)
  assert.equal(messageErreurActe(null, 'défaut'), 'défaut')
})

// ── Journal ─────────────────────────────────────────────────────────────────

test('journal : les nouvelles entités ont un libellé et un filtre', () => {
  for (const e of ['produit_acte', 'protocole', 'seance']) {
    assert.notEqual(libelleEntite(e), e)
    assert.ok(critereDuFiltre('plans').entites.includes(e))
  }
  for (const c of ['type_acte', 'compte_rendu', 'lot', 'peremption', 'motif_arret', 'date_prevue']) assert.notEqual(libelleChamp(c), c)
})

// ── Migration et branchements ───────────────────────────────────────────────

test('migration v116 : additive, droits resserrés, actes dermato non supprimables', () => {
  const sql = lire('supabase/migration_v116_actes_protocoles_dermato.sql')
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
  assert.doesNotMatch(code, /drop\s+table|drop\s+column|delete\s+from|^\s*truncate\b/im)
  for (const t of ['acte_produits', 'protocoles_dermato', 'seances_protocole']) {
    assert.match(code, new RegExp(`revoke all on public\\.${t} from anon`), `${t} : anon non révoqué`)
    assert.match(code, new RegExp(`alter table public\\.${t} enable row level security`), `${t} : RLS`)
  }
  assert.match(code, /type_acte is null\s+and doctor_id in/, 'la suppression ne vise que les actes non dermatologiques')
  assert.match(code, /errcode = '40001'/, 'double réalisation refusée')
  assert.doesNotMatch(code, /first_name|last_name/, 'aucun nom de patient dans les motifs de stock')
})

test('branchements : onglets dermato seulement, export et effacement complétés', () => {
  const dossier = lire('components/dashboard/PatientDossier.tsx')
  assert.match(dossier, /\{onglet === 'actes' && estDermato &&/)
  assert.match(dossier, /\{onglet === 'protocoles' && estDermato &&/)
  const data = lire('app/api/patient/data/route.ts')
  for (const t of ['acte_produits', 'protocoles_dermato', 'seances_protocole']) assert.ok(data.includes(`'${t}'`))
  const ordre = ['acte_produits', 'seances_protocole', 'protocoles_dermato', 'actes_patient'].map((t) => data.indexOf(`      '${t}',`))
  assert.ok(ordre.every((i) => i > 0) && ordre.every((i, k) => k === 0 || i > ordre[k - 1]), 'effacement : protocoles avant actes')
  const photos = lire('components/dermato/PhotosDermato.tsx')
  assert.match(photos, /\.\.\.\(acteId \? \{ acte_id: acteId \} : \{\}\)/, 'acte_id envoyé seulement depuis un acte')
})
