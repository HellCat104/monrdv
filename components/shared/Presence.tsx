'use client'
// Signale à MonRDV qu'un cabinet l'utilise aujourd'hui (voir /api/presence).
//
// · Rien sans cookie de session Supabase : les visiteurs, presque tous, ne
//   déclenchent aucune requête (même test que l'accueil, HomePageClient).
// · Seulement après un clic, une touche ou un toucher : un onglet resté
//   ouvert toute la nuit, ou rechargé tout seul par VersionPerimee, ne fait
//   pas croire que le cabinet a travaillé.
// · Au plus un signal toutes les 15 minutes par onglet.
// Le serveur décide qui compte (médecin approuvé ou secrétaire active) ; un
// patient connecté est ignoré.
import { useEffect } from 'react'

const INTERVALLE = 15 * 60_000

export default function Presence() {
  useEffect(() => {
    let dernier = 0
    const signaler = () => {
      if (Date.now() - dernier < INTERVALLE) return
      if (!/(?:^|;\s*)sb-[^=]*-auth-token/.test(document.cookie)) return
      dernier = Date.now()
      fetch('/api/presence', { method: 'POST', keepalive: true }).catch(() => {})
    }
    const evenements = ['pointerdown', 'keydown'] as const
    evenements.forEach((e) => window.addEventListener(e, signaler, { passive: true }))
    return () => evenements.forEach((e) => window.removeEventListener(e, signaler))
  }, [])
  return null
}
