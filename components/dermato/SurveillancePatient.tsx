'use client'

// Appliquer un plan de surveillance du médecin à CE patient : chaque date du
// plan devient un rappel de suivi (la liste « Rappel de suivi » du dossier,
// les relances habituelles). On montre d'abord ce qui sera créé ; rien ne
// part sans le clic du médecin.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { ListChecks } from 'lucide-react'
import { formatDateFr } from '@/lib/utils'
import { tableAbsente } from '@/lib/migrations'
import { etapesDepuis, rappelsDuPlan, motifRappel, libelleDelai, type PlanSurveillance } from '@/lib/surveillance'

type Rappel = { id: string; due_date: string; reason: string | null; status: string; [k: string]: unknown }

export default function SurveillancePatient({ patientId, doctorId, aujourdhui, onCrees }: {
  patientId: string
  doctorId: string
  /** AAAA-MM-JJ, heure du Maroc (celle du dossier). */
  aujourdhui: string
  /** Les rappels créés, à verser dans la liste du dossier. */
  onCrees: (r: Rappel[]) => void
}) {
  const supabase = createClient()
  const [plans, setPlans] = useState<PlanSurveillance[] | null>(null)
  const [indisponible, setIndisponible] = useState(false)
  const [ouvert, setOuvert] = useState(false)
  const [planId, setPlanId] = useState('')
  const [debut, setDebut] = useState(aujourdhui)
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from('plans_surveillance')
      .select('id, nom, contexte, etapes').eq('doctor_id', doctorId).is('archive_le', null).order('nom')
    if (error) { if (tableAbsente(error.code)) setIndisponible(true); else setPlans([]); return }
    setPlans((data ?? []).map((p) => ({ ...p, etapes: etapesDepuis(p.etapes) })))
  }, [supabase, doctorId])
  useEffect(() => { charger() }, [charger])

  const plan = plans?.find((p) => p.id === planId) ?? null
  const apercu = useMemo(() => (plan && /^\d{4}-\d{2}-\d{2}$/.test(debut) ? rappelsDuPlan(plan.etapes, debut, aujourdhui) : null), [plan, debut, aujourdhui])

  async function appliquer() {
    if (!plan || !apercu || apercu.prevus.length === 0) return
    setEnvoi(true); setMessage(null)
    const lignes = apercu.prevus.map((r) => ({
      doctor_id: doctorId, patient_id: patientId, due_date: r.due_date, status: 'pending',
      reason: motifRappel(plan, r), source_type: 'surveillance', source_id: plan.id,
    }))
    const { data, error } = await supabase.from('recalls').insert(lignes).select('*')
    setEnvoi(false)
    if (error || !data || data.length !== lignes.length) {
      setMessage({ ok: false, texte: tableAbsente(error?.code) || error?.code === '23514'
        ? 'Les rappels de surveillance attendent une mise à jour de la base (v115). Rien n’a été créé.'
        : 'Les rappels n’ont pas été créés. Réessayez.' })
      return
    }
    onCrees(data as Rappel[])
    setMessage({ ok: true, texte: `${data.length} rappel${data.length > 1 ? 's' : ''} de suivi créé${data.length > 1 ? 's' : ''}. ${data.length > 1 ? 'Ils figurent' : 'Il figure'} dans « Rappel de suivi », sous « Prochaine visite ».` })
    setOuvert(false); setPlanId('')
  }

  if (indisponible || plans === null) return null

  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="text-sm font-semibold text-primary-600 flex items-center gap-1.5 mr-auto"><ListChecks className="h-4 w-4" /> Plan de surveillance</h3>
        {!ouvert && plans.length > 0 && (
          <button onClick={() => { setOuvert(true); setMessage(null); setDebut(aujourdhui) }} className="text-xs font-medium text-primary-600 hover:text-primary-700">
            Appliquer un plan
          </button>
        )}
      </div>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-xs ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.texte}</p>}
      {plans.length === 0 && (
        <p className="text-xs text-gray-500">
          Aucun plan écrit. Rédigez les vôtres dans <a href="/modeles?onglet=surveillance" className="text-primary-600 hover:underline">Mes modèles › Surveillance</a> :
          ils créeront ici, en un clic, les rappels de suivi d’un traitement.
        </p>
      )}
      {ouvert && (
        <div className="border border-primary-200 rounded-lg p-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="text-xs text-gray-600">Plan
              <select value={planId} onChange={(e) => setPlanId(e.target.value)} className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-2 text-sm bg-white">
                <option value="">— Choisir —</option>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
              </select>
            </label>
            <label className="text-xs text-gray-600">Début (traitement ou suivi)
              <input type="date" value={debut} onChange={(e) => setDebut(e.target.value)} className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
            </label>
          </div>
          {apercu && (
            <div className="text-xs space-y-1">
              {apercu.prevus.length > 0 ? (
                <>
                  <p className="text-gray-500">Rappels qui seront créés :</p>
                  <ul className="space-y-0.5">
                    {apercu.prevus.map((r) => (
                      <li key={r.due_date} className="bg-gray-50 rounded px-2 py-1 text-gray-700"><strong>{formatDateFr(r.due_date)}</strong> — {r.etapes.join(' ; ')}</li>
                    ))}
                  </ul>
                </>
              ) : <p className="text-amber-700">Toutes les étapes de ce plan sont déjà passées à partir de cette date : aucun rappel à créer.</p>}
              {apercu.passees.length > 0 && (
                <p className="text-gray-400">Déjà passées, non programmées : {apercu.passees.map((e) => `${e.intitule} (${libelleDelai(e.delai_jours)})`).join(' · ')}.</p>
              )}
              <p className="text-[11px] text-gray-400">À l’échéance, le patient reçoit la relance habituelle (sans le motif) ; le cabinet voit le détail.</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setOuvert(false)}>Annuler</Button>
            <Button size="sm" onClick={appliquer} disabled={envoi || !apercu || apercu.prevus.length === 0}>
              {envoi ? 'Création…' : `Créer ${apercu?.prevus.length ?? 0} rappel${(apercu?.prevus.length ?? 0) > 1 ? 's' : ''}`}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
