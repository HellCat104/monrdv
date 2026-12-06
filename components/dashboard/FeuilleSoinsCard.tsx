'use client'

// Feuille de soins — établissement et suivi, depuis la consultation ou le dossier.
//
// CE QUE L'ÉCRAN DOIT FAIRE DISPARAÎTRE
//
// Aujourd'hui le praticien recopie à la main, sur un formulaire, ce que le
// logiciel sait déjà : son identité, celle du patient, l'organisme, la date,
// les actes et leurs montants. L'écran ne demande donc QUE ce que la machine
// ne peut pas deviner — le code de nomenclature de chaque acte — et encore :
// une seule fois, puisqu'il est ensuite proposé avec l'acte.
//
// ── ON COCHE, ON NE SAISIT PAS ──────────────────────────────────────────────
//
// La première version pré-remplissait des lignes et ouvrait un éditeur. Ce
// n'est pas le même geste : le praticien sortait de son fauteuil pour relire
// un tableau. Ici il voit ses actes terminés, il coche ceux qui partent sur
// cette feuille, et c'est tout. L'éditeur reste, derrière « ajouter un acte
// hors plan de traitement », pour ce qui n'était pas prévu.
//
// Le reste vient du dossier et des paramètres : identité, organisme, numéros
// de l'assuré, INPE, ville, date. Le formulaire de l'organisme se remplit
// seul et sort sur une feuille A4 blanche.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import ChoixActesNgap, { type ActeRecent } from '@/components/dashboard/ChoixActesNgap'
import { actesSuggeres } from '@/lib/motifs-dentaires'
import { ACTES_DENTAIRES, cotationDe, type ActeDentaire } from '@/lib/actes-dentaires'
import { actesDeLaSeance, ligneCotee, codeDuLibelle, type CotationMemorisee } from '@/lib/feuille-preremplie'
import type { ToothEvent } from '@/lib/dental-history'
import { formatDateShort } from '@/lib/utils'
import { FDI_UPPER, FDI_LOWER, FDI_UPPER_LAIT, FDI_LOWER_LAIT } from '@/lib/dental'
import { totalFeuille } from '@/lib/feuilles-soins'
import { ORGANISMES, organismePour, imprimeDisponible, imprimeTraits, aValeurCle } from '@/lib/organismes'
import { alertesFeuille, type AlerteFeuille } from '@/lib/feuille-regles'
import type { ImageDentaire } from '@/lib/imagerie'
import { AlertTriangle, ChevronDown, FileSpreadsheet, Info, Plus, Printer, Trash2, XCircle } from 'lucide-react'
import { lireSansRetires } from '@/lib/motifs-dossier'

const inputCls = 'text-xs border border-gray-200 rounded-lg px-2 py-1.5'

export interface ActeSuggere { tooth?: string | null; label: string; amount: number }

interface Ligne {
  /** L'acte du plan de traitement dont vient cette ligne, quand elle a été
   *  cochée plutôt que tapée. Sert à décocher. */
  origine?: string
  tooth: string
  code: string
  label: string
  amount: string
  acteDate: string
  lettreCle: string
  coefficient: string
  valeurCle: string
}

/** Un acte terminé du plan de traitement, proposé à cocher. */
interface Candidat {
  cle: string
  tooth: string | null
  label: string
  amount: number
  jour: string
}

/** Ce que le cabinet a déjà coté : libellés, tarifs et cotations par code. */
interface CatalogueCabinet {
  actes: { label: string; code: string | null; amount: number }[]
  tarifs: Record<string, number>
  cotations: Record<string, CotationMemorisee>
}

const LIGNE_VIDE: Ligne = {
  tooth: '', code: '', label: '', amount: '',
  acteDate: '', lettreCle: '', coefficient: '', valeurCle: '',
}

/** Au-delà, l'acte est trop ancien pour partir sur une feuille neuve : tous
 *  les organismes ont déjà fermé leur délai de dépôt. L'afficher ne ferait
 *  qu'allonger la liste à cocher. */
const JOURS_CANDIDATS = 120

interface Feuille {
  id: string
  care_date: string
  total: number
  insurer: string | null
  items?: { id: string; tooth: string | null; code: string | null; label: string; amount: number }[]
}

