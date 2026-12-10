// Page « Médecins à {ville} » — c'est elle qui doit sortir sur une requête
// large du type « médecin casablanca » ou « prendre rdv médecin rabat », là
// où la page « dentiste à Rabat » ne couvre qu'une spécialité.
//
// Mêmes règles que les pages spécialité + ville (app/medecin/[specialite]/
// [ville]) :
//   - un seul chargement des praticiens actifs, partagé par les métadonnées,
//     la liste et les liens : impossible qu'ils se contredisent ;
//   - une ville sans praticien reste accessible mais en noindex, et le sitemap
//     ne la liste pas ;
//   - un incident de base ne produit jamais une erreur 500 : la page se replie
//     sur son état vide, déjà en noindex.
//
// L'adresse est /medecins/{ville} (au pluriel) : /medecin/{x} est déjà pris
// par la page spécialité + ville, dont le premier segment est la spécialité.
import { cache } from 'react'
import { notFound, permanentRedirect } from 'next/navigation'
import Link from 'next/link'
import { Metadata } from 'next'
import { createAdminClient } from '@/lib/supabase/server'
import { displayName } from '@/lib/profession'
import {
  getVilleFromSlug, praticienDepuisSlug,
  SPECIALITE_SLUGS, VILLE_SLUGS, VILLE_ALIAS, VILLE_NOM_FAMILIER,
} from '@/lib/seo-slugs'
import { typeSchemaPraticien } from '@/lib/seo-schema'
import { LogoMonRDV } from '@/components/shared/LogoMonRDV'
import { PhotoPraticien } from '@/components/shared/PhotoPraticien'
import { MapPin, Clock } from 'lucide-react'
import { FILTRE_COMPTES_TEST } from '@/lib/comptes-test'

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.monrdv.co.ma').replace(/\/$/, '')

interface Props {
  params: { ville: string }
}

interface Praticien {
  id: string
  name: string
  specialty: string | null
  specialties: string[] | null
  slug: string
  city: string | null
  address: string | null
  appointment_duration: number | null
  photo_url?: string | null
}

const tousLesPraticiens = cache(async (): Promise<Praticien[]> => {
  try {
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('doctors')
      .select('id, name, specialty, specialties, slug, city, address, appointment_duration, photo_url')
      .eq('status', 'approved')
      .eq('subscription_status', 'actif')
      .not('id', 'in', FILTRE_COMPTES_TEST)
    if (error) {
      console.error('[seo ville] lecture impossible :', error.message)
      return []
    }
    return (data ?? []) as Praticien[]
  } catch (e) {
    console.error('[seo ville] lecture impossible :', e)
    return []
  }
})

/** Même règle que le sitemap : `specialties` si renseignée, `specialty` sinon. */
function specialitesDe(d: Praticien): string[] {
  if (Array.isArray(d.specialties) && d.specialties.length > 0) return d.specialties
  return d.specialty ? [d.specialty] : []
}

function resoudre(villeParam: string) {
  const ville = VILLE_SLUGS[villeParam] ? villeParam : VILLE_ALIAS[villeParam]
  if (!ville) return null
  return { ville, redirige: ville !== villeParam }
}

const SPEC_VERS_SLUG = new Map(Object.entries(SPECIALITE_SLUGS).map(([slug, nom]) => [nom, slug]))

/** Les praticiens de la ville, rangés par spécialité (ordre alphabétique). */
const praticiensDeLaVille = cache(async (villeSlug: string) => {
  const ville = getVilleFromSlug(villeSlug)
  const tous = (await tousLesPraticiens())
    .filter((d) => d.city === ville)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const parSpecialite = new Map<string, Praticien[]>()
  for (const d of tous) {
    const specs = specialitesDe(d)
    // Un praticien sans spécialité reconnue reste listé, sous « Autres ».
    const cles = specs.length > 0 ? specs : ['Autres praticiens']
    for (const sp of cles) parSpecialite.set(sp, [...(parSpecialite.get(sp) ?? []), d])
  }
  const groupes = Array.from(parSpecialite.entries()).sort((a, b) => a[0].localeCompare(b[0], 'fr'))
  return { praticiens: tous, groupes }
})

/** Les autres villes qui ont au moins un praticien : les seules vers lesquelles on fait un lien. */
const villesPourvues = cache(async () => {
  const tous = await tousLesPraticiens()
  const noms = new Set(tous.map((d) => d.city).filter(Boolean) as string[])
  return Object.entries(VILLE_SLUGS).filter(([, nom]) => noms.has(nom))
})

