'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { formatDateFr } from '@/lib/utils'
import { Printer, Save, Check, AlertTriangle, Star, Plus, X, History, Lock, PenLine, Ban } from 'lucide-react'
import { EnTeteDocument } from '@/components/shared/EnTeteDocument'
import BandeauRisques from '@/components/dashboard/BandeauRisques'
import type { Risque as RisqueAlerte } from '@/lib/anamnese'
import { lignesEnTete, type PraticienEnTete } from '@/lib/document-entete'
import type { InfosVersion } from '@/lib/ordonnance'
import { estModifiable, peutCorriger, mentionImpression, motifValide, LIBELLES_STATUT, type StatutOrdonnance } from '@/lib/ordonnance-versions'
import RechercheMedicament from '@/components/dermato/RechercheMedicament'

/** Champs de l'en-tête commun (COLONNES_EN_TETE), plus l'identifiant pour
 *  l'enregistrement. `city` sert aussi à la ligne « Ville, le … ». */
interface DoctorInfo extends PraticienEnTete {
  id: string
}

interface PatientInfo {
  id: string
  first_name: string
  last_name: string
  age?: number | null
  allergies?: string | null
}

interface Props {
  doctor: DoctorInfo
  patient: PatientInfo
  appointmentId: string | null   // null = ordonnance hors RDV (renouvellement)
  appointmentDate: string
  existingId: string | null
  existingContent: string
  favorites: string[]            // lignes favorites du médecin
  recentLines: string[]          // lignes récemment prescrites (suggestions)
  backHref?: string
  /** Logo du cabinet (v57), adresse publique — null ou absent : en-tête
   *  d'origine, inchangé. Lu par getCabinetLogoUrl dans chacune des trois
   *  pages qui montent cet éditeur. */
  logoUrl?: string | null
  /** Renouvellement : date de l'ordonnance dont le texte a été recopié.
   *  Sert UNIQUEMENT à le dire au praticien — l'écran est pour le reste un
   *  écran de création ordinaire, et c'est bien une ordonnance neuve qui
   *  sera enregistrée. Un médecin qui voit son texte déjà rempli doit savoir
   *  d'où il vient, sinon il peut croire qu'il modifie l'ancienne. */
  repriseDu?: string | null
  /** Modèles d'ordonnance du praticien (branche gastro). Déposés dans
   *  l'éditeur, jamais appliqués tout seuls : un modèle évite de retaper, il
   *  ne prescrit pas — c'est le médecin qui l'adapte puis enregistre. */
  modeles?: { id: string; nom: string; categorie: string | null; texte: string }[]
  /** La branche dispose de modèles (gastro, dentisterie). Sans ce drapeau, un
   *  praticien dont la liste est vide ne voyait RIEN : la fonctionnalité
   *  existait et restait introuvable tant qu'il n'avait pas écrit son premier
   *  modèle — ce qu'il ne pouvait pas savoir. */
  modelesDisponibles?: boolean
  /** Ce que l'anamnèse a relevé : allergie à un antibiotique, anticoagulant,
   *  grossesse, insuffisance rénale. Affiché À CÔTÉ du texte qu'on rédige, et
   *  jamais imprimé : c'est une aide au praticien, pas une mention destinée au
   *  patient. Une allergie connue signalée en haut de la fiche patient ne sert
   *  à rien au moment où on écrit le nom d'un antibiotique. */
  alertes?: {
    risques: RisqueAlerte[]; verifier: RisqueAlerte[]
    remplie: boolean; ancienne: boolean; maj: string | null
  }
  /** Statut et versions (v107). Absent ou null : ordonnance nouvelle, donc
   *  un brouillon d'une version. */
  infosVersion?: InfosVersion | null
  /** Recherche dans la base marocaine des médicaments et composition de la
   *  ligne (posologie, durée, quantité…). Branche dermatologie seulement
   *  (phase 5) ; absent : l'éditeur d'origine, inchangé. */
  rechercheMedicaments?: boolean
}

const SANS_VERSION: InfosVersion = {
  statut: 'brouillon', version: 1, motif_correction: null, finalisee_le: null,
  finalisee_par_nom: null, annulee_le: null, motif_annulation: null, precedente: null, suivante: null,
}

