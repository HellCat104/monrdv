'use client'

// Page d'accueil (refonte de déc. 2026, maquette validée par Asmaa).
//
// Principes retenus avec elle :
//   - la recherche d'abord, écrite comme une phrase dont les deux mots se
//     changent (RechercheAccueil) ;
//   - le relief (tuiles, sphères, cartes inclinées) dessiné en CSS : aucune
//     image à télécharger, rien qui retarde l'affichage sur téléphone ;
//   - pas de « standards IA » : pas de petites étiquettes en majuscules
//     au-dessus des titres, pas de rangées de cartes identiques à icône ; on
//     MONTRE des morceaux du vrai produit plutôt que des pictogrammes ;
//   - aucune promesse que le produit ne tient pas (réservation sans compte et
//     validation des médecins sur justificatif vérifiées dans le code) ;
//   - aucun médecin inventé : la section « près de chez vous » est tirée des
//     praticiens réels, ou n'apparaît pas.

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ArrowRight, Baby, Bell, CalendarCheck, Check, Lock, RefreshCw, Stethoscope } from 'lucide-react'
import { LogoMonRDV } from '@/components/shared/LogoMonRDV'
import { RechercheAccueil } from '@/components/home/RechercheAccueil'
import { MedecinsProches } from '@/components/home/MedecinsProches'
import type { OngletAccueil } from '@/lib/medecins-accueil'
import { fichierPublic } from '@/lib/fichiers-publics'
import s from '@/components/home/accueil.module.css'

// Adresse versionnée par l'empreinte du contenu : elle change d'elle-même
// quand le PDF change (voir lib/fichiers-publics.ts).
const DOCUMENTATION_URL = fichierPublic('/documentation-monrdv.pdf')

const LOGO_M = 'M33 55V20h8.1l8.9 20.7L58.9 20H67v35h-6.3V33.2L52.2 52h-4.4L39.3 33.2V55z'
const LOGO_TRACE = 'M28 74h17l4.5-7 5 16 4-9h13'
const H2 = 'text-[26px] sm:text-[44px] leading-[1.08] tracking-[-0.04em] font-bold text-[#0b1324] [text-wrap:balance]'
const PASTILLE = 'absolute -top-2.5 -right-2 w-[22px] h-[22px] rounded-full bg-sky-500 text-white text-xs font-bold flex items-center justify-center ring-[3px] ring-white'

// lucide-react 0.363 n'a pas de dent : tracé maison, même épaisseur de trait.
function Dent({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M7 3c-2 0-3.5 1.6-3.5 4 0 3 1.5 5 2 8 .4 2.6 1 6 2.5 6s1.5-4 4-4 2.5 4 4 4 2.1-3.4 2.5-6c.5-3 2-5 2-8 0-2.4-1.5-4-3.5-4-2 0-3 1-5 1S9 3 7 3Z" />
    </svg>
  )
}

