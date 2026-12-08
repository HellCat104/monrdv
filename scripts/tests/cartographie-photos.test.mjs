// Phase 4 de la branche Dermatologie : cartographie des lésions et
// photographies cliniques. Données entièrement fictives — aucune donnée
// médicale réelle, aucune image.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  VUES, vueDe, zoneDe, libelleZone, libelleVue, zoneSensible, toutesLesZones, pointNormalise,
  identifiantLesion, resumeLesion, trierLesions, compteParVue,
  CATEGORIE_PHOTO, estPhotoClinique, jourPhoto, trierPhotos, photosParJour, ordonnerPaire, intervalle,
  premiereEtDerniere, reperesValides, nomFichierPhoto, consentementActif, resumeConsentement,
} from './cartographie.js'
import { CERT_TEMPLATES, MODELES_DERMATO, modelesDuPraticien } from './certificats.js'

// Copié dans .tests-tmp/lib/ pour s'exécuter : le dépôt est deux niveaux plus haut.
const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (chemin) => readFileSync(join(racine, chemin), 'utf8')

// ── Le registre des vues ────────────────────────────────────────────────────

test('les sept vues demandées, dans l’ordre : face, dos, visage, cuir chevelu, mains, pieds, ongles', () => {
  assert.deepEqual(VUES.map((v) => v.id), ['face', 'dos', 'visage', 'cuir_chevelu', 'mains', 'pieds', 'ongles'])
  for (const v of VUES) {
    assert.ok(v.libelle && v.aide, `vue sans libellé ni aide : ${v.id}`)
    assert.ok(v.zones.length >= 5, `vue trop pauvre : ${v.id}`)
    assert.ok(v.largeur > 0 && v.hauteur > 0)
  }
})

test('chaque identifiant (vue, zone) est stable, unique et conforme aux contraintes de la base (v114)', () => {
  const sql = lire('supabase/migration_v114_cartographie_photos.sql')
  // Les motifs exacts posés par la base : si l'un change, ce test doit suivre.
  assert.match(sql, /lesions_cutanees_vue check \(vue ~ '\^\[a-z_\]\{1,40\}\$'\)/)
  assert.match(sql, /lesions_cutanees_zone check \(zone ~ '\^\[a-z0-9_\]\{1,60\}\$'\)/)
  const vuesVues = new Set()
  for (const v of VUES) {
    assert.match(v.id, /^[a-z_]{1,40}$/, `vue refusée par la base : ${v.id}`)
    assert.ok(!vuesVues.has(v.id)); vuesVues.add(v.id)
    const ids = new Set()
    for (const z of v.zones) {
      assert.match(z.id, /^[a-z0-9_]{1,60}$/, `zone refusée par la base : ${v.id}/${z.id}`)
      assert.ok(!ids.has(z.id), `zone en double dans ${v.id} : ${z.id}`)
      ids.add(z.id)
      assert.ok(z.formes.length > 0, `zone sans forme : ${z.id}`)
      assert.ok(z.libelle.trim().length > 2, `zone sans libellé : ${z.id}`)
    }
  }
})

test('toutes les formes tiennent dans le cadre de leur vue (rien de cliquable hors du dessin)', () => {
  for (const v of VUES) {
    for (const z of v.zones) {
      for (const f of z.formes) {
        if (f.type === 'ellipse') {
          assert.ok(f.cx - f.rx >= -12 && f.cx + f.rx <= v.largeur + 12 && f.cy - f.ry >= -2 && f.cy + f.ry <= v.hauteur + 2, `${v.id}/${z.id} déborde`)
        } else if (f.type === 'rect') {
          assert.ok(f.x >= 0 && f.x + f.w <= v.largeur && f.y >= 0 && f.y + f.h <= v.hauteur, `${v.id}/${z.id} déborde`)
        }
      }
    }
  }
})

test('droite et gauche sont celles du PATIENT : de face sa droite est à gauche de l’écran, de dos à droite', () => {
  const face = vueDe('face'), dos = vueDe('dos')
  const x = (v, id) => { const f = zoneDe(v.id, id).formes[0]; return f.type === 'rect' ? f.x + f.w / 2 : f.cx }
  assert.ok(x(face, 'bras_d') < face.largeur / 2, 'de face, le bras droit doit être à gauche de l’écran')
  assert.ok(x(face, 'bras_g') > face.largeur / 2)
  assert.ok(x(dos, 'bras_d') > dos.largeur / 2, 'de dos, le bras droit doit être à droite de l’écran')
  assert.ok(x(dos, 'bras_g') < dos.largeur / 2)
  assert.equal(libelleZone('face', 'avant_bras_g'), 'Avant-bras gauche')
  assert.equal(libelleZone('dos', 'fesse_d'), 'Fesse droite')
  // Les repères D et G sont dessinés du bon côté.
  const rep = (v) => v.reperes.filter((r) => r.texte === 'D' || r.texte === 'G').sort((a, b) => a.x - b.x).map((r) => r.texte).join('')
  assert.equal(rep(face), 'DG')
  assert.equal(rep(dos), 'GD')
})

