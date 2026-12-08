// ACTES, PRODUITS TRACÉS ET PROTOCOLES DERMATOLOGIQUES (phase 6, v116).
//
// Règles pures : aucune lecture de base ici. Les actes vivent dans le registre
// commun `actes_patient` (v101) — type_acte non NUL = acte dermatologique.
// Un acte ne s'efface pas : il s'annule avec un motif. Un protocole se
// recalcule depuis ses séances (en base) ; ces fonctions ne font que lire.
//
// Rien ici ne propose un traitement, un produit ou une dose : tout vient de
// la saisie du médecin.

export type TypeActe =
  | 'cryotherapie' | 'electrocoagulation' | 'peeling' | 'laser' | 'injection'
  | 'microneedling' | 'biopsie' | 'chirurgie' | 'autre'
export type CategorieActe = 'medical' | 'esthetique'

export const TYPES_ACTE: { valeur: TypeActe; libelle: string; categorie: CategorieActe }[] = [
  { valeur: 'cryotherapie', libelle: 'Cryothérapie', categorie: 'medical' },
  { valeur: 'electrocoagulation', libelle: 'Électrocoagulation', categorie: 'medical' },
  { valeur: 'peeling', libelle: 'Peeling', categorie: 'esthetique' },
  { valeur: 'laser', libelle: 'Laser', categorie: 'medical' },
  { valeur: 'injection', libelle: 'Injection', categorie: 'esthetique' },
  { valeur: 'microneedling', libelle: 'Microneedling', categorie: 'esthetique' },
  { valeur: 'biopsie', libelle: 'Biopsie', categorie: 'medical' },
  { valeur: 'chirurgie', libelle: 'Petite chirurgie dermatologique', categorie: 'medical' },
  { valeur: 'autre', libelle: 'Autre acte', categorie: 'medical' },
]

export const LIBELLES_CATEGORIE: Record<CategorieActe, string> = { medical: 'Médical', esthetique: 'Esthétique' }

export function libelleType(t: string | null | undefined): string {
  return TYPES_ACTE.find((x) => x.valeur === t)?.libelle ?? 'Acte'
}
export function categorieParDefaut(t: TypeActe): CategorieActe {
  return TYPES_ACTE.find((x) => x.valeur === t)?.categorie ?? 'medical'
}
export function estTypeActe(v: unknown): v is TypeActe {
  return typeof v === 'string' && TYPES_ACTE.some((x) => x.valeur === v)
}

/** Les colonnes lues pour un acte dermatologique. */
export const COLONNES_ACTE_DERMATO =
  'id, patient_id, appointment_id, date_acte, libelle, prix, statut, type_acte, categorie_acte, indication, localisation, lesion_id, consultation_id, description, compte_rendu, cout, ajoute_au_rdv_le, motif_annulation, created_at'

export type ActeDermato = {
  id: string
  patient_id: string
  appointment_id: string | null
  date_acte: string
  libelle: string
  prix: number
  statut: 'a_faire' | 'en_cours' | 'fini' | 'annule'
  type_acte: TypeActe
  categorie_acte: CategorieActe | null
  indication: string | null
  localisation: string | null
  lesion_id: string | null
  consultation_id: string | null
  description: string | null
  compte_rendu: string | null
  cout: number | null
  ajoute_au_rdv_le: string | null
  motif_annulation: string | null
  created_at: string
}

/** Une ligne lue en base (numeric arrive en chaîne). */
export function lireActeDermato(r: Record<string, unknown>): ActeDermato {
  const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
  return {
    id: String(r.id), patient_id: String(r.patient_id),
    appointment_id: (r.appointment_id as string | null) ?? null,
    date_acte: String(r.date_acte ?? '').slice(0, 10),
    libelle: String(r.libelle ?? ''),
    prix: Number(r.prix ?? 0),
    statut: (r.statut as ActeDermato['statut']) ?? 'fini',
    type_acte: (estTypeActe(r.type_acte) ? r.type_acte : 'autre') as TypeActe,
    categorie_acte: r.categorie_acte === 'esthetique' ? 'esthetique' : r.categorie_acte === 'medical' ? 'medical' : null,
    indication: (r.indication as string | null) ?? null,
    localisation: (r.localisation as string | null) ?? null,
    lesion_id: (r.lesion_id as string | null) ?? null,
    consultation_id: (r.consultation_id as string | null) ?? null,
    description: (r.description as string | null) ?? null,
    compte_rendu: (r.compte_rendu as string | null) ?? null,
    cout: n(r.cout),
    ajoute_au_rdv_le: (r.ajoute_au_rdv_le as string | null) ?? null,
    motif_annulation: (r.motif_annulation as string | null) ?? null,
    created_at: String(r.created_at ?? ''),
  }
}

