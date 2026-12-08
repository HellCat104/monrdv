// Extrait de la CIM-11 (OMS) : les diagnostics utiles en dermatologie.
//
// Source : « SimpleTabulation-ICD-11-MMS-fr » publié par l'OMS
//   https://icdcdn.who.int/static/releasefiles/2026-01/SimpleTabulation-ICD-11-MMS-fr.zip
// Licence : CC BY-ND 3.0 IGO — usage commercial permis, SANS adaptation des
// codes ni des intitulés. On en retient un sous-ensemble ; chaque intitulé est
// recopié tel quel (seuls les tirets de profondeur « - - » sont retirés : c'est
// la mise en forme du fichier, pas l'intitulé).
//
// Usage : node scripts/donnees/cim11-dermato.mjs <SimpleTabulation-ICD-11-MMS-fr.txt> <version AAAA-MM>
// Sortie : lib/data/cim11-dermato.json

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [, , fichier, version] = process.argv
if (!fichier || !/^\d{4}-\d{2}$/.test(version ?? '')) {
  console.error('Usage : node scripts/donnees/cim11-dermato.mjs <fichier .txt> <version AAAA-MM>')
  process.exit(1)
}
const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

// Chapitre 14 (Maladies de la peau) en entier, plus ces groupes d'autres
// chapitres : infections de la peau (01) et tumeurs cutanées (02).
const CHAPITRES = new Set(['14'])
const BLOCS = new Set([
  'BlockL1-1B7', // Infections bactériennes pyogènes de la peau
  'BlockL1-1E7', // Infections virales à lésions cutanées ou muqueuses (dont verrues)
  'BlockL1-1F2', // Mycoses
  'BlockL2-1G0', // Infestations par des ectoparasites (gale, pédiculose)
  'BlockL3-2B0', // Lymphomes cutanés primitifs
  'BlockL3-2C3', // Tumeurs malignes de la peau
  'BlockL3-2F2', // Tumeurs cutanées bénignes
])
// Codes isolés hors de ces groupes : in situ cutanés et Kaposi.
const PREFIXES = ['2E63', '2E64', '2B57']

const sansGuillemets = (s) => s.replace(/^"|"$/g, '').replace(/""/g, '"')
const lignes = readFileSync(fichier, 'utf8').replace(/^﻿/, '').split(/\r?\n/)
const entete = lignes[0].split('\t')
const col = (nom) => { const i = entete.indexOf(nom); if (i < 0) throw new Error('colonne absente : ' + nom); return i }
const C = { code: col('Code'), titre: col('Title'), chap: col('ChapterNo'), uri: col('Linearization URI'), g1: col('Grouping1') }

const codes = []
const vus = new Set()
for (const l of lignes.slice(1)) {
  const c = l.split('\t')
  const code = c[C.code]
  if (!code) continue
  const groupes = c.slice(C.g1, C.g1 + 5)
  const garde = CHAPITRES.has(c[C.chap]) || groupes.some((g) => BLOCS.has(g)) || PREFIXES.some((p) => code === p || code.startsWith(p + '.'))
  if (!garde || vus.has(code)) continue
  vus.add(code)
  const titre = sansGuillemets(c[C.titre]).replace(/^(-\s)+/, '').trim()
  const id = (c[C.uri].match(/\/(\d+)(?:\/[a-z]+)?$/) ?? [])[1] ?? ''
  if (!titre) continue
  codes.push([code, titre, id])
}

const sortie = {
  source: 'CIM-11 pour les statistiques de mortalité et de morbidité (CIM-11 MMS), version française',
  editeur: 'Organisation mondiale de la Santé',
  version,
  licence: 'CC BY-ND 3.0 IGO',
  lien: 'https://icd.who.int/browse/latest-release/mms/fr',
  extrait: 'Chapitre 14 (maladies de la peau), infections cutanées, mycoses, ectoparasites, tumeurs cutanées',
  codes,
}
const cible = join(racine, 'lib', 'data', 'cim11-dermato.json')
mkdirSync(dirname(cible), { recursive: true })
writeFileSync(cible, JSON.stringify(sortie))
console.log(`${codes.length} codes écrits dans ${cible}`)