test('mains, pieds et ongles : les deux côtés, chaque doigt et chaque ongle nommés', () => {
  const mains = vueDe('mains')
  for (const c of ['d', 'g']) for (const f of ['dos', 'paume']) {
    for (const d of ['pouce', 'index', 'majeur', 'annulaire', 'auriculaire']) {
      assert.ok(zoneDe('mains', `${d}_${f}_${c}`), `manque ${d}_${f}_${c}`)
    }
  }
  assert.ok(mains.zones.length >= 28)
  const ongles = vueDe('ongles').zones.map((z) => z.id)
  assert.equal(ongles.length, 20)
  assert.equal(libelleZone('ongles', 'ongle_main_d_1'), 'Ongle du pouce, main droite')
  assert.equal(libelleZone('ongles', 'ongle_pied_g_1'), 'Ongle du 1er orteil, pied gauche')
  assert.ok(zoneDe('pieds', 'plante_d') && zoneDe('pieds', 'talon_plantaire_g') && zoneDe('pieds', 'gros_orteil_dos_d'))
})

test('ajouter une vue = ajouter une entrée au registre : tout le reste en découle', () => {
  // Les fonctions de lecture ne connaissent aucune vue par son nom.
  const n = toutesLesZones().length
  assert.equal(n, VUES.reduce((s, v) => s + v.zones.length, 0))
  assert.ok(toutesLesZones().every((z) => z.libelle.startsWith(libelleVue(z.vue) + ' — ')))
  // Une zone inconnue (vue retirée plus tard) reste lisible, sans planter.
  assert.equal(libelleZone('muqueuse', 'palais_dur'), 'palais dur')
  assert.equal(vueDe('inconnue'), null)
  assert.equal(libelleZone(null, null), '')
})

test('zones intimes marquées sensibles (photos floutées), les autres non', () => {
  assert.equal(zoneSensible('face', 'region_genitale'), true)
  assert.equal(zoneSensible('dos', 'fesse_g'), true)
  assert.equal(zoneSensible('face', 'thorax'), false)
  assert.equal(zoneSensible('inconnue', 'x'), false)
})

test('un point est rapporté au cadre, borné entre 0 et 1 (contrainte de la base)', () => {
  const v = vueDe('face')
  assert.deepEqual(pointNormalise(100, 215, v), { x: 0.5, y: 0.5 })
  assert.deepEqual(pointNormalise(-20, 9999, v), { x: 0, y: 1 })
  const p = pointNormalise(33.3333, 77.7777, v)
  assert.equal(p.x, Math.round(p.x * 1000) / 1000)
})

// ── Les lésions ─────────────────────────────────────────────────────────────

const lesion = (o) => ({
  id: o.id ?? 'l' + o.numero, numero: o.numero ?? null, vue: o.vue ?? 'face', zone: o.zone ?? 'thorax', x: 0.5, y: 0.3,
  type: o.type ?? null, description: null, taille: o.taille ?? null, decouverte_le: '2026-12-01', consultation_id: null,
  statut: o.statut ?? 'suivie', retiree_le: null, motif_retrait: null, created_at: '2026-12-01T10:00:00Z',
})

test('identifiant L1, L2… et résumé lisible d’une lésion', () => {
  assert.equal(identifiantLesion({ numero: 3 }), 'L3')
  assert.equal(identifiantLesion({ numero: null }), 'L?')
  assert.equal(resumeLesion(lesion({ numero: 3, type: 'Lésion pigmentée (fictive)', vue: 'face', zone: 'avant_bras_g', taille: '6 mm' })),
    'L3 · Lésion pigmentée (fictive) · Avant-bras gauche · 6 mm')
})

test('les lésions se trient par numéro et se comptent par vue (les retirées ne comptent pas)', () => {
  const ls = [lesion({ numero: 3, vue: 'dos', zone: 'dos_haut' }), lesion({ numero: 1 }), lesion({ numero: 2, statut: 'retiree' })]
  assert.deepEqual(trierLesions(ls).map((l) => l.numero), [1, 2, 3])
  assert.deepEqual(compteParVue(ls), { face: 1, dos: 1 })
})

// ── Les photographies ───────────────────────────────────────────────────────

const photo = (o) => ({
  id: o.id, file_path: 'a/b/c.jpg', file_name: 'photo.jpg', file_size: 1, miniature_path: null,
  date_examen: o.date ?? null, created_at: o.cree ?? '2026-12-01T09:00:00Z', vue: 'face', zone: 'thorax',
  lesion_id: null, consultation_id: null, legende: null, mesure: null, annotations: null, sensible: false,
  consentement_id: 'k', archive_le: null, motif_archive: null,
})