// ── Saisie d'un acte ────────────────────────────────────────────────────────

export type SaisieActeDermato = {
  type_acte: TypeActe | ''
  categorie_acte: CategorieActe
  libelle: string
  date_acte: string
  indication: string
  localisation: string
  lesion_id: string
  consultation_id: string
  appointment_id: string
  description: string
  compte_rendu: string
  prix: string
  cout: string
}

export function saisieVide(dateActe: string): SaisieActeDermato {
  return {
    type_acte: '', categorie_acte: 'medical', libelle: '', date_acte: dateActe, indication: '', localisation: '',
    lesion_id: '', consultation_id: '', appointment_id: '', description: '', compte_rendu: '', prix: '', cout: '',
  }
}

/** Un montant saisi (« 1 200,50 ») ; null = vide ; NaN = illisible. */
export function lireMontant(s: string): number | null {
  const t = s.replace(/\s/g, '').replace(',', '.')
  if (!t) return null
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN
  return Number(t)
}

export function problemesActe(s: SaisieActeDermato): string[] {
  const p: string[] = []
  if (!s.type_acte) p.push('Choisissez le type d’acte.')
  if (!s.libelle.trim()) p.push('Donnez un intitulé à l’acte.')
  else if (s.libelle.trim().length > 200) p.push('Intitulé trop long (200 caractères).')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date_acte)) p.push('Date de l’acte invalide.')
  const prix = lireMontant(s.prix)
  if (prix !== null && (Number.isNaN(prix) || prix > 1000000)) p.push('Prix illisible.')
  const cout = lireMontant(s.cout)
  if (cout !== null && (Number.isNaN(cout) || cout > 1000000)) p.push('Coût illisible.')
  if (s.indication.length > 500) p.push('Indication trop longue (500 caractères).')
  if (s.localisation.length > 200) p.push('Localisation trop longue (200 caractères).')
  if (s.description.length > 2000) p.push('Description trop longue (2 000 caractères).')
  if (s.compte_rendu.length > 8000) p.push('Compte rendu trop long (8 000 caractères).')
  return p
}

/** La ligne à écrire dans `actes_patient`. */
export function ligneActe(s: SaisieActeDermato, doctorId: string, patientId: string): Record<string, unknown> {
  const t = (x: string) => x.trim() || null
  return {
    doctor_id: doctorId, patient_id: patientId,
    type_acte: s.type_acte, categorie_acte: s.categorie_acte,
    libelle: s.libelle.trim(), date_acte: s.date_acte, statut: 'fini',
    indication: t(s.indication), localisation: t(s.localisation),
    lesion_id: s.lesion_id || null, consultation_id: s.consultation_id || null,
    appointment_id: s.appointment_id || null,
    description: t(s.description), compte_rendu: t(s.compte_rendu),
    prix: lireMontant(s.prix) ?? 0, cout: lireMontant(s.cout),
  }
}

// ── Produits utilisés ───────────────────────────────────────────────────────

export type ProduitActe = {
  id: string
  acte_id: string
  article_id: string | null
  nom: string
  lot: string | null
  peremption: string | null
  quantite: number
  unite: string | null
  sortie_stock: boolean
  retire_le: string | null
  motif_retrait: string | null
  created_at: string
  /** v118 : lot du stock utilisé, et prix d'achat unitaire figé au jour de l'acte. */
  stock_lot_id?: string | null
  cout_unitaire?: number | null
}

export function lireProduit(r: Record<string, unknown>): ProduitActe {
  return {
    id: String(r.id), acte_id: String(r.acte_id),
    article_id: (r.article_id as string | null) ?? null,
    nom: String(r.nom ?? ''), lot: (r.lot as string | null) ?? null,
    peremption: r.peremption ? String(r.peremption).slice(0, 10) : null,
    quantite: Number(r.quantite ?? 0), unite: (r.unite as string | null) ?? null,
    sortie_stock: !!r.sortie_stock,
    retire_le: (r.retire_le as string | null) ?? null, motif_retrait: (r.motif_retrait as string | null) ?? null,
    created_at: String(r.created_at ?? ''),
    stock_lot_id: (r.stock_lot_id as string | null | undefined) ?? null,
    cout_unitaire: r.cout_unitaire === null || r.cout_unitaire === undefined || r.cout_unitaire === '' ? null : Number(r.cout_unitaire),
  }
}

/** Péremption au jour de l'acte : « perime » si dépassée, « proche » à moins
 *  de 30 jours, sinon null. C'est un signal, pas un refus : on trace ce qui
 *  a été fait. */
