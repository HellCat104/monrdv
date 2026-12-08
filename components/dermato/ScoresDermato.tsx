'use client'

// Les scores validés saisis pendant la consultation. Chaque score se remplit
// case par case ; tant qu'une case obligatoire est vide, il n'a PAS de valeur
// (« incomplet : 3 cases ») — on ne complète jamais par 0. La méthode et sa
// référence sont affichées sous chaque score.

import { useId, useState } from 'react'
import { Plus, X, BookOpen } from 'lucide-react'
import {
  SCORES, definitionScore, calculerScore, formatNombre, LIMITE_SCORES,
  type Champ, type ScoreSaisi, type TypeScore,
} from '@/lib/scores-dermato'

function permise(c: Champ, v: number): boolean {
  if (!Number.isFinite(v) || v < c.min || v > c.max) return false
  if (c.valeurs) return c.valeurs.includes(v)
  const pas = c.pas ?? 1
  return Math.abs(v / pas - Math.round(v / pas)) < 1e-9
}

function ChampScore({ c, valeur, onChange }: { c: Champ; valeur: number | undefined; onChange: (v: number | undefined) => void }) {
  const [brut, setBrut] = useState(valeur === undefined ? '' : String(valeur).replace('.', ','))
  const id = useId()
  if (c.echelle || c.valeurs) {
    const options = c.valeurs ?? Object.keys(c.echelle ?? {}).map(Number)
    return (
      <label className="block text-xs text-gray-600">
        <span className="block mb-0.5">{c.libelle}{c.facultatif && <span className="text-gray-400"> (facultatif)</span>}</span>
        <select value={valeur === undefined ? '' : String(valeur)} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          className={`w-full rounded-lg border px-2 py-1.5 text-sm bg-white ${valeur === undefined && !c.facultatif ? 'border-amber-200' : 'border-gray-200'}`}>
          <option value="">—</option>
          {options.map((o) => (
            <option key={o} value={o}>{c.echelle?.[o] ?? formatNombre(o)}</option>
          ))}
        </select>
      </label>
    )
  }
  const invalide = brut.trim() !== '' && valeur === undefined
  return (
    <label htmlFor={id} className="block text-xs text-gray-600">
      <span className="block mb-0.5">{c.libelle}{c.facultatif && <span className="text-gray-400"> (facultatif)</span>}</span>
      <input id={id} inputMode="decimal" value={brut}
        onChange={(e) => {
          setBrut(e.target.value)
          const t = e.target.value.trim().replace(',', '.')
          const n = t === '' ? NaN : Number(t)
          onChange(t !== '' && permise(c, n) ? n : undefined)
        }}
        className={`w-full rounded-lg border px-2 py-1.5 text-sm ${invalide ? 'border-red-300 bg-red-50' : valeur === undefined && !c.facultatif ? 'border-amber-200' : 'border-gray-200'}`} />
      {invalide && <span className="text-[11px] text-red-600">Entre {formatNombre(c.min)} et {formatNombre(c.max)}{c.pas && c.pas !== 1 ? `, par pas de ${formatNombre(c.pas)}` : c.pas === 1 ? ', nombre entier' : ''}.</span>}
      {c.aide && <span className="block text-[11px] text-gray-400">{c.aide}</span>}
    </label>
  )
}

