'use client'

// « Séances à programmer » — dans la salle d'attente, chez la secrétaire et
// chez le médecin (BRANCHE DERMATOLOGIE, phase 9).
//
// Une séance de protocole prévue sans rendez-vous est une séance que personne
// n'a réservée. L'encart les montre avec le téléphone du patient — le geste
// attendu est d'appeler — et permet de prendre les rendez-vous d'ici.
//
// N'existe que dans un cabinet de dermatologie, et seulement s'il y a quelque
// chose à faire : une carte vide apprend à ne plus regarder cette zone.
import { jourMarocDe } from '@/lib/finances-dermato'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { formatDateShort } from '@/lib/utils'
import { aProgrammer, libelleNumero, libelleHeure, LIBELLES_ETAT_AGENDA, type EtatAgenda } from '@/lib/seances-agenda'
import ProgrammerSeances, { type IssueProgrammation, type MotifCourt, type PosteCourt } from '@/components/dermato/ProgrammerSeances'
import { Repeat } from 'lucide-react'

type SeanceAccueil = {
  id: string; protocole_id: string; patient_id: string; numero: number; total: number | null
  date_prevue: string; etat: EtatAgenda | null; type: string | null; intitule: string | null
  patient: { nom: string; phone: string | null }
  rdv: { date: string; time: string | null } | null
}

export default function SeancesAProgrammer({ medecin = false, peutProgrammer }: {
  medecin?: boolean
  /** Permission « Gérer les rendez-vous » (toujours vraie chez le médecin). */
  peutProgrammer: boolean
}) {
  const [seances, setSeances] = useState<SeanceAccueil[]>([])
  const [motifs, setMotifs] = useState<MotifCourt[]>([])
  const [postes, setPostes] = useState<PosteCourt[]>([])
  const [ouvert, setOuvert] = useState<{ protocole: string; seance: string } | null>(null)
  const [message, setMessage] = useState<{ texte: string; issue: IssueProgrammation } | null>(null)
  const [erreur, setErreur] = useState('')
  const jour = jourMarocDe(new Date().toISOString())

  const charger = useCallback(async () => {
    try {
      const res = await fetch(`/api/cabinet/seances${medecin ? '?en_tant_que=medecin' : ''}`)
      if (!res.ok) { if (res.status >= 500) setErreur('Les séances à programmer n’ont pas pu être chargées.'); return }
      const d = await res.json()
      setErreur('')
      setSeances(d.seances ?? [])
      setMotifs(d.motifs ?? [])
      setPostes(d.postes ?? [])
    } catch { /* hors ligne : l'encart attend le prochain chargement */ }
  }, [medecin])
  useEffect(() => { charger() }, [charger])

  // Une ligne par protocole : la première séance qui attend, et combien d'autres.
  const groupes = useMemo(() => {
    const parProto = new Map<string, SeanceAccueil[]>()
    for (const s of seances) {
      if (!aProgrammer(s.etat) && !(medecin && s.etat === 'non_enregistree')) continue
      parProto.set(s.protocole_id, [...(parProto.get(s.protocole_id) ?? []), s])
    }
    return Array.from(parProto.values())
      .map((ss) => ss.sort((a, b) => a.numero - b.numero))
      .sort((a, b) => a[0].date_prevue.localeCompare(b[0].date_prevue))
  }, [seances, medecin])

  if (groupes.length === 0 && !message && !erreur) return null

  return (
    <div id="seances" className="bg-violet-50 border border-violet-200 rounded-xl px-4 py-3 scroll-mt-20">
      <p className="text-sm font-semibold text-violet-900 flex items-center gap-2 mb-2">
        <Repeat className="h-4 w-4" /> Séances à programmer ({groupes.reduce((n, g) => n + g.filter((s) => aProgrammer(s.etat)).length, 0)})
      </p>
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      {message && <p className={`text-sm mb-2 ${message.issue === 'ok' ? 'text-green-700' : message.issue === 'partiel' ? 'text-amber-700' : 'text-red-600'}`}>{message.texte}</p>}
      <div className="space-y-2">
        {groupes.map((g) => {
          const aFaire = g.filter((s) => aProgrammer(s.etat))
          const premiere = g[0]
          const ouverte = ouvert?.protocole === premiere.protocole_id
          return (
            <div key={premiere.protocole_id} className="text-sm text-violet-950">
              <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
                {medecin ? (
                  <Link href={`/patients/${premiere.patient_id}?onglet=protocoles`} className="font-medium hover:underline">{premiere.patient.nom}</Link>
                ) : (
                  <span className="font-medium">{premiere.patient.nom}</span>
                )}
                {premiere.patient.phone && (
                  <a href={`tel:${premiere.patient.phone}`} className="text-violet-800 hover:underline">{premiere.patient.phone}</a>
                )}
                <span className="text-violet-700">
                  · {libelleNumero(premiere.numero, premiere.total)}{premiere.type ? ` · ${premiere.type}` : ''}
                </span>
                {premiere.intitule && <span className="text-[11px] text-violet-600">({premiere.intitule})</span>}
                <span className={`text-xs ${premiere.etat === 'en_retard' || premiere.etat === 'non_enregistree' ? 'text-red-600 font-medium' : 'text-violet-700'}`}>
                  {premiere.etat === 'non_enregistree' && premiere.rdv
                    ? `${LIBELLES_ETAT_AGENDA.non_enregistree} (RDV du ${formatDateShort(premiere.rdv.date)}${premiere.rdv.time ? ` à ${libelleHeure(premiere.rdv.time)}` : ''})`
                    : `prévue le ${formatDateShort(premiere.date_prevue)}${premiere.etat === 'en_retard' ? ' · en retard' : ''}`}
                </span>
                {aFaire.length > 1 && <span className="text-[11px] text-violet-600">+ {aFaire.length - 1} autre{aFaire.length > 2 ? 's' : ''} à programmer</span>}
                {peutProgrammer && aFaire.length > 0 && !ouverte && (
                  <button
                    onClick={() => { setOuvert({ protocole: premiere.protocole_id, seance: aFaire[0].id }); setMessage(null) }}
                    className="ml-auto text-xs font-semibold bg-violet-200/70 hover:bg-violet-200 rounded-lg px-2 py-1"
                  >
                    Programmer
                  </button>
                )}
              </div>
              {ouverte && (
                <div className="mt-2">
                  <ProgrammerSeances
                    seances={aFaire} initiales={[ouvert!.seance]} motifs={motifs} postes={postes}
                    medecin={medecin} aujourdhui={jour}
                    onTermine={(texte, issue) => { setMessage({ texte, issue }); setOuvert(null); charger() }}
                    onFermer={() => setOuvert(null)}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