export function alertePeremption(peremption: string | null, dateActe: string): 'perime' | 'proche' | null {
  if (!peremption || !/^\d{4}-\d{2}-\d{2}$/.test(peremption)) return null
  if (peremption < dateActe) return 'perime'
  const limite = new Date(dateActe + 'T00:00:00Z')
  limite.setUTCDate(limite.getUTCDate() + 30)
  return peremption <= limite.toISOString().slice(0, 10) ? 'proche' : null
}

/** « Acide fictif — 2 flacons — lot L1 — pér. 06/2027 ». */
export function phraseProduit(p: Pick<ProduitActe, 'nom' | 'quantite' | 'unite' | 'lot' | 'peremption'>): string {
  const q = `${String(p.quantite).replace('.', ',')}${p.unite ? ' ' + p.unite : ''}`
  const per = p.peremption ? `pér. ${p.peremption.slice(5, 7)}/${p.peremption.slice(0, 4)}` : ''
  return [p.nom, q, p.lot ? `lot ${p.lot}` : '', per].filter(Boolean).join(' — ')
}

/** Coût des produits tirés du stock : au prix d'achat FIGÉ le jour de l'acte
 *  (v118 : celui du lot, sinon de l'article), à défaut — lignes d'avant la
 *  v118 — au prix d'achat actuel de l'article. Les produits retirés ne
 *  comptent pas ; un produit sans prix connu non plus. */
export function coutProduits(produits: ProduitActe[], prixAchat: Record<string, number | null>): number | null {
  let total = 0
  let connu = false
  for (const p of produits) {
    if (p.retire_le || !p.article_id) continue
    const u = p.cout_unitaire ?? prixAchat[p.article_id]
    if (u === null || u === undefined) continue
    total += u * p.quantite
    connu = true
  }
  return connu ? Math.round(total * 100) / 100 : null
}

/** Le coût d'un acte (arbitrage du 8 déc. 2026) : produits du stock + autres
 *  frais saisis (machine, sous-traitance…). `null` si ni l'un ni l'autre
 *  n'est connu : un coût inconnu n'est pas un coût nul, et la marge n'est
 *  alors pas calculée. */
export function coutActe(prix: number, coutDesProduits: number | null, autresFrais: number | null):
  { produits: number | null; autres: number | null; total: number; marge: number } | null {
  if (coutDesProduits === null && autresFrais === null) return null
  const total = Math.round(((coutDesProduits ?? 0) + (autresFrais ?? 0)) * 100) / 100
  return { produits: coutDesProduits, autres: autresFrais, total, marge: Math.round((prix - total) * 100) / 100 }
}

// ── Paiement : par l'encaissement du rendez-vous ────────────────────────────

export type StatutPaiement = 'paye' | 'partiel' | 'impaye' | 'sans_rdv' | 'non_ajoute'

/** Le paiement d'un acte se lit sur son rendez-vous (montant dû / payé, la
 *  règle existante : payé ≥ dû → payé). Un acte dont le prix n'a pas été
 *  ajouté au rendez-vous n'est pas encore « à encaisser ». */
export function statutPaiement(
  acte: Pick<ActeDermato, 'appointment_id' | 'ajoute_au_rdv_le' | 'prix'>,
  rdv: { amount_due: number | null; amount_paid: number | null } | null,
): StatutPaiement {
  if (!acte.appointment_id || !rdv) return 'sans_rdv'
  if (!acte.ajoute_au_rdv_le && acte.prix > 0) return 'non_ajoute'
  const du = rdv.amount_due ?? 0
  const paye = rdv.amount_paid ?? 0
  if (du > 0 && paye >= du) return 'paye'
  if (paye > 0) return 'partiel'
  return 'impaye'
}

export const LIBELLES_PAIEMENT: Record<StatutPaiement, string> = {
  paye: 'Rendez-vous réglé',
  partiel: 'Rendez-vous réglé en partie',
  impaye: 'À encaisser',
  sans_rdv: 'Sans rendez-vous',
  non_ajoute: 'Prix non ajouté au rendez-vous',
}

/** Nouveau montant dû du rendez-vous quand on y ajoute le prix de l'acte. La
 *  base : le montant dû déjà fixé, sinon le tarif du motif, sinon 0. */
export function nouveauMontantDu(amountDue: number | null, tarifMotif: number | null, prixActe: number): number {
  const base = amountDue ?? tarifMotif ?? 0
  return Math.round((base + prixActe) * 100) / 100
}

// ── Compte rendu d'acte (document imprimable) ───────────────────────────────

