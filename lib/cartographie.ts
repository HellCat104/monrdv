// LA CARTOGRAPHIE DERMATOLOGIQUE — le registre des schémas du corps.
//
// ── POURQUOI UN REGISTRE ────────────────────────────────────────────────────
//
// Chaque vue (face, dos, visage, cuir chevelu, mains, pieds, ongles) est une
// DONNÉE : un cadre (viewBox), des zones cliquables, des repères de lecture.
// L'écran ne connaît aucune vue en particulier : il dessine ce que le
// registre lui donne. Ajouter une vue (muqueuse buccale, organes génitaux
// détaillés…) = ajouter une entrée à VUES, rien d'autre.
//
// ── DROITE ET GAUCHE ────────────────────────────────────────────────────────
//
// Toujours celles du PATIENT. De face, sa droite est à gauche de l'écran ; de
// dos, à droite. Les libellés le disent en toutes lettres et chaque schéma
// porte ses repères « D » et « G » : on ne devine jamais.
//
// ── LES POINTS ──────────────────────────────────────────────────────────────
//
// Une lésion est un point (x, y) rapporté au cadre de sa vue, entre 0 et 1 :
// il reste juste si le dessin est agrandi ou réduit. La zone est enregistrée
// avec lui (on lit « Avant-bras gauche » sans redessiner le schéma).

export type Forme =
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number; rot?: number }
  | { type: 'rect'; x: number; y: number; w: number; h: number; r?: number; rot?: number }
  | { type: 'path'; d: string }

export interface Zone {
  /** Identifiant stable, enregistré en base : [a-z0-9_]. Ne jamais renommer. */
  id: string
  libelle: string
  formes: Forme[]
  /** Photographies floutées par défaut dans les vignettes. */
  sensible?: boolean
}

export interface Repere { x: number; y: number; texte: string }

export interface Vue {
  /** Identifiant stable, enregistré en base : [a-z_]. Ne jamais renommer. */
  id: string
  libelle: string
  largeur: number
  hauteur: number
  /** Dessinées dans l'ordre : une zone « autre » en premier sert de fond
   *  cliquable, les zones précises par-dessus. */
  zones: Zone[]
  reperes: Repere[]
  /** Une phrase sous le schéma (orientation). */
  aide: string
}

// ── Les côtés ───────────────────────────────────────────────────────────────

type Cote = 'd' | 'g'
const COTE: Record<Cote, { m: string; f: string }> = {
  d: { m: 'droit', f: 'droite' },
  g: { m: 'gauche', f: 'gauche' },
}

/** De face, la gauche de l'écran est la droite du patient ; de dos, l'inverse. */
function cotesDe(face: boolean): { gaucheEcran: Cote; droiteEcran: Cote } {
  return face ? { gaucheEcran: 'd', droiteEcran: 'g' } : { gaucheEcran: 'g', droiteEcran: 'd' }
}

const symX = (largeur: number, f: Forme): Forme => {
  if (f.type === 'ellipse') return { ...f, cx: largeur - f.cx, rot: f.rot ? -f.rot : undefined }
  if (f.type === 'rect') return { ...f, x: largeur - f.x - f.w, rot: f.rot ? -f.rot : undefined }
  return f // les chemins ne servent qu'aux zones médianes
}

/** Une paire de zones symétriques (bras, cuisse…) : une forme dessinée à
 *  gauche de l'écran, son reflet à droite, chacune au bon côté du patient. */
function paire(
  largeur: number, face: boolean, base: string, libelle: (c: { m: string; f: string }) => string,
  formesGaucheEcran: Forme[], sensible = false,
): Zone[] {
  const { gaucheEcran, droiteEcran } = cotesDe(face)
  return [
    { id: `${base}_${gaucheEcran}`, libelle: libelle(COTE[gaucheEcran]), formes: formesGaucheEcran, sensible },
    { id: `${base}_${droiteEcran}`, libelle: libelle(COTE[droiteEcran]), formes: formesGaucheEcran.map((f) => symX(largeur, f)), sensible },
  ]
}