function CarteScore({ s, onChange, onRetirer }: { s: ScoreSaisi; onChange: (s: ScoreSaisi) => void; onRetirer: () => void }) {
  const def = definitionScore(s.type)
  const [reference, setReference] = useState(false)
  if (!def) return null
  const calc = calculerScore(s)
  const groupes: { titre: string | null; champs: Champ[] }[] = []
  for (const c of def.champs) {
    const g = groupes[groupes.length - 1]
    if (g && g.titre === (c.groupe ?? null)) g.champs.push(c)
    else groupes.push({ titre: c.groupe ?? null, champs: [c] })
  }
  const majChamp = (cle: string, v: number | undefined) => {
    const donnees = { ...s.donnees }
    if (v === undefined) delete donnees[cle]; else donnees[cle] = v
    onChange({ ...s, donnees })
  }
  // PASI / EASI : une région indemne se remplit d'un clic (surface 0, signes 0).
  const regions = s.type === 'pasi' || s.type === 'easi'
  const indemne = (prefixe: string) => {
    const donnees = { ...s.donnees }
    for (const c of def.champs) if (c.cle.startsWith(prefixe + '_')) donnees[c.cle] = 0
    onChange({ ...s, donnees })
  }

  return (
    <div className="border border-gray-200 rounded-xl p-3 space-y-3 bg-white">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-800">{def.nom} <span className="font-normal text-gray-400 text-xs">· {def.sousTitre}</span></p>
          <p className="text-[11px] text-gray-500">{def.consigne}</p>
        </div>
        <button type="button" onClick={onRetirer} title="Retirer ce score" className="text-gray-300 hover:text-red-500"><X className="h-4 w-4" /></button>
      </div>

      {def.options?.map((op) => (
        <div key={op.cle} className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-gray-600 mr-1">{op.libelle} :</span>
          {op.valeurs.map((w) => {
            const on = s.options?.[op.cle] === w.valeur
            return (
              <button key={w.valeur} type="button" aria-pressed={on}
                onClick={() => onChange({ ...s, options: { ...(s.options ?? {}), [op.cle]: w.valeur } })}
                className={`px-2.5 py-1 rounded-lg border ${on ? 'bg-primary-500 border-primary-500 text-white' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                {w.libelle}
              </button>
            )
          })}
        </div>
      ))}

      <div className="space-y-3">
        {groupes.map((g, gi) => {
          const prefixe = g.champs[0]?.cle.split('_')[0]
          return (
            <fieldset key={gi} className="space-y-1.5">
              {g.titre && (
                <legend className="text-xs font-medium text-gray-700 flex items-center gap-2 w-full">
                  {g.titre}
                  {regions && prefixe && (
                    <button type="button" onClick={() => indemne(prefixe)} className="text-[11px] font-normal text-primary-600 hover:underline">
                      Région indemne
                    </button>
                  )}
                </legend>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {g.champs.map((c) => (
                  <ChampScore key={c.cle}
                    c={c} valeur={s.donnees[c.cle]} onChange={(v) => majChamp(c.cle, v)} />
                ))}
              </div>
            </fieldset>
          )
        })}
      </div>

      <div className={`rounded-lg px-3 py-2 text-sm ${calc.complet ? 'bg-primary-50 text-primary-900' : 'bg-amber-50 text-amber-900'}`} aria-live="polite">
        {calc.complet ? (
          <>
            <strong>{calc.resultat.texte}</strong>
            {calc.resultat.classe && <span> — {calc.resultat.classe}</span>}
            {calc.resultat.complement && <span className="block text-xs mt-0.5">{calc.resultat.complement}</span>}
          </>
        ) : (
          <>Incomplet : {calc.manquants.length} case{calc.manquants.length > 1 ? 's' : ''} à remplir. Aucune valeur n’est calculée sur une saisie partielle.</>
        )}
      </div>
      <button type="button" onClick={() => setReference((x) => !x)} className="text-[11px] text-gray-400 hover:text-gray-600 flex items-center gap-1">
        <BookOpen className="h-3 w-3" /> Méthode et référence
      </button>
      {reference && <p className="text-[11px] text-gray-500">{def.reference}</p>}
    </div>
  )
}

export default function ScoresDermato({ valeur, onChange, suggeres = [] }: {
  valeur: ScoreSaisi[]
  onChange: (v: ScoreSaisi[]) => void
  /** Les scores à proposer en premier (selon la trame posée). */
  suggeres?: TypeScore[]
}) {
  const ordre = [...SCORES].sort((a, b) => Number(suggeres.includes(b.type)) - Number(suggeres.includes(a.type)))
  return (
    <div className="space-y-2">
      {valeur.map((s, i) => (
        <CarteScore key={i} s={s}
          onChange={(n) => onChange(valeur.map((x, j) => (j === i ? n : x)))}
          onRetirer={() => onChange(valeur.filter((_, j) => j !== i))} />
      ))}
      {valeur.length < LIMITE_SCORES && (
        <div className="flex flex-wrap gap-1.5">
          {ordre.map((d) => (
            <button key={d.type} type="button" onClick={() => onChange([...valeur, { type: d.type, donnees: {} }])}
              className={`text-xs px-2.5 py-1 rounded-lg border flex items-center gap-1 ${suggeres.includes(d.type) ? 'border-primary-300 text-primary-700 bg-primary-50' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
              <Plus className="h-3 w-3" /> {d.nom}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
