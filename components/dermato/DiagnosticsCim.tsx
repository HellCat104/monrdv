'use client'

// Le codage CIM-11 d'une consultation (ou d'une pathologie suivie) : on
// cherche par intitulé (« acné papulo ») ou par code (« ED80 »), on ajoute,
// on désigne le principal. Un diagnostic sans code reste possible. La source,
// la version et la licence sont citées sous la liste, toujours.
//
// L'extrait CIM-11 (≈ 70 Ko) n'est chargé qu'à la première frappe.

import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Search, Star, X, Plus } from 'lucide-react'
import {
  rechercherCim, entreesDe, mentionSource, lienOms, ajouterDiagnostic, definirPrincipal, retirerDiagnostic,
  libelleDiagnostic, type DiagnosticCode, type EntreeCim, type ExtraitCim,
} from '@/lib/cim11'

let extraitCharge: Promise<ExtraitCim> | null = null
export function chargerExtraitCim(): Promise<ExtraitCim> {
  extraitCharge ??= import('@/lib/data/cim11-dermato.json').then((m) => (m.default ?? m) as unknown as ExtraitCim)
  return extraitCharge
}

/** La zone de recherche seule : réutilisée par la fiche « pathologie suivie ». */
export function RechercheCim({ onChoisir, onLibre, placeholder = 'Rechercher : « psoriasis », « acné papulo », « ED80 »…' }: {
  onChoisir: (e: EntreeCim, version: string) => void
  onLibre?: (texte: string) => void
  placeholder?: string
}) {
  const [saisie, setSaisie] = useState('')
  const [extrait, setExtrait] = useState<ExtraitCim | null>(null)
  const [echec, setEchec] = useState(false)
  const entrees = useMemo(() => (extrait ? entreesDe(extrait) : []), [extrait])
  const resultats = useMemo(() => rechercherCim(entrees, saisie, 12), [entrees, saisie])
  const charge = useRef(false)

  useEffect(() => {
    if (charge.current || saisie.trim().length < 2) return
    charge.current = true
    chargerExtraitCim().then(setExtrait).catch(() => setEchec(true))
  }, [saisie])

  const choisir = (e: EntreeCim) => { if (extrait) onChoisir(e, extrait.version); setSaisie('') }

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder={placeholder}
          aria-label="Rechercher un diagnostic dans la CIM-11"
          className="w-full rounded-lg border border-gray-200 pl-8 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300" />
      </div>
      {echec && <p role="alert" className="text-xs text-red-600">La liste des codes n’a pas pu être chargée. Vérifiez la connexion ; le diagnostic rédigé s’enregistre normalement.</p>}
      {saisie.trim().length >= 2 && extrait && (
        <ul className="border border-gray-100 rounded-lg divide-y divide-gray-50 max-h-64 overflow-y-auto bg-white">
          {resultats.map((e) => (
            <li key={e.code} className="flex items-start gap-2 px-2.5 py-1.5 hover:bg-primary-50">
              <button type="button" onClick={() => choisir(e)} className="flex-1 text-left text-sm">
                <span className="font-mono text-xs text-primary-700 mr-2">{e.code}</span>{e.titre}
              </button>
              <a href={lienOms(e.id)} target="_blank" rel="noopener noreferrer" title="Voir dans le navigateur CIM-11 de l’OMS"
                className="text-gray-300 hover:text-primary-600 mt-0.5"><ExternalLink className="h-3.5 w-3.5" /></a>
            </li>
          ))}
          {resultats.length === 0 && <li className="px-2.5 py-2 text-xs text-gray-500">Aucun code trouvé dans l’extrait dermatologique de la CIM-11.</li>}
          {onLibre && (
            <li>
              <button type="button" onClick={() => { onLibre(saisie.trim()); setSaisie('') }}
                className="w-full text-left px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50 flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5" /> Ajouter sans code : « {saisie.trim()} »
              </button>
            </li>
          )}
        </ul>
      )}
      {extrait && <p className="text-[10px] text-gray-400">{mentionSource(extrait)}</p>}
    </div>
  )
}

export default function DiagnosticsCim({ valeur, onChange }: { valeur: DiagnosticCode[]; onChange: (v: DiagnosticCode[]) => void }) {
  return (
    <div className="space-y-2">
      {valeur.length > 0 && (
        <ul className="space-y-1">
          {valeur.map((d, i) => (
            <li key={`${d.code ?? 'libre'}-${i}`} className="flex items-center gap-2 text-sm bg-gray-50 rounded-lg px-2.5 py-1.5">
              <button type="button" onClick={() => onChange(definirPrincipal(valeur, i))} aria-pressed={d.role === 'principal'}
                title={d.role === 'principal' ? 'Diagnostic principal' : 'Désigner comme diagnostic principal'}
                className={d.role === 'principal' ? 'text-amber-500' : 'text-gray-300 hover:text-amber-400'}>
                <Star className="h-4 w-4" fill={d.role === 'principal' ? 'currentColor' : 'none'} />
              </button>
              <span className="flex-1 min-w-0">
                {libelleDiagnostic(d)}
                <span className="text-[11px] text-gray-400 ml-1.5">
                  {d.role === 'principal' ? 'principal' : 'secondaire'}{d.code ? '' : ' · sans code'}
                </span>
              </span>
              <button type="button" onClick={() => onChange(retirerDiagnostic(valeur, i))} title="Retirer"
                className="text-gray-300 hover:text-red-500"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <RechercheCim
        onChoisir={(e, version) => onChange(ajouterDiagnostic(valeur, { code: e.code, libelle: e.titre, systeme: 'CIM-11', version }))}
        onLibre={(t) => t && onChange(ajouterDiagnostic(valeur, { code: null, libelle: t }))}
      />
    </div>
  )
}