function reperesCotes(largeur: number, y: number, face: boolean): Repere[] {
  const { gaucheEcran, droiteEcran } = cotesDe(face)
  return [
    { x: 10, y, texte: gaucheEcran.toUpperCase() },
    { x: largeur - 10, y, texte: droiteEcran.toUpperCase() },
  ]
}

// ── Le corps, face et dos ───────────────────────────────────────────────────

const L_CORPS = 200
const H_CORPS = 430

function corps(face: boolean): Vue {
  const L = L_CORPS
  const p = (base: string, lib: (c: { m: string; f: string }) => string, formes: Forme[], sensible = false) =>
    paire(L, face, base, lib, formes, sensible)
  const zones: Zone[] = [
    face
      ? { id: 'tete', libelle: 'Tête et visage (détail : vue Visage)', formes: [{ type: 'ellipse', cx: 100, cy: 38, rx: 21, ry: 26 }] }
      : { id: 'tete_arriere', libelle: 'Arrière de la tête (détail : vue Cuir chevelu)', formes: [{ type: 'ellipse', cx: 100, cy: 38, rx: 21, ry: 26 }] },
    face
      ? { id: 'cou', libelle: 'Cou (face antérieure)', formes: [{ type: 'rect', x: 91, y: 63, w: 18, h: 15, r: 4 }] }
      : { id: 'nuque', libelle: 'Nuque', formes: [{ type: 'rect', x: 91, y: 63, w: 18, h: 15, r: 4 }] },
    face
      ? { id: 'thorax', libelle: 'Thorax, décolleté', formes: [{ type: 'rect', x: 66, y: 81, w: 68, h: 58, r: 10 }] }
      : { id: 'dos_haut', libelle: 'Haut du dos', formes: [{ type: 'rect', x: 66, y: 81, w: 68, h: 58, r: 10 }] },
    face
      ? { id: 'abdomen', libelle: 'Abdomen', formes: [{ type: 'rect', x: 70, y: 141, w: 60, h: 62, r: 8 }] }
      : { id: 'lombes', libelle: 'Bas du dos (région lombaire)', formes: [{ type: 'rect', x: 70, y: 141, w: 60, h: 62, r: 8 }] },
    ...(face
      ? [
          { id: 'region_genitale', libelle: 'Région génitale', sensible: true, formes: [{ type: 'rect', x: 86, y: 205, w: 28, h: 31, r: 8 } as Forme] },
          ...p('aine', (c) => `Pli inguinal ${c.m}`, [{ type: 'rect', x: 70, y: 205, w: 14, h: 31, r: 6 }]),
        ]
      : p('fesse', (c) => `Fesse ${c.f}`, [{ type: 'rect', x: 70, y: 205, w: 29, h: 34, r: 12 }], true)),
    ...p('epaule', (c) => `Épaule ${c.f}`, [{ type: 'ellipse', cx: 57, cy: 91, rx: 11, ry: 11 }]),
    ...p('bras', (c) => `Bras ${c.m}${face ? '' : ' (face postérieure)'}`, [{ type: 'rect', x: 44, y: 103, w: 16, h: 50, r: 8 }]),
    ...p('avant_bras', (c) => `Avant-bras ${c.m}${face ? '' : ' (face postérieure)'}`, [{ type: 'rect', x: 38, y: 155, w: 15, h: 50, r: 7 }]),
    ...(face
      ? p('paume', (c) => `Paume ${c.f} (détail : vue Mains)`, [{ type: 'ellipse', cx: 43, cy: 219, rx: 9, ry: 13 }])
      : p('dos_main', (c) => `Dos de la main ${c.f} (détail : vue Mains)`, [{ type: 'ellipse', cx: 43, cy: 219, rx: 9, ry: 13 }])),
    ...p('cuisse', (c) => `Cuisse ${c.f}${face ? '' : ' (face postérieure)'}`, [{ type: 'rect', x: 70, y: 240, w: 27, h: 68, r: 12 }]),
    ...(face
      ? p('genou', (c) => `Genou ${c.m}`, [{ type: 'ellipse', cx: 83, cy: 318, rx: 12, ry: 9 }])
      : p('creux_poplite', (c) => `Creux poplité ${c.m}`, [{ type: 'ellipse', cx: 83, cy: 318, rx: 12, ry: 9 }])),
    ...(face
      ? p('jambe', (c) => `Jambe ${c.f} (face antérieure)`, [{ type: 'rect', x: 72, y: 329, w: 22, h: 70, r: 10 }])
      : p('mollet', (c) => `Mollet ${c.m}`, [{ type: 'rect', x: 72, y: 329, w: 22, h: 70, r: 10 }])),
    ...(face
      ? p('pied', (c) => `Dos du pied ${c.m} (détail : vue Pieds)`, [{ type: 'ellipse', cx: 81, cy: 412, rx: 13, ry: 9 }])
      : p('talon', (c) => `Talon ${c.m} (détail : vue Pieds)`, [{ type: 'ellipse', cx: 81, cy: 412, rx: 13, ry: 9 }])),
  ]
  return {
    id: face ? 'face' : 'dos',
    libelle: face ? 'Face' : 'Dos',
    largeur: L, hauteur: H_CORPS, zones,
    reperes: reperesCotes(L, 120, face),
    aide: face
      ? 'Vu de face : la droite du patient est à gauche de l’écran.'
      : 'Vu de dos : la droite du patient est à droite de l’écran.',
  }
}

