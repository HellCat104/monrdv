// LES DIAGNOSTICS CODÉS — CIM-11 (OMS).
//
// Choix d'Asmaa du 8 déc. 2026 : la CIM-10 demande une licence de l'OMS pour un
// logiciel commercial ; la CIM-11 est publiée sous licence CC BY-ND 3.0 IGO,
// qui permet l'usage commercial SANS adaptation. D'où :
//
//   · les codes et intitulés sont ceux du fichier officiel, recopiés tels quels
//     (extrait : lib/data/cim11-dermato.json, script scripts/donnees/cim11-dermato.mjs) ;
//   · la source, la version et la licence sont toujours citées à l'écran ;
//   · un diagnostic garde le code ET l'intitulé ET la version au moment où il
//     est posé : une révision future de la CIM ne réécrit pas le passé ;
//   · un diagnostic libre (sans code) reste toujours possible.
//
// Le modèle est prêt pour une autre classification : `systeme` vaut 'CIM-11'.

export type EntreeCim = { code: string; titre: string; id: string }

export type ExtraitCim = {
  source: string
  editeur: string
  version: string
  licence: string
  lien: string
  extrait: string
  codes: [string, string, string][]
}

export function entreesDe(extrait: ExtraitCim): EntreeCim[] {
  return extrait.codes.map(([code, titre, id]) => ({ code, titre, id }))
}

/** La mention à afficher sous toute recherche ou liste de codes. */
export function mentionSource(e: Pick<ExtraitCim, 'version' | 'licence'>): string {
  return `Codes et intitulés : CIM-11 MMS, version ${e.version} — © Organisation mondiale de la Santé, licence ${e.licence}.`
}

export function lienOms(id: string): string {
  return /^\d+$/.test(id) ? `https://icd.who.int/browse/latest-release/mms/fr#${id}` : 'https://icd.who.int/browse/latest-release/mms/fr'
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Format d'un code CIM-11 MMS : 4 caractères, puis un point et 1 à 2
 *  extensions (ED80, ED80.2, 1E80.Y, 2E63.0Z). */
export const MOTIF_CODE_CIM11 = /^[0-9A-Z]{4}(\.[0-9A-Z]{1,2})?$/

/** Recherche par code (« ED80 ») ou par mots de l'intitulé, sans accents
 *  (« acne papulo »). Tous les mots doivent figurer. Rang : code exact, code
 *  qui commence par la saisie, intitulé qui commence par la saisie, puis le
 *  reste — les catégories courtes (plus générales) d'abord. */
export function rechercherCim(entrees: EntreeCim[], saisie: string, limite = 20): EntreeCim[] {
  const q = sansAccents(saisie.trim())
  if (q.length < 2) return []
  const qCode = saisie.trim().toUpperCase()
  const mots = q.split(/[\s,;'’-]+/).filter((m) => m.length > 0)
  const trouves: { e: EntreeCim; rang: number }[] = []
  for (const e of entrees) {
    let rang: number
    if (e.code === qCode) rang = 0
    else if (e.code.startsWith(qCode) && /\d/.test(qCode)) rang = 1
    else {
      const t = sansAccents(e.titre)
      if (!mots.every((m) => t.includes(m))) continue
      rang = t.startsWith(q) ? 2 : 3
    }
    trouves.push({ e, rang })
  }
  trouves.sort((a, b) => a.rang - b.rang || a.e.code.length - b.e.code.length || a.e.code.localeCompare(b.e.code))
  return trouves.slice(0, Math.max(1, Math.min(limite, 50))).map((x) => x.e)
}

// ── Les diagnostics d'une consultation ──────────────────────────────────────

export type RoleDiagnostic = 'principal' | 'secondaire'

export type DiagnosticCode = {
  /** Code CIM-11 ; null = diagnostic libre, sans code. */
  code: string | null
  libelle: string
  role: RoleDiagnostic
  systeme?: 'CIM-11'
  version?: string
}

export const LIMITE_DIAGNOSTICS = 20

/** Relit la colonne jsonb : on n'accepte que des entrées bien formées, et un
 *  seul principal (le premier). */
export function diagnosticsDepuis(v: unknown): DiagnosticCode[] {
  if (!Array.isArray(v)) return []
  const sortie: DiagnosticCode[] = []
  let principal = false
  for (const x of v.slice(0, LIMITE_DIAGNOSTICS)) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const libelle = typeof o.libelle === 'string' ? o.libelle.trim().slice(0, 300) : ''
    if (!libelle) continue
    const code = typeof o.code === 'string' && MOTIF_CODE_CIM11.test(o.code) ? o.code : null
    let role: RoleDiagnostic = o.role === 'principal' ? 'principal' : 'secondaire'
    if (role === 'principal') { if (principal) role = 'secondaire'; else principal = true }
    sortie.push({
      code, libelle, role,
      ...(code ? { systeme: 'CIM-11' as const, version: typeof o.version === 'string' ? o.version.slice(0, 10) : undefined } : {}),
    })
  }
  return sortie
}

/** « ED80.2 — Acné papulopustuleuse » ou le libellé libre seul. */
export function libelleDiagnostic(d: Pick<DiagnosticCode, 'code' | 'libelle'>): string {
  return d.code ? `${d.code} — ${d.libelle}` : d.libelle
}

/** Ajouter un diagnostic : pas deux fois le même code ; le premier ajouté est
 *  principal tant qu'il n'y en a pas. */
export function ajouterDiagnostic(liste: DiagnosticCode[], d: Omit<DiagnosticCode, 'role'> & { role?: RoleDiagnostic }): DiagnosticCode[] {
  if (liste.length >= LIMITE_DIAGNOSTICS) return liste
  if (d.code && liste.some((x) => x.code === d.code)) return liste
  if (!d.code && liste.some((x) => !x.code && x.libelle.toLowerCase() === d.libelle.trim().toLowerCase())) return liste
  const aPrincipal = liste.some((x) => x.role === 'principal')
  const role: RoleDiagnostic = d.role ?? (aPrincipal ? 'secondaire' : 'principal')
  const suivante = role === 'principal' ? liste.map((x) => ({ ...x, role: 'secondaire' as const })) : liste
  return [...suivante, { ...d, libelle: d.libelle.trim(), role }]
}

/** Désigner le principal : les autres deviennent secondaires. */
export function definirPrincipal(liste: DiagnosticCode[], index: number): DiagnosticCode[] {
  return liste.map((x, i) => ({ ...x, role: i === index ? 'principal' : 'secondaire' }))
}

/** Retirer : si c'était le principal, le suivant le devient. */
export function retirerDiagnostic(liste: DiagnosticCode[], index: number): DiagnosticCode[] {
  const reste = liste.filter((_, i) => i !== index)
  if (reste.length && !reste.some((x) => x.role === 'principal')) reste[0] = { ...reste[0], role: 'principal' }
  return reste
}
