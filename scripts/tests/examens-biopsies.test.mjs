// Phase 7 dermatologie : biopsies et examens.
// Données entièrement fictives (aucun patient réel, aucun laboratoire réel).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TYPES_EXAMEN, TYPES_LABO, libelleTypeExamen, estTypeExamen, typeLaboPour, categorieDocument, lireExamen,
  etapeExamen, alertesExamen, nombreAlertes, joursDeRetard, rangerTableau, COLONNES_TABLEAU,
  ajouterJoursDate, dateRetourProposee, saisieExamenVide, problemesExamen, ligneExamen, examenDepuisBiopsie,
  problemesLecture, champsLecture, ligneRappelSuivi, messageErreurExamen,
} from './examens-dermato.js'
import { libelleChamp } from './journal-medical.js'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (p) => readFileSync(join(racine, p), 'utf8')
const SQL = 'supabase/migration_v117_examens_biopsies_dermato.sql'
const JOUR = '2026-12-08'

const examen = (p = {}) => lireExamen({
  id: 'e1', patient_id: 'p1', branche: 'dermato', type_resultat: 'anatomopathologie', libelle: 'Biopsie — essai',
  statut: 'attendu', created_at: '2026-12-01T10:00:00Z', ...p,
})

// ── Types ───────────────────────────────────────────────────────────────────

test('types d’examen et de laboratoire : ceux de la base', () => {
  const sql = lire(SQL)
  for (const t of TYPES_EXAMEN) assert.ok(sql.includes(`'${t.valeur}'`), `type ${t.valeur} absent de la contrainte`)
  for (const t of TYPES_LABO) assert.ok(sql.includes(`'${t.valeur}'`), `type de labo ${t.valeur} absent`)
  assert.equal(estTypeExamen('anatomopathologie'), true)
  assert.equal(estTypeExamen('scanner'), false)
  assert.equal(libelleTypeExamen('microbiologie').length > 0, true)
  assert.equal(typeLaboPour('anatomopathologie'), 'anatomopathologie')
  assert.equal(categorieDocument('microbiologie'), 'biologie')
  assert.equal(categorieDocument('allergologie'), 'autre')
})

// ── Étapes et alertes ───────────────────────────────────────────────────────

test('l’étape se déduit des dates et du statut', () => {
  assert.equal(etapeExamen(examen()), 'prescrit')
  assert.equal(etapeExamen(examen({ preleve_le: '2026-12-02' })), 'preleve')
  assert.equal(etapeExamen(examen({ preleve_le: '2026-12-02', envoye_le: '2026-12-03' })), 'envoye')
  assert.equal(etapeExamen(examen({ statut: 'recu' })), 'recu')
  assert.equal(etapeExamen(examen({ statut: 'suivi_requis' })), 'suivi')
  assert.equal(etapeExamen(examen({ statut: 'suivi_requis', suivi_fait_le: '2026-12-08T09:00:00Z' })), 'lu')
  assert.equal(etapeExamen(examen({ statut: 'examine' })), 'lu')
  assert.equal(etapeExamen(examen({ statut: 'annule' })), 'annule')
})

test('alertes : retard, reçu non lu, suivi non fait — rien de stocké', () => {
  assert.deepEqual(alertesExamen(examen({ attendu_le: '2026-12-07' }), JOUR), ['retard'])
  assert.deepEqual(alertesExamen(examen({ attendu_le: JOUR }), JOUR), [], 'le jour même n’est pas un retard')
  assert.equal(joursDeRetard(examen({ attendu_le: '2026-12-01' }), JOUR), 7)
  assert.deepEqual(alertesExamen(examen({ statut: 'recu' }), JOUR), ['non_lu'])
  assert.deepEqual(alertesExamen(examen({ statut: 'suivi_requis' }), JOUR), ['suivi'])
  assert.deepEqual(alertesExamen(examen({ statut: 'examine' }), JOUR), [])
  assert.deepEqual(alertesExamen(examen({ statut: 'annule', attendu_le: '2026-11-01' }), JOUR), [])
  assert.equal(nombreAlertes([examen({ statut: 'recu' }), examen({ statut: 'examine' }), examen({ attendu_le: '2026-12-01' })], JOUR), 2)
})

