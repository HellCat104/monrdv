'use client'

// Rechercher un médicament dans la base marocaine (cabdivin.com + med.ma,
// relevé daté) et composer sa ligne d'ordonnance : posologie, fréquence,
// durée, quantité, instructions d'application. La ligne est DÉPOSÉE dans le
// texte de l'ordonnance — le moteur d'ordonnance reste celui de MonRDV —, et
// le médecin la relit. Aucune posologie n'est proposée d'office.
//
// Le statut de commercialisation est toujours affiché avec sa source et sa
// date : « Commercialisé » selon cabdivin.com au 08/12/2026, jamais
// « disponible ».

import { useEffect, useRef, useState } from 'react'
import { Search, Pill, Star, ExternalLink, AlertTriangle, ChevronLeft } from 'lucide-react'
import {
  CHAMPS_RECHERCHE, FREQUENCES, UNITES_DUREE, LIBELLES_CLASSE_STATUT, composerLigne, nomPrescrit,
  uniteDeLaForme, voieDeLaForme, type ChampRecherche, type ResultatMedicament, type LigneOrdonnance,
} from '@/lib/medicaments'

const COULEUR_STATUT: Record<ResultatMedicament['classe_statut'], string> = {
  commercialise: 'bg-green-50 text-green-800 border-green-200',
  restreint: 'bg-blue-50 text-blue-800 border-blue-200',
  inconnu: 'bg-gray-50 text-gray-600 border-gray-200',
  non_commercialise: 'bg-amber-50 text-amber-900 border-amber-200',
  retire: 'bg-red-50 text-red-800 border-red-200',
}

