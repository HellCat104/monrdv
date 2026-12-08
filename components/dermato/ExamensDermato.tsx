'use client'

// BIOPSIES ET EXAMENS — onglet du dossier dermatologique.
//
// Le suivi des résultats existant (`resultats`, v81) est réutilisé ; les
// lignes du dermatologue portent `branche = 'dermato'` (v117). Un examen se
// suit de bout en bout : prescrit → prélevé → envoyé → résultat reçu → lu
// (lecture validée, décision, suivi complémentaire). L'étape et les alertes se
// déduisent des dates : rien n'est à tenir à jour à la main.
//
// Un examen ne s'efface pas : il s'annule avec un motif, tant que le résultat
// n'est pas arrivé. Une fois lu, le résultat et son document sont figés.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DemandeMotif from '@/components/shared/DemandeMotif'
import { colonneAbsente, tableAbsente } from '@/lib/migrations'
import { enteteMotif, type ChoixMotif, type TypeMotif } from '@/lib/motifs-dossier'
import { messageQuota } from '@/lib/stockage'
import { formatDateShort } from '@/lib/utils'
import { identifiantLesion, libelleZone, type LesionSuivie } from '@/lib/cartographie'
import { libelleType } from '@/lib/actes-dermato'
import {
  TYPES_EXAMEN, TYPES_LABO, COLONNES_EXAMEN, LIBELLES_ETAPE, COULEURS_ETAPE, LIBELLES_ALERTE,
  libelleTypeExamen, lireExamen, etapeExamen, alertesExamen, joursDeRetard, typeLaboPour, categorieDocument,
  dateRetourProposee, saisieExamenVide, saisieDepuisExamen, problemesExamen, ligneExamen,
  problemesLecture, champsLecture, ligneRappelSuivi, messageErreurExamen,
  type Examen, type SaisieExamen, type SaisieLecture, type Laboratoire, type TypeLabo,
} from '@/lib/examens-dermato'
import { champ, motifOuLibelle, aujourdhui } from './ActesDermato'
import { AlertTriangle, FileText, FlaskConical, Phone, Plus, Printer, X } from 'lucide-react'

const BUCKET = 'patient-documents'

const MOTIFS_ANNULATION_EXAMEN: ChoixMotif[] = [
  { cle: 'erronee', libelle: 'Prescrit par erreur', aide: 'Doublon, mauvais patient…' },
  { cle: 'autre', libelle: 'Non réalisé', aide: 'Patient non venu, examen abandonné… Précisez ci-dessous.' },
]

interface ActeCourt { id: string; libelle: string; date_acte: string; type_acte: string | null }
interface DocCourt { id: string; file_name: string; file_path: string; created_at: string; categorie: string | null }

