// Spécialités DISCRÈTES (compléments GestiCab, 15 déc. 2026).
//
// Un rappel de rendez-vous se lit sur l'écran verrouillé d'un téléphone, dans
// une boîte mail partagée, par-dessus l'épaule. « Votre RDV avec Dr Alami »
// ne dit rien ; « Dr Alami — Psychiatre » en dit beaucoup trop. Pour ces
// spécialités, ce qui part vers le patient ne nomme jamais la spécialité
// (le motif, lui, ne part déjà jamais : voir lib/email.ts).
//
// Module PUR, testé seul (scripts/tests/discretion.test.mjs).

const DISCRETES = /psychiatr|psycholog|psychoth[ée]rap|addictolog|sexolog/i

/** Vrai si la spécialité ne doit pas apparaître dans ce qui part vers le patient. */
export function specialiteDiscrete(specialite: string | null | undefined): boolean {
  return DISCRETES.test(String(specialite ?? ''))
}

/** La spécialité à écrire au patient : vide pour une spécialité discrète. */
export function specialitePourPatient(specialite: string | null | undefined): string {
  const s = String(specialite ?? '').trim()
  return !s || specialiteDiscrete(s) ? '' : s
}
