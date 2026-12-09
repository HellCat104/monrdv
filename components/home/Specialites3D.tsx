'use client'

// Les illustrations en relief de la section « Quel spécialiste recherchez-vous ? ».
//
// Choix d'Asmaa (9 déc. 2026) : un relief dessiné en code plutôt qu'un lot
// d'images acheté. La cohérence tient à trois règles communes à tous les
// objets, et partagées avec les maquettes des villes (Monuments.tsx) :
//   - une seule matière, une porcelaine bleutée (blanc, bleu clair, ombre bleue) ;
//   - une seule lumière, venue du haut à gauche (reflet en haut à gauche,
//     ombre en bas à droite) et une ombre de contact sous chaque objet ;
//   - le corail en détail seulement : le cœur, les embouts du stéthoscope,
//     la tétine, les ovaires, l'épiderme.
// Pas d'émoji, pas d'aplats, pas de couleurs vives.

import { useId } from 'react'
import s from './accueil.module.css'

export type CleSpecialite =
  | 'generaliste' | 'pediatre' | 'dentiste' | 'cardiologue' | 'dermatologue'
  | 'ophtalmologue' | 'gynecologue' | 'psychiatre' | 'gastro'

/** Les dégradés de la matière, propres à chaque dessin (identifiants uniques). */
function Matieres({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={`${id}p`} cx="34%" cy="28%" r="78%">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".42" stopColor="#e7f2fb" />
        <stop offset=".8" stopColor="#b6d3ec" />
        <stop offset="1" stopColor="#8cb5da" />
      </radialGradient>
      <radialGradient id={`${id}c`} cx="34%" cy="28%" r="80%">
        <stop offset="0" stopColor="#ffe6de" />
        <stop offset=".38" stopColor="#f9a690" />
        <stop offset=".78" stopColor="#ee7d65" />
        <stop offset="1" stopColor="#cc5843" />
      </radialGradient>
      <radialGradient id={`${id}b`} cx="34%" cy="30%" r="80%">
        <stop offset="0" stopColor="#d3efff" />
        <stop offset=".5" stopColor="#62b5e7" />
        <stop offset="1" stopColor="#1f74ae" />
      </radialGradient>
      <linearGradient id={`${id}t`} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".45" stopColor="#e3effa" />
        <stop offset="1" stopColor="#9fc3e3" />
      </linearGradient>
      <filter id={`${id}f`} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="2.6" />
      </filter>
    </defs>
  )
}

function Ombre({ id, rx = 26 }: { id: string; rx?: number }) {
  return <ellipse className={s.ombreObjet} cx={60} cy={106} rx={rx} ry={4.5} fill="#0b2a44" opacity={0.16} filter={`url(#${id}f)`} />
}

/** Un reflet : ce qui fait passer d'un aplat à un objet. */
function Reflet({ cx, cy, rx, ry, r = 0 }: { cx: number; cy: number; rx: number; ry: number; r?: number }) {
  return <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#fff" opacity={0.7} transform={`rotate(${r} ${cx} ${cy})`} />
}

function Coeur({ id }: { id: string }) {
  // Un cœur anatomique stylisé : pointe vers le bas à gauche, veine cave et
  // tronc pulmonaire en bleu, crosse de l'aorte et ses trois branches.
  return (
    <>
      <Ombre id={id} rx={24} />
      <g className={s.objet}>
        <path d="M42 50 L41 25" stroke={`url(#${id}b)`} strokeWidth={8} strokeLinecap="round" />
        <path d="M58 48 C57 31 62 22 71 22 C80 22 85 30 85 40" fill="none" stroke="#e5765e" strokeWidth={9} strokeLinecap="round" />
        <g stroke="#ec8a73" strokeWidth={3.4} strokeLinecap="round">
          <path d="M64 24 L63 13" /><path d="M70.5 22 L70.5 11" /><path d="M77 23.5 L79 13" />
        </g>
        <path d="M40 48 C30 58 29 76 41 88 C49 96 57 100 61 101 C66 96 78 86 86 72 C92 60 90 48 80 44 C70 40 50 40 40 48 Z" fill={`url(#${id}c)`} />
        <ellipse cx={41} cy={52} rx={10} ry={9} fill="#f5967f" opacity={0.75} />
        <path d="M65 51 C62 43 58 38 50 35" fill="none" stroke={`url(#${id}b)`} strokeWidth={7.5} strokeLinecap="round" />
        <path d="M68 53 C62 66 60 80 61 96" fill="none" stroke="#c85540" strokeWidth={1.8} strokeLinecap="round" opacity={0.5} />
        <path d="M66 64 C72 66 79 63 84 58" fill="none" stroke="#c85540" strokeWidth={1.4} strokeLinecap="round" opacity={0.42} />
        <Reflet cx={44} cy={66} rx={5.5} ry={10} r={24} />
      </g>
    </>
  )
}