/** Le message de la base quand c'est ELLE qui refuse (code P0001 : texte
 *  figé, motif manquant…) : il est rédigé pour le praticien, on le montre. */
function messageRefus(e: { code?: string; message?: string } | null | undefined): string | null {
  return e?.code === 'P0001' && e.message ? e.message : null
}

// Message affiché tant que l'échec n'est pas réparé. Il dit ce qui est perdu
// ET ce qui ne l'est pas : le texte est toujours dans la page, le médecin ne
// doit ni fermer l'onglet ni tout retaper.
const ECHEC_ENREGISTREMENT =
  'L’ordonnance n’a PAS été enregistrée. Votre texte est toujours ici : vérifiez votre connexion, puis cliquez à nouveau sur « Enregistrer ». Si le problème persiste, reconnectez-vous dans un autre onglet sans fermer celui-ci.'

export function OrdonnanceEditor({
  doctor, patient, appointmentId, appointmentDate, existingId, existingContent,
  favorites: initialFavorites, recentLines, backHref = '/appointments', logoUrl = null,
  repriseDu = null, modeles = [], modelesDisponibles = false, alertes, infosVersion, rechercheMedicaments = false,
}: Props) {
  const [infos, setInfos] = useState<InfosVersion>(infosVersion ?? SANS_VERSION)
  const modifiable = estModifiable(infos)
  // Formulaire de motif ouvert : correction ou annulation.
  const [motifPour, setMotifPour] = useState<'corriger' | 'annuler' | null>(null)
  const [motif, setMotif] = useState('')
  const [motifErreur, setMotifErreur] = useState<string | null>(null)
  const [action, setAction] = useState(false)
  const [content, setContent] = useState(existingContent)
  const [prescriptionId, setPrescriptionId] = useState<string | null>(existingId)
  const [favorites, setFavorites] = useState<string[]>(initialFavorites)
  const [newFav, setNewFav] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [favError, setFavError] = useState<string | null>(null)
  const supabase = createClient()

  // ── Enregistrement ────────────────────────────────────────────────────────
  //
  // Avant, le résultat de l'écriture n'était pas lu : « Enregistrée » s'affichait
  // quoi qu'il arrive. Or supabase-js ne LÈVE pas d'exception sur un refus : il
  // renvoie { error }. Et un UPDATE que la RLS filtre (session expirée, compte
  // basculé dans un autre onglet) ne renvoie même pas d'erreur — seulement zéro
  // ligne modifiée. Un médecin pouvait donc imprimer, signer et remettre une
  // ordonnance que le dossier du patient ne contiendrait jamais.
  //
  // D'où les trois contrôles : l'erreur renvoyée, la ligne effectivement
  // relue (`.select('id')`), et l'exception réseau (fetch qui échoue).
  //
  // Finaliser (v107) passe par le même chemin : le texte ET le statut partent
  // dans la même écriture. L'heure, l'auteur et l'empreinte sont posés par la
  // base, jamais par cet écran. Renvoie true si l'ordonnance est enregistrée.
  async function enregistrer(finaliser: false | 'impression' | 'bouton' = false): Promise<boolean> {
    if (!content.trim() || !modifiable) return false
    setSaving(true)
    setSaved(false)
    setSaveError(null)
    const statut = finaliser ? { statut: 'finalisee', finalisation_origine: finaliser } : {}
    const relu = 'id, statut, finalisee_le, finalisee_par_nom'
    try {
      type Relue = { id: string; statut?: string; finalisee_le?: string | null; finalisee_par_nom?: string | null }
      let ligne: Relue | null = null
      if (prescriptionId) {
        const { data, error } = await supabase
          .from('prescriptions').update({ content, ...statut }).eq('id', prescriptionId).select(finaliser ? relu : 'id')
        if (error || !data || data.length !== 1) {
          console.error('[Ordonnance] mise à jour non enregistrée :', error?.code ?? `${data?.length ?? 0} ligne modifiée`)
          setSaveError(messageRefus(error) ?? ECHEC_ENREGISTREMENT)
          return false
        }
        ligne = data[0] as unknown as Relue
      } else {
        const { data, error } = await supabase
          .from('prescriptions')
          .insert({
            doctor_id: doctor.id,
            patient_id: patient.id,
            appointment_id: appointmentId,
            content,
            ...statut,
          })
          .select(finaliser ? relu : 'id')
          .single()
        if (error || !data) {
          console.error('[Ordonnance] création non enregistrée :', error?.code ?? 'aucune ligne renvoyée')
          setSaveError(messageRefus(error) ?? ECHEC_ENREGISTREMENT)
          return false
        }
        ligne = data as unknown as Relue
        setPrescriptionId(ligne.id)
      }
      if (finaliser) {
        // On croit ce que la base a écrit, pas ce qu'on lui a demandé.
        if (ligne?.statut !== 'finalisee') {
          setSaveError(ECHEC_ENREGISTREMENT)
          return false
        }
        setInfos((i) => ({ ...i, statut: 'finalisee', finalisee_le: ligne?.finalisee_le ?? null, finalisee_par_nom: ligne?.finalisee_par_nom ?? null }))
      }
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
      return true
    } catch (e) {
      console.error('[Ordonnance] enregistrement impossible :', e)
      setSaveError(ECHEC_ENREGISTREMENT)
      return false
    } finally {
      setSaving(false)
    }
  }

  function handleSave() { void enregistrer(false) }

  async function finaliser() {
    if (!confirm('Finaliser cette ordonnance ?\n\nSon texte ne pourra plus être modifié. Pour la changer ensuite, il faudra créer une nouvelle version, avec un motif.')) return
    await enregistrer('bouton')
  }

  // Imprimer un brouillon le FINALISE d'abord : ce qui part sur papier doit
  // être exactement ce que garde le dossier. Si l'enregistrement échoue, on
  // n'imprime pas — une ordonnance remise mais absente du dossier, c'est
  // précisément ce qu'on empêche.
  async function imprimer() {
    if (modifiable) {
      const ok = await enregistrer('impression')
      if (!ok) return
      // Laisse l'écran passer en lecture seule avant d'ouvrir l'impression.
      setTimeout(() => window.print(), 80)
      return
    }
    window.print()
  }

  function ouvrirMotif(pour: 'corriger' | 'annuler') {
    setMotifPour(pour)
    setMotif('')
    setMotifErreur(null)
  }

  // Corriger = créer la version suivante, en brouillon, avec son motif.
  // L'ordonnance actuelle reste valable jusqu'à la finalisation de la
  // correction : c'est la base qui la passe alors à « remplacée ».
  async function corriger() {
    const v = motifValide(motif)
    if (!v.ok) { setMotifErreur(v.erreur); return }
    if (!prescriptionId) return
    setAction(true)
    setMotifErreur(null)
    try {
      const { data, error } = await supabase
        .from('prescriptions')
        .insert({
          doctor_id: doctor.id, patient_id: patient.id, appointment_id: appointmentId,
          content, remplace_id: prescriptionId, motif_correction: v.motif,
        })
        .select('id').single()
      let id = data?.id as string | undefined
      if (error?.code === '23505') {
        // Une correction existe déjà (autre onglet) : on la rouvre.
        const { data: deja } = await supabase
          .from('prescriptions').select('id').eq('remplace_id', prescriptionId).maybeSingle()
        id = deja?.id
      } else if (error || !id) {
        setMotifErreur(messageRefus(error) ?? 'La nouvelle version n’a pas pu être créée. Réessayez.')
        return
      }
      if (!id) { setMotifErreur('La nouvelle version n’a pas pu être créée. Réessayez.'); return }
      window.location.href = `/ordonnance/p/${id}?back=${encodeURIComponent(backHref)}`
    } finally {
      setAction(false)
    }
  }

  async function annuler() {
    const v = motifValide(motif)
    if (!v.ok) { setMotifErreur(v.erreur); return }
    if (!prescriptionId) return
    setAction(true)
    setMotifErreur(null)
    try {
      const { data, error } = await supabase
        .from('prescriptions')
        .update({ statut: 'annulee', motif_annulation: v.motif })
        .eq('id', prescriptionId)
        .select('statut, annulee_le, motif_annulation')
      const ligne = data?.[0] as { statut?: string; annulee_le?: string | null; motif_annulation?: string | null } | undefined
      if (error || ligne?.statut !== 'annulee') {
        setMotifErreur(messageRefus(error) ?? 'L’annulation n’a pas été enregistrée. Réessayez.')
        return
      }
      setInfos((i) => ({ ...i, statut: 'annulee', annulee_le: ligne.annulee_le ?? null, motif_annulation: ligne.motif_annulation ?? null }))
      setMotifPour(null)
    } finally {
      setAction(false)
    }
  }

  const mention = mentionImpression(infos, infos.precedente?.created_at ?? null, formatDateFr)

  // Insère une ligne à la fin de l'ordonnance
  function insertLine(line: string) {
    setContent((prev) => (prev.trim() ? prev.replace(/\s+$/, '') + '\n- ' + line : '- ' + line))
  }

  // Même défaut que l'enregistrement, en moins grave : un favori ajouté ou
  // retiré s'affichait comme fait, puis réapparaissait (ou disparaissait) à la
  // visite suivante. On relit la ligne écrite ; en cas d'échec, la liste
  // revient à son état précédent et le médecin en est averti.
  async function saveFavorites(next: string[]) {
    const previous = favorites
    setFavorites(next)
    setFavError(null)
    try {
      const { data, error } = await supabase
        .from('doctors').update({ prescription_favorites: next }).eq('id', doctor.id).select('id')
      if (error || !data || data.length !== 1) throw new Error(error?.message ?? 'aucune ligne modifiée')
    } catch (e) {
      console.error('[Ordonnance] favoris non enregistrés :', e)
      setFavorites(previous)
      setFavError('Vos favoris n’ont pas pu être enregistrés. Réessayez dans un instant.')
    }
  }
  function addFavorite(line: string) {
    const clean = line.trim().replace(/^[-•*]\s*/, '')
    if (!clean || favorites.some((f) => f.toLowerCase() === clean.toLowerCase())) return
    saveFavorites([...favorites, clean])
    setNewFav('')
  }

  // Ce qui s'imprime au titre des allergies : le texte libre du dossier, plus
  // les allergies relevées par l'anamnèse. Dédoublonné sur le libellé — le
  // praticien qui a écrit « latex » dans les deux endroits ne doit pas le lire
  // deux fois sur l'ordonnance.
  const allergiesImprimees = (() => {
    const morceaux: string[] = []
    const libre = (patient.allergies ?? '').trim()
    if (libre) morceaux.push(libre)
    for (const r of alertes?.risques ?? []) {
      if (!r.cle.startsWith('allergie_')) continue
      const texte = (r.precision ?? '').trim() || r.titre
      if (!morceaux.some((m) => m.toLowerCase() === texte.toLowerCase())) morceaux.push(texte)
    }
    return morceaux.join(' · ')
  })()

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4 print:bg-white print:py-0 print:px-0">
      {/* L'ordonnance est une pièce médicale : elle ne doit porter QUE l'en-tête
          du praticien. Le navigateur, lui, imprime d'office dans la marge haute
          le titre de la page (« MonRDV — Prise de rendez-vous médical en ligne
          au Maroc ») et l'heure, et dans la marge basse l'adresse complète de la
          page. Sur le document remis au patient ou au pharmacien, cela ressemble
          à une publicité et à une adresse de site collées sur une prescription.

          On les supprime en ne laissant AUCUNE marge au navigateur : c'est la
          marge de page qui accueille ces mentions, et sans marge il n'a nulle
          part où les écrire. Les blancs du document sont alors dessinés par le
          document lui-même, ci-dessous, en millimètres pour tenir aussi bien sur
          A4 que sur A5 (le praticien imprime souvent ses ordonnances en A5). */}
      <style>{`
        @page { margin: 0; }
        @media print { .feuille-ordonnance { padding: 14mm 15mm 12mm; } }
      `}</style>
      {/* Barre d'actions — masquée à l'impression */}
      <div className="max-w-5xl mx-auto mb-4 flex items-center justify-between gap-2 print:hidden">
        <a href={backHref} className="text-sm text-gray-500 hover:text-gray-700">← Retour</a>
        <div className="flex items-center gap-2">
          {saved && (
            <span className="text-xs text-green-600 flex items-center gap-1">
              <Check className="h-3.5 w-3.5" /> Enregistrée
            </span>
          )}
          {modifiable ? (
            <>
              <Button variant="outline" size="sm" onClick={handleSave} disabled={saving || !content.trim()}>
                <Save className="h-4 w-4 mr-2" />
                {saving ? 'Enregistrement…' : 'Enregistrer le brouillon'}
              </Button>
              <Button variant="outline" size="sm" onClick={finaliser} disabled={saving || !content.trim()}>
                <Lock className="h-4 w-4 mr-2" />
                Finaliser
              </Button>
              <Button size="sm" onClick={imprimer} disabled={saving || !content.trim()} title="L’ordonnance est finalisée, puis imprimée">
                <Printer className="h-4 w-4 mr-2" />
                Finaliser et imprimer
              </Button>
            </>
          ) : (
            <>
              <span className="text-xs font-medium text-gray-600 bg-gray-100 rounded px-2 py-1">
                {LIBELLES_STATUT[infos.statut as StatutOrdonnance]}{infos.version > 1 ? ` · version ${infos.version}` : ''}
              </span>
              {peutCorriger(infos) && !infos.suivante && (
                <>
                  <Button variant="outline" size="sm" onClick={() => ouvrirMotif('corriger')} disabled={action}>
                    <PenLine className="h-4 w-4 mr-2" />
                    Corriger (nouvelle version)
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => ouvrirMotif('annuler')} disabled={action}>
                    <Ban className="h-4 w-4 mr-2" />
                    Annuler l’ordonnance
                  </Button>
                </>
              )}
              {/* Une ordonnance finalisée ne se rouvre plus : une prescription
                  de plus s'écrit sur une nouvelle feuille. */}
              <a
                href={appointmentId
                  ? `/ordonnance/${appointmentId}?new=1&back=${encodeURIComponent(backHref)}`
                  : `/ordonnance/patient/${patient.id}?back=${encodeURIComponent(backHref)}`}
                className="text-sm text-primary-600 hover:text-primary-800 px-2"
              >
                + Nouvelle ordonnance
              </a>
              <Button size="sm" onClick={imprimer}>
                <Printer className="h-4 w-4 mr-2" />
                {infos.statut === 'finalisee' ? 'Imprimer' : 'Imprimer (avec la mention)'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Ce que l'anamnèse a relevé, au-dessus du texte qu'on rédige. Jamais
          imprimé : l'ordonnance remise au patient n'a pas à porter la conduite
          à tenir du praticien. */}
      {alertes && alertes.risques.length > 0 && (
        <div className="max-w-5xl mx-auto mb-4 print:hidden">
          <BandeauRisques
            risques={alertes.risques} verifier={alertes.verifier}
            remplie={alertes.remplie} ancienne={alertes.ancienne} maj={alertes.maj}
          />
        </div>
      )}

      {/* Renouvellement : le texte vient d'une ordonnance passée. On le dit,
          et on dit surtout ce qui va se passer — « une nouvelle ordonnance
          sera enregistrée » —, parce qu'un champ pré-rempli ressemble à une
          modification. Jamais imprimé : le patient n'a rien à y lire. */}
      {repriseDu && (
        <div className="max-w-5xl mx-auto mb-4 flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg px-4 py-3 text-sm print:hidden">
          <History className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Texte repris de l&apos;ordonnance du <strong>{formatDateFr(repriseDu)}</strong>. Modifiez-le si besoin :
            une <strong>nouvelle</strong> ordonnance sera enregistrée, l&apos;ancienne reste dans le dossier.
          </span>
        </div>
      )}

      {/* Où en est cette ordonnance (v107). Jamais imprimé : sur le papier,
          seule la mention de version figure (plus bas). */}
      {infos.version > 1 && infos.precedente && (
        <div className="max-w-5xl mx-auto mb-4 flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg px-4 py-3 text-sm print:hidden">
          <History className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Version {infos.version} : corrige{' '}
            <a className="underline" href={`/ordonnance/p/${infos.precedente.id}?back=${encodeURIComponent(backHref)}`}>
              l’ordonnance du {formatDateFr(infos.precedente.created_at)}
            </a>
            {infos.motif_correction && <> — motif : <em>{infos.motif_correction}</em></>}.
            {infos.statut === 'brouillon' && <> L’ancienne version reste valable tant que celle-ci n’est pas finalisée.</>}
          </span>
        </div>
      )}
      {/* Toutes les versions, comparées deux à deux : dans l'historique du
          dossier, où elles se lisent avec qui les a faites et pourquoi. */}
      {prescriptionId && (infos.version > 1 || infos.suivante) && (
        <div className="max-w-5xl mx-auto -mt-2 mb-4 text-right print:hidden">
          <a className="text-xs font-medium text-primary-600 hover:underline" href={`/patients/${patient.id}?historique=${prescriptionId}`}>
            Toutes les versions et leur comparaison →
          </a>
        </div>
      )}
      {infos.statut === 'finalisee' && (
        <div className="max-w-5xl mx-auto mb-4 flex items-start gap-2 bg-gray-50 border border-gray-200 text-gray-700 rounded-lg px-4 py-3 text-sm print:hidden">
          <Lock className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Ordonnance finalisée{infos.finalisee_le && <> le {formatDateFr(infos.finalisee_le)}</>}
            {infos.finalisee_par_nom && <> par {infos.finalisee_par_nom}</>}. Son texte ne peut plus être modifié :
            pour la changer, créez une nouvelle version.
            {infos.suivante && (
              <> Une correction est en cours :{' '}
                <a className="underline" href={`/ordonnance/p/${infos.suivante.id}?back=${encodeURIComponent(backHref)}`}>ouvrir la version {infos.suivante.version}</a>.
              </>
            )}
          </span>
        </div>
      )}
      {infos.statut === 'remplacee' && (
        <div className="max-w-5xl mx-auto mb-4 flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-4 py-3 text-sm print:hidden">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Cette version a été remplacée.
            {infos.suivante && (
              <>{' '}<a className="underline" href={`/ordonnance/p/${infos.suivante.id}?back=${encodeURIComponent(backHref)}`}>Voir la version {infos.suivante.version}</a>.</>
            )}
            {' '}Si vous l’imprimez, elle porte la mention « Version remplacée — ne pas délivrer ».
          </span>
        </div>
      )}
      {infos.statut === 'annulee' && (
        <div className="max-w-5xl mx-auto mb-4 flex items-start gap-2 bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm print:hidden">
          <Ban className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Ordonnance annulée{infos.annulee_le && <> le {formatDateFr(infos.annulee_le)}</>}
            {infos.motif_annulation && <> — motif : <em>{infos.motif_annulation}</em></>}. Elle reste dans le dossier.
          </span>
        </div>
      )}

      {/* Motif de la correction ou de l'annulation : obligatoire, conservé
          dans le dossier et dans le journal des modifications. */}
      {motifPour && (
        <div className="max-w-5xl mx-auto mb-4 bg-white border border-gray-200 rounded-lg px-4 py-3 text-sm print:hidden">
          <label htmlFor="motif-ordonnance" className="block font-medium text-gray-800 mb-1">
            {motifPour === 'corriger'
              ? 'Pourquoi corriger cette ordonnance ? Une nouvelle version sera créée ; celle-ci reste au dossier.'
              : 'Pourquoi annuler cette ordonnance ? Elle restera au dossier, marquée « annulée ».'}
          </label>
          <textarea
            id="motif-ordonnance"
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder={motifPour === 'corriger' ? 'Ex. : erreur de posologie, médicament en rupture…' : 'Ex. : prescrite au mauvais patient…'}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-300"
          />
          {motifErreur && <p role="alert" className="text-red-700 mt-1">{motifErreur}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setMotifPour(null)} disabled={action}>Retour</Button>
            <Button size="sm" onClick={motifPour === 'corriger' ? corriger : annuler} disabled={action}>
              {motifPour === 'corriger' ? 'Créer la nouvelle version' : 'Annuler l’ordonnance'}
            </Button>
          </div>
        </div>
      )}

      {/* Échec d'enregistrement — reste affiché jusqu'au prochain essai
          réussi (pas de disparition automatique : un message d'échec qui
          s'efface tout seul est un échec silencieux différé). role="alert"
          le fait annoncer par les lecteurs d'écran. Jamais imprimé. */}
      {saveError && (
        <div role="alert" className="max-w-5xl mx-auto mb-4 flex items-start gap-2 bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm print:hidden">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      <div className="max-w-5xl mx-auto flex gap-4 items-start print:block">
        {/* Feuille A4 */}
        <div className="feuille-ordonnance flex-1 bg-white shadow-sm rounded-lg px-12 py-10 print:shadow-none print:rounded-none">
          {/* En-tête commun à tous les documents (components/shared/
              EnTeteDocument.tsx), disposition centrée : c'est le balisage
              d'origine de l'ordonnance, déplacé tel quel. */}
          <EnTeteDocument lignes={lignesEnTete(doctor)} logoUrl={logoUrl} disposition="centree" />

          {/* Titre du document — centré avec filet */}
          <div className="text-center mb-6">
            <h2 className="inline-block text-sm font-bold uppercase tracking-[0.18em] text-gray-900 border-b-2 border-gray-800 pb-1">
              Ordonnance
            </h2>
            {mention && (
              <p className={mention.alerte
                ? 'mt-3 text-sm font-bold tracking-wide text-red-700 border-2 border-red-700 rounded px-3 py-1 inline-block'
                : 'mt-2 text-[11px] text-gray-500'}>
                {mention.texte}
              </p>
            )}
          </div>

          {/* Lieu, date et patient */}
          <div className="mb-8">
            <p className="text-[13px] text-gray-600 text-right mb-3">
              {doctor.city ? `${doctor.city}, le ` : 'Le '}{formatDateFr(appointmentDate)}
            </p>
            <p className="text-[13px] text-gray-800">
              <span className="text-gray-500">Patient : </span>
              <span className="font-semibold">{patient.first_name} {patient.last_name}</span>
              {patient.age != null && <span className="text-gray-500"> · {patient.age} ans</span>}
            </p>
            {/* Les allergies SUR LE DOCUMENT — c'est le pharmacien qui les
                lit. Elles viennent des deux sources : le champ de texte libre
                du dossier ET l'anamnèse structurée. Une allergie à la
                pénicilline cochée dans le questionnaire mais absente de
                l'ordonnance ne protège personne au comptoir.
                Seules les allergies figurent ici : l'anticoagulant ou le
                diabète regardent le praticien, pas la délivrance. */}
            {allergiesImprimees && (
              <p className="text-sm text-red-600 mt-1 flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span><strong>Allergies :</strong> {allergiesImprimees}</span>
              </p>
            )}
          </div>

          {/* Corps de l'ordonnance — éditable à l'écran (masqué à l'impression) */}
          {modifiable && (
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={'Rédigez l\'ordonnance ici…\n\nEx :\n- Paracétamol 1000 mg — 1 comprimé 3×/jour pendant 5 jours\n- Repos 48h'}
            rows={14}
            className="w-full text-[13px] text-gray-800 leading-relaxed border border-gray-200 rounded-lg px-4 py-3 resize-none focus:outline-none focus:ring-2 focus:ring-primary-300 print:hidden"
          />
          )}
          {/* Rendu imprimé du même contenu (fiable au print). Une ordonnance
              finalisée s'affiche ainsi à l'écran aussi : rien à éditer. */}
          <div className={`${modifiable ? 'hidden print:block' : ''} text-[13px] text-gray-900 leading-relaxed whitespace-pre-wrap min-h-[16rem]`}>
            {content}
          </div>

          {/* Signature */}
          <div className="mt-20 flex justify-end">
            <div className="text-center">
              <div className="w-52 border-t border-gray-400 pt-1.5">
                <p className="text-xs text-gray-500">Signature et cachet</p>
              </div>
            </div>
          </div>
        </div>

        {/* Panneau favoris + suggestions — masqué à l'impression */}
        {modifiable && (
        <aside className="w-72 shrink-0 space-y-4 print:hidden">
          {rechercheMedicaments && <RechercheMedicament onInserer={insertLine} onFavori={addFavorite} />}
          {/* Les modèles du praticien. Ils AJOUTENT au texte plutôt que de
              l'écraser : on compose souvent une ordonnance de deux modèles, et
              perdre ce qu'on venait d'écrire serait pire que de retaper. */}
          {(modeles.length > 0 || modelesDisponibles) && (
            <div className="bg-white rounded-lg shadow-sm p-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-2">Mes modèles</h3>
              {modeles.length === 0 && (
                <p className="text-[11px] text-gray-400">
                  Aucun modèle pour l’instant. Les ordonnances que vous rédigez souvent —
                  après une extraction, en cas d’infection — s’écrivent une fois dans{' '}
                  <a href="/modeles" className="text-primary-600 hover:underline">Mes modèles</a>,
                  puis se déposent ici en un clic.
                </p>
              )}
              <div className="space-y-1.5">
                {modeles.map((m) => (
                  <button key={m.id} type="button"
                    onClick={() => setContent((c) => (c.trim() ? `${c.trimEnd()}\n${m.texte}` : m.texte))}
                    className="w-full text-left text-xs rounded-lg border border-gray-200 px-2.5 py-1.5 hover:bg-gray-50 hover:border-gray-300 transition">
                    <span className="block font-medium text-gray-800">{m.nom}</span>
                    {m.categorie && <span className="block text-[10px] text-gray-400">{m.categorie}</span>}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-gray-400 mt-2">
                Le texte est déposé ici : relisez et adaptez avant d’enregistrer.
              </p>
            </div>
          )}

          <div className="bg-white rounded-lg shadow-sm p-4">
            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5 mb-2">
              <Star className="h-4 w-4 text-amber-400" /> Mes favoris
            </h3>
            {favError && (
              <p role="alert" className="text-xs text-red-600 mb-2">{favError}</p>
            )}
            {favorites.length === 0 && (
              <p className="text-xs text-gray-400 mb-2">Enregistrez vos lignes habituelles : un clic les ajoutera à l&apos;ordonnance.</p>
            )}
            <div className="space-y-1.5 mb-3">
              {favorites.map((f) => (
                <div key={f} className="flex items-start gap-1 group">
                  <button
                    onClick={() => insertLine(f)}
                    className="flex-1 text-left text-xs text-gray-700 bg-gray-50 hover:bg-primary-50 hover:text-primary-700 rounded-lg px-2.5 py-1.5 border border-gray-100"
                    title="Ajouter à l'ordonnance"
                  >
                    {f}
                  </button>
                  <button
                    onClick={() => saveFavorites(favorites.filter((x) => x !== f))}
                    className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-500 mt-1.5"
                    title="Retirer des favoris"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                value={newFav}
                onChange={(e) => setNewFav(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') addFavorite(newFav) }}
                placeholder="Ex : Amoxicilline 1g — 2×/j, 7 j"
                className="flex-1 text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary-400"
              />
              <button onClick={() => addFavorite(newFav)} className="text-primary-500 hover:text-primary-700" title="Ajouter aux favoris">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {recentLines.length > 0 && (
            <div className="bg-white rounded-lg shadow-sm p-4">
              <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5 mb-2">
                <History className="h-4 w-4 text-primary-400" /> Récemment prescrites
              </h3>
              <div className="space-y-1.5">
                {recentLines.map((l) => (
                  <div key={l} className="flex items-start gap-1 group">
                    <button
                      onClick={() => insertLine(l)}
                      className="flex-1 text-left text-xs text-gray-600 hover:bg-primary-50 hover:text-primary-700 rounded-lg px-2.5 py-1.5 border border-transparent hover:border-primary-100"
                      title="Ajouter à l'ordonnance"
                    >
                      {l}
                    </button>
                    <button
                      onClick={() => addFavorite(l)}
                      className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-amber-400 mt-1.5"
                      title="Mettre en favori"
                    >
                      <Star className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
        )}
      </div>
    </div>
  )
}
