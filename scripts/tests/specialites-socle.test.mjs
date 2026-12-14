// Chantier des onze spécialités (14 déc. 2026) — phase 1 : le socle et
// l'endocrinologie.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ajouterMois, jourDe, serie, etatIndicateur, imc, valeursSaisies,
  programmeActif, ficheEnVigueur, etatEcheances, phraseEcheance, resumeFiche,
  brancheSpecialite, avecIndicateursDeSpecialite, BRANCHES_SPECIALITE,
} from './specialites.js'
import { ENDOCRINO } from './specialite-endocrino.js'
import { brancheDeveloppee } from './plan.js'
import { VITAL_DEFS, specialitesDu } from '../types/index.js'

const m = (jour, values) => ({ measured_at: `${jour}T10:00:00Z`, values })
const fait = (id, type, fait_le, donnees, created_at = `${fait_le}T09:00:00Z`, annule_le = null) =>
  ({ id, type, fait_le, donnees, created_at, annule_le })

test('dates : un mois de plus ne déborde jamais sur le mois suivant', () => {
  assert.equal(ajouterMois('2026-01-31', 1), '2026-02-28')
  assert.equal(ajouterMois('2028-01-31', 1), '2028-02-29')
  assert.equal(ajouterMois('2026-11-15', 3), '2027-02-15')
  assert.equal(ajouterMois('2026-12-14', 12), '2027-12-14')
  assert.equal(ajouterMois('2026-03-10', -3), '2025-12-10')
})

test('dates : le jour est celui du Maroc, pas celui de Greenwich', () => {
  assert.equal(jourDe('2026-12-14'), '2026-12-14')
  // 23 h 30 UTC le 31 juillet = 0 h 30 le 1er août à Casablanca (UTC+1).
  assert.equal(jourDe('2026-07-31T23:30:00Z'), '2026-08-01')
})

test('chiffres : la série est triée, et une valeur illisible n’est jamais tracée', () => {
  const mesures = [m('2026-08-14', { hba1c: 6.8 }), m('2026-02-10', { hba1c: 7.4 }), m('2026-05-12', { hba1c: 'x' }), m('2026-05-13', { weight: 80 })]
  assert.deepEqual(serie(mesures, 'hba1c'), [{ jour: '2026-02-10', valeur: 7.4 }, { jour: '2026-08-14', valeur: 6.8 }])
})

test('chiffres : dernière valeur, écart et sens, sans jugement', () => {
  const mesures = [m('2026-02-10', { hba1c: 7.4 }), m('2026-08-14', { hba1c: 6.8 })]
  const e = etatIndicateur(mesures, 'hba1c', 1)
  assert.equal(e.derniere, 6.8)
  assert.equal(e.jour, '2026-08-14')
  assert.equal(e.ecart, -0.6)
  assert.equal(e.sens, 'baisse')
  assert.equal(etatIndicateur([m('2026-08-14', { ldl: 1.1 })], 'ldl').sens, null, 'une seule valeur : pas de sens')
  assert.equal(etatIndicateur([m('2026-01-01', { ldl: 1.1 }), m('2026-02-01', { ldl: 1.1 })], 'ldl').sens, 'stable')
  assert.equal(etatIndicateur([], 'ldl').derniere, null)
})

test('IMC : dernière taille connue, même ancienne ; taille en mètres refusée', () => {
  assert.equal(imc([m('2025-01-01', { height: 165 }), m('2026-08-14', { weight: 84 })]), 30.9)
  assert.equal(imc([m('2026-08-14', { weight: 84, height: 1.65 })]), null)
  assert.equal(imc([m('2026-08-14', { weight: 84 })]), null)
})

test('saisie : virgule acceptée, case vide ou illisible jamais enregistrée à 0', () => {
  assert.deepEqual(valeursSaisies({ hba1c: '6,8', ldl: '', tsh: 'abc', weight: ' 84 ' }, ['hba1c', 'ldl', 'tsh', 'weight']), { hba1c: 6.8, weight: 84 })
  assert.deepEqual(valeursSaisies({ autre: '5' }, ['hba1c']), {}, 'seulement les clés de la spécialité')
})

