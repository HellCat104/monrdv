'use client'

// L'évolution des scores d'un patient, consultation après consultation : la
// première mesure, la dernière, l'écart en %, et pour le PASI la réponse
// PASI 50/75/90/100 — définie exactement comme l'amélioration par rapport à
// la première mesure. Des chiffres, pas une interprétation : rien n'y dit
// « efficace » ou « échec ».
//
// Les valeurs sont RECALCULÉES depuis les éléments saisis (lib/scores-dermato).

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { TrendingDown, TrendingUp, Minus, LineChart } from 'lucide-react'
import { formatDateFr } from '@/lib/utils'
import { SCORES, serieDeScores, variationDepuisDebut, reponsePasi, formatNombre, type PointScore, type TypeScore } from '@/lib/scores-dermato'

type Consultation = { id: string; date_consultation: string; statut: string; scores: unknown }

function Courbe({ points, max }: { points: PointScore[]; max: number }) {
  if (points.length < 2) return null
  const l = 160, h = 36
  const xs = points.map((_, i) => (i / (points.length - 1)) * (l - 8) + 4)
  const ys = points.map((p) => h - 4 - (p.valeur / max) * (h - 8))
  return (
    <svg width={l} height={h} viewBox={`0 0 ${l} ${h}`} aria-hidden className="shrink-0">
      <line x1="4" y1={h - 4} x2={l - 4} y2={h - 4} className="stroke-gray-200" strokeWidth="1" />
      <polyline points={xs.map((x, i) => `${x},${ys[i]}`).join(' ')} fill="none" className="stroke-primary-500" strokeWidth="1.5" />
      {xs.map((x, i) => <circle key={i} cx={x} cy={ys[i]} r="2" className="fill-primary-500" />)}
    </svg>
  )
}

export default function EvolutionScores({ patientId }: { patientId: string }) {
  const supabase = createClient()
  const [consultations, setConsultations] = useState<Consultation[] | null>(null)

  useEffect(() => {
    let actif = true
    supabase.from('consultations').select('id, date_consultation, statut, scores')
      .eq('patient_id', patientId).not('scores', 'is', null).order('date_consultation')
      .then(({ data, error }) => { if (actif) setConsultations(error ? null : ((data ?? []) as Consultation[])) })
    return () => { actif = false }
  }, [supabase, patientId])

  if (!consultations) return null
  type Serie = { cle: string; nom: string; type: TypeScore; max: number; points: PointScore[] }
  const series = SCORES.flatMap((d): Serie[] => d.type === 'scorad'
    ? [
        { cle: 'scorad', nom: 'SCORAD', type: d.type, max: 103, points: serieDeScores(consultations, 'scorad') },
        { cle: 'scorad_objectif', nom: 'SCORAD objectif', type: d.type, max: 83, points: serieDeScores(consultations, 'scorad', 'objectif') },
      ]
    : [{ cle: d.type, nom: d.nom, type: d.type, max: d.max, points: serieDeScores(consultations, d.type as TypeScore) }],
  ).filter((x) => x.points.length > 0)
  if (series.length === 0) return null

  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-semibold text-primary-600 flex items-center gap-1.5"><LineChart className="h-4 w-4" /> Évolution des scores</h3>
      <ul className="divide-y divide-gray-50">
        {series.map(({ cle, nom, type, max, points }) => {
          const dernier = points[points.length - 1]
          const v = variationDepuisDebut(points)
          const rep = type === 'pasi' ? reponsePasi(points) : null
          const Icone = v === null || v === 0 ? Minus : v < 0 ? TrendingDown : TrendingUp
          return (
            <li key={cle} className="py-2 flex items-center gap-3 flex-wrap">
              <div className="min-w-[8rem]">
                <p className="text-sm font-medium text-gray-800">{nom}</p>
                <p className="text-[11px] text-gray-400">{points.length} mesure{points.length > 1 ? 's' : ''}</p>
              </div>
              <Courbe points={points} max={max} />
              <div className="text-xs text-gray-700">
                <p><strong>{formatNombre(dernier.valeur)}</strong> le {formatDateFr(dernier.date)}</p>
                {points.length > 1 && (
                  <p className="text-gray-500 flex items-center gap-1">
                    <Icone className="h-3 w-3" />
                    depuis {formatNombre(points[0].valeur)} le {formatDateFr(points[0].date)}
                    {v !== null && <> · écart {v > 0 ? '+' : '−'}{formatNombre(Math.abs(v))} %</>}
                    {rep && <span className="ml-1 text-[11px] font-semibold text-primary-700 bg-primary-50 rounded px-1">{rep} atteint</span>}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="text-[11px] text-gray-400">
        Valeurs recalculées depuis les éléments saisis à chaque consultation (brouillons compris). L’écart se mesure depuis la première mesure enregistrée ; il ne constitue pas une interprétation.
      </p>
    </div>
  )
}