export default function FeuilleSoinsCard({
  patientId, appointmentId = null, dental = false, mutuelle = null, suggestions = [],
  images = null, inpe = null, declencheur = 0, enFenetre = false, onFerme, motif = null,
  actesChoisis = null, onEtablie,
}: {
  patientId: string
  appointmentId?: string | null
  /** Dentiste : la colonne « dent » n'a de sens que là. */
  dental?: boolean
  /** Organisme de la fiche patient : il commande le formulaire imprimé. */
  mutuelle?: string | null
  /** Actes du jour calculés côté serveur — le repli quand le plan de
   *  traitement n'est pas lisible depuis le navigateur. */
  suggestions?: ActeSuggere[]
  /** L'imagerie du patient, pour vérifier la règle des six mois de l'ANAM.
   *  Le dossier patient l'a déjà sous la main et la passe ; la consultation ne
   *  l'affiche pas, et laisse donc l'encart la chercher lui-même — à `null`,
   *  et non à `[]`, qui voudrait dire « ce patient n'a aucun cliché » et ferait
   *  conclure à tort que la radio manque. */
  images?: ImageDentaire[] | null
  /** L'INPE du praticien : obligatoire sur tout imprimé AMO. */
  inpe?: string | null
  /** Compteur qu'un écran extérieur incrémente pour ouvrir la feuille et
   *  l'amener sous les yeux. L'écran de consultation s'en sert : son bouton
   *  « Feuille de soins » est dans la colonne d'actions, à droite, alors que
   *  l'encart est au milieu, sous le reste du dossier. */
  declencheur?: number
  /** L'encart est-il DANS une fenêtre ?
   *
   *  Sur l'écran de consultation, la feuille de soins vivait tout en bas de la
   *  page, sous le schéma dentaire, les ordonnances et le reste du dossier :
   *  un bouton de la colonne de droite y faisait descendre, et le praticien
   *  perdait de vue ce qu'il était en train de faire. Elle s'ouvre maintenant
   *  en fenêtre, par-dessus la consultation, et se referme dessus.
   *
   *  En fenêtre, l'encart se dépouille : pas d'en-tête (la fenêtre a son
   *  titre), pas de bouton « Établir » (on y vient pour ça), pas d'historique
   *  des feuilles passées — c'est le dossier du patient qui les montre, et
   *  cette fenêtre-là ne sert qu'à cocher les actes du jour. */
  enFenetre?: boolean
  /** Refermer la fenêtre : à l'annulation, et une fois la feuille établie. */
  onFerme?: () => void
  /** Le motif du rendez-vous en cours. Il sert à proposer, en tête de la
   *  feuille, les actes qu'il amène le plus souvent. Absent dans le dossier du
   *  patient, où la feuille ne se rattache à aucun rendez-vous. */
  motif?: string | null
  /** LES ACTES COCHÉS DANS LA LISTE DES ACTES DU DENTISTE. Fournis, la feuille
   *  s'ouvre avec exactement ces lignes — code, cotation, prix, date — et
   *  rien d'autre : le praticien a déjà choisi ce qui part sur cette feuille. */
  actesChoisis?: { id: string; dents: string[]; libelle: string; code: string | null; prix: number; date: string }[] | null
  /** La feuille vient d'être établie (son identifiant). La liste des actes
   *  s'en sert pour marquer les actes qu'elle emporte. */
  onEtablie?: (feuilleId: string) => void
}) {
  // L'organisme de CETTE feuille.
  //
  // Il venait uniquement de la fiche patient. Un patient dont la case
  // « Mutuelle » n'avait pas été remplie — le cas de toute fiche créée à la
  // volée au comptoir — ressortait donc avec la feuille neutre de MonRDV au
  // lieu de l'imprimé de sa caisse, sans que rien n'explique pourquoi. Le
  // praticien devait deviner qu'il fallait d'abord aller modifier la fiche.
  //
  // Il se choisit maintenant devant la feuille, et c'est lui qui commande le
  // formulaire imprimé.
  const [organismeChoisi, setOrganismeChoisi] = useState(mutuelle ?? '')
  // L'organisme TEL QUE L'IMPRIMÉ DE CETTE PROFESSION le décrit. Un
  // généraliste se voyait proposer « Prothèse », « Orthodontie » et une
  // valeur de clé : les cases du formulaire DENTAIRE, parce que c'est lui
  // qui avait servi à décrire l'organisme. Le sien pose d'autres questions.
  const organisme = imprimeTraits(organismePour(organismeChoisi), dental)
  const [feuilles, setFeuilles] = useState<Feuille[]>([])
  /** Combien ce patient en a EN TOUT, y compris celles qui ne sont pas
   *  chargées. C'est ce nombre qui permet d'annoncer ce que le bouton va
   *  chercher plutôt que de l'appeler « les précédentes » à l'aveugle. */
  const [nombreFeuilles, setNombreFeuilles] = useState(0)
  /** L'historique entier a-t-il été demandé ? Une fois ouvert, il le reste :
   *  le praticien qui remonte un dossier ne veut pas le voir se replier
   *  chaque fois qu'il établit une feuille. */
  const [toutCharge, setToutCharge] = useState(false)
  const [chargementHistorique, setChargementHistorique] = useState(false)
  /** L'organisme est inscrit sur la fiche du patient : on le reprend, on ne
   *  le redemande pas. Ce drapeau n'est levé que si le praticien veut en
   *  changer POUR CETTE FEUILLE — un patient change parfois de couverture. */
  const [changerOrganisme, setChangerOrganisme] = useState(false)
  const [activee, setActivee] = useState(true)
  const [actes, setActes] = useState<{ label: string; code: string | null; amount: number }[]>([])
  /** Les derniers actes cotés par ce cabinet, pour la rangée de raccourcis. */
  const [recents, setRecents] = useState<ActeRecent[]>([])
  /** LE TARIF DÉJÀ PRATIQUÉ, par code de nomenclature.
   *
   *  Un prix tapé une fois revient tout seul la fois suivante. Il revenait
   *  déjà, mais seulement pour les huit derniers actes posés — la rangée de
   *  raccourcis servait aussi de mémoire des prix, et elle est courte pour
   *  tenir sur une ligne. Un acte du mois dernier en sortait, et le praticien
   *  retapait son tarif. Cette table-ci n'a pas cette limite. */
  const [tarifs, setTarifs] = useState<Record<string, number>>({})
  // La dernière cotation portée par le cabinet sur chaque code : sert à ce
  // que la nomenclature ne fixe pas (la valeur de la consultation « C »).
  const [cotations, setCotations] = useState<Record<string, CotationMemorisee>>({})
  const [lignes, setLignes] = useState<Ligne[]>([])
  const [candidats, setCandidats] = useState<Candidat[]>([])
  const [nature, setNature] = useState<'execution' | 'entente_prealable'>('execution')
  const [typesSoins, setTypesSoins] = useState<string[]>([])
  const [ententeNo, setEntenteNo] = useState('')
  const [busy, setBusy] = useState(false)
  const [ouvert, setOuvert] = useState(false)
  const [erreur, setErreur] = useState(false)
  /** Les clichés, quand l'écran appelant ne les a pas. */
  const [imagesLues, setImagesLues] = useState<ImageDentaire[]>([])
  // La date de naissance du patient, pour la majoration enfant de la NGAP.
  const [dateNaissance, setDateNaissance] = useState<string | null>(null)
  useEffect(() => {
    if (!dental) return
    createClient().from('patients').select('birth_date').eq('id', patientId).maybeSingle()
      .then(({ data }) => setDateNaissance((data as { birth_date?: string | null } | null)?.birth_date ?? null))
  }, [patientId, dental])
  const cliches = images ?? imagesLues
  const bloc = useRef<HTMLDivElement>(null)

  /** Relit les feuilles du patient. Par défaut les dernières seulement ; tout
   *  l'historique une fois que le praticien l'a demandé. */
  const charger = useCallback(async (tout: boolean) => {
    const res = await fetch(`/api/feuilles-soins?patient_id=${patientId}${tout ? '&tout=1' : ''}`)
    const data = await res.json().catch(() => ({}))
    // Une lecture qui échoue n'est pas une absence de feuille. L'encart
    // affichait « Aucune feuille établie pour ce patient » sur une erreur 500 :
    // le praticien en concluait que son document n'existait pas, et le
    // réétablissait. On dit maintenant que c'est la lecture qui a échoué.
    if (!res.ok) { setErreur(true); return }
    setErreur(false)
    setFeuilles(data.feuilles ?? [])
    // Une base d'avant ce changement ne renvoie pas `total` : la liste reçue
    // EST alors tout l'historique, et le bouton n'a pas lieu d'être.
    setNombreFeuilles(typeof data.total === 'number' ? data.total : (data.feuilles ?? []).length)
    setActivee(data.activee !== false)
  }, [patientId])

  // À l'ouverture du dossier — et si l'on passe à un autre patient — on ne lit
  // que les dernières feuilles, l'historique replié.
  useEffect(() => { setToutCharge(false); charger(false) }, [charger])

  // Changer d'organisme change les cases à cocher : la CNSS demande
  // « Hospitalisation / Maternité / Accident / Maladie » là où une feuille
  // dentaire demandait « Soins / Prothèse ». Une case cochée pour l'un n'a
  // aucun sens pour l'autre, et partirait pourtant avec la feuille.
  useEffect(() => { setTypesSoins([]) }, [organismeChoisi])

  /** « Charger les feuilles de soins précédentes ». */
  async function chargerHistorique() {
    setChargementHistorique(true)
    try {
      await charger(true)
      setToutCharge(true)
    } finally {
      setChargementHistorique(false)
    }
  }
  /** Le catalogue de ce cabinet : ses actes, ses raccourcis, ses tarifs.
   *  Relu après chaque feuille établie — le prix qu'on vient de taper doit
   *  revenir dès la feuille SUIVANTE, pas à la prochaine ouverture de
   *  l'écran. */
  const chargerCatalogueActes = useCallback((): Promise<CatalogueCabinet> => {
    return fetch('/api/feuilles-soins/actes')
      .then((r) => (r.ok ? r.json() : { actes: [] }))
      .then((d) => {
        const cat: CatalogueCabinet = {
          actes: d.actes ?? [], tarifs: d.tarifs ?? {}, cotations: d.cotations ?? {},
        }
        setActes(cat.actes); setRecents(d.recents ?? []); setTarifs(cat.tarifs); setCotations(cat.cotations)
        return cat
      })
      .catch(() => ({ actes: [], tarifs: {}, cotations: {} }))
  }, [])

  useEffect(() => {
    chargerCatalogueActes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Les actes du plan marqués « réalisés », du plus récent au plus ancien.
   *
   *  Relus à l'instant où l'on ouvre la feuille, et non reçus du serveur au
   *  chargement de l'écran : l'ordre réel est l'inverse — le praticien soigne,
   *  coche ses actes dans « Actes du jour », PUIS établit la feuille. Les
   *  actes cochés depuis l'affichage de la page manquaient donc toujours.
   *
   *  On remonte quatre mois et non le jour même : une feuille porte couramment
   *  plusieurs séances, et c'est bien ce que demandent les formulaires, qui
   *  ont une colonne « Dates des actes » sur CHAQUE ligne. */
  async function chargerCandidats(): Promise<Candidat[]> {
    try {
      const res = await fetch(`/api/quotes?patient_id=${encodeURIComponent(patientId)}`)
      if (!res.ok) return []
      const data = (await res.json()) as { quotes?: { id?: string; status?: string; items?: { id?: string; tooth: string | null; label: string; unit_price: number; quantity: number; done: boolean; done_at: string | null }[] }[] }
      const limite = new Date(Date.now() - JOURS_CANDIDATS * 86400000).toISOString().slice(0, 10)
      return (data.quotes ?? [])
        .filter((q) => q.status !== 'refuse' && q.status !== 'annule')
        .flatMap((q) => (q.items ?? []).map((it, i) => ({ it, cle: it.id ?? `${q.id ?? 'q'}-${i}` })))
        .filter(({ it }) => it.done && (it.done_at ?? '').slice(0, 10) >= limite)
        .map(({ it, cle }) => ({
          cle,
          tooth: it.tooth,
          label: it.label,
          amount: Number(it.unit_price) * (it.quantity || 1),
          jour: (it.done_at ?? '').slice(0, 10),
        }))
        .sort((a, b) => b.jour.localeCompare(a.jour))
    } catch {
      return []
    }
  }

  /** Une ligne construite à partir d'un acte coché. Le code et le tarif
   *  viennent du catalogue : saisis une fois, ils reviennent tout seuls. */
  function ligneDepuis(c: Candidat, cat: CatalogueCabinet = { actes, tarifs, cotations }): Ligne {
    const connu = cat.actes.find((a) => a.label.toLowerCase().replace(/\s+/g, ' ') === c.label.toLowerCase().replace(/\s+/g, ' '))
    // Le code : celui que le cabinet a déjà posé sur ce libellé, sinon celui
    // du catalogue officiel quand le libellé est le sien.
    const code = connu?.code || codeDuLibelle(c.label, ACTES_DENTAIRES) || ''
    const cote = code ? ligneCotee(code, { tarifs: cat.tarifs, cotations: cat.cotations, label: c.label }) : null
    return {
      ...LIGNE_VIDE,
      origine: c.cle,
      tooth: c.tooth ?? '',
      code: cote?.code ?? '',
      label: c.label,
      // Le prix du plan de traitement est celui que le patient a accepté :
      // il passe devant la mémoire des tarifs.
      amount: String(c.amount || cote?.amount || connu?.amount || ''),
      acteDate: c.jour,
      lettreCle: cote?.lettreCle || (dental ? 'D' : ''),
      coefficient: cote?.coefficient ?? '',
      valeurCle: cote?.valeurCle ?? '',
    }
  }

  /** Une ligne prête pour un code : cotation officielle, dernier tarif. */
  function ligneDuCode(code: string, jour: string, cat: CatalogueCabinet, extra: { tooth?: string; montant?: number | null; label?: string } = {}): Ligne {
    const cote = ligneCotee(code, { tarifs: cat.tarifs, cotations: cat.cotations, montant: extra.montant, label: extra.label })
    return { ...LIGNE_VIDE, ...cote, tooth: extra.tooth ?? '', acteDate: jour }
  }

  /** Les soins que le schéma dentaire a vus RÉALISER pendant ce rendez-vous. */
  async function actesDuSchema(): Promise<{ tooth: string; code: string }[]> {
    if (!dental || !appointmentId) return []
    try {
      const res = await fetch(`/api/dental/${encodeURIComponent(patientId)}`)
      if (!res.ok) return []
      const d = (await res.json()) as { history?: ToothEvent[] }
      return actesDeLaSeance(d.history ?? [], appointmentId)
    } catch {
      return []
    }
  }

  /** Les clichés du patient, lus seulement si personne ne nous les a donnés
   *  et seulement à l'ouverture de la feuille : un écran de consultation ne
   *  doit pas payer cette requête tant qu'on n'établit rien.
   *
   *  Une lecture en échec — la v94 n'est pas passée — laisse la liste vide, ce
   *  qui n'affirme rien : `alertesFeuille` ne conclut à la radio manquante que
   *  sur une imagerie réellement présente. */
  async function chargerCliches() {
    const { data, error } = await lireSansRetires((f) => {
      let q = createClient()
        .from('patient_documents')
        .select('id, file_path, file_name, file_type, file_size, created_at, dents, type_image, date_examen')
        .eq('patient_id', patientId)
        .not('type_image', 'is', null)
      if (f) q = q.is('archive_le', null)
      return q
    })
    if (!error) setImagesLues((data ?? []) as ImageDentaire[])
  }

  /** Première ouverture : on charge les actes terminés et on coche ceux du
   *  jour. Le praticien décoche ce qui ne part pas sur cette feuille. */
  async function ouvrir() {
    setOuvert(true)
    if (images === null) chargerCliches()
    if (lignes.length > 0 || candidats.length > 0) return

    // Les actes cochés dans la liste : ce sont EUX, et eux seuls.
    if (actesChoisis && actesChoisis.length > 0) {
      const cat = await chargerCatalogueActes()
      setLignes(actesChoisis.map((a) => {
        const tooth = a.dents.join(' ')
        // Le prix de l'acte est celui que le patient paie : il passe devant
        // la mémoire des tarifs, que `ligneCotee` consulterait d'abord.
        return a.code && cotationDe(a.code)
          ? { ...ligneDuCode(a.code, a.date, cat, { tooth, montant: a.prix, label: a.libelle }), amount: String(a.prix || '') }
          : { ...LIGNE_VIDE, tooth, code: a.code ?? '', label: a.libelle, amount: String(a.prix || ''), acteDate: a.date, lettreCle: dental ? 'D' : '' }
      }))
      return
    }
    // Tout est relu ici, ensemble : le catalogue du cabinet (ses tarifs, ses
    // cotations), le plan de traitement, et le schéma dentaire de la séance.
    // La feuille s'ouvre avec ses lignes PRÊTES — code, lettre clé,
    // coefficient, valeur de la clé, montant — et non avec un libellé à
    // compléter.
    const [cat, liste, duSchema] = await Promise.all([chargerCatalogueActes(), chargerCandidats(), actesDuSchema()])
    setCandidats(liste)
    const aujourdhui = new Date().toLocaleDateString('en-CA')

    // 1. Les actes du plan de traitement cochés « fait » aujourd'hui.
    const prets: Ligne[] = liste.filter((c) => c.jour === aujourdhui).map((c) => ligneDepuis(c, cat))

    // 2. Les soins réalisés sur le schéma pendant la séance — sauf ceux que le
    //    plan a déjà portés (même dent, même code).
    for (const a of duSchema) {
      if (prets.some((l) => l.tooth === a.tooth && l.code.toUpperCase() === a.code)) continue
      prets.push(ligneDuCode(a.code, aujourdhui, cat, { tooth: a.tooth }))
    }

    // 3. Rien de noté ? L'acte que le MOTIF du rendez-vous laisse prévoir —
    //    le premier de sa liste ; les autres restent proposés au-dessus.
    if (prets.length === 0) {
      const prevu = actesSuggeres(motif)[0]
      const montantRdv = suggestions.length === 1 ? suggestions[0].amount : null
      if (prevu) {
        prets.push(ligneDuCode(prevu.code, aujourdhui, cat, { montant: montantRdv }))
      } else if (liste.length === 0 && suggestions.length > 0) {
        // Ni plan, ni schéma, ni motif connu : ce que le serveur avait
        // préparé, coté quand le libellé est celui d'un acte du catalogue.
        for (const sg of suggestions) {
          const code = codeDuLibelle(sg.label, ACTES_DENTAIRES)
          prets.push(code
            ? ligneDuCode(code, aujourdhui, cat, { tooth: sg.tooth ?? '', montant: sg.amount, label: sg.label })
            : { ...LIGNE_VIDE, tooth: sg.tooth ?? '', label: sg.label, amount: String(sg.amount || ''), acteDate: aujourdhui, lettreCle: dental ? 'D' : '' })
        }
      }
    }
    if (prets.length > 0) setLignes(prets)
  }

  // Ouverture demandée de l'extérieur : on ouvre, puis on amène l'encart sous
  // les yeux. Sans le défilement, le praticien cliquerait sur un bouton de la
  // colonne de droite et rien ne bougerait à l'écran.
  useEffect(() => {
    if (declencheur === 0 || ouvert) return
    ouvrir()
    // Dans une fenêtre, l'encart est déjà sous les yeux : le faire défiler
    // ferait bouger la page qui se trouve DERRIÈRE.
    if (!enFenetre) bloc.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    // `ouvrir` lit l'état du moment : le relancer à chaque rendu rechargerait
    // les actes cochés et effacerait la saisie en cours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [declencheur])

  /** Un acte coché au catalogue devient une ligne de la feuille.
   *
   *  Le code et la lettre clé viennent du catalogue, le tarif du dernier
   *  qu'on a pratiqué pour cet acte. La dent reste vide : c'est la seule
   *  chose que le logiciel ne peut pas savoir, et `alertesFeuille` la
   *  réclamera avant l'impression quand l'acte l'exige. */
  function ajouterActe(acte: ActeDentaire, montant?: number) {
    // Le tarif vient de l'appelant quand il le connaît ; sinon on le cherche
    // ici, par code. Deux chemins mènent à cette fonction — la liste d'actes
    // et les raccourcis — et aucun ne doit poser une case vide sur un acte
    // dont le prix est connu.
    const cote = ligneCotee(acte.code, { tarifs, cotations, montant, label: acte.libelle })
    setLignes((prev) => [...prev, {
      ...LIGNE_VIDE,
      ...cote,
      acteDate: new Date().toLocaleDateString('en-CA'),
    }])
  }

  /** Cocher ou décocher un acte terminé. Décocher n'efface que la ligne qui
   *  en vient : un acte tapé à la main reste. */
  function basculer(c: Candidat) {
    setLignes((prev) => (
      prev.some((l) => l.origine === c.cle)
        ? prev.filter((l) => l.origine !== c.cle)
        : [...prev, ligneDepuis(c)]
    ))
  }

  function majLigne(i: number, champ: keyof Ligne, valeur: string) {
    setLignes((prev) => prev.map((l, j) => {
      if (j !== i) return l
      const maj = { ...l, [champ]: valeur }
      // Un code tapé à la main reçoit sa cotation officielle — sans écraser
      // ce que le praticien a déjà écrit dans les autres cases.
      if (champ === 'code' && cotationDe(valeur)) {
        const cote = ligneCotee(valeur, { tarifs, cotations })
        maj.lettreCle = l.lettreCle && l.lettreCle !== 'D' ? l.lettreCle : cote.lettreCle
        maj.coefficient = l.coefficient || cote.coefficient
        maj.valeurCle = l.valeurCle || cote.valeurCle
        maj.amount = l.amount || cote.amount
        maj.label = l.label || cote.label
      }
      return maj
    }))
  }

  /** Acte choisi dans le catalogue : code et montant suivent, sans écraser ce
   *  que le praticien a déjà tapé. */
  function choisirActe(i: number, label: string) {
    setLignes((prev) => prev.map((l, j) => {
      if (j !== i) return l
      const connu = actes.find((a) => a.label.toLowerCase().replace(/\s+/g, ' ') === label.trim().toLowerCase().replace(/\s+/g, ' '))
      const code = l.code || connu?.code || ''
      // Le tarif par CODE passe devant celui du libellé : deux libellés
      // voisins (« Composite », « Composite 1 face ») portent le même code et
      // le même prix, et c'est le code qui fait foi sur la feuille.
      const memorise = code ? tarifs[code.toUpperCase()] : undefined
      const cote = code ? ligneCotee(code, { tarifs, cotations }) : null
      return {
        ...l,
        label,
        code,
        amount: l.amount || (memorise ? String(memorise) : '') || (connu ? String(connu.amount) : '') || (cote?.amount ?? ''),
        lettreCle: l.lettreCle && l.lettreCle !== 'D' ? l.lettreCle : (cote?.lettreCle || l.lettreCle),
        coefficient: l.coefficient || (cote?.coefficient ?? ''),
        valeurCle: l.valeurCle || (cote?.valeurCle ?? ''),
      }
    }))
  }

  /** Enregistrer la feuille — et ouvrir le document si on a demandé à
   *  l'imprimer. Les deux boutons passent par ici : une feuille ne s'imprime
   *  pas sans exister, c'est le même geste pour la base. */
  async function etablir(imprimer: boolean) {
    const items = lignes
      .filter((l) => l.label.trim())
      .map((l) => ({
        tooth: l.tooth || null,
        code: l.code || null,
        label: l.label.trim(),
        amount: Number(String(l.amount || '0').replace(',', '.')),
        acte_date: l.acteDate || null,
        lettre_cle: l.lettreCle || null,
        coefficient: l.coefficient || null,
        valeur_cle: l.valeurCle || null,
      }))
    if (items.length === 0) { alert('Cochez au moins un acte.'); return }
    setBusy(true)
    try {
      const res = await fetch('/api/feuilles-soins', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patient_id: patientId, appointment_id: appointmentId, items,
          insurer: organismeChoisi || null,
          nature, types_soins: typesSoins, entente_no: ententeNo.trim() || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { alert(data.error || "La feuille n'a pas pu être établie."); return }
      setLignes([]); setCandidats([]); setTypesSoins([]); setEntenteNo(''); setNature('execution')
      setOuvert(false)
      await charger(toutCharge)
      // Le tarif qu'on vient de taper entre dans la mémoire des prix tout de
      // suite : il doit revenir dès la feuille suivante, pas au prochain
      // chargement de l'écran.
      chargerCatalogueActes()
      if (imprimer) window.open(`/feuille-soins/${data.id}`, '_blank', 'noopener')
      if (data.id) onEtablie?.(String(data.id))
      onFerme?.()
    } finally {
      setBusy(false)
    }
  }

  async function supprimer(f: Feuille) {
    if (!confirm('Supprimer cette feuille de soins ?')) return
    const res = await fetch(`/api/feuilles-soins/${f.id}`, { method: 'DELETE' })
    if (res.ok) {
      setFeuilles((prev) => prev.filter((x) => x.id !== f.id))
      setNombreFeuilles((n) => Math.max(0, n - 1))
    }
  }

  if (!activee) return null

  const total = totalFeuille(lignes.map((l) => ({ amount: l.amount })))
  /** Combien de feuilles anciennes attendent derrière le bouton. */
  const restantes = Math.max(0, nombreFeuilles - feuilles.length)

  // Ce qui ferait revenir le dossier, calculé à chaque frappe sur les lignes
  // retenues. Rien n'est bloqué : le praticien connaît son dossier mieux que
  // le logiciel, et une alerte fausse qui empêche d'imprimer est pire que pas
  // d'alerte du tout.
  const aujourdhui = new Date().toLocaleDateString('en-CA')
  const alertes: AlerteFeuille[] = ouvert && organisme
    ? alertesFeuille({
        organisme,
        actes: lignes.filter((l) => l.label.trim()).map((l) => ({
          tooth: l.tooth || null,
          code: l.code || null,
          label: l.label.trim(),
          amount: Number(String(l.amount || '0').replace(',', '.')),
          acte_date: l.acteDate || null,
          lettre_cle: l.lettreCle || null,
          coefficient: l.coefficient || null,
          valeur_cle: l.valeurCle || null,
        })),
        jourFeuille: aujourdhui,
        aujourdhui,
        images: cliches,
        inpe,
        ententePrealable: nature === 'entente_prealable',
        dateNaissance,
        ententeNo,
      })
    : []

  return (
    <div ref={bloc} className={enFenetre ? '' : 'bg-white border border-gray-100 rounded-xl p-4'}>
      {!enFenetre && (
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-primary-600 flex items-center gap-1.5">
            <FileSpreadsheet className="h-4 w-4" /> Feuille de soins
            {mutuelle && <span className="text-[11px] font-medium text-gray-400">· {mutuelle}</span>}
          </h3>
          {!ouvert && (
            <Button size="sm" variant="outline" onClick={ouvrir}>
              <Plus className="h-4 w-4 mr-1" /> Établir
            </Button>
          )}
        </div>
      )}

      {ouvert && (
        <div className="space-y-3 mb-4">
          {/* ── Pour quel organisme ? ─────────────────────────────────────
              Première question, et la seule qui change le document : c'est
              elle qui décide si l'on imprime l'imprimé de la CNSS, celui du
              CNOPS, de RMA, des FAR, ou la feuille neutre de MonRDV. */}
          <div className={`rounded-lg p-2.5 ${organisme || mutuelle ? 'bg-gray-50' : 'bg-amber-50 border border-amber-200'}`}>
            {/* La mutuelle est déjà sur la fiche du patient : on l'annonce,
                on ne la redemande pas. Redemander à chaque consultation un
                renseignement déjà donné, c'est faire ressaisir — et donner
                une occasion de se tromper. Le bouton « Changer » est là
                pour le patient qui a changé de couverture, ou pour la
                consultation qui part sur une autre caisse. */}
            {mutuelle && !changerOrganisme ? (
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-gray-600">
                  <span className="font-semibold text-gray-700">{organismeChoisi}</span>
                  <span className="text-gray-400"> · repris de la fiche du patient</span>
                </p>
                <button onClick={() => setChangerOrganisme(true)}
                  className="text-[11px] text-primary-600 hover:underline shrink-0">
                  Changer
                </button>
              </div>
            ) : (
              <>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Organisme — il commande le formulaire imprimé
                </label>
                <select value={organismeChoisi} onChange={(e) => setOrganismeChoisi(e.target.value)}
                  className={`${inputCls} w-full bg-white`}>
                  <option value="">— à choisir —</option>
                  {ORGANISMES.map((o) => <option key={o.cle} value={o.nom}>{o.nom}</option>)}
                  {/* L'organisme déjà inscrit sur la fiche, s'il sort de la liste :
                      une saisie libre d'hier ne doit pas disparaître du menu. */}
                  {organismeChoisi && !ORGANISMES.some((o) => o.nom === organismeChoisi) && (
                    <option value={organismeChoisi}>{organismeChoisi}</option>
                  )}
                </select>
              </>
            )}
            {!organisme && (
              <p className="text-[11px] text-amber-700 mt-1">
                Sans organisme, aucune feuille de soins ne sort : il n&apos;y a pas de
                formulaire à remplir.
              </p>
            )}
            {/* Ce qui va sortir, dit AVANT de cliquer. Chaque caisse a DEUX
                imprimés, un par profession : promettre à un généraliste « le
                formulaire CNSS » quand on n'a que celui du dentiste lui
                ferait découvrir un schéma de dents devant son patient. */}
            {organisme && imprimeDisponible(organisme, dental) && (
              <p className="text-[11px] text-gray-500 mt-1">
                Le formulaire {organisme.nom} {dental ? 'dentaire' : 'médecin'} sortira rempli,
                prêt à imprimer sur une A4 blanche.
              </p>
            )}
            {organisme && !imprimeDisponible(organisme, dental) && (
              <p className="text-[11px] text-amber-700 mt-1">
                MonRDV ne détient pas l&apos;imprimé {organisme.imprimes.length > 0 ? (dental ? 'dentaire ' : 'médecin ') : ''}
                de «&nbsp;{organisme.nom}&nbsp;» : la feuille sera marquée « indisponible », et c&apos;est
                le formulaire papier de la caisse qu&apos;il faudra remplir.
              </p>
            )}
            {!mutuelle && organismeChoisi && (
              <p className="text-[11px] text-gray-400 mt-1">
                Il sera aussi inscrit sur la fiche du patient : vous ne le choisirez qu&apos;une fois.
              </p>
            )}
          </div>

          {/* ── Ce qui part sur la feuille ──────────────────────────────── */}
          <div>
            <p className="text-[11px] font-semibold text-gray-500 mb-1.5">
              Actes terminés — cochez ceux qui partent sur cette feuille
            </p>
            {candidats.length === 0 ? (
              <p className="text-[11px] text-gray-400 italic">
                Aucun acte marqué « réalisé » dans le plan de traitement. Ajoutez-les ci-dessous.
              </p>
            ) : (
              <ul className="border border-gray-100 rounded-lg divide-y divide-gray-50 max-h-56 overflow-auto">
                {candidats.map((c) => {
                  const coche = lignes.some((l) => l.origine === c.cle)
                  // Indice, pas verdict : deux séances identiques sur la même
                  // dent existent. On signale, on n'empêche pas.
                  const deja = feuilles.some((f) => (f.items ?? []).some(
                    (i) => (i.tooth ?? '') === (c.tooth ?? '') && i.label === c.label,
                  ))
                  return (
                    <li key={c.cle}>
                      <label className="flex items-center gap-2 px-2 py-1.5 cursor-pointer hover:bg-gray-50">
                        <input type="checkbox" checked={coche} onChange={() => basculer(c)}
                          className="h-3.5 w-3.5 accent-primary-600" />
                        {c.tooth && (
                          <span className="text-[10px] font-semibold text-gray-500 tabular-nums w-6 shrink-0">{c.tooth}</span>
                        )}
                        <span className="text-xs text-gray-800 truncate flex-1">{c.label}</span>
                        {deja && !coche && (
                          <span className="text-[9.5px] text-amber-600 shrink-0">déjà porté sur une feuille</span>
                        )}
                        <span className="text-[10px] text-gray-400 tabular-nums shrink-0">{formatDateShort(c.jour)}</span>
                        <span className="text-xs font-medium text-gray-700 tabular-nums shrink-0 w-16 text-right">
                          {c.amount.toLocaleString('fr-FR')} DH
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* ── Le catalogue coté ────────────────────────────────────────
              Là où le praticien dit ce qu'il a fait. Le code de nomenclature
              ne se tape plus : il vient avec l'acte. */}
          {dental && (
            <ChoixActesNgap
              suggeres={actesSuggeres(motif)}
              motif={motif}
              recents={recents}
              tarifs={tarifs}
              onChoisir={ajouterActe}
              dejaChoisis={lignes.map((l) => l.code.toUpperCase()).filter(Boolean)}
            />
          )}

          {/* ── Les lignes retenues, avec ce que le formulaire exige ─────── */}
          {lignes.length > 0 && (
            <div className="space-y-1.5">
              {/* Les intitulés des colonnes : ceux de l'imprimé. Sans eux,
                  « 10 » et « 17,5 » côte à côte ne se distinguent pas. */}
              {/* Dans la fenêtre seulement : dans l'encart du dossier, plus
                  étroit, la ligne passe à la ligne et les intitulés ne
                  tomberaient plus au-dessus de leurs cases. */}
              {enFenetre && <div className="hidden md:flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-gray-400">
                {dental && <span className="w-[68px] shrink-0">Dent</span>}
                <span className="flex-1 min-w-[200px]">Acte</span>
                <span className="w-[125px] shrink-0">Date</span>
                <span className="w-20 shrink-0">Code</span>
                {organisme?.colonneCotation && (
                  <>
                    <span className="w-10 shrink-0 text-center">Lettre</span>
                    <span className="w-16 shrink-0">Coef.</span>
                    {aValeurCle(organisme) && <span className="w-20 shrink-0">Val. clé</span>}
                  </>
                )}
                <span className="w-20 shrink-0">Montant</span>
                <span className="w-3.5 shrink-0" />
              </div>}
              {lignes.map((l, i) => (
                <div key={i} className="flex flex-wrap items-center gap-1.5">
                  {dental && (
                    <select value={l.tooth} onChange={(e) => majLigne(i, 'tooth', e.target.value)}
                      className={`${inputCls} shrink-0 w-[68px] bg-white`} title="Dent (FDI)">
                      <option value="">Dent</option>
                      {/* Un acte de bloc venu de la liste des actes porte
                          plusieurs dents (« 41 31 ») : on les garde telles
                          quelles plutôt que de les perdre. */}
                      {l.tooth && !/^\d{2}$/.test(l.tooth) && <option value={l.tooth}>{l.tooth}</option>}
                      <optgroup label="Haut">{FDI_UPPER.map((n) => <option key={n} value={String(n)}>{n}</option>)}</optgroup>
                      <optgroup label="Bas">{FDI_LOWER.map((n) => <option key={n} value={String(n)}>{n}</option>)}</optgroup>
                      <optgroup label="Lait — haut">{FDI_UPPER_LAIT.map((n) => <option key={n} value={String(n)}>{n}</option>)}</optgroup>
                      <optgroup label="Lait — bas">{FDI_LOWER_LAIT.map((n) => <option key={n} value={String(n)}>{n}</option>)}</optgroup>
                    </select>
                  )}
                  <input value={l.label} onChange={(e) => choisirActe(i, e.target.value)} placeholder="Acte"
                    list="feuille-actes" autoComplete="off" className={`${inputCls} flex-1 min-w-[200px]`}
                    title={l.label} />
                  <input value={l.acteDate} onChange={(e) => majLigne(i, 'acteDate', e.target.value)} type="date"
                    title="Date de cet acte" className={`${inputCls} shrink-0 w-[125px]`} />
                  <input value={l.code} onChange={(e) => majLigne(i, 'code', e.target.value.toUpperCase())}
                    placeholder="Code" title="Code de l'acte (D726…)" className={`${inputCls} shrink-0 w-20 uppercase`} />
                  {/* La cotation : lettre clé, coefficient, valeur de la clé.
                      Trois colonnes distinctes sur le formulaire, et sans
                      elles le dossier revient au cabinet. */}
                  {organisme?.colonneCotation && (
                    <>
                      <input value={l.lettreCle} onChange={(e) => majLigne(i, 'lettreCle', e.target.value.toUpperCase())}
                        placeholder="D" title="Lettre clé" className={`${inputCls} shrink-0 w-10 uppercase text-center`} />
                      <input value={l.coefficient} onChange={(e) => majLigne(i, 'coefficient', e.target.value)} type="number" min="0"
                        placeholder="Coef." title="Coefficient" className={`${inputCls} shrink-0 w-16`} />
                      {/* La valeur de la clé n'a pas sa colonne partout : la
                          feuille médecin de la CNSS a la cotation NGAP et
                          s'arrête là. */}
                      {aValeurCle(organisme) && (
                        <input value={l.valeurCle} onChange={(e) => majLigne(i, 'valeurCle', e.target.value)} type="number" min="0"
                          placeholder="Val. clé" title="Valeur de la clé, en dirhams" className={`${inputCls} shrink-0 w-20`} />
                      )}
                    </>
                  )}
                  <input value={l.amount} onChange={(e) => majLigne(i, 'amount', e.target.value)} type="number" min="0"
                    placeholder="DH" className={`${inputCls} shrink-0 w-20`} />
                  <button onClick={() => setLignes((prev) => prev.filter((_, j) => j !== i))}
                    className="shrink-0 text-gray-300 hover:text-red-500" title="Retirer cette ligne">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <datalist id="feuille-actes">
            {actes.map((a) => (
              <option key={a.label} value={a.label}>{a.code ? `${a.code} · ` : ''}{a.amount} DH</option>
            ))}
          </datalist>

          <div className="flex items-center justify-between gap-2">
            <button onClick={() => setLignes((prev) => [...prev, { ...LIGNE_VIDE, lettreCle: dental ? 'D' : '' }])}
              className="text-xs font-medium text-primary-600 hover:text-primary-700">
              ＋ Ajouter un acte hors plan de traitement
            </button>
            <span className="text-sm font-semibold text-gray-800">Total {total.toLocaleString('fr-FR')} DH</span>
          </div>

          {/* ── Ce que le formulaire de CET organisme demande en plus ────── */}
          {organisme && (organisme.ententePrealable || organisme.typesSoins) && (
            <div className="bg-gray-50 rounded-lg p-2.5 space-y-2">
              {organisme.ententePrealable && (
                <div className="flex flex-wrap items-center gap-2">
                  {/* Les mots de l'imprimé, pas les nôtres : le praticien doit
                      retrouver à l'écran ce qu'il coche sur le papier. */}
                  <span className="text-[11px] font-semibold text-gray-500">Type de déclaration</span>
                  {([
                    ['execution', organisme.motsNature?.execution ?? 'Actes exécutés'],
                    ['entente_prealable', organisme.motsNature?.entente ?? 'Demande d\u2019accord préalable'],
                  ] as const).map(([v, lib]) => (
                    <button key={v} onClick={() => setNature(v)}
                      className={`text-[11px] px-2 py-1 rounded-lg border ${nature === v ? 'bg-primary-500 text-white border-transparent' : 'bg-white text-gray-600 border-gray-200'}`}>
                      {lib}
                    </button>
                  ))}
                </div>
              )}
              {organisme.typesSoins && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-gray-500">Type de soins</span>
                  {organisme.typesSoins.map((t) => (
                    <label key={t.cle} className="flex items-center gap-1 text-[11px] text-gray-700 cursor-pointer">
                      <input type="checkbox" checked={typesSoins.includes(t.cle)} className="h-3.5 w-3.5 accent-primary-600"
                        onChange={() => setTypesSoins((prev) => prev.includes(t.cle) ? prev.filter((x) => x !== t.cle) : [...prev, t.cle])} />
                      {t.label}
                    </label>
                  ))}
                </div>
              )}
              {organisme.numeroEntente && nature === 'execution' && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-gray-500 shrink-0">N° d&apos;entente préalable</span>
                  <input value={ententeNo} onChange={(e) => setEntenteNo(e.target.value)}
                    placeholder="s&apos;il y en a une" className={`${inputCls} w-44`} />
                </div>
              )}
            </div>
          )}

          {/* ── Ce qui ferait revenir le dossier ─────────────────────────── */}
          {alertes.length > 0 && (
            <ul className="space-y-1">
              {alertes.map((al, i) => (
                <li key={i} className={`flex items-start gap-1.5 rounded-lg px-2 py-1.5 text-[11px] border ${
                  al.niveau === 'bloquant' ? 'bg-red-50 border-red-100 text-red-800'
                  : al.niveau === 'attention' ? 'bg-amber-50 border-amber-100 text-amber-800'
                  : 'bg-gray-50 border-gray-100 text-gray-600'}`}>
                  {al.niveau === 'bloquant' ? <XCircle className="h-3.5 w-3.5 shrink-0 mt-px" />
                    : al.niveau === 'attention' ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
                    : <Info className="h-3.5 w-3.5 shrink-0 mt-px" />}
                  <span><span className="font-semibold">{al.titre}.</span> {al.detail}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" onClick={() => etablir(true)} disabled={busy}>
              <Printer className="h-4 w-4 mr-1" />
              {busy ? 'Enregistrement…' : 'Imprimer'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => etablir(false)} disabled={busy}>
              Enregistrer
            </Button>
            <Button size="sm" variant="ghost"
              onClick={() => { setOuvert(false); onFerme?.() }}>Annuler</Button>
            {/* Les deux enregistrent : une feuille ne s'imprime pas sans
                exister. On le dit, plutôt que de laisser croire qu'imprimer
                ne garderait rien. */}
            <span className="text-[11px] text-gray-400 basis-full">
              Les deux enregistrent la feuille ; « Imprimer » ouvre en plus le document.
            </span>
          </div>
        </div>
      )}

      {enFenetre ? null : erreur ? (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-2">
          Les feuilles de ce patient n&apos;ont pas pu être lues. Rechargez la page ; si le message
          revient, la base n&apos;est pas à jour (migration v65).
        </p>
      ) : feuilles.length === 0 ? (
        !ouvert && <p className="text-xs text-gray-400 italic">Aucune feuille établie pour ce patient.</p>
      ) : (
        <ul className="divide-y divide-gray-50">
          {feuilles.map((f) => (
            <li key={f.id} className="flex items-center gap-2 py-2">
              <span className="text-sm text-gray-600 shrink-0">{formatDateShort(f.care_date)}</span>
              <span className="text-xs text-gray-400 truncate flex-1">
                {(f.items ?? []).length} acte{(f.items ?? []).length > 1 ? 's' : ''}
                {f.insurer ? ` · ${f.insurer}` : ''}
              </span>
              {/* Le montant, et rien d'autre. Il y avait ici un menu
                  « Établie / Remise / Remboursée » et un reste à charge : le
                  cabinet ne sait pas ce que l'organisme a versé, et ne
                  l'apprend jamais. Une ligne de feuille dit ce qui est vrai —
                  la date, les actes, la caisse, le montant facturé. */}
              <span className="text-sm font-semibold text-gray-800 shrink-0">
                {Number(f.total).toLocaleString('fr-FR')} DH
              </span>
              <a href={`/feuille-soins/${f.id}`} target="_blank" rel="noopener noreferrer"
                className="text-gray-400 hover:text-primary-600 shrink-0" title="Imprimer">
                <Printer className="h-4 w-4" />
              </a>
              <button onClick={() => supprimer(f)} className="text-gray-300 hover:text-red-500 shrink-0" title="Supprimer">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* ── Les feuilles plus anciennes ───────────────────────────────────
          Le dossier n'ouvre plus sur dix ans d'historique. Les feuilles
          précédentes existent toujours et se chargent d'un clic ; le bouton
          dit combien il y en a, pour qu'on sache ce qu'on va chercher. */}
      {!enFenetre && !erreur && !toutCharge && restantes > 0 && (
        <button
          onClick={chargerHistorique}
          disabled={chargementHistorique}
          className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed
            border-gray-200 px-3 py-2 text-xs text-gray-500 hover:border-gray-300 hover:text-gray-700
            disabled:opacity-60"
        >
          <ChevronDown className="h-3.5 w-3.5" />
          {chargementHistorique
            ? 'Chargement…'
            : restantes === 1
              ? 'Charger la feuille de soins précédente'
              : `Charger les ${restantes} feuilles de soins précédentes`}
        </button>
      )}
    </div>
  )
}