test('une photo clinique se reconnaît à sa catégorie (et sort des documents, de la chronologie, de l’impression)', () => {
  assert.equal(CATEGORIE_PHOTO, 'photo_clinique')
  assert.equal(estPhotoClinique({ categorie: 'photo_clinique' }), true)
  assert.equal(estPhotoClinique({ categorie: 'imagerie' }), false)
  assert.equal(estPhotoClinique({}), false)
})

test('ordre chronologique : date de prise d’abord, jour du dépôt à défaut ; regroupées par jour', () => {
  const ps = [
    photo({ id: 'a', date: '2026-06-01' }),
    photo({ id: 'b', date: null, cree: '2026-12-05T08:00:00Z' }),
    photo({ id: 'c', date: '2026-06-01', cree: '2026-06-02T10:00:00Z' }),
  ]
  assert.equal(jourPhoto(ps[1]), '2026-12-05')
  // À jour de prise égal, la dernière déposée d'abord (a, déposée en décembre).
  assert.deepEqual(trierPhotos(ps).map((p) => p.id), ['b', 'a', 'c'])
  assert.deepEqual(photosParJour(ps).map((g) => [g.jour, g.photos.map((p) => p.id)]), [['2026-12-05', ['b']], ['2026-06-01', ['a', 'c']]])
})

test('comparaison : la plus ancienne à gauche ; première et dernière photo d’une lésion', () => {
  const avant = photo({ id: 'avant', date: '2026-03-01' }), apres = photo({ id: 'apres', date: '2026-09-01' })
  assert.deepEqual(ordonnerPaire(apres, avant).map((p) => p.id), ['avant', 'apres'])
  assert.deepEqual(premiereEtDerniere([apres, photo({ id: 'milieu', date: '2026-06-01' }), avant]).map((p) => p.id), ['avant', 'apres'])
  assert.equal(premiereEtDerniere([avant]), null)
  assert.equal(premiereEtDerniere([avant, photo({ id: 'meme', date: '2026-03-01' })]), null, 'deux photos du même jour ne font pas un avant/après')
})

test('intervalle lisible entre deux photos', () => {
  assert.equal(intervalle('2026-03-01', '2026-03-01'), 'le même jour')
  assert.equal(intervalle('2026-03-01', '2026-03-13'), '12 jours d’intervalle')
  assert.equal(intervalle('2026-03-01', '2026-09-01'), '6 mois d’intervalle')
  assert.equal(intervalle('2023-03-01', '2026-03-01'), '3 ans d’intervalle')
  assert.equal(intervalle('2026-09-01', '2026-03-01'), '6 mois d’intervalle', 'l’ordre ne change rien')
})

test('repères sur une photo : seuls les points valides survivent, 100 au plus (contrainte de la base)', () => {
  assert.deepEqual(reperesValides(null), [])
  assert.deepEqual(reperesValides({ x: 1 }), [])
  assert.deepEqual(reperesValides([{ x: 0.5, y: 0.25, texte: '  bord  ' }, { x: 2, y: 0 }, { x: 0.1 }, 'texte']),
    [{ x: 0.5, y: 0.25, texte: 'bord' }])
  assert.equal(reperesValides(Array.from({ length: 150 }, () => ({ x: 0.1, y: 0.1, texte: '' }))).length, 100)
  assert.equal(reperesValides([{ x: 0.1, y: 0.1, texte: 'x'.repeat(500) }])[0].texte.length, 200)
  const sql = lire('supabase/migration_v114_cartographie_photos.sql')
  assert.match(sql, /jsonb_array_length\(annotations\) <= 100/)
})

test('le nom de fichier d’une photo ne contient jamais le nom du patient', () => {
  assert.equal(nomFichierPhoto('2026-12-08', 'face', 'avant_bras_g', 0), 'photo-2026-12-08-avant_bras_g.jpg')
  assert.equal(nomFichierPhoto('2026-12-08', null, null, 2), 'photo-2026-12-08-3.jpg')
})

// ── Les consentements ───────────────────────────────────────────────────────

test('consentement en vigueur : le plus récent qui n’est pas retiré', () => {
  const k = (id, jour, retire = null) => ({ id, mode: 'oral', portee: 'suivi', recueilli_le: jour, note: null, document_id: null, retire_le: retire, motif_retrait: null, created_at: jour + 'T10:00:00Z' })
  assert.equal(consentementActif([]), null)
  assert.equal(consentementActif([k('a', '2026-01-01', '2026-02-01T00:00:00Z')]), null)
  assert.equal(consentementActif([k('a', '2026-01-01'), k('b', '2026-05-01'), k('c', '2026-09-01', '2026-10-01T00:00:00Z')]).id, 'b')
  assert.equal(resumeConsentement({ ...k('a', '2026-01-02'), mode: 'ecrit' }, (d) => d.split('-').reverse().join('/')),
    'Consentement écrit du 02/01/2026 — suivi médical seulement')
})

