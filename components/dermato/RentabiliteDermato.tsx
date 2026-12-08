'use client'

// L'onglet « Rentabilité » des Statistiques, chez le dermatologue (phase 8).
//
// Facturé et encaissé côte à côte, jamais confondus ; le coût de ce qui est
// sorti du stock ; la marge par type d'acte et par activité (médical /
// esthétique) ; l'évolution sur six mois. Tous les chiffres viennent de
// /api/dermato/rentabilite, calculés par lib/finances-dermato.ts.
import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Coins, FileText, Wallet, Hourglass, PackageMinus, Scale, CalendarRange, Info } from 'lucide-react'
import type { CoutConsommables, LigneRentabilite, Mois, Rentabilite, Synthese } from '@/lib/finances-dermato'

interface Reponse {
  periode: { debut: string; fin: string }
  argent: Synthese
  consommables: CoutConsommables
  rentabilite: Rentabilite
  evolution: Mois[]
  limites: { coutFige: boolean; sortiesLues: boolean; tronque: boolean; depuis: string }
}

const dh = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} DH`
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const libelleMois = (m: string) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`

export default function RentabiliteDermato({ debut, fin, libellePeriode }: { debut: string; fin: string; libellePeriode: string }) {
  const [r, setR] = useState<Reponse | null>(null)
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    let annule = false
    setR(null); setErreur('')
    fetch(`/api/dermato/rentabilite?debut=${debut}&fin=${fin}`)
      .then(async (res) => {
        const d = await res.json().catch(() => ({}))
        if (annule) return
        if (!res.ok) { setErreur(d.error || 'Les chiffres n’ont pas pu être calculés.'); return }
        setR(d as Reponse)
      })
      .catch(() => { if (!annule) setErreur('Les chiffres n’ont pas pu être chargés. Vérifiez la connexion.') })
    return () => { annule = true }
  }, [debut, fin])

  if (erreur) return <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erreur}</p>
  if (!r) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 bg-gray-100 rounded-xl animate-pulse" />)}
      </div>
    )
  }

  const { argent, consommables: c, rentabilite: rt } = r
  const maxMois = Math.max(1, ...r.evolution.flatMap((m) => [m.facture, m.encaisse, m.consommables]))

  return (
    <div className="space-y-6">
      {/* ── L'argent de la période ─────────────────────────────────────── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tuile icone={<FileText className="h-4 w-4" />} titre={`Facturé · ${libellePeriode}`} valeur={dh(argent.facture)}
          aide={`Montants dus des rendez-vous de la période (à la date du rendez-vous)${argent.avoirs > 0 ? `, ${dh(argent.avoirs)} d’avoirs déduits` : ''}.`} />
        <Tuile icone={<Wallet className="h-4 w-4" />} titre="Encaissé" valeur={dh(argent.encaisse)} couleur="text-green-700"
          aide="Argent réellement reçu, à la date du paiement : les recettes de l’onglet Comptabilité." />
        <Tuile icone={<Hourglass className="h-4 w-4" />} titre="Reste à encaisser" valeur={dh(argent.resteAEncaisser)}
          couleur={argent.resteAEncaisser > 0 ? 'text-red-600' : 'text-gray-900'}
          aide={argent.rdvAvecReste > 0
            ? `Sur ${argent.rdvAvecReste} rendez-vous de la période (paiement partiel ou différé).`
            : 'Tous les rendez-vous de la période sont réglés.'} />
        <Tuile icone={<PackageMinus className="h-4 w-4" />} titre="Coût des consommables" valeur={dh(c.total)} couleur="text-orange-600"
          aide={`Sorti du stock, au prix d’achat : ${dh(c.actes)} pour les actes, ${dh(c.autres)} hors actes (consultations, pertes).`} />
      </div>
      <p className="text-xs text-gray-500 flex items-start gap-1.5 -mt-3">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <span>
          Facturé et encaissé ne se comparent pas mois par mois : un rendez-vous de fin de mois payé le mois suivant
          est facturé dans l’un et encaissé dans l’autre. Le coût des consommables n’est pas le montant de vos achats
          (ceux-ci sont dans les dépenses).
        </span>
      </p>

      {/* ── Rentabilité par type d'acte ────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Scale className="h-4 w-4 text-primary-500" /> Rentabilité des actes — {libellePeriode}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {rt.total.nombre === 0 ? (
            <p className="text-sm text-gray-500">Aucun acte dermatologique réalisé sur la période.</p>
          ) : (
            <>
              <div className="overflow-x-auto -mx-1">
                <table className="w-full text-sm min-w-[560px]">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wide text-gray-400 text-left">
                      <th className="font-medium px-1 py-1.5">Type d’acte</th>
                      <th className="font-medium px-1 py-1.5 text-right">Actes</th>
                      <th className="font-medium px-1 py-1.5 text-right">Prix des actes</th>
                      <th className="font-medium px-1 py-1.5 text-right">Produits</th>
                      <th className="font-medium px-1 py-1.5 text-right">Autres frais</th>
                      <th className="font-medium px-1 py-1.5 text-right">Marge</th>
                      <th className="font-medium px-1 py-1.5 text-right">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {rt.parType.map((l) => <LigneTableau key={l.cle} l={l} />)}
                    <LigneTableau l={rt.total} total />
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-gray-400">
                Prix des actes : ce que valent les actes réalisés, encaissés ou non. Marge = prix − produits du stock
                (au prix d’achat du lot utilisé) − autres frais saisis sur l’acte. Les actes annulés ne comptent pas.
                {rt.total.coutIncomplet > 0 && ` ${rt.total.coutIncomplet} acte${rt.total.coutIncomplet > 1 ? 's utilisent' : ' utilise'} un produit sans prix d’achat : leur coût est sous-estimé.`}
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* ── Par activité ───────────────────────────────────────────────── */}
      {rt.parCategorie.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {rt.parCategorie.map((l) => (
            <Card key={l.cle}><CardContent className="p-5 space-y-2">
              <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide">
                <Coins className="h-4 w-4" /> {l.cle === 'esthetique' ? 'Activité esthétique' : 'Activité médicale'}
              </div>
              <p className="text-2xl font-bold text-gray-900">{dh(l.marge)} <span className="text-sm font-medium text-gray-400">de marge</span></p>
              <p className="text-xs text-gray-500">
                {l.nombre} acte{l.nombre > 1 ? 's' : ''} · prix {dh(l.prix)} · coût {dh(l.cout)}
                {l.tauxMarge !== null && ` · ${l.tauxMarge} %`}
              </p>
              {rt.total.prix > 0 && (
                <div className="bg-gray-100 rounded-full h-2 overflow-hidden" title="Part du prix total des actes">
                  <div className={`h-full rounded-full ${l.cle === 'esthetique' ? 'bg-violet-500' : 'bg-primary-500'}`}
                    style={{ width: `${Math.round((l.prix / rt.total.prix) * 100)}%` }} />
                </div>
              )}
              {rt.total.prix > 0 && <p className="text-[11px] text-gray-400">{Math.round((l.prix / rt.total.prix) * 100)} % du prix total des actes</p>}
            </CardContent></Card>
          ))}
        </div>
      )}

      {/* ── Six mois ───────────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-primary-500" /> Les six derniers mois
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-4 text-[11px] text-gray-500 flex-wrap">
            <Legende couleur="bg-primary-500" texte="Facturé" />
            <Legende couleur="bg-green-500" texte="Encaissé" />
            <Legende couleur="bg-orange-400" texte="Consommables" />
          </div>
          <div className="space-y-3">
            {r.evolution.map((m) => (
              <div key={m.mois} className="grid grid-cols-[4rem_1fr] gap-2 items-center">
                <span className="text-xs text-gray-500 capitalize">{libelleMois(m.mois)}</span>
                <div className="space-y-1">
                  <Barre valeur={m.facture} max={maxMois} couleur="bg-primary-500" />
                  <Barre valeur={m.encaisse} max={maxMois} couleur="bg-green-500" />
                  <Barre valeur={m.consommables} max={maxMois} couleur="bg-orange-400" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {(c.sansPrix > 0 || !r.limites.coutFige || !r.limites.sortiesLues || r.limites.tronque) && (
        <div className="text-xs text-gray-500 space-y-1">
          {c.sansPrix > 0 && <p>{c.sansPrix > 1 ? `${c.sansPrix} sorties de stock sans prix d’achat connu ne sont pas comptées` : '1 sortie de stock sans prix d’achat connu n’est pas comptée'} dans le coût des consommables : renseignez le prix des articles concernés.</p>}
          {!r.limites.coutFige && <p>Les coûts sont calculés au prix d’achat actuel des articles : le prix figé au jour de l’acte attend une migration de la base (v118).</p>}
          {!r.limites.sortiesLues && <p>Les sorties de stock hors actes n’ont pas pu être lues.</p>}
          {r.limites.tronque && <p>Période très chargée : seuls les 5 000 premiers éléments sont comptés.</p>}
        </div>
      )}
    </div>
  )
}

function Tuile({ icone, titre, valeur, aide, couleur = 'text-gray-900' }: { icone: React.ReactNode; titre: string; valeur: string; aide: string; couleur?: string }) {
  return (
    <Card><CardContent className="p-5">
      <div className="flex items-center gap-2 text-gray-400 text-xs font-medium uppercase tracking-wide">{icone} {titre}</div>
      <p className={`text-2xl font-bold mt-2 tabular-nums ${couleur}`}>{valeur}</p>
      <p className="text-[11px] text-gray-500 mt-1">{aide}</p>
    </CardContent></Card>
  )
}

function LigneTableau({ l, total = false }: { l: LigneRentabilite; total?: boolean }) {
  return (
    <tr className={total ? 'font-semibold text-gray-900 border-t-2 border-gray-200' : 'text-gray-700'}>
      <td className="px-1 py-1.5">{l.libelle}{l.coutIncomplet > 0 && !total && <span className="text-amber-600" title="Un produit sans prix d’achat : coût sous-estimé"> *</span>}</td>
      <td className="px-1 py-1.5 text-right tabular-nums">{l.nombre}</td>
      <td className="px-1 py-1.5 text-right tabular-nums">{dh(l.prix)}</td>
      <td className="px-1 py-1.5 text-right tabular-nums">{dh(l.coutProduits)}</td>
      <td className="px-1 py-1.5 text-right tabular-nums">{dh(l.autresFrais)}</td>
      <td className={`px-1 py-1.5 text-right tabular-nums ${l.marge < 0 ? 'text-red-600' : ''}`}>{dh(l.marge)}</td>
      <td className="px-1 py-1.5 text-right tabular-nums">{l.tauxMarge === null ? '—' : `${l.tauxMarge} %`}</td>
    </tr>
  )
}

function Legende({ couleur, texte }: { couleur: string; texte: string }) {
  return <span className="flex items-center gap-1.5"><span className={`h-2 w-3 rounded-sm ${couleur}`} />{texte}</span>
}

function Barre({ valeur, max, couleur }: { valeur: number; max: number; couleur: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
        <div className={`h-full rounded-full ${couleur}`} style={{ width: `${Math.max(valeur > 0 ? 1 : 0, Math.round((valeur / max) * 100))}%` }} />
      </div>
      <span className="text-[11px] text-gray-600 tabular-nums w-24 text-right">{dh(valeur)}</span>
    </div>
  )
}
