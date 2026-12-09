// « Les médecins près de chez vous » : huit villes, huit maquettes.
//
// Une carte mène à la VRAIE recherche (/recherche?ville=…) : la ville y est
// présélectionnée dans la liste, /api/search ne renvoie que les praticiens
// validés et abonnés de cette ville, et la spécialité s'affine sur place.
// Aucune liste de médecins n'est fabriquée ici.
//
// Composition : Rabat en grand, Casablanca en hauteur, les six autres autour
// — une mosaïque plutôt qu'une rangée de cartes identiques. Sur téléphone,
// deux colonnes ; la dernière carte prend toute la largeur pour ne pas
// laisser de trou.

import Link from 'next/link'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { VILLES_ACCUEIL, lienVille, type CleVille } from '@/lib/villes-accueil'
import { Monument } from './Monuments'
import s from './accueil.module.css'

// Le ciel de chaque maquette : trois tons seulement, pour rester une famille.
const CIEL_CLAIR = 'linear-gradient(180deg,#e6f4fd 0%,#f5fafe 72%)'
const CIEL_MER = 'linear-gradient(180deg,#dcf0fc 0%,#f2f9fe 72%)'
const CIEL_CHAUD = 'linear-gradient(180deg,#fcefe8 0%,#fbf7f4 72%)'

const PLACE: Record<CleVille, { classe: string; ciel: string }> = {
  rabat: { classe: 'col-span-2 md:row-span-2', ciel: CIEL_CLAIR },
  casablanca: { classe: 'md:row-span-2', ciel: CIEL_MER },
  marrakech: { classe: '', ciel: CIEL_CHAUD },
  tanger: { classe: '', ciel: CIEL_MER },
  fes: { classe: '', ciel: CIEL_CLAIR },
  agadir: { classe: '', ciel: CIEL_CHAUD },
  meknes: { classe: '', ciel: CIEL_CLAIR },
  oujda: { classe: 'max-md:col-span-2', ciel: CIEL_CLAIR },
}

export function VillesAccueil() {
  return (
    <section id="villes" aria-labelledby="villes-titre" className="scroll-mt-20 max-w-[1280px] mx-auto px-5 sm:px-8 pt-16 sm:pt-[120px]">
      <div className="flex flex-wrap justify-between items-end gap-4 sm:gap-6">
        <h2 id="villes-titre" className="text-[26px] sm:text-[44px] leading-[1.08] tracking-[-0.04em] font-bold text-[#0b1324] [text-wrap:balance]">Les médecins près de chez vous</h2>
        <p className="text-[15px] sm:text-base leading-relaxed text-slate-600 max-w-[380px]">Choisissez votre ville : vous voyez les médecins qui y consultent, puis vous affinez par spécialité.</p>
      </div>

      <ul className="mt-6 sm:mt-10 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 auto-rows-[158px] sm:auto-rows-[208px] lg:auto-rows-[224px] [grid-auto-flow:dense]">
        {VILLES_ACCUEIL.map((v) => {
          const grande = v.cle === 'rabat'
          return (
            <li key={v.cle} className={PLACE[v.cle].classe}>
              <Link
                href={lienVille(v.nom)}
                aria-label={`Médecins à ${v.nom}`}
                className={`${s.carteVille} group relative block h-full overflow-hidden rounded-[22px] sm:rounded-[28px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0369a1] focus-visible:ring-offset-2`}
                style={{ background: PLACE[v.cle].ciel }}
              >
                <Monument cle={v.cle} className={v.cle === 'casablanca' ? 'md:scale-[1.75]' : ''} />
                <div className="relative flex items-start justify-between gap-3 p-3.5 sm:p-6">
                  <div className="min-w-0">
                    <h3 className={`font-bold tracking-[-0.03em] text-[#0b1324] ${grande ? 'text-[24px] sm:text-[40px] leading-none' : 'text-[17px] sm:text-[24px] leading-tight'}`}>{v.nom}</h3>
                    <p className={`${grande ? 'block' : 'hidden sm:block'} mt-1 sm:mt-1.5 text-[13px] sm:text-sm font-medium text-slate-500`}>{v.monument}</p>
                  </div>
                  <span aria-hidden="true" className={`${s.puceVille} shrink-0 hidden sm:flex items-center justify-center w-10 h-10 rounded-full`}>
                    <ArrowUpRight className="h-[18px] w-[18px]" />
                  </span>
                </div>
                {grande && (
                  <span className="hidden md:inline-flex absolute left-6 bottom-6 items-center gap-2 min-h-11 px-4 rounded-full bg-white/90 text-[15px] font-bold text-[#0b1324] shadow-[0_8px_20px_-10px_rgba(15,23,42,.35)]">
                    Voir les médecins <ArrowRight className={`${s.fleche} h-4 w-4`} aria-hidden="true" />
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>

      <Link href="/recherche" className="inline-flex items-center gap-2 mt-6 min-h-11 text-[15px] font-semibold text-[#0369a1] hover:text-[#075985]">
        Toutes les villes <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
      </Link>
    </section>
  )
}
