'use client'

import { useEffect, useState } from 'react'
import { format, addDays, parseISO } from 'date-fns'
import { formatInTimeZone } from 'date-fns-tz'
import { createClient } from '@/lib/supabase/client'
import { isDentalDoctor } from '@/lib/dental'
import { CATEGORIES_ACTES_DENTAIRES } from '@/lib/dentaire'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import type { Doctor, WorkingHours, DaySchedule, ConsultationType } from '@/types'
import { DAY_NAMES_FR, DAY_ORDER, DEFAULT_WORKING_HOURS, SPECIALITES_LIST, VILLES_MAROC, VITAL_DEFS, resolveEnabledVitals, isDermatoDoctor, type VitalDef } from '@/types'
import { COULEURS_MOTIF, couleurMotif, colonneCouleurAbsente } from '@/lib/motifs-couleurs'
import {
  MOTIFS_DENTAIRES, NOMBRE_MOTIFS_DENTAIRES, motifsAInstaller, couleurDeLaFamille,
  grouperParFamille, type FamilleMotifs,
} from '@/lib/motifs-dentaires'
import { MOTIFS_DERMATO, NOMBRE_MOTIFS_DERMATO } from '@/lib/motifs-dermato'
import { Settings, Clock, Copy, Check, ExternalLink, Camera, MapPin, CalendarOff, Plus, Trash2, ListChecks, Activity, X, KeyRound, Eye, EyeOff, AlertTriangle, Paperclip, Layers } from 'lucide-react'
import type { BlockedDate } from '@/types'
import { LogoCabinet } from '@/components/dashboard/LogoCabinet'
import { PhotosCabinet } from '@/components/dashboard/PhotosCabinet'
import ReglageBonLabo from '@/components/dashboard/ReglageBonLabo'
import ReglagePostes from '@/components/dashboard/ReglagePostes'
import ReglageLaboratoires from '@/components/dashboard/ReglageLaboratoires'
import TarifsActes from '@/components/dentaire/TarifsActes'
import { espaceOccupe, formatOctets, QUOTA_DEFAUT_MO } from '@/lib/stockage'

// Intertitre de section.
//
// La page empilait neuf réglages sans le moindre repère : le médecin ne savait
// ni où il se trouvait, ni combien il lui restait à parcourir. Un numéro, un
// titre et une phrase qui dit à quoi sert la section — c'est ce qui permet de
// se situer quand on n'a pas l'habitude d'un écran.
function Groupe({ id, numero, titre, sous }: { id: string; numero: number; titre: string; sous: string }) {
  return (
    <div id={id} className="scroll-mt-24 pt-4 first:pt-0">
      <div className="flex items-center gap-3">
        <span className="w-8 h-8 rounded-full bg-primary-500 text-white text-sm font-bold flex items-center justify-center shrink-0">
          {numero}
        </span>
        <div>
          <h2 className="text-lg font-bold text-gray-900 leading-tight">{titre}</h2>
          <p className="text-sm text-gray-500">{sous}</p>
        </div>
      </div>
    </div>
  )
}

const SOMMAIRE = [
  { id: 'cabinet', numero: 1, titre: 'Votre cabinet' },
  { id: 'rdv',     numero: 2, titre: 'Vos rendez-vous' },
  { id: 'medical', numero: 3, titre: 'Suivi médical' },
  { id: 'compte',  numero: 4, titre: 'Votre compte' },
]

