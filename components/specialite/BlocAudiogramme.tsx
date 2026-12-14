'use client'

// L'audiogramme tonal dans la carte « Suivi — ORL » (compléments GestiCab,
// 15 déc. 2026). Le dernier audiogramme dessiné, le précédent en pointillé
// dessous pour comparer ; la perte moyenne et son degré en une ligne ; une
// saisie de six fréquences par oreille. OD en rouge (ronds), OG en bleu
// (croix) : la convention que tout ORL lit sans légende.
import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { formatDateShort } from '@/lib/utils'
import type { FaitSuivi } from '@/lib/specialites'
import {
  FREQUENCES, SEUIL_MIN, SEUIL_MAX, perteMoyenne, resumeAudiogramme, lireSaisie,
  type DonneesAudiogramme, type Oreille,
} from '@/lib/audiogramme'

const ROUGE = '#dc2626'
const BLEU = '#2563eb'

export default function BlocAudiogramme({ faits, aujourdhui, onEnregistrer, onAnnuler }: {
  faits: FaitSuivi[]
  aujourdhui: string
  /** Enregistre l'audiogramme et ses deux moyennes. Vrai si c'est fait. */
  onEnregistrer: (donnees: DonneesAudiogramme, jour: string, moyennes: { od: number | null; og: number | null }) => Promise<boolean>
  onAnnuler: (id: string) => Promise<void>
}) {
  const liste = useMemo(() => faits
    .filter((f) => f.type === 'audiogramme' && !f.annule_le)
    .sort((a, b) => b.fait_le.localeCompare(a.fait_le) || b.created_at.localeCompare(a.created_at)), [faits])
  const dernier = liste[0]
  const precedent = liste[1]
  const [saisie, setSaisie] = useState(false)

  return (
    <div className="border-t border-gray-100 pt-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-gray-400">Audiogramme tonal</p>
        <button onClick={() => setSaisie(!saisie)} className="text-xs text-primary-600 hover:underline flex items-center gap-1">
          {saisie ? <><X className="h-3 w-3" /> Fermer</> : <><Plus className="h-3 w-3" /> Nouvel audiogramme</>}
        </button>
      </div>

      {saisie && (
        <Saisie aujourdhui={aujourdhui} onAnnuler={() => setSaisie(false)}
          onValider={async (d, jour) => {
            const ok = await onEnregistrer(d, jour, { od: perteMoyenne(d.od), og: perteMoyenne(d.og) })
            if (ok) setSaisie(false)
          }} />
      )}

      {dernier ? (
        <>
          <p className="text-sm text-gray-800">
            {resumeAudiogramme(dernier.donnees as unknown as DonneesAudiogramme)}
            <span className="text-[11px] text-gray-400"> — le {formatDateShort(dernier.fait_le)}</span>
          </p>
          {precedent && (
            <p className="text-[11px] text-gray-500">
              Précédent ({formatDateShort(precedent.fait_le)}) : {resumeAudiogramme(precedent.donnees as unknown as DonneesAudiogramme)}
            </p>
          )}
          <Graphique dernier={dernier.donnees as unknown as DonneesAudiogramme}
            precedent={precedent?.donnees as unknown as DonneesAudiogramme | undefined} />
          <button onClick={() => { if (window.confirm('Annuler cet audiogramme (saisi par erreur) ?')) onAnnuler(dernier.id) }}
            className="text-[11px] text-gray-400 hover:text-red-600 hover:underline">Annuler cet audiogramme</button>
        </>
      ) : !saisie && (
        <p className="text-sm text-gray-400">Aucun audiogramme saisi.</p>
      )}
    </div>
  )
}

// ── Le graphique ───────────────────────────────────────────────────────────

const L = 320, H = 210, G = 34, D = 10, HAUT = 10, BAS = 22
const x = (i: number) => G + (i * (L - G - D)) / (FREQUENCES.length - 1)
const y = (db: number) => HAUT + ((db - SEUIL_MIN) * (H - HAUT - BAS)) / (SEUIL_MAX - SEUIL_MIN)

function points(s: DonneesAudiogramme[Oreille] | undefined): { i: number; db: number }[] {
  return FREQUENCES.map((f, i) => ({ i, db: s?.[String(f)] })).filter((p): p is { i: number; db: number } => typeof p.db === 'number')
}

function Courbe({ s, couleur, oreille, pale }: { s: DonneesAudiogramme[Oreille] | undefined; couleur: string; oreille: Oreille; pale?: boolean }) {
  const pts = points(s)
  if (pts.length === 0) return null
  return (
    <g opacity={pale ? 0.35 : 1}>
      <polyline fill="none" stroke={couleur} strokeWidth={1.5} strokeDasharray={pale ? '4 3' : undefined}
        points={pts.map((p) => `${x(p.i)},${y(p.db)}`).join(' ')} />
      {pts.map((p) => oreille === 'od'
        ? <circle key={p.i} cx={x(p.i)} cy={y(p.db)} r={4} fill="white" stroke={couleur} strokeWidth={1.5} />
        : <g key={p.i} stroke={couleur} strokeWidth={1.5}>
            <line x1={x(p.i) - 4} y1={y(p.db) - 4} x2={x(p.i) + 4} y2={y(p.db) + 4} />
            <line x1={x(p.i) - 4} y1={y(p.db) + 4} x2={x(p.i) + 4} y2={y(p.db) - 4} />
          </g>)}
    </g>
  )
}