function questions(ville: string) {
  return [
    {
      q: `Comment prendre rendez-vous avec un médecin à ${ville} ?`,
      r: `Choisissez un praticien dans la liste ci-dessus, consultez ses créneaux disponibles et sélectionnez celui qui vous convient. Vous renseignez ensuite votre nom et votre téléphone, et le rendez-vous est confirmé immédiatement. L’opération prend moins de deux minutes et ne nécessite aucun appel au cabinet.`,
    },
    {
      q: `Faut-il payer pour réserver en ligne ?`,
      r: `Non. La prise de rendez-vous sur MonRDV est entièrement gratuite pour les patients : recherche, réservation, modification et annulation ne coûtent rien. La consultation elle-même se règle au cabinet, selon les tarifs du praticien.`,
    },
    {
      q: `Puis-je obtenir un rendez-vous le jour même à ${ville} ?`,
      r: `Cela dépend du praticien. Chaque médecin fixe le délai minimum entre la réservation et la consultation. Lorsqu’il autorise le jour même, les créneaux encore libres apparaissent directement dans son agenda — s’ils s’affichent, ils sont réservables.`,
    },
    {
      q: `Comment annuler ou déplacer mon rendez-vous ?`,
      r: `Votre e-mail de confirmation contient un lien d’annulation. Un clic libère le créneau, et le cabinet en est averti automatiquement.`,
    },
  ]
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = resoudre(params.ville)
  if (!r || r.redirige) return { robots: { index: false } }
  const ville = getVilleFromSlug(r.ville)!
  const { praticiens, groupes } = await praticiensDeLaVille(r.ville)
  const familier = VILLE_NOM_FAMILIER[r.ville]
  const title = `Médecins à ${ville} — Prendre RDV en ligne`
  const specs = groupes.map(([sp]) => sp.toLowerCase()).slice(0, 4).join(', ')
  const description = praticiens.length > 0
    ? `${praticiens.length} praticien${praticiens.length > 1 ? 's' : ''} à ${ville}${familier ? ` (${familier})` : ''} sur MonRDV${specs ? ` : ${specs}` : ''}. Réservez en ligne en deux minutes, gratuitement, sans appeler le cabinet.`
    : `Prenez rendez-vous avec un médecin à ${ville} sur MonRDV. Réservation en ligne gratuite, confirmation immédiate.`
  const url = `${APP_URL}/medecins/${r.ville}`
  return {
    title,
    description,
    keywords: [`médecin ${ville}`, `rendez-vous médecin ${ville}`, `prendre rdv ${ville}`, ...(familier ? [`médecin ${familier}`] : [])],
    alternates: { canonical: url },
    openGraph: { title, description, type: 'website', url },
    ...(praticiens.length === 0 && { robots: { index: false, follow: true } }),
  }
}