/** Le logo en relief : la tuile bleue du logo, épaissie et éclairée. */
function Logo3D({ taille, rayon }: { taille: number; rayon: number }) {
  return (
    <div className={s.tuile} style={{ width: taille, height: taille, borderRadius: rayon, background: 'linear-gradient(145deg,#7dd3fc 0%,#38bdf8 30%,#0e86ce 100%)', boxShadow: 'inset 0 6px 14px rgba(255,255,255,.6), inset 0 -16px 28px rgba(3,52,94,.35), 0 60px 80px -30px rgba(3,105,161,.65)' }}>
      <svg viewBox="0 0 100 100" width={taille * 0.75} height={taille * 0.75}>
        <path fill="#fff" d={LOGO_M} />
        <path d={LOGO_TRACE} fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

/** La composition 3D de l'accueil (validée telle quelle). Ordinateur seulement. */
function Composition3D() {
  return (
    <div aria-hidden="true" className="hidden lg:block relative flex-[1_1_340px] min-w-0 h-[470px] scale-[.82] origin-[55%_50%]">
      <div className={`${s.sphere} absolute w-[120px] h-[120px] right-[4%] top-[2%]`} />
      <div className={`${s.sphere} absolute w-14 h-14 left-[6%] bottom-[12%]`} />
      {/* Logo décalé à gauche et carte « Prochains créneaux » à droite : la
          carte ne doit jamais couvrir le M (retour d'Asmaa, 6 déc. 2026). */}
      <div className="absolute left-1/2 top-1/2 w-[280px] h-[280px] -ml-[180px] -mt-[150px]" style={{ transform: 'perspective(1000px) rotateY(-22deg) rotateX(12deg) rotateZ(-4deg)' }}>
        <div className="absolute inset-0 rounded-[68px] bg-[#075985] translate-x-[14px] translate-y-[18px]" />
        <div className="absolute inset-0"><Logo3D taille={280} rayon={68} /></div>
      </div>
      <div className="absolute -left-[40px] top-[10%] w-[92px] h-[34px] rounded-full -rotate-[32deg]" style={{ background: 'linear-gradient(90deg,#fff 0%,#f1f5f9 50%,#38bdf8 50%,#0284c7 100%)', boxShadow: 'inset 0 3px 5px rgba(255,255,255,.8), inset 0 -5px 8px rgba(3,52,94,.25), 0 16px 24px -8px rgba(3,105,161,.45)' }} />
      <div className={`${s.carte} absolute -left-[2%] bottom-[4%] w-[270px] px-[18px] py-4 flex gap-3.5 items-center -rotate-3`}>
        <div className={`${s.tuile} ${s.tuileVerte} w-[46px] h-[46px] rounded-[14px]`}><Check className="h-[22px] w-[22px]" /></div>
        <div><div className="text-[15px] font-bold">Rendez-vous confirmé</div><div className="text-[13px] text-slate-500 mt-0.5">Mardi · 10:30 · e-mail envoyé</div></div>
      </div>
      <div className={`${s.carte} absolute -right-[54px] top-[30%] w-[230px] p-4 rotate-3`}>
        <div className="flex items-center gap-2.5"><div className={`${s.tuile} w-10 h-10 rounded-xl`}><CalendarCheck className="h-5 w-5" /></div><div className="text-[13px] font-bold">Prochains créneaux</div></div>
        <div className="grid grid-cols-3 gap-1.5 mt-3 text-[13px] font-semibold text-center">
          <span className="py-[7px] rounded-[10px] bg-sky-100 text-[#075985]">09:00</span>
          <span className="py-[7px] rounded-[10px] bg-[#0369a1] text-white">10:30</span>
          <span className="py-[7px] rounded-[10px] bg-sky-100 text-[#075985]">14:15</span>
        </div>
      </div>
    </div>
  )
}

/** Les quatre preuves de la réassurance : des morceaux du vrai produit. */
const PREUVES: { titre: string; texte: string; visuel: React.ReactNode }[] = [
  {
    titre: 'Médecins vérifiés.',
    texte: 'Chaque médecin est validé par notre équipe, sur justificatif, avant d’apparaître.',
    visuel: (
      <div className={`${s.carte} w-[200px] p-4 rounded-[18px] -rotate-[2.5deg]`}>
        <div className="text-sm font-bold">Dr Prénom Nom</div>
        <div className="text-xs text-slate-500">Médecin généraliste</div>
        <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-green-50 text-green-800 text-xs font-bold"><Check className="h-3.5 w-3.5" strokeWidth={3} />Profil validé par MonRDV</div>
      </div>
    ),
  },
  {
    titre: 'Disponibilités en direct.',
    texte: 'Les créneaux affichés viennent directement de l’agenda du cabinet.',
    visuel: (
      <div className={`${s.carte} w-[220px] p-3.5 rounded-[18px]`}>
        <div className="flex justify-between items-center"><span className="text-sm font-bold">Mardi 9</span><span className="flex items-center gap-1 text-[11px] font-semibold text-[#0369a1]"><RefreshCw className="h-3 w-3" />Agenda du cabinet</span></div>
        <div className="flex flex-col gap-1.5 mt-3 text-[13px] font-semibold tabular-nums">
          <div className="flex justify-between px-2.5 py-2 rounded-[10px] border border-sky-200 text-[#075985]">09:00<span className="font-medium">Libre</span></div>
          <div className="flex justify-between px-2.5 py-2 rounded-[10px] bg-slate-50 text-slate-400"><span className="line-through">10:30</span><span className="font-medium">Déjà pris</span></div>
          <div className="flex justify-between px-2.5 py-2 rounded-[10px] border border-sky-200 text-[#075985]">11:00<span className="font-medium">Libre</span></div>
        </div>
      </div>
    ),
  },
  {
    titre: 'Réservation simplifiée.',
    texte: 'Pas de compte à créer : votre nom, votre téléphone et votre e-mail suffisent.',
    visuel: (
      <div className={`${s.carte} w-[200px] p-3.5 rounded-[18px] rotate-2 flex flex-col gap-1.5`}>
        {['Nom', 'Téléphone', 'E-mail'].map((c) => (
          <div key={c}><div className="text-[11px] font-semibold text-slate-500">{c}</div><div className="h-[22px] rounded-lg bg-slate-100 mt-0.5" /></div>
        ))}
        <div className="mt-1 py-2 rounded-[10px] bg-[#0369a1] text-white text-xs font-bold text-center">Confirmer</div>
      </div>
    ),
  },
  {
    titre: 'Données protégées.',
    texte: 'Vos informations restent confidentielles, conformément à la loi 09-08.',
    visuel: (
      <div className="relative w-full h-full flex items-center justify-center">
        <div className="w-[136px] h-[136px] rounded-full border-2 border-dashed border-[#0369a1] flex flex-col items-center justify-center gap-1 text-[#0369a1] -rotate-[10deg] bg-white/70">
          <Lock className="h-[26px] w-[26px]" />
          <div className="text-xl font-extrabold tracking-[-0.02em]">Loi 09-08</div>
          <div className="text-[11px] font-semibold">Données de santé</div>
        </div>
        <div className={`${s.carte} absolute right-[18px] bottom-[22px] px-3 py-2 rounded-xl text-xs font-semibold rotate-3`}>Cloisonnées par cabinet</div>
      </div>
    ),
  },
]

const AUTRES_SPECIALITES = ['Cardiologue', 'Ophtalmologue', 'Dermatologue', 'Gastro-entérologue', 'Neurologue']
const versRecherche = (sp: string) => `/recherche?specialite=${encodeURIComponent(sp)}`
const PUCE_MOBILE = 'max-sm:min-h-11 max-sm:px-3.5 max-sm:rounded-full max-sm:border max-sm:border-slate-200'

// Le contenu de référencement est calculé côté serveur (il interroge la base) :
// il est donc passé en enfant et rendu juste avant le pied de page.
export default function HomePageClient({
  children, onglets = [], villes = [],
}: {
  children?: React.ReactNode
  onglets?: OngletAccueil[]
  villes?: { href: string; nom: string }[]
}) {
  const [patientName, setPatientName] = useState<string | null>(null)
  const [dashboardUrl, setDashboardUrl] = useState('/patient/dashboard')

  useEffect(() => {
    // ── POURQUOI SUPABASE N'EST PLUS CHARGÉ D'OFFICE SUR L'ACCUEIL ──────────
    //
    // Le client Supabase pèse ~60 ko compressés (~220 ko bruts). Importé en
    // tête de ce fichier, il faisait partie du code que TOUT visiteur
    // téléchargeait avant que l'accueil ne réagisse — alors qu'il ne sert qu'à
    // une chose : afficher le prénom d'une personne déjà connectée. Pire, un
    // défaut de Next 14 rattache les morceaux de cette page à chaque `<Link>`
    // rendu côté serveur : /login et /recherche les téléchargeaient aussi.
    //
    // 1. Sans cookie de session Supabase (`sb-…-auth-token`, lisible ici :
    //    @supabase/ssr le pose sans `httpOnly`, le client navigateur le lit
    //    lui-même), personne n'est connecté — c'est le cas de presque tous les
    //    visiteurs. Rien à télécharger : « Se connecter », affiché par défaut,
    //    est déjà le bon bouton.
    // 2. Avec ce cookie, le client est importé à la demande, et la suite est
    //    identique à avant : `getUser()` vérifie la session auprès de Supabase.
    //    Un cookie périmé donne `user = null`, donc le même affichage.
    if (!/(?:^|;\s*)sb-[^=]*-auth-token/.test(document.cookie)) return
    // Différé de 100ms pour ne pas bloquer le rendu initial de la page
    const timer = setTimeout(async () => {
      // Morceau introuvable (réseau coupé, version remplacée) : on garde le
      // bouton « Se connecter » plutôt que de recharger l'accueil pour un
      // simple prénom dans l'en-tête.
      const lib = await import('@/lib/supabase/client').catch(() => null)
      if (!lib) return
      const supabase = lib.createClient()
      supabase.auth.getUser().then(async ({ data: { user } }) => {
        if (user) {
          const name = user.user_metadata?.full_name || user.email?.split('@')[0] || null
          setPatientName(name)

          const { data: doctor } = await supabase
            .from('doctors')
            .select('id')
            .eq('email', user.email)
            .single()

          setDashboardUrl(doctor ? '/dashboard' : '/patient/dashboard')
        }
      })
    }, 100)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="min-h-screen bg-white text-[#0b1324] overflow-x-clip">
      {/* ── En-tête ── */}
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-3 sm:py-4 flex items-center gap-6 lg:gap-10">
          <Link href="/" className="shrink-0" aria-label="MonRDV, accueil">
            <LogoMonRDV taille={32} />
          </Link>
          <nav aria-label="Navigation principale" className="hidden md:flex gap-7 flex-1 text-[15px] font-medium text-slate-700">
            <a href="#specialites" className="hover:text-[#0b1324]">Spécialités</a>
            <a href="#reserver" className="hover:text-[#0b1324]">Réserver, concrètement</a>
            <a href="#espace" className="hover:text-[#0b1324]">Mon espace</a>
          </nav>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-1.5 text-sm sm:text-[15px] font-semibold">
            <Link href="/inscription" className="px-2.5 sm:px-3.5 min-h-11 flex items-center text-slate-700 hover:text-[#0b1324]">
              <span className="hidden sm:inline">Espace soignant</span><span className="sm:hidden">Soignant</span>
            </Link>
            {patientName ? (
              <Link href={dashboardUrl} className="flex items-center gap-2 px-2.5 min-h-11 rounded-xl hover:bg-slate-50">
                <span className="w-8 h-8 rounded-full bg-sky-100 text-[#0369a1] flex items-center justify-center font-bold text-xs">{patientName.charAt(0).toUpperCase()}</span>
                <span className="hidden sm:inline">{patientName.split(' ')[0]}</span>
              </Link>
            ) : (
              <Link href="/choisir" className="px-3.5 sm:px-5 min-h-11 flex items-center rounded-xl bg-[#0b1324] text-white hover:bg-slate-800">Se connecter</Link>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* ── Accueil ── */}
        <section className="max-w-[1280px] mx-auto px-3 sm:px-8 mt-1 sm:mt-3">
          <div className="relative rounded-[28px] sm:rounded-[36px] bg-[#eef8fe] px-[18px] py-7 sm:px-16 sm:py-[60px] flex flex-wrap gap-10 items-center">
            <svg viewBox="0 0 1200 200" preserveAspectRatio="none" aria-hidden="true" className="hidden sm:block absolute left-0 bottom-[70px] w-full h-40 pointer-events-none">
              <path d="M0 120H430l40-62 46 140 36-80H1200" fill="none" stroke="#cfeafb" strokeWidth={3} strokeLinejoin="round" />
            </svg>
            <div aria-hidden="true" className="lg:hidden absolute -right-4 -top-3.5 w-[104px] h-[104px]" style={{ transform: 'perspective(600px) rotateY(-22deg) rotateX(12deg) rotateZ(-6deg)' }}>
              <Logo3D taille={104} rayon={28} />
            </div>

            {/* Pas de z-index ici : il enfermerait la liste plein écran du
                téléphone sous l'en-tête collant. L'ordre du code suffit à
                passer devant le filigrane. */}
            <div className="relative flex-[1_1_600px] min-w-0">
              <h1 className="text-[32px] sm:text-[54px] leading-[1.08] tracking-[-0.04em] font-bold max-w-[260px] sm:max-w-none">
                Trouvez le bon médecin.<br className="hidden sm:block" />{' '}
                <span className="text-[#0369a1]">Prenez rendez-vous simplement.</span>
              </h1>
              <p className="mt-3 sm:mt-[18px] text-base sm:text-lg leading-relaxed text-slate-600 max-w-[540px]">
                Consultez les disponibilités des médecins au Maroc et réservez votre rendez-vous en quelques clics.
              </p>
              <RechercheAccueil />
            </div>
            <Composition3D />
          </div>
        </section>

        {/* ── Réassurance : une phrase, puis des preuves ── */}
        <section aria-labelledby="confiance" className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-12 sm:pt-28">
          <h2 id="confiance" className="max-w-[1080px] text-[25px] sm:text-[42px] leading-[1.22] tracking-[-0.035em] font-medium text-slate-500 [text-wrap:balance]">
            Sur MonRDV, les médecins sont <span className="text-[#0b1324] font-bold">vérifiés</span>, les créneaux viennent <span className="text-[#0b1324] font-bold">en direct</span> de leur agenda, vous réservez <span className="text-[#0b1324] font-bold">sans créer de compte</span>, et vos données restent <span className="text-[#0369a1] font-bold">protégées</span>.
          </h2>
          {/* Marge sur une enveloppe : `.defile` fixe sa propre marge et l'emporterait. */}
          <div className="mt-6 sm:mt-[52px]">
          <div className={`${s.defile} lg:!grid lg:grid-cols-4 lg:!overflow-visible lg:!m-0 lg:!p-0 lg:!gap-7`}>
            {PREUVES.map((p) => (
              <div key={p.titre} className="flex-[0_0_300px] lg:flex-auto">
                <div aria-hidden="true" className="h-[168px] sm:h-[210px] rounded-[22px] sm:rounded-[28px] bg-[#f6f8fb] flex items-center justify-center overflow-hidden">{p.visuel}</div>
                <p className="mt-3 sm:mt-[18px] mx-1 text-sm sm:text-[15px] leading-relaxed text-slate-600"><b className="text-[#0b1324]">{p.titre}</b> {p.texte}</p>
              </div>
            ))}
          </div>
          </div>
          <div aria-hidden="true" className="lg:hidden flex items-center gap-1.5 mt-1">
            <span className="w-[22px] h-1 rounded-sm bg-[#0369a1]" /><span className="w-2 h-1 rounded-sm bg-slate-300" /><span className="w-2 h-1 rounded-sm bg-slate-300" /><span className="w-2 h-1 rounded-sm bg-slate-300" />
            <span className="ml-2 text-xs font-semibold text-slate-500">Faites glisser</span>
          </div>
        </section>

        {/* ── Spécialités ── */}
        <section id="specialites" className="scroll-mt-20 max-w-[1280px] mx-auto px-5 sm:px-8 pt-14 sm:pt-[120px]">
          <div className="flex flex-wrap justify-between items-end gap-4 sm:gap-6">
            <h2 className={H2}>Quel spécialiste recherchez-vous ?</h2>
            <p className="text-[15px] sm:text-base leading-relaxed text-slate-600 max-w-[380px]">Un doute ? Le médecin généraliste reste la bonne première porte. Il vous oriente si besoin.</p>
          </div>
          <div className="grid gap-3 sm:gap-4 mt-6 sm:mt-11 grid-cols-2 lg:grid-cols-3">
            <Link href={versRecherche('Médecin généraliste')} className={`${s.leve} col-span-2 lg:col-span-1 lg:row-span-2 relative overflow-hidden rounded-[22px] sm:rounded-[30px] bg-[#0369a1] text-white p-5 sm:p-[34px] min-h-[120px] lg:min-h-[380px] flex flex-col justify-between`}>
              <div aria-hidden="true" className={`${s.tuile} absolute -right-4 -bottom-5 lg:-right-6 lg:-bottom-6 w-[110px] h-[110px] lg:w-[230px] lg:h-[230px] rounded-[30px] lg:rounded-[60px]`} style={{ transform: 'perspective(800px) rotateY(-20deg) rotateX(14deg) rotateZ(-8deg)', background: 'linear-gradient(145deg,#bae6fd 0%,#38bdf8 35%,#0369a1 100%)' }}>
                <Stethoscope className="w-14 h-14 lg:w-[120px] lg:h-[120px]" strokeWidth={1.6} />
              </div>
              <div className="relative max-w-[70%] lg:max-w-none"><div className="text-xl sm:text-[30px] font-bold tracking-[-0.03em]">Médecin généraliste</div><div className="text-sm sm:text-base text-sky-50 mt-1 sm:mt-2 max-w-[240px] leading-normal">Consultation, suivi, certificats, renouvellements.</div></div>
              <div className="relative hidden sm:flex items-center gap-2.5 text-[15px] font-bold">Voir les médecins <ArrowRight className={`${s.fleche} h-[18px] w-[18px]`} aria-hidden="true" /></div>
            </Link>
            <Link href={versRecherche('Pédiatre')} className={`${s.leve} relative overflow-hidden rounded-[22px] sm:rounded-[30px] bg-[#fff4e8] p-[18px] sm:p-[30px] min-h-[96px] sm:min-h-[182px] flex flex-col justify-between gap-2`}>
              <div aria-hidden="true" className="hidden sm:block absolute right-7 top-[26px]">
                <div className={`${s.sphere} ${s.spherePeche} w-[86px] h-[86px] flex items-center justify-center text-white`}><Baby className="h-9 w-9" /></div>
              </div>
              <div className="text-[17px] sm:text-[26px] font-bold tracking-[-0.03em]">Pédiatre</div>
              <div className="flex items-center gap-2.5 text-[13px] sm:text-[15px] font-semibold text-orange-900">Bébés, enfants, vaccins <ArrowRight className={`${s.fleche} hidden sm:block h-[18px] w-[18px]`} aria-hidden="true" /></div>
            </Link>
            <Link href={versRecherche('Dentiste')} className={`${s.leve} relative overflow-hidden rounded-[22px] sm:rounded-[30px] bg-slate-100 p-[18px] sm:p-[30px] min-h-[96px] sm:min-h-[182px] flex flex-col justify-between gap-2`}>
              {/* Enveloppe : `.tuile` impose display:flex et l'emporterait sur `hidden`. */}
              <div aria-hidden="true" className="hidden sm:block absolute right-[26px] top-6">
                <div className={`${s.tuile} w-[72px] h-[72px] rounded-[22px] rotate-[8deg]`}><Dent className="h-[34px] w-[34px]" /></div>
              </div>
              <div className="text-[17px] sm:text-[26px] font-bold tracking-[-0.03em]">Dentiste</div>
              <div className="flex items-center gap-2.5 text-[13px] sm:text-[15px] font-semibold text-slate-600">Soins, détartrage, urgences <ArrowRight className={`${s.fleche} hidden sm:block h-[18px] w-[18px]`} aria-hidden="true" /></div>
            </Link>
            <div className="col-span-2 rounded-[22px] sm:rounded-[30px] sm:border sm:border-slate-200 sm:p-2.5 flex flex-wrap sm:grid sm:grid-cols-3 gap-2 sm:gap-0.5">
              {AUTRES_SPECIALITES.map((sp) => (
                <Link key={sp} href={versRecherche(sp)} className={`${PUCE_MOBILE} flex justify-between items-center sm:px-[18px] sm:py-4 rounded-[18px] text-[15px] sm:text-[17px] font-semibold hover:bg-sky-50`}>
                  {sp}<span className="hidden sm:inline text-slate-400" aria-hidden="true">→</span>
                </Link>
              ))}
              <Link href="/recherche" className={`${PUCE_MOBILE} flex justify-between items-center sm:px-[18px] sm:py-4 rounded-[18px] text-[15px] sm:text-[17px] font-semibold text-[#0369a1] hover:bg-sky-50`}>
                Toutes les spécialités<span className="hidden sm:inline" aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </section>

        {/* ── Les médecins près de chez vous (praticiens réels) ── */}
        <MedecinsProches onglets={onglets} />

        {/* ── Réserver, concrètement ── */}
        <section id="reserver" className="scroll-mt-20 max-w-[1280px] mx-auto px-5 sm:px-8 pt-14 sm:pt-[130px]">
          <div className="flex flex-wrap gap-16 items-center max-md:rounded-3xl max-md:bg-[#f6f8fb] max-md:p-5">
            <div className="flex-[1_1_380px] min-w-0">
              <h2 className={`${H2} max-md:!text-[22px]`}>Réserver prend moins de temps qu’appeler le cabinet.</h2>
              <ol className="mt-5 sm:mt-10 flex flex-col gap-4 sm:gap-[26px]">
                {[
                  ['Le jour qui vous arrange', 'Les jours sans place sont grisés, inutile de chercher.'],
                  ['L’heure, d’un toucher', 'Chaque créneau affiché est réellement libre dans l’agenda du médecin.'],
                  ['C’est confirmé', 'Sans créer de compte. Un e-mail tout de suite, un rappel la veille ; un empêchement, vous annulez depuis l’e-mail.'],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-3 sm:gap-[18px]">
                    <span className="shrink-0 w-7 h-7 sm:w-[34px] sm:h-[34px] rounded-full bg-[#0b1324] text-white text-[13px] sm:text-[15px] font-bold flex items-center justify-center">{i + 1}</span>
                    <div><div className="text-base sm:text-lg font-bold">{t}</div><div className="text-sm sm:text-[15px] leading-relaxed text-slate-600 mt-1">{d}</div></div>
                  </li>
                ))}
              </ol>
            </div>
            <div aria-hidden="true" className="hidden md:block flex-[1_1_520px] min-w-0 relative py-[30px]">
              <div className={`${s.sphere} absolute w-[70px] h-[70px] right-[2%] -top-1.5`} />
              <div className={`${s.carte} relative p-[26px] rounded-[28px]`} style={{ transform: 'perspective(1400px) rotateY(-8deg) rotateX(4deg)' }}>
                <div className="flex items-center gap-3.5 pb-5 border-b border-slate-100">
                  <div className={`${s.tuile} w-[52px] h-[52px] rounded-2xl font-extrabold text-lg`}>MG</div>
                  <div><div className="text-[17px] font-bold">Cabinet de médecine générale</div><div className="text-sm text-slate-500 mt-0.5">Exemple</div></div>
                </div>
                <div className="grid grid-cols-6 gap-2 mt-5 text-center">
                  {[['Lun', '8', 'off'], ['Mar', '9', 'sel'], ['Mer', '10', ''], ['Jeu', '11', ''], ['Ven', '12', 'off'], ['Sam', '13', '']].map(([j, n, e]) => (
                    <div key={j} className={`relative py-2.5 rounded-[14px] ${e === 'sel' ? 'bg-[#0b1324] text-white' : e === 'off' ? 'bg-slate-50 text-slate-400' : 'bg-sky-50'}`}>
                      {e === 'sel' && <span className={PASTILLE}>1</span>}
                      <div className="text-xs font-semibold opacity-80">{j}</div><div className="text-lg font-bold mt-0.5">{n}</div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-2 mt-[18px] text-[15px] font-semibold text-center tabular-nums">
                  {['09:00', '09:30', '10:30', '11:00', '14:15', '15:00', '16:00', '16:30'].map((h) => (
                    h === '10:30'
                      ? <span key={h} className="relative py-3 rounded-xl bg-[#0369a1] text-white shadow-[0_10px_18px_-8px_rgba(3,105,161,.8)]"><span className={PASTILLE}>2</span>{h}</span>
                      : h === '16:00'
                        ? <span key={h} className="py-3 rounded-xl bg-slate-50 text-slate-300 line-through">{h}</span>
                        : <span key={h} className="py-3 rounded-xl border border-sky-200 text-[#075985]">{h}</span>
                  ))}
                </div>
                <div className="relative mt-5 px-[18px] py-4 rounded-[18px] bg-green-50 flex items-center gap-3.5">
                  <span className={PASTILLE}>3</span>
                  <div className={`${s.tuile} ${s.tuileVerte} w-10 h-10 rounded-xl`}><Check className="h-5 w-5" /></div>
                  <div className="text-[15px]"><b>Mardi 9 à 10:30</b><span className="text-green-800"> — confirmé, e-mail envoyé</span></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Mon espace ── */}
        <section id="espace" className="scroll-mt-20 max-w-[1280px] mx-auto px-5 sm:px-8 pt-14 sm:pt-[130px]">
          <div className="sm:rounded-[36px] sm:bg-[#f6f8fb] sm:px-16 sm:py-14 flex flex-wrap gap-14 items-center">
            <div aria-hidden="true" className="hidden md:block flex-[1_1_360px] min-w-0 relative h-[460px]">
              <div className={`${s.sphere} absolute w-[90px] h-[90px] left-[4%] top-[4%]`} />
              <div className="absolute left-1/2 top-1/2 w-[240px] h-[450px] -ml-[120px] -mt-[225px] rounded-[44px] bg-[#0b1324] p-2.5 shadow-[-18px_40px_60px_-20px_rgba(15,23,42,.45)]" style={{ transform: 'perspective(1200px) rotateY(16deg) rotateX(6deg)' }}>
                <div className="w-full h-full rounded-[35px] bg-slate-50 overflow-hidden px-4 py-6 flex flex-col gap-2.5">
                  <div className="text-lg font-extrabold">Mon espace</div>
                  <div className="rounded-[18px] p-3.5 bg-[#0369a1] text-white"><div className="text-[11px] font-semibold text-sky-100">Prochain rendez-vous</div><div className="text-[15px] font-bold mt-1">Mardi 9 · 10:30</div><div className="text-xs text-sky-100 mt-0.5">Médecine générale</div></div>
                  {['Mon dossier', 'Mes documents', 'Mes rendez-vous'].map((x) => <div key={x} className="rounded-[14px] p-3 bg-white border border-slate-200 text-[13px] font-semibold">{x}</div>)}
                </div>
              </div>
              <div className={`${s.carte} absolute right-0 bottom-[12%] w-[220px] px-4 py-3.5 flex gap-3 items-center rotate-2`}><div className={`${s.tuile} w-10 h-10 rounded-xl`}><Bell className="h-5 w-5" /></div><div className="text-[13px] font-semibold">Rappel : demain à 10:30</div></div>
            </div>
            <div className="flex-[1_1_440px] min-w-0">
              <h2 className={H2}>Vos rendez-vous, vos documents. Plus de papiers perdus.</h2>
              <p className="mt-3 sm:mt-5 text-[15px] sm:text-lg leading-relaxed text-slate-600">Le compte est facultatif. Avec lui, vous retrouvez l’historique de vos rendez-vous et les documents que votre médecin choisit de partager avec vous : ordonnances, comptes rendus, résultats.</p>
              <div className="flex flex-wrap items-center gap-3 sm:gap-[22px] mt-5 sm:mt-[34px]">
                <Link href="/patient/login" className="max-sm:w-full inline-flex items-center justify-center gap-2.5 px-6 min-h-[52px] rounded-2xl bg-[#0b1324] text-white text-base font-bold hover:bg-slate-800">Créer mon espace <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" /></Link>
                <Link href="/patient/login" className="min-h-11 flex items-center text-[15px] font-semibold text-slate-700 hover:text-[#0b1324]">J’ai déjà un compte</Link>
              </div>
            </div>
          </div>
        </section>

        {/* ── Soignants ── */}
        <section id="pro" className="max-w-[1280px] mx-auto px-3 sm:px-8 pt-14 sm:pt-[130px]">
          <div className="relative overflow-hidden rounded-[28px] sm:rounded-[36px] bg-[#0b2a44] text-white px-5 py-7 sm:p-16 flex flex-wrap gap-12 items-center">
            <div className="relative z-10 flex-[1_1_440px] min-w-0">
              <p className="text-sm sm:text-base font-semibold text-sky-300">Vous êtes médecin ?</p>
              <h2 className="mt-2 sm:mt-3.5 text-2xl sm:text-[44px] leading-[1.08] tracking-[-0.04em] font-bold [text-wrap:balance]">Votre agenda se remplit pendant que vous consultez.</h2>
              <p className="mt-4 sm:mt-[18px] text-[15px] sm:text-[17px] leading-relaxed text-sky-100 max-w-[520px]">Et le reste du cabinet suit : dossiers patients, ordonnances, facturation, compte secrétaire. Sur ordinateur comme sur téléphone, sans rien installer.</p>
              <div className="flex flex-wrap gap-3 mt-6 sm:mt-8">
                <Link href="/inscription" className="max-sm:w-full inline-flex items-center justify-center px-6 min-h-[52px] rounded-2xl bg-white text-[#0b2a44] text-base font-bold hover:bg-sky-50">Inscrire mon cabinet</Link>
                <a href={DOCUMENTATION_URL} target="_blank" rel="noopener noreferrer" className="max-sm:w-full inline-flex items-center justify-center px-6 min-h-[52px] rounded-2xl border border-white/30 text-white text-base font-semibold hover:bg-white/10">Lire la documentation</a>
              </div>
            </div>
            <div aria-hidden="true" className="hidden md:block flex-[1_1_380px] min-w-0 relative h-[330px]">
              <div className={`${s.sphere} absolute w-[110px] h-[110px] -right-2.5 -top-5`} />
              <div className="absolute top-5 left-2.5 right-0 bottom-0 rounded-3xl bg-white p-[18px] text-[#0b1324] shadow-[0_50px_70px_-30px_rgba(0,0,0,.6)]" style={{ transform: 'perspective(1200px) rotateY(-18deg) rotateX(8deg) rotateZ(2deg)' }}>
                <div className="flex justify-between items-center"><div className="text-[15px] font-bold">Aujourd’hui</div><div className="text-xs text-slate-500">Agenda du cabinet</div></div>
                <div className="flex flex-col gap-2 mt-3.5 text-[13px]">
                  {[['09:00', 'Consultation', 'bg-sky-100 text-[#075985] font-semibold'], ['09:30', 'Réservé en ligne', 'bg-[#0369a1] text-white font-semibold'], ['10:00', 'Libre', 'border border-dashed border-slate-300 text-slate-400'], ['10:30', 'Réservé en ligne', 'bg-[#0369a1] text-white font-semibold'], ['11:00', 'Suivi', 'bg-[#fff4e8] text-orange-800 font-semibold']].map(([h, l, c]) => (
                    <div key={h} className="flex gap-2.5 items-center"><span className="w-11 text-slate-500 tabular-nums">{h}</span><span className={`flex-1 px-3 py-2.5 rounded-[10px] ${c}`}>{l}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {children}
      </main>

      {/* ── Pied de page ── */}
      <footer className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-16 sm:pt-24 pb-10">
        <div className="grid gap-8 grid-cols-2 lg:grid-cols-5">
          <div className="col-span-2 lg:col-span-1 flex flex-col gap-3.5">
            <LogoMonRDV taille={32} />
            <p className="text-sm leading-relaxed text-slate-500 max-w-[240px]">Rendez-vous médicaux en ligne, conçu pour le Maroc.</p>
          </div>
          <nav aria-label="Patients" className="flex flex-col gap-2.5 text-sm">
            <p className="font-bold mb-1">Patients</p>
            <Link href="/recherche" className="text-slate-600 hover:text-[#0b1324]">Trouver un médecin</Link>
            <a href="#specialites" className="text-slate-600 hover:text-[#0b1324]">Spécialités</a>
            <Link href="/patient/login" className="text-slate-600 hover:text-[#0b1324]">Mon espace</Link>
          </nav>
          {villes.length > 0 && (
            <nav aria-label="Médecins par ville" className="flex flex-col gap-2.5 text-sm">
              <p className="font-bold mb-1">Médecins par ville</p>
              {villes.map((v) => <Link key={v.href} href={v.href} className="text-slate-600 hover:text-[#0b1324]">{v.nom}</Link>)}
            </nav>
          )}
          <nav aria-label="Soignants" className="flex flex-col gap-2.5 text-sm">
            <p className="font-bold mb-1">Soignants</p>
            <Link href="/inscription" className="text-slate-600 hover:text-[#0b1324]">Inscrire mon cabinet</Link>
            <a href={DOCUMENTATION_URL} target="_blank" rel="noopener noreferrer" className="text-slate-600 hover:text-[#0b1324]">Documentation</a>
            <Link href="/login" className="text-slate-600 hover:text-[#0b1324]">Espace soignant</Link>
          </nav>
          <nav aria-label="Nous joindre" className="flex flex-col gap-2.5 text-sm">
            <p className="font-bold mb-1">Nous joindre</p>
            <a href="mailto:monrdvco@gmail.com" className="text-slate-600 hover:text-[#0b1324]">Contact par e-mail</a>
            <a href="https://wa.me/212621900874" target="_blank" rel="noopener noreferrer" className="text-slate-600 hover:text-[#0b1324]">WhatsApp</a>
            <Link href="/politique-confidentialite" className="text-slate-600 hover:text-[#0b1324]">Confidentialité</Link>
            <Link href="/cgu" className="text-slate-600 hover:text-[#0b1324]">CGU</Link>
          </nav>
        </div>
        <p className="mt-12 sm:mt-14 pt-6 border-t border-slate-200 text-[13px] text-slate-500">© 2026 MonRDV — Prise de rendez-vous médicaux au Maroc</p>
      </footer>
    </div>
  )
}
