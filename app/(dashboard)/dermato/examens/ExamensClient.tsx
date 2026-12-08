'use client'

// Le tableau de bord des examens dermatologiques : cinq colonnes, de la
// prescription à la lecture, et les alertes en tête (résultat en retard,
// reçu mais pas lu, suivi demandé pas fait). Chaque ligne ouvre l'onglet
// Examens du dossier, où l'on agit.
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import { formatDateShort } from '@/lib/utils'
import {
  COLONNES_EXAMEN, COLONNES_TABLEAU, LIBELLES_ALERTE, lireExamen, rangerTableau, alertesExamen, joursDeRetard,
  libelleTypeExamen, nombreAlertes, ajouterJoursDate, type Examen,
} from '@/lib/examens-dermato'
import { aujourdhui } from '@/components/dermato/ActesDermato'
import { AlertTriangle, FlaskConical } from 'lucide-react'

type ExamenPatient = Examen & { patient: { id: string; first_name: string | null; last_name: string | null } | null }

/** Les lus restent visibles 30 jours ; ceux dont le suivi n'est pas fait, jusqu'à ce qu'il le soit. */
const JOURS_CONSULTES = 30

export default function ExamensClient({ doctorId }: { doctorId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [examens, setExamens] = useState<ExamenPatient[]>([])
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState('')
  const [manqueMigration, setManqueMigration] = useState(false)
  const jour = aujourdhui()

  const charger = useCallback(async () => {
    const depuis = ajouterJoursDate(jour, -JOURS_CONSULTES)
    const { data, error } = await supabase.from('resultats')
      .select(`${COLONNES_EXAMEN}, patient:patients(id, first_name, last_name)`)
      .eq('doctor_id', doctorId).eq('branche', 'dermato')
      .or(`statut.in.(attendu,recu,suivi_requis),and(statut.eq.examine,examine_le.gte.${depuis})`)
      .order('created_at', { ascending: false }).limit(500)
    if (error && (colonneAbsente(error.code) || tableAbsente(error.code))) { setManqueMigration(true); setChargement(false); return }
    if (error) setErreur('Les examens n’ont pas pu être chargés.')
    setExamens((data ?? []).map((x) => {
      const r = x as Record<string, unknown>
      return { ...lireExamen(r), patient: (r.patient as ExamenPatient['patient']) ?? null }
    }))
    setChargement(false)
  }, [supabase, doctorId, jour])
  useEffect(() => { charger() }, [charger])

  const colonnes = rangerTableau(examens, jour)
  const alertes = nombreAlertes(examens, jour)
  const nom = (e: ExamenPatient) => [e.patient?.last_name, e.patient?.first_name].filter(Boolean).join(' ') || 'Patient'

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2"><FlaskConical className="h-5 w-5 text-primary-600" /> Biopsies et examens</h1>
          <p className="text-xs text-gray-500 mt-0.5">De la prescription à la lecture du résultat. On agit sur un examen depuis le dossier du patient.</p>
        </div>
        {alertes > 0 && (
          <p className="text-sm font-medium text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" /> {alertes} examen{alertes > 1 ? 's' : ''} à regarder
          </p>
        )}
      </div>

      {erreur && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{erreur}</p>}
      {manqueMigration && (
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Le suivi des biopsies et examens attend une mise à jour de la base (v117).
        </p>
      )}

      {chargement ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-40 bg-gray-100 rounded-xl animate-pulse" />)}</div>
      ) : !manqueMigration && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {COLONNES_TABLEAU.map((c) => (
            <section key={c.cle} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-2 min-w-0" aria-label={c.libelle}>
              <div>
                <h2 className="text-sm font-semibold text-gray-900 flex items-center justify-between gap-2">
                  {c.libelle}
                  <span className="text-xs font-medium text-gray-500 bg-gray-100 rounded-full px-2 py-0.5">{colonnes[c.cle].length}</span>
                </h2>
                <p className="text-[11px] text-gray-500">{c.aide}</p>
              </div>
              {colonnes[c.cle].length === 0 ? (
                <p className="text-xs text-gray-400 py-2">Aucun.</p>
              ) : colonnes[c.cle].map((e) => {
                const al = alertesExamen(e, jour)
                return (
                  <Link key={e.id} href={`/patients/${e.patient_id}?onglet=examens`}
                    className={`block rounded-xl border p-2.5 hover:border-primary-300 ${al.length ? 'border-red-200 bg-red-50/50' : 'border-gray-100'}`}>
                    <p className="text-sm font-medium text-gray-900 truncate">{nom(e)}</p>
                    <p className="text-xs text-gray-700 truncate">{e.libelle}</p>
                    <p className="text-[11px] text-gray-500">
                      {libelleTypeExamen(e.type_resultat)}
                      {e.laboratoire_nom ? ` · ${e.laboratoire_nom}` : ''}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {c.cle === 'consultes' && e.examine_le ? `lu le ${formatDateShort(e.examine_le.slice(0, 10))}`
                        : c.cle === 'recus' && e.recu_le ? `reçu le ${formatDateShort(e.recu_le.slice(0, 10))}`
                        : e.attendu_le ? `retour attendu le ${formatDateShort(e.attendu_le)}`
                        : e.prescrit_le ? `prescrit le ${formatDateShort(e.prescrit_le)}` : ''}
                    </p>
                    {al.map((a) => (
                      <p key={a} className="text-[11px] font-medium text-red-700 flex items-center gap-1 mt-0.5">
                        <AlertTriangle className="h-3 w-3" /> {a === 'retard' ? `${LIBELLES_ALERTE.retard} (${joursDeRetard(e, jour)} j)` : LIBELLES_ALERTE[a]}
                      </p>
                    ))}
                  </Link>
                )
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