test('suivi activé : c’est la dernière décision qui compte, une ligne annulée ne compte pas', () => {
  const on = fait('1', 'programme', '2026-01-01', { programme: 'diabete', actif: true }, '2026-01-01T09:00:00Z')
  const off = fait('2', 'programme', '2026-02-01', { programme: 'diabete', actif: false }, '2026-02-01T09:00:00Z')
  assert.equal(programmeActif([], 'diabete'), false)
  assert.equal(programmeActif([on], 'diabete'), true)
  assert.equal(programmeActif([on, off], 'diabete'), false)
  assert.equal(programmeActif([on, { ...off, annule_le: '2026-02-02T00:00:00Z' }], 'diabete'), true)
  assert.equal(programmeActif([on], 'thyroide'), false, 'un autre suivi n’est pas activé par celui-ci')
})

test('fiche : la version en vigueur est la plus récente, les autres font l’historique', () => {
  const v1 = fait('a', 'fiche:insuline', '2026-06-01', { schema: 'Basale', doses: '16 UI le soir' }, '2026-06-01T09:00:00Z')
  const v2 = fait('b', 'fiche:insuline', '2026-08-10', { schema: 'Basale', doses: '18 UI le soir' }, '2026-08-10T09:00:00Z')
  const { actuelle, anciennes } = ficheEnVigueur([v1, v2], 'insuline')
  assert.equal(actuelle.id, 'b')
  assert.deepEqual(anciennes.map((f) => f.id), ['a'])
  assert.equal(resumeFiche(ENDOCRINO.fiches[0], actuelle.donnees), 'Basale · 18 UI le soir')
  assert.equal(ficheEnVigueur([], 'insuline').actuelle, null)
})

test('échéances du diabète : en retard, jamais fait, bientôt, à jour — le plus urgent d’abord', () => {
  const prog = ENDOCRINO.programmes[0]
  const aujourdhui = '2026-12-14'
  const mesures = [
    m('2026-11-20', { hba1c: 6.8 }), // à jour (prochaine 20/02/2027)
    m('2026-01-05', { ldl: 1.2 }), // en retard (prochaine 05/01/2027 ? non : 2027-01-05 > aujourd'hui → bientôt)
    m('2025-10-01', { creatinine: 9 }), // en retard (2026-10-01)
  ]
  const faits = [
    fait('f1', 'examen', '2025-12-01', { echeance: 'fond_oeil' }), // en retard depuis le 01/12/2026
    fait('f2', 'examen', '2026-06-01', { echeance: 'ecg' }), // à jour
    fait('f3', 'examen', '2027-03-01', { echeance: 'pieds' }), // dans le futur : ignoré → jamais
    fait('f4', 'examen', '2026-12-01', { echeance: 'microalbuminurie' }, '2026-12-01T09:00:00Z', '2026-12-02T00:00:00Z'), // annulé → jamais
  ]
  const etats = etatEcheances(prog, mesures, faits, aujourdhui)
  const par = Object.fromEntries(etats.map((e) => [e.echeance.cle, e]))
  assert.equal(par.hba1c.statut, 'a_jour')
  assert.equal(par.hba1c.prochain, '2027-02-20')
  assert.equal(par.lipides.statut, 'bientot')
  assert.equal(par.creatinine.statut, 'en_retard')
  assert.equal(par.fond_oeil.statut, 'en_retard')
  assert.equal(par.fond_oeil.prochain, '2026-12-01')
  assert.equal(par.ecg.statut, 'a_jour')
  assert.equal(par.pieds.statut, 'jamais')
  assert.equal(par.microalbuminurie.statut, 'jamais')
  // Ordre : retards, jamais, bientôt, à jour.
  const rang = { en_retard: 0, jamais: 1, bientot: 2, a_jour: 3 }
  for (let i = 1; i < etats.length; i++) assert.ok(rang[etats[i - 1].statut] <= rang[etats[i].statut])
  // À statut égal, le retard le plus ancien d'abord.
  const retards = etats.filter((e) => e.statut === 'en_retard').map((e) => e.echeance.cle)
  assert.deepEqual(retards, ['creatinine', 'fond_oeil'])
  const fr = (j) => j.split('-').reverse().join('/')
  assert.equal(phraseEcheance(par.fond_oeil, fr), 'En retard depuis le 01/12/2026')
  assert.equal(phraseEcheance(par.pieds, fr), 'Jamais renseigné')
})

test('échéance pile au jour J : pas encore en retard', () => {
  const prog = { cle: 'x', nom: 'x', aide: '', echeances: [{ cle: 'e', label: 'E', mois: 12, source: 'examen' }] }
  const etats = etatEcheances(prog, [], [fait('1', 'examen', '2025-12-14', { echeance: 'e' })], '2026-12-14')
  assert.equal(etats[0].statut, 'bientot')
})