export default function SettingsPage() {
  const [doctor, setDoctor] = useState<Doctor | null>(null)
  const [form, setForm] = useState({
    name: '',
    phone: '',
    whatsapp: '',
    public_email: '',
    specialty: '',
    city: '',
    address: '',
    // Coordonnées du cabinet (v60) — dans `form` et non à côté, pour que le
    // rappel « pensez à enregistrer » les prenne en compte comme le reste.
    latitude: null as number | null,
    longitude: null as number | null,
    // Lien de carte (v61) — alimente le bouton « Y aller » du patient. Posé
    // même quand les coordonnées exactes n'ont pas pu être lues du lien.
    map_url: null as string | null,
    bio: '',
    ice: '',
    inpe: '',
    identifiant_fiscal: '',
    cnom_number: '',
    appointment_duration: 30,
    booking_lead_hours: 3,
    show_prices: true,
    // Liste d'attente (v56) : activée par défaut, comme en base.
    waitlist_enabled: true,
    working_hours: DEFAULT_WORKING_HOURS as WorkingHours,
    has_secretary: false,
    confidential_mode: false,
  })
  // La colonne `waitlist_enabled` existe-t-elle ? Tant que la migration v56
  // n'est pas passée, `select('*')` ne la renvoie pas : on cache alors
  // l'interrupteur ET on ne l'envoie pas à l'enregistrement — une colonne
  // inconnue dans l'UPDATE ferait échouer TOUTE la sauvegarde des Paramètres.
  const [listeAttenteDispo, setListeAttenteDispo] = useState(false)
  // Même précaution pour les coordonnées GPS : tant que la v60 n'est pas
  // passée, on masque le bloc ET on ne l'envoie pas à l'enregistrement.
  const [coordDispo, setCoordDispo] = useState(false)
  // Stockage des documents (v63) : occupé / limite du cabinet, en octets.
  const [stockage, setStockage] = useState<{ occupe: number; limite: number } | null>(null)
  const [carteDispo, setCarteDispo] = useState(false)
  const [lienCarte, setLienCarte] = useState('')
  const [geoEtat, setGeoEtat] = useState<'repos' | 'recherche' | 'erreur'>('repos')
  const [geoErreur, setGeoErreur] = useState('')
  const [loading, setLoading] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([])
  const [newBlockDate, setNewBlockDate] = useState('')
  const [newBlockEndDate, setNewBlockEndDate] = useState('')
  const [newBlockReason, setNewBlockReason] = useState('')
  const [blockLoading, setBlockLoading] = useState(false)
  const [blockDateError, setBlockDateError] = useState('')
  // Changement de mot de passe : le médecin est déjà connecté, il n'a aucune
  // raison de passer par « mot de passe oublié » et de se déconnecter pour ça.
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwVisible, setPwVisible] = useState(false)
  const [pwErreur, setPwErreur] = useState('')
  const [pwOk, setPwOk] = useState(false)
  const [pwLoading, setPwLoading] = useState(false)
  // Empreinte des valeurs enregistrées. Tout écart signifie qu'il reste
  // quelque chose à sauvegarder — et donc qu'il faut le dire au médecin
  // avant qu'il ne quitte la page.
  const [reference, setReference] = useState<string | null>(null)
  const [saveErreur, setSaveErreur] = useState('')
  // Borne des champs date : heure Maroc, jamais l'heure du navigateur
  const aujourdhuiMaroc = formatInTimeZone(new Date(), 'Africa/Casablanca', 'yyyy-MM-dd')
  // Motifs de consultation (durées variables)
  const [consultTypes, setConsultTypes] = useState<ConsultationType[]>([])
  const [newTypeName, setNewTypeName] = useState('')
  const [newTypeDuration, setNewTypeDuration] = useState('30')
  const [newTypePrice, setNewTypePrice] = useState('')
  // Catalogue d'actes (v86) — proposé aux dentistes seulement : un code interne
  // et une catégorie n'ont pas d'usage pour un généraliste, et trois champs de
  // plus dans ses réglages seraient trois champs à ignorer.
  const [newTypeCode, setNewTypeCode] = useState('')
  const [newTypeCategorie, setNewTypeCategorie] = useState('')
  const [newTypeLabo, setNewTypeLabo] = useState(false)
  const [newTypeRdv, setNewTypeRdv] = useState(true)
  const [catalogueKo, setCatalogueKo] = useState(false)
  /** La v98 n'est pas passée : la couleur ne s'enregistre pas, et on le dit
   *  au lieu de laisser le praticien cliquer sur des pastilles sans effet. */
  const [couleurKo, setCouleurKo] = useState(false)
  const [installation, setInstallation] = useState(false)
  // Tous les libellés de motifs du cabinet, SUPPRIMÉS COMPRIS. Un motif
  // supprimé est désactivé, pas effacé : s'il ne comptait pas ici, le
  // catalogue le reposerait à chaque installation, et le praticien qui ne
  // fait pas d'orthodontie verrait revenir ce qu'il vient d'écarter.
  const [nomsMotifs, setNomsMotifs] = useState<{ name: string }[]>([])
  // Le catalogue d'actes est une affaire de dentiste : lui seul range ses
  // soins par catégorie et leur donne un code interne.
  const estDentiste = isDentalDoctor([doctor?.specialty, ...((doctor?.specialties as string[] | null) ?? [])])
  // Le dermatologue a, lui aussi, sa courte liste de motifs prête à poser.
  const estDermato = isDermatoDoctor([doctor?.specialty, ...((doctor?.specialties as string[] | null) ?? [])])
  const [typeLoading, setTypeLoading] = useState(false)
  // Constantes vitales suivies (clés VITAL_DEFS)
  const [enabledVitals, setEnabledVitals] = useState<string[]>([])
  // Constantes personnalisées créées par le médecin
  const [customVitals, setCustomVitals] = useState<VitalDef[]>([])
  const [newVitalLabel, setNewVitalLabel] = useState('')
  const [newVitalUnit, setNewVitalUnit] = useState('')
  // Spécialités additionnelles (en plus de la principale)
  const [extraSpecs, setExtraSpecs] = useState<string[]>([])
  const [specPickerKey, setSpecPickerKey] = useState(0)
  const supabase = createClient()

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase
        .from('doctors')
        .select('*')
        .eq('email', user.email)
        .single()
      if (data) {
        setDoctor(data)
        setPhotoUrl(data.photo_url ?? null)
        const formCharge = {
          name: data.name,
          phone: data.phone ?? '',
          whatsapp: data.whatsapp ?? '',
          public_email: data.public_email ?? '',
          specialty: data.specialty ?? '',
          city: data.city ?? '',
          address: data.address ?? '',
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          map_url: data.map_url ?? null,
          bio: data.bio ?? '',
          ice: data.ice ?? '',
          inpe: data.inpe ?? '',
          identifiant_fiscal: data.identifiant_fiscal ?? '',
          cnom_number: data.cnom_number ?? '',
          appointment_duration: data.appointment_duration,
          booking_lead_hours: data.booking_lead_hours ?? 3,
          show_prices: data.show_prices ?? true,
          waitlist_enabled: data.waitlist_enabled ?? true,
          working_hours: data.working_hours ?? DEFAULT_WORKING_HOURS,
          has_secretary: !!data.has_secretary,
          confidential_mode: !!data.confidential_mode,
        }
        const vitalsCharges = resolveEnabledVitals(data.enabled_vitals, data.specialty)
        const customCharges = ((data.custom_vitals as VitalDef[] | null) ?? [])
        const extraCharges = ((data.specialties as string[] | null) ?? [data.specialty]).filter((s) => s && s !== data.specialty)
        setForm(formCharge)
        setListeAttenteDispo(Object.prototype.hasOwnProperty.call(data, 'waitlist_enabled'))
        setCoordDispo(Object.prototype.hasOwnProperty.call(data, 'latitude'))
        // La limite est figée côté base (verrou de la fiche praticien) : on
        // ne fait que l'afficher. Tant que la v63 n'est pas passée, la
        // colonne est absente et on retombe sur le quota par défaut.
        espaceOccupe(supabase, data.id).then((occupe) => setStockage({
          occupe, limite: (data.storage_limit_mb ?? QUOTA_DEFAUT_MO) * 1024 * 1024,
        })).catch(() => {})
        setCarteDispo(Object.prototype.hasOwnProperty.call(data, 'map_url'))
        setEnabledVitals(vitalsCharges)
        setCustomVitals(customCharges)
        setExtraSpecs(extraCharges)
        setReference(JSON.stringify({ f: formCharge, v: vitalsCharges, c: customCharges, e: extraCharges }))

        // Charge les dates bloquées
        const { data: blocked } = await supabase
          .from('blocked_dates')
          .select('*')
          .eq('doctor_id', data.id)
          .order('date', { ascending: true })
        setBlockedDates(blocked ?? [])

        // Charge les motifs de consultation
        const { data: types } = await supabase
          .from('consultation_types')
          .select('*')
          .eq('doctor_id', data.id)
          .eq('active', true)
          .order('created_at', { ascending: true })
          // Second critère OBLIGATOIRE : les motifs du catalogue (v86) ont été
          // créés d'un bloc et portent la MÊME date de création. À égalité,
          // PostgreSQL rend les lignes dans l'ordre où il les trouve sur le
          // disque — et une modification déplace la ligne. Sans ce départage,
          // donner une couleur à un motif le faisait sauter ailleurs dans la
          // liste, sous le doigt de celui qui venait de cliquer.
          .order('name', { ascending: true })
        setConsultTypes(types ?? [])

        const { data: noms } = await supabase
          .from('consultation_types')
          .select('name')
          .eq('doctor_id', data.id)
        setNomsMotifs((noms ?? []) as { name: string }[])
      }
    }
    load()
  }, [])

  // POSER LE CATALOGUE DENTAIRE.
  //
  // Rejouable : on ne pose que ce qui manque, en comparant les libellés sans
  // accents ni casse (voir lib/motifs-dentaires.ts). Un cabinet qui a déjà son
  // « detartrage » n'en récolte pas un second.
  //
  // Aucun tarif n'est écrit : les honoraires dentaires sont libres au Maroc, et
  // un prix proposé par le logiciel serait lu comme une référence.
  async function handleInstallerCatalogue(catalogue: FamilleMotifs[]) {
    if (!doctor) return
    const manquants = motifsAInstaller([...nomsMotifs, ...consultTypes], catalogue)
    if (manquants.length === 0) return
    setInstallation(true)
    const base = manquants.map((m) => ({
      doctor_id: doctor.id,
      name: m.nom,
      duration_minutes: m.minutes,
      default_price: null,
    }))
    const complet = manquants.map((m, i) => ({
      ...base[i],
      categorie: m.categorie,
      couleur: m.couleur,
      labo: m.labo ?? false,
      // `rdv` = réservable EN LIGNE. Les séances techniques restent au
      // cabinet : un patient ne prend pas rendez-vous pour un essayage.
      rdv: m.enLigne ?? false,
      acte: false,
    }))

    let { data, error } = await supabase.from('consultation_types').insert(complet).select()
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      // Base sans la v86 ou la v98 : on pose quand même les motifs et leurs
      // durées, et on DIT ce qui manque, plutôt que de ne rien poser du tout.
      const repli = await supabase.from('consultation_types').insert(base).select()
      data = repli.data; error = repli.error
      if (!error) { setCatalogueKo(true); setCouleurKo(true) }
    }
    setInstallation(false)
    if (error || !data) {
      alert("Le catalogue n'a pas pu être installé. Réessayez dans un instant.")
      return
    }
    const poses = [...data].sort((a, b) => String(a.name).localeCompare(String(b.name), 'fr'))
    setConsultTypes((prev) => [...prev, ...poses])
    setNomsMotifs((prev) => [...prev, ...poses.map((m) => ({ name: String(m.name) }))])
  }

  // Réservable en ligne, ou posé par le cabinet seulement.
  async function handleRdvConsultType(id: string, rdv: boolean) {
    const avant = consultTypes.find((t) => t.id === id)?.rdv ?? null
    setConsultTypes((prev) => prev.map((t) => (t.id === id ? { ...t, rdv } : t)))
    const { error } = await supabase.from('consultation_types').update({ rdv }).eq('id', id)
    if (!error) return
    setConsultTypes((prev) => prev.map((t) => (t.id === id ? { ...t, rdv: avant } : t)))
    if (error.code === '42703' || error.code === 'PGRST204') setCatalogueKo(true)
    else alert("Ce réglage n'a pas pu être enregistré.")
  }

  async function handleAddConsultType() {
    if (!doctor || !newTypeName.trim()) return
    setTypeLoading(true)
    const priceNum = parseFloat(newTypePrice.replace(',', '.'))
    const base = {
      doctor_id: doctor.id,
      name: newTypeName.trim().substring(0, 80),
      duration_minutes: parseInt(newTypeDuration, 10) || 30,
      default_price: !isNaN(priceNum) && priceNum >= 0 ? priceNum : null,
    }
    // Les colonnes du catalogue ne partent QUE si le dentiste les a remplies.
    // Les envoyer sur une base où la v86 n'est pas passée ferait échouer la
    // création d'un motif, c'est-à-dire casser un écran qui marchait.
    const enrichi = estDentiste ? {
      ...base,
      code: newTypeCode.trim() || null,
      categorie: newTypeCategorie.trim() || null,
      labo: newTypeLabo,
      rdv: newTypeRdv,
    } : base

    let { data, error } = await supabase.from('consultation_types').insert(enrichi).select().single()
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      // Migration absente : on réessaie sans le catalogue et on le DIT.
      const retry = await supabase.from('consultation_types').insert(base).select().single()
      data = retry.data; error = retry.error
      if (!error) setCatalogueKo(true)
    }
    setTypeLoading(false)
    if (!error && data) {
      setConsultTypes((prev) => [...prev, data])
      setNewTypeName('')
      setNewTypeDuration('30')
      setNewTypePrice('')
      setNewTypeCode('')
      setNewTypeCategorie('')
      setNewTypeLabo(false)
      setNewTypeRdv(true)
    } else if (error) {
      alert(error.code === '23505'
        ? 'Ce code est déjà utilisé par un autre acte de votre cabinet.'
        : 'L’enregistrement de l’acte a échoué.')
    }
  }

  /** Donner — ou retirer — sa couleur à un motif.
   *
   *  Reprendre la même teinte l'enlève : c'est le geste qu'on essaie d'abord
   *  quand on veut revenir en arrière, et il n'y a rien à expliquer. */
  async function handleCouleurConsultType(id: string, cle: string) {
    const actuel = consultTypes.find((t) => t.id === id)
    const couleur = actuel?.couleur === cle ? null : cle
    // On peint tout de suite : une pastille qui attend l'aller-retour du
    // serveur donne l'impression que le clic n'a pas pris.
    setConsultTypes((prev) => prev.map((t) => (t.id === id ? { ...t, couleur } : t)))
    const { error } = await supabase.from('consultation_types').update({ couleur }).eq('id', id)
    if (!error) return
    // Échec : on remet la pastille où elle était. Un réglage qui ment est
    // pire qu'un réglage absent.
    setConsultTypes((prev) => prev.map((t) => (t.id === id ? { ...t, couleur: actuel?.couleur ?? null } : t)))
    if (colonneCouleurAbsente(error)) setCouleurKo(true)
    else alert('La couleur n’a pas pu être enregistrée.')
  }

  async function handleRemoveConsultType(id: string) {
    // Désactivation (pas de suppression) : les anciens RDV gardent leur motif
    const { error: descErr } = await supabase.from('consultation_types').update({ active: false }).eq('id', id)
    if (descErr) { alert(descErr.message || 'La suppression du motif a échoué.'); return }
    setConsultTypes((prev) => prev.filter((t) => t.id !== id))
  }

  function updateDaySchedule(day: keyof WorkingHours, field: keyof DaySchedule, value: string | boolean) {
    setForm((prev) => ({
      ...prev,
      working_hours: {
        ...prev.working_hours,
        [day]: { ...prev.working_hours[day], [field]: value },
      },
    }))
  }

  // Récupère les pauses d'un jour (nouveau format breaks[] + ancien breakStart/breakEnd)
  function getBreaks(day: keyof WorkingHours): { start: string; end: string }[] {
    const d = form.working_hours[day]
    if (d.breaks && d.breaks.length > 0) return d.breaks
    if (d.breakStart && d.breakEnd) return [{ start: d.breakStart, end: d.breakEnd }]
    return []
  }

  function setBreaks(day: keyof WorkingHours, breaks: { start: string; end: string }[]) {
    setForm((prev) => {
      const d = { ...prev.working_hours[day], breaks }
      // Nettoie l'ancien format pour éviter toute ambiguïté
      delete (d as { breakStart?: string }).breakStart
      delete (d as { breakEnd?: string }).breakEnd
      return { ...prev, working_hours: { ...prev.working_hours, [day]: d } }
    })
  }

  function addBreak(day: keyof WorkingHours) {
    setBreaks(day, [...getBreaks(day), { start: '13:00', end: '15:00' }])
  }

  function removeBreak(day: keyof WorkingHours, index: number) {
    setBreaks(day, getBreaks(day).filter((_, i) => i !== index))
  }

  function updateBreak(day: keyof WorkingHours, index: number, field: 'start' | 'end', value: string) {
    setBreaks(day, getBreaks(day).map((b, i) => (i === index ? { ...b, [field]: value } : b)))
  }

  /**
   * Transforme le lien collé par le médecin en coordonnées GPS.
   *
   * On ne lui demande jamais une latitude : il colle ce que le bouton
   * « Partager » de Google Maps lui a donné, et le serveur s'occupe du reste
   * (les liens courts maps.app.goo.gl ne contiennent aucune coordonnée et
   * doivent être suivis, ce que le navigateur ne peut pas faire).
   */
  async function localiserCabinet() {
    if (!lienCarte.trim()) return
    setGeoEtat('recherche')
    setGeoErreur('')
    try {
      const rep = await fetch('/api/geo/resoudre', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lien: lienCarte }),
      })
      const data = await rep.json()
      if (!rep.ok) {
        setGeoEtat('erreur')
        setGeoErreur(data.error ?? 'Lien non reconnu.')
        return
      }
      // Rangé dans `form` : le rappel « pensez à enregistrer » s'allume, et
      // rien n'est écrit en base avant que le médecin ne clique lui-même.
      //
      // `mapUrl` est le résultat principal — il suffit au bouton « Y aller ».
      // Les coordonnées, elles, ne sont pas toujours lisibles d'un lien
      // partagé depuis une recherche : leur absence n'est pas un échec.
      setForm((f) => ({
        ...f,
        map_url: data.mapUrl ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
      }))
      setLienCarte('')
      setGeoEtat('repos')
    } catch {
      setGeoEtat('erreur')
      setGeoErreur('Connexion impossible. Réessayez.')
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!doctor) return
    setSaveErreur('')
    setLoading(true)

    try {
      const { error } = await supabase
        .from('doctors')
        .update({
          name: form.name,
          phone: form.phone,
          whatsapp: form.whatsapp.trim() || null,
          public_email: form.public_email.trim() || null,
          specialty: form.specialty,
          specialties: Array.from(new Set([form.specialty, ...extraSpecs])).filter(Boolean),
          city: form.city,
          address: form.address,
          bio: form.bio || null,
          ice: form.ice.trim() || null,
          inpe: form.inpe.trim() || null,
          cnom_number: form.cnom_number.trim() || null,
          enabled_vitals: enabledVitals,
          custom_vitals: customVitals,
          appointment_duration: form.appointment_duration,
          booking_lead_hours: form.booking_lead_hours,
          show_prices: form.show_prices,
          ...(listeAttenteDispo ? { waitlist_enabled: form.waitlist_enabled } : {}),
          ...(coordDispo ? { latitude: form.latitude, longitude: form.longitude } : {}),
          ...(carteDispo ? { map_url: form.map_url } : {}),
          working_hours: form.working_hours,
          has_secretary: form.has_secretary,
          confidential_mode: form.confidential_mode,
        })
        .eq('id', doctor.id)

      // L'identifiant fiscal arrive avec la v95. Enregistré À PART, pour
      // qu'une migration en retard ne fasse pas échouer TOUS les paramètres :
      // le médecin verrait « L'enregistrement a échoué » sur un changement
      // d'adresse sans comprendre pourquoi.
      if (!error) {
        const { error: errFisc } = await supabase
          .from('doctors')
          .update({ identifiant_fiscal: form.identifiant_fiscal.trim() || null })
          .eq('id', doctor.id)
        if (errFisc && errFisc.code !== '42703' && errFisc.code !== 'PGRST204') {
          console.error('[Paramètres] identifiant fiscal non enregistré :', errFisc.message)
        }
      }

      if (error) {
        // Sans ce message, un échec laissait le médecin convaincu d'avoir
        // enregistré : rien à l'écran ne distinguait le succès de l'échec.
        setSaveErreur('L’enregistrement a échoué. Vérifiez votre connexion et réessayez.')
      } else {
        setSaveErreur('')
        setReference(empreinte)
        setSaved(true)
        setTimeout(() => setSaved(false), 3000)
      }
    } finally {
      setLoading(false)
    }
  }

  const bookingUrl = doctor
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/dr-${doctor.slug}`
    : ''

  async function copyUrl() {
    await navigator.clipboard.writeText(bookingUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function handleAddBlockedDate() {
    if (!newBlockDate || !doctor) return
    setBlockLoading(true)

    // Construit la liste des dates entre début et fin (incluses).
    // Si pas de date de fin, on bloque juste un seul jour.
    //
    // Arithmétique de calendrier pure : passer par un objet Date puis par
    // toISOString() reculait la date d'un jour depuis tout navigateur à l'est
    // de UTC — donc depuis tout le Maroc. Un congé posé pour le 29 était
    // enregistré le 28.
    const start = newBlockDate
    const end = newBlockEndDate && newBlockEndDate >= newBlockDate ? newBlockEndDate : newBlockDate
    const dates: string[] = []
    for (let d = parseISO(start); d <= parseISO(end); d = addDays(d, 1)) {
      dates.push(format(d, 'yyyy-MM-dd'))
    }

    // Évite les doublons — uniquement avec les congés déjà posés. Un blocage
    // partiel (10h-11h) ne doit pas empêcher de fermer la journée entière.
    const already = new Set(blockedDates.filter((b) => !b.start_time).map((b) => b.date))
    const toInsert = dates
      .filter((d) => !already.has(d))
      .map((d) => ({ doctor_id: doctor.id, date: d, reason: newBlockReason || null }))

    if (toInsert.length === 0) {
      setBlockLoading(false)
      setBlockDateError(dates.length > 1
        ? 'Ces journées sont déjà fermées.'
        : 'Cette journée est déjà fermée.')
      return
    }

    const { data, error } = await supabase
      .from('blocked_dates')
      .insert(toInsert)
      .select()

    setBlockLoading(false)
    if (error || !data) {
      setBlockDateError("La fermeture n'a pas pu être enregistrée. Réessayez.")
      return
    }
    setBlockedDates((prev) => [...prev, ...data].sort((a, b) => a.date.localeCompare(b.date)))
    setBlockDateError('')
    setNewBlockDate('')
    setNewBlockEndDate('')
    setNewBlockReason('')
  }

  async function handleRemoveBlockedDate(id: string) {
    // La ligne ne disparaît de l'écran qu'une fois la base confirmée. Sans ce
    // contrôle, un échec laissait le médecin convaincu d'avoir rouvert sa
    // journée alors qu'elle restait fermée aux patients.
    const { error } = await supabase.from('blocked_dates').delete().eq('id', id)
    if (error) {
      setBlockDateError(error.message || "Le déblocage a échoué. Réessayez.")
      return
    }
    setBlockDateError('')
    setBlockedDates((prev) => prev.filter((d) => d.id !== id))
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !doctor) return

    // Validation côté client
    if (!file.type.startsWith('image/')) {
      alert('Veuillez sélectionner une image (JPG, PNG, WebP)')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      alert('L\'image ne doit pas dépasser 2 Mo')
      return
    }

    setPhotoUploading(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `${doctor.id}.${ext}`

      const { error: uploadError } = await supabase.storage
        .from('doctor-photos')
        .upload(path, file, { upsert: true, contentType: file.type })

      if (uploadError) throw uploadError

      const { data: { publicUrl } } = supabase.storage
        .from('doctor-photos')
        .getPublicUrl(path)

      // Ajoute un timestamp pour invalider le cache (stocké en base aussi,
      // sinon l'ancienne photo reste affichée partout via le cache CDN)
      const urlWithTs = `${publicUrl}?t=${Date.now()}`

      await supabase.from('doctors').update({ photo_url: urlWithTs }).eq('id', doctor.id)
      setPhotoUrl(urlWithTs)
    } catch {
      alert('Erreur lors de l\'upload. Réessayez.')
    } finally {
      setPhotoUploading(false)
      e.target.value = ''
    }
  }

  // Ces deux valeurs et ce hook doivent rester AVANT le retour anticipé
  // ci-dessous : un hook placé après ne serait pas exécuté au premier rendu,
  // quand le médecin n'est pas encore chargé, et React fait tomber la page.
  const empreinte = JSON.stringify({ f: form, v: enabledVitals, c: customVitals, e: extraSpecs })
  const modifie = reference !== null && empreinte !== reference

  // Dernier filet : fermer l'onglet ou changer de page avec des modifications
  // en attente déclenche l'avertissement natif du navigateur. C'est le seul
  // moment où l'on peut encore rattraper un oubli.
  useEffect(() => {
    if (!modifie) return
    const avertir = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', avertir)
    return () => window.removeEventListener('beforeunload', avertir)
  }, [modifie])

  if (!doctor) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-32 bg-gray-100 rounded-xl animate-pulse" />
        ))}
      </div>
    )
  }

  const changerMotDePasse = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwErreur('')
    setPwOk(false)
    if (pw1.length < 8) { setPwErreur('Le mot de passe doit contenir au moins 8 caractères.'); return }
    if (pw1 !== pw2) { setPwErreur('Les deux mots de passe saisis ne sont pas identiques.'); return }

    setPwLoading(true)
    const { error } = await supabase.auth.updateUser({ password: pw1 })
    setPwLoading(false)
    if (error) {
      setPwErreur(error.message.toLowerCase().includes('different')
        ? 'Le nouveau mot de passe doit être différent de l’ancien.'
        : 'Le changement a échoué. Réessayez.')
      return
    }
    setPw1('')
    setPw2('')
    setPwOk(true)
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Paramètres</h1>
            <p className="text-sm text-gray-500 mt-1">Configurez votre cabinet</p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="submit"
              form="settings-form"
              disabled={loading}
              className={modifie ? 'ring-2 ring-amber-400 ring-offset-2' : ''}
            >
              {loading ? 'Sauvegarde…' : '💾 Enregistrer'}
            </Button>
            {saved && (
              <span className="text-sm text-green-600 flex items-center gap-1">
                <Check className="h-4 w-4" /> Sauvegardé !
              </span>
            )}
          </div>
        </div>

        {modifie && (
          <p className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              <strong>Vous avez modifié quelque chose.</strong> Cliquez sur
              «&nbsp;Enregistrer&nbsp;» en haut à droite, sinon rien ne sera conservé.
            </span>
          </p>
        )}

        {saveErreur && (
          <p className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {saveErreur}
          </p>
        )}
      </div>

      {/* Sommaire : la page est longue. Savoir ce qu'elle contient et pouvoir y
          sauter évite de la parcourir en entier pour trouver un réglage. */}
      <nav className="flex flex-wrap gap-2" aria-label="Sections des paramètres">
        {SOMMAIRE.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="text-sm bg-white border border-gray-200 text-gray-600 hover:border-primary-300 hover:text-primary-600 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-500 text-xs font-bold flex items-center justify-center">
              {s.numero}
            </span>
            {s.titre}
          </a>
        ))}
      </nav>

      {/* Lien de réservation */}
      <Card className="border-primary-100 bg-primary-50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-primary-800">
            Votre lien de réservation public
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-white rounded-lg px-3 py-2 text-sm text-primary-700 border border-primary-200 truncate">
              {bookingUrl}
            </code>
            <Button size="sm" variant="outline" onClick={copyUrl} className="shrink-0">
              {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
            </Button>
            <Button size="sm" variant="outline" asChild className="shrink-0">
              <a href={bookingUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          </div>
          <p className="text-xs text-primary-600">
            Partagez ce lien avec vos patients pour qu&apos;ils puissent réserver en ligne.
          </p>
        </CardContent>
      </Card>

      <form id="settings-form" onSubmit={handleSave} className="space-y-6">
        <Groupe id="cabinet" numero={1} titre="Votre cabinet" sous="Ce que vos patients voient de vous" />
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Settings className="h-4 w-4 text-primary-500" />
              Informations du cabinet
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Email de connexion (lecture seule) */}
            <div className="space-y-1.5">
              <Label>Email de connexion</Label>
              <Input value={doctor?.email ?? ''} disabled className="bg-gray-50 text-gray-500" />
              <p className="text-xs text-gray-400">
                C&apos;est votre identifiant de connexion. Pour le modifier, contactez-nous à{' '}
                <a href="mailto:monrdvco@gmail.com?subject=Changement%20d%27email%20MonRDV" className="text-primary-500 hover:underline">
                  monrdvco@gmail.com
                </a>
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s_name">Nom complet *</Label>
              <Input
                id="s_name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Dr. Hassan Alami"
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Spécialité principale</Label>
                <Select
                  value={form.specialty}
                  onValueChange={(v) => { setForm({ ...form, specialty: v }); setExtraSpecs((prev) => prev.filter((s) => s !== v)) }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choisir…" />
                  </SelectTrigger>
                  <SelectContent>
                    {SPECIALITES_LIST.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s_phone">Téléphone (pour appeler)</Label>
                <Input
                  id="s_phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="05 22 XX XX XX"
                />
              </div>
            </div>

            {/* Contact affiché aux patients sur la page publique */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="s_whatsapp">WhatsApp (optionnel)</Label>
                <Input
                  id="s_whatsapp"
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  placeholder="06 XX XX XX XX"
                />
                <p className="text-xs text-gray-400">Un bouton « WhatsApp » apparaîtra sur votre page.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s_public_email">E-mail de contact (optionnel)</Label>
                <Input
                  id="s_public_email"
                  type="email"
                  value={form.public_email}
                  onChange={(e) => setForm({ ...form, public_email: e.target.value })}
                  placeholder="cabinet@exemple.ma"
                />
                <p className="text-xs text-gray-400">Peut être identique ou différent de votre e-mail de connexion. Affiché aux patients.</p>
              </div>
            </div>

            {/* Personnel du cabinet — active l'onglet « Mon équipe » */}
            <label className="flex items-start gap-3 rounded-lg border border-gray-200 p-3.5 cursor-pointer hover:bg-gray-50">
              <input
                type="checkbox"
                checked={form.has_secretary}
                onChange={(e) => setForm({ ...form, has_secretary: e.target.checked })}
                className="h-4 w-4 mt-0.5 rounded border-gray-300 text-primary-500 focus:ring-primary-500"
              />
              <span className="text-sm">
                <span className="font-medium text-gray-800">J&apos;ai une secrétaire médicale</span>
                <span className="block text-xs text-gray-400 mt-0.5">
                  Active l&apos;onglet « Mon équipe » : invitez votre secrétaire et choisissez précisément ce qu&apos;elle peut voir et faire (jamais le dossier médical sans votre accord).
                </span>
              </span>
            </label>

            {/* Mode confidentiel — utile pour psychiatrie, ou tout médecin soucieux du secret */}
            {form.has_secretary && (
              <label className="flex items-start gap-3 rounded-lg border border-gray-200 p-3.5 cursor-pointer hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={form.confidential_mode}
                  onChange={(e) => setForm({ ...form, confidential_mode: e.target.checked })}
                  className="h-4 w-4 mt-0.5 rounded border-gray-300 text-primary-500 focus:ring-primary-500"
                />
                <span className="text-sm">
                  <span className="font-medium text-gray-800">Mode confidentiel</span>
                  <span className="block text-xs text-gray-400 mt-0.5">
                    Votre secrétaire ne voit que le <strong>nom, l&apos;heure et le téléphone</strong> du patient — jamais le motif, le type de consultation, les antécédents ni les ordonnances. Recommandé en psychiatrie et pour tout suivi sensible.
                  </span>
                </span>
              </label>
            )}

            {/* Spécialités additionnelles (médecin multi-spécialités) */}
            <div className="space-y-1.5">
              <Label>Autres spécialités (optionnel)</Label>
              <p className="text-xs text-gray-400">
                Si vous exercez plusieurs activités (ex : généraliste <strong>et</strong> esthétique),
                ajoutez-les ici : vous apparaîtrez dans la recherche sous chacune, et le patient
                choisira la spécialité à la réservation.
              </p>
              {/* Menu déroulant pour ajouter (remonté à chaque ajout pour réafficher le placeholder) */}
              <Select
                key={specPickerKey}
                onValueChange={(v) => {
                  setExtraSpecs((prev) => (prev.includes(v) ? prev : [...prev, v]))
                  setSpecPickerKey((k) => k + 1)
                }}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Ajouter une spécialité…" />
                </SelectTrigger>
                <SelectContent>
                  {SPECIALITES_LIST
                    .filter((s) => s !== form.specialty && s !== 'Autre' && !extraSpecs.includes(s))
                    .map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>

              {/* Spécialités choisies — étiquettes supprimables */}
              {extraSpecs.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {extraSpecs.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5 text-xs font-medium rounded-full pl-3 pr-1.5 py-1 bg-primary-50 text-primary-700 border border-primary-200">
                      {s}
                      <button
                        type="button"
                        onClick={() => setExtraSpecs((prev) => prev.filter((x) => x !== s))}
                        className="rounded-full hover:bg-primary-200 p-0.5"
                        aria-label={`Retirer ${s}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Ville</Label>
              <Select
                value={form.city}
                onValueChange={(v) => setForm({ ...form, city: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choisir une ville…" />
                </SelectTrigger>
                <SelectContent>
                  {VILLES_MAROC.map((v) => (
                    <SelectItem key={v} value={v}>{v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Adresse du cabinet */}
            <div className="space-y-1.5">
              <Label htmlFor="s_address" className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-gray-400" />
                Adresse du cabinet
              </Label>
              <Input
                id="s_address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="123 Rue Mohammed V, Casablanca"
              />
              <p className="text-xs text-gray-400">Affichée sur votre page de réservation publique</p>
            </div>

            {/* Position du cabinet sur la carte (v60/v61) — masqué tant que les
                migrations ne sont pas passées, comme la liste d'attente. */}
            {(coordDispo || carteDispo) && (
              <div className="space-y-1.5">
                <Label htmlFor="s_carte" className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-gray-400" />
                  Position sur la carte
                </Label>

                {form.map_url || (form.latitude != null && form.longitude != null) ? (
                  <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Check className="h-4 w-4 text-green-600 shrink-0" />
                      <span className="text-sm text-green-800">
                        Vos patients verront un bouton « Y aller »
                      </span>
                      <a
                        href={
                          form.latitude != null && form.longitude != null
                            ? `https://www.google.com/maps?q=${form.latitude},${form.longitude}`
                            : (form.map_url ?? '#')
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-green-700 underline underline-offset-2"
                      >
                        Vérifier <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, map_url: null, latitude: null, longitude: null })}
                        className="ml-auto text-xs text-gray-500 hover:text-gray-700 underline underline-offset-2"
                      >
                        Changer
                      </button>
                    </div>
                    {/* Le bouton « Y aller » fonctionne dans les deux cas. La
                        position exacte, elle, n'est lisible que sur un lien
                        partagé depuis une fiche de lieu — et c'est elle seule
                        qui fait remonter le cabinet sur Google. On le dit, sans
                        présenter son absence comme une erreur. */}
                    {form.latitude == null && (
                      <details className="text-xs text-green-700/80 pl-6">
                        <summary className="cursor-pointer hover:underline w-fit">
                          Apparaître aussi sur Google
                        </summary>
                        <p className="mt-1.5">
                          Sur un ordinateur : ouvrez votre cabinet dans Google Maps
                          et copiez l&apos;adresse de la barre du navigateur.
                        </p>
                      </details>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <Input
                        id="s_carte"
                        value={lienCarte}
                        onChange={(e) => { setLienCarte(e.target.value); setGeoEtat('repos') }}
                        placeholder="Collez ici le lien Google Maps de votre cabinet"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={localiserCabinet}
                        disabled={!lienCarte.trim() || geoEtat === 'recherche'}
                      >
                        {geoEtat === 'recherche' ? 'Recherche…' : 'Localiser'}
                      </Button>
                    </div>
                    {geoEtat === 'erreur' && (
                      <p className="text-xs text-red-600">{geoErreur}</p>
                    )}
                    {/* Une ligne : ce que ça apporte. Le mode d'emploi est
                        replié — celui qui sait faire n'a pas à le lire, et
                        celui qui ne sait pas le déplie. Trois consignes
                        empilées dans une phrase donnaient l'impression d'une
                        manipulation compliquée, et faisaient renoncer. */}
                    <p className="text-xs text-gray-400">
                      Vos patients auront un bouton « Y aller » qui ouvre l&apos;itinéraire.
                    </p>
                    <details className="text-xs text-gray-400">
                      <summary className="cursor-pointer text-primary-600 hover:underline w-fit">
                        Où trouver ce lien ?
                      </summary>
                      <p className="mt-1.5 pl-0.5">
                        Dans Google Maps, cherchez votre cabinet, puis
                        « Partager » → « Copier le lien ».
                      </p>
                    </details>
                  </>
                )}
              </div>
            )}

            {/* Bio */}
            <div className="space-y-1.5">
              <Label htmlFor="s_bio">Présentation (optionnel)</Label>
              <textarea
                id="s_bio"
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder="Ex : Spécialisé en cardiologie interventionnelle, diplômé de la faculté de médecine de Casablanca…"
                rows={3}
                maxLength={500}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
              />
              <p className="text-xs text-gray-400">{form.bio.length}/500 caractères · Affichée sur votre page publique</p>
            </div>

            {/* Identifiants légaux (facture) */}
            <Separator />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="s_ice">ICE (optionnel)</Label>
                <Input
                  id="s_ice"
                  value={form.ice}
                  onChange={(e) => setForm({ ...form, ice: e.target.value })}
                  placeholder="Identifiant Commun de l'Entreprise"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s_inpe">INPE (optionnel)</Label>
                <Input
                  id="s_inpe"
                  value={form.inpe}
                  onChange={(e) => setForm({ ...form, inpe: e.target.value })}
                  placeholder="N° professionnel de santé"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s_if">Identifiant fiscal (optionnel)</Label>
                <Input
                  id="s_if"
                  value={form.identifiant_fiscal}
                  onChange={(e) => setForm({ ...form, identifiant_fiscal: e.target.value })}
                  placeholder="I.F — exigé avec l'ICE sur la feuille de soins"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s_cnom">N° Ordre (CNOM)</Label>
                <Input
                  id="s_cnom"
                  value={form.cnom_number}
                  onChange={(e) => setForm({ ...form, cnom_number: e.target.value })}
                  placeholder="N° d'inscription à l'Ordre des médecins"
                />
              </div>
            </div>
            <p className="text-xs text-gray-400 -mt-2">
              Ces identifiants apparaîtront sur vos ordonnances, certificats et factures imprimés.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Camera className="h-4 w-4 text-primary-500" />
              Photo de profil
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-5">
              {/* Aperçu */}
              <div className="shrink-0">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt="Photo de profil"
                    className="w-20 h-20 rounded-full object-cover border-2 border-gray-200"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-2xl font-bold border-2 border-gray-200">
                    {form.name.charAt(0).toUpperCase() || 'D'}
                  </div>
                )}
              </div>
              {/* Upload */}
              <div className="space-y-2">
                <label className="cursor-pointer">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handlePhotoUpload}
                    disabled={photoUploading}
                  />
                  <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium transition-colors
                    ${photoUploading ? 'opacity-50 cursor-not-allowed bg-gray-50' : 'hover:bg-gray-50 bg-white cursor-pointer'}`}>
                    <Camera className="h-4 w-4 text-gray-500" />
                    {photoUploading ? 'Upload en cours…' : photoUrl ? 'Changer la photo' : 'Ajouter une photo'}
                  </span>
                </label>
                <p className="text-xs text-gray-400">JPG, PNG ou WebP · Max 2 Mo</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Logo imprimé sur les ordonnances. Composant autonome : il charge et
            enregistre lui-même, gère le forfait (réservé au Cabinet complet)
            et l'absence de migration. Il n'a donc besoin d'aucune prop, et ne
            dépend en rien du bouton « Enregistrer » de cette page — un logo
            s'enregistre dès qu'il est envoyé. */}
        <LogoCabinet />

        {/* Photos du cabinet (v74). Autonome pour les mêmes raisons que le
            logo : elles s'enregistrent dès qu'elles sont envoyées, sans passer
            par le bouton « Enregistrer » du formulaire. */}
        <PhotosCabinet />

        {/* Bon de laboratoire — dentistes. Autonome, comme le logo. */}
        <ReglageBonLabo />

        {/* L'annuaire des prothésistes (v93). Il ne se remplit PAS ici — les
            laboratoires s'y inscrivent seuls au premier travail ; cet écran
            sert à leur ajouter le téléphone, le contact et le délai. */}
        <ReglageLaboratoires />

        <Groupe id="rdv" numero={2} titre="Vos rendez-vous" sous="Quand et comment vous recevez" />

        {/* Fauteuils et salles (v89). Autonome comme le logo, et muet tant que
            la migration n'est pas passée. Aucune spécialité n'en est exclue :
            un généraliste à deux salles a le même besoin qu'un dentiste à deux
            fauteuils. */}
        <ReglagePostes />
        {/* Stockage des documents (v63) — informatif : la limite est tenue par
            la base, cette jauge évite seulement de la découvrir au mauvais
            moment, un document à la main. */}
        {stockage && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Paperclip className="h-4 w-4 text-primary-500" />
                Stockage des documents
              </CardTitle>
            </CardHeader>
            <CardContent>
              {(() => {
                const pct = Math.min(100, Math.round((stockage.occupe / stockage.limite) * 100))
                const serre = pct >= 80
                return (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm text-gray-700">
                        <span className="font-semibold text-gray-900">{formatOctets(stockage.occupe)}</span>
                        <span className="text-gray-500"> sur {formatOctets(stockage.limite)}</span>
                      </p>
                      <span className={`text-sm font-semibold ${serre ? 'text-amber-600' : 'text-primary-600'}`}>{pct}&nbsp;%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                      <div className={`h-full rounded-full ${serre ? 'bg-amber-500' : 'bg-primary-500'}`}
                           style={{ width: `${Math.max(pct, stockage.occupe > 0 ? 2 : 0)}%` }} />
                    </div>
                    <p className="text-xs text-gray-400">
                      Ordonnances, notes et mesures ne comptent pas : seules les pièces jointes aux dossiers occupent de la place.
                      Un document ne peut pas dépasser 10&nbsp;Mo.
                    </p>
                    {serre && (
                      <p className="text-xs text-amber-700">
                        Vous approchez de la limite. Supprimez des documents devenus inutiles, ou contactez-nous pour l&apos;augmenter.
                      </p>
                    )}
                  </div>
                )
              })()}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary-500" />
              Horaires d&apos;ouverture
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {DAY_ORDER.map((day, idx) => {
              const schedule = form.working_hours[day]
              return (
                <div key={day}>
                  {idx > 0 && <Separator className="mb-3" />}
                  <div className="flex items-start gap-4">
                    {/* Activer/désactiver le jour */}
                    <div className="flex items-center gap-2 w-32 shrink-0 pt-1.5">
                      <Switch
                        checked={schedule.enabled}
                        onCheckedChange={(v) => updateDaySchedule(day, 'enabled', v)}
                      />
                      <span className={`text-sm font-medium ${schedule.enabled ? 'text-gray-800' : 'text-gray-400'}`}>
                        {DAY_NAMES_FR[day]}
                      </span>
                    </div>

                    {/* Horaires si activé */}
                    {schedule.enabled ? (
                      <div className="space-y-2">
                        {/* Horaire d'ouverture */}
                        <div className="flex items-center gap-2">
                          <Input
                            type="time"
                            value={schedule.start}
                            onChange={(e) => updateDaySchedule(day, 'start', e.target.value)}
                            className="w-28 text-sm"
                          />
                          <span className="text-gray-400 text-sm">—</span>
                          <Input
                            type="time"
                            value={schedule.end}
                            onChange={(e) => updateDaySchedule(day, 'end', e.target.value)}
                            className="w-28 text-sm"
                          />
                        </div>
                        {/* Pauses (multiples) */}
                        {getBreaks(day).map((br, i) => (
                          <div key={i} className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-gray-400 w-16">Pause :</span>
                            <Input
                              type="time"
                              value={br.start}
                              onChange={(e) => updateBreak(day, i, 'start', e.target.value)}
                              className="w-28 text-sm"
                            />
                            <span className="text-gray-400 text-sm">—</span>
                            <Input
                              type="time"
                              value={br.end}
                              onChange={(e) => updateBreak(day, i, 'end', e.target.value)}
                              className="w-28 text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => removeBreak(day, i)}
                              className="text-gray-400 hover:text-red-500"
                              aria-label="Retirer cette pause"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                        {/* Bouton ajouter une pause */}
                        <button
                          type="button"
                          onClick={() => addBreak(day)}
                          className="flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-medium"
                        >
                          <Plus className="h-3.5 w-3.5" /> Ajouter une pause
                        </button>
                      </div>
                    ) : (
                      <span className="text-sm text-gray-400 pt-1.5">Fermé</span>
                    )}
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary-500" />
              Durée d&apos;un rendez-vous
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <Select
                value={String(form.appointment_duration)}
                onValueChange={(v) => setForm({ ...form, appointment_duration: Number(v) })}
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="20">20 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">1 heure</SelectItem>
                  <SelectItem value="90">1 h 30</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-gray-500">par consultation</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-primary-500" />
              Motifs de consultation
            </CardTitle>
            <p className="text-xs text-gray-400 mt-1">
              Optionnel — si vous définissez des motifs, le patient choisit le sien à la réservation
              et la durée du créneau s&apos;adapte automatiquement (ex : Première consultation 45 min, Suivi 15 min).
              Sans motif, la durée par défaut ci-dessus s&apos;applique. Donnez une couleur
              à chacun et l&apos;agenda se lit d&apos;un coup d&apos;œil : on voit de quoi la
              journée est faite avant d&apos;en lire les libellés.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Afficher ou non les tarifs aux patients */}
            <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-800">Afficher mes tarifs aux patients</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {form.show_prices
                    ? 'Le tarif de chaque motif est visible sur votre page de réservation.'
                    : 'Vos tarifs restent privés : les patients ne voient que la durée.'}
                </p>
              </div>
              <Switch
                checked={form.show_prices}
                onCheckedChange={(v) => setForm({ ...form, show_prices: v })}
              />
            </div>

            {/* LE CATALOGUE DENTAIRE PRÊT À POSER — dentistes seulement.
                Il s'affiche AVANT la liste : un cabinet qui s'installe a une
                liste vide, et c'est à ce moment-là que le catalogue sert. */}
            {estDentiste && (() => {
              const manquants = motifsAInstaller([...nomsMotifs, ...consultTypes])
              return (
                <div className="rounded-lg border border-dashed border-primary-300 bg-primary-50/40 px-3 py-3">
                  <div className="flex items-start gap-2">
                    <Layers className="h-4 w-4 text-primary-500 mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-800">Catalogue dentaire</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {NOMBRE_MOTIFS_DENTAIRES} motifs courts, un par grande famille de soin, chacun
                        dans sa couleur : l&apos;agenda se lit d&apos;un coup d&apos;œil. Le détail d&apos;une
                        séance (essayage, 2<sup>e</sup> séance…) se note en remarque sur le rendez-vous.
                        Aucun tarif n&apos;est posé : les honoraires sont les vôtres.
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {MOTIFS_DENTAIRES.map((f) => {
                          const c = couleurDeLaFamille(f)
                          return (
                            <span key={f.nom}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                                c ? `${c.fond} ${c.texte}` : 'bg-gray-100 text-gray-600'}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${c?.point ?? 'bg-gray-400'}`} />
                              {f.nom}
                            </span>
                          )
                        })}
                      </div>
                      <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                        <Button type="button" size="sm" variant="outline"
                          onClick={() => handleInstallerCatalogue(MOTIFS_DENTAIRES)}
                          disabled={installation || manquants.length === 0}>
                          <Plus className="h-4 w-4 mr-1" />
                          {installation ? 'Installation…'
                            : manquants.length === 0 ? 'Catalogue déjà posé'
                            : `Poser ${manquants.length} motif${manquants.length > 1 ? 's' : ''}`}
                        </Button>
                        <span className="text-[11px] text-gray-400">
                          Rien n&apos;est écrasé : les motifs que vous avez déjà sont reconnus et laissés en place.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* LE CATALOGUE DERMATOLOGIQUE PRÊT À POSER — dermatologues seulement. */}
            {estDermato && (() => {
              const manquants = motifsAInstaller([...nomsMotifs, ...consultTypes], MOTIFS_DERMATO)
              return (
                <div className="rounded-lg border border-dashed border-primary-300 bg-primary-50/40 px-3 py-3">
                  <div className="flex items-start gap-2">
                    <Layers className="h-4 w-4 text-primary-500 mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-gray-800">Catalogue dermatologique</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {NOMBRE_MOTIFS_DERMATO} motifs de rendez-vous courants, chacun dans sa couleur. Les
                        consultations s&apos;ouvrent à la réservation en ligne ; les actes, le laser et les
                        résultats d&apos;examens se fixent au cabinet. Aucun tarif n&apos;est posé : les
                        honoraires sont les vôtres.
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {MOTIFS_DERMATO.map((f) => {
                          const c = couleurDeLaFamille(f)
                          return (
                            <span key={f.nom}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                                c ? `${c.fond} ${c.texte}` : 'bg-gray-100 text-gray-600'}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${c?.point ?? 'bg-gray-400'}`} />
                              {f.nom}
                            </span>
                          )
                        })}
                      </div>
                      <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                        <Button type="button" size="sm" variant="outline"
                          onClick={() => handleInstallerCatalogue(MOTIFS_DERMATO)}
                          disabled={installation || manquants.length === 0}>
                          <Plus className="h-4 w-4 mr-1" />
                          {installation ? 'Installation…'
                            : manquants.length === 0 ? 'Catalogue déjà posé'
                            : `Poser ${manquants.length} motif${manquants.length > 1 ? 's' : ''}`}
                        </Button>
                        <span className="text-[11px] text-gray-400">
                          Rien n&apos;est écrasé : les motifs que vous avez déjà sont reconnus et laissés en place.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* Liste des motifs, rangée par famille */}
            {consultTypes.length > 0 && (
              <div className="space-y-4">
                {grouperParFamille(consultTypes).map(([famille, motifs]) => (
                <div key={famille || 'sans-famille'} className="space-y-2">
                  {famille && (
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 pl-1">
                      {famille}
                    </p>
                  )}
                  {motifs.map((t) => {
                  const teinte = couleurMotif(t.couleur)
                  return (
                  <div key={t.id} className="bg-gray-50 rounded-lg px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        {/* Le motif porte sa couleur ici aussi : on choisit
                            une teinte en voyant ce qu'elle donnera. */}
                        <span className={`text-sm font-medium truncate rounded-full px-2 py-0.5 ${
                          teinte ? `${teinte.fond} ${teinte.texte}` : 'text-gray-800'}`}>
                          {t.name}
                        </span>
                        <span className="text-xs text-primary-600 bg-primary-50 rounded-full px-2 py-0.5 shrink-0">
                          {t.duration_minutes} min
                        </span>
                        {t.default_price != null && (
                          <span className="text-xs text-green-700 bg-green-50 rounded-full px-2 py-0.5 shrink-0">
                            {t.default_price} DH
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveConsultType(t.id)}
                        className="text-gray-300 hover:text-red-500 transition-colors shrink-0"
                        title="Supprimer ce motif"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    {/* La palette. Sans couleur choisie, le motif garde
                        l'apparence habituelle de l'agenda : on n'impose rien. */}
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      {COULEURS_MOTIF.map((c) => (
                        <button
                          key={c.cle}
                          type="button"
                          onClick={() => handleCouleurConsultType(t.id, c.cle)}
                          title={t.couleur === c.cle ? `${c.label} — cliquez pour retirer la couleur` : c.label}
                          aria-label={c.label}
                          className={`h-4 w-4 rounded-full ${c.point} transition-transform hover:scale-110 ${
                            t.couleur === c.cle ? 'ring-2 ring-offset-1 ring-gray-500' : ''}`}
                        />
                      ))}
                      <span className="text-[11px] text-gray-400 ml-1">
                        {teinte ? 'Couleur dans l’agenda' : 'Sans couleur'}
                      </span>
                      {/* Qui pose ce rendez-vous. Un patient réserve une
                          douleur ou un détartrage ; il ne réserve pas un
                          essayage de couronne — mais c'est au praticien de
                          trancher, motif par motif. */}
                      <button
                        type="button"
                        onClick={() => handleRdvConsultType(t.id, t.rdv !== true)}
                        title={t.rdv === true
                          ? 'Le patient peut choisir ce motif sur votre page de réservation'
                          : 'Seul le cabinet peut poser ce motif'}
                        className={`ml-auto text-[11px] rounded-full px-2 py-0.5 border transition-colors ${
                          t.rdv === true
                            ? 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
                            : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-100'}`}
                      >
                        {t.rdv === true ? 'En ligne' : 'Cabinet'}
                      </button>
                    </div>
                  </div>
                  )
                })}
                </div>
                ))}
              </div>
            )}

            {couleurKo && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-2">
                Les couleurs de motif attendent une migration de la base (v98). Le reste des
                motifs fonctionne normalement.
              </p>
            )}

            {/* Ajout d'un motif */}
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="Ex : Première consultation"
                className="flex-1"
              />
              <Select value={newTypeDuration} onValueChange={setNewTypeDuration}>
                <SelectTrigger className="w-32 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 minutes</SelectItem>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="20">20 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">1 heure</SelectItem>
                  <SelectItem value="90">1h30</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative w-28 shrink-0">
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={newTypePrice}
                  onChange={(e) => setNewTypePrice(e.target.value)}
                  placeholder="Tarif"
                  className="pr-9"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">DH</span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleAddConsultType}
                disabled={!newTypeName.trim() || typeLoading}
                className="shrink-0"
              >
                <Plus className="h-4 w-4 mr-1" />
                {typeLoading ? 'Ajout…' : 'Ajouter'}
              </Button>
            </div>

            {/* CATALOGUE D'ACTES — dentistes seulement. Un code interne et une
                catégorie n'ont pas d'usage pour un généraliste, et trois champs
                de plus dans ses réglages seraient trois champs à ignorer. */}
            {estDentiste && (
              <div className="flex flex-wrap items-center gap-2 pl-1 pt-1">
                <Input value={newTypeCode} onChange={(e) => setNewTypeCode(e.target.value)}
                  placeholder="Code interne" className="w-32 h-9 text-sm" maxLength={20} />
                <Input list="categories-actes" value={newTypeCategorie}
                  onChange={(e) => setNewTypeCategorie(e.target.value)}
                  placeholder="Catégorie" className="w-52 h-9 text-sm" maxLength={60} />
                <datalist id="categories-actes">
                  {CATEGORIES_ACTES_DENTAIRES.map((c) => <option key={c} value={c} />)}
                </datalist>
                <label className="inline-flex items-center gap-1.5 text-xs text-gray-600">
                  <input type="checkbox" checked={newTypeLabo} onChange={(e) => setNewTypeLabo(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-primary-500" />
                  Travail de laboratoire
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-gray-600">
                  <input type="checkbox" checked={newTypeRdv} onChange={(e) => setNewTypeRdv(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-primary-500" />
                  Proposé en rendez-vous
                </label>
                <span className="text-[11px] text-gray-400 w-full">
                  Décochez « proposé en rendez-vous » pour un acte qui se facture sans se réserver —
                  un composite ne se prend pas en rendez-vous, il se fait pendant la séance.
                </span>
                {catalogueKo && (
                  <span className="text-[11px] text-amber-700 w-full">
                    Acte enregistré, mais sans code ni catégorie : la migration v86 n’est pas encore passée sur cette base.
                  </span>
                )}
              </div>
            )}
            <p className="text-xs text-gray-400">
              Le tarif est optionnel — s&apos;il est renseigné, le montant sera pré-rempli à l&apos;encaissement.
            </p>
          </CardContent>
        </Card>

        {/* Dentiste : la liste des actes de « Ajouter un acte », et SES prix. */}
        {estDentiste && <TarifsActes />}

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary-500" />
              Réservation de dernière minute
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 flex-wrap">
              <Select
                value={String(form.booking_lead_hours)}
                onValueChange={(v) => setForm({ ...form, booking_lead_hours: Number(v) })}
              >
                <SelectTrigger className="w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sans délai</SelectItem>
                  <SelectItem value="1">1 heure à l&apos;avance</SelectItem>
                  <SelectItem value="2">2 heures à l&apos;avance</SelectItem>
                  <SelectItem value="3">3 heures à l&apos;avance</SelectItem>
                  <SelectItem value="6">6 heures à l&apos;avance</SelectItem>
                  <SelectItem value="12">12 heures à l&apos;avance</SelectItem>
                  <SelectItem value="24">Pas le jour même</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-gray-500 flex-1 min-w-[240px]">
                {form.booking_lead_hours >= 24
                  ? 'Vos patients ne peuvent réserver qu\u2019à partir de demain.'
                  : form.booking_lead_hours === 0
                    ? 'Vos patients peuvent réserver le prochain créneau libre, même dans quelques minutes.'
                    : `Vos patients peuvent réserver aujourd\u2019hui, à condition qu\u2019il reste ${form.booking_lead_hours} h avant le rendez-vous.`}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Liste d'attente (v56). Enregistrée avec le reste de la page, par le
            bouton « Enregistrer » : même comportement que les autres réglages,
            et le médecin est averti s'il quitte la page sans sauvegarder. */}
        {listeAttenteDispo && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-primary-500" />
                Liste d&apos;attente
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800">Remplir automatiquement les créneaux libérés</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {form.waitlist_enabled
                      ? 'Quand un rendez-vous est annulé, les patients qui ont demandé à venir plus tôt sont prévenus par e-mail. Le premier qui accepte prend la place ; personne n\u2019est déplacé sans son accord.'
                      : 'Désactivée : un créneau libéré reste libre, aucun patient n\u2019est prévenu.'}
                  </p>
                  {form.waitlist_enabled && (
                    <p className="text-xs text-gray-400 mt-1">
                      Le délai de réservation de dernière minute ne s&apos;applique pas ici : une place annulée ce soir pour demain matin est proposée tout de suite.
                      Si vous annulez un rendez-vous parce que VOUS serez absent, bloquez d&apos;abord le créneau (Dates bloquées) : il ne sera alors proposé à personne.
                    </p>
                  )}
                </div>
                <Switch
                  checked={form.waitlist_enabled}
                  onCheckedChange={(v) => setForm({ ...form, waitlist_enabled: v })}
                />
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-primary-500" />
              Dates bloquées (congés / absences)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-gray-500">
              Ferme la journée <b>entière</b> : aucun créneau ne sera proposé aux patients. Pour des vacances,
              indiquez une date de fin. Pour ne bloquer que quelques heures, passez par l&apos;agenda.
            </p>
            {blockDateError && (
              <p className="text-xs text-red-600">{blockDateError}</p>
            )}

            {/* Ajouter une date ou une période */}
            <div className="flex gap-2 flex-wrap items-center">
              <span className="text-xs text-gray-400">Du</span>
              <Input
                type="date"
                value={newBlockDate}
                onChange={(e) => setNewBlockDate(e.target.value)}
                min={aujourdhuiMaroc}
                className="w-40"
              />
              <span className="text-xs text-gray-400">au (optionnel)</span>
              <Input
                type="date"
                value={newBlockEndDate}
                onChange={(e) => setNewBlockEndDate(e.target.value)}
                min={newBlockDate || aujourdhuiMaroc}
                className="w-40"
              />
              <Input
                value={newBlockReason}
                onChange={(e) => setNewBlockReason(e.target.value)}
                placeholder="Message affiché aux patients (ex : En congé, retour le 21 juin)"
                className="flex-1 min-w-[140px]"
              />
              <Button
                type="button"
                onClick={handleAddBlockedDate}
                disabled={!newBlockDate || blockLoading}
                className="shrink-0"
              >
                <Plus className="h-4 w-4 mr-1" />
                {blockLoading ? 'Enregistrement…' : 'Confirmer le congé'}
              </Button>
            </div>

            {/* Liste des dates bloquées */}
            {blockedDates.filter((b) => b.date >= aujourdhuiMaroc).length === 0 ? (
              <p className="text-sm text-gray-400 italic">Aucune date bloquée à venir</p>
            ) : (
              <div className="space-y-2">
                {blockedDates.filter((b) => b.date >= aujourdhuiMaroc).map((bd) => (
                  <div key={bd.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                    <div>
                      <span className="text-sm font-medium text-gray-800">
                        {new Date(bd.date + 'T00:00:00').toLocaleDateString('fr-MA', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
                      </span>
                      {/* Une plage horaire n'est PAS un congé : le dire, sinon
                          l'écran laisse croire que la journée est fermée. */}
                      <span className={`text-xs ml-2 px-1.5 py-0.5 rounded ${bd.start_time ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                        {bd.start_time
                          ? `${bd.start_time.slice(0, 5)} – ${(bd.end_time ?? '').slice(0, 5)}`
                          : 'journée entière'}
                      </span>
                      {bd.reason && (
                        <span className="text-xs text-gray-400 ml-2">— {bd.reason}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlockedDate(bd.id)}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Groupe id="medical" numero={3} titre="Suivi médical" sous="Ce que vous notez pendant la consultation" />
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary-500" />
              Constantes suivies
            </CardTitle>
            <p className="text-xs text-gray-400 mt-1">
              Cochez les constantes utiles à votre pratique — elles apparaîtront dans la fiche patient.
              Les valeurs proposées par défaut dépendent de votre spécialité ; un dentiste, par exemple,
              n&apos;en a généralement aucune.
            </p>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {VITAL_DEFS.map((v) => {
                const on = enabledVitals.includes(v.key)
                return (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => setEnabledVitals((prev) => on ? prev.filter((k) => k !== v.key) : [...prev, v.key])}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left text-sm transition-colors ${
                      on ? 'border-primary-300 bg-primary-50 text-primary-700' : 'border-gray-200 text-gray-500 hover:border-gray-300'
                    }`}
                  >
                    <span className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-primary-500 border-primary-500' : 'border-gray-300'}`}>
                      {on && <Check className="h-3 w-3 text-white" />}
                    </span>
                    <span className="truncate">{v.label}</span>
                  </button>
                )
              })}
              {/* Constantes personnalisées du médecin */}
              {customVitals.map((v) => {
                const on = enabledVitals.includes(v.key)
                return (
                  <div key={v.key} className={`flex items-center gap-1 px-2 py-2 rounded-lg border text-sm transition-colors ${
                    on ? 'border-primary-300 bg-primary-50 text-primary-700' : 'border-gray-200 text-gray-500'
                  }`}>
                    <button
                      type="button"
                      onClick={() => setEnabledVitals((prev) => on ? prev.filter((k) => k !== v.key) : [...prev, v.key])}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left"
                    >
                      <span className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-primary-500 border-primary-500' : 'border-gray-300'}`}>
                        {on && <Check className="h-3 w-3 text-white" />}
                      </span>
                      <span className="truncate">{v.label}{v.unit ? ` (${v.unit})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      title="Supprimer cette constante"
                      onClick={() => {
                        setCustomVitals((prev) => prev.filter((x) => x.key !== v.key))
                        setEnabledVitals((prev) => prev.filter((k) => k !== v.key))
                      }}
                      className="text-gray-300 hover:text-red-500 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Ajouter une constante personnalisée */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Input
                value={newVitalLabel}
                onChange={(e) => setNewVitalLabel(e.target.value)}
                placeholder="Nouvelle constante (ex. HbA1c)"
                className="flex-1 min-w-[160px] h-9 text-sm"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById('add-vital-btn')?.click() } }}
              />
              <Input
                value={newVitalUnit}
                onChange={(e) => setNewVitalUnit(e.target.value)}
                placeholder="Unité (ex. %)"
                className="w-28 h-9 text-sm"
              />
              <button
                id="add-vital-btn"
                type="button"
                onClick={() => {
                  const label = newVitalLabel.trim()
                  if (!label) return
                  const slug = label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20)
                  const key = `c_${slug || 'v'}_${Math.random().toString(36).slice(2, 6)}`
                  setCustomVitals((prev) => [...prev, { key, label, unit: newVitalUnit.trim() }])
                  setEnabledVitals((prev) => [...prev, key])
                  setNewVitalLabel('')
                  setNewVitalUnit('')
                }}
                className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-primary-500 text-white text-sm font-medium hover:bg-primary-600 transition-colors shrink-0"
              >
                <Plus className="h-4 w-4" /> Ajouter
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Créez vos propres constantes (ex. cardiologue : HbA1c, bilan lipidique, créatinine, INR, TP…). Elles s&apos;ajoutent à la saisie dans la fiche patient.
            </p>

            {enabledVitals.length === 0 && (
              <p className="text-xs text-gray-400 mt-3">Aucune constante suivie — la section n&apos;apparaîtra pas dans les fiches patient.</p>
            )}
          </CardContent>
        </Card>


        {/* Bouton sauvegarde */}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={loading}>
            {loading ? 'Sauvegarde…' : 'Enregistrer les modifications'}
          </Button>
          {saved && (
            <span className="text-sm text-green-600 flex items-center gap-1">
              <Check className="h-4 w-4" /> Sauvegardé !
            </span>
          )}
        </div>
      </form>

      {/* Le mot de passe est hors du formulaire des paramètres : deux
          enregistrements distincts ne doivent pas partager un bouton, et un
          formulaire imbriqué dans un autre est du HTML invalide. */}
      <Groupe id="compte" numero={4} titre="Votre compte" sous="Votre accès personnel à MonRDV" />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-primary-500" />
            Changer mon mot de passe
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={changerMotDePasse} className="space-y-4">
            <p className="text-sm text-gray-500">
              Choisissez un nouveau mot de passe. Il remplacera l&apos;actuel immédiatement,
              et vous resterez connecté.
            </p>

            <div className="space-y-2">
              <Label htmlFor="pw1">Nouveau mot de passe</Label>
              <div className="relative">
                <Input
                  id="pw1"
                  type={pwVisible ? 'text' : 'password'}
                  value={pw1}
                  onChange={(e) => { setPw1(e.target.value); setPwErreur(''); setPwOk(false) }}
                  autoComplete="new-password"
                  placeholder="8 caractères minimum"
                  className="pr-10"
                />
                {/* Voir ce qu'on tape : sans ça, une faute de frappe ne se
                    découvre qu'à la prochaine connexion. */}
                <button
                  type="button"
                  onClick={() => setPwVisible((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  aria-label={pwVisible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {pwVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="pw2">Retapez-le pour confirmer</Label>
              <Input
                id="pw2"
                type={pwVisible ? 'text' : 'password'}
                value={pw2}
                onChange={(e) => { setPw2(e.target.value); setPwErreur(''); setPwOk(false) }}
                autoComplete="new-password"
              />
            </div>

            {pwErreur && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {pwErreur}
              </p>
            )}
            {pwOk && (
              <p className="text-sm text-green-700 bg-green-50 border border-green-100 rounded-lg px-3 py-2 flex items-center gap-1.5">
                <Check className="h-4 w-4 shrink-0" />
                Votre mot de passe a été changé. Utilisez le nouveau à votre prochaine connexion.
              </p>
            )}

            <Button type="submit" disabled={pwLoading || !pw1 || !pw2}>
              {pwLoading ? 'Modification…' : 'Changer mon mot de passe'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
