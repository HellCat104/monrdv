// POST /api/presence — « ce médecin, ou sa secrétaire, utilise MonRDV aujourd'hui ».
//
// Appelé par components/shared/Presence.tsx, au plus une fois toutes les
// 15 minutes et seulement après un clic ou une touche. Une ligne par personne
// et par jour (migration v109) : le premier signe de la journée la crée, les
// suivants avancent l'heure de dernière activité.
//
// Les patients et les visiteurs ne sont JAMAIS enregistrés : seuls un compte
// médecin approuvé ou une secrétaire active le sont. La route ne renvoie
// rien (204) dans tous les cas, erreurs comprises : ce suivi ne doit jamais
// gêner le cabinet, et la page ne fait rien de la réponse.
import { NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { jourMaroc } from '@/lib/presence'

export const dynamic = 'force-dynamic'

const rien = () => new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })

export async function POST() {
  try {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const email = user?.email?.toLowerCase()
    if (!user || !email) return rien()

    const admin = createAdminClient()
    let doctorId: string | null = null
    let role: 'medecin' | 'secretaire' = 'medecin'

    const { data: doctor } = await admin
      .from('doctors').select('id').eq('email', user.email).eq('status', 'approved').maybeSingle()
    if (doctor) {
      doctorId = doctor.id
    } else {
      const { data: staff } = await admin
        .from('cabinet_staff').select('doctor_id').eq('email', email).eq('status', 'active')
        .order('created_at', { ascending: true }).limit(1).maybeSingle()
      if (staff?.doctor_id) { doctorId = staff.doctor_id; role = 'secretaire' }
    }
    if (!doctorId) return rien()

    // `premiere` n'est pas dans l'envoi : à la création elle prend l'heure du
    // moment (valeur par défaut), ensuite elle ne bouge plus — l'upsert ne
    // remplace que les colonnes envoyées.
    const { error } = await admin.from('presence_quotidienne').upsert(
      { user_id: user.id, jour: jourMaroc(), doctor_id: doctorId, role, derniere: new Date().toISOString() },
      { onConflict: 'user_id,jour' },
    )
    // Table absente (migration v109 pas encore passée) : on se tait.
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[presence] écriture impossible :', error.message)
    }
  } catch (e) {
    console.error('[presence]', e instanceof Error ? e.message : e)
  }
  return rien()
}
