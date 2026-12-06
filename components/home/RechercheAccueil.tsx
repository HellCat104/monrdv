'use client'

// La recherche de l'accueil, écrite comme une phrase : « Je cherche un
// [médecin généraliste] à [Rabat] ». Les deux mots en bleu sont des boutons :
// encadrés, flèche visible, ils ouvrent une liste avec un champ de saisie
// (« fes » trouve Fès). Sur téléphone, la liste occupe tout l'écran.
// Mène à la page de résultats existante (/recherche), avec les mêmes
// paramètres qu'avant : rien ne change côté recherche.

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ChevronDown, MapPin, Search, User, X, ArrowRight } from 'lucide-react'
import { SPECIALITES_LIST, VILLES_MAROC } from '@/types'
import { correspond, motRecherche } from '@/lib/medecins-accueil'
import s from './accueil.module.css'

type Ouvert = 'specialite' | 'ville' | null

const SPECIALITES: { valeur: string; libelle: string }[] = [
  { valeur: '', libelle: 'Toutes les spécialités' },
  ...SPECIALITES_LIST.filter((x) => x !== 'Autre').map((x) => ({ valeur: x, libelle: x })),
]
const VILLES: { valeur: string; libelle: string }[] = [
  { valeur: '', libelle: 'Partout au Maroc' },
  ...VILLES_MAROC.map((x) => ({ valeur: x, libelle: x })),
]

