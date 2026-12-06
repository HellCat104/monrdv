// Simulateur du chatbot WhatsApp, réservé au praticien connecté.
//
// POURQUOI UNE ROUTE À PART, ET POURQUOI ELLE EST AUTHENTIFIÉE
// Elle appelle `traiter()`, c'est-à-dire la MÊME machine à états que le webhook
// Meta : ce qui se passe ici est exactement ce que vivra le patient. Elle crée
// donc de VRAIS rendez-vous dans l'agenda. Laisser cela ouvert équivaudrait à
// offrir une création de RDV sans contrôle, pour n'importe quel médecin.
//
// Son intérêt : tout le parcours est testable, et corrigeable, avant que le
// compte Meta ne soit vérifié — ce qui est le chemin critique du projet.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/server'
import { normaliserTelephone } from '@/lib/telephone'
import { traiter } from '@/lib/whatsapp/traiter'

async function medecinConnecte() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('doctors')
    .select('id, slug, name')
    .eq('email', user.email)
    .maybeSingle()
  return data ?? null
}

/**
 * Le médecin connecté, pour que le simulateur sache quel lien wa.me imiter.
 *
 * Le bouton « Arrivée par lien » envoyait un slug écrit en dur (`dr-benali`)
 * qui ne correspondait à aucun médecin : il ne résolvait rien et retombait sur
 * le parcours « praticien inconnu », rendant intestable le parcours d'un
 * nouveau patient arrivé par lien. Le slug vient maintenant de la base.
 */
export async function GET() {
  const medecin = await medecinConnecte()
  if (!medecin) return NextResponse.json({ error: SESSION_EXPIREE }, { status: 401 })
  return NextResponse.json({ slug: medecin.slug, nom: medecin.name })
}

/**
 * Le simulateur parle au nom d'un numéro de téléphone. Une conversation est
 * unique par numéro, tous cabinets confondus : sans ce contrôle, un médecin
 * pouvait reprendre, ou effacer, la conversation qu'un patient mène avec un
 * AUTRE cabinet en tapant son numéro. On n'autorise que les numéros sans
 * conversation, ou dont la conversation est déjà rattachée à ce médecin (ou à
 * aucun, tant que le praticien n'a pas été choisi).
 */
async function numeroAutorise(waId: string, doctorId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from('whatsapp_conversations')
    .select('doctor_id')
    .eq('wa_id', waId)
    .maybeSingle()
  return !data || data.doctor_id == null || data.doctor_id === doctorId
}

const NUMERO_AUTRE_CABINET =
  'Ce numéro a une conversation en cours avec un autre cabinet : le simulateur ne peut pas l\'utiliser. Choisissez un autre numéro de test.'

// « Non autorisé » tout court a fait chercher un défaut du chatbot là où il n'y
// en avait pas : une session qui expire en plein parcours interrompt la
// conversation sans rien expliquer. Le simulateur se consulte longtemps — bien
// plus que la durée d'une session — il doit donc nommer ce qui arrive.
const SESSION_EXPIREE =
  'Session expirée — rechargez la page et reconnectez-vous. La conversation en cours est conservée.'

export async function POST(req: NextRequest) {
  const medecin = await medecinConnecte()
  if (!medecin) {
    return NextResponse.json({ error: SESSION_EXPIREE }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const waId = normaliserTelephone(String(body.waId ?? ''))
  if (!waId) {
    return NextResponse.json({ error: 'Numéro de téléphone manquant ou invalide' }, { status: 400 })
  }
  if (!(await numeroAutorise(waId, medecin.id))) {
    return NextResponse.json({ error: NUMERO_AUTRE_CABINET }, { status: 403 })
  }

  try {
    const resultat = await traiter({
      waId,
      texte: typeof body.texte === 'string' ? body.texte : undefined,
      choix: typeof body.choix === 'string' ? body.choix : undefined,
    })
    return NextResponse.json(resultat)
  } catch (e) {
    // Table introuvable. Deux causes possibles, et le code ne peut PAS les
    // distinguer : PostgREST répond pareil pour une table qui n'existe pas
    // (42P01) et pour une table absente de son cache de schéma (PGRST205).
    // Le message doit donc nommer les deux — c'est précisément la confusion
    // qui a coûté trois semaines sur la v65, où les tables étaient bien là et
    // où seul le `notify` manquait.
    if (e instanceof Error && e.message === 'MIGRATION_V73_ABSENTE') {
      return NextResponse.json(
        {
          error:
            "Table whatsapp_conversations introuvable. Deux causes possibles — la migration v73 " +
            "n'a pas été lancée, OU elle l'a été sans recharger le cache. Pour trancher : " +
            "select to_regclass('public.whatsapp_conversations');  →  null = lancer la v73, " +
            "sinon = notify pgrst, 'reload schema';",
        },
        { status: 503 }
      )
    }
    console.error('[simulateur whatsapp]', e)
    // Le message RÉEL, pas « erreur du simulateur ». Cette route n'est
    // accessible qu'au médecin connecté, et c'est un outil de mise au point :
    // masquer la cause revient à le rendre inutile au moment précis où il
    // servirait. Les routes publiques, elles, restent avares en détails.
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : String(e),
        pile: e instanceof Error ? (e.stack ?? '').split('\n').slice(0, 6).join('\n') : undefined,
      },
      { status: 500 }
    )
  }
}

/** Remet la conversation à zéro, pour rejouer un parcours depuis le début. */
export async function DELETE(req: NextRequest) {
  const medecin = await medecinConnecte()
  if (!medecin) {
    return NextResponse.json({ error: SESSION_EXPIREE }, { status: 401 })
  }
  const waId = normaliserTelephone(new URL(req.url).searchParams.get('waId') ?? '')
  if (!waId) return NextResponse.json({ error: 'Numéro manquant' }, { status: 400 })
  if (!(await numeroAutorise(waId, medecin.id))) {
    return NextResponse.json({ error: NUMERO_AUTRE_CABINET }, { status: 403 })
  }

  // Le filtre sur le médecin (ou aucun) est répété dans la requête : entre le
  // contrôle et la suppression, la conversation a pu être rattachée ailleurs.
  await createAdminClient().from('whatsapp_conversations').delete()
    .eq('wa_id', waId)
    .or(`doctor_id.is.null,doctor_id.eq.${medecin.id}`)
  return NextResponse.json({ ok: true })
}