test('tableau de bord : cinq colonnes, alertes en tête, annulés absents', () => {
  assert.deepEqual(COLONNES_TABLEAU.map((c) => c.cle), ['prescrits', 'preleves', 'attendus', 'recus', 'consultes'])
  const r = rangerTableau([
    examen({ id: 'a', preleve_le: '2026-12-01', envoye_le: '2026-12-02', attendu_le: '2026-12-20' }),
    examen({ id: 'b', preleve_le: '2026-12-01', envoye_le: '2026-12-02', attendu_le: '2026-12-05' }),
    examen({ id: 'c', statut: 'annule' }),
    examen({ id: 'd', statut: 'examine', examine_le: '2026-12-01T10:00:00Z' }),
    examen({ id: 'e', statut: 'examine', examine_le: '2026-12-06T10:00:00Z' }),
    examen({ id: 'f', statut: 'recu' }),
  ], JOUR)
  assert.deepEqual(r.attendus.map((e) => e.id), ['b', 'a'], 'le retard en tête')
  assert.deepEqual(r.consultes.map((e) => e.id), ['e', 'd'], 'la lecture la plus récente en tête')
  assert.deepEqual(r.recus.map((e) => e.id), ['f'])
  assert.equal(Object.values(r).flat().some((e) => e.id === 'c'), false)
})

// ── Dates ───────────────────────────────────────────────────────────────────

test('date de retour : délai du laboratoire, rien s’il est inconnu', () => {
  assert.equal(ajouterJoursDate('2026-12-28', 7), '2027-01-04')
  assert.equal(dateRetourProposee('2026-12-08', 10), '2026-12-18')
  assert.equal(dateRetourProposee('2026-12-08', null), null)
  assert.equal(dateRetourProposee(null, 10), null)
})

// ── Saisie ──────────────────────────────────────────────────────────────────

test('un examen incomplet ou incohérent est refusé avant la base', () => {
  const s = saisieExamenVide(JOUR)
  assert.equal(s.prescrit_le, JOUR)
  assert.ok(problemesExamen(s).length >= 2, 'type et intitulé manquants')
  const ok = { ...s, type_resultat: 'biologie', libelle: 'Bilan — essai' }
  assert.deepEqual(problemesExamen(ok), [])
  assert.ok(problemesExamen({ ...ok, preleve_le: '2026-12-01' }).some((p) => /précéder la prescription/.test(p)))
  assert.ok(problemesExamen({ ...ok, envoye_le: '2026-12-09' }).some((p) => /prélèvement avant/.test(p)))
  assert.ok(problemesExamen({ ...ok, preleve_le: '2026-12-09', envoye_le: '2026-12-08' }).some((p) => /précéder le prélèvement/.test(p)))
})

test('la ligne écrite : branche dermato, jamais de statut', () => {
  const l = ligneExamen({ ...saisieExamenVide(JOUR), type_resultat: 'imagerie', libelle: ' Écho — essai ' }, 'd1', 'p1')
  assert.equal(l.branche, 'dermato')
  assert.equal(l.libelle, 'Écho — essai')
  assert.equal('statut' in l, false)
  assert.equal(l.lesion_id, null)
})

test('biopsie → examen d’anatomopathologie prescrit et prélevé le jour de l’acte', () => {
  const e = examenDepuisBiopsie({ id: 'a1', libelle: 'Biopsie au punch', date_acte: '2026-12-05', lesion_id: 'l1', indication: null, localisation: 'dos' }, 'd1', 'p1')
  assert.equal(e.type_resultat, 'anatomopathologie')
  assert.equal(e.statut, 'attendu')
  assert.equal(e.branche, 'dermato')
  assert.equal(e.prescrit_le, '2026-12-05')
  assert.equal(e.preleve_le, '2026-12-05')
  assert.equal(e.acte_id, 'a1')
  assert.equal(e.lesion_id, 'l1')
  assert.match(String(e.indication), /dos/)
})

// ── Lecture ─────────────────────────────────────────────────────────────────