export type BlocCr = { titre: string; texte: string }

export function compteRenduActe(
  a: ActeDermato,
  produits: ProduitActe[],
  lesion: string | null,
): BlocCr[] {
  const blocs: BlocCr[] = []
  const tete = [
    `${libelleType(a.type_acte)}${a.categorie_acte ? ` (${LIBELLES_CATEGORIE[a.categorie_acte].toLowerCase()})` : ''} — ${a.libelle}`,
    a.indication ? `Indication : ${a.indication}` : '',
    [a.localisation, lesion].filter(Boolean).length ? `Localisation : ${[a.localisation, lesion].filter(Boolean).join(' — ')}` : '',
  ].filter(Boolean)
  blocs.push({ titre: 'Acte', texte: tete.join('\n') })
  if (a.description?.trim()) blocs.push({ titre: 'Description', texte: a.description.trim() })
  if (a.compte_rendu?.trim()) blocs.push({ titre: 'Compte rendu', texte: a.compte_rendu.trim() })
  const utilises = produits.filter((p) => !p.retire_le)
  if (utilises.length) blocs.push({ titre: 'Produits utilisés', texte: utilises.map((p) => '- ' + phraseProduit(p)).join('\n') })
  if (a.statut === 'annule') blocs.push({ titre: 'Acte annulé', texte: a.motif_annulation ?? '' })
  return blocs
}

// ── Protocoles et séances ───────────────────────────────────────────────────

export type StatutSeance = 'prevue' | 'realisee' | 'annulee'
export type StatutProtocole = 'en_cours' | 'termine' | 'arrete'

export type Protocole = {
  id: string
  patient_id: string
  intitule: string
  type_acte: TypeActe
  categorie_acte: CategorieActe
  indication: string | null
  localisation: string | null
  lesion_id: string | null
  frequence_jours: number
  date_debut: string
  prix_convenu: number | null
  observations: string | null
  statut: StatutProtocole
  motif_arret: string | null
  created_at: string
  updated_at: string
}

export type Seance = {
  id: string
  protocole_id: string
  numero: number
  date_prevue: string
  statut: StatutSeance
  acte_id: string | null
  realisee_le: string | null
  observation: string | null
  motif_annulation: string | null
  /** v119 : rendez-vous pris pour la séance (NULL sans la migration). */
  appointment_id: string | null
  updated_at: string
}

export function lireProtocole(r: Record<string, unknown>): Protocole {
  return {
    id: String(r.id), patient_id: String(r.patient_id), intitule: String(r.intitule ?? ''),
    type_acte: (estTypeActe(r.type_acte) ? r.type_acte : 'autre') as TypeActe,
    categorie_acte: r.categorie_acte === 'esthetique' ? 'esthetique' : 'medical',
    indication: (r.indication as string | null) ?? null, localisation: (r.localisation as string | null) ?? null,
    lesion_id: (r.lesion_id as string | null) ?? null,
    frequence_jours: Number(r.frequence_jours ?? 0), date_debut: String(r.date_debut ?? '').slice(0, 10),
    prix_convenu: r.prix_convenu === null || r.prix_convenu === undefined ? null : Number(r.prix_convenu),
    observations: (r.observations as string | null) ?? null,
    statut: (['en_cours', 'termine', 'arrete'].includes(String(r.statut)) ? r.statut : 'en_cours') as StatutProtocole,
    motif_arret: (r.motif_arret as string | null) ?? null,
    created_at: String(r.created_at ?? ''), updated_at: String(r.updated_at ?? ''),
  }
}

export function lireSeance(r: Record<string, unknown>): Seance {
  return {
    id: String(r.id), protocole_id: String(r.protocole_id), numero: Number(r.numero ?? 0),
    date_prevue: String(r.date_prevue ?? '').slice(0, 10),
    statut: (['prevue', 'realisee', 'annulee'].includes(String(r.statut)) ? r.statut : 'prevue') as StatutSeance,
    acte_id: (r.acte_id as string | null) ?? null, realisee_le: (r.realisee_le as string | null) ?? null,
    observation: (r.observation as string | null) ?? null, motif_annulation: (r.motif_annulation as string | null) ?? null,
    appointment_id: (r.appointment_id as string | null) ?? null,
    updated_at: String(r.updated_at ?? ''),
  }
}

export const LIBELLES_STATUT_SEANCE: Record<StatutSeance, string> = { prevue: 'Prévue', realisee: 'Réalisée', annulee: 'Annulée' }
export const LIBELLES_STATUT_PROTOCOLE: Record<StatutProtocole, string> = { en_cours: 'En cours', termine: 'Terminé', arrete: 'Arrêté' }

