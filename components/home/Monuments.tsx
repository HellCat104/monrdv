// Les monuments des cartes « villes » de l'accueil, dessinés en relief.
//
// Parti pris (choix d'Asmaa, 9 déc. 2026) : pas de photographies, mais des
// images en 3D, dessinées ici en code. Chaque ville est une MAQUETTE
// d'architecte : même matière (plâtre blanc, ombres bleutées), même lumière
// (venue de l'avant gauche), même socle, même projection. C'est cette règle
// commune qui fait une collection, et non huit images disparates.
//
// Le corail n'apparaît qu'une fois par maquette, en détail (soleil, jamour,
// coupole du phare, drapeau…) ; Fès n'en a pas, ses zelliges bleus suffisent.
//
// Aucune image à télécharger : rien qui retarde l'affichage sur téléphone, et
// aucun décalage de mise en page au chargement (le dessin occupe déjà sa
// place). Le SVG garde ses proportions (`meet`) et se pose en bas de la carte :
// le ciel est le fond CSS de la carte, et le nom de la ville s'y lit sans voile.

import type { CleVille } from '@/lib/villes-accueil'
import s from './accueil.module.css'

type Teinte = { top: string; front: string; side: string }

const PIERRE: Teinte = { top: '#ffffff', front: '#eef4fa', side: '#cbdcec' }
const ZELLIGE: Teinte = { top: '#a6d6f3', front: '#4aa3dc', side: '#2f80b8' }
const SOCLE: Teinte = { top: '#e2edf7', front: '#cfe0ef', side: '#b4cbe0' }
const COLLINE: Teinte = { top: '#dce8f4', front: '#bfd5ea', side: '#a2bfdb' }
const CORAIL = '#ef7f66'
const CREUX = '#b3cbe0'
const CREUX_FOND = '#86a7c6'
const EAU = '#c4e5f7'
const VAGUE = '#9fd0ee'
const PALME = '#8ec5dd'
const PALME_OMBRE = '#5ea5c8'
const OMBRE_PORTEE = '#9fbbd6'

// Projection oblique : la profondeur part vers la droite et vers le haut.
const DX = 0.55
const DY = 0.32

/** Un parallélépipède : face avant, flanc droit (ombré), dessus (éclairé). */
function Bloc({ x, y, w, h, d, t = PIERRE }: { x: number; y: number; w: number; h: number; d: number; t?: Teinte }) {
  const dx = d * DX
  const dy = d * DY
  return (
    <g>
      <polygon points={`${x},${y - h} ${x + w},${y - h} ${x + w + dx},${y - h - dy} ${x + dx},${y - h - dy}`} fill={t.top} />
      <polygon points={`${x + w},${y} ${x + w + dx},${y - dy} ${x + w + dx},${y - h - dy} ${x + w},${y - h}`} fill={t.side} />
      <rect x={x} y={y - h} width={w} height={h} fill={t.front} />
    </g>
  )
}

/** Ombre portée au sol, vers l'arrière droit (lumière de l'avant gauche). */
function OmbrePortee({ x, y, w, d, long }: { x: number; y: number; w: number; d: number; long: number }) {
  const dx = d * DX
  const dy = d * DY
  return <polygon points={`${x + w},${y} ${x + w + long},${y - long * 0.12} ${x + w + long + dx},${y - dy - long * 0.12} ${x + w + dx},${y - dy}`} fill={OMBRE_PORTEE} opacity={0.35} />
}

/** Arc outrepassé (en fer à cheval), l'arc des portes marocaines. */
function arc(cx: number, base: number, w: number, h: number): string {
  const r = w * 0.56
  const yc = base - h + r
  const ys = yc + Math.sqrt(r * r - (w / 2) * (w / 2))
  return `M${cx - w / 2},${base} L${cx - w / 2},${ys} A${r},${r} 0 1 1 ${cx + w / 2},${ys} L${cx + w / 2},${base} Z`
}

/** Une ouverture : le tableau droit éclairé, le fond dans l'ombre. */
function Ouverture({ cx, base, w, h, fond = CREUX_FOND, bord = CREUX }: { cx: number; base: number; w: number; h: number; fond?: string; bord?: string }) {
  return (
    <g>
      <path d={arc(cx, base, w, h)} fill={bord} />
      <path d={arc(cx - w * 0.08, base, w * 0.84, h - w * 0.08)} fill={fond} />
    </g>
  )
}

