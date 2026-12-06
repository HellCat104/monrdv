// Historique des modifications médicales d'un patient (journal v106).
//
// Lecture réservée au MÉDECIN propriétaire, comme le journal des accès : la
// table journal_medical est en RLS sans règle, elle ne se lit qu'ici, après
// vérification que le patient appartient au cabinet appelant.
//
// Jamais tout le journal d'un coup : une page (30 par défaut) des événements
// les plus récents, SANS les valeurs avant/après — elles ne partent que pour
// l'événement qu'on ouvre (`?evenement=<id>`). Le dossier ne charge rien tant
// que la rubrique n'est pas ouverte.
//
// Chaque première page lue est elle-même consignée (« journal_consulte ») dans
// le journal des accès.

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canAccess } from '@/lib/plan'
import { logAccesDossier } from '@/lib/audit'
import { lireRequete, critereDuFiltre, bornesPeriode, encoderCurseur } from '@/lib/journal-medical'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const COLONNES_LISTE =
  'id, entite, table_source, entite_id, action, champs, motif, motif_type, version_precedente_id, ' +
  'acteur_user_id, acteur_role, acteur_nom, acteur_email, origine, cree_le'

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) return NextResponse.json({ error: 'Patient introuvable' }, { status: 404 })

  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const { data: doctor } = await supabase
    .from('doctors').select('id, plan, name').eq('email', user.email).single()
  if (!doctor) return NextResponse.json({ error: 'Médecin introuvable' }, { status: 404 })
  if (!canAccess(doctor.plan, 'records')) {
    return NextResponse.json({ error: 'Votre forfait ne donne pas accès au dossier médical' }, { status: 403 })
  }

  const { data: patient } = await supabase
    .from('patients').select('id').eq('id', params.id).eq('doctor_id', doctor.id).maybeSingle()
  if (!patient) return NextResponse.json({ error: 'Patient introuvable' }, { status: 404 })

  const admin = createAdminClient()
  const params2 = req.nextUrl.searchParams

  // ── Un événement, avec son avant / après ─────────────────────────────────
  const evenement = params2.get('evenement')
  if (evenement) {
    if (!UUID.test(evenement)) return NextResponse.json({ error: 'Événement introuvable' }, { status: 404 })
    const { data, error } = await admin
      .from('journal_medical')
      .select(`${COLONNES_LISTE}, avant, apres`)
      .eq('id', evenement)
      .eq('patient_id', params.id)
      .eq('cabinet_id', doctor.id)
      .maybeSingle()
    if (error) return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Événement introuvable' }, { status: 404 })
    return NextResponse.json({ evenement: data })
  }

  // ── Les versions d'une ordonnance, de la première à la dernière ─────────
  // Lu par le client du MÉDECIN (RLS) et borné au patient : on ne compare que
  // les ordonnances de ce dossier. En « * » : sans la v107, une ordonnance n'a
  // qu'une version et se lit quand même.
  const versions = params2.get('versions')
  if (versions) {
    if (!UUID.test(versions)) return NextResponse.json({ error: 'Ordonnance introuvable' }, { status: 404 })
    const { data: o } = await supabase
      .from('prescriptions').select('*')
      .eq('id', versions).eq('doctor_id', doctor.id).eq('patient_id', params.id).maybeSingle()
    if (!o) return NextResponse.json({ error: 'Ordonnance introuvable' }, { status: 404 })
    const racine = (o as { racine_id?: string | null }).racine_id ?? o.id
    const { data: chaine } = (o as { racine_id?: unknown }).racine_id !== undefined
      ? await supabase.from('prescriptions').select('*')
          .eq('doctor_id', doctor.id).eq('patient_id', params.id)
          .or(`id.eq.${racine},racine_id.eq.${racine}`)
      : { data: [o] }
    const liste = ((chaine ?? [o]) as { version?: number | null }[])
      .sort((x, y) => (x.version ?? 1) - (y.version ?? 1))
    return NextResponse.json({ versions: liste })
  }

  // ── Une page de la liste ─────────────────────────────────────────────────
  const r = lireRequete(params2)
  const critere = critereDuFiltre(r.filtre)
  const { depuis, jusqua } = bornesPeriode(r.du, r.au)

  let q = admin
    .from('journal_medical')
    .select(COLONNES_LISTE)
    .eq('patient_id', params.id)
    .eq('cabinet_id', doctor.id)
  if (critere.entites) q = q.in('entite', critere.entites)
  if (critere.champsUnParmi) q = q.overlaps('champs', critere.champsUnParmi)
  if (r.acteur) q = q.eq('acteur_user_id', r.acteur)
  else if (r.role) q = q.eq('acteur_role', r.role)
  if (depuis) q = q.gte('cree_le', depuis)
  if (jusqua) q = q.lt('cree_le', jusqua)
  if (r.curseur) {
    const t = `"${r.curseur.instant}"`
    q = q.or(`cree_le.lt.${t},and(cree_le.eq.${t},id.lt.${r.curseur.id})`)
  }
  // Une ligne de plus que la page : savoir s'il en reste, sans compter tout.
  const { data, error } = await q
    .order('cree_le', { ascending: false })
    .order('id', { ascending: false })
    .limit(r.taille + 1)

  if (error) {
    // Migration v106 pas encore passée : la rubrique le dit, sans planter.
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return NextResponse.json({ evenements: [], suite: null, indisponible: true })
    }
    return NextResponse.json({ error: 'Lecture impossible' }, { status: 500 })
  }

  const lignes = data ?? []
  const page = lignes.slice(0, r.taille) as unknown as { id: string; cree_le: string }[]
  const derniere = page[page.length - 1]
  const suite = lignes.length > r.taille && derniere
    ? encoderCurseur({ instant: derniere.cree_le, id: derniere.id })
    : null

  // Première page seulement : la liste des personnes du cabinet pour le
  // filtre « utilisateur », et la trace de la consultation du journal.
  let utilisateurs: { id: string; nom: string; role: 'medecin' | 'secretaire' }[] | undefined
  if (!r.curseur) {
    const { data: equipe } = await admin
      .from('cabinet_staff').select('auth_user_id, name, email').eq('doctor_id', doctor.id)
    utilisateurs = [
      { id: user.id, nom: doctor.name ?? 'Médecin', role: 'medecin' as const },
      ...((equipe ?? []) as { auth_user_id: string | null; name: string | null; email: string }[])
        .filter((s) => s.auth_user_id)
        .map((s) => ({ id: s.auth_user_id as string, nom: s.name || s.email, role: 'secretaire' as const })),
    ]
    await logAccesDossier({
      doctorId: doctor.id,
      actorUserId: user.id,
      actorRole: 'medecin',
      actorEmail: user.email,
      action: 'journal_consulte',
      patientId: params.id,
      extra: { filtre: r.filtre },
    })
  }

  return NextResponse.json({ evenements: page, suite, utilisateurs })
}
