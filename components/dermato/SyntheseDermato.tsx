'use client'

// La SYNTHÈSE du dossier dermatologique : ce qu'on lit en ouvrant la fiche.
//
// ── CE QU'ELLE RÉPOND ───────────────────────────────────────────────────────
//
// Trois questions, dans l'ordre où on se les pose devant un patient qui
// revient :
//
//   1. Quand l'ai-je vu, et quand revient-il ?   (repères datés)
//   2. Quel est son terrain ?                    (phototype, antécédents)
//   3. Qu'a-t-il déjà pris, et que prend-il ?    (traitements)
//
// Les pathologies suivies ont leur propre carte, juste en dessous : elles se
// modifient, celle-ci se lit.
//
// ── CE QU'ELLE NE FAIT PAS ──────────────────────────────────────────────────
//
// Aucune requête : tout vient de ce que le dossier a déjà chargé. Aucune
// déduction clinique : des dates, des comptes, et ce que le médecin a écrit.
// L'allergie n'y est pas répétée : elle a son bandeau rouge, au-dessus des
// onglets. Ce qui n'est pas renseigné est NOMMÉ, avec un bouton qui ouvre le
// formulaire — un vide silencieux ressemble à « rien à signaler ».
import type { ReactNode } from 'react'
import { CalendarClock, CalendarCheck, Pill, Pencil, Sun } from 'lucide-react'
import { formatDateFr } from '@/lib/utils'
import { libellePhototype, type SyntheseDermato as Synthese } from '@/lib/dermato'

export type TerrainDermato = {
  phototype: string
  antecedentsDermato: string
  traitementsEnCours: string
  traitementsAnterieurs: string
  familiaux: string
  medicaux: string
  allergies: string
}

/** Les rubriques du terrain, dans l'ordre de lecture. Exportée pour les tests. */
export function rubriquesTerrain(t: TerrainDermato) {
  return [
    { cle: 'antecedentsDermato', titre: 'Antécédents dermatologiques', texte: t.antecedentsDermato.trim() },
    { cle: 'traitementsEnCours', titre: 'Traitements en cours', texte: t.traitementsEnCours.trim() },
    { cle: 'traitementsAnterieurs', titre: 'Traitements déjà essayés', texte: t.traitementsAnterieurs.trim() },
    { cle: 'medicaux', titre: 'Antécédents médicaux', texte: t.medicaux.trim() },
    { cle: 'familiaux', titre: 'Antécédents familiaux', texte: t.familiaux.trim() },
  ]
}

export default function SyntheseDermato({
  synthese, terrain, onCompleter, disponible,
}: {
  synthese: Synthese
  terrain: TerrainDermato
  /** Ouvre le formulaire de la fiche, sur les antécédents. */
  onCompleter: () => void
  /** La migration v112 est-elle passée ? Sans elle, phototype et antécédents
   *  dermatologiques ne peuvent pas être enregistrés : on ne les réclame pas. */
  disponible: boolean
}) {
  const phototype = libellePhototype(terrain.phototype)
  const rubriques = rubriquesTerrain(terrain)
    .filter((r) => disponible || (r.cle !== 'antecedentsDermato' && r.cle !== 'traitementsAnterieurs'))
  const remplies = rubriques.filter((r) => r.texte)
  const manquants = [
    ...(disponible && !phototype ? ['phototype'] : []),
    ...(!terrain.allergies.trim() ? ['allergies'] : []),
    ...rubriques.filter((r) => !r.texte).map((r) => r.titre.toLowerCase()),
  ]

  const s = synthese
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-primary-600">Synthèse dermatologique</h3>
        <button onClick={onCompleter} className="text-[11px] font-medium text-gray-500 hover:text-primary-600 flex items-center gap-1">
          <Pencil className="h-3 w-3" /> Modifier
        </button>
      </div>

      {/* 1. Les repères datés. */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Repere icone={<CalendarCheck className="h-4 w-4" />} titre="Dernière visite"
          valeur={s.derniereVisite ? formatDateFr(s.derniereVisite) : 'Aucune'} />
        <Repere icone={<CalendarClock className="h-4 w-4" />} titre="Prochain rendez-vous"
          valeur={s.prochainRdv ? `${formatDateFr(s.prochainRdv.jour)}${s.prochainRdv.heure ? ` à ${s.prochainRdv.heure}` : ''}` : 'Aucun'} />
        <Repere icone={<Pill className="h-4 w-4" />} titre="Dernière ordonnance"
          valeur={s.derniereOrdonnance ? formatDateFr(s.derniereOrdonnance) : 'Aucune'} />
      </div>
      <p className="text-[11px] text-gray-400">
        {s.visites} visite{s.visites > 1 ? 's' : ''} · {s.ordonnances} ordonnance{s.ordonnances > 1 ? 's' : ''} · {s.notes} note{s.notes > 1 ? 's' : ''} · {s.documents} document{s.documents > 1 ? 's' : ''}
      </p>

      {/* 2 et 3. Le terrain et les traitements, tels qu'écrits. */}
      {phototype && (
        <p className="text-sm text-gray-800 flex items-center gap-1.5"><Sun className="h-4 w-4 text-amber-500 shrink-0" /> {phototype}</p>
      )}
      {remplies.length > 0 && (
        <div className="space-y-2 text-sm">
          {remplies.map((r) => (
            <div key={r.cle}>
              <p className="text-[11px] text-gray-400">{r.titre}</p>
              <p className="text-gray-700 whitespace-pre-wrap">{r.texte}</p>
            </div>
          ))}
        </div>
      )}

      {manquants.length > 0 && (
        <div className="flex items-start justify-between gap-2 bg-gray-50 rounded-lg px-3 py-2">
          <p className="text-[11px] text-gray-500">Non renseigné : {manquants.join(', ')}.</p>
          <button onClick={onCompleter} className="text-[11px] font-medium text-primary-600 hover:underline shrink-0">Compléter</button>
        </div>
      )}
    </div>
  )
}

function Repere({ icone, titre, valeur }: { icone: ReactNode; titre: string; valeur: string }) {
  return (
    <div className="flex items-center gap-2 border border-gray-100 rounded-lg px-3 py-2">
      <span className="text-primary-500 shrink-0">{icone}</span>
      <span className="min-w-0">
        <span className="block text-[11px] text-gray-400">{titre}</span>
        <span className="block text-sm font-medium text-gray-900">{valeur}</span>
      </span>
    </div>
  )
}
