'use client'

// LES PROTOCOLES — une série de séances (ex. 4 séances de laser toutes les
// 4 semaines). Module à part des forfaits de séances (session_packages), qui
// restent ce qu'ils sont : ici on suit le soin, pas seulement le paiement.
//
// Une séance se RÉALISE en enregistrant son acte (onglet Actes) : l'acte et la
// séance s'écrivent ensemble côté base (realiser_seance), et une seconde
// tentative depuis un autre écran échoue proprement. Annuler l'acte rend la
// séance « prévue ». Le protocole passe « terminé » tout seul quand plus rien
// n'est prévu ; « arrêté » demande un motif.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import DemandeMotif from '@/components/shared/DemandeMotif'
import { tableAbsente } from '@/lib/migrations'
import { enteteMotif, type ChoixMotif, type TypeMotif } from '@/lib/motifs-dossier'
import { formatDateShort } from '@/lib/utils'
import { identifiantLesion, libelleZone, type LesionSuivie } from '@/lib/cartographie'
import {
  TYPES_ACTE, LIBELLES_CATEGORIE, COLONNES_ACTE_DERMATO, categorieParDefaut, libelleType, lireActeDermato,
  lireProtocole, lireSeance, etatProtocole, dateSeanceSuivante, problemesProtocole, libelleFrequence, datesSeances,
  lireMontant, messageErreurActe, statutPaiement, LIBELLES_PAIEMENT, saisieVide,
  LIBELLES_STATUT_PROTOCOLE, LIBELLES_STATUT_SEANCE,
  type ActeDermato, type Protocole, type Seance, type SaisieActeDermato, type TypeActe, type CategorieActe,
} from '@/lib/actes-dermato'
import {
  FormulaireActe, champ, lireRendezVous, COLONNES_RDV, libelleRdv, motifOuLibelle, ajouterPrixAuRdv, montant, aujourdhui,
  type ConsultationCourte, type RendezVousCourt,
} from './ActesDermato'
import { posableAuCabinet } from '@/lib/motifs-dentaires'
import { etatAgendaSeance, aProgrammer, libelleHeure, LIBELLES_ETAT_AGENDA, type RdvSeance } from '@/lib/seances-agenda'
import ProgrammerSeances, { type MotifCourt, type PosteCourt, type SeanceAProgrammer } from './ProgrammerSeances'
import { CalendarCheck, CalendarClock, CalendarPlus, ListOrdered, Plus, Repeat, X } from 'lucide-react'

const MOTIFS_ANNULATION_SEANCE: ChoixMotif[] = [
  { cle: 'autre', libelle: 'Patient absent ou report', aide: 'Précisez ci-dessous si besoin.' },
  { cle: 'erronee', libelle: 'Séance en trop', aide: 'Prévue par erreur.' },
]
const MOTIFS_ARRET: ChoixMotif[] = [
  { cle: 'autre', libelle: 'Décision médicale', aide: 'Intolérance, résultat atteint, autre traitement…' },
  { cle: 'obsolete', libelle: 'Abandon du patient', aide: 'Le patient ne poursuit pas.' },
]

const couleurStatut: Record<Protocole['statut'], string> = {
  en_cours: 'bg-blue-50 text-blue-700', termine: 'bg-green-50 text-green-700', arrete: 'bg-gray-100 text-gray-600',
}

type SaisieProtocole = {
  intitule: string; type_acte: TypeActe | ''; categorie_acte: CategorieActe; indication: string; localisation: string
  lesion_id: string; nombre: string; frequence_jours: string; date_debut: string; prix_convenu: string; observations: string
}

