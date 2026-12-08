// Phase 5 dermatologie : scores validés, codage CIM-11, recherche de
// médicaments, plans de surveillance. Données entièrement fictives.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  calculerScore, scoreDepuis, scoresDepuis, phraseScore, serieDeScores,
  reponsePasi, variationDepuisDebut, SCORES,
} from './scores-dermato.js'
import {
  entreesDe, rechercherCim, MOTIF_CODE_CIM11, diagnosticsDepuis,
  ajouterDiagnostic, definirPrincipal, retirerDiagnostic, mentionSource,
} from './cim11.js'
import { depuisBase, classeStatut, rechercherMedicaments, composerLigne, mentionStatut } from './medicaments.js'
import { rappelsDuPlan, motifRappel, problemesPlan, etapesDepuis, ajouterJours } from './surveillance.js'
import { TRAMES_DERMATO, SCORES_PAR_TRAME, compteRenduDermato } from './dermato.js'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (p) => readFileSync(join(racine, p), 'utf8')
const json = (p) => JSON.parse(lire(p))

// ── Scores ──────────────────────────────────────────────────────────────────

const pasi = (d) => ({ type: 'pasi', donnees: d })
const PASI_EXEMPLE = {
  tete_aire: 2, tete_e: 2, tete_i: 2, tete_d: 1,    // 0,1 × 5 × 2 = 1,0
  ms_aire: 3, ms_e: 3, ms_i: 2, ms_d: 2,            // 0,2 × 7 × 3 = 4,2
  tronc_aire: 4, tronc_e: 2, tronc_i: 2, tronc_d: 2, // 0,3 × 6 × 4 = 7,2
  mi_aire: 5, mi_e: 3, mi_i: 3, mi_d: 3,            // 0,4 × 9 × 5 = 18
}

test('PASI : formule de Fredriksson sur un exemple chiffré, maximum 72', () => {
  const c = calculerScore(pasi(PASI_EXEMPLE))
  assert.equal(c.complet, true)
  assert.equal(c.resultat.valeur, 30.4)
  assert.equal(c.resultat.texte, 'PASI 30,4 / 72')
  assert.equal(c.resultat.classe, undefined, 'aucune classe inventée pour le PASI')
  const max = {}
  for (const r of ['tete', 'ms', 'tronc', 'mi']) Object.assign(max, { [`${r}_aire`]: 6, [`${r}_e`]: 4, [`${r}_i`]: 4, [`${r}_d`]: 4 })
  assert.equal(calculerScore(pasi(max)).resultat.valeur, 72)
})

test('score incomplet : aucune valeur, jamais de case vide comptée 0', () => {
  const { mi_d, ...incomplet } = PASI_EXEMPLE
  const c = calculerScore(pasi(incomplet))
  assert.equal(c.complet, false)
  assert.equal(c.manquants.length, 1)
  assert.match(c.manquants[0], /Membres inférieurs — Desquamation/)
  assert.equal(phraseScore(pasi(incomplet)), null, 'un score incomplet ne va pas au compte rendu')
})

test('valeurs hors échelle ou hors pas : écartées, jamais ramenées dans l’intervalle', () => {
  const s = scoreDepuis({ type: 'pasi', donnees: { ...PASI_EXEMPLE, tete_aire: 7, ms_e: 2.5, tronc_e: '2' } })
  assert.equal(s.donnees.tete_aire, undefined)
  assert.equal(s.donnees.ms_e, undefined)
  assert.equal(s.donnees.tronc_e, undefined)
  assert.equal(calculerScore(s).complet, false)
  const e = scoreDepuis({ type: 'easi', donnees: { tete_e: 0.5, ms_e: 1.5 } })
  assert.equal(e.donnees.tete_e, undefined, 'EASI : pas de demi-point 0,5')
  assert.equal(e.donnees.ms_e, 1.5)
  assert.equal(scoreDepuis({ type: 'inconnu', donnees: {} }), null)
  assert.deepEqual(scoresDepuis('pas une liste'), [])
})

