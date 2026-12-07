'use client'

// Partager un document du dossier avec le patient, ou le garder au cabinet.
//
// Depuis la v110, un document déposé reste RÉSERVÉ AU CABINET : le patient ne
// le voit dans son espace que si le médecin le partage ici. Les documents
// déposés avant la v110 sont restés partagés (rien n'a été retiré à personne).
//
// Le bouton n'apparaît que si la base connaît la colonne : avant la
// migration, il n'y a rien à régler et le patient voit tout, comme avant.

import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { PatientDocument } from '@/types'

export default function PartageDocument({
  doc,
  onChange,
}: {
  doc: PatientDocument
  onChange: (maj: PatientDocument) => void
}) {
  const [envoi, setEnvoi] = useState(false)
  // Un document retiré (v108) n'est montré à personne et ne se modifie pas.
  if (typeof doc.visible_patient !== 'boolean' || doc.archive_le) return null
  const partage = doc.visible_patient

  async function basculer() {
    if (envoi) return
    const question = partage
      ? `Ne plus montrer « ${doc.file_name} » au patient dans son espace ?`
      : `Montrer « ${doc.file_name} » au patient ? Il pourra le voir et le télécharger depuis son espace.`
    if (!confirm(question)) return
    setEnvoi(true)
    const supabase = createClient()
    const { data, error } = await supabase.from('patient_documents')
      .update({ visible_patient: !partage }).eq('id', doc.id).select().single()
    setEnvoi(false)
    if (error || !data) { alert('Le réglage n’a pas pu être enregistré. Réessayez.'); return }
    onChange(data as PatientDocument)
  }

  return (
    <button
      type="button"
      onClick={basculer}
      disabled={envoi}
      className={`shrink-0 inline-flex items-center gap-1 text-[11px] rounded-full px-1.5 py-0.5 transition ${
        partage ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
      } ${envoi ? 'opacity-50' : ''}`}
      title={partage ? 'Visible par le patient dans son espace — cliquer pour le réserver au cabinet' : 'Réservé au cabinet — cliquer pour le montrer au patient'}
      aria-pressed={partage}
    >
      {partage ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
      {partage ? 'Patient' : 'Cabinet'}
    </button>
  )
}
