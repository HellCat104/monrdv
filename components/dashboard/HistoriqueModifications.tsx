'use client'

// « Historique des modifications » du dossier patient (journal v106).
//
// Un onglet à part, et non une carte de plus : le praticien qui soigne n'a
// pas à le voir, celui qui cherche « qui a changé cette allergie, et quand »
// doit le trouver sans détour. Rien ne se charge tant que l'onglet n'est pas
// ouvert, et jamais tout d'un coup : 30 événements, puis « Voir plus ».
//
// L'écran ne PROTÈGE rien : les droits sont vérifiés par la route (médecin
// propriétaire, forfait avec dossier), et le journal lui-même est verrouillé
// en base. Il ne fait que lire.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Loader2, ScrollText, GitCompare, ExternalLink } from 'lucide-react'
import {
  FILTRES, libelleEntite, libelleEvenement, modeComparatif, libelleRole, libelleTypeMotif, libelleOrigine,
  resumeChamps, comparatif, lignesAffichees, estTexteLong, titresColonnes,
  requeteJournal, formaterInstant,
  type EvenementJournal, type FiltresEcran, type FiltreJournal,
} from '@/lib/journal-medical'
import {
  comparerVersions, LIBELLES_STATUT, statutDe, type VersionOrdonnance,
} from '@/lib/ordonnance-versions'

type Utilisateur = { id: string; nom: string; role: 'medecin' | 'secretaire' }

const TEINTE_ACTION: Record<string, string> = {
  creation: 'bg-green-50 text-green-700 border-green-200',
  modification: 'bg-blue-50 text-blue-700 border-blue-200',
  suppression: 'bg-red-50 text-red-700 border-red-200',
  restauration: 'bg-green-50 text-green-700 border-green-200',
  annulation: 'bg-red-50 text-red-700 border-red-200',
  correction: 'bg-amber-50 text-amber-700 border-amber-200',
  finalisation: 'bg-violet-50 text-violet-700 border-violet-200',
  signature: 'bg-violet-50 text-violet-700 border-violet-200',
  validation: 'bg-violet-50 text-violet-700 border-violet-200',
}

const FILTRES_VIDES: FiltresEcran = { filtre: 'tout', qui: '', du: '', au: '' }