/** Merlons le long de l'arête avant d'un mur. */
function Merlons({ x, y, w, n, h = 7, d = 6, t = PIERRE }: { x: number; y: number; w: number; n: number; h?: number; d?: number; t?: Teinte }) {
  const pas = w / n
  const mw = pas * 0.58
  return <g>{Array.from({ length: n }, (_, i) => <Bloc key={i} x={x + i * pas + (pas - mw) / 2} y={y} w={mw} h={h} d={d} t={t} />)}</g>
}

/** Dessine sur le flanc droit d'un bloc : u le long de la profondeur, v vers le haut (négatif). */
function SurFlanc({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return <g transform={`matrix(${DX},${-DY},0,1,${x},${y})`}>{children}</g>
}

function Colonne({ x, y, w = 9, h }: { x: number; y: number; w?: number; h: number }) {
  return (
    <g>
      <rect x={x} y={y - h} width={w} height={h} fill={PIERRE.front} />
      <rect x={x + w * 0.55} y={y - h} width={w * 0.45} height={h} fill={PIERRE.side} />
      <ellipse cx={x + w / 2} cy={y - h} rx={w / 2} ry={w * 0.24} fill={PIERRE.top} />
    </g>
  )
}

function Coupole({ cx, y, r, t = PIERRE }: { cx: number; y: number; r: number; t?: Teinte }) {
  return (
    <g>
      <path d={`M${cx - r},${y} A${r},${r} 0 0 1 ${cx + r},${y} Z`} fill={t.front} />
      <path d={`M${cx},${y - r} A${r},${r} 0 0 1 ${cx + r},${y} L${cx},${y} Z`} fill={t.side} />
    </g>
  )
}

function Palmier({ x, y, h, k = 1 }: { x: number; y: number; h: number; k?: number }) {
  const tx = x + 6 * k
  const ty = y - h
  const palme = (angle: number, long: number, c: string) => {
    const a = (angle * Math.PI) / 180
    const ex = tx + Math.cos(a) * long
    const ey = ty + Math.sin(a) * long
    const mx = tx + Math.cos(a) * long * 0.5
    const my = ty + Math.sin(a) * long * 0.5 - 9
    return <path d={`M${tx},${ty} Q${mx - 4},${my - 3} ${ex},${ey} Q${mx + 3},${my + 5} ${tx},${ty} Z`} fill={c} />
  }
  return (
    <g>
      <path d={`M${x},${y} Q${x + 1 * k},${y - h * 0.55} ${tx},${ty}`} stroke={PIERRE.side} strokeWidth={4} fill="none" strokeLinecap="round" />
      {palme(-160, 26, PALME_OMBRE)}
      {palme(-20, 26, PALME_OMBRE)}
      {palme(-120, 24, PALME)}
      {palme(-60, 24, PALME)}
      {palme(160, 22, PALME)}
      {palme(20, 22, PALME)}
      {palme(-90, 18, PALME)}
    </g>
  )
}

/** Le socle commun : une maquette posée, et son ombre douce. */
function Socle({ eau = false }: { eau?: boolean }) {
  // Dessus du socle : avant (60,256)-(330,256), arrière (98.5,233.6)-(368.5,233.6).
  return (
    <g>
      <ellipse cx={212} cy={276} rx={166} ry={10} fill="#0b2a44" opacity={0.07} />
      <Bloc x={60} y={270} w={270} h={14} d={70} t={SOCLE} />
      {eau && (
        <g>
          <polygon points="77.3,245.9 347.3,245.9 368.5,233.6 98.5,233.6" fill={EAU} />
          <path d="M118 241h16M166 238h22M232 242h14M292 238h20M322 243h12" stroke={VAGUE} strokeWidth={2} strokeLinecap="round" />
        </g>
      )}
    </g>
  )
}

/* ── Les huit maquettes ─────────────────────────────────────────────────── */

function Rabat() {
  const colonnes = (y: number, xs: number[], hs: number[]) => xs.map((x, i) => <Colonne key={x} x={x} y={y} h={hs[i % hs.length]} />)
  return (
    <g>
      <Socle />
      <circle cx={322} cy={96} r={13} fill={CORAIL} />
      {colonnes(240, [92, 114, 136, 286, 308, 330], [14, 22, 10, 18, 12, 20])}
      <OmbrePortee x={162} y={246} w={68} d={64} long={56} />
      {/* La tour : massive, carrée, inachevée — le sommet est plat. */}
      <Bloc x={162} y={246} w={68} h={128} d={64} />
      <rect x={178} y={128} width={36} height={22} fill="none" stroke={CREUX} strokeWidth={1.4} />
      <path d="M178 139l9-11 9 11 9-11 9 11M178 150l9-11 9 11 9-11 9 11" fill="none" stroke={CREUX} strokeWidth={1.2} />
      <Ouverture cx={196} base={178} w={14} h={24} />
      <rect x={193} y={188} width={6} height={12} fill={CREUX_FOND} />
      <path d={arc(196, 246, 30, 40)} fill="none" stroke={CREUX} strokeWidth={2} />
      <SurFlanc x={230} y={246}>
        <Ouverture cx={32} base={-70} w={14} h={24} fond="#7194b6" bord="#a5bfd6" />
        <rect x={29} y={-112} width={6} height={12} fill="#7194b6" />
      </SurFlanc>
      {colonnes(254, [70, 94, 118, 290, 314], [16, 10, 24, 12, 18])}
    </g>
  )
}

function Casablanca() {
  return (
    <g>
      <Socle eau />
      {/* La salle de prière, au toit de tuiles vertes (bleues ici). */}
      <Bloc x={86} y={250} w={124} h={26} d={40} t={{ top: '#8fcaec', front: PIERRE.front, side: PIERRE.side }} />
      {[100, 118, 136, 154, 172, 190].map((cx) => <Ouverture key={cx} cx={cx} base={250} w={10} h={17} />)}
      <OmbrePortee x={224} y={248} w={32} d={32} long={40} />
      {/* Le minaret, élancé, avec sa bande de zelliges. */}
      <Bloc x={224} y={248} w={32} h={124} d={32} />
      <rect x={232} y={138} width={16} height={64} fill={ZELLIGE.front} />
      <path d="M232 154l8-8 8 8M232 170l8-8 8 8M232 186l8-8 8 8M232 202l8-8 8 8" fill="none" stroke="#9fd3f2" strokeWidth={1.2} />
      <Ouverture cx={240} base={228} w={10} h={16} />
      <SurFlanc x={256} y={248}>
        <rect x={8} y={-110} width={16} height={64} fill={ZELLIGE.side} />
      </SurFlanc>
      <Merlons x={224} y={124} w={32} n={4} h={6} d={5} />
      <Bloc x={236.4} y={121.4} w={16} h={20} d={16} />
      <Ouverture cx={244.4} base={115} w={7} h={11} />
      <Coupole cx={248.8} y={98.8} r={6.5} />
      <line x1={248.8} y1={92} x2={248.8} y2={80} stroke={CORAIL} strokeWidth={1.6} />
      <circle cx={248.8} cy={88} r={2.6} fill={CORAIL} />
      <circle cx={248.8} cy={83.4} r={2} fill={CORAIL} />
    </g>
  )
}

function Marrakech() {
  return (
    <g>
      <Socle />
      <g transform="translate(36 0)">
      <Palmier x={96} y={238} h={64} />
      <Palmier x={312} y={238} h={46} k={-1} />
      <OmbrePortee x={172} y={248} w={50} d={50} long={48} />
      {/* La Koutoubia : registres d'arcs, réseau de losanges, lanternon. */}
      <Bloc x={172} y={248} w={50} h={118} d={50} />
      <rect x={180} y={146} width={34} height={22} fill="none" stroke={CREUX} strokeWidth={1.3} />
      <path d="M180 157l8.5-11 8.5 11 8.5-11 8.5 11M180 168l8.5-11 8.5 11 8.5-11 8.5 11" fill="none" stroke={CREUX} strokeWidth={1.1} />
      {[184, 193, 202, 211].map((cx) => <path key={cx} d={arc(cx, 142, 6, 8)} fill={CREUX} />)}
      <Ouverture cx={190} base={194} w={9} h={16} />
      <Ouverture cx={204} base={194} w={9} h={16} />
      <path d={arc(197, 236, 24, 32)} fill="none" stroke={CREUX} strokeWidth={2} />
      <SurFlanc x={222} y={248}>
        <Ouverture cx={18} base={-54} w={9} h={16} fond="#7194b6" bord="#a5bfd6" />
        <Ouverture cx={32} base={-54} w={9} h={16} fond="#7194b6" bord="#a5bfd6" />
      </SurFlanc>
      <Merlons x={172} y={130} w={50} n={5} h={7} d={5} />
      <Bloc x={192.2} y={125.8} w={24} h={24} d={24} />
      <Ouverture cx={204.2} base={120} w={8} h={13} />
      <Merlons x={192.2} y={101.8} w={24} n={3} h={4} d={4} />
      <Coupole cx={210.8} y={96} r={7} />
      <line x1={210.8} y1={89} x2={210.8} y2={68} stroke={PIERRE.side} strokeWidth={1.4} />
      <circle cx={210.8} cy={86} r={3.6} fill={CORAIL} />
      <circle cx={210.8} cy={79.4} r={3} fill={CORAIL} />
      <circle cx={210.8} cy={73.8} r={2.4} fill={CORAIL} />
      <Palmier x={262} y={256} h={52} k={-1} />
      </g>
    </g>
  )
}

function Tanger() {
  return (
    <g>
      <Socle eau />
      <Bloc x={330} y={236} w={18} h={8} d={10} t={COLLINE} />
      <Bloc x={92} y={252} w={98} h={32} d={44} />
      <Merlons x={92} y={220} w={98} n={8} h={6} d={5} />
      {[110, 132, 154].map((cx) => <Ouverture key={cx} cx={cx} base={240} w={10} h={15} />)}
      <rect x={172} y={232} width={10} height={20} fill={CREUX_FOND} />
      {/* Le phare du cap Spartel : tour carrée, galerie, lanterne. Décalé à
          droite pour laisser la place au nom du lieu. */}
      <g transform="translate(18 0)">
      <OmbrePortee x={212} y={250} w={34} d={34} long={44} />
      <Bloc x={212} y={250} w={34} h={96} d={34} />
      {[176, 200, 224].map((y) => <rect key={y} x={226} y={y} width={6} height={11} fill={CREUX_FOND} />)}
      <Bloc x={204.25} y={155.6} w={44} h={5} d={44} />
      <Bloc x={222.85} y={146.76} w={20} h={20} d={20} t={{ top: PIERRE.top, front: '#d6f0fd', side: '#a8d6ef' }} />
      <path d="M229.5 127v20M236.2 127v20" stroke={PIERRE.side} strokeWidth={1.2} />
      <rect x={229} y={134} width={8} height={7} fill={CORAIL} opacity={0.85} />
      <Coupole cx={238.35} y={123.6} r={11} t={{ top: CORAIL, front: CORAIL, side: '#d4634d' }} />
      <line x1={238.35} y1={112.6} x2={238.35} y2={104} stroke={PIERRE.side} strokeWidth={1.6} />
      </g>
    </g>
  )
}

function Fes() {
  return (
    <g>
      <Socle />
      {/* Les minarets aperçus derrière la porte. */}
      <Bloc x={150} y={236} w={16} h={84} d={16} />
      <Bloc x={153.4} y={152} w={10} h={12} d={10} />
      <Coupole cx={161.2} y={138.4} r={4} />
      <Bloc x={252} y={234} w={14} h={68} d={14} />
      <Merlons x={252} y={166} w={14} n={2} h={4} d={3} />
      <OmbrePortee x={118} y={252} w={164} d={24} long={30} />
      {/* Bab Boujloud : façade de zelliges bleus, trois arcs. */}
      <Bloc x={118} y={252} w={164} h={74} d={24} t={{ top: PIERRE.top, front: ZELLIGE.front, side: ZELLIGE.side }} />
      <clipPath id="fes-zellige"><rect x={124} y={186} width={152} height={64} /></clipPath>
      <g clipPath="url(#fes-zellige)" stroke="#7cc0ea" strokeWidth={1} opacity={0.75}>
        {Array.from({ length: 22 }, (_, i) => <line key={`a${i}`} x1={100 + i * 10} y1={186} x2={140 + i * 10} y2={250} />)}
        {Array.from({ length: 22 }, (_, i) => <line key={`b${i}`} x1={140 + i * 10} y1={186} x2={100 + i * 10} y2={250} />)}
      </g>
      <rect x={118} y={178} width={164} height={8} fill={PIERRE.front} />
      <polygon points="282,186 295.2,178.3 295.2,170.3 282,178" fill={PIERRE.side} />
      <Merlons x={118} y={178} w={164} n={11} h={7} d={6} />
      {[152, 248].map((cx) => (
        <g key={cx}>
          <rect x={cx - 17} y={204} width={34} height={48} fill="none" stroke="#d7eefc" strokeWidth={1.4} />
          <Ouverture cx={cx} base={252} w={22} h={38} fond="#3d6f96" bord="#8fbcdc" />
        </g>
      ))}
      <rect x={174} y={190} width={52} height={62} fill="none" stroke="#d7eefc" strokeWidth={1.6} />
      <Ouverture cx={200} base={252} w={38} h={54} fond="#3d6f96" bord="#8fbcdc" />
    </g>
  )
}

function Agadir() {
  return (
    <g>
      <Socle eau />
      <circle cx={318} cy={140} r={11} fill={CORAIL} />
      <Palmier x={74} y={254} h={48} />
      {/* La colline d'Oufella, son inscription, la kasbah au sommet. */}
      <polygon points="95,252 305,252 265,200 135,200" fill={COLLINE.front} />
      <polygon points="305,252 338,232.8 284.8,188.5 265,200" fill={COLLINE.side} />
      <polygon points="135,200 265,200 284.8,188.5 154.8,188.5" fill={COLLINE.top} />
      <text x={200} y={238} textAnchor="middle" direction="rtl" fontSize={15} fontWeight={700} fill="#ffffff" style={{ fontFamily: 'Geeza Pro, Noto Naskh Arabic, Arial, sans-serif' }}>الله الوطن الملك</text>
      <Bloc x={150} y={198} w={100} h={16} d={24} />
      <Merlons x={150} y={182} w={100} n={9} h={6} d={5} />
      <Ouverture cx={200} base={198} w={11} h={13} />
      <Bloc x={140} y={201} w={16} h={26} d={16} />
      <Merlons x={140} y={175} w={16} n={2} h={5} d={4} />
      <Bloc x={244} y={201} w={16} h={26} d={16} />
      <Merlons x={244} y={175} w={16} n={2} h={5} d={4} />
    </g>
  )
}

function Meknes() {
  return (
    <g>
      <Socle />
      <OmbrePortee x={136} y={246} w={128} d={30} long={30} />
      {/* Bab Mansour : la grande porte, ses bastions, son décor. */}
      <Bloc x={136} y={246} w={128} h={92} d={30} />
      <Merlons x={136} y={154} w={128} n={12} h={7} d={6} />
      <rect x={146} y={160} width={108} height={7} fill={ZELLIGE.front} />
      <rect x={168} y={172} width={64} height={74} fill="none" stroke={CREUX} strokeWidth={2} />
      <path d={arc(200, 246, 54, 70)} fill="#a6d6f3" />
      <Ouverture cx={200} base={246} w={44} h={62} />
      <circle cx={200} cy={168} r={3.2} fill={CORAIL} />
      <path d="M150 180h12M150 186h12M238 180h12M238 186h12" stroke={CREUX} strokeWidth={1.4} />
      {[104, 258].map((x) => (
        <g key={x}>
          <OmbrePortee x={x} y={256} w={38} d={40} long={16} />
          <Bloc x={x} y={256} w={38} h={72} d={40} />
          <Merlons x={x} y={184} w={38} n={4} h={6} d={5} />
          <Ouverture cx={x + 19} base={222} w={12} h={20} />
          <rect x={x + 6} y={194} width={26} height={5} fill={ZELLIGE.front} />
        </g>
      ))}
    </g>
  )
}

function Oujda() {
  return (
    <g>
      <Socle />
      <Palmier x={128} y={232} h={74} />
      <Bloc x={70} y={250} w={96} h={40} d={20} />
      <Merlons x={70} y={210} w={96} n={8} h={6} d={5} />
      <Bloc x={234} y={250} w={66} h={40} d={20} />
      <Merlons x={234} y={210} w={66} n={5} h={6} d={5} />
      <OmbrePortee x={164} y={252} w={72} d={30} long={26} />
      {/* Bab Sidi Abdelwahab : la porte dans les remparts. */}
      <Bloc x={164} y={252} w={72} h={70} d={30} />
      <Merlons x={164} y={182} w={72} n={6} h={7} d={6} />
      <rect x={172} y={190} width={56} height={6} fill={CREUX} />
      <Ouverture cx={200} base={252} w={30} h={46} />
      <line x1={226} y1={175} x2={226} y2={146} stroke={PIERRE.side} strokeWidth={1.8} />
      <path d="M226 147h16l-3 6 3 6h-16z" fill={CORAIL} />
      <Bloc x={296} y={254} w={26} h={58} d={26} />
      <Merlons x={296} y={196} w={26} n={3} h={6} d={5} />
      <rect x={306} y={214} width={6} height={10} fill={CREUX_FOND} />
      <Palmier x={70} y={256} h={52} />
    </g>
  )
}

const SCENES: Record<CleVille, () => JSX.Element> = {
  rabat: Rabat, casablanca: Casablanca, marrakech: Marrakech, tanger: Tanger,
  fes: Fes, agadir: Agadir, meknes: Meknes, oujda: Oujda,
}

/** `className` : réglage propre à une carte (Casablanca, en hauteur, s'agrandit). */
export function Monument({ cle, className = '' }: { cle: CleVille; className?: string }) {
  const Scene = SCENES[cle]
  // Cadrage serré sur les maquettes : le ciel est le fond de la carte, pas du dessin.
  return (
    <svg viewBox="40 40 330 250" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" className={`absolute inset-0 w-full h-full origin-bottom ${className}`}>
      <g className={s.maquette}><Scene /></g>
    </svg>
  )
}
