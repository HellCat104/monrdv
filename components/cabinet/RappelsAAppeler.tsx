'use client'

// « Patients à rappeler » — dans la salle d'attente de la SECRÉTAIRE
// (BRANCHE DERMATOLOGIE, phase 9).
//
// Les rappels de suivi programmés par le médecin (revoir dans 6 mois,
// contrôle après traitement, suivi d'un examen) arrivent à échéance : c'est
// l'accueil qui appelle. L'encart montre le nom, le téléphone et la date —
// jamais le motif du rappel, qui est une information médicale.
//
// « À appeler » : le patient n'a pas d'e-mail, personne d'autre ne le
// préviendra. Les autres ont reçu (ou vont recevoir) l'e-mail automatique.
import { jourMarocDe } from '@/lib/finances-dermato'
import { useCallback, useEffect, useState } from 'react'
import { formatDateShort } from '@/lib/utils'
import { PhoneCall } from 'lucide-react'

type Rappel = {
  id: string
  due_date: string
  status: 'pending' | 'a_rappeler'
  patient?: { first_name?: string | null; last_name?: string | null; phone?: string | null } | null
}

export default function RappelsAAppeler() {
  const [rappels, setRappels] = useState<Rappel[]>([])
  const [peutTraiter, setPeutTraiter] = useState(false)
  const [erreur, setErreur] = useState('')
  const jour = jourMarocDe(new Date().toISOString())

  const charger = useCallback(async () => {
    try {
      const res = await fetch('/api/cabinet/rappels')
      if (!res.ok) return
      const d = await res.json()
      setRappels(d.rappels ?? [])
      setPeutTraiter(!!d.peutTraiter)
    } catch { /* hors ligne : l'encart attend le prochain chargement */ }
  }, [])
  useEffect(() => { charger() }, [charger])

  async function traiter(id: string) {
    setErreur('')
    const res = await fetch('/api/cabinet/rappels', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    }).catch(() => null)
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => ({})) : {}
      setErreur((d as { error?: string }).error || 'Le rappel n’a pas pu être marqué traité.')
      charger()
      return
    }
    setRappels((liste) => liste.filter((r) => r.id !== id))
  }

  if (rappels.length === 0 && !erreur) return null

  // Ceux qu'aucun e-mail ne préviendra d'abord.
  const tries = [...rappels].sort((a, b) =>
    (a.status === 'a_rappeler' ? 0 : 1) - (b.status === 'a_rappeler' ? 0 : 1) || a.due_date.localeCompare(b.due_date))

  return (
    <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-3">
      <p className="text-sm font-semibold text-sky-900 flex items-center gap-2 mb-2">
        <PhoneCall className="h-4 w-4" /> Patients à rappeler ({rappels.length})
      </p>
      {erreur && <p className="text-sm text-red-600 mb-1">{erreur}</p>}
      <div className="space-y-1">
        {tries.map((r) => {
          const nom = `${r.patient?.first_name ?? ''} ${r.patient?.last_name ?? ''}`.trim() || 'Patient'
          const echu = r.due_date <= jour
          return (
            <div key={r.id} className="flex items-center gap-2 flex-wrap text-sm text-sky-950">
              <span className="font-medium">{nom}</span>
              {r.patient?.phone && <a href={`tel:${r.patient.phone}`} className="text-sky-800 hover:underline">{r.patient.phone}</a>}
              <span className={`text-xs ${echu ? 'text-red-600 font-medium' : 'text-sky-700'}`}>
                · rappel {echu ? 'dû depuis le' : 'prévu le'} {formatDateShort(r.due_date)}
              </span>
              {r.status === 'a_rappeler' && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-100 text-red-700" title="Pas d’e-mail : seul le cabinet peut le prévenir">
                  à appeler
                </span>
              )}
              {peutTraiter && (
                <button onClick={() => traiter(r.id)}
                  className="ml-auto text-xs font-semibold bg-sky-200/70 hover:bg-sky-200 rounded-lg px-2 py-1">
                  Traité
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
