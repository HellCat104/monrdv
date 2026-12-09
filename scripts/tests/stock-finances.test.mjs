// Phase 8 dermatologie : stock par lots, coûts, rentabilité.
// Données entièrement fictives (aucun patient réel, aucun produit réel).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { horsLot, lotsTries, prochainLot, lireSaisieLot, motifExceptionValide, CODE_STOCK_INSUFFISANT } from './stock.js'
import { lireProduit, coutProduits, coutActe } from './actes-dermato.js'
import {
  jourMarocDe, factureDuRdv, jourEncaissement, sortieDejaDansUnActe, prixRetenu, syntheseArgent,
  coutConsommables, rentabiliteActes, moisPrecedents, finDeMois, serieMensuelle,
} from './finances-dermato.js'
import { libelleChamp } from './journal-medical.js'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (p) => readFileSync(join(racine, p), 'utf8')
const SQL = 'supabase/migration_v118_stock_lots_finances_dermato.sql'

// ── Lots ────────────────────────────────────────────────────────────────────

test('hors lot : ce que les lots ne couvrent pas (positif, nul, négatif)', () => {
  const lots = [{ quantite: 3 }, { quantite: 2.5 }]
  assert.equal(horsLot({ quantite: 7 }, lots), 1.5)
  assert.equal(horsLot({ quantite: 5.5 }, lots), 0)
  assert.equal(horsLot({ quantite: 4 }, lots), -1.5)
  assert.equal(horsLot({ quantite: 2 }, []), 2)
})

test('ordre de sortie : péremption la plus proche, sans date en dernier, lots vides à la fin', () => {
  const lots = [
    { numero: 'SANS-DATE', quantite: 1, peremption: null, recu_le: '2026-10-01' },
    { numero: 'MARS', quantite: 4, peremption: '2027-03-01', recu_le: '2026-11-01' },
    { numero: 'VIDE', quantite: 0, peremption: '2026-12-01', recu_le: '2026-09-01' },
    { numero: 'JANV', quantite: 2, peremption: '2027-01-15', recu_le: '2026-11-20' },
  ]
  assert.deepEqual(lotsTries(lots).map((l) => l.numero), ['JANV', 'MARS', 'SANS-DATE', 'VIDE'])
  assert.equal(prochainLot(lots).numero, 'JANV')
  assert.equal(prochainLot([{ quantite: 0, peremption: null, recu_le: null }]), null)
})

test('réception d’un lot : numéro et quantité obligatoires, prix et date lisibles', () => {
  const ok = lireSaisieLot({ numero: ' L-24 ', peremption: '2027-06-30', quantite: '2,5', prix: '120,5', fournisseur: ' Dépositaire fictif ' })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.lot, { numero: 'L-24', peremption: '2027-06-30', quantite: 2.5, prix: 120.5, fournisseur: 'Dépositaire fictif' })
  const ko = lireSaisieLot({ numero: '', peremption: '30/06/2027', quantite: '0', prix: '-3', fournisseur: '' })
  assert.equal(ko.ok, false)
  assert.equal(ko.problemes.length, 4)
  assert.equal(lireSaisieLot({ numero: 'L', peremption: '', quantite: '1', prix: '', fournisseur: '' }).lot.prix, null)
})

test('motif d’une sortie sous zéro : trois caractères au moins', () => {
  assert.equal(motifExceptionValide('  ab '), false)
  assert.equal(motifExceptionValide('Livraison non saisie'), true)
  assert.equal(CODE_STOCK_INSUFFISANT, 'MRSTK')
})

// ── Coût d'un acte ──────────────────────────────────────────────────────────

test('produit d’un acte : lot du stock et coût figé lus', () => {
  const p = lireProduit({ id: 'l1', acte_id: 'a', article_id: 'art', nom: 'Produit fictif', quantite: '2', sortie_stock: true, stock_lot_id: 'lot1', cout_unitaire: '40' })
  assert.equal(p.stock_lot_id, 'lot1')
  assert.equal(p.cout_unitaire, 40)
  assert.equal(lireProduit({ id: 'l2', acte_id: 'a', nom: 'x', quantite: 1 }).cout_unitaire, null)
})

test('coût des produits : le prix figé passe avant le prix actuel de l’article', () => {
  const fige = lireProduit({ id: 'l1', acte_id: 'a', article_id: 'art', nom: 'x', quantite: '2', sortie_stock: true, cout_unitaire: 40 })
  const ancien = lireProduit({ id: 'l2', acte_id: 'a', article_id: 'art', nom: 'x', quantite: '1', sortie_stock: true })
  assert.equal(coutProduits([fige, ancien], { art: 100 }), 180) // 2 × 40 + 1 × 100
  assert.equal(coutProduits([fige], {}), 80)
})

test('coût d’un acte : produits + autres frais ; inconnu si rien n’est connu', () => {
  assert.deepEqual(coutActe(1500, 180, 200), { produits: 180, autres: 200, total: 380, marge: 1120 })
  assert.deepEqual(coutActe(300, null, 50), { produits: null, autres: 50, total: 50, marge: 250 })
  assert.equal(coutActe(300, null, null), null)
})

