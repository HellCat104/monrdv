// LE DOSSIER CHIRURGICAL — partagé par l'ORL et l'urologie (compléments
// GestiCab, 15 déc. 2026).
//
// Ce que le chirurgien veut voir d'un coup d'œil avant une opération : QUOI,
// QUAND, OÙ, et si les deux pièces qui bloquent un bloc sont prêtes — le bilan
// préopératoire et le consentement signé. À une semaine du bloc, s'il en
// manque une, la ligne passe en rouge. Après l'opération, la même fiche donne
// le jour post-opératoire (J5) et les contrôles se placent d'eux-mêmes.
//
// Ce que nous ne faisons PAS : la programmation du bloc de la clinique (son
// logiciel), la feuille d'anesthésie (l'anesthésiste), le compte rendu
// opératoire (il se dicte en consultation, rubrique libre).
//
// Module sans import d'exécution de lib/specialites (qui importe les branches) :
// seulement ses types.
import type { FicheSuivi, ProgrammeSuivi } from '@/lib/specialites'

const MS_JOUR = 86_400_000
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_JOUR)
const estDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const jjmmaaaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const texte = (v: unknown) => String(v ?? '').trim()

/** À combien de jours du bloc une pièce manquante devient une alerte. */
export const JOURS_ALERTE_BLOC = 7
/** Au-delà, le suivi post-opératoire est réputé terminé. */
const FIN_SUIVI = 90

export const BILAN = ['À demander', 'Demandé', 'Complet'] as const
export const CONSENTEMENT = ['À remettre', 'Remis', 'Signé'] as const

/** Ce qui manque encore avant le bloc (vide si tout est prêt). */
export function piecesManquantes(d: Record<string, unknown>): string[] {
  const manque: string[] = []
  if (texte(d.bilan) !== 'Complet') manque.push('bilan préopératoire incomplet')
  if (texte(d.consentement) !== 'Signé') manque.push('consentement non signé')
  return manque
}

/** Jours avant le bloc (négatif après) ; null sans date. */
export function joursAvantBloc(d: Record<string, unknown>, aujourdhui: string): number | null {
  return estDate(d.date_bloc) ? joursEntre(aujourdhui, d.date_bloc) : null
}

export function resumerIntervention(d: Record<string, unknown>, aujourdhui: string): string {
  const quoi = texte(d.intervention) || 'Intervention à préciser'
  const j = joursAvantBloc(d, aujourdhui)
  if (j == null) return [quoi, 'date du bloc à préciser', texte(d.lieu)].filter(Boolean).join(' · ')
  const date = jjmmaaaa(String(d.date_bloc))
  if (j < 0) {
    if (-j > FIN_SUIVI) return `${quoi} · opéré le ${date} — plus de 3 mois : suivi terminé ? Mettez la fiche à jour.`
    return [`${quoi} · opéré le ${date} (J${-j})`, texte(d.lieu)].filter(Boolean).join(' · ')
  }
  const quand = j === 0 ? `bloc AUJOURD’HUI` : j === 1 ? `bloc DEMAIN (${date})` : `bloc le ${date} (dans ${j} j)`
  const manque = piecesManquantes(d)
  const etat = manque.length ? manque.join(', ') : 'bilan complet, consentement signé'
  const anesth = estDate(d.anesthesie) ? `anesthésiste le ${jjmmaaaa(d.anesthesie)}` : ''
  return [quoi, quand, texte(d.lieu), anesth, etat].filter(Boolean).join(' · ')
}

/** Rouge : bloc dans la semaine (ou aujourd'hui) et une pièce manque. */
export function alerteIntervention(d: Record<string, unknown>, aujourdhui: string): boolean {
  const j = joursAvantBloc(d, aujourdhui)
  return j != null && j >= 0 && j <= JOURS_ALERTE_BLOC && piecesManquantes(d).length > 0
}

export function ficheIntervention(exemple: string): FicheSuivi {
  return {
    cle: 'intervention',
    titre: 'Intervention chirurgicale',
    facultative: true,
    dansConsultation: true,
    libelleArret: 'Suivi chirurgical terminé',
    document: { libelle: 'Imprimer le consentement', chemin: '/specialite/consentement' },
    champs: [
      { cle: 'intervention', label: 'Intervention', aide: `Ex : ${exemple}` },
      { cle: 'date_bloc', label: 'Date du bloc', date: true, futur: true },
      { cle: 'lieu', label: 'Clinique ou hôpital' },
      { cle: 'anesthesie', label: 'Consultation d’anesthésie le', date: true, futur: true },
      { cle: 'bilan', label: 'Bilan préopératoire', choix: [...BILAN] },
      { cle: 'consentement', label: 'Consentement éclairé', choix: [...CONSENTEMENT] },
    ],
    resumer: resumerIntervention,
    alerte: alerteIntervention,
  }
}

export const PROGRAMME_POSTOP: ProgrammeSuivi = {
  cle: 'postop',
  nom: 'Suivi après chirurgie',
  aide: 'Les contrôles se placent d’eux-mêmes à partir de la date du bloc.',
  echeances: [],
  ancre: { fiche: 'intervention', champ: 'date_bloc' },
  jalons: [
    { cle: 'j8', label: 'Contrôle post-opératoire', debut: 7, fin: 15, unite: 'jours', aide: 'Cicatrisation, douleur, résultat d’anatomopathologie' },
    { cle: 'm1', label: 'Contrôle à un mois', debut: 28, fin: 45, unite: 'jours' },
  ],
}