// ── Le visage ───────────────────────────────────────────────────────────────

function visage(): Vue {
  const L = 200
  const p = (base: string, lib: (c: { m: string; f: string }) => string, formes: Forme[]) => paire(L, true, base, lib, formes)
  return {
    id: 'visage', libelle: 'Visage', largeur: L, hauteur: 240,
    zones: [
      { id: 'visage_autre', libelle: 'Visage (autre)', formes: [{ type: 'ellipse', cx: 100, cy: 118, rx: 62, ry: 84 }] },
      { id: 'front', libelle: 'Front', formes: [{ type: 'rect', x: 58, y: 50, w: 84, h: 30, r: 14 }] },
      ...p('tempe', (c) => `Tempe ${c.f}`, [{ type: 'ellipse', cx: 47, cy: 92, rx: 8, ry: 15 }]),
      ...p('periorbitaire', (c) => `Paupières, œil ${c.m}`, [{ type: 'ellipse', cx: 77, cy: 96, rx: 15, ry: 8 }]),
      { id: 'nez', libelle: 'Nez', formes: [{ type: 'path', d: 'M100 100 L112 140 Q100 147 88 140 Z' }] },
      ...p('joue', (c) => `Joue ${c.f}`, [{ type: 'ellipse', cx: 67, cy: 130, rx: 16, ry: 19 }]),
      { id: 'levres', libelle: 'Lèvres', formes: [{ type: 'ellipse', cx: 100, cy: 161, rx: 19, ry: 7 }] },
      { id: 'menton', libelle: 'Menton', formes: [{ type: 'ellipse', cx: 100, cy: 186, rx: 21, ry: 11 }] },
      ...p('oreille', (c) => `Oreille ${c.f}`, [{ type: 'ellipse', cx: 32, cy: 118, rx: 8, ry: 18 }]),
      { id: 'cou_anterieur', libelle: 'Cou (face antérieure)', formes: [{ type: 'rect', x: 78, y: 207, w: 44, h: 28, r: 8 }] },
    ],
    reperes: reperesCotes(L, 30, true),
    aide: 'Vu de face : la droite du patient est à gauche de l’écran.',
  }
}

// ── Le cuir chevelu, vu de dessus ───────────────────────────────────────────