/** Dates prévues : début + k × fréquence (dates civiles, sans fuseau). */
export function datesSeances(debut: string, nombre: number, frequenceJours: number): string[] {
  const d = new Date(debut + 'T00:00:00Z')
  return Array.from({ length: Math.max(0, nombre) }, (_, k) => {
    const x = new Date(d)
    x.setUTCDate(x.getUTCDate() + k * frequenceJours)
    return x.toISOString().slice(0, 10)
  })
}

export type EtatProtocole = {
  total: number
  realisees: number
  annulees: number
  restantes: number
  prochaine: Seance | null
  enRetard: Seance[]
  /** Part réalisée des séances non annulées (0–1). */
  avancement: number
}

/** La vue synthétique d'un protocole, dérivée de ses séances. */
export function etatProtocole(seances: Seance[], aujourdhui: string): EtatProtocole {
  const tri = [...seances].sort((a, b) => a.numero - b.numero)
  const realisees = tri.filter((s) => s.statut === 'realisee').length
  const annulees = tri.filter((s) => s.statut === 'annulee').length
  const prevues = tri.filter((s) => s.statut === 'prevue').sort((a, b) => a.date_prevue.localeCompare(b.date_prevue) || a.numero - b.numero)
  const utiles = tri.length - annulees
  return {
    total: tri.length, realisees, annulees, restantes: prevues.length,
    prochaine: prevues.find((s) => s.date_prevue >= aujourdhui) ?? null,
    enRetard: prevues.filter((s) => s.date_prevue < aujourdhui),
    avancement: utiles > 0 ? realisees / utiles : 0,
  }
}

/** La date proposée pour une séance ajoutée : la dernière séance + fréquence. */
export function dateSeanceSuivante(seances: Seance[], p: Pick<Protocole, 'date_debut' | 'frequence_jours'>): string {
  const derniere = [...seances].sort((a, b) => b.date_prevue.localeCompare(a.date_prevue))[0]
  return datesSeances(derniere?.date_prevue ?? p.date_debut, derniere ? 2 : 1, p.frequence_jours)[derniere ? 1 : 0]
}

export function problemesProtocole(x: {
  intitule: string; type_acte: string; nombre: number; frequence_jours: number; date_debut: string; prix_convenu: string
}): string[] {
  const p: string[] = []
  if (!x.intitule.trim()) p.push('Donnez un intitulé au protocole.')
  else if (x.intitule.trim().length > 120) p.push('Intitulé trop long (120 caractères).')
  if (!estTypeActe(x.type_acte)) p.push('Choisissez le type d’acte.')
  if (!Number.isInteger(x.nombre) || x.nombre < 1 || x.nombre > 60) p.push('Entre 1 et 60 séances.')
  if (!Number.isInteger(x.frequence_jours) || x.frequence_jours < 1 || x.frequence_jours > 365) p.push('Fréquence entre 1 et 365 jours.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.date_debut)) p.push('Date de début invalide.')
  const prix = lireMontant(x.prix_convenu)
  if (prix !== null && Number.isNaN(prix)) p.push('Prix convenu illisible.')
  return p
}

/** « toutes les 4 semaines », « tous les 10 jours », « chaque mois ». */
export function libelleFrequence(jours: number): string {
  if (jours === 1) return 'chaque jour'
  if (jours === 7) return 'chaque semaine'
  if (jours % 7 === 0 && jours <= 84) return `toutes les ${jours / 7} semaines`
  if (jours === 30) return 'chaque mois'
  if (jours % 30 === 0) return `tous les ${jours / 30} mois`
  return `tous les ${jours} jours`
}

/** Messages lisibles pour les refus de la base (v116). */
export function messageErreurActe(e: { code?: string; message?: string } | null | undefined, defaut: string): string {
  const m = e?.message ?? ''
  if (e?.code === '40001' || /n'est plus à faire/.test(m)) return 'Cette séance vient d’être réalisée ou annulée depuis un autre écran. La liste est rechargée.'
  if (/arrêté/.test(m)) return 'Ce protocole est arrêté : reprenez-le avant de réaliser une séance.'
  if (/appartient pas/.test(m)) return 'Une référence choisie n’appartient pas à ce dossier.'
  if (/annulé/.test(m) && /motif|pourquoi/i.test(m)) return 'Indiquez pourquoi.'
  if (/déjà été ajouté/.test(m)) return 'Le prix de cet acte a déjà été ajouté au rendez-vous.'
  if (e?.code === '23505') return 'Une autre séance vient d’être ajoutée depuis un autre écran. La liste est rechargée.'
  return defaut
}
