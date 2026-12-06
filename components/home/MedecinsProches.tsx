'use client'

// « Les médecins près de chez vous » : des onglets spécialité × ville tirés
// des praticiens réels (lib/medecins-accueil.ts), et sur chaque fiche les
// prochains créneaux LIBRES.
//
// Les créneaux sont demandés en direct à /api/slots (la même route que la page
// de réservation), seulement quand la section arrive à l'écran et seulement
// pour l'onglet ouvert : jamais un créneau gardé en mémoire depuis une heure,
// jamais quinze requêtes pour un visiteur qui ne descend pas jusque-là.

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, MapPin } from 'lucide-react'
import { joursAVenir, type FicheAccueil, type OngletAccueil } from '@/lib/medecins-accueil'
import s from './accueil.module.css'

type Dispo = { etat: 'chargement' } | { etat: 'aucun' } | { etat: 'ok'; jour: string; heures: string[] }

function Fiche({ fiche, visible }: { fiche: FicheAccueil; visible: boolean }) {
  const [dispo, setDispo] = useState<Dispo>({ etat: 'chargement' })

  useEffect(() => {
    if (!visible) return
    const arret = new AbortController()
    // Plafond : sur un réseau lent, au bout de 10 s on affiche le message
    // « pas de créneau » (la fiche reste réservable) plutôt qu'un squelette
    // qui tourne sans fin.
    const plafond = setTimeout(() => { arret.abort(); setDispo((d) => (d.etat === 'chargement' ? { etat: 'aucun' } : d)) }, 10_000)
    ;(async () => {
      try {
        for (const j of joursAVenir(new Date(), 7)) {
          const r = await fetch(`/api/slots?doctor_id=${encodeURIComponent(fiche.id)}&date=${j.iso}`, { signal: arret.signal })
          if (!r.ok) continue
          const { slots } = (await r.json()) as { slots?: { time: string; available: boolean }[] }
          const libres = (slots ?? []).filter((x) => x.available).map((x) => x.time)
          if (libres.length > 0) { setDispo({ etat: 'ok', jour: j.libelle, heures: libres.slice(0, 3) }); return }
        }
        setDispo({ etat: 'aucun' })
      } catch {
        if (!arret.signal.aborted) setDispo({ etat: 'aucun' })
      }
    })()
    return () => { clearTimeout(plafond); arret.abort() }
  }, [fiche.id, visible])

  const lien = `/${fiche.slug}`
  return (
    <article className={`${s.carte} p-5 sm:p-[22px] flex flex-col gap-[18px]`}>
      <div className="flex gap-3.5 items-center">
        {fiche.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fiche.photo} alt="" width={64} height={64} loading="lazy" decoding="async" className="w-14 h-14 sm:w-16 sm:h-16 rounded-[18px] object-cover shrink-0 bg-sky-50" />
        ) : (
          <div aria-hidden="true" className={`${s.tuile} w-14 h-14 sm:w-16 sm:h-16 rounded-[18px] shrink-0 text-lg font-extrabold`}>{fiche.initiales}</div>
        )}
        <div className="min-w-0">
          <h3 className="text-[17px] sm:text-lg font-bold text-[#0b1324] truncate">{fiche.nom}</h3>
          <p className="text-sm font-semibold text-[#0369a1]">{fiche.specialite}</p>
        </div>
      </div>
      {fiche.adresse && (
        <p className="flex gap-2 items-start text-sm text-slate-600">
          <MapPin className="h-[18px] w-[18px] text-slate-500 shrink-0" aria-hidden="true" />{fiche.adresse}
        </p>
      )}
      <div className="min-h-[74px]" aria-live="polite">
        {dispo.etat === 'chargement' && (
          <>
            <div className="h-4 w-24 rounded bg-slate-100 animate-pulse" />
            <div className="grid grid-cols-3 gap-2 mt-2">{[0, 1, 2].map((i) => <div key={i} className="h-11 rounded-xl bg-slate-100 animate-pulse" />)}</div>
          </>
        )}
        {dispo.etat === 'ok' && (
          <>
            <p className="text-[13px] font-semibold text-slate-500">{dispo.jour}</p>
            <div className="grid grid-cols-3 gap-2 mt-2 tabular-nums">
              {dispo.heures.map((h) => (
                <Link key={h} href={lien} className="flex items-center justify-center min-h-11 rounded-xl border border-sky-200 text-[#075985] text-[15px] font-semibold hover:bg-sky-50" aria-label={`${dispo.jour} à ${h}, réserver chez ${fiche.nom}`}>
                  {h}
                </Link>
              ))}
            </div>
          </>
        )}
        {dispo.etat === 'aucun' && (
          <p className="text-sm text-slate-500 pt-1">Pas de créneau en ligne affiché pour les 7 prochains jours. Consultez l’agenda du cabinet.</p>
        )}
      </div>
      <Link href={lien} className="flex items-center justify-center min-h-[50px] rounded-[14px] bg-[#0369a1] hover:bg-[#075985] text-white text-[15px] font-bold transition-colors">
        Prendre rendez-vous
      </Link>
    </article>
  )
}

export function MedecinsProches({ onglets }: { onglets: OngletAccueil[] }) {
  const [actif, setActif] = useState(0)
  const [visible, setVisible] = useState(false)
  const section = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = section.current
    if (!el || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect() } }, { rootMargin: '300px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  if (onglets.length === 0) return null
  const courant = onglets[Math.min(actif, onglets.length - 1)]

  return (
    <section ref={section} id="pres" aria-labelledby="pres-titre" className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-16 sm:pt-[120px]">
      <div className="flex flex-wrap justify-between items-end gap-4 sm:gap-6">
        <h2 id="pres-titre" className="text-[26px] sm:text-[44px] leading-[1.08] tracking-[-0.04em] font-bold text-[#0b1324] [text-wrap:balance]">Les médecins près de chez vous</h2>
        <p className="text-[15px] sm:text-base leading-relaxed text-slate-600 max-w-[380px]">Pas sûr de la spécialité ? Parcourez les médecins disponibles dans votre ville.</p>
      </div>
      {/* Marge sur une enveloppe : `.defile` fixe sa propre marge (débord au bord de l'écran) et l'emporterait. */}
      <div className="mt-6 sm:mt-8">
      <div role="tablist" aria-label="Spécialité et ville" className={`${s.defile} sm:!flex-wrap sm:!overflow-visible sm:!m-0 sm:!p-0 !gap-2`}>
        {onglets.map((o, i) => (
          <button
            key={o.cle}
            type="button"
            role="tab"
            aria-selected={i === actif}
            onClick={() => setActif(i)}
            className={`shrink-0 min-h-[46px] px-[18px] rounded-full border-[1.5px] text-[15px] font-semibold transition-colors ${i === actif ? 'bg-[#0b1324] border-[#0b1324] text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'}`}
          >
            {o.libelle}
          </button>
        ))}
      </div>
      </div>
      <div role="tabpanel" aria-label={courant.libelle} className="grid gap-4 mt-4 sm:mt-6 grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))]">
        {courant.fiches.map((f) => <Fiche key={`${courant.cle}-${f.id}`} fiche={f} visible={visible} />)}
      </div>
      <Link href={courant.lienTous} className="inline-flex items-center gap-2 mt-6 min-h-11 text-[15px] font-semibold text-[#0369a1] hover:text-[#075985]">
        Voir tous les praticiens : {courant.libelle} <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
      </Link>
    </section>
  )
}