const EASI_EXEMPLE = {
  tete_aire: 2, tete_e: 1, tete_p: 1, tete_x: 1, tete_l: 0,
  ms_aire: 3, ms_e: 2, ms_p: 1.5, ms_x: 1, ms_l: 1,
  tronc_aire: 1, tronc_e: 1, tronc_p: 1, tronc_x: 0, tronc_l: 0,
  mi_aire: 0, mi_e: 0, mi_p: 0, mi_x: 0, mi_l: 0,
}

test('EASI : poids selon l’âge (Hanifin 2001), classes de Leshem 2015', () => {
  assert.equal(calculerScore({ type: 'easi', donnees: EASI_EXEMPLE }).complet, false, 'l’âge est requis')
  const adulte = calculerScore({ type: 'easi', donnees: EASI_EXEMPLE, options: { age: 8 } })
  assert.equal(adulte.resultat.valeur, 4.5)  // 0,6 + 3,3 + 0,6 + 0
  assert.equal(adulte.resultat.classe, 'Léger (1,1–7)')
  const enfant = calculerScore({ type: 'easi', donnees: EASI_EXEMPLE, options: { age: 0 } })
  assert.equal(enfant.resultat.valeur, 5.1)  // 1,2 + 3,3 + 0,6 + 0
})

const SCORAD_AB = { etendue: 30, erytheme: 2, oedeme: 2, suintement: 1, excoriation: 1, lichenification: 1, secheresse: 1 }

test('SCORAD : A/5 + 7B/2 + C ; sans C, SCORAD objectif sur 83', () => {
  const obj = calculerScore({ type: 'scorad', donnees: SCORAD_AB })
  assert.equal(obj.resultat.valeur, 34)    // 6 + 28
  assert.equal(obj.resultat.max, 83)
  assert.equal(obj.resultat.texte, 'SCORAD objectif 34 / 83')
  assert.equal(obj.resultat.classe, 'Modéré (15–40)')
  const complet = calculerScore({ type: 'scorad', donnees: { ...SCORAD_AB, prurit: 6, sommeil: 4 } })
  assert.equal(complet.resultat.valeur, 44)
  assert.equal(complet.resultat.max, 103)
  assert.equal(complet.resultat.classe, 'Modéré (25–50)')
  assert.equal(complet.resultat.objectif, 34)
  const unSeul = calculerScore({ type: 'scorad', donnees: { ...SCORAD_AB, prurit: 6 } })
  assert.equal(unSeul.resultat.max, 83, 'un seul symptôme sur deux : pas de SCORAD complet')
})

test('SALT, DLQI (total saisi), GEA, surface', () => {
  const salt = calculerScore({ type: 'salt', donnees: { vertex: 50, droit: 20, gauche: 30, arriere: 10 } })
  assert.equal(salt.resultat.valeur, 31.4)  // 20 + 3,6 + 5,4 + 2,4
  assert.equal(salt.resultat.classe, 'S2 · 25–49 %')
  const dlqi = calculerScore({ type: 'dlqi', donnees: { total: 12 } })
  assert.equal(dlqi.resultat.classe, 'Effet très important (11–20)')
  assert.equal(scoreDepuis({ type: 'dlqi', donnees: { total: 31 } }).donnees.total, undefined)
  const gea = calculerScore({ type: 'gea', donnees: { grade: 3, nodules: 1 } })
  assert.equal(gea.resultat.valeur, 3)
  assert.equal(gea.resultat.complement, '1 nodules')
  assert.equal(calculerScore({ type: 'bsa', donnees: { pourcentage: 12.5 } }).resultat.texte, 'Surface atteinte 12,5 % / 100 %')
})

test('DLQI : le questionnaire n’est pas reproduit, seul le total est saisi', () => {
  const def = SCORES.find((s) => s.type === 'dlqi')
  assert.deepEqual(def.champs.map((c) => c.cle), ['total'])
  assert.match(def.reference, /Finlay/)
  for (const s of SCORES) assert.ok(s.reference.length > 20, `${s.nom} : référence citée`)
})

