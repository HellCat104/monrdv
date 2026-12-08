'use client'

// « À SUIVRE » — les rappels internes du dermatologue, en nombres (phase 9).
//
// Séances sans rendez-vous, résultats reçus à lire, examens en retard,
// suivis à faire : chacun existe dans son écran, aucun ne se voyait depuis le
// tableau de bord. Chaque pastille mène à l'écran où l'on agit. Rien ne
// s'affiche quand tout est à jour.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { CompteursASuivre } from '@/lib/seances-agenda'
import { CalendarClock, CalendarCheck, FileSearch, Hourglass, ListChecks, Repeat } from 'lucide-react'

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`

export default function ASuivreDermato() {
  const [c, setC] = useState<CompteursASuivre | null>(null)
  useEffect(() => {
    fetch('/api/dermato/a-suivre')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setC(d))
      .catch(() => { /* l'encart n'existe pas */ })
  }, [])
  if (!c) return null

  const pastilles = [
    c.aProgrammer > 0 && { href: '/salle-attente#seances', icone: Repeat, alerte: c.enRetard > 0,
      texte: pluriel(c.aProgrammer, 'séance à programmer', 'séances à programmer') + (c.enRetard > 0 ? ` (${c.enRetard} en retard)` : '') },
    c.nonEnregistrees > 0 && { href: '/salle-attente#seances', icone: CalendarClock, alerte: true,
      texte: pluriel(c.nonEnregistrees, 'séance passée non enregistrée', 'séances passées non enregistrées') },
    c.semaine > 0 && { href: '/appointments', icone: CalendarCheck, alerte: false,
      texte: pluriel(c.semaine, 'séance cette semaine', 'séances cette semaine') },
    c.resultatsALire > 0 && { href: '/dermato/examens', icone: FileSearch, alerte: true,
      texte: pluriel(c.resultatsALire, 'résultat à lire', 'résultats à lire') },
    c.examensEnRetard > 0 && { href: '/dermato/examens', icone: Hourglass, alerte: true,
      texte: pluriel(c.examensEnRetard, 'examen en retard', 'examens en retard') },
    c.suivisAFaire > 0 && { href: '/dermato/examens', icone: ListChecks, alerte: false,
      texte: pluriel(c.suivisAFaire, 'suivi à faire', 'suivis à faire') },
  ].filter(Boolean) as { href: string; icone: typeof Repeat; alerte: boolean; texte: string }[]
  if (pastilles.length === 0) return null

  return (
    <section aria-label="À suivre" className="space-y-2">
      <h2 className="text-sm font-semibold text-gray-700">À suivre</h2>
      <div className="flex flex-wrap gap-2">
        {pastilles.map(({ href, icone: Icone, alerte, texte }) => (
          <Link key={texte} href={href}
            className={`inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border transition hover:shadow-sm ${alerte ? 'border-red-200 bg-red-50 text-red-700' : 'border-gray-200 bg-white text-gray-700 hover:border-primary-300'}`}>
            <Icone className="h-4 w-4" /> {texte}
          </Link>
        ))}
      </div>
    </section>
  )
}
