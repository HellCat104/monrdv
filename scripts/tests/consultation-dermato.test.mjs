// Phase 3 de la branche Dermatologie : la consultation dermatologique.
// Données entièrement fictives — aucune donnée médicale réelle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  RUBRIQUES_DERMATO, SECTIONS_CONSULTATION_DERMATO, COLONNES_V113, COLONNES_V115, rubriquesSansV113, rubriquesDeTexte,
  TRAMES_DERMATO, tramesDuMedecin, CHAMPS_LESION, VOCABULAIRE_LESION, lesionRenseignee, lesionsDepuis,
  phraseLesion, compteRenduDermato, repriseDuDossierDermato, sansQuestionsVides,
} from './dermato.js'
import { RUBRIQUES_CONSULTATION } from './gastro.js'

// Les colonnes de `consultations` connues AVANT la v113 (v81, v85, v96).
const AVANT_V113 = new Set([
  'motif', 'histoire', 'symptomes', 'antecedents', 'allergies', 'mesures', 'examen_clinique',
  'hypotheses', 'diagnostic', 'examens_demandes', 'traitement', 'conduite', 'recommandations',
  'arret_travail', 'dents', 'materiaux',
])

test('chaque rubrique est une colonne existante ou apportée par la v113/v115 — et ces migrations les créent toutes', () => {
  // Copié dans .tests-tmp/lib/ pour s'exécuter : le dépôt est deux niveaux plus haut.
  const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const sql = readFileSync(join(racine, 'supabase', 'migration_v113_consultation_dermato.sql'), 'utf8')
  for (const r of RUBRIQUES_DERMATO) {
    assert.ok(AVANT_V113.has(r.cle) || COLONNES_V113.includes(r.cle) || COLONNES_V115.includes(r.cle), `rubrique sans colonne : ${r.cle}`)
  }
  for (const c of COLONNES_V113) {
    assert.match(sql, new RegExp(`add column if not exists ${c}\\b`), `v113 ne crée pas ${c}`)
  }
  const sql115 = readFileSync(join(racine, 'supabase', 'migration_v115_pathologies_scores_surveillance.sql'), 'utf8')
  for (const c of COLONNES_V115) {
    assert.match(sql115, new RegExp(`add column if not exists ${c}\\b`), `v115 ne crée pas ${c}`)
  }
  assert.equal(new Set(RUBRIQUES_DERMATO.map((r) => r.cle)).size, RUBRIQUES_DERMATO.length, 'rubrique en double')
})

test('cinq blocs, dans l’ordre du cahier des charges, chacun non vide', () => {
  assert.deepEqual([...SECTIONS_CONSULTATION_DERMATO],
    ['Motif de consultation', 'Interrogatoire', 'Examen dermatologique', 'Diagnostic', 'Conduite à tenir'])
  const ordre = RUBRIQUES_DERMATO.map((r) => SECTIONS_CONSULTATION_DERMATO.indexOf(r.section))
  assert.ok(ordre.every((i) => i >= 0), 'rubrique hors bloc')
  assert.deepEqual(ordre, [...ordre].sort((a, b) => a - b), 'les blocs ne se suivent pas')
  for (let i = 0; i < 5; i++) assert.ok(ordre.includes(i))
})

test('sans la v113 : seules les colonnes déjà en base restent', () => {
  const restes = rubriquesSansV113()
  assert.ok(restes.length > 0)
  for (const r of restes) assert.ok(AVANT_V113.has(r.cle), r.cle)
  assert.ok(!restes.some((r) => r.type === 'lesions' || r.type === 'choix'))
})

test('les autres spécialités n’ont ni bloc ni type : leur écran ne change pas', () => {
  for (const r of RUBRIQUES_CONSULTATION) {
    assert.equal(r.section, undefined); assert.equal(r.type, undefined); assert.equal(r.exemple, undefined)
  }
})

test('trames livrées : rubriques de texte connues, et des QUESTIONS — jamais une réponse', () => {
  const texte = new Set(rubriquesDeTexte().map((r) => r.cle))
  for (const t of TRAMES_DERMATO) {
    for (const [cle, v] of Object.entries(t.champs)) {
      assert.ok(texte.has(cle), `${t.nom} : rubrique inconnue ${cle}`)
      if (cle === 'motif') continue // le motif est un intitulé, pas une constatation
      for (const ligne of String(v).split('\n')) {
        assert.match(ligne, /:$/, `${t.nom} / ${cle} : « ${ligne} » n’est pas une question`)
      }
    }
  }
  assert.ok(TRAMES_DERMATO.some((t) => t.cle === 'acne'))
  assert.ok(TRAMES_DERMATO.some((t) => t.cle === 'chute_cheveux'))
  assert.ok(TRAMES_DERMATO.some((t) => t.cle === 'psoriasis'))
})