test('évolution : séries SCORAD complète et objective jamais mélangées ; réponse PASI', () => {
  const consultations = [
    { id: 'a', date_consultation: '2027-01-01', scores: [{ type: 'scorad', donnees: { ...SCORAD_AB, prurit: 6, sommeil: 4 } }] },
    { id: 'b', date_consultation: '2027-02-01', scores: [{ type: 'scorad', donnees: SCORAD_AB }] },
  ]
  assert.deepEqual(serieDeScores(consultations, 'scorad').map((p) => p.valeur), [44])
  assert.deepEqual(serieDeScores(consultations, 'scorad', 'objectif').map((p) => p.valeur), [34, 34])
  const points = [{ date: '2027-03-01', valeur: 2.5 }, { date: '2027-01-01', valeur: 20 }]
  assert.equal(variationDepuisDebut(points), -87.5)
  assert.equal(reponsePasi(points), 'PASI 75')
  assert.equal(reponsePasi([{ date: '2027-01-01', valeur: 20 }, { date: '2027-02-01', valeur: 12 }]), null)
  assert.equal(reponsePasi([{ date: '2027-01-01', valeur: 0 }, { date: '2027-02-01', valeur: 0 }]), null)
})

test('compte rendu : scores complets et diagnostic codé, incomplets absents', () => {
  const blocs = compteRenduDermato({
    scores: [pasi(PASI_EXEMPLE), pasi({ tete_aire: 1 })],
    diagnostics_cim: [{ code: 'EA90', libelle: 'Psoriasis', role: 'principal', systeme: 'CIM-11', version: '2026-01' }],
  })
  const texte = blocs.map((b) => b.texte).join('\n')
  assert.ok(texte.includes('PASI 30,4 / 72.'))
  assert.equal((texte.match(/PASI/g) || []).length, 1)
  assert.ok(texte.includes('EA90'))
})

// ── CIM-11 ──────────────────────────────────────────────────────────────────

const extrait = json('lib/data/cim11-dermato.json')
const entrees = entreesDe(extrait)

test('extrait CIM-11 : source, licence, tous les codes au bon format', () => {
  assert.equal(extrait.licence, 'CC BY-ND 3.0 IGO')
  assert.ok(entrees.length > 1000)
  for (const e of entrees) assert.match(e.code, MOTIF_CODE_CIM11)
  assert.equal(new Set(entrees.map((e) => e.code)).size, entrees.length, 'pas de doublon')
  assert.match(mentionSource(extrait), /Organisation mondiale de la Santé/)
  const codes = new Map(entrees.map((e) => [e.code, e.titre]))
  for (const c of ['ED80', 'EA90', 'EA80', 'ED90', 'ED70.2', '1E80', '1F28', 'EB00', '2C30', '2C32', 'ED60.1', '1B72'])
    assert.ok(codes.has(c), `code ${c} présent`)
})

test('recherche CIM : code exact, préfixe de code, mots sans accents', () => {
  assert.equal(rechercherCim(entrees, 'ea90')[0].code, 'EA90')
  assert.ok(rechercherCim(entrees, 'ED70').every((e) => e.code.startsWith('ED70')))
  assert.ok(rechercherCim(entrees, 'rosacee').some((e) => e.code === 'ED90.0'))
  assert.ok(rechercherCim(entrees, 'melasma').some((e) => e.code === 'ED60.1'))
  assert.ok(rechercherCim(entrees, 'pelade', 5).length <= 5)
})

