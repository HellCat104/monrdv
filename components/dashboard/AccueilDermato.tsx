// L'ACCUEIL DU DERMATOLOGUE — la journée en un coup d'œil, et les raccourcis.
//
// Phase 1 du chantier dermatologie (DERMATOLOGY_IMPLEMENTATION_PLAN.md). Un
// dermatologue reçoit beaucoup de patients par jour : il doit voir, sans
// ouvrir la salle d'attente, combien attendent, qui est en consultation et
// où en est la journée — puis aller à l'action en un clic.
//
// Tout ce qui s'affiche ici est RÉEL : les compteurs viennent des rendez-vous
// du jour déjà chargés par le tableau de bord (aucune requête de plus), et
// chaque raccourci ouvre un écran qui fonctionne aujourd'hui. Les entrées des
// phases suivantes (photos, actes, biopsies, protocoles) n'apparaîtront
// qu'avec leur écran : un bouton qui ne mène nulle part n'a pas sa place.
import Link from 'next/link'
import { compterJournee, type RdvDuJourDermato } from '@/lib/dermato'
import { Armchair, Stethoscope, CheckCircle2, Clock, UserPlus, CalendarPlus, ClipboardList, Package, BarChart3, Users, FlaskConical } from 'lucide-react'

export default function AccueilDermato({ rendezVous, stock }: { rendezVous: RdvDuJourDermato[]; stock: boolean }) {
  const j = compterJournee(rendezVous)
  const cases = [
    { label: 'En attente', valeur: j.attente, icone: Armchair, ton: j.attente > 0 ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-gray-600 bg-white border-gray-200' },
    { label: 'En consultation', valeur: j.consultation, icone: Stethoscope, ton: j.consultation > 0 ? 'text-primary-700 bg-primary-50 border-primary-200' : 'text-gray-600 bg-white border-gray-200' },
    { label: 'À venir', valeur: j.aVenir, icone: Clock, ton: 'text-gray-600 bg-white border-gray-200' },
    { label: 'Terminées', valeur: j.terminees, icone: CheckCircle2, ton: j.terminees > 0 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-gray-600 bg-white border-gray-200' },
  ]
  const raccourcis = [
    { href: '/patients?nouveau=1', label: 'Nouveau patient', icone: UserPlus },
    { href: '/appointments?nouveau=1', label: 'Nouveau rendez-vous', icone: CalendarPlus },
    { href: '/salle-attente', label: 'Salle d’attente', icone: Armchair },
    { href: '/patients', label: 'Dossiers patients', icone: Users },
    { href: '/dermato/examens', label: 'Examens et biopsies', icone: FlaskConical },
    { href: '/modeles', label: 'Ordonnances types', icone: ClipboardList },
    ...(stock ? [{ href: '/stock', label: 'Stock', icone: Package }] : []),
    { href: '/statistiques', label: 'Statistiques', icone: BarChart3 },
  ]

  return (
    <section aria-label="Ma journée" className="space-y-3">
      <Link href="/salle-attente" className="block group" title="Ouvrir la salle d’attente">
        <div className="flex items-baseline justify-between mb-2">
          <h2 className="text-sm font-semibold text-gray-700">
            Ma journée <span className="font-normal text-gray-400">— {j.total} rendez-vous</span>
          </h2>
          <span className="text-xs text-primary-600 group-hover:underline">Salle d’attente →</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {cases.map(({ label, valeur, icone: Icone, ton }) => (
            <div key={label} className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 transition group-hover:shadow-sm ${ton}`}>
              <Icone className="h-4 w-4 shrink-0 opacity-70" />
              <div className="min-w-0">
                <p className="text-xl font-bold leading-none">{valeur}</p>
                <p className="text-[11px] mt-0.5 truncate">{label}</p>
              </div>
            </div>
          ))}
        </div>
      </Link>

      <nav aria-label="Raccourcis" className="flex flex-wrap gap-2">
        {raccourcis.map(({ href, label, icone: Icone }) => (
          <Link key={href} href={href}
            className="inline-flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:border-primary-300 hover:text-primary-700 hover:bg-primary-50 transition">
            <Icone className="h-4 w-4" /> {label}
          </Link>
        ))}
      </nav>
    </section>
  )
}
