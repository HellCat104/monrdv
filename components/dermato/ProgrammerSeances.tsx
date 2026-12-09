'use client'

// PROGRAMMER DES SÉANCES — prendre les rendez-vous d'un protocole (phase 9).
//
// Le même formulaire sert au médecin (onglet Protocoles du dossier) et à
// l'accueil (salle d'attente). Une heure pour toutes les séances cochées,
// chacune à sa date (la date prévue, modifiable). Chaque séance est tentée
// pour elle-même : un créneau pris ou un jour fermé n'empêche pas les
// autres, et l'écran dit lesquelles n'ont pas été programmées, et pourquoi.
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateShort } from '@/lib/utils'
import { dateProposee, libelleNumero } from '@/lib/seances-agenda'
import { CalendarPlus } from 'lucide-react'

export type SeanceAProgrammer = { id: string; numero: number; total: number | null; date_prevue: string }
export type MotifCourt = { id: string; name: string; duration_minutes: number | null }
export type PosteCourt = { id: string; nom: string }
/** Issue d'une demande : tout pris, une partie seulement, ou rien. */
export type IssueProgrammation = 'ok' | 'partiel' | 'echec'

export default function ProgrammerSeances({
  seances, initiales, motifs, postes, medecin, aujourdhui, onTermine, onFermer,
}: {
  seances: SeanceAProgrammer[]
  /** Séances cochées à l'ouverture. */
  initiales: string[]
  motifs: MotifCourt[]
  postes: PosteCourt[]
  /** Le médecin passe par les mêmes routes que l'accueil, en le disant. */
  medecin: boolean
  aujourdhui: string
  /** Appelé après une réponse du serveur, avec la phrase à afficher. */
  onTermine: (message: string, issue: IssueProgrammation) => void
  onFermer: () => void
}) {
  const [lignes, setLignes] = useState(() => [...seances]
    .sort((a, b) => a.numero - b.numero)
    .map((s) => ({ ...s, coche: initiales.includes(s.id), date: dateProposee(s.date_prevue, aujourdhui) })))
  const [heure, setHeure] = useState('')
  const [motif, setMotif] = useState('')
  const [poste, setPoste] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  const cochees = lignes.filter((l) => l.coche)
  const toutes = cochees.length === lignes.length

  async function envoyer() {
    setErreur('')
    if (cochees.length === 0) { setErreur('Cochez au moins une séance.'); return }
    if (!/^\d{2}:\d{2}$/.test(heure)) { setErreur('Indiquez l’heure du rendez-vous.'); return }
    const passee = cochees.find((l) => l.date < aujourdhui)
    if (passee) { setErreur(`La séance ${passee.numero} tombe dans le passé : changez sa date.`); return }
    setEnvoi(true)
    try {
      const res = await fetch(`/api/cabinet/seances${medecin ? '?en_tant_que=medecin' : ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seances: cochees.map((l) => ({ id: l.id, date: l.date })),
          time: heure,
          consultation_type_id: motif || null,
          poste_id: poste || null,
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (res.status === 201 || res.status === 409) {
        const refus = Array.isArray(d.refus) ? d.refus.length : 0
        onTermine(String(d.message ?? ''), res.status !== 201 ? 'echec' : refus > 0 ? 'partiel' : 'ok')
        return
      }
      setErreur(d.error || 'Les rendez-vous n’ont pas pu être pris.')
    } catch {
      setErreur('La connexion a été coupée avant la réponse : certains rendez-vous ont peut-être été pris. Vérifiez l’agenda avant de réessayer.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <div className="rounded-xl border border-primary-200 bg-primary-50/40 p-3 space-y-3">
      <p className="text-sm font-semibold text-gray-900 flex items-center gap-2">
        <CalendarPlus className="h-4 w-4 text-primary-600" /> Prendre les rendez-vous
      </p>

      <ul className="space-y-1.5">
        {lignes.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2 min-w-[9rem]">
              <input
                type="checkbox" checked={l.coche}
                onChange={(e) => setLignes((ls) => ls.map((x) => (x.id === l.id ? { ...x, coche: e.target.checked } : x)))}
              />
              <span className="text-gray-800">{libelleNumero(l.numero, l.total)}</span>
            </label>
            <Input
              type="date" className="w-auto h-8 text-sm" value={l.date} min={aujourdhui} disabled={!l.coche}
              aria-label={`Date de la séance ${l.numero}`}
              onChange={(e) => setLignes((ls) => ls.map((x) => (x.id === l.id ? { ...x, date: e.target.value } : x)))}
            />
            {l.date_prevue !== l.date && (
              <span className="text-[11px] text-gray-500">prévue le {formatDateShort(l.date_prevue)}</span>
            )}
          </li>
        ))}
      </ul>
      {lignes.length > 1 && (
        <button type="button" className="text-xs text-primary-700 hover:underline"
          onClick={() => setLignes((ls) => ls.map((x) => ({ ...x, coche: !toutes })))}>
          {toutes ? 'Tout décocher' : `Cocher les ${lignes.length} séances`}
        </button>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-gray-600 space-y-1">
          <span className="block">Heure</span>
          <Input type="time" className="w-28 h-9" value={heure} onChange={(e) => setHeure(e.target.value)} />
        </label>
        {motifs.length > 0 && (
          <label className="text-xs text-gray-600 space-y-1 min-w-0">
            <span className="block">Motif (durée)</span>
            <select value={motif} onChange={(e) => setMotif(e.target.value)}
              className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm max-w-[16rem]">
              <option value="">Durée habituelle</option>
              {motifs.map((m) => (
                <option key={m.id} value={m.id}>{m.name}{m.duration_minutes ? ` (${m.duration_minutes} min)` : ''}</option>
              ))}
            </select>
          </label>
        )}
        {postes.length > 1 && (
          <label className="text-xs text-gray-600 space-y-1">
            <span className="block">Poste</span>
            <select value={poste} onChange={(e) => setPoste(e.target.value)}
              className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm">
              <option value="">Non précisé</option>
              {postes.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
            </select>
          </label>
        )}
      </div>

      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      <p className="text-[11px] text-gray-500">
        Le patient reçoit la confirmation habituelle par e-mail s’il en a un (sans le motif), puis le rappel de la veille.
      </p>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={envoyer} disabled={envoi}>
          {envoi ? 'Enregistrement…' : cochees.length > 1 ? `Prendre ${cochees.length} rendez-vous` : 'Prendre le rendez-vous'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onFermer} disabled={envoi}>Fermer</Button>
      </div>
    </div>
  )
}