test('le formulaire « photographies médicales » n’apparaît que chez les dermatologues', () => {
  assert.ok(!CERT_TEMPLATES.some((t) => t.key === 'consent_photo'), 'les listes des autres spécialités doivent rester inchangées')
  assert.ok(modelesDuPraticien(true).some((t) => t.key === 'consent_photo'))
  assert.equal(modelesDuPraticien(false), CERT_TEMPLATES)
  const t = MODELES_DERMATO[0]
  assert.equal(t.famille, 'consentement')
  assert.ok(t.key.startsWith('consent_'), 'la mise en page « consentement » se reconnaît au préfixe')
  const texte = t.build({ first_name: 'Prénom', last_name: 'Fictif', age: 30 }, { name: 'Fictif' }, 'dos')
  assert.match(texte, /retirer ce consentement à tout moment/)
  assert.match(texte, /09-08/)
  assert.doesNotMatch(texte, /conforme|conformité/i, 'le formulaire n’affirme aucune conformité')
})

// ── La sécurité, lue dans le code ───────────────────────────────────────────

test('v114 : aucune règle de suppression pour le cabinet, consentement exigé par la base, jamais dans l’espace patient', () => {
  const sql = lire('supabase/migration_v114_cartographie_photos.sql')
  assert.doesNotMatch(sql, /for delete to authenticated/i, 'une lésion ou un consentement ne s’efface pas depuis le cabinet')
  assert.match(sql, /grant select, insert, update on public\.lesions_cutanees to authenticated;/)
  assert.match(sql, /grant select, insert, update on public\.consentements_photo to authenticated;/)
  assert.match(sql, /Une photographie clinique exige le consentement actif du patient/)
  assert.match(sql, /patient_documents_photo_non_partagee/)
  assert.match(sql, /d\.file_path = p_chemin or d\.miniature_path = p_chemin/, 'la vignette est protégée comme le fichier')
  assert.match(sql, /journaliser_modification\('lesion'/)
  assert.match(sql, /journaliser_modification\('consentement_photo'/)
  // La liste des catégories v80, plus la photo : aucune perdue.
  for (const c of ['biologie', 'imagerie', 'anatomopathologie', 'compte_rendu', 'autre', 'photo_clinique']) {
    assert.match(sql, new RegExp(`'${c}'`))
  }
})

test('photos : adresses temporaires, dépôt privé, métadonnées retirées, pas d’effacement de fichier', () => {
  const src = lire('components/dermato/PhotosDermato.tsx')
  assert.doesNotMatch(src, /getPublicUrl/, 'jamais d’adresse publique')
  assert.match(src, /createSignedUrls?\(/)
  assert.match(src, /redimensionnerEnJpeg\(f, COTE_IMAGE/, 'chaque photo est réencodée (GPS et appareil retirés)')
  assert.match(src, /capture="environment"/, 'capture depuis l’appareil photo d’un téléphone')
  assert.match(src, /consentement_id: consentement\.id/)
  // Le seul effacement de fichier : celui d'un envoi dont l'enregistrement a échoué.
  const effacements = src.match(/storage\.from\(BUCKET\)\.remove\(/g) ?? []
  assert.equal(effacements.length, 3)
  assert.doesNotMatch(src, /\.from\('patient_documents'\)\.delete\(/)
  assert.match(src, /Aucune mesure ni interprétation automatique/)
})

test('effacement loi 09-08 : lésions, consentements et vignettes partent avec le dossier', () => {
  const src = lire('app/api/patient/data/route.ts')
  assert.match(src, /'lesions_cutanees',/)
  assert.match(src, /'consentements_photo',/)
  assert.match(src, /select\('file_path, miniature_path'\)/)
  assert.match(src, /lesions_cutanees_suivies:/, 'l’export des données du patient les inclut')
})

test('les photos cliniques sortent de l’onglet Documents, de la chronologie et de l’impression', () => {
  const dossier = lire('components/dashboard/PatientDossier.tsx')
  assert.match(dossier, /documents\.filter\(\(d\) => !estPhotoClinique\(d\)\)/)
  assert.match(dossier, /separerDocuments\(documentsDuDossier\)/)
  assert.match(dossier, /documents: documentsDuDossier, vitals/)
  assert.match(dossier, /\.\.\.\(estDermato\s*\?\s*\[\s*\{ cle: 'cartographie'/)
  assert.match(lire('app/dossier/[id]/page.tsx'), /!estPhotoClinique\(d\)/)
})