function cuirChevelu(): Vue {
  const L = 200
  // Vu de dessus, le front en haut : comme si l'on regardait par-dessus
  // l'épaule du patient, sa droite est à droite de l'écran.
  const { gaucheEcran, droiteEcran } = cotesDe(false)
  return {
    id: 'cuir_chevelu', libelle: 'Cuir chevelu', largeur: L, hauteur: 230,
    zones: [
      { id: 'cuir_chevelu_autre', libelle: 'Cuir chevelu (autre)', formes: [{ type: 'ellipse', cx: 100, cy: 118, rx: 68, ry: 88 }] },
      { id: 'frontal', libelle: 'Région frontale (lisière)', formes: [{ type: 'path', d: 'M48 74 Q100 8 152 74 Q100 58 48 74 Z' }] },
      { id: 'vertex', libelle: 'Vertex (sommet)', formes: [{ type: 'ellipse', cx: 100, cy: 112, rx: 26, ry: 26 }] },
      { id: `parietal_${gaucheEcran}`, libelle: `Région pariétale ${COTE[gaucheEcran].f}`, formes: [{ type: 'ellipse', cx: 53, cy: 116, rx: 15, ry: 32 }] },
      { id: `parietal_${droiteEcran}`, libelle: `Région pariétale ${COTE[droiteEcran].f}`, formes: [{ type: 'ellipse', cx: 147, cy: 116, rx: 15, ry: 32 }] },
      { id: 'occipital', libelle: 'Région occipitale', formes: [{ type: 'path', d: 'M50 166 Q100 150 150 166 Q100 226 50 166 Z' }] },
    ],
    reperes: [
      { x: 100, y: 22, texte: 'Front' },
      { x: 100, y: 226, texte: 'Nuque' },
      { x: 14, y: 118, texte: gaucheEcran.toUpperCase() },
      { x: L - 14, y: 118, texte: droiteEcran.toUpperCase() },
    ],
    aide: 'Vu de dessus, le front en haut : la droite du patient est à droite de l’écran.',
  }
}

// ── Les mains : dos et paume, droite et gauche ──────────────────────────────

const DOIGTS = ['pouce', 'index', 'majeur', 'annulaire', 'auriculaire'] as const
const LIB_DOIGT: Record<(typeof DOIGTS)[number], string> = {
  pouce: 'Pouce', index: 'Index', majeur: 'Majeur', annulaire: 'Annulaire', auriculaire: 'Auriculaire',
}

/** Une main dessinée doigts en haut. `pouceAGauche` : le pouce est-il à
 *  gauche de l'écran ? (main droite vue de dos : non ; de paume : oui). */
function main(ox: number, oy: number, cote: Cote, face: 'dos' | 'paume', pouceAGauche: boolean): Zone[] {
  const suffixe = `${face}_${cote}`
  const libMain = `main ${COTE[cote].f}, ${face === 'dos' ? 'dos' : 'paume'}`
  // Les quatre doigts longs, de l'index à l'auriculaire, côté pouce d'abord.
  const longueurs = [36, 41, 38, 30]
  const ordre = pouceAGauche ? [0, 1, 2, 3] : [3, 2, 1, 0]
  const zones: Zone[] = [
    { id: `${face === 'dos' ? 'dos_main' : 'paume'}_${cote}`, libelle: face === 'dos' ? `Dos de la main ${COTE[cote].f}` : `Paume ${COTE[cote].f}`,
      formes: [{ type: 'rect', x: ox, y: oy + 44, w: 58, h: 56, r: 12 }] },
    { id: `poignet_${suffixe}`, libelle: `Poignet ${COTE[cote].m} (${face === 'dos' ? 'face dorsale' : 'face palmaire'})`,
      formes: [{ type: 'rect', x: ox + 8, y: oy + 102, w: 42, h: 16, r: 6 }] },
  ]
  ordre.forEach((iDoigt, position) => {
    const nom = DOIGTS[iDoigt + 1]
    const h = longueurs[iDoigt]
    zones.push({ id: `${nom}_${suffixe}`, libelle: `${LIB_DOIGT[nom]}, ${libMain}`,
      formes: [{ type: 'rect', x: ox + 1 + position * 14.5, y: oy + 42 - h, w: 12, h: h + 4, r: 6 }] })
  })
  zones.push({ id: `pouce_${suffixe}`, libelle: `Pouce, ${libMain}`,
    formes: [{ type: 'ellipse', cx: pouceAGauche ? ox - 8 : ox + 66, cy: oy + 66, rx: 7, ry: 19, rot: pouceAGauche ? 28 : -28 }] })
  return zones
}