test('lecture : conclusion obligatoire, suivi → reste signalé, rappel cohérent', () => {
  assert.ok(problemesLecture({ conclusion: '', decision: '', suivi: '', rappelLe: '' }, JOUR).length > 0)
  assert.deepEqual(problemesLecture({ conclusion: 'Lu.', decision: '', suivi: '', rappelLe: '' }, JOUR), [])
  assert.ok(problemesLecture({ conclusion: 'Lu.', decision: '', suivi: '', rappelLe: '2026-12-20' }, JOUR).some((p) => /suivi/.test(p)))
  assert.ok(problemesLecture({ conclusion: 'Lu.', decision: '', suivi: 'Contrôle', rappelLe: '2026-12-01' }, JOUR).length > 0)
  assert.equal(champsLecture({ conclusion: 'Lu.', decision: '', suivi: '', rappelLe: '' }).statut, 'examine')
  assert.equal(champsLecture({ conclusion: 'Lu.', decision: '', suivi: 'Contrôle à 3 mois', rappelLe: '' }).statut, 'suivi_requis')
  const r = ligneRappelSuivi({ id: 'e1', libelle: 'Biopsie — essai' }, 'Contrôle', '2027-03-08', 'd1', 'p1')
  assert.equal(r.source_type, 'resultat')
  assert.equal(r.source_id, 'e1')
  assert.equal(r.status, 'pending')
})

test('les refus de la base deviennent des phrases lisibles', () => {
  const sql = lire(SQL)
  for (const m of ['a été lu', 'ne revient pas', 'Seul un examen en attente', 'appartient pas']) assert.ok(sql.includes(m), m)
  assert.match(messageErreurExamen({ message: 'Ce résultat a été lu : il ne se modifie plus.' }, 'x'), /ne se modifie plus/)
  assert.equal(messageErreurExamen({ message: 'autre chose' }, 'défaut'), 'défaut')
})

// ── Migration ───────────────────────────────────────────────────────────────

test('migration v117 : additive, sans effacement de données', () => {
  const sql = lire(SQL).replace(/--.*$/gm, '')
  assert.doesNotMatch(sql, /\bdrop\s+table\b/i)
  assert.doesNotMatch(sql, /\bdrop\s+column\b/i)
  assert.doesNotMatch(sql, /\bdelete\s+from\b/i)
  assert.doesNotMatch(sql, /\btruncate\b/i)
  assert.match(sql, /add column if not exists type_labo/)
  // Les examens dermatologiques ne s'effacent pas : la règle de suppression ne vise que les autres.
  assert.match(sql, /branche is null\s+and\s+doctor_id in/)
  assert.match(sql, /security definer/i)
  assert.match(sql, /fusion_en_cours/)
})

// ── Câblage ─────────────────────────────────────────────────────────────────

test('câblage : réservé à la dermatologie et au forfait Cabinet complet', () => {
  const page = lire('app/(dashboard)/dermato/examens/page.tsx')
  assert.match(page, /isDermatoDoctor/)
  assert.match(page, /canAccess\(doctor\.plan, 'records'\)/)
  const menu = lire('components/dashboard/Sidebar.tsx')
  assert.match(menu, /'\/dermato\/examens'.*branche: 'dermato'/)
  assert.match(menu, /\['\/factures', '\/gastro\/suivis', '\/dermato\/examens'/)
  const dossier = lire('components/dashboard/PatientDossier.tsx')
  assert.match(dossier, /onglet === 'examens' && estDermato/)
  assert.match(dossier, /ONGLETS_DIRECTS[^\n]*'examens'/)
  const actes = lire('components/dermato/ActesDermato.tsx')
  assert.match(actes, /type_acte === 'biopsie' && examenAnapath/)
  assert.ok(!existsSync(join(racine, 'app/dermato/examens')), 'pas de seconde page hors du tableau de bord')
  // L'écran gastro des résultats n'est pas touché par la phase 7.
  assert.doesNotMatch(lire('app/gastro/suivis/SuivisClient.tsx'), /branche/)
})

test('export et journal : les examens dermatologiques suivent', () => {
  const exp = lire('app/api/patient/data/route.ts')
  assert.match(exp, /biopsies_et_examens/)
  // Depuis le 9 déc. 2026 l'export rend TOUS les résultats ; l'ancienne clé garde la dermatologie seule.
  assert.match(exp, /biopsies_et_examens: resultats\.filter\(\(r: any\) => r\.branche === 'dermato'\)/)
  assert.match(exp, /resultats_d_examens: resultats/)
  assert.equal(libelleChamp('preleve_le'), 'Prélevé le')
  assert.equal(libelleChamp('conclusion_medecin'), 'Lecture du médecin')
})
