'use client'

// « Mes modèles › Surveillance » : les plans de surveillance du dermatologue.
//
// MonRDV n'en livre AUCUN (choix d'Asmaa du 8 déc. 2026) : quels examens,
// à quel rythme, sous quel traitement, relève du médecin. Un plan est une
// liste d'étapes datées depuis le début (« Bilan lipidique — à 1 mois »).
// Appliqué à un patient (depuis son dossier), il crée des rappels de suivi.
//
// Archiver plutôt que supprimer : un plan déjà appliqué a laissé des rappels
// dans des dossiers.

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Plus, Copy, Archive, Save, ListChecks, X } from 'lucide-react'
import { tableAbsente } from '@/lib/migrations'
import { problemesPlan, etapesDepuis, libelleDelai, UNITES_DELAI, type EtapePlan, type PlanSurveillance } from '@/lib/surveillance'

type EtapeEdition = { intitule: string; nombre: string; unite: number }
type Edition = { id?: string; nom: string; contexte: string; etapes: EtapeEdition[] }

function versEdition(p?: PlanSurveillance): Edition {
  if (!p) return { nom: '', contexte: '', etapes: [{ intitule: '', nombre: '', unite: 30 }] }
  return {
    id: p.id, nom: p.nom, contexte: p.contexte ?? '',
    etapes: p.etapes.map((e) => {
      const unite = e.delai_jours > 0 && e.delai_jours % 30 === 0 ? 30 : e.delai_jours > 0 && e.delai_jours % 7 === 0 ? 7 : 1
      return { intitule: e.intitule, nombre: String(e.delai_jours / unite), unite }
    }),
  }
}

function versEtapes(e: Edition): EtapePlan[] {
  return e.etapes.map((x) => ({ intitule: x.intitule.trim(), delai_jours: x.nombre.trim() === '' ? NaN : Number(x.nombre) * x.unite }))
}

