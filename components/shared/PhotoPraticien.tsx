// Photo du praticien dans les listes publiques (pages « {spécialité} à {ville} »
// et « Médecins à {ville} »). Ces pages affichaient seulement une initiale,
// même quand le médecin avait mis une photo (signalé le 7 déc. 2026).
//
// Sans photo : l'initiale du nom, « Dr. » retiré — certains médecins ont saisi
// « Dr. Maryam … » dans leur nom, et toutes leurs tuiles montraient un « D ».

export function initialePraticien(nom: string): string {
  const sansTitre = nom.replace(/^\s*(dr|pr)\.?\s+/i, '').trim()
  return (sansTitre.charAt(0) || nom.charAt(0) || '?').toUpperCase()
}

export function PhotoPraticien({ nom, photo, taille }: { nom: string; photo?: string | null; taille: 'md' | 'lg' }) {
  const dims = taille === 'lg' ? 'w-14 h-14 text-xl' : 'w-12 h-12 text-lg'
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photo} alt="" loading="lazy" decoding="async" className={`${dims} rounded-2xl object-cover shrink-0 bg-primary-50`} />
    )
  }
  return (
    <div aria-hidden="true" className={`${dims} rounded-2xl bg-primary-100 text-primary-600 flex items-center justify-center font-bold shrink-0`}>
      {initialePraticien(nom)}
    </div>
  )
}