test('diagnostics : un seul principal, doublons refusés, codes invalides retirés', () => {
  let l = ajouterDiagnostic([], { code: 'EA90', libelle: 'Psoriasis' })
  assert.equal(l[0].role, 'principal')
  l = ajouterDiagnostic(l, { code: 'EA90', libelle: 'Psoriasis' })
  assert.equal(l.length, 1)
  l = ajouterDiagnostic(l, { code: null, libelle: 'Prurit isolé' })
  assert.equal(l[1].role, 'secondaire')
  l = definirPrincipal(l, 1)
  assert.deepEqual(l.map((x) => x.role), ['secondaire', 'principal'])
  l = retirerDiagnostic(l, 1)
  assert.equal(l[0].role, 'principal', 'le suivant devient principal')
  const relu = diagnosticsDepuis([
    { code: 'EA90', libelle: 'A', role: 'principal' },
    { code: 'ea90 ; drop', libelle: 'B', role: 'principal' },
    { code: 'ED80', libelle: '' },
  ])
  assert.equal(relu.length, 2)
  assert.equal(relu[1].code, null)
  assert.equal(relu[1].role, 'secondaire')
})

// ── Médicaments ─────────────────────────────────────────────────────────────

const baseBrute = json('lib/data/medicaments-maroc.json')
const base = depuisBase(baseBrute)

test('statuts : commercialisé, restreint, non commercialisé, retiré, inconnu', () => {
  assert.equal(classeStatut('Commercialisé'), 'commercialise')
  assert.equal(classeStatut('Commercialisé AO'), 'restreint')
  assert.equal(classeStatut('Retiré du Marché'), 'retire')
  assert.equal(classeStatut('Suspendu'), 'retire')
  assert.equal(classeStatut('Non Commercialisé'), 'non_commercialise')
  assert.equal(classeStatut(''), 'inconnu')
  assert.match(mentionStatut({ statut: 'Commercialisé', sources: ['cabdivin'] }, '2026-12-08'), /08\/12\/2026/)
})

