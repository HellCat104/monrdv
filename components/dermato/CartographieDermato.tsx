'use client'

// LA CARTOGRAPHIE DES LÉSIONS — onglet du dossier dermatologique.
//
// Le geste : on choisit une vue (face, dos, visage…), on touche la zone où
// se trouve la lésion, on la décrit. Elle reçoit un numéro (L1, L2…) posé
// par la base, et elle reste là d'une consultation à l'autre : c'est ce qui
// permet, six mois plus tard, de dire « L3 » plutôt que « le grain de beauté
// du dos, celui un peu à gauche ».
//
// Une lésion ne s'efface pas : elle se RETIRE du suivi, avec un motif
// (excisée, notée par erreur…). Le journal garde la trace de tout.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DemandeMotif from '@/components/shared/DemandeMotif'
import SchemaCorps from '@/components/dermato/SchemaCorps'
import {
  VUES, vueDe, libelleZone, identifiantLesion, trierLesions, compteParVue, toutesLesZones,
  type LesionSuivie,
} from '@/lib/cartographie'
import { VOCABULAIRE_LESION } from '@/lib/dermato'
import { tableAbsente } from '@/lib/migrations'
import { enteteMotif, type ChoixMotif, type TypeMotif } from '@/lib/motifs-dossier'
import { formatDateShort } from '@/lib/utils'
import { Camera, Crosshair, MapPin, Pencil, RotateCcw, Images } from 'lucide-react'

const MOTIFS_RETRAIT_LESION: ChoixMotif[] = [
  { cle: 'obsolete', libelle: 'N’est plus à suivre', aide: 'Excisée, guérie, disparue…' },
  { cle: 'erronee', libelle: 'Notée par erreur', aide: 'Doublon, mauvais patient, mauvaise zone…' },
  { cle: 'autre', libelle: 'Autre', aide: 'Précisez ci-dessous.' },
]

interface ConsultationCourte { id: string; date_consultation: string | null; motif: string | null; statut: string | null }

interface Brouillon {
  id: string | null
  vue: string
  zone: string
  x: number
  y: number
  type: string
  description: string
  taille: string
  decouverte_le: string
  consultation_id: string
}

const aujourdhui = () => new Date().toLocaleDateString('en-CA')

