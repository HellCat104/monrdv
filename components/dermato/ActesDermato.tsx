'use client'

// LES ACTES DERMATOLOGIQUES — onglet du dossier.
//
// Un acte (cryothérapie, laser, injection…) entre dans le registre commun des
// actes du cabinet (`actes_patient`, v101 ; colonnes v116). On y note
// l'indication, la localisation (ou la lésion suivie), le compte rendu, les
// produits utilisés avec leur lot — qui sortent du stock —, le prix et le
// coût. Le paiement passe par l'encaissement du rendez-vous : on ajoute le
// prix de l'acte au montant dû, la secrétaire encaisse comme d'habitude.
//
// Un acte ne s'efface pas : il s'annule, avec un motif.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DemandeMotif from '@/components/shared/DemandeMotif'
import { tableAbsente, colonneAbsente } from '@/lib/migrations'
import { enteteMotif, type ChoixMotif, type TypeMotif } from '@/lib/motifs-dossier'
import { formatDateShort } from '@/lib/utils'
import { identifiantLesion, libelleZone, type LesionSuivie } from '@/lib/cartographie'
import {
  TYPES_ACTE, LIBELLES_CATEGORIE, COLONNES_ACTE_DERMATO, libelleType, categorieParDefaut,
  lireActeDermato, lireProduit, saisieVide, problemesActe, ligneActe, alertePeremption, phraseProduit,
  coutProduits, coutActe, statutPaiement, LIBELLES_PAIEMENT, nouveauMontantDu, lireMontant, messageErreurActe,
  type ActeDermato, type ProduitActe, type SaisieActeDermato, type TypeActe,
} from '@/lib/actes-dermato'
import { examenDepuisBiopsie } from '@/lib/examens-dermato'
import { Camera, FileText, Images, Package, Plus, Printer, Syringe, Wallet, X } from 'lucide-react'

export const champ = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-200'

const MOTIFS_ANNULATION_ACTE: ChoixMotif[] = [
  { cle: 'erronee', libelle: 'Saisi par erreur', aide: 'Doublon, mauvais patient…' },
  { cle: 'autre', libelle: 'Non réalisé', aide: 'Précisez ci-dessous.' },
]
const MOTIFS_RETRAIT_PRODUIT: ChoixMotif[] = [
  { cle: 'erronee', libelle: 'Saisi par erreur', aide: 'La quantité rentre en stock.' },
  { cle: 'autre', libelle: 'Autre', aide: 'Précisez ci-dessous.' },
]

export interface ConsultationCourte { id: string; date_consultation: string | null; motif: string | null }
export interface RendezVousCourt {
  id: string; date: string; time: string | null
  amount_due: number | null; amount_paid: number | null
  invoice_no: string | null; quote_id: string | null
  /** Ni annulé ni patient absent : un acte ne se rattache qu'à une visite qui a eu lieu. */
  actif: boolean
  motif: string | null; tarif: number | null
}
interface ArticleCourt { id: string; nom: string; unite: string; quantite: number; prix_achat: number | null; peremption: string | null; suivi_lots?: boolean }
interface LotCourt { id: string; numero: string; peremption: string | null; quantite: number; prix_achat: number | null }

/** Le motif tapé, sinon le libellé du choix (même règle que les lésions). */
export function motifOuLibelle(m: { motif: string; type: TypeMotif }, choix: ChoixMotif[]): string {
  return m.motif.trim() || (choix.find((c) => c.cle === m.type)?.libelle ?? '')
}

/** Ajoute le prix d'un acte au montant dû de son rendez-vous : l'horodatage
 *  d'abord (il ne se pose qu'une fois — deux clics ou deux écrans ne
 *  l'ajoutent pas deux fois), puis le rendez-vous par la route existante ; en
 *  cas d'échec, l'horodatage est rendu. */