test('base réelle : chaque ligne a une source et une date de relevé', () => {
  assert.ok(base.length > 10000)
  assert.match(baseBrute.collecte_le, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(base.every((m) => m.sources.length > 0 && m.nom))
})

test('recherche de médicaments : retirés exclus par défaut, tous les mots requis', () => {
  const r = rechercherMedicaments(base, 'isotretinoine', { champ: 'dci' })
  assert.ok(r.length > 0)
  assert.ok(r.every((m) => !['retire', 'non_commercialise'].includes(classeStatut(m.statut))))
  const tous = rechercherMedicaments(base, 'isotretinoine', { champ: 'dci', tous: true, limite: 100 })
  assert.ok(tous.some((m) => classeStatut(m.statut) === 'retire'))
  assert.deepEqual(rechercherMedicaments(base, 'a'), [], 'au moins 2 caractères')
  assert.ok(rechercherMedicaments(base, 'betamethasone creme', { limite: 500 }).length <= 100)
  assert.deepEqual(rechercherMedicaments(base, 'zzzz inexistant'), [])
})

test('ligne d’ordonnance : composée de ce que le médecin a saisi, rien d’ajouté', () => {
  assert.equal(
    composerLigne({ medicament: 'PRODUIT TEST 0,05 %', forme: 'Crème', posologie: 'une couche mince', frequence: '2 fois par jour', instructions: 'sur les lésions', duree: '14', uniteDuree: 'jours', quantite: '2', uniteQuantite: 'tube' }),
    'PRODUIT TEST 0,05 %, crème — Appliquer une couche mince 2 fois par jour, sur les lésions, pendant 14 jours. Quantité : 2 tubes.',
  )
  assert.equal(composerLigne({ medicament: 'PRODUIT TEST' }), 'PRODUIT TEST')
  assert.equal(composerLigne({ medicament: '  ' }), '')
})

test('recherche de médicaments : route réservée aux médecins, outil réservé aux dermatologues', () => {
  const route = lire('app/api/medicaments/route.ts')
  assert.match(route, /auth\.getUser\(\)/)
  assert.match(route, /status: 403/)
  assert.ok(!route.includes('getPublicUrl'))
  assert.match(lire('app/ordonnance/[id]/OrdonnanceEditor.tsx'), /\{rechercheMedicaments && <RechercheMedicament/)
  for (const p of ['app/ordonnance/[id]/page.tsx', 'app/ordonnance/patient/[patientId]/page.tsx', 'app/ordonnance/p/[id]/page.tsx'])
    assert.match(lire(p), /rechercheMedicaments=\{isDermatoDoctor\(specialites\)\}/, p)
})

// ── Surveillance ────────────────────────────────────────────────────────────

test('plan de surveillance : étapes regroupées par date, étapes passées non programmées', () => {
  const etapes = [
    { intitule: 'Revoir', delai_jours: 90 },
    { intitule: 'Contrôle', delai_jours: 0 },
    { intitule: 'Bilan', delai_jours: 30 },
    { intitule: 'Photo', delai_jours: 30 },
  ]
  const { prevus, passees } = rappelsDuPlan(etapes, '2027-01-01', '2027-01-10')
  assert.deepEqual(passees.map((e) => e.intitule), ['Contrôle'])
  assert.deepEqual(prevus, [
    { due_date: '2027-01-31', etapes: ['Bilan', 'Photo'] },
    { due_date: '2027-04-01', etapes: ['Revoir'] },
  ])
  assert.equal(motifRappel({ nom: 'Plan test' }, prevus[0]), 'Surveillance — Plan test : Bilan ; Photo')
  assert.equal(ajouterJours('2028-02-28', 1), '2028-02-29')
})

test('plan de surveillance : validation et relecture', () => {
  assert.deepEqual(problemesPlan('Plan', [{ intitule: 'A', delai_jours: 7 }]), [])
  assert.ok(problemesPlan('', []).length >= 2)
  assert.ok(problemesPlan('Plan', [{ intitule: 'A', delai_jours: 1.5 }]).length === 1)
  assert.ok(problemesPlan('Plan', [{ intitule: 'A', delai_jours: 4000 }]).length === 1)
  assert.deepEqual(etapesDepuis('x'), [])
})

// ── Modèles de pathologies ──────────────────────────────────────────────────

test('14 pathologies couvertes par des trames ; des questions, jamais des réponses', () => {
  const cles = TRAMES_DERMATO.map((t) => t.cle)
  for (const c of ['acne', 'psoriasis', 'eczema', 'dermatite_atopique', 'rosacee', 'chute_cheveux', 'pelade',
    'pigmentation', 'naevus', 'verrues', 'mycose', 'urticaire', 'infection_cutanee', 'cancer_cutane'])
    assert.ok(cles.includes(c), c)
  for (const t of TRAMES_DERMATO) {
    for (const [cle, v] of Object.entries(t.champs)) {
      if (cle === 'motif') continue
      for (const ligne of v.split('\n')) assert.match(ligne, /:\s*$/, `${t.cle}.${cle} : « ${ligne} » doit être une question`)
    }
  }
  for (const [trame, scores] of Object.entries(SCORES_PAR_TRAME)) {
    assert.ok(cles.includes(trame), trame)
    for (const s of scores) assert.ok(SCORES.some((x) => x.type === s))
  }
})

// ── Migration v115 ──────────────────────────────────────────────────────────

test('migration v115 : additive, pas de droit de suppression, RLS active', () => {
  const sql = lire('supabase/migration_v115_pathologies_scores_surveillance.sql')
  const actif = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
  assert.ok(!/drop\s+table|drop\s+column|delete\s+from|^\s*truncate\b/im.test(actif), 'rien de destructif hors commentaires')
  assert.match(actif, /revoke all on public\.plans_surveillance from anon/)
  assert.match(actif, /revoke delete, truncate, references, trigger on public\.plans_surveillance from authenticated/)
  assert.match(actif, /grant select, insert, update on public\.plans_surveillance to authenticated/)
  assert.ok(!/grant[^;]*delete[^;]*to authenticated/i.test(actif))
  assert.match(actif, /enable row level security/i)
  assert.match(actif, /'surveillance'/)
})
