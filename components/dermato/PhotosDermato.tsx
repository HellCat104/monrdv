'use client'

// LES PHOTOGRAPHIES CLINIQUES — onglet du dossier dermatologique.
//
// ── CE QUI PROTÈGE LE PATIENT ───────────────────────────────────────────────
//
// • Pas de photo sans consentement : la base refuse l'enregistrement si aucun
//   consentement actif n'est rattaché (v114). L'écran le demande d'abord.
// • Le dépôt est privé ; chaque image s'affiche par une adresse temporaire
//   (10 minutes pour les vignettes, 5 pour l'image entière), jamais publique.
// • Une photo clinique ne va jamais dans l'espace patient (contrainte en base).
// • Elle est réencodée dans le navigateur avant l'envoi : les métadonnées de
//   l'appareil (position GPS, modèle de téléphone) ne quittent pas le cabinet.
// • Les zones intimes sont floutées dans les vignettes ; un clic les montre.
// • Elle ne s'efface pas : elle se retire du dossier, avec un motif (v108).
//
// ── CE QUE CE N'EST PAS ─────────────────────────────────────────────────────
//
// La comparaison avant/après est VISUELLE : deux images côte à côte, datées.
// Aucune mesure automatique, aucune interprétation, aucun diagnostic.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DemandeMotif from '@/components/shared/DemandeMotif'
import {
  CATEGORIE_PHOTO, PORTEES, consentementActif, resumeConsentement, libelleZone, toutesLesZones,
  zoneSensible, identifiantLesion, trierLesions, photosParJour, trierPhotos, jourPhoto, ordonnerPaire,
  intervalle, premiereEtDerniere, reperesValides, nomFichierPhoto,
  type ConsentementPhoto, type LesionSuivie, type PhotoClinique, type Repere,
} from '@/lib/cartographie'
import { redimensionnerEnJpeg } from '@/lib/image-navigateur'
import { messageQuota, DOC_MAX_OCTETS } from '@/lib/stockage'
import { tableAbsente, colonneAbsente } from '@/lib/migrations'
import { MOTIFS_RETRAIT_DOCUMENT, enteteMotif, messageRefusDocument, type ChoixMotif, type TypeMotif } from '@/lib/motifs-dossier'
import { formatDateShort } from '@/lib/utils'
import {
  Camera, Upload, X, Columns2, ChevronLeft, ChevronRight, EyeOff, MapPin, ShieldCheck, ShieldAlert,
  Printer, Plus, Trash2,
} from 'lucide-react'

const BUCKET = 'patient-documents'
const PAR_PAGE = 24
const DUREE_VIGNETTE = 600
const DUREE_IMAGE = 300
const COTE_IMAGE = 2560
const COTE_VIGNETTE = 480

const MOTIFS_RETRAIT_CONSENTEMENT: ChoixMotif[] = [
  { cle: 'autre', libelle: 'Le patient retire son accord', aide: 'Aucune nouvelle photo ne pourra être prise.' },
  { cle: 'erronee', libelle: 'Enregistré par erreur', aide: 'Mauvais patient, mauvaise portée…' },
]

interface ConsultationCourte { id: string; date_consultation: string | null; motif: string | null; statut: string | null }

const aujourdhui = () => new Date().toLocaleDateString('en-CA')

/** Venue de la cartographie (une lésion) ou de l'onglet Actes (un acte, v116). */
export interface DemandePhotos { lesionId: string; action: 'voir' | 'photographier'; n: number; acteId?: string }

