// L'AUDIOGRAMME TONAL — branche ORL (compléments GestiCab, 15 déc. 2026).
//
// Six fréquences par oreille, en conduction aérienne, saisies une fois ; le
// logiciel en tire la perte moyenne (BIAP : moyenne de 500, 1000, 2000 et
// 4000 Hz) et son degré, et dessine l'audiogramme à côté du précédent. La
// perte moyenne rejoint les constantes (perte_od / perte_og) : la courbe et
// l'échéance « audiogramme une fois par an » continuent de marcher.
//
// Module PUR, testé seul (scripts/tests/audiogramme.test.mjs).

export const FREQUENCES = [250, 500, 1000, 2000, 4000, 8000] as const
/** Les fréquences de la moyenne BIAP. */
export const FREQUENCES_MOYENNE = [500, 1000, 2000, 4000] as const

export type Oreille = 'od' | 'og'
/** Seuils en dB HL, par fréquence (« 1000 » → 35). */
export type Seuils = Partial<Record<string, number>>
export interface DonneesAudiogramme { od: Seuils; og: Seuils }

/** Bornes usuelles d'un audiomètre. */
export const SEUIL_MIN = -10
export const SEUIL_MAX = 120

export function seuilValide(v: number): boolean {
  return Number.isFinite(v) && v >= SEUIL_MIN && v <= SEUIL_MAX
}

/** Perte moyenne BIAP, arrondie ; null s'il manque une des quatre fréquences. */
export function perteMoyenne(s: Seuils | undefined): number | null {
  if (!s) return null
  const v = FREQUENCES_MOYENNE.map((f) => s[String(f)])
  if (v.some((x) => typeof x !== 'number' || !seuilValide(x))) return null
  return Math.round((v as number[]).reduce((a, b) => a + b, 0) / v.length)
}

/** Le degré de surdité (classification BIAP). */
export function degre(moyenne: number | null): string {
  if (moyenne == null) return ''
  if (moyenne <= 20) return 'audition normale'
  if (moyenne <= 40) return 'surdité légère'
  if (moyenne <= 70) return 'surdité moyenne'
  if (moyenne <= 90) return 'surdité sévère'
  return 'surdité profonde'
}

/** « OD 35 dB (surdité légère) · OG 18 dB (audition normale) ». */
export function resumeAudiogramme(d: DonneesAudiogramme): string {
  return (['od', 'og'] as const).map((o) => {
    const m = perteMoyenne(d[o])
    return m == null ? `${o.toUpperCase()} incomplet` : `${o.toUpperCase()} ${m} dB (${degre(m)})`
  }).join(' · ')
}

/** Lit la saisie (« 35 », « 35,0 », vide) en seuils ; les erreurs disent la fréquence. */
export function lireSaisie(brut: Record<Oreille, Record<string, string>>): { donnees: DonneesAudiogramme; erreurs: string[] } {
  const donnees: DonneesAudiogramme = { od: {}, og: {} }
  const erreurs: string[] = []
  for (const o of ['od', 'og'] as const) {
    for (const f of FREQUENCES) {
      const t = String(brut[o]?.[String(f)] ?? '').trim().replace(',', '.')
      if (!t) continue
      const v = Number(t)
      if (!seuilValide(v)) erreurs.push(`${o.toUpperCase()} ${f} Hz : entre ${SEUIL_MIN} et ${SEUIL_MAX} dB`)
      else donnees[o][String(f)] = v
    }
  }
  return { donnees, erreurs }
}