function mains(): Vue {
  // Le patient face au médecin, doigts vers le haut. Ligne du haut : il
  // montre le dos de ses mains (pouces vers l'extérieur) ; ligne du bas, ses
  // paumes (pouces vers l'intérieur). Main droite toujours à gauche de l'écran.
  return {
    id: 'mains', libelle: 'Mains', largeur: 320, hauteur: 300,
    zones: [
      ...main(40, 20, 'd', 'dos', true),
      ...main(200, 20, 'g', 'dos', false),
      ...main(40, 168, 'd', 'paume', false),
      ...main(200, 168, 'g', 'paume', true),
    ],
    reperes: [
      { x: 70, y: 146, texte: 'Main droite — dos' }, { x: 230, y: 146, texte: 'Main gauche — dos' },
      { x: 70, y: 296, texte: 'Main droite — paume' }, { x: 230, y: 296, texte: 'Main gauche — paume' },
    ],
    aide: 'Les mains telles que le patient les présente : la droite à gauche de l’écran ; en haut le dos, en bas les paumes.',
  }
}

// ── Les pieds : dos et plante ───────────────────────────────────────────────

function pied(ox: number, oy: number, cote: Cote, face: 'dos' | 'plante', grosOrteilAGauche: boolean): Zone[] {
  const nomPied = `pied ${COTE[cote].m}`
  const orteils: Forme[] = []
  const tailles = [8, 6, 5.5, 5, 4.5]
  let x = grosOrteilAGauche ? ox + 4 : ox + 52
  tailles.forEach((t, i) => {
    if (i > 0) orteils.push({ type: 'ellipse', cx: x, cy: oy + 14 + i * 2, rx: t, ry: t + 1.5 })
    x += (grosOrteilAGauche ? 1 : -1) * (i === 0 ? 14 : 11)
  })
  const zones: Zone[] = face === 'dos'
    ? [{ id: `dos_pied_${cote}`, libelle: `Dos du ${nomPied}`, formes: [{ type: 'rect', x: ox, y: oy + 26, w: 56, h: 84, r: 24 }] },
       { id: `cheville_${cote}`, libelle: `Cheville ${COTE[cote].f}`, formes: [{ type: 'rect', x: ox + 10, y: oy + 112, w: 36, h: 18, r: 7 }] }]
    : [{ id: `plante_${cote}`, libelle: `Plante du ${nomPied}`, formes: [{ type: 'rect', x: ox, y: oy + 26, w: 56, h: 62, r: 22 }] },
       { id: `talon_plantaire_${cote}`, libelle: `Talon ${COTE[cote].m} (face plantaire)`, formes: [{ type: 'ellipse', cx: ox + 28, cy: oy + 104, rx: 22, ry: 17 }] }]
  zones.push({ id: `gros_orteil_${face}_${cote}`, libelle: `Gros orteil, ${nomPied} (${face === 'dos' ? 'dos' : 'plante'})`,
    formes: [{ type: 'ellipse', cx: grosOrteilAGauche ? ox + 6 : ox + 50, cy: oy + 14, rx: 8.5, ry: 10 }] })
  zones.push({ id: `orteils_${face}_${cote}`, libelle: `Autres orteils, ${nomPied} (${face === 'dos' ? 'dos' : 'plante'})`, formes: orteils })
  return zones
}

function pieds(): Vue {
  return {
    id: 'pieds', libelle: 'Pieds', largeur: 320, hauteur: 300,
    zones: [
      // Le patient face au médecin, orteils vers le haut : le gros orteil
      // toujours du côté intérieur (vers l'autre pied), dos comme plante.
      ...pied(52, 8, 'd', 'dos', false),
      ...pied(212, 8, 'g', 'dos', true),
      ...pied(52, 158, 'd', 'plante', false),
      ...pied(212, 158, 'g', 'plante', true),
    ],
    reperes: [
      { x: 80, y: 148, texte: 'Pied droit — dos' }, { x: 240, y: 148, texte: 'Pied gauche — dos' },
      { x: 80, y: 296, texte: 'Pied droit — plante' }, { x: 240, y: 296, texte: 'Pied gauche — plante' },
    ],
    aide: 'Le pied droit à gauche de l’écran ; en haut le dos des pieds, en bas les plantes.',
  }
}