test('branche : l’endocrinologue est reconnu, et seulement lui', () => {
  for (const s of ['Endocrinologue', 'endocrinologie', 'Endocrinologue-diabétologue', 'Diabétologue']) {
    assert.equal(brancheSpecialite([s])?.cle, 'endocrino', s)
    assert.equal(brancheDeveloppee([s]), true, s)
  }
  for (const s of ['Médecin généraliste', 'Dermatologue', 'Pédiatre', 'Nutritionniste / Diététicien', null]) {
    assert.equal(brancheSpecialite([s]), null, String(s))
  }
  // Les branches pas encore ouvertes restent fermées.
  for (const s of ['Néphrologue', 'Hématologue', 'Neurologue', 'Psychologue', 'Orthoptiste', 'Orthophoniste', 'Audioprothésiste']) assert.equal(brancheDeveloppee([s]), false, s)
  assert.equal(brancheSpecialite(specialitesDu({ specialty: 'Endocrinologue', specialties: [] }))?.cle, 'endocrino')
  assert.deepEqual(BRANCHES_SPECIALITE.map((b) => b.cle), ['endocrino', 'cardio', 'gyneco', 'pneumo', 'rhumato', 'ophtalmo', 'orl', 'uro', 'psy', 'onco'])
})

test('catalogue de constantes : les chiffres de la spécialité s’ajoutent, sans doublon, et seulement chez elle', () => {
  const perso = [{ key: 'hba1c', label: 'Hémoglobine glyquée (perso)', unit: '%' }]
  const defs = avecIndicateursDeSpecialite([...VITAL_DEFS, ...perso], ['Endocrinologue'])
  const cles = defs.map((d) => d.key)
  assert.equal(new Set(cles).size, cles.length, 'aucune clé en double')
  assert.equal(defs.find((d) => d.key === 'hba1c').label, 'Hémoglobine glyquée (perso)', 'la constante personnelle garde sa place')
  for (const k of ['ldl', 'tsh', 'creatinine', 'tour_taille']) assert.ok(cles.includes(k), k)
  assert.deepEqual(avecIndicateursDeSpecialite(VITAL_DEFS, ['Médecin généraliste']), VITAL_DEFS, 'rien chez un généraliste')
})

for (const CONF of BRANCHES_SPECIALITE) test(`configuration ${CONF.nom} : cohérente avec elle-même`, () => {
  const ENDOCRINO = CONF
  const cles = new Set(ENDOCRINO.indicateurs.map((i) => i.key))
  for (const k of [...ENDOCRINO.carte, ...(ENDOCRINO.carteSiMesure ?? [])]) assert.ok(cles.has(k), `carte : ${k}`)
  for (const p of ENDOCRINO.programmes) for (const e of p.echeances) {
    if (e.source === 'mesure') assert.ok(e.indicateur && cles.has(e.indicateur), `échéance ${e.cle}`)
    if (e.source === 'score') assert.ok((ENDOCRINO.scores ?? []).some((sc) => sc.cle === e.score), `échéance ${e.cle} : score ${e.score} absent`)
    assert.ok(e.mois > 0)
  }
  assert.ok(ENDOCRINO.carte.length <= 4, 'quatre chiffres au plus : la carte doit se lire d’un coup d’œil')
  const colonnes = new Set(['motif', 'histoire', 'antecedents', 'allergies', 'mesures', 'examen_clinique', 'hypotheses', 'diagnostic', 'examens_demandes', 'traitement', 'conduite', 'recommandations'])
  for (const r of ENDOCRINO.rubriques) assert.ok(colonnes.has(r.cle), `rubrique ${r.cle} : colonne existante de consultations`)
  const rub = new Set(ENDOCRINO.rubriques.map((r) => r.cle))
  for (const t of ENDOCRINO.trames) for (const [cle, texte] of Object.entries(t.champs)) {
    assert.ok(rub.has(cle), `trame ${t.cle} : ${cle}`)
    // Une trame ne répond jamais à la place du médecin : chaque ligne
    // d'examen finit par « : » (le motif, lui, est une phrase).
    if (cle !== 'motif') for (const l of texte.split('\n')) assert.ok(l.trim().endsWith(':'), `trame ${t.cle}, ${cle} : « ${l} »`)
  }
  assert.ok(ENDOCRINO.trames.length >= 4 && ENDOCRINO.trames.length <= 6)
  // Une seule trame se pose à la fois (la suivante remplace la précédente) :
  // chacune doit se suffire, avec son motif.
  for (const t of ENDOCRINO.trames) assert.ok(t.champs.motif, `trame ${t.cle} : un motif`)
  for (const f of ENDOCRINO.fiches) for (const c of f.champs) assert.ok(!(c.ouiNon && c.choix), `fiche ${f.cle}.${c.cle} : case OU choix`)
  // Un score : clés uniques, maximum exact, rattaché à un suivi qui existe.
  for (const sc of ENDOCRINO.scores ?? []) {
    if (sc.programme) assert.ok(ENDOCRINO.programmes.some((p) => p.cle === sc.programme), `${sc.cle} : suivi ${sc.programme}`)
    assert.equal(new Set(sc.items.map((i) => i.cle)).size, sc.items.length, sc.cle)
    // Un score par formule (DAS28) n'a pas de « sur » ; un score à points, si.
    assert.ok(!!sc.calculer !== (sc.max != null), `${sc.cle} : formule OU maximum`)
    if (sc.calculer) continue
    const max = sc.items.reduce((t, i) => t + (i.options ? Math.max(...i.options.map((o) => o.points)) : (i.points ?? 1)), 0)
    assert.equal(max, sc.max, `${sc.cle} : maximum`)
  }
})