// ── Facturé et encaissé ─────────────────────────────────────────────────────

test('jour marocain d’un horodatage (passage d’année)', () => {
  assert.equal(jourMarocDe('2026-12-31T23:30:00Z'), '2027-01-01') // UTC+1 en hiver
  assert.equal(jourMarocDe('2026-12-31T22:30:00Z'), '2026-12-31')
})

test('facturé à la date du rendez-vous, encaissé à la date du paiement', () => {
  const rdvs = [
    { date: '2026-11-28', amount_due: 500, amount_paid: 500, paid_at: '2026-12-02T10:00:00Z' }, // payé le mois suivant
    { date: '2026-12-05', amount_due: 800, amount_paid: 300, paid_at: '2026-12-05T10:00:00Z' }, // partiel
    { date: '2026-12-10', amount_due: 400, amount_paid: null, paid_at: null },                  // différé
    { date: '2026-12-12', amount_due: null, amount_paid: 250, paid_at: null },                  // montant jamais fixé
  ]
  const dec = syntheseArgent(rdvs, [{ amount: 1000, paid_at: '2026-12-20T09:00:00Z' }], [{ amount: 100, created_at: '2026-12-21T09:00:00Z' }], '2026-12-01', '2026-12-31')
  assert.deepEqual(dec, { facture: 800 + 400 + 250 + 1000 - 100, avoirs: 100, encaisse: 500 + 300 + 250 + 1000, resteAEncaisser: 500 + 400, rdvAvecReste: 2 })
  const nov = syntheseArgent(rdvs, [], [], '2026-11-01', '2026-11-30')
  assert.equal(nov.facture, 500)
  assert.equal(nov.encaisse, 0) // encaissé en décembre : jamais confondu
  assert.equal(factureDuRdv({ amount_due: null, amount_paid: null }), 0)
  assert.equal(jourEncaissement({ date: '2026-12-12', paid_at: null }), '2026-12-12')
})

// ── Coût des consommables et rentabilité ───────────────────────────────────

const ACTES = [
  { id: 'a1', date_acte: '2026-12-03', type_acte: 'injection', categorie_acte: 'esthetique', prix: 2000, cout: 100, statut: 'realise' },
  { id: 'a2', date_acte: '2026-12-04', type_acte: 'cryotherapie', categorie_acte: 'medical', prix: 400, cout: null, statut: 'realise' },
  { id: 'a3', date_acte: '2026-12-05', type_acte: 'injection', categorie_acte: 'esthetique', prix: 1800, cout: null, statut: 'annule' },
  { id: 'a4', date_acte: '2026-11-20', type_acte: 'laser', categorie_acte: 'esthetique', prix: 900, cout: null, statut: 'realise' },
  { id: 'a5', date_acte: '2026-12-06', type_acte: 'cryotherapie', categorie_acte: 'medical', prix: 400, cout: null, statut: 'realise' },
]
const PRODUITS = [
  { acte_id: 'a1', article_id: 'inj', quantite: 1, cout_unitaire: 600, retire_le: null },
  { acte_id: 'a1', article_id: 'inj', quantite: 1, cout_unitaire: 600, retire_le: '2026-12-03T12:00:00Z' }, // retiré
  { acte_id: 'a2', article_id: 'azote', quantite: 2, cout_unitaire: null, retire_le: null },            // prix actuel 15
  { acte_id: 'a3', article_id: 'inj', quantite: 1, cout_unitaire: 600, retire_le: null },               // acte annulé
  { acte_id: 'a5', article_id: 'sansprix', quantite: 1, cout_unitaire: null, retire_le: null },         // prix inconnu
  { acte_id: 'a2', article_id: null, quantite: 1, cout_unitaire: null, retire_le: null },               // hors stock
]
const PRIX = { inj: 650, azote: 15, sansprix: null, gants: 40 }
const SORTIES = [
  { created_at: '2026-12-03T10:00:00Z', quantite: 1, cout_unitaire: 600, article_id: 'inj', motif: 'Acte du 03/12/2026 — Injection', acte_produit_id: 'p1' },
  { created_at: '2026-12-01T10:00:00Z', quantite: 2, cout_unitaire: 15, article_id: 'azote', motif: 'Acte du 01/12/2026 — Cryothérapie', acte_produit_id: null }, // avant v118
  { created_at: '2026-12-07T10:00:00Z', quantite: 1, cout_unitaire: null, article_id: 'gants', motif: 'Consultation', acte_produit_id: null },
  { created_at: '2026-12-08T10:00:00Z', quantite: 1, cout_unitaire: 5, article_id: 'gants', motif: 'Périmé jeté', acte_produit_id: null },
]