export default function RechercheMedicament({ onInserer, onFavori }: {
  onInserer: (ligne: string) => void
  onFavori: (ligne: string) => void
}) {
  const [saisie, setSaisie] = useState('')
  const [champ, setChamp] = useState<ChampRecherche>('tout')
  const [tous, setTous] = useState(false)
  const [resultats, setResultats] = useState<ResultatMedicament[]>([])
  const [collecte, setCollecte] = useState<string | null>(null)
  const [etat, setEtat] = useState<'repos' | 'recherche' | 'erreur'>('repos')
  const [choisi, setChoisi] = useState<ResultatMedicament | null>(null)
  const [ligne, setLigne] = useState<LigneOrdonnance>({ medicament: '' })
  const [depose, setDepose] = useState(false)
  const demande = useRef(0)

  useEffect(() => {
    const q = saisie.trim()
    if (q.length < 2) { setResultats([]); setEtat('repos'); return }
    const n = ++demande.current
    setEtat('recherche')
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/medicaments?q=${encodeURIComponent(q)}&champ=${champ}${tous ? '&tous=1' : ''}`)
        if (!r.ok) throw new Error(String(r.status))
        const j = await r.json() as { resultats: ResultatMedicament[]; collecte_le: string }
        if (n !== demande.current) return
        setResultats(j.resultats); setCollecte(j.collecte_le); setEtat('repos')
      } catch {
        if (n === demande.current) setEtat('erreur')
      }
    }, 250)
    return () => clearTimeout(t)
  }, [saisie, champ, tous])

  function choisir(m: ResultatMedicament) {
    setChoisi(m)
    setDepose(false)
    setLigne({ medicament: nomPrescrit(m), forme: m.forme, uniteQuantite: uniteDeLaForme(m.forme), uniteDuree: 'jours' })
  }
  const maj = (p: Partial<LigneOrdonnance>) => { setLigne((l) => ({ ...l, ...p })); setDepose(false) }
  const apercu = composerLigne(ligne)
  const locale = voieDeLaForme(ligne.forme ?? '') === 'locale'
  const jour = collecte ? collecte.split('-').reverse().join('/') : ''

  if (choisi) {
    return (
      <div className="bg-white rounded-lg shadow-sm p-4 space-y-2.5">
        <button type="button" onClick={() => setChoisi(null)} className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1">
          <ChevronLeft className="h-3.5 w-3.5" /> Résultats
        </button>
        <div>
          <p className="text-sm font-semibold text-gray-800">{choisi.nom}</p>
          <p className="text-[11px] text-gray-500">{[choisi.dosage, choisi.forme, choisi.presentation].filter(Boolean).join(' · ')}</p>
          <p className={`mt-1 text-[11px] border rounded px-1.5 py-0.5 inline-block ${COULEUR_STATUT[choisi.classe_statut]}`}>{choisi.mention_statut}</p>
          {(choisi.classe_statut === 'retire' || choisi.classe_statut === 'non_commercialise') && (
            <p role="alert" className="mt-1 text-[11px] text-red-700 flex items-start gap-1">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" /> Selon la source, cette présentation n’est pas commercialisée en officine. Vérifiez avant de la prescrire.
            </p>
          )}
        </div>
        <label className="block text-xs text-gray-600">Posologie
          <input value={ligne.posologie ?? ''} onChange={(e) => maj({ posologie: e.target.value })}
            placeholder={locale ? 'Ex. : une couche mince' : 'Ex. : 1 comprimé'}
            className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
        </label>
        <label className="block text-xs text-gray-600">Fréquence
          <input list="frequences-medicament" value={ligne.frequence ?? ''} onChange={(e) => maj({ frequence: e.target.value })}
            className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
          <datalist id="frequences-medicament">{FREQUENCES.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
        {locale && (
          <label className="block text-xs text-gray-600">Instructions d’application
            <input value={ligne.instructions ?? ''} onChange={(e) => maj({ instructions: e.target.value })}
              placeholder="Ex. : sur les plaques des coudes, éviter le visage"
              className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
          </label>
        )}
        {!locale && (
          <label className="block text-xs text-gray-600">Consignes (facultatif)
            <input value={ligne.instructions ?? ''} onChange={(e) => maj({ instructions: e.target.value })}
              placeholder="Ex. : au cours du repas"
              className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-gray-600">Durée
            <input inputMode="numeric" value={ligne.duree ?? ''} onChange={(e) => maj({ duree: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })}
              className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
          </label>
          <label className="block text-xs text-gray-600">&nbsp;
            <select aria-label="Unité de durée" value={ligne.uniteDuree ?? 'jours'} onChange={(e) => maj({ uniteDuree: e.target.value as LigneOrdonnance['uniteDuree'] })}
              className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm bg-white">
              {UNITES_DUREE.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <label className="block text-xs text-gray-600">Quantité
            <input inputMode="numeric" value={ligne.quantite ?? ''} onChange={(e) => maj({ quantite: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
              className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
          </label>
          <label className="block text-xs text-gray-600">Unité
            <input value={ligne.uniteQuantite ?? ''} onChange={(e) => maj({ uniteQuantite: e.target.value.slice(0, 30) })}
              className="mt-0.5 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
          </label>
        </div>
        <div className="text-xs bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-2 text-gray-800">
          <span className="block text-[10px] text-gray-400 mb-0.5">Ligne qui sera ajoutée</span>
          - {apercu}
        </div>
        <div className="flex gap-1.5">
          <button type="button" disabled={!apercu}
            onClick={() => { onInserer(apercu); setDepose(true) }}
            className="flex-1 text-xs font-medium rounded-lg bg-primary-500 text-white px-2.5 py-1.5 hover:bg-primary-600 disabled:opacity-50">
            {depose ? 'Ajoutée ✓' : 'Ajouter à l’ordonnance'}
          </button>
          <button type="button" disabled={!apercu} onClick={() => onFavori(apercu)} title="Garder cette ligne dans mes favoris"
            className="text-xs rounded-lg border border-gray-200 px-2 py-1.5 text-amber-500 hover:bg-amber-50 disabled:opacity-50">
            <Star className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-lg shadow-sm p-4 space-y-2">
      <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5"><Pill className="h-4 w-4 text-primary-500" /> Rechercher un médicament</h3>
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="Nom, DCI, laboratoire…"
          aria-label="Rechercher un médicament"
          className="w-full rounded-lg border border-gray-200 pl-8 pr-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary-400" />
      </div>
      <div className="flex flex-wrap gap-1">
        {CHAMPS_RECHERCHE.map((c) => (
          <button key={c.valeur} type="button" aria-pressed={champ === c.valeur} onClick={() => setChamp(c.valeur)}
            className={`text-[11px] px-2 py-0.5 rounded-md border ${champ === c.valeur ? 'bg-primary-500 border-primary-500 text-white' : 'border-gray-200 text-gray-600'}`}>
            {c.libelle}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1.5 text-[11px] text-gray-500">
        <input type="checkbox" checked={tous} onChange={(e) => setTous(e.target.checked)} />
        Inclure les non commercialisés et retirés
      </label>
      {etat === 'erreur' && <p role="alert" className="text-xs text-red-600">La recherche a échoué. Vérifiez la connexion et réessayez.</p>}
      {etat === 'recherche' && <p className="text-xs text-gray-400">Recherche…</p>}
      {etat === 'repos' && saisie.trim().length >= 2 && resultats.length === 0 && (
        <p className="text-xs text-gray-500">Aucune présentation trouvée{tous ? '' : ' parmi les commercialisées'}. Vous pouvez toujours écrire la ligne à la main.</p>
      )}
      {resultats.length > 0 && (
        <ul className="max-h-80 overflow-y-auto divide-y divide-gray-50 -mx-1">
          {resultats.map((m, i) => (
            <li key={`${m.nom}-${m.presentation}-${i}`} className="px-1 py-1.5">
              <button type="button" onClick={() => choisir(m)} className="w-full text-left">
                <span className="block text-xs font-medium text-gray-800">{m.nom}</span>
                <span className="block text-[11px] text-gray-500">{[m.forme, m.presentation].filter(Boolean).join(' · ')}</span>
                <span className="block text-[11px] text-gray-400">{[m.dci || m.substance, m.labo].filter(Boolean).join(' · ')}{m.ppv != null ? ` · ${m.ppv.toFixed(2).replace('.', ',')} DH` : ''}</span>
                <span className={`mt-0.5 text-[10px] border rounded px-1 inline-block ${COULEUR_STATUT[m.classe_statut]}`}>{LIBELLES_CLASSE_STATUT[m.classe_statut]}</span>
              </button>
              {m.lien && (
                <a href={m.lien} target="_blank" rel="noopener noreferrer" className="text-[10px] text-gray-400 hover:text-primary-600 inline-flex items-center gap-0.5 ml-1">
                  fiche source <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-gray-400">
        Base marocaine cabdivin.com et med.ma{jour ? `, relevé du ${jour}` : ''}. Statut et prix tels que publiés par la source : à vérifier en cas de doute.
      </p>
    </div>
  )
}
