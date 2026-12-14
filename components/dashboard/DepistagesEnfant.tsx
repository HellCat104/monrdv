'use client'

// Dépistages par âge (pédiatrie, chantier du 14 déc. 2026, phase 11).
//
// Ce qu'un examen systématique doit avoir vérifié à chaque âge. La carte ne
// montre que ce qui compte AUJOURD'HUI : ce qui est en retard (en rouge), ce
// qui est à faire maintenant, et le prochain. La liste complète se déplie.
// « Fait » se note d'un clic (fait du jour de la table `suivi_specialite`,
// v121) ; un clic de trop s'annule.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { tableAbsente } from '@/lib/migrations'
import { formatDateShort, getNowInMaroc } from '@/lib/utils'
import { etatDepistages, fenetre, type EtatDepistage } from '@/lib/pediatrie'
import { ClipboardCheck, Check } from 'lucide-react'

interface Fait { id: string; type: string; fait_le: string; donnees: Record<string, unknown> | null; annule_le: string | null }

function aujourdhuiMaroc(): string {
  const n = getNowInMaroc()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export default function DepistagesEnfant({ patientId, doctorId, birthDate }: { patientId: string; doctorId: string; birthDate: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [faits, setFaits] = useState<Fait[]>([])
  const [indisponible, setIndisponible] = useState(false)
  const [tout, setTout] = useState(false)
  const aujourdhui = aujourdhuiMaroc()

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from('suivi_specialite')
      .select('id, type, fait_le, donnees, annule_le')
      .eq('patient_id', patientId).eq('doctor_id', doctorId).eq('type', 'depistage')
    if (error) { setIndisponible(tableAbsente(error.code)); return }
    setFaits((data ?? []) as Fait[])
  }, [supabase, patientId, doctorId])
  useEffect(() => { charger() }, [charger])

  const etats = etatDepistages(birthDate, faits, aujourdhui)
  const enRetard = etats.filter((e) => e.statut === 'en_retard')
  const maintenant = etats.filter((e) => e.statut === 'maintenant')
  const prochain = etats.find((e) => e.statut === 'a_venir')

  async function noter(cle: string) {
    const { error } = await supabase.from('suivi_specialite')
      .insert({ doctor_id: doctorId, patient_id: patientId, type: 'depistage', fait_le: aujourdhui, donnees: { cle } })
    if (error) alert('L’enregistrement a échoué. Vérifiez la connexion et réessayez.')
    await charger()
  }
  async function annuler(cle: string) {
    const ids = faits.filter((f) => !f.annule_le && f.donnees?.cle === cle).map((f) => f.id)
    if (ids.length === 0) return
    const { error } = await supabase.from('suivi_specialite').update({ annule_le: new Date().toISOString() }).in('id', ids).eq('doctor_id', doctorId)
    if (error) alert('L’annulation a échoué. Vérifiez la connexion et réessayez.')
    await charger()
  }

  if (indisponible) return null

  const ligne = (e: EtatDepistage) => (
    <li key={e.depistage.cle} className="flex items-start justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <p className={`text-sm ${e.statut === 'en_retard' ? 'text-red-700 font-medium' : e.statut === 'fait' ? 'text-gray-500' : 'text-gray-800'}`}>
          {e.depistage.label}
        </p>
        <p className="text-[11px] text-gray-400">
          {e.statut === 'fait' ? `Fait — noté le ${formatDateShort(e.faitLe!)}`
            : e.statut === 'en_retard' ? `En retard : à faire ${fenetre(e.depistage)}`
              : e.statut === 'maintenant' ? `À faire maintenant (${fenetre(e.depistage)}, jusqu’au ${formatDateShort(e.au)})`
                : e.statut === 'a_venir' ? `À partir du ${formatDateShort(e.du)} (${fenetre(e.depistage)})`
                  : `Non renseigné (${fenetre(e.depistage)})`}
          {e.depistage.aide && e.statut !== 'fait' && ` — ${e.depistage.aide}`}
        </p>
      </div>
      {e.statut === 'fait'
        ? <button onClick={() => annuler(e.depistage.cle)} className="text-[11px] text-gray-400 hover:underline shrink-0">Annuler</button>
        : e.statut !== 'a_venir' && (
          <button onClick={() => noter(e.depistage.cle)}
            className="text-xs text-primary-600 hover:underline shrink-0 flex items-center gap-0.5"><Check className="h-3 w-3" /> Fait</button>
        )}
    </li>
  )

  const essentiels = [...enRetard, ...maintenant]
  return (
    <div className="border-t border-gray-100 pt-4">
      <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
        <ClipboardCheck className="h-4 w-4 text-primary-500" /> Dépistages par âge
      </h4>
      {!tout && (
        <>
          {essentiels.length > 0
            ? <ul className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-50">{essentiels.map(ligne)}</ul>
            : <p className="text-xs text-gray-500">Rien à faire à cet âge.</p>}
          {prochain && (
            <p className="text-[11px] text-gray-500 mt-1.5">
              Prochain : {prochain.depistage.label.toLowerCase()}, à partir du {formatDateShort(prochain.du)}.
            </p>
          )}
        </>
      )}
      {tout && <ul className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-50">{etats.map(ligne)}</ul>}
      <button onClick={() => setTout(!tout)} className="text-[11px] text-primary-600 hover:underline mt-1.5">
        {tout ? 'Afficher l’essentiel' : `Voir les ${etats.length} dépistages`}
      </button>
      <p className="text-[10px] text-gray-400 mt-1">Repères usuels (carnet de santé, OMS), à adapter à l’enfant. La vision et l’audition de 4 et 5 ans sont dans les repères de développement.</p>
    </div>
  )
}
