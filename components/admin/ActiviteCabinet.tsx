// Page d'administration : les 30 derniers jours d'utilisation d'un cabinet
// (migration v109, /api/admin/presence, lib/presence.ts).
import type { ResumeCabinet } from '@/lib/presence'

export type Presence =
  | { disponible: false }
  | { disponible: true; jours: string[]; premierJour: string; cabinets: Record<string, ResumeCabinet> }

function quandDerniere(iso: string): string {
  const d = new Date(iso)
  const jour = (x: Date) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Casablanca' }).format(x)
  const heure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' }).format(d)
  if (jour(d) === jour(new Date())) return `aujourd’hui à ${heure}`
  if (jour(d) === jour(new Date(Date.now() - 86_400_000))) return `hier à ${heure}`
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', day: 'numeric', month: 'short' }).format(d)
  return `le ${date} à ${heure}`
}

export default function ActiviteCabinet({ presence, doctorId }: { presence: Extract<Presence, { disponible: true }>; doctorId: string }) {
  const r = presence.cabinets[doctorId]
  const suivis = presence.jours.filter((j) => j >= presence.premierJour).length
  const fmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <div className="mt-2">
      <div className="flex gap-[3px]" aria-hidden>
        {presence.jours.map((j, i) => {
          const etat = r?.jours[i] ?? 'absent'
          const avant = j < presence.premierJour
          const titre = `${fmt.format(new Date(j + 'T00:00:00Z'))} : ${avant ? 'pas encore suivi' : etat === 'medecin' ? 'médecin connecté' : etat === 'secretaire' ? 'secrétaire seule' : 'personne'}`
          return (
            <span key={j} title={titre} className={`h-3 w-3 rounded-[3px] ${
              avant ? 'border border-dashed border-gray-200' :
              etat === 'medecin' ? 'bg-emerald-600' :
              etat === 'secretaire' ? 'bg-emerald-300' : 'bg-gray-200'
            }`} />
          )
        })}
      </div>
      <p className="text-xs text-gray-500 mt-1">
        {r && r.derniere
          ? <>Utilisé <strong className="text-gray-700">{r.joursActifs} jour{r.joursActifs > 1 ? 's' : ''} sur {suivis}</strong>
              {r.joursMedecin < r.joursActifs ? ` (dont ${r.joursMedecin} par le médecin)` : ''}
              {' · '}dernière activité {quandDerniere(r.derniere)}{r.derniereRole === 'secretaire' ? ' (secrétaire)' : ''}</>
          : <span className="text-red-500">Aucune activité sur les {suivis} dernier{suivis > 1 ? 's' : ''} jour{suivis > 1 ? 's' : ''} suivi{suivis > 1 ? 's' : ''}</span>}
      </p>
    </div>
  )
}

