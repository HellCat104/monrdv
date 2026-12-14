// Dossier patient complet, imprimable (continuité + conservation légale).
// Accessible uniquement par le médecin propriétaire du patient.
import { notFound, redirect } from 'next/navigation'
import { libellePhototype } from '@/lib/dermato'
import { etiquetteDossier } from '@/lib/ordonnance-versions'
import { createClient } from '@/lib/supabase/server'
import { risquesActifs } from '@/lib/anamnese'
import { formatDateFr, formatDateShort, formatTime } from '@/lib/utils'
import { allVitalDefs, type VitalDef } from '@/types'
import { PrintButton } from './PrintButton'
import { canAccess } from '@/lib/plan'
import { logAccesDossier } from '@/lib/audit'
import { getCabinetLogoUrl } from '@/lib/cabinet-logo-server'
import { COLONNES_EN_TETE, lignesEnTete } from '@/lib/document-entete'
import { estPhotoClinique } from '@/lib/cartographie'
import { EnTeteDocument } from '@/components/shared/EnTeteDocument'
import { avecIndicateursDeSpecialite } from '@/lib/specialites'

interface Props { params: { id: string } }
export const dynamic = 'force-dynamic'

const PAY_LABELS: Record<string, string> = {
  especes: 'Espèces', carte: 'Carte', cheque: 'Chèque', virement: 'Virement',
}
const ATT_LABELS: Record<string, string> = {
  present: 'Présent', absent: 'Absent', late: 'En retard',
}