function Liste({
  titre, indice, options, valeur, onChoisir, onFermer,
}: {
  titre: string
  indice: string
  options: { valeur: string; libelle: string }[]
  valeur: string
  onChoisir: (v: string) => void
  onFermer: () => void
}) {
  const [saisie, setSaisie] = useState('')
  const visibles = options.filter((o) => correspond(o.libelle, saisie))
  return (
    <div className={s.liste} role="dialog" aria-label={titre}>
      <div className="sm:hidden flex items-center justify-between min-h-12 mb-2">
        <span className="text-lg font-bold text-[#0b1324]">{titre}</span>
        <button type="button" onClick={onFermer} aria-label="Fermer" className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <label className="flex items-center gap-2 px-3 min-h-11 rounded-xl bg-slate-100 mb-1.5">
        <Search className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
        <input
          autoFocus
          value={saisie}
          onChange={(e) => setSaisie(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onFermer()
            if (e.key === 'Enter') { e.preventDefault(); if (visibles[0]) onChoisir(visibles[0].valeur) }
          }}
          placeholder={indice}
          aria-label={indice}
          className="flex-1 min-w-0 bg-transparent outline-none text-[16px] sm:text-[15px] font-medium text-[#0b1324] placeholder:text-slate-500"
        />
      </label>
      <ul className="max-sm:flex-1 max-sm:overflow-y-auto" role="listbox" aria-label={titre}>
        {visibles.map((o) => (
          <li key={o.libelle} role="option" aria-selected={o.valeur === valeur}>
            <button
              type="button"
              onClick={() => onChoisir(o.valeur)}
              className={`${s.option} ${o.valeur === valeur ? s.optionActive : ''}`}
            >
              {o.libelle}
              {o.valeur === valeur && <Check className="h-4 w-4 text-[#0369a1] shrink-0" aria-hidden="true" />}
            </button>
          </li>
        ))}
        {visibles.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">Aucun résultat.</li>}
      </ul>
    </div>
  )
}

export function RechercheAccueil() {
  const router = useRouter()
  const [specialite, setSpecialite] = useState('Médecin généraliste')
  const [ville, setVille] = useState('')
  const [nom, setNom] = useState('')
  const [ouvert, setOuvert] = useState<Ouvert>(null)
  const zone = useRef<HTMLDivElement>(null)

  // Un clic ailleurs referme la liste.
  useEffect(() => {
    if (!ouvert) return
    const fermer = (e: MouseEvent) => {
      if (zone.current && !zone.current.contains(e.target as Node)) setOuvert(null)
    }
    document.addEventListener('mousedown', fermer)
    return () => document.removeEventListener('mousedown', fermer)
  }, [ouvert])

  function rechercher(e?: React.FormEvent) {
    e?.preventDefault()
    const p = new URLSearchParams()
    if (specialite) p.set('specialite', specialite)
    if (ville) p.set('ville', ville)
    if (nom.trim()) p.set('q', nom.trim())
    router.push(`/recherche?${p.toString()}`)
  }

  return (
    <form
      onSubmit={rechercher}
      role="search"
      aria-label="Rechercher un médecin"
      className="mt-8 max-w-[660px] bg-white rounded-[26px] p-4 sm:p-6 shadow-[0_2px_4px_rgba(15,23,42,.04),0_30px_60px_-24px_rgba(2,132,199,.45)]"
    >
      <div ref={zone} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 text-[20px] sm:text-[26px] font-medium tracking-[-0.02em] text-[#0b1324]">
        <span>Je cherche un</span>
        <div className="relative max-sm:w-full">
          <button
            type="button"
            className={`${s.choix} max-sm:w-full max-sm:justify-between`}
            aria-haspopup="dialog"
            aria-expanded={ouvert === 'specialite'}
            aria-label={`Spécialité : ${specialite || 'toutes'}. Modifier`}
            onClick={() => setOuvert(ouvert === 'specialite' ? null : 'specialite')}
          >
            {motRecherche(specialite)}
            <span className={s.chevron}><ChevronDown className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>
          </button>
          {ouvert === 'specialite' && (
            <Liste
              titre="Choisir une spécialité"
              indice="Rechercher une spécialité…"
              options={SPECIALITES}
              valeur={specialite}
              onChoisir={(v) => { setSpecialite(v); setOuvert(null) }}
              onFermer={() => setOuvert(null)}
            />
          )}
        </div>
        {ville && <span>à</span>}
        <div className="relative max-sm:w-full">
          <button
            type="button"
            className={`${s.choix} max-sm:w-full max-sm:justify-between`}
            aria-haspopup="dialog"
            aria-expanded={ouvert === 'ville'}
            aria-label={`Ville : ${ville || 'partout au Maroc'}. Rechercher une ville`}
            onClick={() => setOuvert(ouvert === 'ville' ? null : 'ville')}
          >
            <span className="flex items-center gap-2"><MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />{ville || 'partout au Maroc'}</span>
            <span className={s.chevron}><ChevronDown className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>
          </button>
          {ouvert === 'ville' && (
            <Liste
              titre="Choisir une ville"
              indice="Tapez une ville…"
              options={VILLES}
              valeur={ville}
              onChoisir={(v) => { setVille(v); setOuvert(null) }}
              onFermer={() => setOuvert(null)}
            />
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 mt-5 mb-3.5 text-[13px] font-semibold text-slate-500">
        <span className="flex-1 h-px bg-slate-200" />ou par nom<span className="flex-1 h-px bg-slate-200" />
      </div>
      <div className="flex flex-wrap gap-2.5">
        <label className="flex-[1_1_240px] flex items-center gap-2.5 px-4 min-h-14 rounded-2xl bg-slate-50 border border-slate-200">
          <User className="h-[18px] w-[18px] text-slate-500 shrink-0" aria-hidden="true" />
          <input
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="Nom du médecin (facultatif)"
            aria-label="Nom du médecin"
            className="flex-1 min-w-0 bg-transparent outline-none text-[16px] sm:text-[15px] font-medium text-[#0b1324] placeholder:text-slate-500"
          />
        </label>
        <button
          type="submit"
          className="max-sm:w-full inline-flex items-center justify-center gap-2.5 px-6 min-h-14 rounded-2xl bg-[#0369a1] hover:bg-[#075985] text-white font-bold text-base shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_14px_24px_-10px_rgba(3,105,161,.7)] transition-colors"
        >
          Voir les créneaux libres <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}