test('trames du médecin : les siennes d’abord ; une trame personnalisée remplace la livrée', () => {
  const liste = tramesDuMedecin([
    { id: 'a1', nom: 'Mon acné', remplace: 'acne', champs: { motif: 'Acné', evolution: 'Début :' } },
    { id: 'b2', nom: 'Bilan nævus enfant', remplace: null, champs: { examen_clinique: 'Nombre :' } },
  ])
  assert.equal(liste[0].nom, 'Mon acné')
  assert.equal(liste[0].cle, 'perso-a1')
  assert.equal(liste[1].nom, 'Bilan nævus enfant')
  assert.ok(!liste.some((t) => t.cle === 'acne'), 'la trame livrée « Acné » doit disparaître')
  assert.equal(liste.length, TRAMES_DERMATO.length + 1)
})

test('trames du médecin : modèle vide, sans nom ou rubriques inconnues écartés', () => {
  const liste = tramesDuMedecin([
    { id: 'x', nom: 'Vide', champs: {} },
    { id: 'y', nom: '   ', champs: { motif: 'Acné' } },
    { id: 'z', nom: 'Piégé', champs: { examen_cutane: '[]', statut: 'validee', doctor_id: 'autre', motif: '  ' } },
    { id: 'w', nom: 'Bon', champs: { motif: 'Kyste', statut: 'validee', evolution: 42 } },
    { id: 'v', nom: 'Liste', champs: ['motif'] },
  ])
  const perso = liste.filter((t) => t.cle.startsWith('perso-'))
  assert.deepEqual(perso.map((t) => t.nom), ['Bon'])
  assert.deepEqual(perso[0].champs, { motif: 'Kyste' })
})

test('lésions : une carte vide n’est pas une lésion ; la base ne livre que du texte', () => {
  assert.equal(lesionRenseignee({}), false)
  assert.equal(lesionRenseignee({ type: '  ' }), false)
  assert.equal(lesionRenseignee({ localisation: 'Dos' }), true)
  assert.deepEqual(lesionsDepuis(null), [])
  assert.deepEqual(lesionsDepuis({ type: 'Papule' }), [])
  assert.deepEqual(
    lesionsDepuis([{}, { type: ' Papule ', nombre: 3, inconnu: 'x' }, 'texte', null, { couleur: '' }]),
    [{ type: 'Papule' }],
  )
  for (const k of Object.keys(VOCABULAIRE_LESION)) assert.ok(CHAMPS_LESION.includes(k), k)
})

test('phrase d’une lésion : seul ce qui est rempli, sans accord deviné', () => {
  assert.equal(
    phraseLesion({ localisation: 'Joue gauche', type: 'Papule', nombre: '3', dimensions: '2 à 4 mm', couleur: 'Érythémateuse', bordures: 'Nettes', surface: 'Squameuse', symptomes: 'Prurit', evolution: 'En extension' }),
    'Joue gauche : Papule, nombre : 3, 2 à 4 mm ; couleur érythémateuse ; bordures nettes ; surface squameuse ; symptômes : prurit ; évolution : en extension.',
  )
  assert.equal(phraseLesion({ type: 'Nodule' }), 'Nodule.')
  assert.equal(phraseLesion({ localisation: 'Dos' }), 'Dos : lésion.')
  assert.equal(phraseLesion({ observation: 'À surveiller.' }), 'À surveiller.')
  assert.equal(phraseLesion({ localisation: 'Front', forme: 'Annulaire', observation: 'Bord actif.' }), 'Front : forme annulaire. Bord actif.')
})