export default async function MedecinsVillePage({ params }: Props) {
  const r = resoudre(params.ville)
  if (!r) notFound()
  if (r.redirige) permanentRedirect(`/medecins/${r.ville}`)

  const ville = getVilleFromSlug(r.ville)!
  const { praticiens, groupes } = await praticiensDeLaVille(r.ville)
  const autresVilles = (await villesPourvues()).filter(([slug]) => slug !== r.ville).slice(0, 12)
  const url = `${APP_URL}/medecins/${r.ville}`
  const familier = VILLE_NOM_FAMILIER[r.ville]

  const filAriane = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'MonRDV', item: APP_URL },
      { '@type': 'ListItem', position: 2, name: `Médecins à ${ville}`, item: url },
    ],
  }
  const listeJsonLd = praticiens.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Médecins à ${ville}`,
    numberOfItems: praticiens.length,
    itemListElement: praticiens.map((d, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': typeSchemaPraticien(specialitesDe(d)),
        name: displayName(d.name, d.specialty),
        ...(specialitesDe(d)[0] ? { medicalSpecialty: specialitesDe(d)[0] } : {}),
        url: `${APP_URL}/dr-${d.slug}`,
        address: {
          '@type': 'PostalAddress',
          addressLocality: ville,
          addressCountry: 'MA',
          ...(d.address ? { streetAddress: d.address } : {}),
        },
      },
    })),
  } : null
  const faq = questions(ville)
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ q, r: rep }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: rep } })),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(filAriane).replace(/</g, '\\u003c') }} />
      {listeJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(listeJsonLd).replace(/</g, '\\u003c') }} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, '\\u003c') }} />

      <div className="min-h-screen bg-gray-50">
        <header className="bg-white border-b border-gray-100">
          <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-2">
            <Link href="/"><LogoMonRDV taille={34} /></Link>
            <span className="text-gray-300">/</span>
            <span className="text-gray-700 text-sm">Médecins à {ville}</span>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-4 py-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Médecins à {ville}</h1>
            <p className="text-gray-500">
              {praticiens.length > 0
                ? `${praticiens.length} praticien${praticiens.length > 1 ? 's' : ''} à ${ville}${familier ? ` (${familier})` : ''} — prenez rendez-vous en ligne gratuitement`
                : `Prenez rendez-vous avec un médecin à ${ville} en ligne`}
            </p>
          </div>

          {groupes.length > 0 ? (
            <div className="space-y-10">
              {groupes.map(([sp, liste]) => {
                const specSlug = SPEC_VERS_SLUG.get(sp)
                const titre = specSlug ? praticienDepuisSlug(specSlug) : sp
                return (
                  <section key={sp}>
                    <div className="flex items-baseline justify-between gap-3 mb-3">
                      <h2 className="text-xl font-semibold text-gray-900">
                        {titre.charAt(0).toUpperCase()}{titre.slice(1)} à {ville}
                      </h2>
                      {specSlug && (
                        <Link href={`/medecin/${specSlug}/${r.ville}`} className="text-sm text-primary-600 hover:underline shrink-0">
                          Voir la page →
                        </Link>
                      )}
                    </div>
                    <div className="space-y-3">
                      {liste.map((d) => (
                        <div key={`${sp}-${d.id}`} className="bg-white rounded-2xl border border-gray-100 p-5 flex items-center justify-between gap-4 shadow-sm hover:shadow-md transition-shadow">
                          <div className="flex items-center gap-4 min-w-0">
                            <PhotoPraticien nom={d.name} photo={d.photo_url} taille="md" />
                            <div className="min-w-0">
                              <h3 className="font-semibold text-gray-900">{displayName(d.name, d.specialty)}</h3>
                              <p className="text-sm text-primary-600">{sp}</p>
                              <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-gray-400">
                                <span className="flex items-center gap-1">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  {d.address ? `${d.address}, ${d.city}` : d.city}
                                </span>
                                {d.appointment_duration && (
                                  <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {d.appointment_duration} min</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <Link href={`/dr-${d.slug}`}
                            className="shrink-0 bg-primary-500 hover:bg-primary-600 text-white font-semibold px-4 py-2 rounded-xl text-sm transition-colors">
                            Prendre RDV
                          </Link>
                        </div>
                      ))}
                    </div>
                  </section>
                )
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
              <p className="text-gray-500 mb-4">Aucun praticien disponible à {ville} pour le moment.</p>
              <Link href="/recherche" className="text-primary-500 hover:underline text-sm">Voir tous les praticiens au Maroc →</Link>
            </div>
          )}

          <div className="mt-12 bg-white rounded-2xl border border-gray-100 p-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Prendre rendez-vous chez un médecin à {ville}</h2>
            <p className="text-gray-600 leading-relaxed mb-4">
              MonRDV réunit les praticiens qui exercent à {ville} et gèrent eux-mêmes leur agenda en ligne :
              les créneaux affichés sont leurs disponibilités réelles, mises à jour en continu.
            </p>
            <p className="text-gray-600 leading-relaxed">
              La réservation est <strong>gratuite pour les patients</strong>, accessible <strong>24h/24 et 7j/7</strong>,
              et confirmée immédiatement par e-mail, avec un rappel avant la consultation.
            </p>
          </div>

          <section className="mt-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">Questions fréquentes</h2>
            <div className="space-y-3">
              {faq.map(({ q, r: rep }) => (
                <details key={q} className="bg-white rounded-2xl border border-gray-100 p-4 group">
                  <summary className="font-medium text-gray-900 cursor-pointer list-none flex items-center justify-between gap-3">
                    {q}
                    <span className="text-primary-500 shrink-0 transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="text-sm text-gray-600 mt-3 leading-relaxed">{rep}</p>
                </details>
              ))}
            </div>
          </section>

          {autresVilles.length > 0 && (
            <div className="mt-8">
              <h3 className="text-lg font-semibold text-gray-800 mb-4">Médecins dans d&apos;autres villes</h3>
              <div className="flex flex-wrap gap-2">
                {autresVilles.map(([slug, nom]) => (
                  <Link key={slug} href={`/medecins/${slug}`}
                    className="text-sm bg-white border border-gray-200 text-gray-600 hover:border-primary-300 hover:text-primary-600 px-3 py-1.5 rounded-lg transition-colors">
                    {nom}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </main>

        <footer className="border-t border-gray-100 py-6 px-4 text-center text-sm text-gray-400 mt-8">
          <Link href="/" className="hover:text-primary-500">← Retour à l&apos;accueil</Link>
        </footer>
      </div>
    </>
  )
}