export default function PlansSurveillance({ doctorId }: { doctorId: string }) {
  const supabase = createClient()
  const [plans, setPlans] = useState<PlanSurveillance[]>([])
  const [edite, setEdite] = useState<Edition | null>(null)
  const [erreurs, setErreurs] = useState<string[]>([])
  const [indisponible, setIndisponible] = useState(false)
  const [chargement, setChargement] = useState(true)
  const [envoi, setEnvoi] = useState(false)

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from('plans_surveillance')
      .select('id, nom, contexte, etapes, archive_le').eq('doctor_id', doctorId).is('archive_le', null).order('nom')
    if (error) {
      if (tableAbsente(error.code)) setIndisponible(true)
      else setErreurs(['Les plans n’ont pas pu être chargés. Rechargez la page.'])
      setChargement(false); return
    }
    setPlans((data ?? []).map((p) => ({ ...p, etapes: etapesDepuis(p.etapes) })))
    setChargement(false)
  }, [supabase, doctorId])
  useEffect(() => { charger() }, [charger])

  async function enregistrer() {
    if (!edite) return
    const etapes = versEtapes(edite)
    const p = problemesPlan(edite.nom, etapes)
    if (p.length) { setErreurs(p); return }
    setErreurs([]); setEnvoi(true)
    const corps = { doctor_id: doctorId, nom: edite.nom.trim(), contexte: edite.contexte.trim() || null, etapes }
    const r = edite.id
      ? await supabase.from('plans_surveillance').update(corps).eq('id', edite.id).select('id')
      : await supabase.from('plans_surveillance').insert(corps).select('id')
    setEnvoi(false)
    if (r.error || !r.data?.length) { setErreurs(['Le plan n’a pas été enregistré. Réessayez.']); return }
    setEdite(null); charger()
  }

  async function archiver(p: PlanSurveillance) {
    if (!confirm(`Archiver le plan « ${p.nom} » ? Il ne sera plus proposé ; les rappels déjà créés restent dans les dossiers.`)) return
    const r = await supabase.from('plans_surveillance').update({ archive_le: new Date().toISOString() }).eq('id', p.id).select('id')
    if (r.error || !r.data?.length) { setErreurs(['L’archivage a échoué. Réessayez.']); return }
    charger()
  }

  if (indisponible) {
    return <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Les plans de surveillance attendent une mise à jour de la base (v115).</p>
  }

  const majEtape = (i: number, p: Partial<EtapeEdition>) => edite && setEdite({ ...edite, etapes: edite.etapes.map((x, j) => (j === i ? { ...x, ...p } : x)) })

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500 max-w-xl">
          Vos plans de surveillance : les examens ou contrôles à prévoir, à partir du début d’un traitement ou d’un suivi.
          Appliqué depuis le dossier d’un patient, un plan crée ses rappels de suivi. Aucun plan n’est fourni par MonRDV : le contenu est le vôtre.
        </p>
        {!edite && <Button size="sm" onClick={() => { setEdite(versEdition()); setErreurs([]) }}><Plus className="h-4 w-4 mr-1.5" /> Nouveau plan</Button>}
      </div>

      {erreurs.length > 0 && (
        <ul role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 list-disc pl-6">
          {erreurs.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}

      {edite && (
        <div className="bg-white border border-primary-200 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] text-gray-400">Nom du plan</Label>
              <Input value={edite.nom} onChange={(e) => setEdite({ ...edite, nom: e.target.value })} maxLength={120} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-gray-400">Contexte (facultatif)</Label>
              <Input value={edite.contexte} onChange={(e) => setEdite({ ...edite, contexte: e.target.value })} maxLength={300}
                placeholder="Le traitement ou la situation qu’il accompagne" />
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-[11px] text-gray-400">Étapes (délai depuis le début)</Label>
            {edite.etapes.map((x, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Input value={x.intitule} onChange={(e) => majEtape(i, { intitule: e.target.value })} maxLength={200}
                  placeholder="Examen ou contrôle" className="flex-1 min-w-[12rem]" aria-label={`Étape ${i + 1}`} />
                <span className="text-xs text-gray-500">à</span>
                <Input value={x.nombre} inputMode="numeric" onChange={(e) => majEtape(i, { nombre: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })}
                  className="w-16" aria-label={`Délai de l’étape ${i + 1}`} />
                <select value={x.unite} onChange={(e) => majEtape(i, { unite: Number(e.target.value) })}
                  className="rounded-lg border border-gray-200 px-2 py-2 text-sm bg-white" aria-label={`Unité du délai de l’étape ${i + 1}`}>
                  {UNITES_DELAI.map((u) => <option key={u.valeur} value={u.valeur}>{u.libelle}</option>)}
                </select>
                <button type="button" onClick={() => setEdite({ ...edite, etapes: edite.etapes.filter((_, j) => j !== i) })}
                  className="text-gray-300 hover:text-red-500" title="Retirer l’étape"><X className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" onClick={() => setEdite({ ...edite, etapes: [...edite.etapes, { intitule: '', nombre: '', unite: 30 }] })}
              className="text-xs text-primary-600 hover:underline flex items-center gap-1"><Plus className="h-3.5 w-3.5" /> Ajouter une étape</button>
            <p className="text-[11px] text-gray-400">« 0 jours » = au début. Plusieurs étapes à la même date feront un seul rappel.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => { setEdite(null); setErreurs([]) }}>Annuler</Button>
            <Button size="sm" onClick={enregistrer} disabled={envoi}><Save className="h-4 w-4 mr-1.5" /> {envoi ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </div>
        </div>
      )}

      {chargement ? <p className="text-sm text-gray-400">Chargement…</p> : plans.length === 0 && !edite ? (
        <div className="text-center text-gray-400 py-10 bg-white rounded-xl border border-gray-100">
          <ListChecks className="h-8 w-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">Aucun plan pour l’instant.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {plans.map((p) => (
            <li key={p.id} className="bg-white border border-gray-100 rounded-xl p-3">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{p.nom}</p>
                  {p.contexte && <p className="text-[11px] text-gray-500">{p.contexte}</p>}
                  <p className="text-xs text-gray-600 mt-1">
                    {[...p.etapes].sort((a, b) => a.delai_jours - b.delai_jours).map((e) => `${e.intitule} (${libelleDelai(e.delai_jours)})`).join(' · ')}
                  </p>
                </div>
                <button onClick={() => { setEdite(versEdition(p)); setErreurs([]) }} className="text-xs text-primary-600 hover:underline">Modifier</button>
                <button onClick={() => { setEdite({ ...versEdition(p), id: undefined, nom: `${p.nom} (copie)` }); setErreurs([]) }} title="Dupliquer" className="text-gray-400 hover:text-primary-600"><Copy className="h-4 w-4" /></button>
                <button onClick={() => archiver(p)} title="Archiver" className="text-gray-400 hover:text-amber-600"><Archive className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