export default function ExamensDermato({ patientId, doctorId, retourIci }: { patientId: string; doctorId: string; retourIci: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [examens, setExamens] = useState<Examen[]>([])
  const [labos, setLabos] = useState<Laboratoire[]>([])
  const [lesions, setLesions] = useState<LesionSuivie[]>([])
  const [actes, setActes] = useState<ActeCourt[]>([])
  const [docs, setDocs] = useState<DocCourt[]>([])
  const [chargement, setChargement] = useState(true)
  const [manqueMigration, setManqueMigration] = useState(false)
  const [erreur, setErreur] = useState('')
  const [info, setInfo] = useState('')
  const [formulaire, setFormulaire] = useState<{ examen: Examen | null } | null>(null)
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [voirAnnules, setVoirAnnules] = useState(false)
  const [aAnnuler, setAAnnuler] = useState<Examen | null>(null)
  const jour = aujourdhui()

  const charger = useCallback(async () => {
    const [e, l, s, a, d] = await Promise.all([
      supabase.from('resultats').select(COLONNES_EXAMEN).eq('patient_id', patientId).eq('branche', 'dermato')
        .order('created_at', { ascending: false }).limit(200),
      supabase.from('cabinet_laboratoires').select('id, nom, telephone, delai_jours, type_labo').eq('doctor_id', doctorId).eq('actif', true).order('nom'),
      supabase.from('lesions_cutanees').select('*').eq('patient_id', patientId).order('numero', { ascending: true }),
      supabase.from('actes_patient').select('id, libelle, date_acte, type_acte').eq('patient_id', patientId).not('type_acte', 'is', null)
        .neq('statut', 'annule').order('date_acte', { ascending: false }).limit(50),
      supabase.from('patient_documents').select('id, file_name, file_path, created_at, categorie').eq('patient_id', patientId)
        .is('archive_le', null).order('created_at', { ascending: false }).limit(60),
    ])
    if (e.error && (colonneAbsente(e.error.code) || tableAbsente(e.error.code))) { setManqueMigration(true); setChargement(false); return }
    if (e.error) setErreur('Les examens n’ont pas pu être chargés.')
    setExamens((e.data ?? []).map((x) => lireExamen(x as Record<string, unknown>)))
    setLabos(((l.data ?? []) as Laboratoire[]).map((x) => ({ ...x, delai_jours: x.delai_jours == null ? null : Number(x.delai_jours) })))
    setLesions((s.data ?? []) as LesionSuivie[])
    setActes((a.data ?? []) as ActeCourt[])
    setDocs(((d.data ?? []) as DocCourt[]).filter((x) => x.categorie !== 'photo_clinique'))
    setChargement(false)
  }, [supabase, patientId, doctorId])
  useEffect(() => { charger() }, [charger])

  const labo = (id: string | null) => (id ? labos.find((x) => x.id === id) ?? null : null)
  const lesion = (id: string | null) => (id ? lesions.find((x) => x.id === id) ?? null : null)
  const acte = (id: string | null) => (id ? actes.find((x) => x.id === id) ?? null : null)
  const visibles = examens.filter((e) => voirAnnules || e.statut !== 'annule')
  const nbAnnules = examens.filter((e) => e.statut === 'annule').length
  const enAlerte = examens.filter((e) => alertesExamen(e, jour).length > 0)

  /** Mise à jour conditionnelle : si l'examen a changé ailleurs (autre écran),
   *  rien n'est écrasé et la liste est rechargée. */
  async function maj(e: Examen, champs: Record<string, unknown>, defaut: string, motif?: { motif: string; type: TypeMotif }): Promise<string | void> {
    setErreur(''); setInfo('')
    let q = supabase.from('resultats').update(champs).eq('id', e.id).eq('statut', e.statut).select(COLONNES_EXAMEN)
    if (motif) q = q.setHeader('x-monrdv-motif', enteteMotif(motif))
    const { data, error } = await q
    if (error) return messageErreurExamen(error, defaut)
    if (!data?.length) { await charger(); return 'Cet examen a changé depuis un autre écran. La liste est rechargée.' }
    setExamens((x) => x.map((y) => (y.id === e.id ? lireExamen(data[0] as Record<string, unknown>) : y)))
  }

  async function enregistrer(s: SaisieExamen, e: Examen | null): Promise<string | void> {
    const ligne = ligneExamen(s, doctorId, patientId)
    if (e) {
      const { doctor_id: _d, patient_id: _p, branche: _b, ...champs } = ligne
      const r = await maj(e, champs, 'L’examen n’a pas pu être enregistré.')
      if (r) return r
    } else {
      const { data, error } = await supabase.from('resultats').insert({ ...ligne, statut: 'attendu' }).select(COLONNES_EXAMEN).single()
      if (error || !data) return messageErreurExamen(error, 'L’examen n’a pas pu être enregistré.')
      const n = lireExamen(data as Record<string, unknown>)
      setExamens((x) => [n, ...x])
      setOuvert(n.id)
    }
    setFormulaire(null)
  }

  async function annuler(e: Examen, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const motif = motifOuLibelle(m, MOTIFS_ANNULATION_EXAMEN)
    const r = await maj(e, { statut: 'annule', motif_annulation: motif }, 'L’examen n’a pas pu être annulé.', { motif, type: m.type })
    if (r) return r
    setAAnnuler(null)
  }

  async function creerLabo(nom: string, telephone: string, delai: string, type: TypeLabo): Promise<Laboratoire | string> {
    const d = delai.trim() === '' ? null : Number(delai)
    if (!nom.trim()) return 'Donnez un nom au laboratoire.'
    if (d != null && (!Number.isInteger(d) || d < 0 || d > 365)) return 'Délai invalide (0 à 365 jours).'
    const { data, error } = await supabase.from('cabinet_laboratoires')
      .insert({ doctor_id: doctorId, nom: nom.trim().slice(0, 120), telephone: telephone.trim().slice(0, 30) || null, delai_jours: d, type_labo: type })
      .select('id, nom, telephone, delai_jours, type_labo').single()
    if (error || !data) return error?.code === '23505' ? 'Un laboratoire porte déjà ce nom.' : 'Le laboratoire n’a pas pu être ajouté.'
    const l = data as Laboratoire
    setLabos((x) => [...x, l].sort((a, b) => a.nom.localeCompare(b.nom)))
    return l
  }

  async function ouvrirDocument(id: string) {
    const d = docs.find((x) => x.id === id)
    const chemin = d?.file_path ?? (await supabase.from('patient_documents').select('file_path').eq('id', id).maybeSingle()).data?.file_path
    if (!chemin) { setErreur('Document introuvable.'); return }
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(chemin, 120)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
    else setErreur('Impossible d’ouvrir le document.')
  }

  if (chargement) return <p className="text-sm text-gray-500 p-4">Chargement des examens…</p>
  if (manqueMigration) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
        Le suivi des biopsies et examens attend une mise à jour de la base (v117). Rien d’autre n’est touché.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-wrap items-center gap-2">
        <p className="font-semibold text-gray-900 flex items-center gap-2 mr-auto"><FlaskConical className="h-4 w-4 text-primary-600" /> Biopsies et examens</p>
        <a href={`/certificat/nouveau/${patientId}?famille=examen&back=${encodeURIComponent(retourIci)}`}
          className="inline-flex items-center h-9 px-3 rounded-md border border-input text-sm hover:bg-accent">
          <Printer className="h-3.5 w-3.5 mr-1" /> Bon de demande
        </a>
        <Button type="button" size="sm" onClick={() => { setFormulaire({ examen: null }); setInfo('') }}><Plus className="h-4 w-4 mr-1" /> Nouvel examen</Button>
      </div>

      {enAlerte.length > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-3 space-y-1">
          {enAlerte.map((e) => (
            <button key={e.id} type="button" onClick={() => setOuvert(e.id)} className="flex w-full items-start gap-2 text-left text-sm text-red-800">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span><strong>{e.libelle}</strong> — {alertesExamen(e, jour).map((a) => a === 'retard' ? `${LIBELLES_ALERTE.retard} (${joursDeRetard(e, jour)} j)` : LIBELLES_ALERTE[a]).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}

      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      {info && <p className="text-sm text-green-700">{info}</p>}

      {formulaire && (
        <FormulaireExamen
          key={formulaire.examen?.id ?? 'nouveau'}
          examen={formulaire.examen} labos={labos} lesions={lesions} actes={actes}
          onCreerLabo={creerLabo}
          onEnregistrer={(s) => enregistrer(s, formulaire.examen)}
          onFermer={() => setFormulaire(null)}
        />
      )}

      {nbAnnules > 0 && (
        <label className="flex items-center gap-1.5 text-xs text-gray-500">
          <input type="checkbox" checked={voirAnnules} onChange={(x) => setVoirAnnules(x.target.checked)} /> Afficher les examens annulés ({nbAnnules})
        </label>
      )}

      {visibles.length === 0 && !formulaire && (
        <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-4">
          Aucun examen. Une biopsie enregistrée dans l’onglet Actes propose de créer ici l’examen d’anatomopathologie à suivre.
        </p>
      )}

      {visibles.map((e) => {
        const et = etapeExamen(e)
        const al = alertesExamen(e, jour)
        const lb = labo(e.laboratoire_id)
        const ls = lesion(e.lesion_id)
        const ac = acte(e.acte_id)
        const deplie = ouvert === e.id
        return (
          <div key={e.id} className={`bg-white rounded-2xl border p-4 space-y-2 ${al.length ? 'border-red-200' : 'border-gray-100'} ${e.statut === 'annule' ? 'opacity-60' : ''}`}>
            <button type="button" className="w-full text-left" onClick={() => setOuvert(deplie ? null : e.id)}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs px-2 py-0.5 rounded-full bg-primary-50 text-primary-700">{libelleTypeExamen(e.type_resultat)}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${COULEURS_ETAPE[et]}`}>{LIBELLES_ETAPE[et]}</span>
                {al.includes('retard') && <span className="text-xs font-medium text-red-600">en retard de {joursDeRetard(e, jour)} j</span>}
              </div>
              <p className="font-medium text-gray-900 mt-1">{e.libelle}</p>
              <p className="text-xs text-gray-500">
                {[
                  e.prescrit_le && `prescrit le ${formatDateShort(e.prescrit_le)}`,
                  e.preleve_le && `prélevé le ${formatDateShort(e.preleve_le)}`,
                  e.envoye_le && `envoyé le ${formatDateShort(e.envoye_le)}`,
                  e.statut === 'attendu' && e.attendu_le && `retour attendu le ${formatDateShort(e.attendu_le)}`,
                  e.recu_le && e.statut !== 'attendu' && `reçu le ${formatDateShort(e.recu_le)}`,
                ].filter(Boolean).join(' · ')}
              </p>
            </button>

            {deplie && (
              <div className="space-y-3 pt-2 border-t border-gray-100 text-sm">
                {e.indication && <p><span className="text-gray-500">Indication : </span>{e.indication}</p>}
                {(ls || ac) && (
                  <p className="text-gray-700">
                    {ls && <>Lésion {identifiantLesion(ls)} ({libelleZone(ls.vue, ls.zone)}){ac ? ' · ' : ''}</>}
                    {ac && <>Acte : {libelleType(ac.type_acte)} du {formatDateShort(ac.date_acte)}</>}
                  </p>
                )}
                {(lb || e.laboratoire_nom) && (
                  <p className="text-gray-700 flex flex-wrap items-center gap-2">
                    <span><span className="text-gray-500">Laboratoire : </span>{lb?.nom ?? e.laboratoire_nom}</span>
                    {lb?.telephone && <a href={`tel:${lb.telephone}`} className="inline-flex items-center gap-1 text-primary-700 underline"><Phone className="h-3.5 w-3.5" /> {lb.telephone}</a>}
                  </p>
                )}
                {e.notes && <p className="whitespace-pre-wrap"><span className="text-gray-500">Notes : </span>{e.notes}</p>}
                {e.statut === 'annule' && <p className="text-gray-600">Annulé : {e.motif_annulation}</p>}

                {(e.resultat || e.document_id) && (
                  <div className="rounded-xl bg-gray-50 p-3 space-y-1">
                    <p className="font-medium text-gray-800">Résultat</p>
                    {e.resultat && <p className="whitespace-pre-wrap">{e.resultat}</p>}
                    {e.document_id && (
                      <button type="button" onClick={() => ouvrirDocument(e.document_id!)} className="inline-flex items-center gap-1 text-primary-700 underline">
                        <FileText className="h-3.5 w-3.5" /> {docs.find((d) => d.id === e.document_id)?.file_name ?? 'Document joint'}
                      </button>
                    )}
                  </div>
                )}
                {e.examine_le && (
                  <div className="rounded-xl bg-green-50 p-3 space-y-1">
                    <p className="font-medium text-green-900">Lu le {formatDateShort(e.examine_le.slice(0, 10))}</p>
                    {e.conclusion_medecin && <p className="whitespace-pre-wrap">{e.conclusion_medecin}</p>}
                    {e.decision && <p><span className="text-gray-500">Décision : </span>{e.decision}</p>}
                    {e.suivi_complementaire && (
                      <p><span className="text-gray-500">Suivi complémentaire : </span>{e.suivi_complementaire}
                        {e.suivi_fait_le ? <span className="text-green-700"> — fait le {formatDateShort(e.suivi_fait_le.slice(0, 10))}</span> : <span className="text-red-600"> — à faire</span>}</p>
                    )}
                  </div>
                )}

                {e.statut === 'attendu' && (
                  <EtapesAttente examen={e} labo={lb} onMaj={(c) => maj(e, c, 'L’examen n’a pas pu être mis à jour.')} />
                )}
                {e.statut === 'attendu' && (
                  <SaisieResultat
                    examen={e} docs={docs} doctorId={doctorId} patientId={patientId}
                    onDocAjoute={(d) => setDocs((x) => [d, ...x])}
                    onEnregistrer={(c) => maj(e, { ...c, statut: 'recu' }, 'Le résultat n’a pas pu être enregistré.')}
                  />
                )}
                {e.statut === 'recu' && (
                  <ValidationLecture
                    onValider={async (s) => {
                      const r = await maj(e, champsLecture(s), 'La lecture n’a pas pu être validée.')
                      if (r) return r
                      if (s.rappelLe && s.suivi.trim()) {
                        const { error } = await supabase.from('recalls').insert(ligneRappelSuivi(e, s.suivi, s.rappelLe, doctorId, patientId))
                        setInfo(error ? 'Lecture validée, mais le rappel n’a pas pu être créé : programmez-le depuis les rappels.' : `Lecture validée. Rappel de suivi programmé le ${formatDateShort(s.rappelLe)}.`)
                      } else setInfo('Lecture validée.')
                    }}
                  />
                )}

                <div className="flex flex-wrap gap-2">
                  {e.statut === 'suivi_requis' && !e.suivi_fait_le && (
                    <Button type="button" size="sm" onClick={async () => { const r = await maj(e, { statut: 'examine', suivi_fait_le: new Date().toISOString() }, 'Le suivi n’a pas pu être noté.'); if (r) setErreur(r) }}>Suivi fait</Button>
                  )}
                  {(e.statut === 'attendu') && (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={() => setFormulaire({ examen: e })}>Modifier</Button>
                      <Button type="button" size="sm" variant="ghost" className="text-red-600" onClick={() => setAAnnuler(e)}>Annuler l’examen</Button>
                    </>
                  )}
                  {e.statut === 'annule' && (
                    <Button type="button" size="sm" variant="outline" onClick={async () => { const r = await maj(e, { statut: 'attendu' }, 'L’examen n’a pas pu être rétabli.'); if (r) setErreur(r) }}>Rétablir</Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}

      <DemandeMotif
        ouvert={!!aAnnuler}
        titre="Annuler cet examen"
        explication={<>L’examen reste au dossier, barré, avec votre motif. Vous pourrez le rétablir.</>}
        choix={MOTIFS_ANNULATION_EXAMEN}
        libelleAction="Annuler l’examen"
        danger
        onValider={(m) => annuler(aAnnuler!, m)}
        onFermer={() => setAAnnuler(null)}
      />
    </div>
  )
}

/** Prélevé, puis envoyé (avec la date de retour proposée d'après le délai
 *  habituel du laboratoire). */
function EtapesAttente({ examen, labo, onMaj }: { examen: Examen; labo: Laboratoire | null; onMaj: (c: Record<string, unknown>) => Promise<string | void> }) {
  const [date, setDate] = useState(aujourdhui())
  const [erreur, setErreur] = useState('')
  if (examen.envoye_le) return null
  const etape = examen.preleve_le ? 'envoi' : 'prelevement'
  async function valider() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return
    setErreur('')
    const champs: Record<string, unknown> = etape === 'prelevement' ? { preleve_le: date } : { envoye_le: date }
    if (etape === 'envoi' && !examen.attendu_le) {
      const retour = dateRetourProposee(date, labo?.delai_jours)
      if (retour) champs.attendu_le = retour
    }
    const r = await onMaj(champs)
    if (r) setErreur(r)
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-gray-700">{etape === 'prelevement' ? 'Prélevé le' : 'Envoyé au laboratoire le'}</span>
      <Input type="date" className="w-auto" value={date} onChange={(x) => setDate(x.target.value)} aria-label={etape === 'prelevement' ? 'Date du prélèvement' : 'Date de l’envoi'} />
      <Button type="button" size="sm" variant="outline" onClick={valider}>Enregistrer</Button>
      {etape === 'envoi' && labo?.delai_jours != null && !examen.attendu_le && <span className="text-xs text-gray-500">Retour proposé : {labo.delai_jours} j après l’envoi.</span>}
      {erreur && <span className="text-xs text-red-600 w-full">{erreur}</span>}
    </div>
  )
}

/** L'arrivée du résultat : le texte (facultatif) et le document — un fichier
 *  importé ici, ou un document déjà dans le dossier. */
function SaisieResultat({ examen, docs, doctorId, patientId, onDocAjoute, onEnregistrer }: {
  examen: Examen; docs: DocCourt[]; doctorId: string; patientId: string
  onDocAjoute: (d: DocCourt) => void
  onEnregistrer: (c: Record<string, unknown>) => Promise<string | void>
}) {
  const supabase = useMemo(() => createClient(), [])
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState('')
  const [docId, setDocId] = useState('')
  const [recuLe, setRecuLe] = useState(aujourdhui())
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  async function importer(f: File) {
    if (f.size > 10 * 1024 * 1024) { setErreur('Le fichier ne doit pas dépasser 10 Mo.'); return }
    const ext = '.' + (f.name.split('.').pop() || '').toLowerCase()
    if (!['.pdf', '.jpg', '.jpeg', '.png', '.heic', '.webp'].includes(ext)) { setErreur('Joignez un PDF ou une image.'); return }
    setEnvoi(true); setErreur('')
    const chemin = `${doctorId}/${patientId}/${Date.now()}-${f.name.replace(/[^\w.\-]/g, '_').substring(0, 120)}`
    try {
      const up = await supabase.storage.from(BUCKET).upload(chemin, f, { contentType: f.type || undefined })
      if (up.error) throw up.error
      const { data, error } = await supabase.from('patient_documents').insert({
        doctor_id: doctorId, patient_id: patientId, file_path: chemin, file_name: f.name.substring(0, 200),
        file_type: f.type || null, file_size: f.size, categorie: categorieDocument(examen.type_resultat), date_examen: recuLe || null,
      }).select('id, file_name, file_path, created_at, categorie').single()
      if (error || !data) { await supabase.storage.from(BUCKET).remove([chemin]); throw error ?? new Error('') }
      onDocAjoute(data as DocCourt)
      setDocId((data as DocCourt).id)
    } catch (x) {
      setErreur(messageQuota(x) ?? 'Le document n’a pas pu être importé.')
    } finally { setEnvoi(false) }
  }

  async function valider() {
    if (!texte.trim() && !docId) { setErreur('Saisissez le résultat ou joignez le document.'); return }
    if (texte.length > 8000) { setErreur('Résultat trop long (8 000 caractères).'); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recuLe)) { setErreur('Date de réception invalide.'); return }
    setEnvoi(true); setErreur('')
    const r = await onEnregistrer({ resultat: texte.trim() || null, document_id: docId || null, recu_le: recuLe })
    setEnvoi(false)
    if (r) setErreur(r); else setOuvert(false)
  }

  if (!ouvert) return <Button type="button" size="sm" onClick={() => setOuvert(true)}>Résultat reçu</Button>
  return (
    <div className="rounded-xl border border-primary-200 p-3 space-y-2">
      <p className="font-medium text-gray-800">Résultat reçu</p>
      <label className="block text-xs font-medium text-gray-600">Reçu le
        <Input type="date" value={recuLe} onChange={(x) => setRecuLe(x.target.value)} />
      </label>
      <label className="block text-xs font-medium text-gray-600">Résultat (facultatif si le document est joint)
        <textarea className={champ} rows={4} maxLength={8000} value={texte} onChange={(x) => setTexte(x.target.value)}
          placeholder="Recopiez la conclusion du compte rendu, telle quelle." />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="block text-xs font-medium text-gray-600">Document déjà au dossier
          <select className={champ} value={docId} onChange={(x) => setDocId(x.target.value)}>
            <option value="">—</option>
            {docs.map((d) => <option key={d.id} value={d.id}>{d.file_name} ({formatDateShort(d.created_at.slice(0, 10))})</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-gray-600">… ou importer le compte rendu
          <input type="file" accept=".pdf,image/*" className="block w-full text-sm mt-1" disabled={envoi}
            onChange={(x) => { const f = x.target.files?.[0]; if (f) importer(f); x.target.value = '' }} />
        </label>
      </div>
      {erreur && <p className="text-xs text-red-600">{erreur}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setOuvert(false)} disabled={envoi}>Annuler</Button>
        <Button type="button" size="sm" onClick={valider} disabled={envoi}>{envoi ? '…' : 'Enregistrer le résultat'}</Button>
      </div>
    </div>
  )
}

/** La lecture validée par le médecin : son interprétation, sa décision et, si
 *  besoin, un suivi complémentaire (avec un rappel daté, facultatif). */
function ValidationLecture({ onValider }: { onValider: (s: SaisieLecture) => Promise<string | void> }) {
  const [s, setS] = useState<SaisieLecture>({ conclusion: '', decision: '', suivi: '', rappelLe: '' })
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const maj = (p: Partial<SaisieLecture>) => setS((x) => ({ ...x, ...p }))
  async function valider() {
    const p = problemesLecture(s, aujourdhui())
    if (p.length) { setErreur(p.join(' ')); return }
    setEnvoi(true); setErreur('')
    const r = await onValider(s)
    setEnvoi(false)
    if (r) setErreur(r)
  }
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
      <p className="font-medium text-gray-800">Valider la lecture</p>
      <label className="block text-xs font-medium text-gray-600">Votre lecture du résultat
        <textarea className={champ} rows={2} maxLength={4000} value={s.conclusion} onChange={(x) => maj({ conclusion: x.target.value })} />
      </label>
      <label className="block text-xs font-medium text-gray-600">Décision médicale (facultatif)
        <textarea className={champ} rows={2} maxLength={2000} value={s.decision} onChange={(x) => maj({ decision: x.target.value })} />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
        <label className="block text-xs font-medium text-gray-600">Suivi complémentaire (facultatif)
          <Input value={s.suivi} maxLength={1000} onChange={(x) => maj({ suivi: x.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Rappel le (facultatif)
          <Input type="date" value={s.rappelLe} onChange={(x) => maj({ rappelLe: x.target.value })} />
        </label>
      </div>
      <p className="text-xs text-gray-500">Avec un suivi, l’examen reste signalé jusqu’à ce que vous le notiez « fait ». Le rappel rejoint les rappels de suivi habituels (le patient reçoit la relance habituelle, sans le motif).</p>
      {erreur && <p className="text-xs text-red-600">{erreur}</p>}
      <div className="flex justify-end">
        <Button type="button" size="sm" onClick={valider} disabled={envoi}>{envoi ? '…' : 'Valider la lecture'}</Button>
      </div>
    </div>
  )
}

function FormulaireExamen({ examen, labos, lesions, actes, onCreerLabo, onEnregistrer, onFermer }: {
  examen: Examen | null; labos: Laboratoire[]; lesions: LesionSuivie[]; actes: ActeCourt[]
  onCreerLabo: (nom: string, tel: string, delai: string, type: TypeLabo) => Promise<Laboratoire | string>
  onEnregistrer: (s: SaisieExamen) => Promise<string | void>
  onFermer: () => void
}) {
  const [s, setS] = useState<SaisieExamen>(examen ? saisieDepuisExamen(examen) : saisieExamenVide(aujourdhui()))
  const [nouveauLabo, setNouveauLabo] = useState<{ nom: string; tel: string; delai: string } | null>(null)
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const maj = (p: Partial<SaisieExamen>) => setS((x) => ({ ...x, ...p }))
  const typeLabo = typeLaboPour(s.type_resultat)
  const labosTries = [...labos].filter((l) => l.type_labo !== 'prothese').sort((a, b) => (a.type_labo === typeLabo ? 0 : 1) - (b.type_labo === typeLabo ? 0 : 1) || a.nom.localeCompare(b.nom))
  const lb = labos.find((l) => l.id === s.laboratoire_id) ?? null
  const retour = dateRetourProposee(s.envoye_le || s.preleve_le || null, lb?.delai_jours)

  async function valider() {
    const p = problemesExamen(s)
    if (p.length) { setErreur(p.join(' ')); return }
    setEnvoi(true); setErreur('')
    const r = await onEnregistrer({ ...s, laboratoire_nom: lb?.nom ?? s.laboratoire_nom })
    setEnvoi(false)
    if (r) setErreur(r)
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-primary-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-gray-900">{examen ? 'Modifier l’examen' : 'Nouvel examen'}</p>
        <button type="button" onClick={onFermer} className="text-gray-400 hover:text-gray-600" aria-label="Fermer"><X className="h-4 w-4" /></button>
      </div>
      <div>
        <p className="text-xs font-medium text-gray-600 mb-1">Type d’examen</p>
        <div className="flex flex-wrap gap-1.5">
          {TYPES_EXAMEN.map((t) => (
            <button key={t.valeur} type="button" title={t.aide}
              onClick={() => maj({ type_resultat: t.valeur, libelle: s.libelle || (t.valeur === 'autre' ? '' : t.libelle) })}
              className={`px-2.5 py-1 rounded-full text-xs border ${s.type_resultat === t.valeur ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-700 border-gray-200 hover:border-primary-300'}`}>
              {t.libelle}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-gray-600">Intitulé
          <Input value={s.libelle} onChange={(x) => maj({ libelle: x.target.value })} maxLength={200} placeholder="Ex : Biopsie cutanée — histologie" />
        </label>
        <label className="block text-xs font-medium text-gray-600">Indication
          <Input value={s.indication} onChange={(x) => maj({ indication: x.target.value })} maxLength={500} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Lésion suivie (facultatif)
          <select className={champ} value={s.lesion_id} onChange={(x) => maj({ lesion_id: x.target.value })}>
            <option value="">—</option>
            {lesions.filter((l) => l.statut !== 'retiree' || l.id === s.lesion_id).map((l) => <option key={l.id} value={l.id}>{identifiantLesion(l)} · {libelleZone(l.vue, l.zone)}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-gray-600">Acte d’origine (facultatif)
          <select className={champ} value={s.acte_id} onChange={(x) => maj({ acte_id: x.target.value })}>
            <option value="">—</option>
            {actes.map((a) => <option key={a.id} value={a.id}>{formatDateShort(a.date_acte)} — {a.libelle}</option>)}
          </select>
        </label>
        <div className="text-xs font-medium text-gray-600 sm:col-span-2">Laboratoire
          {nouveauLabo ? (
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px_110px_auto] gap-2 mt-1 items-end">
              <Input placeholder="Nom" value={nouveauLabo.nom} maxLength={120} onChange={(x) => setNouveauLabo({ ...nouveauLabo, nom: x.target.value })} aria-label="Nom du laboratoire" />
              <Input placeholder="Téléphone" value={nouveauLabo.tel} maxLength={30} onChange={(x) => setNouveauLabo({ ...nouveauLabo, tel: x.target.value })} aria-label="Téléphone du laboratoire" />
              <Input placeholder="Délai (j)" inputMode="numeric" value={nouveauLabo.delai} onChange={(x) => setNouveauLabo({ ...nouveauLabo, delai: x.target.value })} aria-label="Délai habituel en jours" />
              <div className="flex gap-1">
                <Button type="button" size="sm" onClick={async () => {
                  const r = await onCreerLabo(nouveauLabo.nom, nouveauLabo.tel, nouveauLabo.delai, typeLabo)
                  if (typeof r === 'string') { setErreur(r); return }
                  maj({ laboratoire_id: r.id, laboratoire_nom: r.nom }); setNouveauLabo(null); setErreur('')
                }}>Ajouter</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setNouveauLabo(null)}>Annuler</Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 mt-1">
              <select className={champ} value={s.laboratoire_id} onChange={(x) => maj({ laboratoire_id: x.target.value })}>
                <option value="">—</option>
                {labosTries.map((l) => <option key={l.id} value={l.id}>{l.nom} ({TYPES_LABO.find((t) => t.valeur === l.type_labo)?.libelle}{l.delai_jours != null ? `, ${l.delai_jours} j` : ''})</option>)}
              </select>
              <Button type="button" size="sm" variant="outline" onClick={() => setNouveauLabo({ nom: '', tel: '', delai: '' })}>Nouveau</Button>
            </div>
          )}
        </div>
        <label className="block text-xs font-medium text-gray-600">Prescrit le
          <Input type="date" value={s.prescrit_le} onChange={(x) => maj({ prescrit_le: x.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Prélevé le (facultatif)
          <Input type="date" value={s.preleve_le} onChange={(x) => maj({ preleve_le: x.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Envoyé le (facultatif)
          <Input type="date" value={s.envoye_le} onChange={(x) => maj({ envoye_le: x.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Retour attendu le (facultatif)
          <div className="flex gap-2">
            <Input type="date" value={s.attendu_le} onChange={(x) => maj({ attendu_le: x.target.value })} />
            {retour && retour !== s.attendu_le && <Button type="button" size="sm" variant="outline" onClick={() => maj({ attendu_le: retour })} title="D’après le délai habituel du laboratoire">{formatDateShort(retour)}</Button>}
          </div>
        </label>
      </div>
      <label className="block text-xs font-medium text-gray-600">Notes
        <textarea className={champ} rows={2} maxLength={2000} value={s.notes} onChange={(x) => maj({ notes: x.target.value })} />
      </label>
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onFermer} disabled={envoi}>Annuler</Button>
        <Button type="button" onClick={valider} disabled={envoi}>{envoi ? 'Enregistrement…' : 'Enregistrer l’examen'}</Button>
      </div>
    </div>
  )
}