// ── Les ongles ──────────────────────────────────────────────────────────────

const ORTEILS = ['1er orteil', '2e orteil', '3e orteil', '4e orteil', '5e orteil']

function ongles(): Vue {
  const lignes: { cle: string; libelle: string; noms: string[]; cote: Cote }[] = [
    { cle: 'main_d', libelle: 'Main droite', noms: DOIGTS.map((d) => LIB_DOIGT[d].toLowerCase()), cote: 'd' },
    { cle: 'main_g', libelle: 'Main gauche', noms: DOIGTS.map((d) => LIB_DOIGT[d].toLowerCase()), cote: 'g' },
    { cle: 'pied_d', libelle: 'Pied droit', noms: ORTEILS, cote: 'd' },
    { cle: 'pied_g', libelle: 'Pied gauche', noms: ORTEILS, cote: 'g' },
  ]
  const zones: Zone[] = []
  const reperes: Repere[] = []
  lignes.forEach((l, i) => {
    const y = 18 + i * 64
    reperes.push({ x: 52, y: y + 24, texte: l.libelle })
    l.noms.forEach((nom, j) => {
      const large = j === 0 ? 30 : 24
      const x = 104 + j * 42 + (j === 0 ? -3 : 0)
      const estMain = l.cle.startsWith('main')
      zones.push({
        id: `ongle_${l.cle}_${j + 1}`,
        libelle: `Ongle du ${nom}, ${estMain ? 'main' : 'pied'} ${estMain ? COTE[l.cote].f : COTE[l.cote].m}`,
        formes: [{ type: 'rect', x, y, w: large, h: 38, r: 10 }],
      })
      reperes.push({ x: x + large / 2, y: y + 50, texte: String(j + 1) })
    })
  })
  return {
    id: 'ongles', libelle: 'Ongles', largeur: 320, hauteur: 276, zones, reperes,
    aide: 'De 1 (pouce, gros orteil) à 5 (auriculaire, petit orteil).',
  }
}

// ── Le registre ─────────────────────────────────────────────────────────────

export const VUES: Vue[] = [corps(true), corps(false), visage(), cuirChevelu(), mains(), pieds(), ongles()]

const PAR_ID = new Map(VUES.map((v) => [v.id, v]))

export function vueDe(id: string | null | undefined): Vue | null {
  return (id && PAR_ID.get(id)) || null
}

export function zoneDe(vue: string | null | undefined, zone: string | null | undefined): Zone | null {
  const v = vueDe(vue)
  return (v && zone && v.zones.find((z) => z.id === zone)) || null
}

/** « Avant-bras gauche » ; une zone inconnue (vue retirée du registre) reste
 *  lisible plutôt que de disparaître. */
export function libelleZone(vue: string | null | undefined, zone: string | null | undefined): string {
  const z = zoneDe(vue, zone)
  if (z) return z.libelle.replace(/ \(détail : vue [^)]+\)$/, '')
  if (!zone) return ''
  return zone.replace(/_/g, ' ')
}

export function libelleVue(vue: string | null | undefined): string {
  return vueDe(vue)?.libelle ?? (vue ?? '')
}

export function zoneSensible(vue: string | null | undefined, zone: string | null | undefined): boolean {
  return !!zoneDe(vue, zone)?.sensible
}

/** Toutes les zones, pour une liste déroulante : « Face — Thorax, décolleté ». */
export function toutesLesZones(): { vue: string; zone: string; libelle: string }[] {
  const out: { vue: string; zone: string; libelle: string }[] = []
  for (const v of VUES) for (const z of v.zones) out.push({ vue: v.id, zone: z.id, libelle: `${v.libelle} — ${libelleZone(v.id, z.id)}` })
  return out
}