export default async function DossierPage({ params }: Props) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: doctor } = await supabase
    .from('doctors')
    .select(`id, custom_vitals, plan, ${COLONNES_EN_TETE}`)
    .eq('email', user.email)
    .single()
  if (!doctor) notFound()

  // Même donnée que /api/dossier/[id], par une autre porte : la version
  // imprimable était restée ouverte quand la route API a été fermée.
  if (!canAccess(doctor.plan, 'records')) redirect('/appointments')

  const { data: patient } = await supabase
    .from('patients')
    .select('*')
    .eq('id', params.id)
    .eq('doctor_id', doctor.id)
    .single()
  if (!patient) notFound()

  await logAccesDossier({
    doctorId: doctor.id, actorUserId: user.id, actorRole: 'medecin',
    actorEmail: user.email, action: 'dossier_imprime', patientId: patient.id,
  })

  const [aptRes, notesRes, presRes, vitalsRes, docsRes] = await Promise.all([
    supabase.from('appointments').select('*, consultation_type:consultation_types(name)')
      .eq('patient_id', patient.id).order('date', { ascending: false }).order('time', { ascending: false }),
    supabase.from('consultation_notes').select('*').eq('patient_id', patient.id).order('created_at', { ascending: false }),
    supabase.from('prescriptions').select('*').eq('patient_id', patient.id).order('created_at', { ascending: false }),
    supabase.from('vital_signs').select('*').eq('patient_id', patient.id).order('measured_at', { ascending: false }),
    supabase.from('patient_documents').select('*').eq('patient_id', patient.id).order('created_at', { ascending: false }),
  ])

  const appointments = aptRes.data ?? []
  const notes = notesRes.data ?? []
  const prescriptions = presRes.data ?? []
  const vitals = vitalsRes.data ?? []
  // Les documents retirés du dossier (v108) ne s'impriment pas, ni les
  // photographies cliniques (dermatologie, v114) : elles ont leur onglet, et
  // une impression du dossier ne doit pas emporter une photo intime.
  const documents = (docsRes.data ?? []).filter((d: { archive_le?: string | null; categorie?: string | null }) => !d.archive_le && !estPhotoClinique(d))

  // URLs signées pour afficher les documents (radios, analyses…) dans le dossier.
  // Les images sont prévisualisées ; les autres fichiers (PDF…) restent en lien.
  const isImage = (d: { file_type?: string | null; file_name?: string }) =>
    (d.file_type?.startsWith('image/')) || /\.(jpe?g|png|gif|webp|heic)$/i.test(d.file_name || '')
  const signedUrls = new Map<string, string>()
  if (documents.length > 0) {
    const { data: signed } = await supabase.storage
      .from('patient-documents')
      .createSignedUrls(documents.map((d) => d.file_path), 600)
    for (const s of signed ?? []) {
      if (s.signedUrl && s.path) signedUrls.set(s.path, s.signedUrl)
    }
  }

  const aptDate = new Map<string, string>()
  for (const a of appointments) aptDate.set(a.id, `${formatDateShort(a.date)} ${formatTime(a.time)}`)
  const totalPaid = appointments.reduce((s, a) => s + (a.amount_paid ?? 0), 0)
  const vitalDefs = avecIndicateursDeSpecialite(allVitalDefs((doctor.custom_vitals as VitalDef[] | null) ?? []), [doctor.specialty as string | null])
  const vitalLabel = (k: string) => vitalDefs.find((v) => v.key === k)?.label || k
  const vitalUnit = (k: string) => vitalDefs.find((v) => v.key === k)?.unit || ''

  // Logo du cabinet (v57), lu à part de la fiche : ce dossier imprime aussi les
  // ordonnances, il porte donc le même en-tête que l'export PDF (lib/dossier.ts).
  const logoUrl = await getCabinetLogoUrl(supabase, doctor.id)

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 print:bg-white print:py-0">
      <div className="max-w-3xl mx-auto mb-4 flex items-center justify-between print:hidden">
        <a href="/patients" className="text-sm text-gray-500 hover:text-gray-700">← Retour aux patients</a>
        <PrintButton />
      </div>

      {/* Bandeau conservation — masqué à l'impression */}
      <div className="max-w-3xl mx-auto mb-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800 print:hidden">
        💡 <strong>Imprimez ou enregistrez ce dossier en PDF</strong> pour en conserver une copie personnelle. Vos données médicales vous appartiennent.
      </div>

      <div className="max-w-3xl mx-auto bg-white shadow-sm rounded-lg p-10 print:shadow-none print:rounded-none print:p-0 text-gray-800">
        {/* En-tête commun (components/shared/EnTeteDocument.tsx), celui de
            toutes les pièces imprimables — ce dossier reproduit les
            ordonnances, il porte donc le même en-tête qu'elles et que l'export
            PDF (lib/dossier.ts), qui lit les mêmes lignes. */}
        <EnTeteDocument lignes={lignesEnTete(doctor)} logoUrl={logoUrl} disposition="laterale">
          <h2 className="text-base font-bold text-gray-800">DOSSIER PATIENT</h2>
          <p className="text-xs text-gray-500 mt-1">Édité le {formatDateFr(new Date())}</p>
        </EnTeteDocument>

        {/* Identité + dossier médical */}
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Patient</h3>
        <div className="text-sm mb-1"><strong>{patient.first_name} {patient.last_name}</strong>{patient.age != null ? ` · ${patient.age} ans` : ''}</div>
        <div className="text-sm text-gray-600">Téléphone : {patient.phone}{patient.email ? ` · ${patient.email}` : ''}</div>
        <div className="mt-3 grid grid-cols-1 gap-1.5 text-sm">
          {patient.allergies && <div><span className="text-red-600 font-medium">Allergies :</span> {patient.allergies}</div>}
          {Array.isArray(patient.conditions) && patient.conditions.length > 0 && (
            <div><span className="text-orange-600 font-medium">Pathologies :</span> {(patient.conditions as string[]).join(' · ')}</div>
          )}
          {patient.chronic_conditions && <div><span className="text-orange-600 font-medium">Antécédents :</span> {patient.chronic_conditions}</div>}
          {patient.current_treatments && <div><span className="text-blue-600 font-medium">Traitements en cours :</span> {patient.current_treatments}</div>}
          {/* Le terrain dermatologique (v112) : seulement s'il est renseigné,
              donc seulement chez un dermatologue — les autres fiches
              s'impriment à l'identique. */}
          {libellePhototype((patient as { phototype?: unknown }).phototype) && <div><span className="text-amber-700 font-medium">Phototype :</span> {libellePhototype((patient as { phototype?: unknown }).phototype)?.replace(/^Phototype /, '')}</div>}
          {(patient as { antecedents_dermato?: string | null }).antecedents_dermato && <div><span className="text-orange-600 font-medium">Antécédents dermatologiques :</span> {(patient as { antecedents_dermato?: string | null }).antecedents_dermato}</div>}
          {(patient as { traitements_anterieurs?: string | null }).traitements_anterieurs && <div><span className="text-blue-600 font-medium">Traitements déjà essayés :</span> {(patient as { traitements_anterieurs?: string | null }).traitements_anterieurs}</div>}
          {patient.notes && <div><span className="text-gray-500 font-medium">Notes :</span> {patient.notes}</div>}
        </div>

        {/* L'ANAMNÈSE (v87) — sur la pièce imprimée aussi. Un dossier
            transmis à un confrère sans la ligne « sous anticoagulant » lui
            cache précisément ce qu'il doit savoir avant de toucher une dent.
            Seules les réponses « oui » figurent : une liste de vingt-deux
            « non » noierait l'information. */}
        {(() => {
          const risques = risquesActifs({ anamnese: (patient as { anamnese?: unknown }).anamnese })
          const maj = (patient as { anamnese_maj?: string | null }).anamnese_maj ?? null
          if (risques.length === 0) return null
          return (
            <div className="mt-3 border border-red-200 rounded-lg px-3 py-2">
              <p className="text-xs font-bold text-red-700 uppercase tracking-wide">
                À savoir avant tout acte
                {maj ? <span className="font-normal text-gray-500 normal-case tracking-normal"> · anamnèse du {formatDateFr(maj)}</span> : null}
              </p>
              <ul className="mt-1 space-y-0.5">
                {risques.map((r) => (
                  <li key={r.cle} className="text-sm text-gray-800">
                    • {r.titre}{r.precision ? ` — ${r.precision}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )
        })()}

        {/* Rendez-vous */}
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mt-7 mb-2">Rendez-vous ({appointments.length})</h3>
        {appointments.length === 0 ? <p className="text-sm text-gray-400">Aucun rendez-vous.</p> : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-xs text-gray-400 border-b border-gray-200">
                <th className="py-1.5 font-medium">Date</th><th className="py-1.5 font-medium">Motif</th>
                <th className="py-1.5 font-medium">Présence</th><th className="py-1.5 font-medium text-right">Payé</th>
              </tr>
            </thead>
            <tbody>
              {appointments.map((a) => (
                <tr key={a.id} className="border-b border-gray-100">
                  <td className="py-2 whitespace-nowrap">{formatDateShort(a.date)} {formatTime(a.time)}</td>
                  <td className="py-2">{a.consultation_type?.name || a.notes || '—'}</td>
                  <td className="py-2">{a.attendance ? ATT_LABELS[a.attendance] : (a.status === 'cancelled' ? 'Annulé' : '—')}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {a.amount_paid != null
                      ? `${a.amount_paid}${a.amount_due && a.amount_due > a.amount_paid ? `/${a.amount_due}` : ''} DH${a.payment_method ? ` (${PAY_LABELS[a.payment_method] || a.payment_method})` : ''}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Notes de consultation */}
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mt-7 mb-2">Notes de consultation ({notes.length})</h3>
        {notes.length === 0 ? <p className="text-sm text-gray-400">Aucune note.</p> : (
          <div className="space-y-2.5">
            {notes.map((n) => (
              <div key={n.id} className="text-sm">
                <span className="text-xs text-gray-400">{formatDateFr(n.created_at)}{n.appointment_id && aptDate.get(n.appointment_id) ? ` · RDV du ${aptDate.get(n.appointment_id)}` : ''}{n.signed_at ? ' · signée 🔒' : ''}</span>
                <p className="whitespace-pre-wrap break-words text-gray-700">{n.note}</p>
              </div>
            ))}
          </div>
        )}

        {/* Ordonnances */}
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mt-7 mb-2">Ordonnances ({prescriptions.length})</h3>
        {prescriptions.length === 0 ? <p className="text-sm text-gray-400">Aucune ordonnance.</p> : (
          <div className="space-y-3">
            {prescriptions.map((p) => (
              <div key={p.id} className="text-sm border border-gray-150 rounded-lg p-3 bg-gray-50 print:bg-white">
                <span className="text-xs text-gray-400">{formatDateFr(p.created_at)}{p.appointment_id && aptDate.get(p.appointment_id) ? ` · RDV du ${aptDate.get(p.appointment_id)}` : ''}{etiquetteDossier(p)}</span>
                <p className="whitespace-pre-wrap break-words text-gray-700 mt-1">{p.content}</p>
              </div>
            ))}
          </div>
        )}

        {/* Constantes */}
        {vitals.length > 0 && (
          <>
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mt-7 mb-2">Constantes ({vitals.length})</h3>
            <div className="space-y-1.5">
              {vitals.map((v) => (
                <div key={v.id} className="text-sm">
                  <span className="text-xs text-gray-400">{formatDateFr(v.measured_at)} — </span>
                  {Object.entries(v.values as Record<string, number>).map(([k, val], i) => (
                    <span key={k} className="text-gray-700">{i > 0 ? ' · ' : ''}{vitalLabel(k)} : {val} {vitalUnit(k)}</span>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Documents (radios, analyses…) */}
        {documents.length > 0 && (
          <>
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mt-7 mb-3">Documents ({documents.length})</h3>
            <div className="grid grid-cols-2 gap-4">
              {documents.map((d) => {
                const url = signedUrls.get(d.file_path)
                return (
                  <div key={d.id} className="border border-gray-200 rounded-lg overflow-hidden break-inside-avoid">
                    {url && isImage(d) ? (
                      <img src={url} alt={d.file_name} className="w-full max-h-64 object-contain bg-gray-50" />
                    ) : (
                      <div className="h-24 flex items-center justify-center bg-gray-50 text-gray-400 text-xs">
                        Fichier {d.file_type || 'document'}
                      </div>
                    )}
                    <div className="px-2.5 py-1.5 text-xs">
                      <p className="text-gray-700 truncate">{d.file_name}</p>
                      <p className="text-gray-400">{formatDateShort(d.created_at.slice(0, 10))}{url && !isImage(d) && (
                        <> · <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary-600 underline print:no-underline">ouvrir</a></>
                      )}</p>
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-gray-400 mt-2 print:hidden">Les fichiers non-image (PDF…) s&apos;ouvrent via le lien ; ils restent aussi consultables dans la fiche patient.</p>
          </>
        )}

        {/* Total */}
        <div className="mt-8 pt-4 border-t-2 border-gray-800 flex justify-between items-center">
          <span className="font-bold text-gray-900">Total encaissé</span>
          <span className="font-bold text-gray-900 text-lg">{totalPaid} DH</span>
        </div>

        <p className="mt-8 text-center text-[11px] text-gray-400">Dossier généré le {formatDateFr(new Date())} via MonRDV</p>
      </div>
    </div>
  )
}
