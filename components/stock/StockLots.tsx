'use client'

// Les morceaux de l'écran Stock propres au suivi par LOTS et aux sorties
// confirmées sous zéro (v118, dermatologie). L'écran du stock (StockClient)
// ne les affiche que chez un dermatologue : le stock des autres spécialités
// ne change pas.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CalendarClock, ChevronDown, ChevronRight, Layers, ShieldAlert } from 'lucide-react'
import { formatDateShort } from '@/lib/utils'
import {
  etatPeremption, horsLot, lotsTries, motifExceptionValide, SENS_LABEL,
  type ArticleStock, type LotStock, type MouvementStock,
} from '@/lib/stock'

const champ = 'text-sm rounded-lg border border-gray-200 px-2 py-1.5'

export interface UtilisationLot {
  stock_lot_id: string
  quantite: number
  date_acte: string | null
  libelle: string | null
  patient_id: string
  patient: string
}

/** Les lots d'un article, relus à chaque changement de `version`. */
export function useLots(articleId: string, actif: boolean, version: number) {
  const [lots, setLots] = useState<LotStock[] | null>(null)
  const [utilisations, setUtilisations] = useState<UtilisationLot[]>([])
  const charger = useCallback(async () => {
    if (!actif) return
    try {
      const r = await fetch(`/api/stock/${articleId}/lots`)
      const d = await r.json().catch(() => ({}))
      setLots(r.ok ? (d.lots ?? []) : [])
      setUtilisations(r.ok ? (d.utilisations ?? []) : [])
    } catch { setLots([]) }
  }, [articleId, actif])
  useEffect(() => { charger() }, [charger, version])
  return { lots, utilisations }
}

// ── La confirmation d'une sortie sous zéro ──────────────────────────────────

export function ConfirmationException({
  message, onConfirmer, onAnnuler,
}: {
  message: string
  onConfirmer: (motif: string) => Promise<void>
  onAnnuler: () => void
}) {
  const [motif, setMotif] = useState('')
  const [occupe, setOccupe] = useState(false)
  return (
    <div className="border-t border-red-200 bg-red-50 rounded-b-xl p-3 space-y-2">
      <p className="text-xs text-red-800 flex items-start gap-1.5">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          <span className="font-semibold">{message}</span>{' '}
          Si le produit a bien été utilisé, confirmez avec un motif : la sortie sera enregistrée
          et marquée « exception » dans l’historique, avec votre nom.
        </span>
      </p>
      <div className="flex items-center gap-1.5 flex-wrap">
        <input value={motif} onChange={(e) => setMotif(e.target.value)} autoFocus
          placeholder="Motif (livraison non saisie, comptage à refaire…)"
          className={`${champ} flex-1 min-w-[14rem] bg-white`} />
        <button type="button" disabled={occupe || !motifExceptionValide(motif)}
          onClick={async () => { setOccupe(true); await onConfirmer(motif.trim()); setOccupe(false) }}
          className="text-xs font-medium bg-red-600 text-white rounded-lg px-3 py-1.5 hover:bg-red-700 disabled:opacity-50">
          {occupe ? 'Enregistrement…' : 'Confirmer la sortie'}
        </button>
        <button type="button" onClick={onAnnuler} className="text-xs text-gray-500 hover:text-gray-700">Annuler</button>
      </div>
    </div>
  )
}

// ── Les champs d'une réception de lot ───────────────────────────────────────

export interface ChampsLotValeurs {
  numero: string
  peremption: string
  prix: string
  fournisseur: string
}

export const CHAMPS_LOT_VIDES: ChampsLotValeurs = { numero: '', peremption: '', prix: '', fournisseur: '' }