/** Un point rapporté au cadre, borné à [0, 1], arrondi au millième. */
export function pointNormalise(x: number, y: number, vue: Vue): { x: number; y: number } {
  const b = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000
  return { x: b(x / vue.largeur), y: b(y / vue.hauteur) }
}

// ── Les lésions suivies (table lesions_cutanees, v114) ──────────────────────

export interface LesionSuivie {
  id: string
  numero: number | null
  vue: string
  zone: string
  x: number
  y: number
  type: string | null
  description: string | null
  taille: string | null
  decouverte_le: string | null
  consultation_id: string | null
  statut: 'suivie' | 'retiree'
  retiree_le: string | null
  motif_retrait: string | null
  created_at: string
}

export function identifiantLesion(l: Pick<LesionSuivie, 'numero'>): string {
  return l.numero ? `L${l.numero}` : 'L?'
}

/** « L3 · Nævus · Avant-bras gauche · 6 mm » */
export function resumeLesion(l: LesionSuivie): string {
  return [identifiantLesion(l), l.type, libelleZone(l.vue, l.zone), l.taille].filter(Boolean).join(' · ')
}

export function trierLesions(ls: LesionSuivie[]): LesionSuivie[] {
  return [...ls].sort((a, b) => (a.numero ?? 1e9) - (b.numero ?? 1e9))
}

export function lesionsDeLaVue(ls: LesionSuivie[], vue: string): LesionSuivie[] {
  return ls.filter((l) => l.vue === vue)
}

/** Nombre de lésions suivies par vue, pour les onglets du schéma. */
export function compteParVue(ls: LesionSuivie[]): Record<string, number> {
  const c: Record<string, number> = {}
  for (const l of ls) if (l.statut === 'suivie') c[l.vue] = (c[l.vue] ?? 0) + 1
  return c
}

// ── Les photographies cliniques (patient_documents, catégorie photo_clinique)

export const CATEGORIE_PHOTO = 'photo_clinique'

/** Une photo clinique : elle a son onglet, et ne figure ni dans les
 *  documents, ni dans la chronologie, ni à l'impression du dossier. */
export function estPhotoClinique(d: { categorie?: string | null }): boolean {
  return d.categorie === CATEGORIE_PHOTO
}

export interface PhotoClinique {
  id: string
  file_path: string
  file_name: string
  file_size: number | null
  miniature_path: string | null
  date_examen: string | null
  created_at: string
  vue: string | null
  zone: string | null
  lesion_id: string | null
  consultation_id: string | null
  /** Acte pendant lequel la photo a été prise (v116 ; absent avant). */
  acte_id?: string | null
  legende: string | null
  mesure: string | null
  annotations: Repere[] | null
  sensible: boolean
  consentement_id: string | null
  archive_le: string | null
  motif_archive: string | null
}

/** Le jour de prise : la date indiquée, sinon le jour du dépôt. */
export function jourPhoto(p: Pick<PhotoClinique, 'date_examen' | 'created_at'>): string {
  return p.date_examen || p.created_at.slice(0, 10)
}

/** Ordre chronologique : la plus récente d'abord, à jour égal la dernière déposée. */
export function trierPhotos<T extends Pick<PhotoClinique, 'date_examen' | 'created_at'>>(ps: T[]): T[] {
  return [...ps].sort((a, b) => {
    const j = jourPhoto(b).localeCompare(jourPhoto(a))
    return j !== 0 ? j : b.created_at.localeCompare(a.created_at)
  })
}

/** Regroupées par jour de prise, dans l'ordre chronologique inverse. */
export function photosParJour<T extends Pick<PhotoClinique, 'date_examen' | 'created_at'>>(ps: T[]): { jour: string; photos: T[] }[] {
  const out: { jour: string; photos: T[] }[] = []
  for (const p of trierPhotos(ps)) {
    const j = jourPhoto(p)
    const dernier = out[out.length - 1]
    if (dernier && dernier.jour === j) dernier.photos.push(p)
    else out.push({ jour: j, photos: [p] })
  }
  return out
}

