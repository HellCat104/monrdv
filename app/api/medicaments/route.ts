// RECHERCHE DANS LA BASE MAROCAINE DES MÉDICAMENTS.
//
// Réservée aux médecins connectés : la base (cabdivin.com + med.ma, relevé
// daté) est réutilisée avec l'autorisation des deux sites pour l'usage du
// cabinet, pas pour être republiée. Le serveur cherche et ne renvoie que les
// 30 premières présentations trouvées — jamais le fichier entier.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import base from '@/lib/data/medicaments-maroc.json'
import {
  depuisBase, rechercherMedicaments, projeter, CHAMPS_RECHERCHE,
  type BaseMedicaments, type ChampRecherche, type Medicament,
} from '@/lib/medicaments'

export const dynamic = 'force-dynamic'

let cache: Medicament[] | null = null
const BASE = base as unknown as BaseMedicaments
const medicaments = () => (cache ??= depuisBase(BASE))

export async function GET(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const { data: doctor } = await supabase.from('doctors').select('id').eq('email', user.email).maybeSingle()
  if (!doctor) return NextResponse.json({ error: 'Réservé aux médecins' }, { status: 403 })

  const p = req.nextUrl.searchParams
  const q = (p.get('q') ?? '').slice(0, 80)
  const champ = (CHAMPS_RECHERCHE.some((c) => c.valeur === p.get('champ')) ? p.get('champ') : 'tout') as ChampRecherche
  const tous = p.get('tous') === '1'
  const resultats = rechercherMedicaments(medicaments(), q, { champ, tous, limite: 30 })
  return NextResponse.json({
    resultats: resultats.map((m) => projeter(m, BASE.collecte_le)),
    collecte_le: BASE.collecte_le,
    sources: BASE.sources,
    note: BASE.note,
  })
}