function Dent({ id }: { id: string }) {
  return (
    <>
      <Ombre id={id} rx={22} />
      <g className={s.objet}>
        <path d="M37 40 C37 29 48 25 54 29 C57 31 63 31 66 29 C72 25 83 29 83 40 C83 52 79 58 77 66 C75 77 75 93 68 95 C63 96 63 84 60 76 C57 84 57 96 52 95 C45 93 45 77 43 66 C41 58 37 52 37 40 Z" fill={`url(#${id}p)`} />
        <path d="M51 36 C56 41 64 41 69 36" fill="none" stroke="#a9cbe8" strokeWidth={1.8} strokeLinecap="round" />
        <Reflet cx={46} cy={42} rx={4.5} ry={8} r={20} />
      </g>
    </>
  )
}

function Oeil({ id }: { id: string }) {
  return (
    <>
      <Ombre id={id} rx={22} />
      <g className={s.objet}>
        <circle cx={60} cy={60} r={31} fill={`url(#${id}p)`} />
        <ellipse cx={69} cy={58} rx={13.5} ry={14.5} fill={`url(#${id}b)`} />
        <ellipse cx={69} cy={58} rx={13.5} ry={14.5} fill="none" stroke="#1d5f8f" strokeWidth={1.2} opacity={0.6} />
        <ellipse cx={71} cy={58} rx={5.6} ry={6.2} fill="#0b2a44" />
        <circle cx={66} cy={53} r={3} fill="#fff" opacity={0.9} />
        <Reflet cx={44} cy={44} rx={6} ry={9} r={35} />
      </g>
    </>
  )
}

function Cerveau({ id }: { id: string }) {
  return (
    <>
      <Ombre id={id} rx={26} />
      <g className={s.objet}>
        <path d="M62 72 C63 81 63 88 61 96" fill="none" stroke="#a3c4e1" strokeWidth={7} strokeLinecap="round" />
        <ellipse cx={76} cy={76} rx={12} ry={8} fill="#b4d0e8" />
        <path d="M68 75 C73 77 80 77 86 74M69 79 C74 81 80 81 84 79" fill="none" stroke="#93b8da" strokeWidth={1.4} strokeLinecap="round" />
        <path d="M29 61 C25 45 37 30 55 30 C63 26 78 28 86 38 C94 44 94 58 88 66 C84 74 74 76 66 74 C60 78 48 78 42 74 C34 72 29 68 29 61 Z" fill={`url(#${id}p)`} />
        <g fill="none" stroke="#9bbfdf" strokeWidth={2} strokeLinecap="round">
          <path d="M39 49 C45 43 51 50 57 43" />
          <path d="M35 61 C43 57 49 64 57 58 C63 54 69 60 77 54" />
          <path d="M61 36 C63 42 69 42 71 36" />
          <path d="M80 45 C76 50 80 56 86 54" />
          <path d="M47 69 C53 67 57 71 63 69" />
          <path d="M66 45 C70 49 74 47 76 43" />
        </g>
        <Reflet cx={44} cy={42} rx={5} ry={8} r={55} />
      </g>
    </>
  )
}

function Estomac({ id }: { id: string }) {
  // Le « J » de l'estomac : œsophage étroit, grande courbure, duodénum.
  return (
    <>
      <Ombre id={id} rx={26} />
      <g className={s.objet}>
        <path d="M58 12 C58 19 59 26 60 34" fill="none" stroke="#a9c9e5" strokeWidth={8} strokeLinecap="round" />
        <path d="M89 61 C95 57 100 61 99 69 C98 75 94 79 89 81" fill="none" stroke="#a9c9e5" strokeWidth={7} strokeLinecap="round" />
        <path d="M56 32 C56 37 54 41 50 45 C40 55 36 70 44 82 C52 94 72 96 84 86 C92 79 95 69 92 62 C89 56 82 56 78 61 C75 66 72 68 68 66 C64 63 64 56 66 48 C67 42 66 36 64 32 Z" fill={`url(#${id}p)`} />
        <g fill="none" stroke="#a9c9e5" strokeWidth={1.6} strokeLinecap="round">
          <path d="M48 62 C52 68 50 75 54 81" />
          <path d="M60 85 C66 87 73 86 79 82" />
        </g>
        <Reflet cx={47} cy={60} rx={4.5} ry={9} r={22} />
      </g>
    </>
  )
}

