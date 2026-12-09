// Export « droit d'accès » du patient (loi 09-08) — voir app/api/patient/data.

/** Ce qui ne sort jamais, même en `*` :
 *  - `doctor_notes` : les notes personnelles du praticien, hors dossier ;
 *  - tout jeton, secret ou empreinte (liens de confirmation, d'annulation…) ;
 *  - les chemins de stockage des fichiers (l'inventaire suffit).
 *  Appliqué aussi aux lignes jointes (médecin, lignes de devis, messages…). */
export function nettoyer<T>(lignes: T[]): T[] {
  const interdit = (cle: string) => cle === 'doctor_notes' || /token|secret|hash|_path$/i.test(cle)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const net = (v: any): any => {
    if (Array.isArray(v)) return v.map(net)
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      const o: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v)) if (!interdit(k)) o[k] = net(x)
      return o
    }
    return v
  }
  return lignes.map(net)
}