export default function PhotosDermato({
  patientId, doctorId, demande = null, retourIci,
}: {
  patientId: string
  doctorId: string
  /** Venue de la cartographie : filtrer sur une lésion, ou la photographier. */
  demande?: DemandePhotos | null
  /** Adresse de retour pour le formulaire de consentement imprimable. */
  retourIci: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const [photos, setPhotos] = useState<PhotoClinique[]>([])
  const [consentements, setConsentements] = useState<ConsentementPhoto[]>([])
  const [lesions, setLesions] = useState<LesionSuivie[]>([])
  const [consultations, setConsultations] = useState<ConsultationCourte[]>([])
  const [chargement, setChargement] = useState(true)
  const [manqueMigration, setManqueMigration] = useState(false)
  const [erreur, setErreur] = useState('')

  const [filtreLesion, setFiltreLesion] = useState('')
  const [filtreZone, setFiltreZone] = useState('')
  const [filtreActe, setFiltreActe] = useState('')
  const [nbAffichees, setNbAffichees] = useState(PAR_PAGE)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const signeesLe = useRef<Record<string, number>>({})
  const [devoilees, setDevoilees] = useState<Set<string>>(new Set())

  const [selection, setSelection] = useState<string[]>([])
  const [modeComparer, setModeComparer] = useState(false)
  const [comparaison, setComparaison] = useState<[string, string] | null>(null)
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [aRetirer, setARetirer] = useState<PhotoClinique | null>(null)
  const [consentARetirer, setConsentARetirer] = useState<ConsentementPhoto | null>(null)
  const [depotOuvert, setDepotOuvert] = useState(false)
  const [depotLesion, setDepotLesion] = useState('')
  const [depotActe, setDepotActe] = useState('')

  const charger = useCallback(async () => {
    const [p, c, l, k] = await Promise.all([
      supabase.from('patient_documents').select('*').eq('patient_id', patientId).eq('categorie', CATEGORIE_PHOTO)
        .order('date_examen', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('consentements_photo').select('*').eq('patient_id', patientId).order('recueilli_le', { ascending: false }),
      supabase.from('lesions_cutanees').select('*').eq('patient_id', patientId).order('numero', { ascending: true }),
      supabase.from('consultations').select('id, date_consultation, motif, statut')
        .eq('patient_id', patientId).order('date_consultation', { ascending: false }).limit(30),
    ])
    if ((c.error && tableAbsente(c.error.code)) || (p.error && colonneAbsente(p.error.code))) {
      setManqueMigration(true)
    } else if (p.error || c.error) {
      setErreur('Les photographies n’ont pas pu être chargées.')
    } else {
      setPhotos(((p.data ?? []) as PhotoClinique[]).map((x) => ({ ...x, annotations: reperesValides(x.annotations) })))
      setConsentements((c.data ?? []) as ConsentementPhoto[])
    }
    setLesions((l.data ?? []) as LesionSuivie[])
    setConsultations((k.data ?? []) as ConsultationCourte[])
    setChargement(false)
  }, [supabase, patientId])
  useEffect(() => { charger() }, [charger])

  // Venue de la cartographie.
  useEffect(() => {
    if (!demande) return
    if (demande.action === 'voir') { setFiltreLesion(demande.lesionId); setFiltreZone(''); setFiltreActe(demande.acteId ?? '') }
    else { setDepotLesion(demande.lesionId); setDepotActe(demande.acteId ?? ''); setDepotOuvert(true) }
  }, [demande])

  const actif = useMemo(() => consentementActif(consentements), [consentements])
  const visibles = useMemo(() => photos.filter((p) => !p.archive_le), [photos])
  const retirees = useMemo(() => photos.filter((p) => !!p.archive_le), [photos])
  const filtrees = useMemo(() => trierPhotos(visibles.filter((p) =>
    (!filtreLesion || p.lesion_id === filtreLesion)
    && (!filtreActe || p.acte_id === filtreActe)
    && (!filtreZone || `${p.vue}|${p.zone}` === filtreZone))), [visibles, filtreLesion, filtreActe, filtreZone])
  const affichees = useMemo(() => filtrees.slice(0, nbAffichees), [filtrees, nbAffichees])
  const lesionDe = useCallback((id: string | null) => (id ? lesions.find((l) => l.id === id) ?? null : null), [lesions])
  const zonesPresentes = useMemo(() => {
    const vues = new Map<string, string>()
    for (const p of visibles) if (p.vue && p.zone) vues.set(`${p.vue}|${p.zone}`, libelleZone(p.vue, p.zone))
    return Array.from(vues.entries()).sort((a, b) => a[1].localeCompare(b[1]))
  }, [visibles])

  // Les adresses temporaires des vignettes affichées, renouvelées avant
  // d'expirer. Rien n'est demandé pour les photos hors de la page.
  const signer = useCallback(async (chemins: string[], duree: number) => {
    const maintenant = Date.now()
    const manquants = chemins.filter((c) => !signeesLe.current[c] || maintenant - signeesLe.current[c] > (duree - 60) * 1000)
    if (manquants.length === 0) return
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(manquants, duree)
    const m: Record<string, string> = {}
    for (const s of data ?? []) if (s.path && s.signedUrl) { m[s.path] = s.signedUrl; signeesLe.current[s.path] = maintenant }
    setUrls((u) => ({ ...u, ...m }))
  }, [supabase])
  useEffect(() => {
    const chemins = affichees.map((p) => p.miniature_path || p.file_path)
    if (chemins.length) signer(chemins, DUREE_VIGNETTE)
  }, [affichees, signer])

  function basculerSelection(id: string) {
    setSelection((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 2 ? [s[1], id] : [...s, id]))
  }

  function majPhoto(p: PhotoClinique) {
    setPhotos((prev) => prev.map((x) => (x.id === p.id ? { ...p, annotations: reperesValides(p.annotations) } : x)))
  }

  async function retirerPhoto(p: PhotoClinique, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const { data, error } = await supabase.from('patient_documents')
      .update({ archive_le: new Date().toISOString(), motif_archive: m.motif, motif_archive_type: m.type })
      .eq('id', p.id).select().single()
    if (error || !data) return messageRefusDocument(error)
    majPhoto(data as PhotoClinique)
    setARetirer(null); setOuverte(null)
    setSelection((s) => s.filter((x) => x !== p.id))
  }

  async function remettrePhoto(p: PhotoClinique) {
    if (!confirm('Remettre cette photo dans le dossier ?')) return
    const { data, error } = await supabase.from('patient_documents').update({ archive_le: null }).eq('id', p.id).select().single()
    if (error || !data) { alert(messageRefusDocument(error)); return }
    majPhoto(data as PhotoClinique)
  }

  async function retirerConsentement(c: ConsentementPhoto, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const { data, error } = await supabase.from('consentements_photo')
      .update({ retire_le: new Date().toISOString(), motif_retrait: m.motif })
      .eq('id', c.id).select().single()
      .setHeader('x-monrdv-motif', enteteMotif(m))
    if (error || !data) return 'Le retrait a échoué.'
    setConsentements((prev) => prev.map((x) => (x.id === c.id ? (data as ConsentementPhoto) : x)))
    setConsentARetirer(null)
  }

  async function ouvrirFormulaireSigne(documentId: string) {
    const { data: d } = await supabase.from('patient_documents').select('file_path').eq('id', documentId).maybeSingle()
    if (!d?.file_path) { alert('Le formulaire joint est introuvable.'); return }
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(d.file_path, 120)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
  }

  if (chargement) return <p className="text-sm text-gray-400 py-8 text-center">Chargement des photographies…</p>
  if (manqueMigration) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Les photographies cliniques seront disponibles dès la mise à jour de la base (migration v114).
      </div>
    )
  }

  const photoOuverte = ouverte ? photos.find((p) => p.id === ouverte) ?? null : null
  const paire = comparaison
    ? (() => {
        const a = photos.find((p) => p.id === comparaison[0]); const b = photos.find((p) => p.id === comparaison[1])
        return a && b ? ordonnerPaire(a, b) : null
      })()
    : null
  const lesionFiltree = lesionDe(filtreLesion)
  const avantApres = lesionFiltree ? premiereEtDerniere(filtrees) : null

  return (
    <div className="space-y-4">
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}

      {/* ── Le consentement ───────────────────────────────────────────── */}
      {actif ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span className="flex-1 min-w-[200px]">{resumeConsentement(actif, formatDateShort)}{actif.note ? ` · ${actif.note}` : ''}</span>
          {actif.document_id && (
            <button onClick={() => ouvrirFormulaireSigne(actif.document_id!)} className="text-xs font-semibold underline">Formulaire signé</button>
          )}
          <button onClick={() => setConsentARetirer(actif)} className="text-xs font-semibold text-emerald-700 hover:text-red-600">Retirer le consentement</button>
        </div>
      ) : (
        <FormulaireConsentement
          patientId={patientId} doctorId={doctorId} retourIci={retourIci} dejaRetire={consentements.length > 0}
          onEnregistre={(c) => setConsentements((prev) => [c, ...prev])}
        />
      )}

      {/* ── Ajouter des photos ────────────────────────────────────────── */}
      {actif && (
        depotOuvert ? (
          <DepotPhotos
            patientId={patientId} doctorId={doctorId} consentement={actif} lesions={lesions} consultations={consultations}
            lesionInitiale={depotLesion} acteId={depotActe}
            onAjout={(p) => setPhotos((prev) => [{ ...p, annotations: reperesValides(p.annotations) }, ...prev])}
            onFermer={() => { setDepotOuvert(false); setDepotLesion(''); setDepotActe('') }}
          />
        ) : (
          <Button type="button" onClick={() => setDepotOuvert(true)}><Plus className="h-4 w-4 mr-1" /> Ajouter des photos</Button>
        )
      )}

      {/* ── La galerie ────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-gray-900 mr-auto">Photographies {visibles.length > 0 && <span className="text-gray-400 font-normal">({filtrees.length}{filtrees.length !== visibles.length ? ` sur ${visibles.length}` : ''})</span>}</p>
          {lesions.length > 0 && (
            <select className="rounded-lg border border-gray-200 px-2 py-1.5 text-xs" value={filtreLesion} onChange={(e) => { setFiltreLesion(e.target.value); setNbAffichees(PAR_PAGE) }}>
              <option value="">Toutes les lésions</option>
              {trierLesions(lesions).map((l) => <option key={l.id} value={l.id}>{identifiantLesion(l)}{l.type ? ` · ${l.type}` : ''} — {libelleZone(l.vue, l.zone)}</option>)}
            </select>
          )}
          {zonesPresentes.length > 1 && (
            <select className="rounded-lg border border-gray-200 px-2 py-1.5 text-xs" value={filtreZone} onChange={(e) => { setFiltreZone(e.target.value); setNbAffichees(PAR_PAGE) }}>
              <option value="">Toutes les zones</option>
              {zonesPresentes.map(([cle, lib]) => <option key={cle} value={cle}>{lib}</option>)}
            </select>
          )}
          {visibles.length >= 2 && (
            <Button type="button" variant="outline" size="sm" onClick={() => { setModeComparer((m) => !m); setSelection([]) }} className={modeComparer ? 'border-primary-400 text-primary-700' : ''}>
              <Columns2 className="h-3.5 w-3.5 mr-1" /> {modeComparer ? 'Annuler la comparaison' : 'Comparer'}
            </Button>
          )}
        </div>

        {modeComparer && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-xs text-primary-800">
            <span className="flex-1">Choisissez deux photos ({selection.length}/2). La plus ancienne s’affichera à gauche.</span>
            <Button type="button" size="sm" disabled={selection.length !== 2} onClick={() => { setComparaison([selection[0], selection[1]]); setModeComparer(false); setSelection([]) }}>
              Comparer côte à côte
            </Button>
          </div>
        )}

        {filtreActe && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
            <span>Photos rattachées à un <strong>acte</strong> (onglet Actes).</span>
            <button className="underline" onClick={() => { setFiltreActe(''); setFiltreLesion('') }}>Voir toutes les photos</button>
          </div>
        )}

        {lesionFiltree && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
            <span>Lésion <strong>{identifiantLesion(lesionFiltree)}</strong>{lesionFiltree.type ? ` · ${lesionFiltree.type}` : ''} — {libelleZone(lesionFiltree.vue, lesionFiltree.zone)}</span>
            {avantApres && (
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setComparaison([avantApres[0].id, avantApres[1].id])}>
                <Columns2 className="h-3 w-3 mr-1" /> Première et dernière photo
              </Button>
            )}
            <button className="underline" onClick={() => setFiltreLesion('')}>Voir toutes les photos</button>
          </div>
        )}

        {filtrees.length === 0 ? (
          <p className="text-sm text-gray-500 py-4">
            {visibles.length === 0
              ? (actif ? 'Aucune photographie pour l’instant.' : 'Aucune photographie : recueillez d’abord le consentement du patient.')
              : 'Aucune photographie ne correspond à ce filtre.'}
          </p>
        ) : (
          <div className="space-y-4">
            {photosParJour(affichees).map(({ jour, photos: duJour }) => (
              <div key={jour}>
                <p className="text-xs font-semibold text-gray-500 mb-1.5">{formatDateShort(jour)}</p>
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                  {duJour.map((p) => {
                    const chemin = p.miniature_path || p.file_path
                    const flou = p.sensible && !devoilees.has(p.id)
                    const choisie = selection.includes(p.id)
                    const l = lesionDe(p.lesion_id)
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (modeComparer) basculerSelection(p.id)
                          else if (flou) setDevoilees((s) => new Set(s).add(p.id))
                          else setOuverte(p.id)
                        }}
                        className={`relative aspect-square overflow-hidden rounded-lg border bg-gray-100 text-left ${choisie ? 'ring-2 ring-primary-500 border-primary-500' : 'border-gray-200 hover:border-primary-300'}`}
                        title={[libelleZone(p.vue, p.zone), p.legende].filter(Boolean).join(' — ')}
                      >
                        {urls[chemin]
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={urls[chemin]} alt={p.legende || libelleZone(p.vue, p.zone) || 'Photographie clinique'} loading="lazy" decoding="async" className={`h-full w-full object-cover ${flou ? 'blur-xl scale-110' : ''}`} />
                          : <span className="absolute inset-0 animate-pulse bg-gray-200" />}
                        {flou && (
                          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/20 text-[10px] font-semibold text-white">
                            <EyeOff className="h-4 w-4" /> Afficher
                          </span>
                        )}
                        {l && <span className="absolute left-1 top-1 rounded bg-rose-600 px-1 text-[10px] font-bold text-white">{identifiantLesion(l)}</span>}
                        {choisie && <span className="absolute right-1 top-1 rounded-full bg-primary-600 px-1.5 text-[10px] font-bold text-white">{selection.indexOf(p.id) + 1}</span>}
                        {(p.vue && p.zone) && (
                          <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-3 text-[10px] text-white">
                            {libelleZone(p.vue, p.zone)}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            {filtrees.length > nbAffichees && (
              <div className="text-center">
                <Button type="button" variant="outline" size="sm" onClick={() => setNbAffichees((n) => n + PAR_PAGE)}>
                  Afficher les {Math.min(PAR_PAGE, filtrees.length - nbAffichees)} suivantes ({filtrees.length - nbAffichees} restantes)
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {retirees.length > 0 && (
        <details className="bg-white rounded-2xl border border-gray-100 p-4">
          <summary className="text-sm font-semibold text-gray-600 cursor-pointer">Photos retirées du dossier ({retirees.length})</summary>
          <ul className="divide-y divide-gray-100 mt-2">
            {retirees.map((p) => (
              <li key={p.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-500">
                  {formatDateShort(jourPhoto(p))} · {libelleZone(p.vue, p.zone) || p.file_name}
                  <span className="block text-xs">Retirée le {p.archive_le ? formatDateShort(p.archive_le) : '—'}{p.motif_archive ? ` — ${p.motif_archive}` : ''}</span>
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => remettrePhoto(p)}>Remettre</Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {consentements.filter((c) => c.retire_le).length > 0 && (
        <details className="text-xs text-gray-500">
          <summary className="cursor-pointer">Consentements retirés ({consentements.filter((c) => c.retire_le).length})</summary>
          <ul className="mt-1 space-y-1">
            {consentements.filter((c) => c.retire_le).map((c) => (
              <li key={c.id}>{resumeConsentement(c, formatDateShort)} — retiré le {formatDateShort(c.retire_le!)}{c.motif_retrait ? ` (${c.motif_retrait})` : ''}</li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-[11px] text-gray-400">
        Photos conservées dans le dossier privé du cabinet, affichées par des liens temporaires. Elles ne sont jamais visibles dans l’espace patient.
      </p>

      {photoOuverte && (
        <Visionneuse
          photo={photoOuverte}
          liste={filtrees.some((p) => p.id === photoOuverte.id) ? filtrees : visibles}
          lesions={lesions}
          consultations={consultations}
          consentement={consentements.find((c) => c.id === photoOuverte.consentement_id) ?? null}
          onNaviguer={(id) => setOuverte(id)}
          onMaj={majPhoto}
          onRetirer={() => setARetirer(photoOuverte)}
          onComparer={() => { setOuverte(null); setModeComparer(true); setSelection([photoOuverte.id]) }}
          onFermer={() => setOuverte(null)}
        />
      )}

      {paire && (
        <Comparaison paire={paire} lesions={lesions} onFermer={() => setComparaison(null)} />
      )}

      <DemandeMotif
        ouvert={!!aRetirer}
        titre="Retirer la photo du dossier"
        explication={<>La photo disparaît de la galerie et des comparaisons, mais n’est pas effacée : on peut la remettre.</>}
        choix={MOTIFS_RETRAIT_DOCUMENT}
        libelleAction="Retirer du dossier"
        onValider={(m) => retirerPhoto(aRetirer!, m)}
        onFermer={() => setARetirer(null)}
      />
      <DemandeMotif
        ouvert={!!consentARetirer}
        titre="Retirer le consentement à la photographie"
        explication={<>Aucune nouvelle photo ne pourra être enregistrée tant qu’un nouveau consentement n’aura pas été recueilli. Les photos déjà prises restent au dossier ; si le patient le demande, retirez-les une à une.</>}
        choix={MOTIFS_RETRAIT_CONSENTEMENT}
        libelleAction="Retirer le consentement"
        danger
        onValider={(m) => retirerConsentement(consentARetirer!, m)}
        onFermer={() => setConsentARetirer(null)}
      />
    </div>
  )
}

// ── Le recueil du consentement ──────────────────────────────────────────────

function FormulaireConsentement({ patientId, doctorId, retourIci, dejaRetire, onEnregistre }: {
  patientId: string; doctorId: string; retourIci: string; dejaRetire: boolean
  onEnregistre: (c: ConsentementPhoto) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [mode, setMode] = useState<'oral' | 'ecrit'>('oral')
  const [portee, setPortee] = useState<ConsentementPhoto['portee']>('suivi')
  const [date, setDate] = useState(aujourdhui())
  const [note, setNote] = useState('')
  const [fichier, setFichier] = useState<File | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')

  async function enregistrer() {
    setEnvoi(true); setErreur('')
    let documentId: string | null = null
    let chemin: string | null = null
    try {
      // Le formulaire signé, s'il est joint : un document du dossier comme un
      // autre (il apparaîtra aussi dans l'onglet Documents).
      if (fichier) {
        if (fichier.size > DOC_MAX_OCTETS) throw new Error('Le formulaire ne doit pas dépasser 10 Mo.')
        let corps: Blob = fichier
        let type = fichier.type || 'application/octet-stream'
        let ext = (fichier.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5)
        if (/^image\//.test(fichier.type)) {
          const jpeg = await redimensionnerEnJpeg(fichier, 2000, 0.85)
          if (!jpeg) throw new Error('Cette image n’a pas pu être lue. Enregistrez-la en JPEG ou en PDF.')
          corps = jpeg; type = 'image/jpeg'; ext = 'jpg'
        } else if (fichier.type !== 'application/pdf') {
          throw new Error('Joignez une photo ou un PDF du formulaire signé.')
        }
        chemin = `${doctorId}/${patientId}/${Date.now()}-consentement-photographie.${ext}`
        const up = await supabase.storage.from(BUCKET).upload(chemin, corps, { contentType: type })
        if (up.error) throw up.error
        const ins = await supabase.from('patient_documents').insert({
          doctor_id: doctorId, patient_id: patientId, file_path: chemin,
          file_name: `Consentement photographies signé (${formatDateShort(date)}).${ext}`,
          file_type: type, file_size: corps.size, categorie: 'autre', date_examen: date,
        }).select('id').single()
        if (ins.error || !ins.data) { await supabase.storage.from(BUCKET).remove([chemin]); chemin = null; throw ins.error ?? new Error('') }
        documentId = ins.data.id
      }
      const { data, error } = await supabase.from('consentements_photo').insert({
        doctor_id: doctorId, patient_id: patientId, mode, portee, recueilli_le: date,
        note: note.trim() || null, document_id: documentId,
      }).select().single()
      if (error || !data) throw error ?? new Error('')
      onEnregistre(data as ConsentementPhoto)
    } catch (e) {
      const msg = (e as { message?: string })?.message
      setErreur(messageQuota(e) ?? (msg && !/^[a-z_]+$/i.test(msg) && msg.length < 160 ? msg : 'L’enregistrement a échoué. Réessayez.'))
    } finally { setEnvoi(false) }
  }

  const champ = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm'
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
      <div className="flex items-start gap-2">
        <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-gray-900">Consentement à la photographie</p>
          <p className="text-sm text-gray-600">
            {dejaRetire ? 'Le dernier consentement a été retiré. ' : ''}
            Aucune photo ne peut être enregistrée sans l’accord du patient. Notez-le ici ; s’il est écrit, joignez le formulaire signé.
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium text-gray-600">Accord</legend>
          {(['oral', 'ecrit'] as const).map((m) => (
            <label key={m} className="flex items-center gap-2 text-sm">
              <input type="radio" name="mode-consentement" checked={mode === m} onChange={() => setMode(m)} />
              {m === 'oral' ? 'Donné oralement' : 'Écrit et signé'}
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium text-gray-600">Pour</legend>
          {PORTEES.map((p) => (
            <label key={p.cle} className="flex items-center gap-2 text-sm">
              <input type="radio" name="portee-consentement" checked={portee === p.cle} onChange={() => setPortee(p.cle)} />
              {p.libelle}
            </label>
          ))}
        </fieldset>
        <div>
          <label className="text-xs font-medium text-gray-600">Recueilli le</label>
          <Input type="date" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-600">Précision (facultatif)</label>
          <Input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Ex : pas de photo du visage" />
        </div>
      </div>
      {mode === 'ecrit' && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <a href={`/certificat/nouveau/${patientId}?famille=consentement&modele=consent_photo&back=${encodeURIComponent(retourIci)}`}
            className="inline-flex items-center gap-1.5 text-primary-600 hover:underline">
            <Printer className="h-4 w-4" /> Préparer le formulaire à signer
          </a>
          <label className="inline-flex items-center gap-1.5 text-gray-700">
            <Upload className="h-4 w-4" /> Joindre le formulaire signé :
            <input type="file" accept="image/*,application/pdf" className="text-xs" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
          </label>
        </div>
      )}
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      <div className="flex justify-end">
        <Button type="button" onClick={enregistrer} disabled={envoi || !date}>{envoi ? 'Enregistrement…' : 'Enregistrer le consentement'}</Button>
      </div>
    </div>
  )
}

// ── Le dépôt ────────────────────────────────────────────────────────────────

function DepotPhotos({ patientId, doctorId, consentement, lesions, consultations, lesionInitiale, acteId = '', onAjout, onFermer }: {
  patientId: string; doctorId: string; consentement: ConsentementPhoto
  lesions: LesionSuivie[]; consultations: ConsultationCourte[]; lesionInitiale: string
  /** Photos prises pendant un acte (v116) : rattachées à cet acte. */
  acteId?: string
  onAjout: (p: PhotoClinique) => void; onFermer: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const zones = useMemo(() => toutesLesZones(), [])
  const suivies = useMemo(() => trierLesions(lesions.filter((l) => l.statut === 'suivie')), [lesions])
  const duJour = consultations.find((c) => c.date_consultation?.slice(0, 10) === aujourdhui())
  const [lesionId, setLesionId] = useState(lesionInitiale)
  const lInit = lesions.find((l) => l.id === lesionInitiale)
  const [zone, setZone] = useState(lInit ? `${lInit.vue}|${lInit.zone}` : '')
  const [date, setDate] = useState(aujourdhui())
  const [legende, setLegende] = useState('')
  const [mesure, setMesure] = useState('')
  const [consultationId, setConsultationId] = useState(duJour?.id ?? '')
  const [sensible, setSensible] = useState(lInit ? zoneSensible(lInit.vue, lInit.zone) : false)
  const [etat, setEtat] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const importer = useRef<HTMLInputElement>(null)
  const appareil = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLesionId(lesionInitiale)
    const l = lesions.find((x) => x.id === lesionInitiale)
    if (l) { setZone(`${l.vue}|${l.zone}`); setSensible(zoneSensible(l.vue, l.zone)) }
  }, [lesionInitiale, lesions])

  function choisirLesion(id: string) {
    setLesionId(id)
    const l = lesions.find((x) => x.id === id)
    if (l) { setZone(`${l.vue}|${l.zone}`); setSensible(zoneSensible(l.vue, l.zone)) }
  }
  function choisirZone(v: string) {
    setZone(v)
    const [vu, zo] = v.split('|')
    if (v) setSensible(zoneSensible(vu, zo))
  }

  async function envoyer(fichiers: FileList | null) {
    if (!fichiers || fichiers.length === 0) return
    const liste = Array.from(fichiers).slice(0, 12)
    setEnvoi(true); setErreur('')
    const [vue, zo] = zone ? zone.split('|') : [null, null]
    let reussies = 0
    const echecs: string[] = []
    for (let i = 0; i < liste.length; i++) {
      const f = liste[i]
      setEtat(`Préparation de la photo ${i + 1} sur ${liste.length}…`)
      if (!/^image\//.test(f.type) && !/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name)) { echecs.push(`${f.name} : ce n’est pas une image`); continue }
      // L'une APRÈS l'autre : chaque appel décode la photo en pleine
      // résolution (≈ 48 Mo pour 12 Mpx) ; les deux à la fois peuvent faire
      // fermer l'onglet sur un téléphone modeste.
      const image = await redimensionnerEnJpeg(f, COTE_IMAGE, 0.92)
      const vignette = image ? await redimensionnerEnJpeg(f, COTE_VIGNETTE, 0.8) : null
      if (!image || !vignette) { echecs.push(`${f.name} : format non lu par le navigateur (enregistrez-la en JPEG)`); continue }
      if (image.size > DOC_MAX_OCTETS) { echecs.push(`${f.name} : trop lourde`); continue }
      setEtat(`Envoi de la photo ${i + 1} sur ${liste.length}…`)
      const base = `${doctorId}/${patientId}/${Date.now()}-${i}`
      const chemin = `${base}-photo.jpg`
      const mini = `${base}-vignette.jpg`
      try {
        const u1 = await supabase.storage.from(BUCKET).upload(chemin, image, { contentType: 'image/jpeg' })
        if (u1.error) throw u1.error
        const u2 = await supabase.storage.from(BUCKET).upload(mini, vignette, { contentType: 'image/jpeg' })
        if (u2.error) { await supabase.storage.from(BUCKET).remove([chemin]); throw u2.error }
        const { data, error } = await supabase.from('patient_documents').insert({
          doctor_id: doctorId, patient_id: patientId,
          file_path: chemin, miniature_path: mini,
          file_name: nomFichierPhoto(date, vue, zo, liste.length > 1 ? i : 0),
          file_type: 'image/jpeg', file_size: image.size + vignette.size,
          categorie: CATEGORIE_PHOTO, date_examen: date,
          vue, zone: zo, lesion_id: lesionId || null, consultation_id: consultationId || null,
          legende: legende.trim() || null, mesure: mesure.trim() || null,
          annotations: [], sensible, consentement_id: consentement.id,
          // La colonne n'existe qu'avec v116 : on ne l'envoie que si l'on vient d'un acte.
          ...(acteId ? { acte_id: acteId } : {}),
        }).select().single()
        // L'enregistrement refusé (quota, consentement retiré entre-temps) :
        // les deux fichiers sont orphelins, on les retire du dépôt.
        if (error || !data) { await supabase.storage.from(BUCKET).remove([chemin, mini]); throw error ?? new Error('') }
        onAjout(data as PhotoClinique)
        reussies++
      } catch (e) {
        const q = messageQuota(e)
        if (q) { setErreur(q); break }
        echecs.push(`${f.name} : l’envoi a échoué`)
      }
    }
    setEnvoi(false)
    setEtat(reussies ? `${reussies} photo${reussies > 1 ? 's' : ''} enregistrée${reussies > 1 ? 's' : ''}.` : '')
    if (echecs.length) setErreur((x) => [x, ...echecs].filter(Boolean).join(' — '))
    if (importer.current) importer.current.value = ''
    if (appareil.current) appareil.current.value = ''
    if (reussies && !echecs.length) { setLegende(''); setMesure('') }
  }

  const champ = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm'
  return (
    <div className="bg-white rounded-2xl border-2 border-primary-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-gray-900">Ajouter des photos</p>
        <button onClick={onFermer} className="text-gray-400 hover:text-gray-600" title="Fermer"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="text-xs font-medium text-gray-600">Lésion suivie</label>
          <select className={champ} value={lesionId} onChange={(e) => choisirLesion(e.target.value)}>
            <option value="">— Aucune —</option>
            {suivies.map((l) => <option key={l.id} value={l.id}>{identifiantLesion(l)}{l.type ? ` · ${l.type}` : ''} — {libelleZone(l.vue, l.zone)}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-gray-600">Zone</label>
          <select className={champ} value={zone} onChange={(e) => choisirZone(e.target.value)}>
            <option value="">— Non précisée —</option>
            {zones.map((z) => <option key={`${z.vue}|${z.zone}`} value={`${z.vue}|${z.zone}`}>{z.libelle}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium text-gray-600">Date de prise</label>
          <Input type="date" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="text-xs font-medium text-gray-600">Légende</label>
          <Input value={legende} maxLength={2000} onChange={(e) => setLegende(e.target.value)} placeholder="Ex : avant traitement, lumière du jour" />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-600">Mesure (si disponible)</label>
          <Input value={mesure} maxLength={200} onChange={(e) => setMesure(e.target.value)} placeholder="Ex : 8 mm (réglet)" />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-600">Consultation</label>
          <select className={champ} value={consultationId} onChange={(e) => setConsultationId(e.target.value)}>
            <option value="">— Aucune —</option>
            {consultations.map((c) => (
              <option key={c.id} value={c.id}>{c.date_consultation ? formatDateShort(c.date_consultation) : 'Sans date'}{c.motif ? ` — ${c.motif.slice(0, 40)}` : ''}</option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2 lg:col-span-2 self-end pb-2">
          <input type="checkbox" checked={sensible} onChange={(e) => setSensible(e.target.checked)} />
          Photo sensible : floutée dans les vignettes
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={importer} type="file" accept="image/*" multiple className="hidden" onChange={(e) => envoyer(e.target.files)} />
        <input ref={appareil} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => envoyer(e.target.files)} />
        <Button type="button" disabled={envoi} onClick={() => importer.current?.click()}><Upload className="h-4 w-4 mr-1" /> Importer depuis l’ordinateur</Button>
        <Button type="button" variant="outline" disabled={envoi} onClick={() => appareil.current?.click()}><Camera className="h-4 w-4 mr-1" /> Prendre une photo</Button>
      </div>
      <p className="text-[11px] text-gray-400">
        « Prendre une photo » ouvre l’appareil photo sur un téléphone ou une tablette. Chaque photo est réencodée avant l’envoi (jusqu’à {COTE_IMAGE} px) : sa position GPS et les informations de l’appareil ne sont pas conservées. Jusqu’à 12 photos à la fois.
      </p>
      {etat && <p className="text-sm text-gray-600">{etat}</p>}
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
    </div>
  )
}

// ── La visionneuse ──────────────────────────────────────────────────────────

function useImageSignee(chemin: string | null, duree: number): string | null {
  const supabase = useMemo(() => createClient(), [])
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let vivant = true
    setUrl(null)
    if (!chemin) return
    supabase.storage.from(BUCKET).createSignedUrl(chemin, duree).then(({ data }) => { if (vivant) setUrl(data?.signedUrl ?? null) })
    return () => { vivant = false }
  }, [supabase, chemin, duree])
  return url
}

function ImageAnnotee({ url, reperes, onPoser, alt }: {
  url: string | null; reperes: Repere[]; alt: string
  onPoser?: (x: number, y: number) => void
}) {
  return (
    <div className="relative inline-block max-w-full">
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt={alt} draggable={false}
            onClick={(e) => {
              if (!onPoser) return
              const r = (e.target as HTMLImageElement).getBoundingClientRect()
              onPoser((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
            }}
            className={`block max-h-[70vh] max-w-full object-contain ${onPoser ? 'cursor-crosshair' : ''}`} />
        : <div className="h-64 w-64 animate-pulse rounded bg-gray-700" />}
      {url && reperes.map((r, i) => (
        <span key={i} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-[11px] font-bold text-white shadow">
          {i + 1}
        </span>
      ))}
    </div>
  )
}

function Visionneuse({ photo, liste, lesions, consultations, consentement, onNaviguer, onMaj, onRetirer, onComparer, onFermer }: {
  photo: PhotoClinique; liste: PhotoClinique[]; lesions: LesionSuivie[]; consultations: ConsultationCourte[]
  consentement: ConsentementPhoto | null
  onNaviguer: (id: string) => void; onMaj: (p: PhotoClinique) => void
  onRetirer: () => void; onComparer: () => void; onFermer: () => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const url = useImageSignee(photo.file_path, DUREE_IMAGE)
  const zones = useMemo(() => toutesLesZones(), [])
  const [devoile, setDevoile] = useState(!photo.sensible)
  const [poser, setPoser] = useState(false)
  const [f, setF] = useState(() => formDe(photo))
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState('')
  const [enregistre, setEnregistre] = useState(false)

  // Remise à zéro en CHANGEANT de photo seulement : l'enregistrement met à
  // jour la photo affichée, et ne doit pas effacer la confirmation.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setF(formDe(photo)); setDevoile(!photo.sensible); setPoser(false); setErreur(''); setEnregistre(false) }, [photo.id])

  const i = liste.findIndex((p) => p.id === photo.id)
  const precedente = i > 0 ? liste[i - 1] : null
  const suivante = i >= 0 && i < liste.length - 1 ? liste[i + 1] : null

  useEffect(() => {
    function clavier(e: KeyboardEvent) {
      const cible = e.target as HTMLElement
      if (cible && ['INPUT', 'TEXTAREA', 'SELECT'].includes(cible.tagName)) return
      if (e.key === 'Escape') onFermer()
      if (e.key === 'ArrowLeft' && precedente) onNaviguer(precedente.id)
      if (e.key === 'ArrowRight' && suivante) onNaviguer(suivante.id)
    }
    window.addEventListener('keydown', clavier)
    return () => window.removeEventListener('keydown', clavier)
  }, [precedente, suivante, onNaviguer, onFermer])

  async function enregistrer() {
    setEnvoi(true); setErreur('')
    const [vue, zone] = f.zone ? f.zone.split('|') : [null, null]
    const { data, error } = await supabase.from('patient_documents').update({
      legende: f.legende.trim() || null, mesure: f.mesure.trim() || null, date_examen: f.date || null,
      vue, zone, lesion_id: f.lesion || null, consultation_id: f.consultation || null,
      sensible: f.sensible, annotations: reperesValides(f.reperes),
    }).eq('id', photo.id).select().single()
    setEnvoi(false)
    if (error || !data) { setErreur(messageRefusDocument(error)); return }
    onMaj(data as PhotoClinique)
    setEnregistre(true)
  }

  const l = lesions.find((x) => x.id === photo.lesion_id)
  const champ = 'w-full rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm'
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-950 lg:flex-row" role="dialog" aria-modal="true" aria-label="Photographie clinique">
      <div className="relative flex flex-1 items-center justify-center overflow-auto p-3 min-h-[45vh]">
        <button onClick={onFermer} className="absolute right-3 top-3 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" title="Fermer (Échap)"><X className="h-5 w-5" /></button>
        {precedente && <button onClick={() => onNaviguer(precedente.id)} className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" title="Précédente"><ChevronLeft className="h-6 w-6" /></button>}
        {suivante && <button onClick={() => onNaviguer(suivante.id)} className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" title="Suivante"><ChevronRight className="h-6 w-6" /></button>}
        {devoile ? (
          <ImageAnnotee url={url} reperes={f.reperes} alt={photo.legende || 'Photographie clinique'}
            onPoser={poser ? (x, y) => { setF((v) => ({ ...v, reperes: [...v.reperes, { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, texte: '' }] })); setPoser(false); setEnregistre(false) } : undefined} />
        ) : (
          <button onClick={() => setDevoile(true)} className="flex flex-col items-center gap-2 rounded-xl border border-white/30 px-6 py-8 text-white">
            <EyeOff className="h-6 w-6" /> Photo sensible — afficher
          </button>
        )}
      </div>

      <div className="w-full shrink-0 overflow-y-auto bg-white p-4 lg:w-[360px] space-y-3 max-h-[55vh] lg:max-h-none">
        <div>
          <p className="font-semibold text-gray-900">{formatDateShort(jourPhoto(photo))}{l ? ` · ${identifiantLesion(l)}` : ''}</p>
          <p className="text-xs text-gray-500">{libelleZone(photo.vue, photo.zone) || 'Zone non précisée'}{i >= 0 ? ` · ${i + 1} / ${liste.length}` : ''}</p>
          {consentement && <p className="text-[11px] text-gray-400 mt-0.5">{resumeConsentement(consentement, formatDateShort)}{consentement.retire_le ? ' (retiré depuis)' : ''}</p>}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-600">Repères ({f.reperes.length})</p>
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setPoser((v) => !v); setDevoile(true) }}>
              <MapPin className="h-3 w-3 mr-1" /> {poser ? 'Touchez la photo…' : 'Ajouter un repère'}
            </Button>
          </div>
          {f.reperes.map((r, k) => (
            <div key={k} className="flex items-center gap-1.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">{k + 1}</span>
              <input className={champ} value={r.texte} maxLength={200} placeholder="Ex : bord irrégulier"
                onChange={(e) => { const t = e.target.value; setF((v) => ({ ...v, reperes: v.reperes.map((x, j) => (j === k ? { ...x, texte: t } : x)) })); setEnregistre(false) }} />
              <button onClick={() => { setF((v) => ({ ...v, reperes: v.reperes.filter((_, j) => j !== k) })); setEnregistre(false) }} className="text-gray-400 hover:text-red-600" title="Retirer ce repère"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div><label className="text-xs font-medium text-gray-600">Légende</label>
            <textarea className={`${champ} min-h-[56px]`} value={f.legende} maxLength={2000} onChange={(e) => { setF({ ...f, legende: e.target.value }); setEnregistre(false) }} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="text-xs font-medium text-gray-600">Mesure</label>
              <input className={champ} value={f.mesure} maxLength={200} onChange={(e) => { setF({ ...f, mesure: e.target.value }); setEnregistre(false) }} placeholder="8 mm" /></div>
            <div><label className="text-xs font-medium text-gray-600">Date de prise</label>
              <input type="date" className={champ} value={f.date} max={aujourdhui()} onChange={(e) => { setF({ ...f, date: e.target.value }); setEnregistre(false) }} /></div>
          </div>
          <div><label className="text-xs font-medium text-gray-600">Zone</label>
            <select className={champ} value={f.zone} onChange={(e) => { setF({ ...f, zone: e.target.value }); setEnregistre(false) }}>
              <option value="">— Non précisée —</option>
              {zones.map((z) => <option key={`${z.vue}|${z.zone}`} value={`${z.vue}|${z.zone}`}>{z.libelle}</option>)}
            </select></div>
          <div><label className="text-xs font-medium text-gray-600">Lésion</label>
            <select className={champ} value={f.lesion} onChange={(e) => { setF({ ...f, lesion: e.target.value }); setEnregistre(false) }}>
              <option value="">— Aucune —</option>
              {trierLesions(lesions).map((x) => <option key={x.id} value={x.id}>{identifiantLesion(x)}{x.type ? ` · ${x.type}` : ''} — {libelleZone(x.vue, x.zone)}</option>)}
            </select></div>
          <div><label className="text-xs font-medium text-gray-600">Consultation</label>
            <select className={champ} value={f.consultation} onChange={(e) => { setF({ ...f, consultation: e.target.value }); setEnregistre(false) }}>
              <option value="">— Aucune —</option>
              {consultations.map((c) => <option key={c.id} value={c.id}>{c.date_consultation ? formatDateShort(c.date_consultation) : 'Sans date'}{c.motif ? ` — ${c.motif.slice(0, 40)}` : ''}</option>)}
            </select></div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={f.sensible} onChange={(e) => { setF({ ...f, sensible: e.target.checked }); setEnregistre(false) }} /> Photo sensible (floutée dans les vignettes)
          </label>
        </div>

        {erreur && <p className="text-sm text-red-600">{erreur}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={enregistrer} disabled={envoi}>{envoi ? 'Enregistrement…' : enregistre ? 'Enregistré ✓' : 'Enregistrer'}</Button>
          <Button type="button" variant="outline" size="sm" onClick={onComparer}><Columns2 className="h-3.5 w-3.5 mr-1" /> Comparer avec…</Button>
          <Button type="button" variant="outline" size="sm" className="text-gray-500" onClick={onRetirer}>Retirer du dossier</Button>
        </div>
      </div>
    </div>
  )
}

function formDe(p: PhotoClinique) {
  return {
    legende: p.legende ?? '', mesure: p.mesure ?? '', date: p.date_examen ?? '',
    zone: p.vue && p.zone ? `${p.vue}|${p.zone}` : '', lesion: p.lesion_id ?? '', consultation: p.consultation_id ?? '',
    sensible: !!p.sensible, reperes: reperesValides(p.annotations),
  }
}

// ── La comparaison avant / après ────────────────────────────────────────────

function Comparaison({ paire, lesions, onFermer }: { paire: [PhotoClinique, PhotoClinique]; lesions: LesionSuivie[]; onFermer: () => void }) {
  const [avant, apres] = paire
  const urlAvant = useImageSignee(avant.file_path, DUREE_IMAGE)
  const urlApres = useImageSignee(apres.file_path, DUREE_IMAGE)
  const [reperes, setReperes] = useState(true)

  useEffect(() => {
    const clavier = (e: KeyboardEvent) => { if (e.key === 'Escape') onFermer() }
    window.addEventListener('keydown', clavier)
    return () => window.removeEventListener('keydown', clavier)
  }, [onFermer])

  const colonne = (p: PhotoClinique, url: string | null, titre: string) => {
    const l = lesions.find((x) => x.id === p.lesion_id)
    return (
      <div className="flex min-h-0 min-w-0 flex-col items-center gap-2">
        <p className="text-xs sm:text-sm text-white text-center"><span className="font-semibold">{titre}</span> · {formatDateShort(jourPhoto(p))}{l ? ` · ${identifiantLesion(l)}` : ''}</p>
        <ImageAnnotee url={url} reperes={reperes ? reperesValides(p.annotations) : []} alt={`${titre} — ${p.legende ?? ''}`} />
        <p className="text-xs text-white/70 text-center">{[libelleZone(p.vue, p.zone), p.mesure, p.legende].filter(Boolean).join(' · ')}</p>
      </div>
    )
  }
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-950 p-3" role="dialog" aria-modal="true" aria-label="Comparaison de deux photographies">
      <div className="flex flex-wrap items-center gap-3 pb-2">
        <p className="text-white font-semibold">Comparaison visuelle — {intervalle(jourPhoto(avant), jourPhoto(apres))}</p>
        <label className="flex items-center gap-1.5 text-xs text-white/80">
          <input type="checkbox" checked={reperes} onChange={(e) => setReperes(e.target.checked)} /> Repères
        </label>
        <button onClick={onFermer} className="ml-auto rounded-full bg-white/10 p-2 text-white hover:bg-white/20" title="Fermer (Échap)"><X className="h-5 w-5" /></button>
      </div>
      <p className="pb-3 text-[11px] text-white/60">Deux images côte à côte, la plus ancienne à gauche. Aucune mesure ni interprétation automatique : la lecture reste celle du médecin.</p>
      {/* Côte à côte même sur téléphone : empilées, on ne voyait jamais les
          deux images à la fois, ce qui est tout l'objet de la comparaison. */}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-auto md:gap-4">
        {colonne(avant, urlAvant, 'Avant')}
        {colonne(apres, urlApres, 'Après')}
      </div>
    </div>
  )
}
