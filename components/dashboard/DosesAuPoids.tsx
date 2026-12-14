'use client'

// Doses au poids (pédiatrie, chantier du 14 déc. 2026, phase 11).
//
// Le poids du dossier (daté ; signalé s'il est trop ancien pour l'âge), un
// médicament, et la dose s'affiche : mg par prise, rythme, mg par jour, mL de
// la forme choisie. La dose de référence se modifie. Rien n'est prescrit : le
// médecin recopie sur son ordonnance ce qu'il a vérifié.
import { useState } from 'react'
import { formatDateShort } from '@/lib/utils'
import { DOSES_POIDS, doseAuPoids, poidsAncien } from '@/lib/pediatrie'
import { Scale } from 'lucide-react'

const nombre = (s: string): number | null => {
  const v = parseFloat(s.replace(',', '.'))
  return Number.isFinite(v) && v > 0 ? v : null
}
const fr = (v: number, dec = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: dec })

export default function DosesAuPoids({ poids, ageMois, aujourdhui }: {
  /** Dernier poids du dossier. */
  poids: { valeur: number; jour: string } | null
  ageMois: number | null
  aujourdhui: string
}) {
  const [saisi, setSaisi] = useState(poids ? String(poids.valeur) : '')
  // Une nouvelle pesée enregistrée dans le dossier (constantes) remplace le
  // poids du champ sans attendre un rechargement de la page.
  const clePoids = poids ? `${poids.valeur}@${poids.jour}` : ''
  const [poidsVu, setPoidsVu] = useState(clePoids)
  if (clePoids !== poidsVu) {
    setPoidsVu(clePoids)
    if (poids) setSaisi(String(poids.valeur))
  }
  const [cle, setCle] = useState(DOSES_POIDS[0].cle)
  const med = DOSES_POIDS.find((d) => d.cle === cle)!
  const [prises, setPrises] = useState(med.prises[0])
  const [mgKg, setMgKg] = useState(String(med.mgKgJour))
  const [forme, setForme] = useState(0)

  const choisir = (c: string) => {
    const d = DOSES_POIDS.find((x) => x.cle === c)!
    setCle(c); setPrises(d.prises[0]); setMgKg(String(d.mgKgJour)); setForme(0)
  }

  const kg = nombre(saisi)
  const retape = poids && kg != null && kg !== poids.valeur
  const r = kg != null ? doseAuPoids(med, kg, prises, nombre(mgKg) ?? 0, med.formes[forme] ?? null, ageMois) : null
  const champ = 'border border-gray-200 rounded-md px-2 py-1 text-sm bg-white'

  return (
    <div className="border-t border-gray-100 pt-4">
      <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
        <Scale className="h-4 w-4 text-primary-500" /> Doses au poids
      </h4>
      <div className="bg-white border border-gray-100 rounded-xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] text-gray-500">Poids (kg)
            <input inputMode="decimal" value={saisi} onChange={(e) => setSaisi(e.target.value)} className={`${champ} w-20 block`} /></label>
          <label className="text-[11px] text-gray-500 flex-1 min-w-[12rem]">Médicament
            <select value={cle} onChange={(e) => choisir(e.target.value)} className={`${champ} w-full block`}>
              {DOSES_POIDS.map((d) => <option key={d.cle} value={d.cle}>{d.molecule}</option>)}
            </select></label>
        </div>
        <p className="text-[11px]">
          {poids
            ? retape
              ? <span className="text-gray-500">Poids saisi ici (dossier : {fr(poids.valeur)} kg le {formatDateShort(poids.jour)}).</span>
              : poidsAncien(poids.jour, aujourdhui, ageMois)
                ? <span className="text-red-700 font-medium">Poids du {formatDateShort(poids.jour)} : trop ancien pour cet âge, à repeser.</span>
                : <span className="text-gray-500">Poids du {formatDateShort(poids.jour)}.</span>
            : <span className="text-red-700">Aucun poids au dossier : saisissez-le.</span>}
        </p>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
          <input inputMode="decimal" aria-label="Dose de référence en mg/kg/jour" value={mgKg} onChange={(e) => setMgKg(e.target.value)} className={`${champ} w-16`} />
          <span>mg/kg/jour en</span>
          <select aria-label="Nombre de prises" value={prises} onChange={(e) => setPrises(Number(e.target.value))} className={champ}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} prise{n > 1 ? 's' : ''}</option>)}
          </select>
          {med.formes.length > 0 && (
            <select aria-label="Forme" value={forme} onChange={(e) => setForme(Number(e.target.value))} className={champ}>
              {med.formes.map((f, i) => <option key={f.label} value={i}>{f.label}</option>)}
            </select>
          )}
        </div>

        {r ? (
          <div className="text-sm text-gray-800 space-y-0.5">
            <p>
              <span className="font-semibold">{fr(r.mgPrise, 0)} mg par prise</span>
              {r.mlPrise != null && <span className="font-semibold"> = {fr(r.mlPrise)} mL</span>}
              <span className="text-gray-600"> · {med.rythme(prises)}{med.duree ? ` · pendant ${med.duree}` : ''}</span>
            </p>
            <p className="text-[11px] text-gray-500">Soit {fr(r.mgJour, 0)} mg par jour.</p>
            {r.plafonne && <p className="text-[11px] text-amber-700 font-medium">Plafonné à la dose adulte ({fr(med.plafondJour, 0)} mg par jour).</p>}
            {r.tropJeune && <p className="text-[11px] text-red-700 font-medium">Pas avant {med.ageMinMois} mois.</p>}
            {med.note && <p className="text-[11px] text-gray-500">{med.note}</p>}
          </div>
        ) : <p className="text-xs text-gray-400">Saisissez un poids pour calculer la dose.</p>}
        <p className="text-[10px] text-gray-400">Doses de référence usuelles, à vérifier et à adapter à l’indication. Vérifiez la forme réellement prescrite.</p>
      </div>
    </div>
  )
}
