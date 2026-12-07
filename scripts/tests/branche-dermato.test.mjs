// Phase 1 du chantier dermatologie : ouverture de la branche.
import test from 'node:test'
import assert from 'node:assert/strict'
import { brancheDeveloppee } from './plan.js'
import { isDermatoDoctor, isGastroDoctor, specialitesDu } from '../types/index.js'
import { aDesModeles, categoriesModeles } from './ordonnance.js'
import { categoriesStock, CATEGORIES_STOCK_DENTAIRE } from './stock.js'
import { CATEGORIES_MODELE_DERMATO, CATEGORIES_STOCK_DERMATO } from './dermato.js'
import { CATEGORIES_MODELE_DENTAIRE } from './dentaire.js'
import { CATEGORIES_MODELE } from './gastro.js'

test('le dermatologue est reconnu sous ses différents libellés', () => {
  for (const s of ['Dermatologue', 'Dermatologie', 'dermato-vénérologue', 'DERMATOLOGUE']) assert.equal(isDermatoDoctor([s]), true, s)
  for (const s of ['Médecin généraliste', 'Gastro-entérologue', 'Dentiste', 'Médecin esthétique', null, undefined]) assert.equal(isDermatoDoctor([s]), false, String(s))
})

test('la branche dermatologie est développée (Cabinet complet possible), les autres inchangées', () => {
  assert.equal(brancheDeveloppee(['Dermatologue']), true)
  assert.equal(brancheDeveloppee(['Cardiologue', 'Dermatologue']), true)
  // Inchangé pour les autres branches.
  for (const s of ['Médecin généraliste', 'Pédiatre', 'Dentiste', 'Gastro-entérologue']) assert.equal(brancheDeveloppee([s]), true, s)
  for (const s of ['Cardiologue', 'Psychologue', 'Chirurgien général', 'Médecin esthétique']) assert.equal(brancheDeveloppee([s]), false, s)
  // Le piège du tableau vide (v83) : la spécialité unique sert de repli.
  assert.equal(brancheDeveloppee(specialitesDu({ specialty: 'Dermatologue', specialties: [] })), true)
})

test('modèles d’ordonnance : le dermatologue a les siens, les autres branches gardent les leurs', () => {
  assert.equal(aDesModeles(['Dermatologue']), true)
  assert.deepEqual(categoriesModeles(['Dermatologue']), CATEGORIES_MODELE_DERMATO)
  assert.deepEqual(categoriesModeles(['Dentiste']), CATEGORIES_MODELE_DENTAIRE)
  assert.deepEqual(categoriesModeles(['Gastro-entérologue']), CATEGORIES_MODELE)
  assert.equal(aDesModeles(['Médecin généraliste']), false)
  // Plusieurs spécialités : l’interface dermatologique l’emporte (choix du 7 déc. 2026).
  assert.deepEqual(categoriesModeles(['Gastro-entérologue', 'Dermatologue']), CATEGORIES_MODELE_DERMATO)
  assert.equal(isGastroDoctor(['Gastro-entérologue', 'Dermatologue']), true)
})

test('stock : catégories dermatologiques, dentaire et commun inchangés', () => {
  assert.deepEqual(categoriesStock(false, true), CATEGORIES_STOCK_DERMATO)
  assert.deepEqual(categoriesStock(true), CATEGORIES_STOCK_DENTAIRE)
  assert.deepEqual(categoriesStock(false), ['Consommables', 'Hygiène et stérilisation', 'Pharmacie et urgence', 'Administratif'])
})