export default function CartographieDermato({
  patientId, doctorId, consultationId = null, onPhotos,
}: {
  patientId: string
  doctorId: string
  /** Ouverte depuis une consultation : les nouvelles lésions y sont rattachées. */
  consultationId?: string | null
  /** Ouvre l'onglet Photos sur une lésion (filtre, ou dépôt d'une photo). */
  onPhotos?: (lesionId: string, action: 'voir' | 'photographier') => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [lesions, setLesions] = useState<LesionSuivie[]>([])
  const [consultations, setConsultations] = useState<ConsultationCourte[]>([])
  const [chargement, setChargement] = useState(true)
  const [manqueMigration, setManqueMigration] = useState(false)
  const [erreur, setErreur] = useState('')
  const [vueId, setVueId] = useState(VUES[0].id)
  const [active, setActive] = useState<string | null>(null)
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null)
  const [replacer, setReplacer] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [aRetirer, setARetirer] = useState<LesionSuivie | null>(null)
  const [voirRetirees, setVoirRetirees] = useState(false)
  const [nbPhotosParLesion, setNbPhotos] = useState<Record<string, number>>({})

  const charger = useCallback(async () => {
    const [l, c, ph] = await Promise.all([
      supabase.from('lesions_cutanees').select('*').eq('patient_id', patientId).order('numero', { ascending: true }),
      supabase.from('consultations').select('id, date_consultation, motif, statut')
        .eq('patient_id', patientId).order('date_consultation', { ascending: false }).limit(30),
      // Le nombre de photos par lésion : une colonne, rien d'autre.
      supabase.from('patient_documents').select('lesion_id')
        .eq('patient_id', patientId).eq('categorie', 'photo_clinique').is('archive_le', null).not('lesion_id', 'is', null),
    ])
    if (l.error) {
      if (tableAbsente(l.error.code)) setManqueMigration(true)
      else setErreur('Les lésions n’ont pas pu être chargées.')
    } else {
      setLesions((l.data ?? []) as LesionSuivie[])
    }
    setConsultations((c.data ?? []) as ConsultationCourte[])
    const n: Record<string, number> = {}
    for (const r of (ph.data ?? []) as { lesion_id: string | null }[]) if (r.lesion_id) n[r.lesion_id] = (n[r.lesion_id] ?? 0) + 1
    setNbPhotos(n)
    setChargement(false)
  }, [supabase, patientId])
  useEffect(() => { charger() }, [charger])

  const vue = vueDe(vueId) ?? VUES[0]
  const suivies = useMemo(() => trierLesions(lesions.filter((l) => l.statut === 'suivie')), [lesions])
  const retirees = useMemo(() => trierLesions(lesions.filter((l) => l.statut === 'retiree')), [lesions])
  const compte = useMemo(() => compteParVue(lesions), [lesions])
  const surLaVue = useMemo(
    () => (voirRetirees ? lesions : suivies).filter((l) => l.vue === vue.id),
    [lesions, suivies, voirRetirees, vue.id],
  )
  const zones = useMemo(() => toutesLesZones(), [])

  // Un brouillon de NOUVELLE lésion s'affiche sur le schéma comme une pastille.
  const fantome: LesionSuivie[] = brouillon && !brouillon.id && brouillon.vue === vue.id
    ? [{ id: '__nouvelle__', numero: null, vue: brouillon.vue, zone: brouillon.zone, x: brouillon.x, y: brouillon.y,
        type: null, description: null, taille: null, decouverte_le: null, consultation_id: null,
        statut: 'suivie', retiree_le: null, motif_retrait: null, created_at: '' }]
    : []

  function ouvrir(l: LesionSuivie) {
    setActive(l.id); setReplacer(false); setErreur('')
    setVueId(l.vue)
    setBrouillon({
      id: l.id, vue: l.vue, zone: l.zone, x: Number(l.x), y: Number(l.y),
      type: l.type ?? '', description: l.description ?? '', taille: l.taille ?? '',
      decouverte_le: l.decouverte_le ?? '', consultation_id: l.consultation_id ?? '',
    })
  }

  function surZone(zone: string, p: { x: number; y: number }) {
    setErreur('')
    if (brouillon && (replacer || !brouillon.id)) {
      // Replacer une lésion existante, ou déplacer le point d'une nouvelle.
      setBrouillon({ ...brouillon, vue: vue.id, zone, x: p.x, y: p.y })
      setReplacer(false)
      return
    }
    setActive(null)
    setBrouillon({
      id: null, vue: vue.id, zone, x: p.x, y: p.y, type: '', description: '', taille: '',
      // Par défaut : la consultation demandée, sinon celle du jour s'il y en a
      // une (on note la lésion pendant la visite). Modifiable dans la fiche.
      decouverte_le: aujourdhui(),
      consultation_id: consultationId ?? consultations.find((c) => c.date_consultation?.slice(0, 10) === aujourdhui())?.id ?? '',
    })
  }

  async function enregistrer() {
    if (!brouillon) return
    setEnvoi(true); setErreur('')
    const champs = {
      vue: brouillon.vue, zone: brouillon.zone, x: brouillon.x, y: brouillon.y,
      type: brouillon.type.trim() || null,
      description: brouillon.description.trim() || null,
      taille: brouillon.taille.trim() || null,
      decouverte_le: brouillon.decouverte_le || null,
      consultation_id: brouillon.consultation_id || null,
    }
    const r = brouillon.id
      ? await supabase.from('lesions_cutanees').update(champs).eq('id', brouillon.id).select().single()
      : await supabase.from('lesions_cutanees').insert({ ...champs, doctor_id: doctorId, patient_id: patientId }).select().single()
    setEnvoi(false)
    if (r.error || !r.data) { setErreur('L’enregistrement a échoué. Réessayez.'); return }
    const l = r.data as LesionSuivie
    setLesions((prev) => (brouillon.id ? prev.map((x) => (x.id === l.id ? l : x)) : [...prev, l]))
    setActive(l.id)
    setBrouillon(null)
  }

  async function retirer(l: LesionSuivie, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const libelle = MOTIFS_RETRAIT_LESION.find((c) => c.cle === m.type)?.libelle
    const motif = m.motif.trim() ? m.motif.trim() : (libelle ?? '')
    const { data, error } = await supabase.from('lesions_cutanees')
      .update({ statut: 'retiree', motif_retrait: motif })
      .eq('id', l.id).select().single()
      .setHeader('x-monrdv-motif', enteteMotif({ motif, type: m.type }))
    if (error || !data) return 'Le retrait a échoué.'
    setLesions((prev) => prev.map((x) => (x.id === l.id ? (data as LesionSuivie) : x)))
    setARetirer(null); setBrouillon(null)
  }

  async function reprendre(l: LesionSuivie) {
    if (!confirm(`Reprendre le suivi de ${identifiantLesion(l)} ?`)) return
    const { data, error } = await supabase.from('lesions_cutanees')
      .update({ statut: 'suivie' }).eq('id', l.id).select().single()
    if (error || !data) { alert('L’opération a échoué.'); return }
    setLesions((prev) => prev.map((x) => (x.id === l.id ? (data as LesionSuivie) : x)))
  }

  const lienConsultation = (id: string | null) => {
    const c = id ? consultations.find((x) => x.id === id) : null
    if (!c) return null
    const href = c.statut === 'validee' ? `/dermato/consultation/cr/${c.id}` : `/dermato/consultation/${patientId}?id=${c.id}`
    return (
      <a href={href} className="text-primary-600 hover:underline">
        Consultation du {c.date_consultation ? formatDateShort(c.date_consultation) : '—'}
      </a>
    )
  }

  if (chargement) return <p className="text-sm text-gray-400 py-8 text-center">Chargement de la cartographie…</p>
  if (manqueMigration) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        La cartographie des lésions sera disponible dès la mise à jour de la base (migration v114). Rien n’est perdu en attendant.
      </div>
    )
  }

  const champ = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200'

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-4 items-start">
      {/* ── Le schéma ─────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {VUES.map((v) => (
            <button
              key={v.id}
              onClick={() => { setVueId(v.id) }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${vueId === v.id ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-600 border-gray-200 hover:border-primary-300'}`}
            >
              {v.libelle}{compte[v.id] ? <span className={`ml-1 ${vueId === v.id ? 'text-white/80' : 'text-rose-600'}`}>· {compte[v.id]}</span> : null}
            </button>
          ))}
        </div>
        <div className={`mx-auto ${vue.largeur > 250 ? 'max-w-[420px]' : 'max-w-[300px]'}`}>
          <SchemaCorps
            vue={vue}
            lesions={[...surLaVue, ...fantome]}
            zoneActive={brouillon?.vue === vue.id ? brouillon.zone : null}
            lesionActive={active ?? (fantome.length ? '__nouvelle__' : null)}
            onZone={surZone}
            onLesion={(id) => { const l = lesions.find((x) => x.id === id); if (l) ouvrir(l) }}
            enAttenteDePoint={replacer || !brouillon}
          />
        </div>
        <p className="text-[11px] text-gray-400 text-center">{vue.aide}</p>
        <p className="text-xs text-gray-500 text-center flex items-center justify-center gap-1.5">
          <MapPin className="h-3.5 w-3.5" />
          {replacer ? 'Touchez le nouvel emplacement de la lésion (vous pouvez changer de vue).' : 'Touchez une zone pour y noter une lésion.'}
        </p>
        {retirees.length > 0 && (
          <label className="flex items-center justify-center gap-2 text-xs text-gray-500">
            <input type="checkbox" checked={voirRetirees} onChange={(e) => setVoirRetirees(e.target.checked)} />
            Afficher aussi les lésions retirées du suivi (en gris)
          </label>
        )}
      </div>

      {/* ── La fiche de la lésion, puis la liste ──────────────────────── */}
      <div className="space-y-3">
        {erreur && <p className="text-sm text-red-600">{erreur}</p>}

        {brouillon && (
          <div className="bg-white rounded-2xl border-2 border-primary-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-gray-900">
                  {brouillon.id ? `Lésion ${identifiantLesion(lesions.find((l) => l.id === brouillon.id) ?? { numero: null })}` : 'Nouvelle lésion'}
                </p>
                <p className="text-xs text-gray-500">{vueDe(brouillon.vue)?.libelle} — {libelleZone(brouillon.vue, brouillon.zone)}</p>
              </div>
              {brouillon.id && (
                <Button type="button" variant="outline" size="sm" onClick={() => setReplacer((r) => !r)} className={replacer ? 'border-primary-400 text-primary-700' : ''}>
                  <Crosshair className="h-3.5 w-3.5 mr-1" /> {replacer ? 'Touchez le schéma…' : 'Replacer'}
                </Button>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600">Zone</label>
              <select
                className={champ}
                value={`${brouillon.vue}|${brouillon.zone}`}
                onChange={(e) => {
                  const [v, z] = e.target.value.split('|')
                  const memeVue = v === brouillon.vue
                  // Changer de zone par la liste garde le point s'il reste sur
                  // la même vue ; sinon il se pose au centre de la nouvelle
                  // zone… que l'on ne connaît qu'approximativement : on invite
                  // à le replacer.
                  setBrouillon({ ...brouillon, vue: v, zone: z, ...(memeVue ? {} : { x: 0.5, y: 0.5 }) })
                  if (!memeVue) { setVueId(v); setReplacer(true) }
                }}
              >
                {zones.map((z) => <option key={`${z.vue}|${z.zone}`} value={`${z.vue}|${z.zone}`}>{z.libelle}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-gray-600">Type de lésion</label>
                <Input list="voc-carto-type" value={brouillon.type} onChange={(e) => setBrouillon({ ...brouillon, type: e.target.value })} placeholder="Ex : Lésion pigmentée" maxLength={200} />
                <datalist id="voc-carto-type">{(VOCABULAIRE_LESION.type ?? []).map((t) => <option key={t} value={t} />)}</datalist>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Taille</label>
                <Input value={brouillon.taille} onChange={(e) => setBrouillon({ ...brouillon, taille: e.target.value })} placeholder="Ex : 6 × 4 mm" maxLength={200} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Notée le</label>
                <Input type="date" value={brouillon.decouverte_le} onChange={(e) => setBrouillon({ ...brouillon, decouverte_le: e.target.value })} />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600">Consultation</label>
                <select className={champ} value={brouillon.consultation_id} onChange={(e) => setBrouillon({ ...brouillon, consultation_id: e.target.value })}>
                  <option value="">— Aucune —</option>
                  {consultations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.date_consultation ? formatDateShort(c.date_consultation) : 'Sans date'}{c.motif ? ` — ${c.motif.slice(0, 40)}` : ''}{c.statut === 'validee' ? '' : ' (brouillon)'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-gray-600">Description</label>
              <textarea className={`${champ} min-h-[70px]`} value={brouillon.description} maxLength={4000}
                onChange={(e) => setBrouillon({ ...brouillon, description: e.target.value })}
                placeholder="Ex : brune, bords réguliers, surveillée à la demande du patient" />
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              {brouillon.id && (() => {
                const l = lesions.find((x) => x.id === brouillon.id)
                return l && l.statut === 'suivie' ? (
                  <Button type="button" variant="outline" size="sm" className="mr-auto text-gray-500" onClick={() => setARetirer(l)}>
                    Retirer du suivi
                  </Button>
                ) : null
              })()}
              <Button type="button" variant="outline" size="sm" onClick={() => { setBrouillon(null); setReplacer(false) }}>Annuler</Button>
              <Button type="button" size="sm" onClick={enregistrer} disabled={envoi}>{envoi ? 'Enregistrement…' : 'Enregistrer'}</Button>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="font-semibold text-gray-900 mb-2">Lésions suivies {suivies.length > 0 && <span className="text-gray-400 font-normal">({suivies.length})</span>}</p>
          {suivies.length === 0 ? (
            <p className="text-sm text-gray-500">Aucune lésion suivie pour l’instant. Choisissez une vue et touchez la zone concernée.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {suivies.map((l) => (
                <CarteLesion key={l.id} l={l} active={active === l.id} nbPhotos={nbPhotosParLesion[l.id] ?? 0}
                  lienConsultation={lienConsultation(l.consultation_id)}
                  onOuvrir={() => ouvrir(l)} onPhotos={onPhotos} />
              ))}
            </ul>
          )}
        </div>

        {retirees.length > 0 && (
          <details className="bg-white rounded-2xl border border-gray-100 p-4">
            <summary className="text-sm font-semibold text-gray-600 cursor-pointer">Lésions retirées du suivi ({retirees.length})</summary>
            <ul className="divide-y divide-gray-100 mt-2">
              {retirees.map((l) => (
                <li key={l.id} className="py-2 flex items-start justify-between gap-3 text-sm">
                  <div className="text-gray-500">
                    <span className="font-semibold">{identifiantLesion(l)}</span> · {[l.type, libelleZone(l.vue, l.zone)].filter(Boolean).join(' · ')}
                    <p className="text-xs">Retirée le {l.retiree_le ? formatDateShort(l.retiree_le) : '—'}{l.motif_retrait ? ` — ${l.motif_retrait}` : ''}</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => reprendre(l)}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Reprendre</Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <DemandeMotif
        ouvert={!!aRetirer}
        titre={aRetirer ? `Retirer ${identifiantLesion(aRetirer)} du suivi` : ''}
        explication={<>La lésion quitte le schéma et la liste, mais reste au dossier : on peut reprendre son suivi. Ses photos restent dans l’onglet Photos.</>}
        choix={MOTIFS_RETRAIT_LESION}
        libelleAction="Retirer du suivi"
        onValider={(m) => retirer(aRetirer!, m)}
        onFermer={() => setARetirer(null)}
      />
    </div>
  )
}

function CarteLesion({ l, active, nbPhotos, lienConsultation, onOuvrir, onPhotos }: {
  l: LesionSuivie
  active: boolean
  nbPhotos: number
  lienConsultation: React.ReactNode
  onOuvrir: () => void
  onPhotos?: (lesionId: string, action: 'voir' | 'photographier') => void
}) {
  return (
    <li className={`py-2.5 px-2 -mx-2 rounded-lg ${active ? 'bg-primary-50' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white text-xs font-bold">{l.numero ?? '?'}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-900">
            {identifiantLesion(l)}{l.type ? ` · ${l.type}` : ''}{l.taille ? <span className="font-normal text-gray-500"> · {l.taille}</span> : null}
          </p>
          <p className="text-xs text-gray-500">{libelleZone(l.vue, l.zone)}{l.decouverte_le ? ` · notée le ${formatDateShort(l.decouverte_le)}` : ''}</p>
          {l.description && <p className="text-xs text-gray-600 mt-0.5 whitespace-pre-wrap">{l.description}</p>}
          {lienConsultation && <p className="text-xs mt-0.5">{lienConsultation}</p>}
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onOuvrir}><Pencil className="h-3 w-3 mr-1" /> Modifier</Button>
            {onPhotos && nbPhotos > 0 && (
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onPhotos(l.id, 'voir')}>
                <Images className="h-3 w-3 mr-1" /> {nbPhotos} photo{nbPhotos > 1 ? 's' : ''}
              </Button>
            )}
            {onPhotos && (
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onPhotos(l.id, 'photographier')}>
                <Camera className="h-3 w-3 mr-1" /> Photographier
              </Button>
            )}
          </div>
        </div>
      </div>
    </li>
  )
}
