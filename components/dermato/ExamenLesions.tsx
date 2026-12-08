'use client'

// L'examen dermatologique : les lésions décrites une à une.
//
// Une carte par lésion (ou groupe de lésions semblables au même endroit).
// Chaque champ propose une liste de mots courants ET accepte ce que le médecin
// tape : la liste fait gagner du temps, elle n'enferme pas. Rien n'est
// pré-rempli — une carte neuve est vide, et une carte laissée vide n'est pas
// enregistrée.
//
// Pas de schéma du corps ici : la cartographie, qui suit une lésion d'une
// consultation à l'autre, est une autre étape. Ici on décrit CE QU'ON VOIT
// AUJOURD'HUI, et la description se fige avec la consultation.
import { Plus, Copy, Trash2 } from 'lucide-react'
import {
  CHAMPS_LESION, LIBELLES_LESION, VOCABULAIRE_LESION, lesionRenseignee, type Lesion,
} from '@/lib/dermato'

const champ = 'w-full h-8 rounded-md border border-gray-200 px-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary-300'

/** Les exemples gris des champs sans liste. */
const EXEMPLES: Partial<Record<keyof Lesion, string>> = {
  nombre: 'Ex : 3, une dizaine, innombrables',
  dimensions: 'Ex : 4 mm, 2 × 3 cm',
  observation: 'Ce que les cases ne disent pas',
}

export default function ExamenLesions({
  lesions, onChange,
}: {
  lesions: Lesion[]
  onChange: (l: Lesion[]) => void
}) {
  const maj = (i: number, k: keyof Lesion, v: string) => {
    const suivant = [...lesions]
    suivant[i] = { ...suivant[i], [k]: v }
    onChange(suivant)
  }
  const ajouter = () => onChange([...lesions, {}])
  // Dupliquer : trois papules identiques sur l'autre joue ne se retapent pas.
  const dupliquer = (i: number) => onChange([...lesions.slice(0, i + 1), { ...lesions[i] }, ...lesions.slice(i + 1)])
  const retirer = (i: number) => {
    if (lesionRenseignee(lesions[i]) && !confirm('Retirer cette lésion de l’examen ?')) return
    onChange(lesions.filter((_, j) => j !== i))
  }

  return (
    <div className="space-y-2">
      {/* Une seule fois par écran, partagées par toutes les cartes. */}
      {Object.entries(VOCABULAIRE_LESION).map(([k, mots]) => (
        <datalist key={k} id={`voc-lesion-${k}`}>
          {(mots ?? []).map((m) => <option key={m} value={m} />)}
        </datalist>
      ))}

      {lesions.length === 0 && (
        <p className="text-[11px] text-gray-400">
          Aucune lésion décrite. Ajoutez-en une par localisation ou par groupe de lésions semblables.
        </p>
      )}

      {lesions.map((l, i) => (
        <div key={i} className="border border-gray-100 rounded-lg p-3 bg-gray-50/60">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-gray-600">Lésion {i + 1}</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => dupliquer(i)} title="Dupliquer cette lésion"
                className="text-gray-400 hover:text-gray-600"><Copy className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => retirer(i)} title="Retirer cette lésion"
                className="text-gray-300 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
            {CHAMPS_LESION.map((k) => (
              <label key={k} className={`block space-y-0.5 ${k === 'observation' ? 'col-span-2 lg:col-span-3' : ''}`}>
                <span className="text-[10px] text-gray-400">{LIBELLES_LESION[k]}</span>
                <input
                  value={l[k] ?? ''}
                  onChange={(e) => maj(i, k, e.target.value)}
                  list={VOCABULAIRE_LESION[k] ? `voc-lesion-${k}` : undefined}
                  placeholder={EXEMPLES[k] ?? (VOCABULAIRE_LESION[k] ? 'Choisir ou écrire' : '')}
                  className={champ}
                />
              </label>
            ))}
          </div>
        </div>
      ))}

      <button type="button" onClick={ajouter}
        className="text-xs font-medium text-primary-600 flex items-center gap-1 hover:underline">
        <Plus className="h-3.5 w-3.5" /> Ajouter une lésion
      </button>
    </div>
  )
}