export async function ajouterPrixAuRdv(
  supabase: ReturnType<typeof createClient>,
  a: Pick<ActeDermato, 'id' | 'prix'>,
  r: RendezVousCourt | null,
): Promise<{ ok: true; du: number } | { ok: false; erreur: string }> {
  if (!r) return { ok: false, erreur: 'Aucun rendez-vous rattaché à cet acte.' }
  if (r.invoice_no) return { ok: false, erreur: 'Ce rendez-vous est déjà facturé : le prix de l’acte ne peut plus s’y ajouter.' }
  if (r.quote_id) return { ok: false, erreur: 'Ce rendez-vous est réglé sur un devis : ajoutez l’acte au devis.' }
  // v120 : la base relit le rendez-vous sous verrou, additionne, pose la
  // marque — tout ou rien. Deux ajouts rapprochés ne s'écrasent plus.
  const rpc = await supabase.rpc('ajouter_acte_au_rdv', { p_acte: a.id })
  if (!rpc.error) return { ok: true, du: Number(rpc.data) }
  if (rpc.error.code !== '42883' && rpc.error.code !== 'PGRST202') {
    return { ok: false, erreur: rpc.error.message || 'Le rendez-vous n’a pas pu être mis à jour.' }
  }
  // Base sans la v120 : l'ancien chemin.
  const pose = await supabase.from('actes_patient').update({ ajoute_au_rdv_le: new Date().toISOString() })
    .eq('id', a.id).is('ajoute_au_rdv_le', null).select('ajoute_au_rdv_le')
  if (pose.error || !pose.data?.length) return { ok: false, erreur: 'Le prix de cet acte a déjà été ajouté au rendez-vous.' }
  const du = nouveauMontantDu(r.amount_due, r.tarif, a.prix)
  const res = await fetch(`/api/appointments/${r.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount_due: du }),
  }).catch(() => null)
  if (!res || !res.ok) {
    const j = res ? await res.json().catch(() => ({})) : {}
    await supabase.from('actes_patient').update({ ajoute_au_rdv_le: null }).eq('id', a.id)
    return { ok: false, erreur: (j as { error?: string }).error || 'Le rendez-vous n’a pas pu être mis à jour.' }
  }
  return { ok: true, du }
}

export const aujourdhui = () => new Date().toLocaleDateString('en-CA')
export const montant = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} DH`

export function lireRendezVous(r: Record<string, unknown>): RendezVousCourt {
  const ct = r.consultation_type as { name?: string; default_price?: number | string | null } | null
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return {
    id: String(r.id), date: String(r.date ?? ''), time: (r.time as string | null) ?? null,
    amount_due: n(r.amount_due), amount_paid: n(r.amount_paid),
    invoice_no: (r.invoice_no as string | null) ?? null, quote_id: (r.quote_id as string | null) ?? null,
    motif: ct?.name ?? null, tarif: n(ct?.default_price),
    actif: r.status !== 'cancelled' && r.attendance !== 'absent',
  }
}
export const COLONNES_RDV = 'id, date, time, status, attendance, amount_due, amount_paid, invoice_no, quote_id, consultation_type:consultation_types(name, default_price)'

export function libelleRdv(r: RendezVousCourt): string {
  return `${formatDateShort(r.date)}${r.time ? ' à ' + r.time.slice(0, 5) : ''}${r.motif ? ' — ' + r.motif : ''}`
}

/** Le formulaire d'un acte : création, modification, ou réalisation d'une
 *  séance de protocole (type et lésion imposés par le protocole). */
export function FormulaireActe({
  titre, initial, lesions, consultations, rendezVous, typeImpose = false, extra, extraPour, libelleAction, onEnregistrer, onFermer,
}: {
  titre: string
  initial: SaisieActeDermato
  lesions: LesionSuivie[]
  consultations: ConsultationCourte[]
  rendezVous: RendezVousCourt[]
  typeImpose?: boolean
  extra?: React.ReactNode
  /** Un complément qui dépend de la saisie (ex. : l'examen proposé pour une biopsie). */
  extraPour?: (s: SaisieActeDermato) => React.ReactNode
  libelleAction: string
  onEnregistrer: (s: SaisieActeDermato) => Promise<string | void>
  onFermer: () => void
}) {
  const [s, setS] = useState<SaisieActeDermato>(initial)
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const maj = (p: Partial<SaisieActeDermato>) => setS((x) => ({ ...x, ...p }))
  // Les rendez-vous annulés ou manqués ne sont pas proposés (sauf celui déjà
  // rattaché, pour ne pas le perdre en silence en modifiant l'acte).
  const rdvDuJour = rendezVous.filter((r) => r.date === s.date_acte && (r.actif || r.id === s.appointment_id))
  const lesionsActives = lesions.filter((l) => l.statut !== 'retiree' || l.id === s.lesion_id)

  async function valider() {
    const p = problemesActe(s)
    if (p.length) { setErreur(p.join(' ')); return }
    setEnvoi(true); setErreur('')
    const r = await onEnregistrer(s)
    setEnvoi(false)
    if (r) setErreur(r)
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-primary-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-gray-900">{titre}</p>
        <button type="button" onClick={onFermer} className="text-gray-400 hover:text-gray-600" aria-label="Fermer"><X className="h-4 w-4" /></button>
      </div>
      {!typeImpose && (
        <div>
          <p className="text-xs font-medium text-gray-600 mb-1">Type d’acte</p>
          <div className="flex flex-wrap gap-1.5">
            {TYPES_ACTE.map((t) => (
              <button key={t.valeur} type="button"
                onClick={() => maj({ type_acte: t.valeur, categorie_acte: categorieParDefaut(t.valeur), libelle: s.libelle || (t.valeur === 'autre' ? '' : t.libelle) })}
                className={`px-2.5 py-1 rounded-full text-xs border ${s.type_acte === t.valeur ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-700 border-gray-200 hover:border-primary-300'}`}>
                {t.libelle}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-gray-600">Intitulé
          <Input value={s.libelle} onChange={(e) => maj({ libelle: e.target.value })} maxLength={200} placeholder="Ex : Cryothérapie de verrues plantaires" />
        </label>
        <label className="block text-xs font-medium text-gray-600">Date
          <Input type="date" value={s.date_acte} onChange={(e) => maj({ date_acte: e.target.value, appointment_id: '' })} />
        </label>
        {!typeImpose && (
          <div className="text-xs font-medium text-gray-600">Catégorie
            <div className="flex gap-1.5 mt-1">
              {(['medical', 'esthetique'] as const).map((c) => (
                <button key={c} type="button" onClick={() => maj({ categorie_acte: c })}
                  className={`px-2.5 py-1 rounded-full text-xs border ${s.categorie_acte === c ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-700 border-gray-200'}`}>
                  {LIBELLES_CATEGORIE[c]}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="block text-xs font-medium text-gray-600">Indication
          <Input value={s.indication} onChange={(e) => maj({ indication: e.target.value })} maxLength={500} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Localisation
          <Input value={s.localisation} onChange={(e) => maj({ localisation: e.target.value })} maxLength={200} placeholder="Ex : face dorsale de la main droite" />
        </label>
        {!typeImpose && (
          <label className="block text-xs font-medium text-gray-600">Lésion suivie (facultatif)
            <select className={champ} value={s.lesion_id} onChange={(e) => maj({ lesion_id: e.target.value })}>
              <option value="">—</option>
              {lesionsActives.map((l) => <option key={l.id} value={l.id}>{identifiantLesion(l)} · {libelleZone(l.vue, l.zone)}{l.type ? ` · ${l.type}` : ''}</option>)}
            </select>
          </label>
        )}
        <label className="block text-xs font-medium text-gray-600">Rendez-vous (pour l’encaissement)
          <select className={champ} value={s.appointment_id} onChange={(e) => maj({ appointment_id: e.target.value })}>
            <option value="">{rdvDuJour.length ? '— Choisir —' : 'Aucun rendez-vous ce jour-là'}</option>
            {rdvDuJour.map((r) => <option key={r.id} value={r.id}>{libelleRdv(r)}</option>)}
          </select>
        </label>
        {consultations.length > 0 && (
          <label className="block text-xs font-medium text-gray-600">Consultation liée (facultatif)
            <select className={champ} value={s.consultation_id} onChange={(e) => maj({ consultation_id: e.target.value })}>
              <option value="">—</option>
              {consultations.map((c) => <option key={c.id} value={c.id}>{c.date_consultation ? formatDateShort(c.date_consultation) : 'Sans date'}{c.motif ? ` — ${c.motif}` : ''}</option>)}
            </select>
          </label>
        )}
        <label className="block text-xs font-medium text-gray-600">Prix facturé (DH)
          <Input inputMode="decimal" value={s.prix} onChange={(e) => maj({ prix: e.target.value })} placeholder="0" />
        </label>
        <label className="block text-xs font-medium text-gray-600">Autres frais (DH, facultatif)
          <Input inputMode="decimal" value={s.cout} onChange={(e) => maj({ cout: e.target.value })} placeholder="Machine, sous-traitance…" />
          <span className="block text-[11px] font-normal text-gray-400 mt-0.5">S’ajoutent au coût des produits du stock pour calculer la marge.</span>
        </label>
      </div>
      <label className="block text-xs font-medium text-gray-600">Description
        <textarea className={champ} rows={2} value={s.description} onChange={(e) => maj({ description: e.target.value })} maxLength={2000}
          placeholder="Technique, paramètres, nombre de lésions traitées…" />
      </label>
      <label className="block text-xs font-medium text-gray-600">Compte rendu
        <textarea className={champ} rows={4} value={s.compte_rendu} onChange={(e) => maj({ compte_rendu: e.target.value })} maxLength={8000}
          placeholder="Déroulement, tolérance, consignes données au patient…" />
      </label>
      {extra}
      {extraPour?.(s)}
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onFermer} disabled={envoi}>Annuler</Button>
        <Button type="button" onClick={valider} disabled={envoi}>{envoi ? 'Enregistrement…' : libelleAction}</Button>
      </div>
    </div>
  )
}

export default function ActesDermato({
  patientId, doctorId, onPhotos, retourIci,
}: {
  patientId: string
  doctorId: string
  /** Ouvre l'onglet Photos filtré sur un acte, ou le dépôt rattaché à l'acte. */
  onPhotos?: (acteId: string, action: 'voir' | 'photographier') => void
  retourIci: string
}) {
  const supabase = useMemo(() => createClient(), [])
  const [actes, setActes] = useState<ActeDermato[]>([])
  const [produits, setProduits] = useState<ProduitActe[]>([])
  const [lesions, setLesions] = useState<LesionSuivie[]>([])
  const [consultations, setConsultations] = useState<ConsultationCourte[]>([])
  const [rendezVous, setRendezVous] = useState<RendezVousCourt[]>([])
  const [articles, setArticles] = useState<ArticleCourt[]>([])
  const [photosParActe, setPhotosParActe] = useState<Record<string, number>>({})
  const [chargement, setChargement] = useState(true)
  const [manqueMigration, setManqueMigration] = useState(false)
  const [erreur, setErreur] = useState('')
  const [info, setInfo] = useState('')
  // Biopsie : l'examen d'anatomopathologie à suivre est proposé d'office
  // (case cochée, que le médecin peut décocher). Choix d'Asmaa, 8 déc. 2026.
  const [examenAnapath, setExamenAnapath] = useState(true)

  const [formulaire, setFormulaire] = useState<{ acte: ActeDermato | null } | null>(null)
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [filtreType, setFiltreType] = useState<TypeActe | ''>('')
  const [voirAnnules, setVoirAnnules] = useState(false)
  const [aAnnuler, setAAnnuler] = useState<ActeDermato | null>(null)
  const [produitARetirer, setProduitARetirer] = useState<ProduitActe | null>(null)

  const charger = useCallback(async () => {
    const [a, p, l, c, r, s, d] = await Promise.all([
      supabase.from('actes_patient').select(COLONNES_ACTE_DERMATO).eq('patient_id', patientId).not('type_acte', 'is', null)
        .order('date_acte', { ascending: false }).order('created_at', { ascending: false }).limit(300),
      supabase.from('acte_produits').select('*').eq('patient_id', patientId).order('created_at', { ascending: true }),
      supabase.from('lesions_cutanees').select('*').eq('patient_id', patientId).order('numero', { ascending: true }),
      supabase.from('consultations').select('id, date_consultation, motif').eq('patient_id', patientId)
        .order('date_consultation', { ascending: false }).limit(30),
      supabase.from('appointments').select(COLONNES_RDV).eq('patient_id', patientId).eq('doctor_id', doctorId)
        .order('date', { ascending: false }).order('time', { ascending: true }).limit(60),
      supabase.from('stock_articles').select('*').eq('doctor_id', doctorId).eq('actif', true).order('nom'),
      supabase.from('patient_documents').select('acte_id').eq('patient_id', patientId).not('acte_id', 'is', null).is('archive_le', null),
    ])
    if ((a.error && colonneAbsente(a.error.code)) || (p.error && tableAbsente(p.error.code))) {
      setManqueMigration(true)
    } else if (a.error || p.error) {
      setErreur('Les actes n’ont pas pu être chargés.')
    } else {
      setActes((a.data ?? []).map((x) => lireActeDermato(x as Record<string, unknown>)))
      setProduits((p.data ?? []).map((x) => lireProduit(x as Record<string, unknown>)))
    }
    setLesions((l.data ?? []) as LesionSuivie[])
    setConsultations((c.data ?? []) as ConsultationCourte[])
    setRendezVous((r.data ?? []).map((x) => lireRendezVous(x as Record<string, unknown>)))
    setArticles((s.data ?? []).map((x) => {
      const a = x as ArticleCourt
      return { id: a.id, nom: a.nom, unite: a.unite, quantite: Number(a.quantite), prix_achat: a.prix_achat === null ? null : Number(a.prix_achat), peremption: a.peremption, suivi_lots: !!a.suivi_lots }
    }))
    const n: Record<string, number> = {}
    for (const x of (d.data ?? []) as { acte_id: string }[]) n[x.acte_id] = (n[x.acte_id] ?? 0) + 1
    setPhotosParActe(n)
    setChargement(false)
  }, [supabase, patientId, doctorId])
  useEffect(() => { charger() }, [charger])

  const lesionDe = useCallback((id: string | null) => (id ? lesions.find((l) => l.id === id) ?? null : null), [lesions])
  const rdvDe = useCallback((id: string | null) => (id ? rendezVous.find((r) => r.id === id) ?? null : null), [rendezVous])
  const visibles = actes.filter((a) => (voirAnnules || a.statut !== 'annule') && (!filtreType || a.type_acte === filtreType))
  const nbAnnules = actes.filter((a) => a.statut === 'annule').length
  const typesPresents = TYPES_ACTE.filter((t) => actes.some((a) => a.type_acte === t.valeur))

  async function enregistrer(s: SaisieActeDermato, acte: ActeDermato | null): Promise<string | void> {
    const ligne = ligneActe(s, doctorId, patientId)
    if (acte) {
      const { doctor_id: _d, patient_id: _p, statut: _s, ...modif } = ligne
      const { data, error } = await supabase.from('actes_patient').update(modif).eq('id', acte.id).select(COLONNES_ACTE_DERMATO).single()
      if (error || !data) return messageErreurActe(error, 'L’acte n’a pas pu être enregistré.')
      setActes((x) => x.map((y) => (y.id === acte.id ? lireActeDermato(data as Record<string, unknown>) : y)))
    } else {
      const { data, error } = await supabase.from('actes_patient').insert(ligne).select(COLONNES_ACTE_DERMATO).single()
      if (error || !data) return messageErreurActe(error, 'L’acte n’a pas pu être enregistré.')
      const n = lireActeDermato(data as Record<string, unknown>)
      setActes((x) => [n, ...x])
      setOuvert(n.id)
      if (s.type_acte === 'biopsie' && examenAnapath) {
        const ex = await supabase.from('resultats').insert(examenDepuisBiopsie(n, doctorId, patientId))
        setInfo(!ex.error ? 'Biopsie enregistrée. L’examen d’anatomopathologie est à suivre dans l’onglet Examens.'
          : colonneAbsente(ex.error.code) ? 'Biopsie enregistrée. Le suivi des examens attend une mise à jour de la base (v117) : l’examen n’a pas été créé.'
          : 'Biopsie enregistrée, mais l’examen d’anatomopathologie n’a pas pu être créé : ajoutez-le depuis l’onglet Examens.')
      }
    }
    setFormulaire(null)
  }

  async function annuler(a: ActeDermato, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const motif = motifOuLibelle(m, MOTIFS_ANNULATION_ACTE)
    const { data, error } = await supabase.from('actes_patient')
      .update({ statut: 'annule', motif_annulation: motif })
      .eq('id', a.id).select(COLONNES_ACTE_DERMATO).single()
      .setHeader('x-monrdv-motif', enteteMotif({ motif, type: m.type }))
    if (error || !data) return messageErreurActe(error, 'L’acte n’a pas pu être annulé.')
    setActes((x) => x.map((y) => (y.id === a.id ? lireActeDermato(data as Record<string, unknown>) : y)))
    setAAnnuler(null)
    setInfo('Acte annulé. S’il réalisait une séance de protocole, la séance redevient « prévue ».')
  }

  async function retirerProduit(p: ProduitActe, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const { data, error } = await supabase.rpc('acte_retirer_produit', { p_ligne: p.id, p_motif: motifOuLibelle(m, MOTIFS_RETRAIT_PRODUIT) })
    if (error || !data) return 'Le produit n’a pas pu être retiré.'
    setProduits((x) => x.map((y) => (y.id === p.id ? lireProduit(data as Record<string, unknown>) : y)))
    setProduitARetirer(null)
    if (p.sortie_stock) charger()
  }

  async function ajouterAuRdv(a: ActeDermato): Promise<void> {
    setErreur(''); setInfo('')
    const r = await ajouterPrixAuRdv(supabase, a, rdvDe(a.appointment_id))
    if (r.ok) setInfo(`Montant du rendez-vous porté à ${montant(r.du)}. La secrétaire l’encaisse comme d’habitude.`)
    else setErreur(r.erreur)
    charger()
  }

  if (chargement) return <p className="text-sm text-gray-500 p-4">Chargement des actes…</p>
  if (manqueMigration) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
        Les actes dermatologiques attendent une mise à jour de la base (v116). Rien d’autre n’est touché.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-gray-900 flex items-center gap-2"><Syringe className="h-4 w-4 text-primary-600" /> Actes</p>
          <Button type="button" size="sm" onClick={() => { setFormulaire({ acte: null }); setInfo(''); setExamenAnapath(true) }}><Plus className="h-4 w-4 mr-1" /> Nouvel acte</Button>
        </div>
        {(typesPresents.length > 1 || nbAnnules > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {typesPresents.length > 1 && (
              <>
                <button type="button" onClick={() => setFiltreType('')} className={`px-2.5 py-1 rounded-full text-xs border ${!filtreType ? 'bg-gray-800 text-white border-transparent' : 'bg-white text-gray-600 border-gray-200'}`}>Tous</button>
                {typesPresents.map((t) => (
                  <button key={t.valeur} type="button" onClick={() => setFiltreType(t.valeur)}
                    className={`px-2.5 py-1 rounded-full text-xs border ${filtreType === t.valeur ? 'bg-gray-800 text-white border-transparent' : 'bg-white text-gray-600 border-gray-200'}`}>{t.libelle}</button>
                ))}
              </>
            )}
            {nbAnnules > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-gray-500 ml-auto">
                <input type="checkbox" checked={voirAnnules} onChange={(e) => setVoirAnnules(e.target.checked)} /> Afficher les actes annulés ({nbAnnules})
              </label>
            )}
          </div>
        )}
      </div>

      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      {info && <p className="text-sm text-green-700">{info}</p>}

      {formulaire && (
        <FormulaireActe
          key={formulaire.acte?.id ?? 'nouveau'}
          titre={formulaire.acte ? 'Modifier l’acte' : 'Nouvel acte'}
          initial={formulaire.acte ? {
            type_acte: formulaire.acte.type_acte, categorie_acte: formulaire.acte.categorie_acte ?? 'medical',
            libelle: formulaire.acte.libelle, date_acte: formulaire.acte.date_acte,
            indication: formulaire.acte.indication ?? '', localisation: formulaire.acte.localisation ?? '',
            lesion_id: formulaire.acte.lesion_id ?? '', consultation_id: formulaire.acte.consultation_id ?? '',
            appointment_id: formulaire.acte.appointment_id ?? '', description: formulaire.acte.description ?? '',
            compte_rendu: formulaire.acte.compte_rendu ?? '', prix: formulaire.acte.prix ? String(formulaire.acte.prix) : '',
            cout: formulaire.acte.cout !== null ? String(formulaire.acte.cout) : '',
          } : { ...saisieVide(aujourdhui()), appointment_id: rendezVous.find((r) => r.date === aujourdhui() && r.actif)?.id ?? '' }}
          lesions={lesions} consultations={consultations} rendezVous={rendezVous}
          libelleAction="Enregistrer l’acte"
          extraPour={formulaire.acte ? undefined : (s) => s.type_acte === 'biopsie' && (
            <label className="flex items-start gap-2 rounded-xl bg-primary-50/60 border border-primary-100 p-2.5 text-sm text-gray-800">
              <input type="checkbox" className="mt-0.5" checked={examenAnapath} onChange={(e) => setExamenAnapath(e.target.checked)} />
              <span>Créer l’examen d’anatomopathologie à suivre<span className="block text-xs text-gray-500">Prescrit et prélevé à la date de l’acte, rattaché à la lésion. Vous le suivrez dans l’onglet Examens jusqu’à la lecture du résultat.</span></span>
            </label>
          )}
          onEnregistrer={(s) => enregistrer(s, formulaire.acte)}
          onFermer={() => setFormulaire(null)}
        />
      )}

      {visibles.length === 0 && !formulaire && (
        <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-4">
          Aucun acte enregistré. Un acte réalisé dans le cadre d’un protocole s’enregistre depuis l’onglet Protocoles, en réalisant la séance.
        </p>
      )}

      {visibles.map((a) => {
        const l = lesionDe(a.lesion_id)
        const r = rdvDe(a.appointment_id)
        const ps = produits.filter((p) => p.acte_id === a.id)
        const pa = statutPaiement(a, r)
        const cp = coutProduits(ps, Object.fromEntries(articles.map((x) => [x.id, x.prix_achat])))
        const nbPhotos = photosParActe[a.id] ?? 0
        const deplie = ouvert === a.id
        return (
          <div key={a.id} className={`bg-white rounded-2xl border p-4 space-y-2 ${a.statut === 'annule' ? 'border-gray-100 opacity-60' : 'border-gray-100'}`}>
            <button type="button" className="w-full text-left" onClick={() => setOuvert(deplie ? null : a.id)}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-gray-500">{formatDateShort(a.date_acte)}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-primary-50 text-primary-700">{libelleType(a.type_acte)}</span>
                {a.categorie_acte === 'esthetique' && <span className="text-xs px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">Esthétique</span>}
                {a.statut === 'annule' && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">Annulé</span>}
                <span className="ml-auto text-sm font-semibold text-gray-800">{a.prix > 0 ? montant(a.prix) : ''}</span>
              </div>
              <p className="font-medium text-gray-900 mt-1">{a.libelle}</p>
              <p className="text-xs text-gray-500">
                {[a.localisation, l ? `${identifiantLesion(l)} · ${libelleZone(l.vue, l.zone)}` : null].filter(Boolean).join(' — ')}
                {ps.filter((p) => !p.retire_le).length > 0 && ` · ${ps.filter((p) => !p.retire_le).length} produit${ps.filter((p) => !p.retire_le).length > 1 ? 's' : ''}`}
                {nbPhotos > 0 && ` · ${nbPhotos} photo${nbPhotos > 1 ? 's' : ''}`}
              </p>
            </button>

            {deplie && (
              <div className="space-y-3 pt-2 border-t border-gray-100">
                {a.statut === 'annule' && <p className="text-sm text-gray-600">Annulé : {a.motif_annulation}</p>}
                {a.indication && <p className="text-sm"><span className="text-gray-500">Indication : </span>{a.indication}</p>}
                {a.description && <p className="text-sm whitespace-pre-wrap"><span className="text-gray-500">Description : </span>{a.description}</p>}
                {a.compte_rendu && <p className="text-sm whitespace-pre-wrap"><span className="text-gray-500">Compte rendu : </span>{a.compte_rendu}</p>}

                <ProduitsActe
                  acte={a} produits={ps} articles={articles}
                  onAjoute={(p) => { setProduits((x) => [...x, p]); if (p.sortie_stock) charger() }}
                  onRetirer={(p) => setProduitARetirer(p)}
                />

                <div className="rounded-xl bg-gray-50 p-3 text-sm space-y-1.5">
                  <p className="font-medium text-gray-800 flex items-center gap-1.5"><Wallet className="h-4 w-4" /> Paiement</p>
                  <p className="text-gray-700">
                    {r ? <>Rendez-vous du {libelleRdv(r)} · {LIBELLES_PAIEMENT[pa]}{r.amount_due !== null && <> · dû {montant(r.amount_due)}, payé {montant(r.amount_paid ?? 0)}</>}</> : 'Aucun rendez-vous rattaché : l’acte n’est pas à encaisser par la caisse.'}
                  </p>
                  {(() => {
                    const c = coutActe(a.prix, cp, a.cout)
                    if (!c) return null
                    return (
                      <p className="text-xs text-gray-500">
                        Coût : {[c.produits !== null ? `produits ${montant(c.produits)}` : null, c.autres !== null ? `autres frais ${montant(c.autres)}` : null].filter(Boolean).join(' + ')}
                        {c.produits !== null && c.autres !== null && <> = {montant(c.total)}</>} · marge {montant(c.marge)}.
                        {c.produits === null && <> Produits du stock sans prix d’achat connu : non comptés.</>}
                      </p>
                    )
                  })()}
                  {a.statut !== 'annule' && r && pa === 'non_ajoute' && (
                    <Button type="button" size="sm" variant="outline" onClick={() => ajouterAuRdv(a)}>
                      Ajouter {montant(a.prix)} au montant du rendez-vous
                    </Button>
                  )}
                  {a.ajoute_au_rdv_le && <p className="text-xs text-gray-500">Prix ajouté au rendez-vous le {formatDateShort(a.ajoute_au_rdv_le.slice(0, 10))}.</p>}
                </div>

                <div className="flex flex-wrap gap-2">
                  {onPhotos && a.statut !== 'annule' && (
                    <Button type="button" size="sm" variant="outline" onClick={() => onPhotos(a.id, 'photographier')}><Camera className="h-3.5 w-3.5 mr-1" /> Photographier</Button>
                  )}
                  {onPhotos && nbPhotos > 0 && (
                    <Button type="button" size="sm" variant="outline" onClick={() => onPhotos(a.id, 'voir')}><Images className="h-3.5 w-3.5 mr-1" /> {nbPhotos} photo{nbPhotos > 1 ? 's' : ''}</Button>
                  )}
                  <a href={`/dermato/acte/cr/${a.id}?back=${encodeURIComponent(retourIci)}`}
                    className="inline-flex items-center h-9 px-3 rounded-md border border-input text-sm hover:bg-accent">
                    <Printer className="h-3.5 w-3.5 mr-1" /> Compte rendu
                  </a>
                  {a.statut !== 'annule' && (
                    <>
                      <Button type="button" size="sm" variant="outline" onClick={() => setFormulaire({ acte: a })}><FileText className="h-3.5 w-3.5 mr-1" /> Modifier</Button>
                      <Button type="button" size="sm" variant="ghost" className="text-red-600" onClick={() => setAAnnuler(a)}>Annuler l’acte</Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}

      <DemandeMotif
        ouvert={!!aAnnuler}
        titre="Annuler cet acte"
        explication={<>L’acte reste au dossier, barré, avec votre motif. Les produits notés ne rentrent pas en stock d’eux-mêmes : retirez-les un à un si besoin. S’il réalisait une séance de protocole, la séance redevient « prévue ».</>}
        choix={MOTIFS_ANNULATION_ACTE}
        libelleAction="Annuler l’acte"
        danger
        onValider={(m) => annuler(aAnnuler!, m)}
        onFermer={() => setAAnnuler(null)}
      />
      <DemandeMotif
        ouvert={!!produitARetirer}
        titre="Retirer ce produit de l’acte"
        explication={<>La ligne reste visible, barrée. {produitARetirer?.sortie_stock ? 'La quantité rentre en stock.' : ''}</>}
        choix={MOTIFS_RETRAIT_PRODUIT}
        libelleAction="Retirer"
        onValider={(m) => retirerProduit(produitARetirer!, m)}
        onFermer={() => setProduitARetirer(null)}
      />
    </div>
  )
}

/** Les produits utilisés pendant un acte : tirés du stock (ils en sortent) ou
 *  notés librement. Lot et péremption pour la traçabilité. */
function ProduitsActe({ acte, produits, articles, onAjoute, onRetirer }: {
  acte: ActeDermato
  produits: ProduitActe[]
  articles: ArticleCourt[]
  onAjoute: (p: ProduitActe) => void
  onRetirer: (p: ProduitActe) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [ouvert, setOuvert] = useState(false)
  const [articleId, setArticleId] = useState('')
  const [nom, setNom] = useState('')
  const [lot, setLot] = useState('')
  const [peremption, setPeremption] = useState('')
  const [quantite, setQuantite] = useState('1')
  const [unite, setUnite] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const article = articles.find((x) => x.id === articleId) ?? null
  // Article suivi par lots (v118) : le lot vient du stock, pas d'une saisie.
  const parLots = !!article?.suivi_lots
  const [lots, setLots] = useState<LotCourt[]>([])
  // Tant que les lots arrivent, on ne dit pas « aucun lot » : on le dirait à tort.
  const [lotsEtat, setLotsEtat] = useState<'chargement' | 'pret' | 'erreur'>('pret')
  const [lotStock, setLotStock] = useState('')
  // Stock insuffisant : la sortie attend une confirmation motivée.
  const [insuffisant, setInsuffisant] = useState<string | null>(null)
  const [exception, setException] = useState('')
  const lotChoisi = lots.find((l) => l.id === lotStock) ?? null
  const alerte = alertePeremption((parLots ? lotChoisi?.peremption ?? lots[0]?.peremption : peremption) || null, acte.date_acte)
  const qte = lireMontant(quantite)
  const apres = article && qte && !Number.isNaN(qte) ? article.quantite - qte : null

  useEffect(() => {
    setLotStock(''); setLots([])
    if (!articleId || !parLots) { setLotsEtat('pret'); return }
    setLotsEtat('chargement')
    let annule = false
    supabase.from('stock_lots').select('id, numero, peremption, quantite, prix_achat')
      .eq('article_id', articleId).gt('quantite', 0)
      .order('peremption', { ascending: true, nullsFirst: false }).order('recu_le', { ascending: true })
      .then(({ data, error }) => {
        if (annule) return
        setLotsEtat(error ? 'erreur' : 'pret')
        setLots(((data ?? []) as LotCourt[]).map((l) => ({ ...l, quantite: Number(l.quantite), prix_achat: l.prix_achat === null ? null : Number(l.prix_achat) })))
      })
    return () => { annule = true }
  }, [articleId, parLots, supabase])

  function reinitialiser() {
    setArticleId(''); setNom(''); setLot(''); setPeremption(''); setQuantite('1'); setUnite(''); setErreur('')
    setLotStock(''); setInsuffisant(null); setException('')
  }

  async function ajouter(motifException?: string) {
    if (!articleId && !nom.trim()) { setErreur('Choisissez un article du stock ou nommez le produit.'); return }
    if (qte === null || Number.isNaN(qte) || qte <= 0) { setErreur('Quantité invalide.'); return }
    setEnvoi(true); setErreur('')
    // Les paramètres de la v118 ne partent que s'ils servent : sans la
    // migration, l'ajout d'un produit reste celui de la v116.
    const { data, error } = await supabase.rpc('acte_ajouter_produit', {
      p_acte: acte.id, p_article: articleId || null, p_nom: nom.trim() || null,
      p_lot: parLots ? null : lot.trim() || null,
      p_peremption: parLots ? null : peremption || null, p_quantite: qte, p_unite: unite.trim() || null,
      ...(parLots && lotStock ? { p_stock_lot: lotStock } : {}),
      ...(motifException ? { p_exception: motifException } : {}),
    })
    setEnvoi(false)
    if (error?.code === 'MRSTK') { setInsuffisant(error.message); return }
    if (error?.code === 'MRLOT') { setErreur(error.message); return }
    if (error || !data) { setErreur('Le produit n’a pas pu être ajouté.'); return }
    onAjoute(lireProduit(data as Record<string, unknown>))
    reinitialiser(); setOuvert(false)
  }

  return (
    <div className="rounded-xl border border-gray-100 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-800 flex items-center gap-1.5"><Package className="h-4 w-4" /> Produits utilisés</p>
        {acte.statut !== 'annule' && !ouvert && (
          <Button type="button" size="sm" variant="outline" onClick={() => setOuvert(true)}><Plus className="h-3.5 w-3.5 mr-1" /> Ajouter</Button>
        )}
      </div>
      {produits.length === 0 && !ouvert && <p className="text-xs text-gray-500">Aucun produit noté.</p>}
      <ul className="space-y-1">
        {produits.map((p) => {
          const al = alertePeremption(p.peremption, acte.date_acte)
          return (
            <li key={p.id} className={`text-sm flex items-start gap-2 ${p.retire_le ? 'line-through text-gray-400' : 'text-gray-800'}`}>
              <span className="flex-1">
                {phraseProduit(p)}
                {p.sortie_stock && !p.retire_le && <span className="ml-1 text-xs text-gray-500">(sorti du stock)</span>}
                {al === 'perime' && !p.retire_le && <span className="ml-1 text-xs text-red-600 no-underline">périmé à la date de l’acte</span>}
                {p.retire_le && <span className="block text-xs no-underline">Retiré : {p.motif_retrait}</span>}
              </span>
              {!p.retire_le && acte.statut !== 'annule' && (
                <button type="button" onClick={() => onRetirer(p)} className="text-xs text-gray-500 hover:text-red-600">Retirer</button>
              )}
            </li>
          )
        })}
      </ul>
      {ouvert && (
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-gray-600">Article du stock
              <select className={champ} value={articleId} onChange={(e) => {
                setArticleId(e.target.value)
                const a = articles.find((x) => x.id === e.target.value)
                if (a) { setUnite(a.unite); if (a.peremption && !peremption) setPeremption(a.peremption) }
              }}>
                <option value="">— Hors stock (nom libre) —</option>
                {articles.map((a) => <option key={a.id} value={a.id}>{a.nom} ({String(a.quantite).replace('.', ',')} {a.unite})</option>)}
              </select>
            </label>
            {!articleId && (
              <label className="block text-xs font-medium text-gray-600">Produit
                <Input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} />
              </label>
            )}
            {parLots ? (
              <label className="block text-xs font-medium text-gray-600 sm:col-span-2">Lot du stock
                <select className={champ} value={lotStock} onChange={(e) => setLotStock(e.target.value)}>
                  <option value="">
                    {lotsEtat === 'chargement' ? 'Chargement des lots…'
                      : lotsEtat === 'erreur' ? 'Lots indisponibles — réessayez'
                      : lots.length > 0
                      ? `Automatique — le plus proche de la péremption (lot ${lots[0].numero}${lots[0].peremption ? `, pér. ${formatDateShort(lots[0].peremption)}` : ''})`
                      : 'Aucun lot en stock'}
                  </option>
                  {lots.map((l) => (
                    <option key={l.id} value={l.id}>Lot {l.numero}{l.peremption ? ` — pér. ${formatDateShort(l.peremption)}` : ''} — reste {String(l.quantite).replace('.', ',')}</option>
                  ))}
                </select>
                <span className="block text-[11px] font-normal text-gray-400 mt-0.5">Le n° de lot, la péremption et le prix d’achat sont repris du stock.</span>
              </label>
            ) : (
              <>
                <label className="block text-xs font-medium text-gray-600">N° de lot
                  <Input value={lot} onChange={(e) => setLot(e.target.value)} maxLength={60} />
                </label>
                <label className="block text-xs font-medium text-gray-600">Péremption
                  <Input type="date" value={peremption} onChange={(e) => setPeremption(e.target.value)} />
                </label>
              </>
            )}
            <label className="block text-xs font-medium text-gray-600">Quantité
              <Input inputMode="decimal" value={quantite} onChange={(e) => setQuantite(e.target.value)} />
            </label>
            <label className="block text-xs font-medium text-gray-600">Unité
              <Input value={unite} onChange={(e) => setUnite(e.target.value)} maxLength={30} placeholder="ml, seringue, flacon…" />
            </label>
          </div>
          {alerte === 'perime' && <p className="text-xs text-red-600">Attention : ce lot est périmé à la date de l’acte. Il sera tracé tel quel.</p>}
          {alerte === 'proche' && <p className="text-xs text-amber-700">Ce lot périme dans moins de 30 jours.</p>}
          {article && <p className="text-xs text-gray-500">La quantité sort du stock : {String(article.quantite).replace('.', ',')} → {apres !== null ? String(apres).replace('.', ',') : '…'} {article.unite}{apres !== null && apres < 0 ? ' (stock insuffisant : il faudra confirmer avec un motif)' : ''}.</p>}
          {erreur && <p className="text-xs text-red-600">{erreur}</p>}
          {insuffisant ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 space-y-2">
              <p className="text-xs text-red-800">
                <span className="font-semibold">{insuffisant}</span> Si le produit a bien été utilisé, confirmez avec un motif :
                la sortie sera enregistrée et marquée « exception » dans l’historique du stock, avec votre nom.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Input value={exception} onChange={(e) => setException(e.target.value)} maxLength={300} className="flex-1 min-w-[12rem] bg-white"
                  placeholder="Motif (livraison non saisie, comptage à refaire…)" />
                <Button type="button" size="sm" variant="outline" onClick={() => { setInsuffisant(null); setException('') }} disabled={envoi}>Annuler</Button>
                <Button type="button" size="sm" className="bg-red-600 hover:bg-red-700" disabled={envoi || exception.trim().length < 3}
                  onClick={() => ajouter(exception.trim())}>{envoi ? '…' : 'Confirmer la sortie'}</Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => { reinitialiser(); setOuvert(false) }} disabled={envoi}>Annuler</Button>
              <Button type="button" size="sm" onClick={() => ajouter()} disabled={envoi || lotsEtat === 'chargement'}>{envoi ? '…' : 'Ajouter le produit'}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
