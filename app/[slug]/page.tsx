// Page publique de réservation — accessible via /dr-hassan ou /slug-medecin
import { cache } from 'react'
import { displayName } from '@/lib/profession'
import { notFound, permanentRedirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/server'
import { BookingPageClient } from './BookingPageClient'
import { lienItineraire } from '@/lib/geo'
import Link from 'next/link'
import type { Metadata } from 'next'
import { SPECIALITE_SLUGS, VILLE_SLUGS, SLUG_MEDECIN_ALIAS } from '@/lib/seo-slugs'
import { typeSchemaPraticien, actesBalises } from '@/lib/seo-schema'
import { PHOTOS_BUCKET, photosValides } from '@/lib/cabinet-photos'
import { estCompteTest } from '@/lib/comptes-test'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.monrdv.co.ma'

interface Props {
  params: { slug: string }
}

// Mise en cache React — une seule requête DB par rendu même si appelée plusieurs fois
const getDoctor = cache(async (slug: string) => {
  const supabase = createAdminClient()
  // Projection EXPLICITE : ne jamais sérialiser vers le navigateur les colonnes
  // sensibles (email, cnom_number, document_url, rejection_reason, ice, inpe…).
  const { data } = await supabase
    .from('doctors')
    .select('id, name, slug, specialty, specialties, photo_url, address, city, bio, appointment_duration, working_hours, booking_lead_hours, show_prices, phone, whatsapp, public_email, subscription_status, status, plan')
    .eq('slug', slug)
    .eq('status', 'approved')
    .single()
  return data
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = params.slug.replace(/^dr-/, '')
  const doctor = await getDoctor(slug)

  if (!doctor) return { title: 'Médecin introuvable', robots: { index: false } }

  const cityPart = doctor.city ? ` à ${doctor.city}` : ''
  const title = `${displayName(doctor.name, doctor.specialty)} — ${doctor.specialty}${cityPart}`
  const description = doctor.bio
    ? `${doctor.bio.substring(0, 120)}… Prenez rendez-vous en ligne avec ${displayName(doctor.name, doctor.specialty)}${cityPart} sur MonRDV.`
    : `Prenez rendez-vous en ligne avec ${displayName(doctor.name, doctor.specialty)}, ${doctor.specialty}${cityPart}. Confirmation immédiate, disponible 24h/24 sur MonRDV.`

  const canonicalSlug = params.slug.startsWith('dr-') ? params.slug : `dr-${params.slug}`

  return {
    title,
    description,
    // Compte de test : la page reste joignable par lien, jamais indexée.
    ...(estCompteTest(doctor.id) ? { robots: { index: false, follow: false } } : {}),
    keywords: [
      `${displayName(doctor.name, doctor.specialty)}`,
      `${doctor.specialty}${cityPart}`,
      `rendez-vous ${doctor.specialty}`,
      `médecin ${doctor.city ?? 'Maroc'}`,
      'MonRDV',
    ],
    alternates: {
      canonical: `${APP_URL}/${canonicalSlug}`,
    },
    openGraph: {
      title,
      description,
      url: `${APP_URL}/${canonicalSlug}`,
      type: 'profile',
      locale: 'fr_MA',
      siteName: 'MonRDV',
      // L'aperçu que verra le patient quand le lien circule sur WhatsApp — le
      // canal par lequel il circule vraiment ici. Sans image, l'aperçu est un
      // rectangle gris et le lien se fait nettement moins ouvrir. On n'en met
      // une que si le praticien a une photo : une image par défaut au nom d'un
      // médecin serait trompeuse.
      ...(doctor.photo_url
        ? { images: [{ url: doctor.photo_url, alt: displayName(doctor.name, doctor.specialty) }] }
        : {}),
    },
    twitter: {
      card: doctor.photo_url ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(doctor.photo_url ? { images: [doctor.photo_url] } : {}),
    },
  }
}

export default async function BookingPage({ params }: Props) {
  const slug = params.slug.replace(/^dr-/, '')
  // Réutilise le cache React — pas de 2ème requête DB
  const doctor = await getDoctor(slug)

  // Fiche introuvable : avant de rendre un 404, on regarde si cette adresse est
  // l'ANCIENNE adresse d'un praticien dont le slug a été corrigé. Deux cas :
  //
  //   — le « dr- » doublé (`/dr-dr-el-alj-hassan`), que produit un slug
  //     contenant déjà le titre. Règle sûre, donc automatique.
  //   — une correction nommée dans SLUG_MEDECIN_ALIAS, pour ce qu'aucune règle
  //     ne peut deviner (retirer un « dr » collé au prénom casserait Drissi).
  //
  // Rediriger en 308 au lieu de renvoyer un 404 transmet à la nouvelle adresse
  // l'antériorité de l'ancienne, et sauve les liens déjà imprimés ou partagés.
  if (!doctor) {
    const secours = SLUG_MEDECIN_ALIAS[slug]
      ?? (slug.startsWith('dr-') ? slug.replace(/^dr-/, '') : null)
    if (secours && secours !== slug) {
      const corrige = await getDoctor(secours)
      // La cible existe : on y envoie. Sinon on laisse le 404, qui est la
      // bonne réponse — mieux vaut une page absente qu'une redirection vers
      // la fiche d'un autre praticien.
      if (corrige) permanentRedirect(`/dr-${secours}`)
    }
    notFound()
  }

  // Une seule URL par médecin. La fiche répond historiquement à `/dr-nom` ET à
  // `/nom` : Google a indexé les deux (vues dans la Search Console), ce qui
  // divise le référencement d'une même page entre deux adresses. La balise
  // canonique ne suffit pas — c'est une indication, pas une règle. On redirige
  // donc l'adresse courte en 308 vers la forme canonique `/dr-…`, qui est
  // celle du sitemap, des liens internes et des e-mails.
  if (!params.slug.startsWith('dr-')) permanentRedirect(`/dr-${slug}`)

  // Motifs de consultation du médecin.
  //
  // Client admin, comme pour la fiche médecin juste au-dessus : la policy
  // publique de `consultation_types` dépend d'une sous-requête sur `doctors`,
  // dont l'accès a été restreint par la v15 puis la v37 — les motifs ne
  // remontaient plus, et la page n'affichait ni liste ni tarifs. Ces données
  // sont publiques par nature (nom, durée, tarif d'un médecin déjà approuvé),
  // et le filtrage sur ce médecin actif est fait ici.
  const supabase = createAdminClient()
  // `rdv = true` : seuls les motifs RÉSERVABLES. Un « composite 2 faces » se
  // facture mais ne se prend pas en rendez-vous, et il n'a rien à faire sur la
  // page publique. Sans la migration v86 la colonne n'existe pas : on retombe
  // alors sur l'ancienne requête, qui montrait tout — le comportement d'avant.
  const colonnes = 'id, doctor_id, name, duration_minutes, default_price, active, created_at'
  const lireMotifs = async () => {
    const lecture = await supabase
      .from('consultation_types')
      .select(colonnes)
      .eq('doctor_id', doctor.id)
      .eq('active', true)
      .eq('rdv', true)
      .order('created_at', { ascending: true })
    if (lecture.error && (lecture.error.code === '42703' || lecture.error.code === 'PGRST204')) {
      return supabase
        .from('consultation_types').select(colonnes)
        .eq('doctor_id', doctor.id).eq('active', true)
        .order('created_at', { ascending: true })
    }
    return lecture
  }

  // ── LES QUATRE LECTURES PARTENT ENSEMBLE ────────────────────────────────
  //
  // Elles ne dépendent que de `doctor.id`, jamais l'une de l'autre. Faites
  // l'une après l'autre, elles additionnaient quatre allers-retours vers la
  // base avant le premier octet de la page — la page par laquelle arrive le
  // patient qui a reçu le lien sur WhatsApp. En parallèle, l'attente est celle
  // de la plus lente. Chacune garde SON repli : une colonne absente (migration
  // pas encore passée) masque sa seule section, comme avant — `Promise.all`
  // ne voit jamais d'exception, Supabase rend les erreurs dans `error`.
  //
  // Liste d'attente (v56), photos (v74), coordonnées GPS (v60) sont lues À
  // PART de getDoctor : ajoutées à sa projection, une colonne absente ferait
  // échouer toute la requête — et la page de réservation tomberait en 404
  // pour tous les médecins. Ici, une erreur cache simplement la section.
  const [motifs, liste, photos, position] = await Promise.all([
    lireMotifs(),
    supabase.from('doctors').select('waitlist_enabled').eq('id', doctor.id).maybeSingle(),
    supabase.from('doctors').select('photos').eq('id', doctor.id).maybeSingle(),
    supabase.from('doctors').select('latitude, longitude, map_url').eq('id', doctor.id).maybeSingle(),
  ])

  const { data: consultationTypes, error: typesError } = motifs
  if (typesError) console.error('[Motifs de consultation]', typesError)

  // Liste d'attente : une erreur cache simplement la case.
  const { data: reglageListe, error: listeError } = liste
  if (listeError) console.error('[Liste d\'attente] réglage illisible :', listeError.message)
  const waitlistEnabled = !listeError && reglageListe?.waitlist_enabled === true

  // Photos du cabinet : une erreur masque simplement la galerie.
  const { data: ligne, error: photosError } = photos
  if (photosError) console.error('[Photos cabinet] illisibles :', photosError.message)
  // `photosValides` écarte tout chemin qui n'appartient pas à CE médecin :
  // l'adresse publique n'est construite qu'à partir d'une valeur vérifiée.
  const photosCabinet = photosValides(doctor.id, ligne?.photos).map(
    (chemin) => supabase.storage.from(PHOTOS_BUCKET).getPublicUrl(chemin).data.publicUrl
  )

  // Coordonnées GPS du cabinet : une erreur retire simplement le balisage `geo`.
  const { data: coord, error: coordError } = position
  if (coordError) console.error('[Coordonnées cabinet] illisibles :', coordError.message)

  // PostgREST renvoie les `numeric` sous forme de chaînes : sans conversion,
  // Google recevrait "34.020882" entre guillemets là où il attend un nombre.
  // Et surtout : PAS de balisage `geo` tant que les deux valeurs ne sont pas
  // réellement renseignées. Des coordonnées inventées enverraient un patient à
  // la mauvaise adresse, et Google sanctionne un balisage qui ne correspond pas.
  const geo =
    !coordError && coord?.latitude != null && coord?.longitude != null
      ? {
          '@type': 'GeoCoordinates',
          latitude: Number(coord.latitude),
          longitude: Number(coord.longitude),
        }
      : null

  // Bouton « Y aller » du patient. Il n'exige PAS de coordonnées : un lien de
  // fiche Google Maps ouvre l'itinéraire aussi bien, et à défaut l'adresse
  // écrite fait l'affaire. C'est pourquoi il survit là où le balisage `geo`,
  // lui, s'abstient faute de position exacte.
  const itineraire = lienItineraire({
    latitude: coordError ? null : coord?.latitude,
    longitude: coordError ? null : coord?.longitude,
    mapUrl: coordError ? null : coord?.map_url,
    address: doctor.address,
    city: doctor.city,
  })

  // Médecin inactif → page d'erreur propre
  if (doctor.subscription_status !== 'actif') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 bg-orange-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <span className="text-3xl">⏸️</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">
            {displayName(doctor.name, doctor.specialty)} n&apos;est pas disponible
          </h1>
          <p className="text-gray-500 mb-8">
            Ce médecin ne prend pas de rendez-vous en ligne pour le moment.
            Contactez-le directement par téléphone.
          </p>
          {doctor.phone && (
            <a
              href={`tel:${doctor.phone}`}
              className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white font-semibold px-6 py-3 rounded-xl text-sm transition-colors mb-4"
            >
              📞 Appeler le {doctor.phone}
            </a>
          )}
          <div className="mt-4">
            <Link href="/recherche" className="text-sm text-gray-400 hover:text-primary-500">
              ← Rechercher un autre médecin
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // La page de catégorie dont ce praticien relève — si elle existe. Le maillage
  // n'allait que dans un sens : la liste pointait vers le médecin, jamais l'inverse.
  const specVersSlug = new Map(Object.entries(SPECIALITE_SLUGS).map(([sl, nom]) => [nom, sl]))
  const villeVersSlug = new Map(Object.entries(VILLE_SLUGS).map(([sl, nom]) => [nom, sl]))
  const specSlug = doctor.specialty ? specVersSlug.get(doctor.specialty) : undefined
  const villeSlug = doctor.city ? villeVersSlug.get(doctor.city) : undefined
  const categorie = specSlug && villeSlug
    ? {
        href: `/medecin/${specSlug}/${villeSlug}`,
        label: `${doctor.specialty} à ${doctor.city}`,
      }
    : undefined

  // Horaires d'ouverture : c'est l'un des signaux les plus forts du référencement
  // local, et la donnée était déjà chargée pour le calendrier sans jamais être
  // déclarée à Google.
  const JOURS_SCHEMA: Record<string, string> = {
    monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday',
    friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday',
  }
  const wh = (doctor.working_hours ?? {}) as Record<string, { enabled?: boolean; start?: string; end?: string }>
  const horaires = Object.entries(wh)
    .filter(([jour, v]) => JOURS_SCHEMA[jour] && v?.enabled && v.start && v.end)
    .map(([jour, v]) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${JOURS_SCHEMA[jour]}`,
      opens: v.start,
      closes: v.end,
    }))

  // Fourchette de tarifs — UNIQUEMENT si le médecin a choisi d'afficher ses
  // prix. Un balisage doit refléter ce que le visiteur lit sur la page :
  // annoncer un tarif à Google alors que la fiche n'en montre aucun serait à la
  // fois trompeur pour le patient et sanctionnable.
  const tarifs = doctor.show_prices
    ? (consultationTypes ?? [])
        .map((t) => Number(t.default_price))
        .filter((n) => Number.isFinite(n) && n > 0)
    : []
  const priceRange = tarifs.length === 0
    ? null
    : Math.min(...tarifs) === Math.max(...tarifs)
      ? `${Math.min(...tarifs)} MAD`
      : `${Math.min(...tarifs)} - ${Math.max(...tarifs)} MAD`

  // Données structurées JSON-LD — Physician schema pour Google
  const cityPart = doctor.city ? ` à ${doctor.city}` : ''
  const canonicalSlug = `dr-${slug}`
  const jsonLd = {
    '@context': 'https://schema.org',
    // Type le PLUS précis que l'on sache attribuer : « Dentist » pour un
    // dentiste, et non « Physician ». C'est ce qui fait ranger le cabinet dans
    // la bonne catégorie d'établissement local — donc sur les recherches
    // « dentiste près de moi », majoritaires depuis un téléphone (lib/seo-schema.ts).
    '@type': typeSchemaPraticien([doctor.specialty, ...(doctor.specialties ?? [])]),
    name: `${displayName(doctor.name, doctor.specialty)}`,
    medicalSpecialty: doctor.specialty,
    description: doctor.bio ?? `${doctor.specialty}${cityPart}. Prise de rendez-vous en ligne sur MonRDV.`,
    url: `${APP_URL}/${canonicalSlug}`,
    ...(doctor.city && {
      address: {
        '@type': 'PostalAddress',
        addressLocality: doctor.city,
        addressCountry: 'MA',
        ...(doctor.address && { streetAddress: doctor.address }),
      },
    }),
    // Placer le cabinet sur une carte : c'est ce qui fait remonter le médecin
    // sur les recherches « près de moi », majoritaires en santé depuis un
    // téléphone. Absent tant que les coordonnées ne sont pas renseignées.
    ...(geo && { geo }),
    ...(doctor.phone && { telephone: doctor.phone }),
    ...(doctor.photo_url && { image: doctor.photo_url }),
    currenciesAccepted: 'MAD',
    ...(priceRange && { priceRange }),
    // Les motifs que le praticien a lui-même déclarés : c'est la matière des
    // recherches longues (« détartrage Casablanca »). Rien n'est deviné — sans
    // motif déclaré, on retombe sur le libellé générique.
    availableService: actesBalises(consultationTypes) ?? {
      '@type': 'MedicalTherapy',
      name: 'Consultation médicale',
    },
    ...(horaires.length > 0 && { openingHoursSpecification: horaires }),
    ...(doctor.city && { areaServed: { '@type': 'City', name: doctor.city } }),
    potentialAction: {
      '@type': 'ReserveAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${APP_URL}/${canonicalSlug}`,
        actionPlatform: ['https://schema.org/DesktopWebPlatform', 'https://schema.org/MobileWebPlatform'],
      },
      result: {
        '@type': 'Reservation',
        name: 'Rendez-vous médical',
      },
    },
  }

  const filAriane = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'MonRDV', item: APP_URL },
      ...(categorie
        ? [{
            '@type': 'ListItem', position: 2,
            name: `${doctor.specialty} à ${doctor.city}`,
            item: `${APP_URL}${categorie.href}`,
          }]
        : []),
      {
        '@type': 'ListItem',
        position: categorie ? 3 : 2,
        name: displayName(doctor.name, doctor.specialty),
        item: `${APP_URL}/${canonicalSlug}`,
      },
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane).replace(/</g, '\\u003c') }}
      />
      <BookingPageClient
        doctor={doctor}
        consultationTypes={consultationTypes ?? []}
        categorie={categorie}
        waitlistEnabled={waitlistEnabled}
        photosCabinet={photosCabinet}
        itineraireUrl={itineraire}
      />
    </>
  )
}