function Peau({ id }: { id: string }) {
  // Une coupe de peau en bloc, dans la même projection que les maquettes des villes.
  const x = 26, y = 98, w = 56, d = 40, dx = d * 0.55, dy = d * 0.32
  const couche = (y0: number, h: number, front: string, side: string) => (
    <g>
      <polygon points={`${x + w},${y0} ${x + w + dx},${y0 - dy} ${x + w + dx},${y0 - h - dy} ${x + w},${y0 - h}`} fill={side} />
      <rect x={x} y={y0 - h} width={w} height={h} fill={front} />
    </g>
  )
  return (
    <>
      <Ombre id={id} rx={34} />
      <g className={s.objet}>
        {couche(y, 14, '#d6e7f5', '#adc8e2')}
        {couche(y - 14, 18, '#f4f9fd', '#cfe0ef')}
        {couche(y - 32, 8, '#f6b9a6', '#e49a84')}
        <polygon points={`${x},${y - 40} ${x + w},${y - 40} ${x + w + dx},${y - 40 - dy} ${x + dx},${y - 40 - dy}`} fill="#fcd9cd" />
        {[[36, 90], [48, 93], [62, 89], [74, 92]].map(([cx, cy]) => <ellipse key={cx} cx={cx} cy={cy} rx={4.2} ry={3} fill="#c2d8ec" />)}
        <ellipse cx={52} cy={76} rx={3.6} ry={4.6} fill="#e9a28c" />
        <path d="M52 72 C52 62 53 52 50 38" fill="none" stroke="#0b2a44" strokeWidth={1.8} strokeLinecap="round" />
        <path d="M70 66 C70 58 71 52 74 44" fill="none" stroke="#0b2a44" strokeWidth={1.4} strokeLinecap="round" opacity={0.7} />
      </g>
    </>
  )
}

function Biberon({ id }: { id: string }) {
  return (
    <>
      <Ombre id={id} rx={20} />
      <g className={s.objet}>
        <g transform="rotate(-12 60 64)">
          <path d="M50 38 C50 29 54 23 60 23 C66 23 70 29 70 38 Z" fill={`url(#${id}c)`} />
          <rect x={42} y={37} width={36} height={11} rx={4} fill={`url(#${id}b)`} />
          <rect x={44} y={47} width={32} height={51} rx={13} fill={`url(#${id}t)`} />
          <g stroke="#9fc3e3" strokeWidth={1.6} strokeLinecap="round">
            <path d="M50 60h6M50 69h4M50 78h6M50 87h4" />
          </g>
          <rect x={47} y={50} width={4} height={38} rx={2} fill="#fff" opacity={0.8} />
        </g>
      </g>
    </>
  )
}

function Uterus({ id }: { id: string }) {
  return (
    <>
      <Ombre id={id} rx={28} />
      <g className={s.objet}>
        <g fill="none" stroke="#a9c9e5" strokeWidth={5} strokeLinecap="round">
          <path d="M50 47 C40 40 32 42 28 52" />
          <path d="M70 47 C80 40 88 42 92 52" />
        </g>
        <ellipse cx={31} cy={62} rx={6.5} ry={5} fill={`url(#${id}c)`} />
        <ellipse cx={89} cy={62} rx={6.5} ry={5} fill={`url(#${id}c)`} />
        <path d="M46 46 C46 39 74 39 74 46 C74 61 70 74 66 80 L66 91 C66 96 54 96 54 91 L54 80 C50 74 46 61 46 46 Z" fill={`url(#${id}p)`} />
        <path d="M55 52 C55 62 58 70 60 74 C62 70 65 62 65 52 Z" fill="#c4dbef" />
        <Reflet cx={51} cy={50} rx={3.5} ry={7} r={10} />
      </g>
    </>
  )
}

function Stethoscope({ id }: { id: string }) {
  return (
    <>
      <g className={s.objet}>
        <path d="M44 20 C40 46 46 66 66 70 C86 66 92 46 88 20" fill="none" stroke={`url(#${id}t)`} strokeWidth={6} strokeLinecap="round" />
        <path d="M66 70 C66 90 76 104 92 102 C106 100 108 86 100 79" fill="none" stroke={`url(#${id}t)`} strokeWidth={6.5} strokeLinecap="round" />
        <circle cx={44} cy={19} r={4.2} fill={`url(#${id}c)`} />
        <circle cx={88} cy={19} r={4.2} fill={`url(#${id}c)`} />
        <circle cx={98} cy={72} r={15} fill={`url(#${id}p)`} />
        <circle cx={98} cy={72} r={10} fill="#d7e8f6" />
        <circle cx={98} cy={72} r={10} fill="none" stroke="#9fc3e3" strokeWidth={1.4} />
        <Reflet cx={92} cy={66} rx={3} ry={5} r={35} />
      </g>
    </>
  )
}

const DESSINS: Record<CleSpecialite, (p: { id: string }) => JSX.Element> = {
  generaliste: Stethoscope, pediatre: Biberon, dentiste: Dent, cardiologue: Coeur,
  dermatologue: Peau, ophtalmologue: Oeil, gynecologue: Uterus, psychiatre: Cerveau, gastro: Estomac,
}

export function IllustrationSpecialite({ cle, className }: { cle: CleSpecialite; className?: string }) {
  // `useId` rend « :r3: » ; les deux-points ne passent pas dans `url(#…)`.
  const id = `sp${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const Dessin = DESSINS[cle]
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" className={className}>
      <Matieres id={id} />
      <Dessin id={id} />
    </svg>
  )
}