test('compte rendu : blocs dans l’ordre, rubriques vides absentes, choix en clair', () => {
  const blocs = compteRenduDermato({
    type_visite: 'premiere', motif: 'Boutons du visage', debut_troubles: '6 mois',
    allergies: '', antecedents: 'Phototype III',
    examen_cutane: [{ localisation: 'Front', type: 'Comédon' }, { localisation: 'Joues', type: 'Pustule', nombre: '5' }],
    examen_clinique: '  ',
    diagnostic: 'Acné', recommandations: 'Photoprotection',
    prochain_controle: '2027-01-15', statut: 'brouillon', doctor_id: 'x',
  }, undefined, (d) => `[${d}]`)
  assert.deepEqual(blocs.map((b) => b.titre), ['Motif de consultation', 'Interrogatoire', 'Examen dermatologique', 'Diagnostic', 'Conduite à tenir'])
  assert.equal(blocs[0].texte, 'Première consultation.\nMotif principal : Boutons du visage\nDate ou ancienneté d’apparition : 6 mois')
  assert.ok(!blocs[1].texte.includes('Allergies'), 'une rubrique vide ne s’imprime pas')
  assert.equal(blocs[2].texte, 'Lésion 1 — Front : Comédon.\nLésion 2 — Joues : Pustule, nombre : 5.')
  assert.ok(blocs[4].texte.endsWith('Prochain contrôle prévu le [2027-01-15].'))
  assert.ok(!JSON.stringify(blocs).includes('brouillon'))
})

test('compte rendu : consultation vide = aucun bloc ; une seule lésion sans numéro ; valeur de choix inconnue ignorée', () => {
  assert.deepEqual(compteRenduDermato({}), [])
  assert.deepEqual(compteRenduDermato({ type_visite: 'autre' }), [])
  const [examen] = compteRenduDermato({ examen_cutane: [{ type: 'Macule' }] })
  assert.deepEqual(examen, { titre: 'Examen dermatologique', texte: 'Macule.' })
})

test('reprise du dossier : phototype et antécédents rangés, rien d’inventé', () => {
  const r = repriseDuDossierDermato({
    phototype: 3, antecedents_dermato: 'Eczéma de l’enfance', chronic_conditions: 'Asthme',
    family_history: 'Mère — psoriasis', allergies: ' Pénicilline ', current_treatments: 'Émollient',
    traitements_anterieurs: 'Dermocorticoïde, efficace',
  })
  assert.equal(r.antecedents, 'Phototype III — Brûle parfois, bronze progressivement\nDermatologiques : Eczéma de l’enfance\nPersonnels : Asthme\nFamiliaux : Mère — psoriasis')
  assert.equal(r.allergies, 'Pénicilline')
  assert.equal(r.traitements_en_cours, 'Émollient')
  assert.equal(r.traitements_anterieurs, 'Dermocorticoïde, efficace')
  assert.deepEqual(repriseDuDossierDermato({}), { antecedents: '', allergies: '', traitements_en_cours: '', traitements_anterieurs: '' })
})

test('compte rendu : les questions de trame restées sans réponse ne s’impriment pas', () => {
  const acne = TRAMES_DERMATO.find((t) => t.cle === 'acne')
  // Trame posée, rien rempli : la rubrique disparaît.
  assert.equal(sansQuestionsVides(acne.champs.evolution), '')
  assert.equal(sansQuestionsVides(acne.champs.facteurs_declenchants), '')
  // Une réponse sur la même ligne : gardée ; la question vide d’à côté : retirée.
  assert.equal(sansQuestionsVides('Âge de début : 14 ans\nPoussées (cycle, saison, stress) :'), 'Âge de début : 14 ans')
  assert.equal(sansQuestionsVides('Âge de début :\nPoussées (cycle, saison, stress) : en hiver'), 'Poussées (cycle, saison, stress) : en hiver')
  // Une réponse libre à la ligne suivante : la question est gardée avec elle.
  assert.equal(sansQuestionsVides('Âge de début :\n14 ans'), 'Âge de début :\n14 ans')
  // Un texte libre sans trame ne bouge pas.
  assert.equal(sansQuestionsVides('Acné depuis 6 mois, aggravée l’été.'), 'Acné depuis 6 mois, aggravée l’été.')
  const blocs = compteRenduDermato({
    motif: 'Acné', evolution: acne.champs.evolution,
    facteurs_declenchants: 'Cosmétiques utilisés : crème grasse\nManipulation des lésions :\nCycle menstruel / contraception :',
    examen_clinique: acne.champs.examen_clinique,
  })
  const tout = blocs.map((b) => b.texte).join('\n')
  assert.ok(!tout.includes('Âge de début'), 'question vide retirée')
  assert.ok(!tout.includes('Manipulation des lésions'), 'question vide retirée')
  assert.ok(tout.includes('Cosmétiques utilisés : crème grasse'), 'réponse gardée')
  assert.ok(!blocs.some((b) => b.titre === 'Examen dermatologique' && b.texte.includes('Lésions rétentionnelles')))
})