/** La comparaison montre toujours la plus ancienne à gauche. */
export function ordonnerPaire<T extends Pick<PhotoClinique, 'date_examen' | 'created_at'>>(a: T, b: T): [T, T] {
  const t = trierPhotos([a, b])
  return [t[1], t[0]]
}

/** « 3 mois d'intervalle », « le même jour », « 12 jours d'intervalle ». */
export function intervalle(jourAvant: string, jourApres: string): string {
  const a = new Date(jourAvant + 'T00:00:00Z').getTime()
  const b = new Date(jourApres + 'T00:00:00Z').getTime()
  if (!Number.isFinite(a) || !Number.isFinite(b)) return ''
  const jours = Math.round(Math.abs(b - a) / 86400000)
  if (jours === 0) return 'le même jour'
  if (jours < 45) return `${jours} jour${jours > 1 ? 's' : ''} d’intervalle`
  const mois = Math.round(jours / 30.44)
  if (mois < 24) return `${mois} mois d’intervalle`
  const ans = Math.round((jours / 365.25) * 10) / 10
  return `${String(ans).replace('.', ',')} ans d’intervalle`
}

/** Pour une lésion : la première et la dernière photo, si elles sont de deux
 *  jours différents — l'« avant / après » qu'on vient chercher. */
export function premiereEtDerniere<T extends Pick<PhotoClinique, 'date_examen' | 'created_at'>>(ps: T[]): [T, T] | null {
  if (ps.length < 2) return null
  const t = trierPhotos(ps)
  const [avant, apres] = [t[t.length - 1], t[0]]
  return jourPhoto(avant) === jourPhoto(apres) ? null : [avant, apres]
}

/** Les repères posés sur une photo : seuls ceux qui ont un sens survivent
 *  (coordonnées entre 0 et 1, texte court). */
export function reperesValides(v: unknown): Repere[] {
  if (!Array.isArray(v)) return []
  const out: Repere[] = []
  for (const r of v) {
    if (!r || typeof r !== 'object') continue
    const { x, y, texte } = r as Record<string, unknown>
    if (typeof x !== 'number' || typeof y !== 'number' || x < 0 || x > 1 || y < 0 || y > 1) continue
    out.push({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, texte: typeof texte === 'string' ? texte.trim().slice(0, 200) : '' })
    if (out.length >= 100) break
  }
  return out
}

/** Le nom du fichier déposé : une date et la zone, jamais le nom du patient. */
export function nomFichierPhoto(jour: string, vue: string | null, zone: string | null, rang: number): string {
  const z = zone ? `-${zone}` : vue ? `-${vue}` : ''
  return `photo-${jour}${z}${rang > 0 ? `-${rang + 1}` : ''}.jpg`.replace(/[^\w.\-]/g, '_')
}

// ── Les consentements (table consentements_photo, v114) ─────────────────────

export interface ConsentementPhoto {
  id: string
  mode: 'oral' | 'ecrit'
  portee: 'suivi' | 'suivi_enseignement'
  recueilli_le: string
  note: string | null
  document_id: string | null
  retire_le: string | null
  motif_retrait: string | null
  created_at: string
}

export const PORTEES: { cle: ConsentementPhoto['portee']; libelle: string }[] = [
  { cle: 'suivi', libelle: 'Le suivi médical seulement (dossier du patient)' },
  { cle: 'suivi_enseignement', libelle: 'Le suivi, et l’enseignement après anonymisation' },
]

/** Le consentement en vigueur : le plus récent qui n'est pas retiré. */
export function consentementActif(cs: ConsentementPhoto[]): ConsentementPhoto | null {
  return [...cs].filter((c) => !c.retire_le)
    .sort((a, b) => b.recueilli_le.localeCompare(a.recueilli_le) || b.created_at.localeCompare(a.created_at))[0] ?? null
}

export function resumeConsentement(c: ConsentementPhoto, formatDate: (d: string) => string): string {
  const mode = c.mode === 'ecrit' ? 'écrit' : 'oral'
  const portee = c.portee === 'suivi' ? 'suivi médical seulement' : 'suivi et enseignement anonymisé'
  return `Consentement ${mode} du ${formatDate(c.recueilli_le)} — ${portee}`
}