export default function ProtocolesDermato({ patientId, doctorId }: { patientId: string; doctorId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const [protocoles, setProtocoles] = useState<Protocole[]>([])
  const [seances, setSeances] = useState<Seance[]>([])
  const [actes, setActes] = useState<Record<string, ActeDermato>>({})
  const [lesions, setLesions] = useState<LesionSuivie[]>([])
  const [consultations, setConsultations] = useState<ConsultationCourte[]>([])
  const [rendezVous, setRendezVous] = useState<RendezVousCourt[]>([])
  const [chargement, setChargement] = useState(true)
  const [manqueMigration, setManqueMigration] = useState(false)
  const [erreur, setErreur] = useState('')
  const [info, setInfo] = useState('')
  // Une partie des rendez-vous n'a pas pu être prise : ni une réussite, ni une erreur.
  const [avertissement, setAvertissement] = useState('')
  const [vue, setVue] = useState<'synthese' | 'chronologie'>('synthese')
  const [creation, setCreation] = useState(false)
  const [aRealiser, setARealiser] = useState<Seance | null>(null)
  const [aAnnuler, setAAnnuler] = useState<Seance | null>(null)
  const [aArreter, setAArreter] = useState<Protocole | null>(null)
  const [reprogrammer, setReprogrammer] = useState<{ id: string; date: string } | null>(null)
  const [edition, setEdition] = useState<{ id: string; prix: string; observations: string } | null>(null)
  // Phase 9 : le rendez-vous de chaque séance (v119), et la prise de rendez-vous.
  const [rdvSeances, setRdvSeances] = useState<Record<string, RdvSeance>>({})
  const [motifs, setMotifs] = useState<MotifCourt[]>([])
  const [postes, setPostes] = useState<PosteCourt[]>([])
  const [programmer, setProgrammer] = useState<{ protocole: string; ancre: string; initiales: string[] } | null>(null)

  const charger = useCallback(async () => {
    const [p, s, l, c, r] = await Promise.all([
      supabase.from('protocoles_dermato').select('*').eq('patient_id', patientId).order('date_debut', { ascending: false }),
      supabase.from('seances_protocole').select('*').eq('patient_id', patientId).order('numero', { ascending: true }),
      supabase.from('lesions_cutanees').select('*').eq('patient_id', patientId).order('numero', { ascending: true }),
      supabase.from('consultations').select('id, date_consultation, motif').eq('patient_id', patientId)
        .order('date_consultation', { ascending: false }).limit(30),
      supabase.from('appointments').select(COLONNES_RDV).eq('patient_id', patientId).eq('doctor_id', doctorId)
        .order('date', { ascending: false }).order('time', { ascending: true }).limit(60),
    ])
    if ((p.error && tableAbsente(p.error.code)) || (s.error && tableAbsente(s.error.code))) {
      setManqueMigration(true); setChargement(false); return
    }
    if (p.error || s.error) setErreur('Les protocoles n’ont pas pu être chargés.')
    const ss = (s.data ?? []).map((x) => lireSeance(x as Record<string, unknown>))
    setProtocoles((p.data ?? []).map((x) => lireProtocole(x as Record<string, unknown>)))
    setSeances(ss)
    setLesions((l.data ?? []) as LesionSuivie[])
    setConsultations((c.data ?? []) as ConsultationCourte[])
    setRendezVous((r.data ?? []).map((x) => lireRendezVous(x as Record<string, unknown>)))
    // Les rendez-vous des séances : statut et présence disent si la séance
    // est encore retenue (annulé ou patient absent : non).
    const idsRdv = ss.map((x) => x.appointment_id).filter((x): x is string => !!x)
    const [rs, mt, po] = await Promise.all([
      idsRdv.length
        ? supabase.from('appointments').select('id, date, time, status, attendance').in('id', idsRdv).eq('doctor_id', doctorId)
        : Promise.resolve({ data: [] as RdvSeance[] }),
      supabase.from('consultation_types').select('id, name, duration_minutes, rdv, acte').eq('doctor_id', doctorId).eq('active', true)
        .order('created_at', { ascending: true }).order('name', { ascending: true }),
      supabase.from('cabinet_postes').select('id, nom').eq('doctor_id', doctorId).eq('actif', true).order('ordre', { ascending: true }),
    ])
    setRdvSeances(Object.fromEntries(((rs.data ?? []) as RdvSeance[]).map((r) => [r.id, r])))
    setMotifs(((mt.data ?? []) as (MotifCourt & { rdv?: boolean | null; acte?: boolean | null })[]).filter(posableAuCabinet)
      .map((m) => ({ id: m.id, name: m.name, duration_minutes: m.duration_minutes })))
    setPostes((po.data ?? []) as PosteCourt[])
    const ids = ss.map((x) => x.acte_id).filter((x): x is string => !!x)
    if (ids.length) {
      const a = await supabase.from('actes_patient').select(COLONNES_ACTE_DERMATO).in('id', ids)
      setActes(Object.fromEntries((a.data ?? []).map((x) => { const y = lireActeDermato(x as Record<string, unknown>); return [y.id, y] })))
    } else setActes({})
    setChargement(false)
  }, [supabase, patientId, doctorId])
  useEffect(() => { charger() }, [charger])

  const jour = aujourdhui()
  const lesionDe = (id: string | null) => (id ? lesions.find((x) => x.id === id) ?? null : null)
  const rdvDe = (id: string | null) => (id ? rendezVous.find((x) => x.id === id) ?? null : null)
  const seancesDe = (id: string) => seances.filter((x) => x.protocole_id === id).sort((a, b) => a.numero - b.numero)
  const protocoleDe = (id: string) => protocoles.find((x) => x.id === id) ?? null

  function signaler(e: { code?: string; message?: string } | null, defaut: string) {
    setErreur(messageErreurActe(e, defaut))
    if (e?.code === '40001' || e?.code === '23505' || e?.code === 'PGRST116') charger()
  }

  // ── Écritures ──────────────────────────────────────────────────────────
  async function creer(x: SaisieProtocole): Promise<string | void> {
    const { data, error } = await supabase.rpc('creer_protocole_dermato', {
      p_patient: patientId, p_nombre: Number(x.nombre),
      p_protocole: {
        intitule: x.intitule.trim(), type_acte: x.type_acte, categorie_acte: x.categorie_acte,
        indication: x.indication, localisation: x.localisation, lesion_id: x.lesion_id,
        frequence_jours: Number(x.frequence_jours), date_debut: x.date_debut,
        prix_convenu: lireMontant(x.prix_convenu) === null ? '' : String(lireMontant(x.prix_convenu)),
        observations: x.observations,
      },
    })
    if (error || !data) return messageErreurActe(error, 'Le protocole n’a pas pu être créé.')
    setCreation(false)
    setInfo('Protocole créé avec ses séances. Prenez les rendez-vous maintenant ci-dessous, ou plus tard (la secrétaire les voit dans sa salle d’attente).')
    await charger()
    // Proposer d'emblée de prendre tous les rendez-vous du protocole.
    const id = (data as { id?: string }).id
    const { data: nouvelles } = await supabase.from('seances_protocole').select('id, numero').eq('protocole_id', id ?? '').order('numero')
    if (id && nouvelles?.length) setProgrammer({ protocole: id, ancre: nouvelles[0].id, initiales: nouvelles.map((x) => x.id) })
  }

  async function realiser(se: Seance, s: SaisieActeDermato, observation: string): Promise<string | void> {
    const { data, error } = await supabase.rpc('realiser_seance', {
      p_seance: se.id, p_observation: observation.trim() || null,
      p_acte: {
        libelle: s.libelle, date_acte: s.date_acte, appointment_id: s.appointment_id, consultation_id: s.consultation_id,
        indication: s.indication, localisation: s.localisation, description: s.description, compte_rendu: s.compte_rendu,
        prix: lireMontant(s.prix) === null ? '' : String(lireMontant(s.prix)),
        cout: lireMontant(s.cout) === null ? '' : String(lireMontant(s.cout)),
      },
    })
    if (error || !data) {
      if (error?.code === '40001') { setARealiser(null); signaler(error, '') ; return }
      return messageErreurActe(error, 'La séance n’a pas pu être enregistrée.')
    }
    setARealiser(null)
    const a = lireActeDermato(data as Record<string, unknown>)
    setInfo(a.appointment_id && a.prix > 0
      ? 'Séance réalisée. Pensez à ajouter son prix au rendez-vous (bouton ci-dessous) pour que la secrétaire l’encaisse.'
      : 'Séance réalisée. L’acte figure aussi dans l’onglet Actes (produits utilisés, photos, compte rendu).')
    await charger()
  }

  async function annulerSeance(se: Seance, m: { motif: string; type: TypeMotif }): Promise<string | void> {
    const motif = motifOuLibelle(m, MOTIFS_ANNULATION_SEANCE)
    const { error, data } = await supabase.from('seances_protocole')
      .update({ statut: 'annulee', motif_annulation: motif })
      .eq('id', se.id).eq('statut', 'prevue').select('id')
      .setHeader('x-monrdv-motif', enteteMotif({ motif, type: m.type }))
    if (error) return messageErreurActe(error, 'La séance n’a pas pu être annulée.')
    if (!data?.length) { setAAnnuler(null); setErreur('Cette séance a changé depuis un autre écran. La liste est rechargée.'); charger(); return }
    setAAnnuler(null)
    // Décision d'Asmaa (9 déc. 2026) : une séance annulée n'a plus de
    // rendez-vous — sinon le patient reçoit le rappel de la veille et vient
    // pour rien. Le rendez-vous est annulé par la route habituelle de l'agenda
    // (e-mail d'annulation sans motif, créneau proposé à la liste d'attente).
    const r = await annulerRdvDesSeances([se])
    setInfo(r.annules.length
      ? `Séance annulée, et son rendez-vous du ${r.annules[0]} aussi : le patient ne recevra pas de rappel.`
      : '')
    if (r.echecs.length) setErreur(`Séance annulée, mais son rendez-vous n’a pas pu être annulé (${r.echecs[0]}). Annulez-le depuis l’agenda.`)
    await charger()
  }

  /** Annule les rendez-vous À VENIR des séances données (ceux d'une séance
   *  annulée, ou d'un protocole arrêté). Un rendez-vous passé, déjà annulé ou
   *  facturé n'est pas touché. */
  async function annulerRdvDesSeances(ss: Seance[]): Promise<{ annules: string[]; echecs: string[] }> {
    const annules: string[] = [], echecs: string[] = []
    for (const se of ss) {
      const rdv = etatDe(se) === 'programmee' && se.appointment_id ? rdvSeances[se.appointment_id] : null
      if (!rdv || rdv.date < jour) continue
      const res = await fetch(`/api/appointments/${rdv.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'cancelled' }),
      }).catch(() => null)
      if (res?.ok) annules.push(`${formatDateShort(rdv.date)}${rdv.time ? ' à ' + rdv.time.slice(0, 5) : ''}`)
      else {
        const j = res ? await res.json().catch(() => ({})) : {}
        echecs.push((j as { error?: string }).error || `rendez-vous du ${formatDateShort(rdv.date)}`)
      }
    }
    return { annules, echecs }
  }

  async function majSeance(se: Seance, champs: Record<string, unknown>, statutAttendu: Seance['statut'], defaut: string) {
    setErreur(''); setInfo(''); setAvertissement('')
    const { error, data } = await supabase.from('seances_protocole').update(champs)
      .eq('id', se.id).eq('statut', statutAttendu).select('id')
    if (error) { signaler(error, defaut); return false }
    if (!data?.length) { setErreur('Cette séance a changé depuis un autre écran. La liste est rechargée.'); charger(); return false }
    await charger()
    return true
  }

  async function ajouterSeance(p: Protocole) {
    setErreur(''); setInfo(''); setAvertissement('')
    const ss = seancesDe(p.id)
    const numero = (ss.reduce((m, x) => Math.max(m, x.numero), 0)) + 1
    if (numero > 100) { setErreur('Un protocole compte au plus 100 séances.'); return }
    const { error } = await supabase.from('seances_protocole').insert({
      protocole_id: p.id, doctor_id: doctorId, patient_id: patientId, numero, date_prevue: dateSeanceSuivante(ss, p),
    })
    if (error) { signaler(error, 'La séance n’a pas pu être ajoutée.'); return }
    await charger()
  }

  /** Écriture sur le protocole, sous verrou optimiste : si quelqu'un l'a
   *  modifié entre-temps, rien n'est écrasé et la liste est rechargée. */
  async function majProtocole(p: Protocole, champs: Record<string, unknown>, motif?: { motif: string; type: TypeMotif }): Promise<string | void> {
    let q = supabase.from('protocoles_dermato').update(champs).eq('id', p.id).eq('updated_at', p.updated_at).select('*')
    if (motif) q = q.setHeader('x-monrdv-motif', enteteMotif(motif))
    const { data, error } = await q
    if (error) return messageErreurActe(error, 'Le protocole n’a pas pu être modifié.')
    if (!data?.length) { await charger(); return 'Ce protocole a été modifié depuis un autre écran. La liste est rechargée : recommencez.' }
    setProtocoles((x) => x.map((y) => (y.id === p.id ? lireProtocole(data[0] as Record<string, unknown>) : y)))
  }

  async function reprendre(p: Protocole) {
    setErreur(''); setInfo(''); setAvertissement('')
    const ss = seancesDe(p.id)
    const fini = !ss.some((x) => x.statut === 'prevue') && ss.some((x) => x.statut === 'realisee')
    const r = await majProtocole(p, { statut: fini ? 'termine' : 'en_cours' })
    if (r) setErreur(r)
  }

  async function ajouterAuRdv(a: ActeDermato) {
    setErreur(''); setInfo(''); setAvertissement('')
    const r = await ajouterPrixAuRdv(supabase, a, rdvDe(a.appointment_id))
    if (r.ok) setInfo(`Montant du rendez-vous porté à ${montant(r.du)}. La secrétaire l’encaisse comme d’habitude.`)
    else setErreur(r.erreur)
    charger()
  }

  // ── Affichage ──────────────────────────────────────────────────────────
  if (chargement) return <p className="text-sm text-gray-500 p-4">Chargement des protocoles…</p>
  if (manqueMigration) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
        Les protocoles attendent une mise à jour de la base (v116). Rien d’autre n’est touché.
      </div>
    )
  }

  const etatDe = (se: Seance) => etatAgendaSeance(se, se.appointment_id ? rdvSeances[se.appointment_id] ?? null : null, jour)
  const aProgrammerDe = (p: Protocole): SeanceAProgrammer[] => {
    const ss = seancesDe(p.id)
    const total = ss.reduce((m, x) => Math.max(m, x.numero), 0)
    return ss.filter((x) => aProgrammer(etatDe(x))).map((x) => ({ id: x.id, numero: x.numero, total, date_prevue: x.date_prevue }))
  }

  const ligneSeance = (se: Seance, p: Protocole, avecProtocole: boolean) => {
    const a = se.acte_id ? actes[se.acte_id] ?? null : null
    const r = a ? rdvDe(a.appointment_id) : null
    const etat = etatDe(se)
    const rdvLie = se.appointment_id ? rdvSeances[se.appointment_id] ?? null : null
    const retard = etat === 'en_retard'
    const modifiable = p.statut !== 'arrete'
    return (
      <li key={se.id} className="py-2 border-t border-gray-100 first:border-t-0">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-gray-800 w-20 shrink-0">Séance {se.numero}</span>
          {avecProtocole && <span className="text-xs text-gray-500">{p.intitule}</span>}
          <span className={`text-xs ${retard ? 'text-red-600 font-medium' : 'text-gray-600'}`}>
            {se.statut === 'realisee' && a ? `faite le ${formatDateShort(a.date_acte)}` : `prévue le ${formatDateShort(se.date_prevue)}`}
            {retard && ' · en retard'}
          </span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${se.statut === 'realisee' ? 'bg-green-50 text-green-700' : se.statut === 'annulee' ? 'bg-gray-100 text-gray-500' : 'bg-blue-50 text-blue-700'}`}>
            {LIBELLES_STATUT_SEANCE[se.statut]}
          </span>
          {etat === 'programmee' && rdvLie && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 inline-flex items-center gap-1" title="Pour changer la date, déplacez le rendez-vous dans l’agenda : la séance suit.">
              <CalendarCheck className="h-3 w-3" /> RDV le {formatDateShort(rdvLie.date)}{rdvLie.time ? ` à ${libelleHeure(rdvLie.time)}` : ''}
            </span>
          )}
          {etat === 'non_enregistree' && rdvLie && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-700">
              {LIBELLES_ETAT_AGENDA.non_enregistree} (RDV du {formatDateShort(rdvLie.date)})
            </span>
          )}
          {a && a.prix > 0 && <span className="text-xs text-gray-600">{montant(a.prix)} · {LIBELLES_PAIEMENT[statutPaiement(a, r)]}</span>}
          <span className="ml-auto flex flex-wrap gap-1.5">
            {se.statut === 'prevue' && modifiable && (
              <>
                <Button type="button" size="sm" onClick={() => { setARealiser(se); setInfo(''); setErreur('') }}>Réaliser</Button>
                {aProgrammer(etat) && (
                  <Button type="button" size="sm" variant="outline" onClick={() => { setProgrammer({ protocole: p.id, ancre: se.id, initiales: [se.id] }); setInfo(''); setErreur('') }}>
                    <CalendarPlus className="h-3.5 w-3.5 mr-1" /> Prendre RDV
                  </Button>
                )}
                {/* Une séance qui a son rendez-vous se déplace dans l'agenda : la
                    date de la séance suit le rendez-vous (v119). */}
                {aProgrammer(etat) && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setReprogrammer({ id: se.id, date: se.date_prevue })}>Changer la date prévue</Button>
                )}
                <Button type="button" size="sm" variant="ghost" className="text-red-600" onClick={() => setAAnnuler(se)}>Annuler</Button>
              </>
            )}
            {se.statut === 'annulee' && modifiable && (
              <Button type="button" size="sm" variant="outline" onClick={() => majSeance(se, { statut: 'prevue' }, 'annulee', 'La séance n’a pas pu être rétablie.')}>Rétablir</Button>
            )}
            {a && a.statut !== 'annule' && r && statutPaiement(a, r) === 'non_ajoute' && (
              <Button type="button" size="sm" variant="outline" onClick={() => ajouterAuRdv(a)}>Ajouter {montant(a.prix)} au rendez-vous</Button>
            )}
          </span>
        </div>
        {se.statut === 'annulee' && se.motif_annulation && <p className="text-xs text-gray-500 mt-0.5">Annulée : {se.motif_annulation}</p>}
        {se.observation && <p className="text-xs text-gray-600 mt-0.5">Observation : {se.observation}</p>}
        {reprogrammer?.id === se.id && (
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <Input type="date" className="w-auto" value={reprogrammer.date} onChange={(e) => setReprogrammer({ id: se.id, date: e.target.value })} aria-label="Nouvelle date prévue" />
            <Button type="button" size="sm" onClick={async () => {
              if (!/^\d{4}-\d{2}-\d{2}$/.test(reprogrammer.date)) return
              if (await majSeance(se, { date_prevue: reprogrammer.date }, 'prevue', 'La séance n’a pas pu être reprogrammée.')) setReprogrammer(null)
            }}>Enregistrer</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setReprogrammer(null)}>Annuler</Button>
          </div>
        )}
        {programmer?.ancre === se.id && (
          <div className="mt-2">
            <ProgrammerSeances
              seances={aProgrammerDe(p)} initiales={programmer.initiales} motifs={motifs} postes={postes}
              medecin aujourdhui={jour}
              onTermine={(texte, issue) => {
                setProgrammer(null); setInfo(''); setErreur(''); setAvertissement('')
                if (issue === 'ok') setInfo(texte); else if (issue === 'partiel') setAvertissement(texte); else setErreur(texte)
                charger()
              }}
              onFermer={() => setProgrammer(null)}
            />
          </div>
        )}
        {aRealiser?.id === se.id && (
          <div className="mt-2">
            <RealisationSeance
              seance={se} protocole={p} lesions={lesions} consultations={consultations} rendezVous={rendezVous}
              onEnregistrer={(s, obs) => realiser(se, s, obs)} onFermer={() => setARealiser(null)}
            />
          </div>
        )}
      </li>
    )
  }

  const chronologie = [...seances].sort((a, b) => {
    const da = a.statut === 'realisee' && a.acte_id && actes[a.acte_id] ? actes[a.acte_id].date_acte : a.date_prevue
    const db = b.statut === 'realisee' && b.acte_id && actes[b.acte_id] ? actes[b.acte_id].date_acte : b.date_prevue
    return da.localeCompare(db) || a.numero - b.numero
  })

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-wrap items-center gap-2">
        <p className="font-semibold text-gray-900 flex items-center gap-2 mr-auto"><Repeat className="h-4 w-4 text-primary-600" /> Protocoles</p>
        {protocoles.length > 0 && (
          <div className="flex rounded-lg border border-gray-200 overflow-hidden text-xs">
            <button type="button" onClick={() => setVue('synthese')} className={`px-2.5 py-1.5 flex items-center gap-1 ${vue === 'synthese' ? 'bg-gray-800 text-white' : 'bg-white text-gray-600'}`}><ListOrdered className="h-3.5 w-3.5" /> Synthèse</button>
            <button type="button" onClick={() => setVue('chronologie')} className={`px-2.5 py-1.5 flex items-center gap-1 ${vue === 'chronologie' ? 'bg-gray-800 text-white' : 'bg-white text-gray-600'}`}><CalendarClock className="h-3.5 w-3.5" /> Chronologie</button>
          </div>
        )}
        <Button type="button" size="sm" onClick={() => { setCreation(true); setInfo('') }}><Plus className="h-4 w-4 mr-1" /> Nouveau protocole</Button>
      </div>

      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      {info && <p className="text-sm text-green-700">{info}</p>}
      {avertissement && <p className="text-sm text-amber-700">{avertissement}</p>}

      {creation && <CreationProtocole lesions={lesions} onCreer={creer} onFermer={() => setCreation(false)} />}

      {protocoles.length === 0 && !creation && (
        <p className="text-sm text-gray-500 bg-white rounded-2xl border border-gray-100 p-4">
          Aucun protocole. Un protocole prévoit une série de séances (par exemple 4 séances de laser toutes les 4 semaines) et suit leur réalisation.
        </p>
      )}

      {vue === 'chronologie' && protocoles.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <ul>{chronologie.map((se) => { const p = protocoleDe(se.protocole_id); return p ? ligneSeance(se, p, true) : null })}</ul>
        </div>
      )}

      {vue === 'synthese' && protocoles.map((p) => {
        const ss = seancesDe(p.id)
        const e = etatProtocole(ss, jour)
        const l = lesionDe(p.lesion_id)
        const actesP = ss.map((x) => (x.acte_id ? actes[x.acte_id] : null)).filter((x): x is ActeDermato => !!x && x.statut !== 'annule')
        const facture = actesP.reduce((t, a) => t + a.prix, 0)
        return (
          <div key={p.id} className="bg-white rounded-2xl border border-gray-100 p-4 space-y-3">
            <div className="flex flex-wrap items-start gap-2">
              <div className="mr-auto">
                <p className="font-semibold text-gray-900">{p.intitule}</p>
                <p className="text-xs text-gray-500">
                  {libelleType(p.type_acte)}{p.categorie_acte === 'esthetique' ? ' · esthétique' : ''} · {libelleFrequence(p.frequence_jours)} · depuis le {formatDateShort(p.date_debut)}
                  {(p.localisation || l) && ` · ${[p.localisation, l ? `${identifiantLesion(l)} (${libelleZone(l.vue, l.zone)})` : null].filter(Boolean).join(' — ')}`}
                </p>
                {p.indication && <p className="text-xs text-gray-500">Indication : {p.indication}</p>}
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full ${couleurStatut[p.statut]}`}>{LIBELLES_STATUT_PROTOCOLE[p.statut]}</span>
            </div>

            <div>
              <div className="flex justify-between text-xs text-gray-600 mb-1">
                <span>{e.realisees} séance{e.realisees > 1 ? 's' : ''} faite{e.realisees > 1 ? 's' : ''} sur {e.total - e.annulees}{e.annulees ? ` (${e.annulees} annulée${e.annulees > 1 ? 's' : ''})` : ''}</span>
                <span>{Math.round(e.avancement * 100)} %</span>
              </div>
              <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-valuenow={Math.round(e.avancement * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-primary-500" style={{ width: `${Math.round(e.avancement * 100)}%` }} />
              </div>
              <p className="text-xs mt-1.5">
                {p.statut === 'arrete' ? <span className="text-gray-600">Arrêté : {p.motif_arret}</span>
                  : e.prochaine ? <span className="text-gray-700">Prochaine séance prévue le {formatDateShort(e.prochaine.date_prevue)}.</span>
                  : e.restantes === 0 ? <span className="text-gray-600">Plus aucune séance prévue.</span> : null}
                {p.statut !== 'arrete' && e.enRetard.length > 0 && (
                  <span className="text-red-600 font-medium"> {e.enRetard.length} séance{e.enRetard.length > 1 ? 's' : ''} en retard.</span>
                )}
              </p>
            </div>

            <div className="rounded-xl bg-gray-50 p-3 text-xs text-gray-700">
              {p.prix_convenu !== null
                ? <>Prix convenu : {montant(p.prix_convenu)} · séances facturées : {montant(facture)} · reste {montant(Math.max(0, p.prix_convenu - facture))}</>
                : <>Séances facturées : {montant(facture)}</>}
              <span className="block text-gray-500 mt-0.5">L’encaissement passe par les rendez-vous de chaque séance.</span>
              {p.observations && <span className="block mt-1 whitespace-pre-wrap">Observations : {p.observations}</span>}
            </div>

            {edition?.id === p.id && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-gray-600">Prix convenu pour le protocole (DH)
                  <Input inputMode="decimal" value={edition.prix} onChange={(e) => setEdition({ ...edition, prix: e.target.value })} />
                </label>
                <label className="block text-xs font-medium text-gray-600">Observations
                  <textarea className={champ} rows={3} maxLength={4000} value={edition.observations} onChange={(e) => setEdition({ ...edition, observations: e.target.value })} />
                </label>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setEdition(null)}>Annuler</Button>
                  <Button type="button" size="sm" onClick={async () => {
                    const prix = lireMontant(edition.prix)
                    if (prix !== null && (Number.isNaN(prix) || prix > 1000000)) { setErreur('Prix convenu illisible.'); return }
                    const r = await majProtocole(p, { prix_convenu: prix, observations: edition.observations.trim() || null })
                    if (r) setErreur(r); else { setEdition(null); setErreur('') }
                  }}>Enregistrer</Button>
                </div>
              </div>
            )}

            <ul>{ss.map((se) => ligneSeance(se, p, false))}</ul>

            <div className="flex flex-wrap gap-2 pt-1">
              {p.statut !== 'arrete' && <Button type="button" size="sm" variant="outline" onClick={() => ajouterSeance(p)}><Plus className="h-3.5 w-3.5 mr-1" /> Ajouter une séance</Button>}
              {edition?.id !== p.id && (
                <Button type="button" size="sm" variant="outline" onClick={() => setEdition({ id: p.id, prix: p.prix_convenu !== null ? String(p.prix_convenu) : '', observations: p.observations ?? '' })}>Prix et observations</Button>
              )}
              {p.statut === 'arrete'
                ? <Button type="button" size="sm" variant="outline" onClick={() => reprendre(p)}>Reprendre le protocole</Button>
                : <Button type="button" size="sm" variant="ghost" className="text-red-600" onClick={() => setAArreter(p)}>Arrêter le protocole</Button>}
            </div>
          </div>
        )
      })}

      <DemandeMotif
        ouvert={!!aAnnuler}
        titre="Annuler cette séance"
        explication={<>La séance reste visible, barrée, avec votre motif. Vous pourrez la rétablir. Si elle a un rendez-vous à venir, il est annulé aussi : le patient ne reçoit plus de rappel.</>}
        choix={MOTIFS_ANNULATION_SEANCE}
        libelleAction="Annuler la séance"
        danger
        onValider={(m) => annulerSeance(aAnnuler!, m)}
        onFermer={() => setAAnnuler(null)}
      />
      <DemandeMotif
        ouvert={!!aArreter}
        titre="Arrêter ce protocole"
        explication={<>Les séances déjà faites restent au dossier ; celles qui sont prévues ne peuvent plus être réalisées tant que le protocole n’est pas repris. Leurs rendez-vous à venir sont annulés : le patient ne reçoit plus de rappel.</>}
        choix={MOTIFS_ARRET}
        libelleAction="Arrêter le protocole"
        danger
        onValider={async (m) => {
          const motif = motifOuLibelle(m, MOTIFS_ARRET)
          const proto = aArreter!
          const r = await majProtocole(proto, { statut: 'arrete', motif_arret: motif }, { motif, type: m.type })
          if (r) return r
          setAArreter(null)
          const a = await annulerRdvDesSeances(seancesDe(proto.id).filter((x) => x.statut === 'prevue'))
          if (a.annules.length) setInfo(`Protocole arrêté. Rendez-vous annulé${a.annules.length > 1 ? 's' : ''} : ${a.annules.join(', ')}.`)
          if (a.echecs.length) setErreur(`Protocole arrêté, mais ${a.echecs.length} rendez-vous n’${a.echecs.length > 1 ? 'ont' : 'a'} pas pu être annulé${a.echecs.length > 1 ? 's' : ''} (${a.echecs[0]}). Annulez-les depuis l’agenda.`)
          await charger()
        }}
        onFermer={() => setAArreter(null)}
      />
    </div>
  )
}

/** La réalisation d'une séance : le formulaire d'acte, prérempli depuis le
 *  protocole (type et lésion imposés), plus une observation sur la séance. */
function RealisationSeance({ seance, protocole, lesions, consultations, rendezVous, onEnregistrer, onFermer }: {
  seance: Seance; protocole: Protocole; lesions: LesionSuivie[]; consultations: ConsultationCourte[]; rendezVous: RendezVousCourt[]
  onEnregistrer: (s: SaisieActeDermato, observation: string) => Promise<string | void>; onFermer: () => void
}) {
  const [observation, setObservation] = useState('')
  const jour = aujourdhui()
  // La séance a son rendez-vous (v119) : c'est lui, et sa date, que l'acte
  // reprend — y compris pour une séance enregistrée après coup.
  const lie = seance.appointment_id ? rendezVous.find((r) => r.id === seance.appointment_id && r.date <= jour) ?? null : null
  const initial: SaisieActeDermato = {
    ...saisieVide(lie ? lie.date : jour),
    type_acte: protocole.type_acte, categorie_acte: protocole.categorie_acte,
    libelle: `${protocole.intitule} — séance ${seance.numero}`.slice(0, 200),
    indication: protocole.indication ?? '', localisation: protocole.localisation ?? '',
    lesion_id: protocole.lesion_id ?? '',
    appointment_id: lie?.id ?? rendezVous.find((r) => r.date === jour && r.actif)?.id ?? '',
  }
  return (
    <FormulaireActe
      titre={`Réaliser la séance ${seance.numero} — ${libelleType(protocole.type_acte)} (${LIBELLES_CATEGORIE[protocole.categorie_acte].toLowerCase()})`}
      initial={initial} typeImpose lesions={lesions} consultations={consultations} rendezVous={rendezVous}
      libelleAction="Enregistrer la séance"
      extra={
        <label className="block text-xs font-medium text-gray-600">Observation sur la séance (facultatif)
          <textarea className={champ} rows={2} maxLength={2000} value={observation} onChange={(e) => setObservation(e.target.value)}
            placeholder="Tolérance, évolution depuis la séance précédente…" />
        </label>
      }
      onEnregistrer={(s) => onEnregistrer(s, observation)}
      onFermer={onFermer}
    />
  )
}

function CreationProtocole({ lesions, onCreer, onFermer }: {
  lesions: LesionSuivie[]; onCreer: (x: SaisieProtocole) => Promise<string | void>; onFermer: () => void
}) {
  const [x, setX] = useState<SaisieProtocole>({
    intitule: '', type_acte: '', categorie_acte: 'medical', indication: '', localisation: '', lesion_id: '',
    nombre: '4', frequence_jours: '28', date_debut: aujourdhui(), prix_convenu: '', observations: '',
  })
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const maj = (p: Partial<SaisieProtocole>) => setX((y) => ({ ...y, ...p }))
  const nombre = Number(x.nombre)
  const freq = Number(x.frequence_jours)
  const apercu = Number.isInteger(nombre) && nombre >= 1 && nombre <= 60 && Number.isInteger(freq) && freq >= 1 && freq <= 365 && /^\d{4}-\d{2}-\d{2}$/.test(x.date_debut)
    ? datesSeances(x.date_debut, nombre, freq) : []

  async function valider() {
    const p = problemesProtocole({ ...x, nombre, frequence_jours: freq })
    if (x.prix_convenu && (lireMontant(x.prix_convenu) ?? 0) > 1000000) p.push('Prix convenu trop élevé.')
    if (p.length) { setErreur(p.join(' ')); return }
    setEnvoi(true); setErreur('')
    const r = await onCreer(x)
    setEnvoi(false)
    if (r) setErreur(r)
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-primary-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-gray-900">Nouveau protocole</p>
        <button type="button" onClick={onFermer} className="text-gray-400 hover:text-gray-600" aria-label="Fermer"><X className="h-4 w-4" /></button>
      </div>
      <div>
        <p className="text-xs font-medium text-gray-600 mb-1">Type d’acte</p>
        <div className="flex flex-wrap gap-1.5">
          {TYPES_ACTE.map((t) => (
            <button key={t.valeur} type="button"
              onClick={() => maj({ type_acte: t.valeur, categorie_acte: categorieParDefaut(t.valeur), intitule: x.intitule || (t.valeur === 'autre' ? '' : `Protocole ${t.libelle.toLowerCase()}`) })}
              className={`px-2.5 py-1 rounded-full text-xs border ${x.type_acte === t.valeur ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-700 border-gray-200 hover:border-primary-300'}`}>
              {t.libelle}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs font-medium text-gray-600">Intitulé
          <Input value={x.intitule} onChange={(e) => maj({ intitule: e.target.value })} maxLength={120} />
        </label>
        <div className="text-xs font-medium text-gray-600">Catégorie
          <div className="flex gap-1.5 mt-1">
            {(['medical', 'esthetique'] as const).map((c) => (
              <button key={c} type="button" onClick={() => maj({ categorie_acte: c })}
                className={`px-2.5 py-1 rounded-full text-xs border ${x.categorie_acte === c ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-700 border-gray-200'}`}>
                {LIBELLES_CATEGORIE[c]}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-xs font-medium text-gray-600">Indication
          <Input value={x.indication} onChange={(e) => maj({ indication: e.target.value })} maxLength={500} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Localisation
          <Input value={x.localisation} onChange={(e) => maj({ localisation: e.target.value })} maxLength={200} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Lésion suivie (facultatif)
          <select className={champ} value={x.lesion_id} onChange={(e) => maj({ lesion_id: e.target.value })}>
            <option value="">—</option>
            {lesions.filter((l) => l.statut !== 'retiree').map((l) => <option key={l.id} value={l.id}>{identifiantLesion(l)} · {libelleZone(l.vue, l.zone)}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-gray-600">Prix convenu pour l’ensemble (DH, facultatif)
          <Input inputMode="decimal" value={x.prix_convenu} onChange={(e) => maj({ prix_convenu: e.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Nombre de séances
          <Input type="number" min={1} max={60} value={x.nombre} onChange={(e) => maj({ nombre: e.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Intervalle (jours)
          <Input type="number" min={1} max={365} value={x.frequence_jours} onChange={(e) => maj({ frequence_jours: e.target.value })} />
        </label>
        <label className="block text-xs font-medium text-gray-600">Première séance
          <Input type="date" value={x.date_debut} onChange={(e) => maj({ date_debut: e.target.value })} />
        </label>
      </div>
      <label className="block text-xs font-medium text-gray-600">Observations
        <textarea className={champ} rows={2} maxLength={4000} value={x.observations} onChange={(e) => maj({ observations: e.target.value })} />
      </label>
      {apercu.length > 0 && (
        <p className="text-xs text-gray-600">
          {apercu.length} séance{apercu.length > 1 ? 's' : ''} {freq ? libelleFrequence(freq) : ''} : {apercu.slice(0, 8).map((d) => formatDateShort(d)).join(', ')}{apercu.length > 8 ? '…' : ''}
        </p>
      )}
      {erreur && <p className="text-sm text-red-600">{erreur}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onFermer} disabled={envoi}>Annuler</Button>
        <Button type="button" onClick={valider} disabled={envoi}>{envoi ? 'Création…' : 'Créer le protocole'}</Button>
      </div>
    </div>
  )
}
