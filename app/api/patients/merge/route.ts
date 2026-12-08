// Fusionne deux fiches patient en double (du même médecin).
// Complète les champs manquants de la fiche "cible", puis déplace TOUT le
// dossier de la fiche "source" vers elle et supprime la source, en une seule
// transaction (fonction fusionner_fiches_patient, migration v103).
// Réservé au médecin propriétaire des deux fiches.
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { logAccesDossier } from '@/lib/audit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const { keepId, mergeId } = await req.json()
  if (!keepId || !mergeId || keepId === mergeId) {
    return NextResponse.json({ error: 'Fiches invalides' }, { status: 400 })
  }

  const { data: doctor } = await supabase
    .from('doctors').select('id, name').eq('email', user.email).single()
  if (!doctor) return NextResponse.json({ error: 'Médecin introuvable' }, { status: 404 })

  // Vérifie que les DEUX fiches appartiennent bien à ce médecin
  const { data: both } = await supabase
    .from('patients').select('*').in('id', [keepId, mergeId]).eq('doctor_id', doctor.id)
  if (!both || both.length !== 2) {
    return NextResponse.json({ error: 'Fiches introuvables' }, { status: 404 })
  }
  const keep = both.find((p) => p.id === keepId)!
  const merge = both.find((p) => p.id === mergeId)!

  // ── Garde-fous : refuser la fusion de deux personnes DIFFÉRENTES ──
  // La fusion est irréversible et mélange dossiers médicaux ET accès patient.
  // Deux comptes patients distincts = deux personnes, jamais un doublon.
  if (keep.user_id && merge.user_id && keep.user_id !== merge.user_id) {
    return NextResponse.json({
      error: 'Ces deux fiches sont rattachées à deux comptes patients différents : il ne s\'agit pas d\'un doublon. Fusion refusée.',
    }, { status: 409 })
  }
  // Deux dates de naissance renseignées et différentes = deux personnes
  // (cas fréquent en pédiatrie : frères et sœurs de même nom).
  if (keep.birth_date && merge.birth_date && keep.birth_date !== merge.birth_date) {
    return NextResponse.json({
      error: 'Ces deux fiches ont des dates de naissance différentes : il ne s\'agit pas d\'un doublon. Fusion refusée.',
    }, { status: 409 })
  }

  // Le médecin est l'auteur des champs repris sur la fiche conservée
  // (allergies, antécédents…) : le journal médical (v106) le saura.
  const db = createAdminClient({ role: 'medecin', userId: user.id, email: user.email, nom: doctor.name ?? null })

  // 1. Complète les champs vides de la cible avec ceux de la source (sans écraser).
  // Fait AVANT le déplacement : si la fusion échoue ensuite, la fiche conservée
  // a seulement gagné des informations du doublon, qui, lui, est intact.
  const fill: Record<string, unknown> = {}
  // `user_id` est transféré uniquement si la fiche conservée n'en a pas : c'est le
  // cas légitime (même patient inscrit deux fois) — les cas ambigus ont été
  // refusés plus haut.
  for (const f of ['email', 'age', 'allergies', 'chronic_conditions', 'current_treatments', 'notes', 'user_id',
    'birth_date', 'sex', 'cin', 'mutuelle', 'address', 'blood_group', 'surgeries', 'vaccinations',
    'gestational_age_weeks', 'parent1_name', 'parent1_phone', 'parent2_name', 'parent2_phone',
    'primary_contact', 'family_id', 'is_child',
    // Dermatologie (v112). Absentes avant la migration : la règle ci-dessous
    // ne trouve alors rien à reprendre, et la fusion n'en dépend pas.
    'phototype', 'antecedents_dermato', 'traitements_anterieurs'] as const) {
    if ((keep[f] == null || keep[f] === '') && merge[f] != null && merge[f] !== '') fill[f] = merge[f]
  }
  // Les étiquettes de pathologie (v72) ne se « complètent » pas : elles
  // s'ADDITIONNENT. La règle ci-dessus ne remplit que ce qui est vide, et un
  // tableau vide n'est ni null ni '' — les étiquettes de la fiche supprimée
  // auraient donc été perdues en silence, sur la fiche d'un chronique,
  // c'est-à-dire exactement là où elles servent.
  const etiquettes = Array.isArray((keep as Record<string, unknown>).conditions)
    || Array.isArray((merge as Record<string, unknown>).conditions)
    ? Array.from(new Set([
        ...(((keep as Record<string, unknown>).conditions as string[] | undefined) ?? []),
        ...(((merge as Record<string, unknown>).conditions as string[] | undefined) ?? []),
      ]))
    : null
  if (etiquettes) fill.conditions = etiquettes

  if (Object.keys(fill).length > 0) {
    // Colonne absente (v72 pas encore passée) : on réessaie sans les
    // étiquettes plutôt que de faire échouer toute la fusion.
    const { error: fillErr } = await db.from('patients').update(fill).eq('id', keepId)
    if (fillErr && (fillErr.code === '42703' || fillErr.code === 'PGRST204')) {
      delete fill.conditions
      if (Object.keys(fill).length > 0) await db.from('patients').update(fill).eq('id', keepId)
    } else if (fillErr) {
      console.error('[fusion] champs non repris :', fillErr.code)
    }
  }

  // 2. Déplace TOUT le dossier puis supprime le doublon, en une seule
  // transaction, dans la base (migration v103). Il n'y a plus de liste de
  // tables ici : l'ancienne en oubliait une quinzaine (devis, actes, feuilles
  // de soins, labo, paro, ortho, vaccins, consultations…), détruites en
  // cascade avec le doublon. La fonction lit toutes les tables liées dans le
  // catalogue ; si une étape échoue, rien n'a bougé.
  const { data: deplaces, error: fusionErr } = await db.rpc('fusionner_fiches_patient', {
    p_garder: keepId, p_absorber: mergeId,
  })
  if (fusionErr) {
    // Fonction absente : la migration v103 n'est pas passée. On REFUSE plutôt
    // que de retomber sur l'ancienne méthode, qui perdait des données.
    if (fusionErr.code === 'PGRST202' || fusionErr.code === '42883') {
      return NextResponse.json({
        error: 'La fusion de fiches est momentanément indisponible (mise à jour de la base en attente). Aucune donnée n\'a été modifiée.',
      }, { status: 503 })
    }
    // Pas de message de la base au client : il peut citer une table ou une
    // valeur. Le code suffit au diagnostic.
    console.error('[fusion] échec, rien n\'a été déplacé :', fusionErr.code)
    return NextResponse.json({
      error: 'La fusion a échoué. Aucune donnée n\'a été déplacée ni supprimée.',
    }, { status: 500 })
  }

  // 3. Trace. Les nombres de lignes déplacées par table, jamais de contenu.
  await logAccesDossier({
    doctorId: doctor.id,
    actorUserId: user.id,
    actorRole: 'medecin',
    actorEmail: user.email,
    action: 'patient_fusionne',
    patientId: keepId,
    extra: { fiche_absorbee: mergeId, deplaces: deplaces ?? {} },
  })

  return NextResponse.json({ success: true })
}
