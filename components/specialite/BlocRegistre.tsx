'use client'

// Un REGISTRE de gestes dans la carte « Suivi » (compléments GestiCab, 15 déc.
// 2026) : les infiltrations du rhumatologue. Chaque geste est noté une fois,
// daté, jamais modifié — une erreur s'annule. Ce qui mérite attention sur
// l'ensemble (une 3e infiltration du même genou dans l'année) s'affiche en
// orange au-dessus de la liste.
import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { formatDateShort } from '@/lib/utils'
import type { FaitSuivi, RegistreSuivi } from '@/lib/specialites'

const VISIBLES = 5

export default function BlocRegistre({ registre, faits, aujourdhui, onNoter, onAnnuler }: {
  registre: RegistreSuivi
  faits: FaitSuivi[]
  aujourdhui: string
  onNoter: (donnees: Record<string, unknown>, jour: string) => Promise<boolean>
  onAnnuler: (id: string) => Promise<void>
}) {
  const entrees = faits
    .filter((f) => f.type === `registre:${registre.cle}` && !f.annule_le)
    .sort((a, b) => b.fait_le.localeCompare(a.fait_le) || b.created_at.localeCompare(a.created_at))
  const signaux = registre.signaux?.(entrees.map((e) => ({ jour: e.fait_le, donnees: e.donnees ?? {} })), aujourdhui) ?? []
  const [saisie, setSaisie] = useState(false)
  const [tout, setTout] = useState(false)
  const [jour, setJour] = useState(aujourdhui)
  const [brouillon, setBrouillon] = useState<Record<string, string>>({})
  const [enCours, setEnCours] = useState(false)
  const vide = !registre.champs.some((c) => (brouillon[c.cle] ?? '').trim())

  async function noter() {
    setEnCours(true)
    const donnees = Object.fromEntries(Object.entries(brouillon).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
    const ok = await onNoter(donnees, jour)
    setEnCours(false)
    if (ok) { setSaisie(false); setBrouillon({}); setJour(aujourdhui) }
  }

  return (
    <div className="border-t border-gray-100 pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-gray-400">{registre.titre}</p>
        <button onClick={() => setSaisie(!saisie)} className="text-xs text-primary-600 hover:underline flex items-center gap-1">
          {saisie ? <><X className="h-3 w-3" /> Fermer</> : <><Plus className="h-3 w-3" /> {registre.ajout}</>}
        </button>
      </div>

      {signaux.map((s) => (
        <p key={s} className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-1.5">{s}</p>
      ))}

      {saisie && (
        <div className="rounded-lg bg-gray-50 p-3 space-y-2">
          <label className="text-[11px] text-gray-500 flex items-center gap-2">
            Le
            <input type="date" value={jour} max={aujourdhui} onChange={(e) => setJour(e.target.value)}
              className="border border-gray-200 rounded-md px-2 py-1 text-sm bg-white" />
          </label>
          {registre.champs.map((c) => (
            <div key={c.cle}>
              <p className="text-[11px] text-gray-500 mb-1">{c.label}</p>
              {c.choix ? (
                <div className="flex flex-wrap gap-1.5">
                  {c.choix.map((v) => (
                    <button key={v} type="button"
                      onClick={() => setBrouillon((b) => ({ ...b, [c.cle]: b[c.cle] === v ? '' : v }))}
                      className={`text-xs rounded-full border px-2.5 py-1 transition ${brouillon[c.cle] === v ? 'bg-primary-500 border-primary-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'}`}>
                      {v}
                    </button>
                  ))}
                </div>
              ) : (
                <input type="text" value={brouillon[c.cle] ?? ''} placeholder={c.aide}
                  onChange={(e) => setBrouillon((b) => ({ ...b, [c.cle]: e.target.value }))}
                  className="w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm bg-white" />
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <button disabled={vide || enCours} onClick={noter}
              className="text-xs font-medium rounded-md bg-primary-500 text-white px-3 py-1.5 disabled:opacity-40">
              {enCours ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button onClick={() => setSaisie(false)} className="text-xs text-gray-500 hover:underline">Annuler</button>
          </div>
        </div>
      )}

      {entrees.length === 0 ? (
        !saisie && <p className="text-sm text-gray-400">Aucune entrée.</p>
      ) : (
        <ul className="space-y-1">
          {(tout ? entrees : entrees.slice(0, VISIBLES)).map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
              <span className="text-gray-800">
                <span className="text-gray-400 text-xs">{formatDateShort(e.fait_le)} · </span>
                {registre.ligne(e.donnees ?? {})}
              </span>
              <button onClick={() => { if (window.confirm('Annuler cette entrée (notée par erreur) ?')) onAnnuler(e.id) }}
                className="shrink-0 text-[11px] text-gray-400 hover:text-red-600 hover:underline">Annuler</button>
            </li>
          ))}
          {entrees.length > VISIBLES && (
            <li><button onClick={() => setTout(!tout)} className="text-xs text-primary-600 hover:underline">
              {tout ? 'Voir moins' : `Voir les ${entrees.length}`}
            </button></li>
          )}
        </ul>
      )}
    </div>
  )
}
