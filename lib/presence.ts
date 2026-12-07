// Les jours où chaque cabinet utilise MonRDV — calculs purs, sans base.
// Écrit par /api/presence, lu par /api/admin/presence (page d'administration).

/** Date du jour au Maroc, « AAAA-MM-JJ » (fuseau Africa/Casablanca). */
export function jourMaroc(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d)
}

/** Les `n` derniers jours, du plus ancien au plus récent, `fin` compris. */
export function derniersJours(fin: string, n: number): string[] {
  const [a, m, j] = fin.split('-').map(Number)
  const base = Date.UTC(a, m - 1, j)
  return Array.from({ length: n }, (_, i) =>
    new Date(base - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10))
}

export interface LignePresence {
  doctor_id: string
  jour: string
  role: 'medecin' | 'secretaire'
  derniere: string
}

/** Un jour : personne, la secrétaire seule, ou le médecin (avec ou sans elle). */
export type EtatJour = 'absent' | 'secretaire' | 'medecin'

export interface ResumeCabinet {
  jours: EtatJour[]
  /** Jours sur la période où le cabinet (médecin ou secrétaire) a utilisé MonRDV. */
  joursActifs: number
  /** Jours où le médecin lui-même l'a utilisé. */
  joursMedecin: number
  derniere: string | null
  derniereRole: 'medecin' | 'secretaire' | null
}

/** Résumé par cabinet sur les `n` jours qui finissent `fin`. */
export function resumerPresence(lignes: LignePresence[], fin: string, n: number): Record<string, ResumeCabinet> {
  const jours = derniersJours(fin, n)
  const index = new Map(jours.map((j, i) => [j, i]))
  const res: Record<string, ResumeCabinet> = {}
  for (const l of lignes) {
    const r = (res[l.doctor_id] ??= {
      jours: jours.map(() => 'absent' as EtatJour), joursActifs: 0, joursMedecin: 0, derniere: null, derniereRole: null,
    })
    const i = index.get(l.jour)
    if (i !== undefined && r.jours[i] !== 'medecin') r.jours[i] = l.role
    if (!r.derniere || l.derniere > r.derniere) { r.derniere = l.derniere; r.derniereRole = l.role }
  }
  for (const r of Object.values(res)) {
    r.joursActifs = r.jours.filter((e) => e !== 'absent').length
    r.joursMedecin = r.jours.filter((e) => e === 'medecin').length
  }
  return res
}
