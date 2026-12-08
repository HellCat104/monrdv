'use client'

// Les modèles de consultation du dermatologue — « Mes modèles », onglet
// Consultations.
//
// Deux sortes de trames, une seule liste à l'écran de consultation :
//   · les trames LIVRÉES (acné, psoriasis, chute de cheveux…), qui ne posent
//     que des questions ;
//   · les SIENNES, écrites ici, ou une trame livrée qu'il a PERSONNALISÉE —
//     sa version remplace alors la livrée, pour ne pas avoir deux « Acné ».
//
// Archiver plutôt que supprimer, comme pour les ordonnances types. Un modèle
// archivé disparaît de la consultation ; la trame livrée qu'il remplaçait
// revient.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Plus, Copy, Archive, Save, Stethoscope } from 'lucide-react'
import { tableAbsente } from '@/lib/migrations'
import { RUBRIQUES_DERMATO, TRAMES_DERMATO, SECTIONS_CONSULTATION_DERMATO, rubriquesDeTexte } from '@/lib/dermato'

type Modele = { id?: string; nom: string; remplace?: string | null; champs: Record<string, string> }

const champ = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary-300'

export default function ModelesConsultation({ doctorId }: { doctorId: string }) {
  const supabase = createClient()
  const [modeles, setModeles] = useState<Modele[]>([])
  const [edite, setEdite] = useState<Modele | null>(null)
  const [erreur, setErreur] = useState('')
  const [indisponible, setIndisponible] = useState(false)
  const [chargement, setChargement] = useState(true)

  const rubriques = useMemo(() => rubriquesDeTexte(RUBRIQUES_DERMATO), [])

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from('consultation_modeles').select('id, nom, remplace, champs')
      .eq('doctor_id', doctorId).eq('branche', 'dermatologie').is('archive_le', null)
      .order('nom')
    if (error) {
      if (tableAbsente(error.code)) setIndisponible(true)
      else setErreur('Les modèles n’ont pas pu être lus.')
    } else {
      setModeles((data ?? []).map((m) => ({ ...m, champs: (m.champs ?? {}) as Record<string, string> })))
    }
    setChargement(false)
  }, [supabase, doctorId])
  useEffect(() => { charger() }, [charger])

  const remplacees = new Map(modeles.filter((m) => m.remplace).map((m) => [m.remplace as string, m.nom]))

  async function enregistrer() {
    if (!edite) return
    const nom = edite.nom.trim()
    if (!nom) { setErreur('Donnez un nom à ce modèle.'); return }
    const champs: Record<string, string> = {}
    for (const r of rubriques) {
      const v = (edite.champs[r.cle] ?? '').trim()
      if (v) champs[r.cle] = v
    }
    if (Object.keys(champs).length === 0) { setErreur('Le modèle est vide : écrivez au moins une rubrique.'); return }
    setErreur('')
    const corps = { doctor_id: doctorId, branche: 'dermatologie', nom, remplace: edite.remplace ?? null, champs }
    const r = edite.id
      ? await supabase.from('consultation_modeles').update(corps).eq('id', edite.id)
      : await supabase.from('consultation_modeles').insert(corps)
    if (r.error) { setErreur('L’enregistrement a échoué.'); return }
    setEdite(null); charger()
  }

  async function archiver(m: Modele) {
    const suite = m.remplace ? ' La trame livrée qu’il remplaçait reviendra.' : ''
    if (!confirm(`Archiver « ${m.nom} » ? Il n’apparaîtra plus dans vos consultations, sans être supprimé.${suite}`)) return
    const { error } = await supabase.from('consultation_modeles').update({ archive_le: new Date().toISOString() }).eq('id', m.id)
    if (error) { setErreur('L’archivage a échoué.'); return }
    charger()
  }

  if (indisponible) {
    return (
      <div className="bg-white border border-gray-100 rounded-xl p-6 text-sm text-gray-500">
        Les modèles de consultation attendent une mise à jour de la base (v113). Les trames livrées restent utilisables dans la consultation.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500 max-w-xl">
          Un modèle remplit les rubriques <b>encore vides</b> de la consultation. Écrivez des intitulés à compléter
          (« Prurit : », « Cosmétiques utilisés : »), pas des constatations : vous signez ce qui est écrit.
        </p>
        <Button size="sm" onClick={() => { setErreur(''); setEdite({ nom: '', champs: {} }) }}>
          <Plus className="h-4 w-4 mr-1.5" /> Nouveau modèle
        </Button>
      </div>

      {erreur && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{erreur}</p>}

      {edite && (
        <div className="bg-white border border-primary-200 rounded-xl p-4 space-y-4">
          <div className="space-y-1 max-w-md">
            <Label className="text-[11px] text-gray-400">Nom du modèle</Label>
            <Input value={edite.nom} onChange={(e) => setEdite({ ...edite, nom: e.target.value })} className="h-9" />
            {edite.remplace && (
              <p className="text-[11px] text-gray-400">Remplace la trame livrée « {TRAMES_DERMATO.find((t) => t.cle === edite.remplace)?.nom} » dans vos consultations.</p>
            )}
          </div>
          {SECTIONS_CONSULTATION_DERMATO.map((section) => {
            const liste = rubriques.filter((r) => r.section === section)
            if (liste.length === 0) return null
            return (
              <div key={section} className="space-y-2">
                <p className="text-xs font-semibold text-primary-600">{section}</p>
                {liste.map((r) => (
                  <div key={r.cle} className="space-y-1">
                    <Label className="text-[11px] text-gray-400">{r.label}</Label>
                    <textarea rows={Math.max(1, Math.min(3, r.lignes))} className={champ}
                      value={edite.champs[r.cle] ?? ''}
                      onChange={(e) => setEdite({ ...edite, champs: { ...edite.champs, [r.cle]: e.target.value } })} />
                  </div>
                ))}
              </div>
            )
          })}
          <div className="flex items-center gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setEdite(null)}>Annuler</Button>
            <Button size="sm" onClick={enregistrer}><Save className="h-4 w-4 mr-1.5" /> Enregistrer</Button>
          </div>
        </div>
      )}

      <div>
        <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Vos modèles</p>
        {chargement ? (
          <div className="h-14 bg-gray-100 rounded-xl animate-pulse" />
        ) : modeles.length === 0 ? (
          <div className="bg-white border border-gray-100 rounded-xl p-6 text-center text-gray-400 text-sm">
            <Stethoscope className="h-7 w-7 mx-auto mb-2 opacity-40" />
            Aucun modèle pour l’instant. Créez le vôtre, ou personnalisez une trame livrée ci-dessous.
          </div>
        ) : (
          <div className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-50">
            {modeles.map((m) => (
              <div key={m.id} className="flex items-center gap-3 p-3.5">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 text-sm truncate">{m.nom}</p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {Object.keys(m.champs).length} rubrique(s)
                    {m.remplace ? ` · remplace « ${TRAMES_DERMATO.find((t) => t.cle === m.remplace)?.nom ?? m.remplace} »` : ''}
                  </p>
                </div>
                <button onClick={() => { setErreur(''); setEdite({ ...m, champs: { ...m.champs } }) }} className="text-xs text-primary-600 hover:underline">Modifier</button>
                <button onClick={() => { setErreur(''); setEdite({ nom: `${m.nom} (copie)`, champs: { ...m.champs } }) }} title="Dupliquer" className="text-gray-400 hover:text-gray-600"><Copy className="h-4 w-4" /></button>
                <button onClick={() => archiver(m)} title="Archiver" className="text-gray-400 hover:text-amber-600"><Archive className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide mb-1.5">Trames livrées</p>
        <div className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-50">
          {TRAMES_DERMATO.map((t) => {
            const par = remplacees.get(t.cle)
            return (
              <div key={t.cle} className="flex items-center gap-3 p-3.5">
                <div className="flex-1 min-w-0">
                  <p className={`text-sm truncate ${par ? 'text-gray-400' : 'text-gray-900 font-medium'}`}>{t.nom}</p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {par ? `Remplacée par votre modèle « ${par} »` : `${Object.keys(t.champs).length} rubrique(s) · des questions, aucune réponse`}
                  </p>
                </div>
                {!par && (
                  <button
                    onClick={() => {
                      setErreur('')
                      setEdite({ nom: t.nom, remplace: t.cle, champs: Object.fromEntries(Object.entries(t.champs).filter(([, v]) => !!v)) as Record<string, string> })
                    }}
                    className="text-xs text-primary-600 hover:underline">Personnaliser</button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
