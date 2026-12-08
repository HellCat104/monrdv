'use client'

// Le dessin d'une vue du registre (lib/cartographie). Il ne connaît aucune
// vue en particulier : il trace les zones qu'on lui donne, les repères, et
// les lésions numérotées. Un clic sur une zone renvoie la zone et le point,
// rapporté au cadre (0..1).
import { useRef } from 'react'
import { pointNormalise, identifiantLesion, type Forme, type LesionSuivie, type Vue } from '@/lib/cartographie'

function trace(f: Forme, props: React.SVGProps<SVGElement>, cle: string) {
  if (f.type === 'ellipse') {
    return <ellipse key={cle} cx={f.cx} cy={f.cy} rx={f.rx} ry={f.ry}
      transform={f.rot ? `rotate(${f.rot} ${f.cx} ${f.cy})` : undefined} {...(props as React.SVGProps<SVGEllipseElement>)} />
  }
  if (f.type === 'rect') {
    return <rect key={cle} x={f.x} y={f.y} width={f.w} height={f.h} rx={f.r ?? 0}
      transform={f.rot ? `rotate(${f.rot} ${f.x + f.w / 2} ${f.y + f.h / 2})` : undefined} {...(props as React.SVGProps<SVGRectElement>)} />
  }
  return <path key={cle} d={f.d} {...(props as React.SVGProps<SVGPathElement>)} />
}

export default function SchemaCorps({
  vue, lesions, zoneActive, lesionActive, onZone, onLesion, enAttenteDePoint = false,
}: {
  vue: Vue
  lesions: LesionSuivie[]
  /** Zone mise en évidence (survol d'une carte, formulaire ouvert). */
  zoneActive?: string | null
  lesionActive?: string | null
  onZone?: (zone: string, point: { x: number; y: number }) => void
  onLesion?: (id: string) => void
  /** Le curseur invite à poser un point (nouvelle lésion, replacement). */
  enAttenteDePoint?: boolean
}) {
  const svg = useRef<SVGSVGElement>(null)

  function clic(e: React.MouseEvent<SVGElement>, zone: string) {
    if (!onZone || !svg.current) return
    const m = svg.current.getScreenCTM()
    if (!m) return
    const p = svg.current.createSVGPoint()
    p.x = e.clientX; p.y = e.clientY
    const q = p.matrixTransform(m.inverse())
    onZone(zone, pointNormalise(q.x, q.y, vue))
  }

  // Le rayon d'une pastille suit la taille du cadre : lisible sur le corps
  // entier comme sur un ongle.
  const r = Math.max(5.5, Math.min(vue.largeur, vue.hauteur) / 34)

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${vue.largeur} ${vue.hauteur}`}
      className={`w-full h-auto select-none ${enAttenteDePoint ? 'cursor-crosshair' : ''}`}
      role="img"
      aria-label={`Schéma : ${vue.libelle}`}
    >
      {vue.zones.map((z) => {
        const active = zoneActive === z.id
        return (
          <g key={z.id} onClick={(e) => clic(e, z.id)} className={onZone ? 'cursor-pointer' : undefined}>
            <title>{z.libelle.replace(/ \(détail : vue [^)]+\)$/, '')}</title>
            {z.formes.map((f, i) => trace(f, {
              className: `transition-colors ${active ? 'fill-primary-100 stroke-primary-500' : 'fill-rose-50 stroke-rose-300 hover:fill-primary-50 hover:stroke-primary-400'}`,
              strokeWidth: 1.2,
            }, `${z.id}-${i}`))}
          </g>
        )
      })}
      {vue.reperes.map((r, i) => (
        <text key={i} x={r.x} y={r.y} textAnchor="middle" className="fill-gray-400 pointer-events-none"
          style={{ fontSize: r.texte.length <= 2 ? 11 : 9, fontWeight: 600 }}>
          {r.texte}
        </text>
      ))}
      {lesions.map((l) => {
        const cx = l.x * vue.largeur, cy = l.y * vue.hauteur
        const active = lesionActive === l.id
        const retiree = l.statut === 'retiree'
        return (
          <g key={l.id} onClick={(e) => { e.stopPropagation(); onLesion?.(l.id) }} className="cursor-pointer">
            <title>{identifiantLesion(l)}{l.type ? ` · ${l.type}` : ''}</title>
            <circle cx={cx} cy={cy} r={active ? r * 1.25 : r}
              className={retiree ? 'fill-gray-300 stroke-white' : active ? 'fill-primary-600 stroke-white' : 'fill-rose-600 stroke-white'}
              strokeWidth={1.5} />
            <text x={cx} y={cy} dy="0.35em" textAnchor="middle" className="fill-white pointer-events-none"
              style={{ fontSize: r * (String(l.numero ?? '?').length > 1 ? 0.95 : 1.15), fontWeight: 700 }}>
              {l.numero ?? '?'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