test('sorties déjà comptées dans un acte (reliées, ou motif d’avant la v118)', () => {
  assert.equal(sortieDejaDansUnActe(SORTIES[0]), true)
  assert.equal(sortieDejaDansUnActe(SORTIES[1]), true)
  assert.equal(sortieDejaDansUnActe(SORTIES[2]), false)
  assert.equal(prixRetenu(null, 'gants', PRIX), 40)
  assert.equal(prixRetenu(5, 'gants', PRIX), 5)
  assert.equal(prixRetenu(null, null, PRIX), null)
})

test('coût des consommables : actes de la période + autres sorties, sans double compte', () => {
  const c = coutConsommables(ACTES, PRODUITS, SORTIES, PRIX, '2026-12-01', '2026-12-31')
  assert.deepEqual(c, { actes: 600 + 30, autres: 40 + 5, total: 675, sansPrix: 1 })
})

test('rentabilité par type d’acte et par activité', () => {
  const r = rentabiliteActes(ACTES, PRODUITS, PRIX, '2026-12-01', '2026-12-31')
  assert.equal(r.total.nombre, 3) // annulé et hors période exclus
  const inj = r.parType.find((l) => l.cle === 'injection')
  assert.deepEqual([inj.nombre, inj.prix, inj.coutProduits, inj.autresFrais, inj.cout, inj.marge, inj.tauxMarge], [1, 2000, 600, 100, 700, 1300, 65])
  const cryo = r.parType.find((l) => l.cle === 'cryotherapie')
  assert.deepEqual([cryo.nombre, cryo.prix, cryo.coutProduits, cryo.marge, cryo.coutIncomplet], [2, 800, 30, 770, 1])
  assert.equal(r.parType[0].cle, 'injection') // trié par prix décroissant
  assert.deepEqual(r.parCategorie.map((l) => [l.cle, l.marge]), [['esthetique', 1300], ['medical', 770]])
  assert.equal(r.total.marge, 2070)
  assert.equal(rentabiliteActes([], [], {}, '2026-12-01', '2026-12-31').total.tauxMarge, null)
})

test('six mois : calendrier sans fuseau, passage d’année et année bissextile', () => {
  assert.deepEqual(moisPrecedents('2027-02', 6), ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'])
  assert.equal(finDeMois('2028-02'), '2028-02-29')
  assert.equal(finDeMois('2027-02'), '2027-02-28')
  const s = serieMensuelle({ rdvs: [], versements: [], avoirs: [], actes: ACTES, produits: PRODUITS, sorties: SORTIES, prixArticles: PRIX }, '2026-12', 6)
  assert.equal(s.length, 6)
  assert.equal(s[5].mois, '2026-12')
  assert.equal(s[5].consommables, 675)
})

// ── Migration et branchements ───────────────────────────────────────────────

test('v118 : additive, droits retirés à anon, anciennes signatures remplacées', () => {
  const sql = lire(SQL).replace(/^--.*$/gm, '')
  assert.ok(!/drop\s+table|drop\s+column|truncate|delete\s+from/i.test(sql))
  assert.ok(/revoke all on public\.stock_lots from anon, authenticated/.test(sql))
  assert.ok(/grant select, insert, update on public\.stock_lots to authenticated/.test(sql))
  assert.ok(/drop function if exists public\.stock_mouvement\(uuid, text, numeric, text\);/.test(sql))
  assert.ok(/drop function if exists public\.acte_ajouter_produit\(uuid, uuid, text, text, date, numeric, text\);/.test(sql))
  assert.ok(/errcode = 'MRSTK'/.test(sql))
  assert.ok(/~\* 'dermato'/.test(sql))
  assert.ok(/security invoker/.test(sql.match(/create or replace function public\.stock_mouvement[\s\S]*?\$\$;/)[0]))
})

test('journal : libellés français des nouveaux champs', () => {
  assert.equal(libelleChamp('cout'), 'Autres frais')
  assert.equal(libelleChamp('cout_unitaire'), 'Prix d’achat unitaire')
  assert.equal(libelleChamp('stock_lot_id'), 'Lot du stock')
})

test('réservé au dermatologue : lots, historique, onglet Rentabilité', () => {
  assert.ok(lire('app/(dashboard)/stock/StockClient.tsx').includes('const avecLots = dermato && lotsActifs'))
  assert.ok(lire('app/(dashboard)/stock/page.tsx').includes('dermato={dermato}'))
  assert.ok(lire('app/(dashboard)/statistiques/page.tsx').includes("...(dermato ? [{ id: 'rentabilite' as Tab"))
  const api = lire('app/api/dermato/rentabilite/route.ts')
  // Phase 10 : réservé au Cabinet complet (droit « records »), comme le reste de l'interface dermatologique.
  assert.ok(api.includes("canAccess(doctor.plan, 'records')") && api.includes('isDermatoDoctor(specialitesDu(doctor))'))
  assert.ok(lire('app/(dashboard)/statistiques/page.tsx').includes("setDermato(canAccess(doctor.plan, 'records') && isDermatoDoctor("))
  // Le comptoir ne force jamais une sortie sous zéro.
  assert.ok(!lire('app/api/cabinet/stock/[id]/mouvement/route.ts').includes('p_exception'))
})