export default function HistoriqueModifications({
  patientId, retour, ordonnanceInitiale = null,
}: {
  patientId: string
  /** Où revenir depuis une ordonnance ouverte d'ici. */
  retour: string
  /** Ouvre d'emblée les versions de cette ordonnance (lien depuis l'éditeur). */
  ordonnanceInitiale?: string | null
}) {
  const [filtres, setFiltres] = useState<FiltresEcran>(
    ordonnanceInitiale ? { ...FILTRES_VIDES, filtre: 'ordonnances' } : FILTRES_VIDES,
  )
  const [evenements, setEvenements] = useState<EvenementJournal[]>([])
  const [suite, setSuite] = useState<string | null>(null)
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState('')
  const [indisponible, setIndisponible] = useState(false)
  const [utilisateurs, setUtilisateurs] = useState<Utilisateur[]>([])
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [details, setDetails] = useState<Record<string, EvenementJournal | 'erreur'>>({})
  const [versionsDe, setVersionsDe] = useState<string | null>(ordonnanceInitiale)
  // Une réponse arrivée APRÈS un changement de filtre ne doit pas écraser la
  // liste du nouveau filtre.
  const demande = useRef(0)

  const charger = useCallback(async (f: FiltresEcran, curseur: string | null) => {
    const n = ++demande.current
    setChargement(true)
    setErreur('')
    try {
      const res = await fetch(`/api/journal/patient/${patientId}?${requeteJournal(f, curseur)}`)
      const d = await res.json().catch(() => ({}))
      if (n !== demande.current) return
      if (!res.ok) { setErreur(d.error || 'L’historique n’a pas pu être lu.'); return }
      setIndisponible(!!d.indisponible)
      if (d.utilisateurs) setUtilisateurs(d.utilisateurs)
      setEvenements((prev) => (curseur ? [...prev, ...(d.evenements ?? [])] : (d.evenements ?? [])))
      setSuite(d.suite ?? null)
    } catch {
      if (n === demande.current) setErreur('L’historique n’a pas pu être lu. Vérifiez la connexion.')
    } finally {
      if (n === demande.current) setChargement(false)
    }
  }, [patientId])

  useEffect(() => { charger(filtres, null) }, [charger, filtres])

  async function basculer(ev: EvenementJournal) {
    if (ouvert === ev.id) { setOuvert(null); return }
    setOuvert(ev.id)
    if (details[ev.id] && details[ev.id] !== 'erreur') return
    // Un échec précédent se retente : on repasse par « Chargement… ».
    setDetails((prev) => { const n = { ...prev }; delete n[ev.id]; return n })
    const res = await fetch(`/api/journal/patient/${patientId}?evenement=${ev.id}`).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setDetails((prev) => ({ ...prev, [ev.id]: res?.ok && d.evenement ? d.evenement : 'erreur' }))
  }

  const changer = (p: Partial<FiltresEcran>) => { setOuvert(null); setFiltres((f) => ({ ...f, ...p })) }
  const filtresActifs = filtres.filtre !== 'tout' || filtres.qui || filtres.du || filtres.au

  return (
    <div className="space-y-4">
      {versionsDe && (
        <VersionsOrdonnance
          patientId={patientId}
          ordonnanceId={versionsDe}
          retour={retour}
          onFermer={() => setVersionsDe(null)}
        />
      )}

      <div className="bg-white border border-gray-100 rounded-xl p-4">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-primary-600 mb-1">
          <ScrollText className="h-4 w-4" /> Historique des modifications
        </div>
        <p className="text-xs text-gray-500 mb-3">
          Chaque changement apporté au dossier médical : qui, quand, et ce qui a changé.
          Cet historique est tenu par la base elle-même et ne peut pas être modifié.
        </p>

        {/* Filtres */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mb-2">
          <label className="text-[11px] text-gray-500">
            Catégorie
            <select
              value={filtres.filtre}
              onChange={(e) => changer({ filtre: e.target.value as FiltreJournal })}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800"
            >
              {FILTRES.map((f) => <option key={f.cle} value={f.cle}>{f.libelle}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-gray-500">
            Utilisateur
            <select
              value={filtres.qui}
              onChange={(e) => changer({ qui: e.target.value })}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800"
            >
              <option value="">Tout le monde</option>
              {utilisateurs.map((u) => (
                <option key={u.id} value={`u:${u.id}`}>{u.nom} ({libelleRole(u.role)})</option>
              ))}
              <option value="r:patient">Le patient (espace patient)</option>
              <option value="r:systeme">Système (automatique)</option>
            </select>
          </label>
          <label className="text-[11px] text-gray-500">
            Du
            <input type="date" value={filtres.du} max={filtres.au || undefined}
              onChange={(e) => changer({ du: e.target.value })}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800" />
          </label>
          <label className="text-[11px] text-gray-500">
            Au
            <input type="date" value={filtres.au} min={filtres.du || undefined}
              onChange={(e) => changer({ au: e.target.value })}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800" />
          </label>
        </div>
        {filtresActifs && (
          <button onClick={() => changer(FILTRES_VIDES)} className="text-[11px] font-medium text-gray-500 hover:text-primary-600">
            Effacer les filtres
          </button>
        )}
      </div>

      <div className="bg-white border border-gray-100 rounded-xl">
        {indisponible ? (
          <p className="text-sm text-amber-700 p-4">
            L’historique des modifications n’est pas encore activé sur cette base.
          </p>
        ) : erreur && evenements.length === 0 ? (
          <div className="p-4 text-sm text-red-600">
            {erreur}{' '}
            <button onClick={() => charger(filtres, null)} className="underline">Réessayer</button>
          </div>
        ) : chargement && evenements.length === 0 ? (
          <p className="text-sm text-gray-400 p-6 text-center flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
          </p>
        ) : evenements.length === 0 ? (
          <p className="text-sm text-gray-400 p-6 text-center">
            {filtresActifs ? 'Aucune modification ne correspond à ces filtres.' : 'Aucune modification enregistrée pour ce dossier.'}
          </p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {evenements.map((ev) => {
              const estOuvert = ouvert === ev.id
              const qui = ev.acteur_nom || ev.acteur_email || libelleRole(ev.acteur_role)
              const origine = libelleOrigine(ev.origine)
              const typeMotif = libelleTypeMotif(ev.motif_type)
              const resume = resumeChamps(ev.champs ?? [])
              return (
                <li key={ev.id}>
                  <button
                    onClick={() => basculer(ev)}
                    aria-expanded={estOuvert}
                    className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-start gap-3"
                  >
                    {estOuvert
                      ? <ChevronDown className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                      : <ChevronRight className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${TEINTE_ACTION[ev.action] ?? 'bg-gray-50 text-gray-700 border-gray-200'}`}>
                          {libelleEvenement(ev)}
                        </span>
                        <span className="text-sm font-medium text-gray-900">{libelleEntite(ev.entite)}</span>
                        {resume && ev.action === 'modification' && (
                          <span className="text-xs text-gray-500 truncate">· {resume}</span>
                        )}
                      </span>
                      <span className="block text-xs text-gray-500 mt-0.5">
                        {qui}
                        {ev.acteur_nom || ev.acteur_email ? ` · ${libelleRole(ev.acteur_role)}` : ''}
                        {origine ? ` · ${origine}` : ''}
                      </span>
                      {(ev.motif || typeMotif) && (
                        <span className="block text-xs text-gray-700 mt-0.5">
                          <span className="font-medium">Motif :</span> {[typeMotif, ev.motif].filter(Boolean).join(' — ')}
                        </span>
                      )}
                    </span>
                    <time className="text-[11px] text-gray-400 tabular-nums shrink-0 mt-0.5">{formaterInstant(ev.cree_le)}</time>
                  </button>

                  {estOuvert && (
                    <DetailEvenement
                      ev={ev}
                      detail={details[ev.id]}
                      retour={retour}
                      onVersions={(id) => { setVersionsDe(id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {suite && !indisponible && (
          <div className="p-3 border-t border-gray-50 text-center">
            <button
              onClick={() => charger(filtres, suite)}
              disabled={chargement}
              className="text-sm font-medium text-primary-600 hover:text-primary-700 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {chargement && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Voir plus
            </button>
          </div>
        )}
        {erreur && evenements.length > 0 && <p className="text-xs text-red-600 px-4 pb-3">{erreur}</p>}
      </div>
    </div>
  )
}

// ── Le comparatif d'un événement ───────────────────────────────────────────

function DetailEvenement({ ev, detail, retour, onVersions }: {
  ev: EvenementJournal
  detail: EvenementJournal | 'erreur' | undefined
  retour: string
  onVersions: (ordonnanceId: string) => void
}) {
  if (detail === undefined) {
    return <p className="px-11 pb-3 text-xs text-gray-400 flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> Chargement du détail…</p>
  }
  if (detail === 'erreur') {
    return <p className="px-11 pb-3 text-xs text-red-600">Le détail n’a pas pu être lu.</p>
  }
  const mode = modeComparatif(ev, detail.avant, detail.apres)
  const lignes = lignesAffichees(comparatif(detail.avant, detail.apres), mode)
  const titres = titresColonnes(mode)
  const deuxColonnes = !!(titres.avant && titres.apres)

  return (
    <div className="px-4 sm:pl-11 pb-4 space-y-2">
      {ev.entite === 'ordonnance' && (
        <div className="flex gap-3 flex-wrap text-xs">
          {ev.action !== 'suppression' && (
            <a href={`/ordonnance/p/${ev.entite_id}?back=${encodeURIComponent(retour)}`} className="inline-flex items-center gap-1 font-medium text-primary-600 hover:underline">
              <ExternalLink className="h-3 w-3" /> Ouvrir l’ordonnance
            </a>
          )}
          {ev.action !== 'suppression' && (
            <button onClick={() => onVersions(ev.entite_id)} className="inline-flex items-center gap-1 font-medium text-primary-600 hover:underline">
              <GitCompare className="h-3 w-3" /> Versions et comparaison
            </button>
          )}
        </div>
      )}

      {lignes.length === 0 ? (
        <p className="text-xs text-gray-400 italic">Aucun détail à afficher pour cet événement.</p>
      ) : (
        <div className="border border-gray-100 rounded-lg overflow-hidden">
          {deuxColonnes && (
            <div className="hidden sm:grid grid-cols-[10rem_1fr_1fr] bg-gray-50 text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
              <span className="px-3 py-1.5">Champ</span>
              <span className="px-3 py-1.5">{titres.avant}</span>
              <span className="px-3 py-1.5">{titres.apres}</span>
            </div>
          )}
          <div className="divide-y divide-gray-50">
            {lignes.map((l) => (
              <div key={l.champ} className={`text-xs ${l.change && deuxColonnes ? 'bg-amber-50/40' : ''}`}>
                {deuxColonnes && estTexteLong(l) ? (
                  <div className="px-3 py-2">
                    <p className="font-medium text-gray-700 mb-1">
                      {l.libelle}{l.change && <span className="ml-1.5 text-[10px] font-semibold text-amber-700">modifié</span>}
                    </p>
                    <DiffLignes avant={l.avant === '—' ? '' : l.avant} apres={l.apres === '—' ? '' : l.apres} />
                  </div>
                ) : deuxColonnes ? (
                  <div className="grid grid-cols-1 sm:grid-cols-[10rem_1fr_1fr]">
                    <span className="px-3 pt-2 sm:py-2 font-medium text-gray-700">
                      {l.libelle}{l.change && <span className="ml-1.5 text-[10px] font-semibold text-amber-700">modifié</span>}
                    </span>
                    <span className={`px-3 py-1 sm:py-2 whitespace-pre-wrap break-words ${l.change ? 'text-red-700 line-through decoration-red-300' : 'text-gray-500'}`}>
                      <span className="sm:hidden text-gray-400 no-underline">{titres.avant} : </span>{l.avant}
                    </span>
                    <span className={`px-3 pb-2 sm:py-2 whitespace-pre-wrap break-words ${l.change ? 'text-green-800 font-medium' : 'text-gray-500'}`}>
                      <span className="sm:hidden text-gray-400 font-normal">{titres.apres} : </span>{l.apres}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-[10rem_1fr]">
                    <span className="px-3 pt-2 sm:py-2 font-medium text-gray-700">{l.libelle}</span>
                    <span className="px-3 pb-2 sm:py-2 whitespace-pre-wrap break-words text-gray-800">
                      {titres.apres ? l.apres : l.avant}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Deux textes ligne à ligne : retiré en rouge barré, ajouté en vert. */
function DiffLignes({ avant, apres }: { avant: string; apres: string }) {
  const diff = comparerVersions(avant, apres)
  return (
    <pre className="text-xs font-sans whitespace-pre-wrap break-words border border-gray-100 rounded-md bg-white">
      {diff.map((d, i) => (
        <div
          key={i}
          className={
            d.type === 'retiree' ? 'bg-red-50 text-red-700 line-through decoration-red-300 px-2'
            : d.type === 'ajoutee' ? 'bg-green-50 text-green-800 px-2'
            : 'text-gray-600 px-2'
          }
        >
          <span className="select-none inline-block w-3 text-gray-400">{d.type === 'retiree' ? '−' : d.type === 'ajoutee' ? '+' : ' '}</span>
          {d.texte || ' '}
        </div>
      ))}
    </pre>
  )
}

// ── Les versions d'une ordonnance ──────────────────────────────────────────

type Version = VersionOrdonnance & { finalisee_le?: string | null }

function VersionsOrdonnance({ patientId, ordonnanceId, retour, onFermer }: {
  patientId: string
  ordonnanceId: string
  retour: string
  onFermer: () => void
}) {
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [erreur, setErreur] = useState('')
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)

  useEffect(() => {
    let vivant = true
    setVersions(null); setErreur('')
    fetch(`/api/journal/patient/${patientId}?versions=${ordonnanceId}`)
      .then(async (res) => {
        const d = await res.json().catch(() => ({}))
        if (!vivant) return
        if (!res.ok) { setErreur(d.error || 'Les versions n’ont pas pu être lues.'); return }
        const v = (d.versions ?? []) as Version[]
        setVersions(v)
        // Par défaut : les deux dernières versions, l'ancienne à gauche.
        if (v.length >= 2) { setA(v[v.length - 2].id); setB(v[v.length - 1].id) }
        else if (v.length === 1) { setA(v[0].id); setB(null) }
      })
      .catch(() => { if (vivant) setErreur('Les versions n’ont pas pu être lues.') })
    return () => { vivant = false }
  }, [patientId, ordonnanceId])

  const va = versions?.find((v) => v.id === a) ?? null
  const vb = versions?.find((v) => v.id === b) ?? null
  // Toujours de la plus ancienne vers la plus récente, quel que soit l'ordre des clics.
  const [ancienne, recente] = va && vb && (va.version ?? 1) > (vb.version ?? 1) ? [vb, va] : [va, vb]

  return (
    <div className="bg-white border border-primary-100 rounded-xl p-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-600">
          <GitCompare className="h-4 w-4" /> Versions de l’ordonnance
        </span>
        <button onClick={onFermer} className="text-[11px] font-medium text-gray-500 hover:text-primary-600">Fermer</button>
      </div>

      {erreur ? (
        <p className="text-sm text-red-600">{erreur}</p>
      ) : versions === null ? (
        <p className="text-xs text-gray-400 flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> Chargement…</p>
      ) : (
        <>
          <p className="text-xs text-gray-500 mb-2">
            {versions.length > 1
              ? 'Cochez deux versions pour les comparer (A = ancienne, B = récente).'
              : 'Cette ordonnance n’a qu’une version : elle n’a jamais été corrigée.'}
          </p>
          <ol className="space-y-1.5 mb-3">
            {versions.map((v) => {
              const s = statutDe(v)
              return (
                <li key={v.id} className="flex items-start gap-2 text-xs">
                  {versions.length > 1 && (
                    <span className="flex gap-1 shrink-0 pt-0.5">
                      <label className="flex items-center gap-0.5 text-gray-500">
                        <input type="radio" name="version-a" checked={a === v.id} onChange={() => setA(v.id)} /> A
                      </label>
                      <label className="flex items-center gap-0.5 text-gray-500">
                        <input type="radio" name="version-b" checked={b === v.id} onChange={() => setB(v.id)} /> B
                      </label>
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="font-medium text-gray-900">Version {v.version ?? 1}</span>
                    <span className={`ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${s === 'finalisee' ? 'bg-green-50 text-green-700' : s === 'brouillon' ? 'bg-gray-100 text-gray-600' : 'bg-red-50 text-red-700'}`}>
                      {LIBELLES_STATUT[s]}
                    </span>
                    <span className="text-gray-500"> · créée le {formaterInstant(v.created_at)}</span>
                    {v.finalisee_le && <span className="text-gray-500"> · finalisée le {formaterInstant(v.finalisee_le)}{v.finalisee_par_nom ? ` par ${v.finalisee_par_nom}` : ''}</span>}
                    {v.motif_correction && <span className="block text-gray-700">Motif de la correction : {v.motif_correction}</span>}
                    {s === 'annulee' && v.motif_annulation && <span className="block text-red-700">Motif de l’annulation : {v.motif_annulation}</span>}
                    {' '}
                    <a href={`/ordonnance/p/${v.id}?back=${encodeURIComponent(retour)}`} className="text-primary-600 hover:underline">Ouvrir</a>
                  </span>
                </li>
              )
            })}
          </ol>

          {ancienne && recente && ancienne.id !== recente.id && (
            <div>
              <p className="text-xs font-medium text-gray-700 mb-1">
                Version {ancienne.version ?? 1} → version {recente.version ?? 1}
              </p>
              <DiffLignes avant={ancienne.content ?? ''} apres={recente.content ?? ''} />
            </div>
          )}
          {versions.length === 1 && va && (
            <pre className="text-xs font-sans whitespace-pre-wrap break-words border border-gray-100 rounded-md p-2 text-gray-700">{va.content}</pre>
          )}
        </>
      )}
    </div>
  )
}