function Graphique({ dernier, precedent }: { dernier: DonneesAudiogramme; precedent?: DonneesAudiogramme }) {
  const graduations = [0, 20, 40, 60, 80, 100, 120]
  return (
    <div>
      <svg viewBox={`0 0 ${L} ${H}`} className="w-full max-w-md" role="img"
        aria-label={`Audiogramme : ${resumeAudiogramme(dernier)}`}>
        {/* Zone d'audition normale (jusqu'à 20 dB). */}
        <rect x={G} y={y(SEUIL_MIN)} width={L - G - D} height={y(20) - y(SEUIL_MIN)} fill="#f0fdf4" />
        {graduations.map((g) => (
          <g key={g}>
            <line x1={G} x2={L - D} y1={y(g)} y2={y(g)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={G - 5} y={y(g) + 3} fontSize={9} textAnchor="end" fill="#9ca3af">{g}</text>
          </g>
        ))}
        {FREQUENCES.map((f, i) => (
          <g key={f}>
            <line x1={x(i)} x2={x(i)} y1={y(SEUIL_MIN)} y2={y(SEUIL_MAX)} stroke="#f3f4f6" strokeWidth={1} />
            <text x={x(i)} y={H - 6} fontSize={9} textAnchor="middle" fill="#9ca3af">{f >= 1000 ? `${f / 1000}k` : f}</text>
          </g>
        ))}
        <text x={4} y={HAUT + 2} fontSize={8} fill="#9ca3af">dB</text>
        {precedent && <><Courbe s={precedent.od} couleur={ROUGE} oreille="od" pale /><Courbe s={precedent.og} couleur={BLEU} oreille="og" pale /></>}
        <Courbe s={dernier.od} couleur={ROUGE} oreille="od" />
        <Courbe s={dernier.og} couleur={BLEU} oreille="og" />
      </svg>
      <p className="text-[10px] text-gray-400">
        <span style={{ color: ROUGE }}>○ OD</span> · <span style={{ color: BLEU }}>× OG</span> · conduction aérienne, en dB HL
        {precedent && ' · en pointillé : le précédent'}
      </p>
    </div>
  )
}

// ── La saisie ───────────────────────────────────────────────────────────────

function Saisie({ aujourdhui, onValider, onAnnuler }: {
  aujourdhui: string
  onValider: (d: DonneesAudiogramme, jour: string) => Promise<void>
  onAnnuler: () => void
}) {
  const [jour, setJour] = useState(aujourdhui)
  const [brut, setBrut] = useState<Record<Oreille, Record<string, string>>>({ od: {}, og: {} })
  const [enCours, setEnCours] = useState(false)
  const { donnees, erreurs } = lireSaisie(brut)
  const moyennes = { od: perteMoyenne(donnees.od), og: perteMoyenne(donnees.og) }
  const vide = Object.keys(donnees.od).length + Object.keys(donnees.og).length === 0

  return (
    <div className="rounded-lg bg-gray-50 p-3 space-y-2">
      <label className="text-[11px] text-gray-500 flex items-center gap-2">
        Fait le
        <input type="date" value={jour} max={aujourdhui} onChange={(e) => setJour(e.target.value)}
          className="border border-gray-200 rounded-md px-2 py-1 text-sm bg-white" />
      </label>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr>
              <th className="pr-1.5 text-left font-normal text-gray-400">Hz</th>
              {FREQUENCES.map((f) => <th key={f} className="px-0.5 font-normal text-gray-500">{f >= 1000 ? `${f / 1000}k` : f}</th>)}
            </tr>
          </thead>
          <tbody>
            {(['od', 'og'] as const).map((o) => (
              <tr key={o}>
                <td className="pr-1.5 font-medium" style={{ color: o === 'od' ? ROUGE : BLEU }}>{o.toUpperCase()}</td>
                {FREQUENCES.map((f) => (
                  <td key={f} className="px-0.5 py-0.5">
                    <input inputMode="numeric" aria-label={`${o.toUpperCase()} ${f} Hz`} value={brut[o][String(f)] ?? ''}
                      onChange={(e) => setBrut((b) => ({ ...b, [o]: { ...b[o], [String(f)]: e.target.value } }))}
                      className="w-9 border border-gray-200 rounded px-0.5 py-1 text-center bg-white" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-700">
        Moyenne : <span style={{ color: ROUGE }}>OD {moyennes.od != null ? `${moyennes.od} dB` : '—'}</span>
        {' · '}<span style={{ color: BLEU }}>OG {moyennes.og != null ? `${moyennes.og} dB` : '—'}</span>
      </p>
      <p className="text-[10px] text-gray-400">Seuils en dB HL. Moyenne de 500, 1000, 2000 et 4000 Hz (BIAP).</p>
      {erreurs.length > 0 && <p className="text-xs text-red-700">{erreurs.join(' · ')}</p>}
      <div className="flex gap-2">
        <button disabled={vide || erreurs.length > 0 || enCours}
          onClick={async () => { setEnCours(true); await onValider(donnees, jour); setEnCours(false) }}
          className="text-xs font-medium rounded-md bg-primary-500 text-white px-3 py-1.5 disabled:opacity-40">
          {enCours ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button onClick={onAnnuler} className="text-xs text-gray-500 hover:underline">Annuler</button>
      </div>
    </div>
  )
}