export function ChampsLot({ valeurs, onChange }: { valeurs: ChampsLotValeurs; onChange: (v: ChampsLotValeurs) => void }) {
  const maj = (p: Partial<ChampsLotValeurs>) => onChange({ ...valeurs, ...p })
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <label className="block">
        <span className="text-[11px] text-gray-500">N° de lot</span>
        <input value={valeurs.numero} onChange={(e) => maj({ numero: e.target.value })} className={`${champ} w-full`}
          placeholder="Tel qu’imprimé sur la boîte" />
      </label>
      <label className="block">
        <span className="text-[11px] text-gray-500">Péremption du lot</span>
        <input type="date" value={valeurs.peremption} onChange={(e) => maj({ peremption: e.target.value })} className={`${champ} w-full`} />
      </label>
      <label className="block">
        <span className="text-[11px] text-gray-500">Prix d’achat unitaire (DH)</span>
        <input value={valeurs.prix} onChange={(e) => maj({ prix: e.target.value })} inputMode="decimal" className={`${champ} w-full`} />
      </label>
      <label className="block">
        <span className="text-[11px] text-gray-500">Fournisseur de ce lot</span>
        <input value={valeurs.fournisseur} onChange={(e) => maj({ fournisseur: e.target.value })} className={`${champ} w-full`} />
      </label>
    </div>
  )
}

// ── Le détail des lots d'un article ─────────────────────────────────────────

