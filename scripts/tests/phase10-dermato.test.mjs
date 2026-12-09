// Phase 10 de la branche Dermatologie : corrections issues des tests globaux.
// Lecture du code et de la migration v120 — aucune donnée.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// Copié dans .tests-tmp/lib/ pour s'exécuter : le dépôt est deux niveaux plus haut.
const racine = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const lire = (f) => readFileSync(join(racine, f), 'utf8')

test('v120 : additive, droits retirés, ajout du prix d’un acte en une transaction', () => {
  const sql = lire('supabase/migration_v120_dermato_phase10.sql').replace(/--.*$/gm, '')
  assert.doesNotMatch(sql, /drop\s+table|delete\s+from|truncate\s+(table\s+)?public|drop\s+column/i)
  assert.match(sql, /create index if not exists idx_acte_produits_patient/)
  assert.match(sql, /create index if not exists idx_seances_protocole_patient/)
  for (const t of ['consultation_modeles', 'lesions_cutanees', 'consentements_photo']) {
    assert.match(sql, new RegExp(`revoke all on public\\.${t} from anon;`))
  }
  assert.match(sql, /revoke delete, truncate, references, trigger on public\.lesions_cutanees from authenticated/)
  assert.match(sql, /function public\.ajouter_acte_au_rdv\(p_acte uuid\)[\s\S]*security invoker/)
  assert.match(sql, /for update;[\s\S]*for update;/)
  assert.match(sql, /revoke all on function public\.ajouter_acte_au_rdv\(uuid\) from public, anon;/)
})

test('ajout du prix d’un acte : la base d’abord, l’ancien chemin seulement sans la v120', () => {
  const src = lire('components/dermato/ActesDermato.tsx')
  assert.match(src, /supabase\.rpc\('ajouter_acte_au_rdv', \{ p_acte: a\.id \}\)/)
  assert.match(src, /rpc\.error\.code !== '42883' && rpc\.error\.code !== 'PGRST202'/)
})

test('acte et séance : un rendez-vous annulé ou manqué n’est pas proposé', () => {
  const src = lire('components/dermato/ActesDermato.tsx')
  assert.match(src, /COLONNES_RDV = 'id, date, time, status, attendance,/)
  assert.match(src, /actif: r\.status !== 'cancelled' && r\.attendance !== 'absent'/)
  assert.match(src, /r\.date === s\.date_acte && \(r\.actif \|\| r\.id === s\.appointment_id\)/)
  assert.match(lire('components/dermato/ProtocolesDermato.tsx'), /rendezVous\.find\(\(r\) => r\.date === jour && r\.actif\)/)
})

test('consultation : enregistrement compté, date marocaine, barre de boutons qui passe à la ligne', () => {
  const src = lire('components/consultation/ConsultationStructuree.tsx')
  assert.match(src, /\.update\(corps\(statut, omettre\)\)\.eq\('id', courant\)\.select\('id'\)/)
  assert.match(src, /data\.length !== 1\) throw new Error\(NON_ENREGISTREE\)/)
  assert.match(src, /jourMarocDe\(new Date\(\)\.toISOString\(\)\)/)
  assert.match(src, /ml-auto flex flex-wrap items-center justify-end gap-2/)
})

test('retour après un document : jamais une adresse extérieure, même « /\\ »', () => {
  const garde = (back) => /^\/(?![/\\])/.test(back) && !/[\u0000-\u001f]/.test(back)
  assert.equal(garde('/consultation/abc'), true)
  for (const b of ['//site.test', '/\\site.test', 'https://site.test', '/a\nb']) assert.equal(garde(b), false, b)
  for (const f of ['app/dermato/acte/cr/[id]/page.tsx', 'app/dermato/consultation/cr/[id]/page.tsx', 'app/dermato/consultation/[patientId]/page.tsx']) {
    assert.ok(lire(f).includes('/^\\/(?![/\\\\])/.test(back)'), f)
  }
})

test('comptoir : ni réception ni inventaire sans lot sur un article suivi par lots', () => {
  const src = lire('app/api/cabinet/stock/[id]/mouvement/route.ts')
  assert.match(src, /if \(sens !== 'sortie'\)/)
  assert.match(src, /suivi_lots/)
  assert.match(src, /status: 409/)
})

test('photos : un décodage à la fois, vignettes différées, comparaison côte à côte', () => {
  const src = lire('components/dermato/PhotosDermato.tsx')
  assert.doesNotMatch(src, /Promise\.all\(\[\s*redimensionnerEnJpeg/)
  assert.match(src, /loading="lazy" decoding="async"/)
  assert.match(src, /grid min-h-0 flex-1 grid-cols-2/)
})

// ── Décisions du 9 déc. 2026 ───────────────────────────────────────────────

test('séance annulée ou protocole arrêté : leurs rendez-vous à venir sont annulés (plus de rappel)', () => {
  const src = lire('components/dermato/ProtocolesDermato.tsx')
  assert.match(src, /async function annulerRdvDesSeances\(/)
  // Par la route habituelle de l'agenda, pas par une écriture directe.
  assert.match(src, /fetch\(`\/api\/appointments\/\$\{rdv\.id\}`, \{\s*method: 'PATCH'[\s\S]*status: 'cancelled'/)
  // Seulement les rendez-vous à venir.
  assert.match(src, /if \(!rdv \|\| rdv\.date < jour\) continue/)
  // Les deux chemins l'appellent.
  assert.match(src, /const r = await annulerRdvDesSeances\(\[se\]\)/)
  assert.match(src, /annulerRdvDesSeances\(seancesDe\(proto\.id\)\.filter\(\(x\) => x\.statut === 'prevue'\)\)/)
  // Un échec est dit, pas avalé.
  assert.match(src, /Annulez-le depuis l’agenda/)
  assert.doesNotMatch(src, /reste dans l’agenda : annulez-le aussi/)
})

test('export patient : tout le dossier, sans notes privées ni jetons', async () => {
  const src = lire('app/api/patient/data/route.ts')
  for (const t of ['consultations', 'patient_pathologies', 'vaccinations', 'endoscopies', 'perio_charts',
    'ortho_treatments', 'care_sheets', 'lab_works', 'whatsapp_conversations', 'journal_medical', 'credit_notes',
    'resultats', 'actes_patient', 'lesions_cutanees', 'consentements_photo', 'acte_produits',
    'protocoles_dermato', 'seances_protocole', 'appointments', 'prescriptions', 'patient_documents']) {
    assert.match(src, new RegExp(`lire\\('[^']+', '${t}'`), `export : ${t}`)
  }
  // Plus de filtre qui écartait les actes dentaires ou les résultats non dermato.
  assert.doesNotMatch(src, /\.not\('type_acte', 'is', null\)/)
  assert.doesNotMatch(src, /\.eq\('branche', 'dermato'\)/)
  // Les photos ne sont pas répétées dans les documents ; une section en échec est nommée.
  assert.match(src, /const documents = fichiers\.filter\(\(d: any\) => d\.categorie !== 'photo_clinique'\)/)
  assert.match(src, /sections_indisponibles: indisponibles/)

  const { nettoyer } = await import('./export-patient.js')
  const [r] = nettoyer([{ id: 1, doctor_notes: 'privé', confirm_token: 'x', file_path: 'a/b', notes: 'ok',
    doctor: { name: 'Dr', secret_hash: 'y' }, items: [{ label: 'l', cancel_token: 'z' }] }])
  assert.deepEqual(r, { id: 1, notes: 'ok', doctor: { name: 'Dr' }, items: [{ label: 'l' }] })
})