test('compte rendu : les questions des trames endocrino restées vides ne s’impriment pas', async () => {
  const { sansQuestionsVides } = await import('./dermato.js')
  for (const t of ENDOCRINO.trames) for (const [cle, texte] of Object.entries(t.champs)) {
    if (cle === 'motif') continue
    assert.equal(sansQuestionsVides(texte), '', `${t.cle}/${cle}`)
  }
  const histoire = ENDOCRINO.trames[0].champs.histoire.replace('Ancienneté du diabète :', 'Ancienneté du diabète : 8 ans')
  assert.equal(sansQuestionsVides(histoire), 'Ancienneté du diabète : 8 ans')
  // Les constantes reprises du dossier ne sont pas des questions.
  const mesures = 'Poids : 84 kg — -2 depuis le 12/08/2026\nHbA1c : 6,9 %'
  assert.equal(sansQuestionsVides(mesures), mesures)
})

test('consultation : la tension en une ligne « 118/74 mmHg »', async () => {
  const { ligneFraction } = await import('./specialites.js')
  const { PSYCHIATRIE } = await import('./specialite-psy.js')
  const ind = (k) => PSYCHIATRIE.indicateurs.find((i) => i.key === k)
  const m = (jour, values) => ({ measured_at: `${jour}T10:00:00Z`, values })
  const mesures = [
    m('2026-06-01', { systolic: 125, diastolic: 80 }),
    m('2026-09-01', { systolic: 140 }), // systolique seule : ignorée
    m('2026-12-14', { systolic: 118, diastolic: 74, weight: 68 }),
  ]
  assert.equal(ligneFraction(ind('systolic'), ind('diastolic'), mesures, '2026-12-14'),
    'Tension : 118/74 mmHg — précédente : 125/80 le 01/06/2026')
  assert.equal(ligneFraction(ind('systolic'), ind('diastolic'), mesures.slice(0, 1), '2026-12-14'),
    'Tension : 125/80 mmHg (le 01/06/2026)')
  assert.equal(ligneFraction(ind('systolic'), ind('diastolic'), [m('2026-09-01', { systolic: 140 })], '2026-12-14'), null)
})

test('« Mes modèles » d’ordonnance ouvert aux branches, rangé par catégories de la spécialité', async () => {
  const { aDesModeles, categoriesModeles } = await import('./ordonnance.js')
  const { BRANCHES_SPECIALITE } = await import('./specialites.js')
  for (const b of BRANCHES_SPECIALITE) {
    assert.ok(b.categoriesOrdonnance.length >= 3 && b.categoriesOrdonnance.length <= 6, b.cle)
    assert.equal(b.categoriesOrdonnance.at(-1), 'Prescriptions courantes', b.cle)
  }
  assert.ok(aDesModeles(['Cardiologue']))
  assert.ok(categoriesModeles(['Cardiologue']).includes('Fibrillation atriale'))
  assert.ok(categoriesModeles(['Psychiatre']).includes('Antidépresseurs'))
  assert.ok(!aDesModeles(['Neurologue']), 'branche non ouverte : pas de modèles')
  assert.ok(categoriesModeles(['Gastro-entérologue']).includes('Éradication d’Helicobacter pylori'), 'gastro inchangé')
})
