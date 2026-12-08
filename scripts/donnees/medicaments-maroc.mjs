// Base marocaine des médicaments, au format de l'application.
//
// Même fusion que le classeur livré le 8 déc. 2026
// (~/Documents/MonRDV/Base de données/Médicaments/, script fusion-medicaments.mjs) :
// cabdivin.com (base principale : prix, statut de commercialisation) + med.ma
// (DCI, classe détaillée), doublons retirés. Rien n'est inventé ni complété :
// un champ absent des deux sources reste vide.
//
// Usage : node scripts/donnees/medicaments-maroc.mjs <cabdivin.ndjson> <medma.ndjson> <AAAA-MM-JJ>
// Sortie : lib/data/medicaments-maroc.json (lu par le SERVEUR seulement —
// app/api/medicaments — et jamais envoyé en bloc au navigateur).

import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [, , FICHIER_CAB, FICHIER_MED, JOUR_COLLECTE] = process.argv
if (!FICHIER_CAB || !FICHIER_MED || !/^\d{4}-\d{2}-\d{2}$/.test(JOUR_COLLECTE ?? '')) {
  console.error('Usage : node scripts/donnees/medicaments-maroc.mjs <cabdivin.ndjson> <medma.ndjson> <AAAA-MM-JJ>')
  process.exit(1)
}
const lire = (f) => existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const cab = lire(FICHIER_CAB).filter((x) => !x.absent)
const med = lire(FICHIER_MED).filter((x) => x.nom)
// Normalisation pour comparer : majuscules, sans accents ni ponctuation ni espaces.
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  .replace(/\bBOITE\b|\bBTE\b/g, 'BOITE').replace(/[^A-Z0-9]/g, '')
const casse = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : ''
const prix = (s) => { if (!s) return null; const n = Number(s.replace(/[^\d,]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null }

// ── 1. cabdivin : la base principale (prix, statut) ─────────────────────────
let lignes = cab.map((x) => {
  const c = x.champs
  return {
    nom: x.nom,
    substance: c['Substance active'] ?? '',
    dosage: c['Dosage'] ?? '',
    forme: casse(c['Forme'] ?? ''),
    presentation: casse(c['Présentation'] ?? ''),
    classe: casse(c['Classe thérapeutique'] ?? ''),
    classeDetail: '', dci: '', famille: '',
    ppv: prix(c['Prix public (PPV)']),
    statut: c['Statut de commercialisation'] ?? '',
    labo: c['Laboratoire'] ?? '',
    sources: ['cabdivin.com'],
    lien: x.url, lien2: '',
  }
})

// Doublons exacts dans cabdivin : tous les champs identiques (seul le lien diffère).
const doublons = []
const vus = new Map()
lignes = lignes.filter((l) => {
  const k = [l.nom, l.substance, l.dosage, l.forme, l.presentation, l.ppv, l.statut, l.labo].map(norm).join('|')
  if (vus.has(k)) { doublons.push([l, vus.get(k), 'cabdivin : fiche en double (tous les champs identiques)']); return false }
  vus.set(k, l); return true
})

// ── 2. med.ma : enrichit (classe détaillée) ou ajoute ce qui manque ─────────
// Nom med.ma : « AUGMENTIN 1 G / 125 MG, Sachet » → nom avant la virgule.
const parCle = new Map()
const cle = (nom, pres) => norm(nom) + '#' + norm(pres)
for (const l of lignes) {
  const k = cle(l.nom, l.presentation)
  if (!parCle.has(k)) parCle.set(k, [])
  parCle.get(k).push(l)
}
const nombres = (p) => (norm(p).match(/\d+/g) ?? []).join('-')
const parNomNb = new Map()
for (const l of lignes) {
  const k = norm(l.nom) + '#' + nombres(l.presentation)
  if (!parNomNb.has(k)) parNomNb.set(k, [])
  parNomNb.get(k).push(l)
}
// Noms cabdivin triés du plus long au plus court, pour retrouver « ACCUPRIL 5 MG » dans « ACCUPRIL 5 mg Comprimé ».
const nomsCab = [...new Set(lignes.map((l) => norm(l.nom)))].filter((n) => n.length >= 5).sort((a, b) => b.length - a.length)
const pourcent = (n) => n.replace(/(\d+(?:[.,]\d+)?)\s*%/g, (_, x) => String(Number(x.replace(',', '.')) / 100))
let enrichies = 0, ajoutees = 0, parNombres = 0, parPrefixe = 0
const vide = (v) => !v || /^NON RENSEIGN/i.test(v) ? '' : v
const medVus = new Set()
for (const x of med) {
  const c = x.champs
  const nomCourt = x.nom.replace(/,[^,]*$/, '').trim()
  const forme = x.nom.includes(',') ? x.nom.replace(/^.*,\s*/, '').trim() : ''
  const pres = c['Présentation'] ?? ''
  const kMed = [nomCourt, pres, c['Laboratoire'], c['Composition']].map(norm).join('|')
  if (medVus.has(kMed)) { doublons.push([{ nom: x.nom, presentation: pres, labo: c['Laboratoire'] ?? '', lien: x.url, sources: ['med.ma'] }, null, 'med.ma : fiche en double']); continue }
  medVus.add(kMed)
  let cibles = parCle.get(cle(nomCourt, pres))
  if (!cibles && nombres(pres)) { cibles = parNomNb.get(norm(nomCourt) + '#' + nombres(pres)); if (cibles) parNombres++ }
  if (!cibles) {
    const n = norm(pourcent(nomCourt))
    const base = nomsCab.find((b) => n.startsWith(b) && /\d/.test(b) && !(/\d$/.test(b) && /\d/.test(n[b.length] ?? "")))
    if (base) {
      cibles = parCle.get(base + '#' + norm(pres)) ?? (nombres(pres) ? parNomNb.get(base + '#' + nombres(pres)) : undefined)
      if (cibles) parPrefixe++
    }
  }
  if (cibles) {
    for (const l of cibles) {
      if (!l.classeDetail && c['Classe thérapeutique']) l.classeDetail = c['Classe thérapeutique']
      if (!l.dci && c['DCI']) l.dci = c['DCI']
      if (!l.famille && c['Famille']) l.famille = casse(c['Famille'])
      if (!l.sources.includes('med.ma')) { l.sources.push('med.ma'); l.lien2 = x.url }
    }
    doublons.push([{ nom: x.nom, presentation: pres, labo: c['Laboratoire'] ?? '', lien: x.url, sources: ['med.ma'] }, cibles[0], 'présent dans les deux sites (même nom, même présentation) : informations réunies'])
    enrichies++
    continue
  }
  ajoutees++
  lignes.push({
    nom: nomCourt,
    substance: (c['Composition'] ?? '').replace(/\s*\|\s*/g, ' // ').toUpperCase(),
    dosage: (c['Dosage'] ?? '').replace(/\s*\|\s*/g, ' / '),
    forme: casse(forme), presentation: casse(pres),
    classe: '', classeDetail: c['Classe thérapeutique'] ?? '', dci: c['DCI'] ?? '', famille: casse(c['Famille'] ?? ''),
    ppv: null, statut: '', labo: vide(c['Laboratoire']),
    sources: ['med.ma'], lien: x.url, lien2: '',
  })
}

lignes.sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.presentation.localeCompare(b.presentation, 'fr'))

// ── 3. Sortie compacte : une ligne = un tableau, l'ordre des colonnes est donné
// une fois. Les liens gardent la page source de chaque fiche (vérifiable).
const COLONNES = ['nom', 'substance', 'dci', 'dosage', 'forme', 'presentation', 'labo', 'statut', 'ppv', 'classe', 'classeDetail', 'famille', 'sources', 'lien', 'lien2']
const sortie = {
  sources: ['cabdivin.com', 'med.ma'],
  collecte_le: JOUR_COLLECTE,
  note: 'Statut et prix : cabdivin.com seul. med.ma n’affiche pas ses prix publiquement ; une fiche présente sur med.ma seul n’a ni statut ni prix.',
  colonnes: COLONNES,
  lignes: lignes.map((l) => COLONNES.map((c) => c === 'sources' ? l.sources.join('+') : (l[c] ?? ''))),
}
const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const cible = join(racine, 'lib', 'data', 'medicaments-maroc.json')
mkdirSync(dirname(cible), { recursive: true })
writeFileSync(cible, JSON.stringify(sortie))
console.log(`${lignes.length} présentations écrites dans ${cible} (${doublons.length} doublons écartés)`)