export function PanneauLots({
  article: a, aujourdhui, lots, utilisations,
}: {
  article: ArticleStock
  aujourdhui: string
  lots: LotStock[] | null
  utilisations: UtilisationLot[]
}) {
  const [ouvert, setOuvert] = useState<string | null>(null)
  if (lots === null) {
    return <div className="border-t border-gray-200 bg-white rounded-b-xl p-3 text-[11px] text-gray-400">Chargement des lots…</div>
  }
  const hl = horsLot(a, lots)
  const tries = lotsTries(lots)
  return (
    <div className="border-t border-gray-200 bg-white rounded-b-xl p-3 space-y-2">
      {tries.length === 0 ? (
        <p className="text-[11px] text-gray-500 italic">
          Aucun lot reçu. Enregistrez la prochaine livraison par « Mouvement » → « Entrée », avec son numéro de lot.
        </p>
      ) : (
        <ul className="space-y-1">
          {tries.map((l) => {
            const per = etatPeremption({ peremption: l.peremption } as ArticleStock, aujourdhui)
            const vide = !(Number(l.quantite) > 0)
            const usages = utilisations.filter((u) => u.stock_lot_id === l.id)
            return (
              <li key={l.id} className={`text-[11px] rounded-lg border px-2 py-1.5 ${vide ? 'border-gray-100 text-gray-400' : 'border-gray-200 text-gray-700'}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">Lot {l.numero}</span>
                  {l.peremption && (
                    <span className={!vide && per === 'perime' ? 'text-red-700 font-semibold' : !vide && per === 'proche' ? 'text-amber-700 font-semibold' : ''}>
                      <CalendarClock className="h-3 w-3 inline -mt-0.5 mr-0.5" />
                      {per === 'perime' ? 'périmé le ' : 'périme le '}{formatDateShort(l.peremption)}
                    </span>
                  )}
                  <span className="tabular-nums">{vide ? 'épuisé' : `reste ${Number(l.quantite)} ${a.unite}`}</span>
                  {l.prix_achat != null && <span className="text-gray-400">{Number(l.prix_achat).toFixed(2)} DH l’unité</span>}
                  {l.fournisseur && <span className="text-gray-400">{l.fournisseur}</span>}
                  {l.recu_le && <span className="text-gray-400">reçu le {formatDateShort(l.recu_le)}</span>}
                  {usages.length > 0 && (
                    <button type="button" onClick={() => setOuvert(ouvert === l.id ? null : l.id)}
                      className="ml-auto text-primary-600 hover:text-primary-700 flex items-center gap-0.5">
                      {ouvert === l.id ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                      Utilisé pour {usages.length} acte{usages.length > 1 ? 's' : ''}
                    </button>
                  )}
                </div>
                {ouvert === l.id && (
                  <ul className="mt-1 pl-3 border-l-2 border-gray-100 space-y-0.5">
                    {usages.map((u, i) => (
                      <li key={i} className="text-gray-600">
                        {u.date_acte ? formatDateShort(u.date_acte) : '—'} ·{' '}
                        <Link href={`/patients/${u.patient_id}?onglet=actes`} className="text-primary-600 hover:underline">{u.patient}</Link>
                        {u.libelle && <> · {u.libelle}</>} · {u.quantite} {a.unite}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {hl !== 0 && (
        <p className={`text-[11px] ${hl < 0 ? 'text-red-700' : 'text-gray-500'}`}>
          {hl > 0
            ? `Dont ${hl} ${a.unite} hors lot (stock d’avant le suivi par lots) : elles sortent après les lots.`
            : `Le compte de l’article est ${Math.abs(hl)} ${a.unite} en dessous de ses lots (sortie confirmée sous zéro) : un inventaire le remettra d’accord.`}
        </p>
      )}
    </div>
  )
}

// ── L'historique de tous les mouvements ─────────────────────────────────────

export function HistoriqueStock() {
  const [exceptions, setExceptions] = useState(false)
  const [lignes, setLignes] = useState<MouvementStock[] | null>(null)
  useEffect(() => {
    setLignes(null)
    fetch(`/api/stock/mouvements${exceptions ? '?exceptions=1' : ''}`)
      .then((r) => (r.ok ? r.json() : { mouvements: [] }))
      .then((d) => setLignes(d.mouvements ?? []))
      .catch(() => setLignes([]))
  }, [exceptions])

  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
          <Layers className="h-4 w-4 text-primary-500" /> Historique des mouvements
        </p>
        <label className="ml-auto text-xs text-gray-600 flex items-center gap-1.5">
          <input type="checkbox" checked={exceptions} onChange={(e) => setExceptions(e.target.checked)} />
          Sorties confirmées sous zéro seulement
        </label>
      </div>
      {lignes === null ? (
        <p className="text-[11px] text-gray-400">Chargement…</p>
      ) : lignes.length === 0 ? (
        <p className="text-[11px] text-gray-400 italic">{exceptions ? 'Aucune sortie confirmée sous zéro.' : 'Aucun mouvement enregistré.'}</p>
      ) : (
        <ul className="divide-y divide-gray-50">
          {lignes.map((m) => <LigneMouvement key={m.id} m={m} avecArticle />)}
        </ul>
      )}
      <p className="text-[11px] text-gray-400">Les 200 derniers mouvements. Le journal de chaque article reste ouvert depuis sa ligne.</p>
    </div>
  )
}

export function LigneMouvement({ m, unite, avecArticle = false }: { m: MouvementStock; unite?: string; avecArticle?: boolean }) {
  const u = unite ?? m.article_unite ?? ''
  return (
    <li className="text-[11px] text-gray-600 flex items-center gap-2 flex-wrap py-0.5">
      <span className="text-gray-400 tabular-nums">{formatDateShort(m.created_at.slice(0, 10))}</span>
      {avecArticle && m.article_nom && <span className="font-medium text-gray-800">{m.article_nom}</span>}
      <span className={`font-medium ${
        m.sens === 'entree' ? 'text-emerald-700' : m.sens === 'sortie' ? 'text-red-700' : 'text-gray-700'}`}>
        {SENS_LABEL[m.sens]} {m.sens === 'entree' ? '+' : m.sens === 'sortie' ? '−' : '='}{Number(m.quantite)}
      </span>
      {m.lot_numero && <span className="text-gray-500">lot {m.lot_numero}</span>}
      <span className="text-gray-400">reste {Number(m.quantite_apres)} {u}</span>
      {m.motif && <span className="text-gray-500 truncate">· {m.motif}</span>}
      {m.exception_motif && (
        <span className="text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" /> Exception : {m.exception_motif}{m.saisi_par ? ` — ${m.saisi_par}` : ''}
        </span>
      )}
    </li>
  )
}
