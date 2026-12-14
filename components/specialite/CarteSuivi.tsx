'use client'

// LA CARTE « SUIVI » — en tête du dossier, pour toutes les branches de
// spécialité (chantier du 14 déc. 2026).
//
// ── LA QUESTION À LAQUELLE ELLE RÉPOND ──────────────────────────────────────
//
// « Où en est ce patient ? » — en ouvrant le dossier, sans rien chercher.
// Trois zones, jamais plus :
//
//   1. les 3 ou 4 CHIFFRES de la spécialité : dernière valeur, date, et
//      l'écart avec la précédente. Un clic → la courbe ;
//   2. la FICHE de traitement en vigueur (schéma d'insuline…) ;
//   3. « À FAIRE » : les examens en retard ou proches, pour les suivis que le
//      médecin a activés chez ce patient.
//
// ── CE QU'ELLE NE FAIT PAS ──────────────────────────────────────────────────
//
// Aucune couleur sur un chiffre : une HbA1c qui monte n'est pas rouge. La
// flèche dit le sens, le médecin juge. Le rouge est réservé à ce qui est
// objectivement en retard — une date dépassée.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { tableAbsente } from '@/lib/migrations'
import { formatDateShort, getNowInMaroc } from '@/lib/utils'
import {
  etatIndicateur, imc, serie, valeursSaisies, programmeActif, ficheEnVigueur,
  etatEcheances, phraseEcheance, resumeFiche, jourDe,
  scoreComplet, resultatsScore, reponsesDeDepart, dateAncre, etatJalons, phraseJalon, scoreVisible,
  valeurScore, nombreSaisi, articulationsCochees, ARTICULATIONS_28, type ItemScore,
  type ConfigSpecialite, type FaitSuivi, type Mesure, type IndicateurSuivi, type FicheSuivi,
  type ScoreSuivi, type ReponsesScore, type ContextePatient,
} from '@/lib/specialites'
import { Activity, ArrowDown, ArrowUp, Minus, Plus, Check, X } from 'lucide-react'
import BlocCures from '@/components/specialite/BlocCures'
import BlocAudiogramme from '@/components/specialite/BlocAudiogramme'
import BlocRegistre from '@/components/specialite/BlocRegistre'

type LigneVital = { id: string; measured_at: string; values: Record<string, number> }

const nombre = (v: number, dec = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: dec })

function aujourdhuiMaroc(): string {
  const n = getNowInMaroc()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export default function CarteSuivi({
  config, patientId, doctorId, mesures, onMesure, patient,
}: {
  config: ConfigSpecialite
  patientId: string
  doctorId: string
  mesures: Mesure[]
  /** Âge et sexe, pour pré-remplir les scores. */
  patient?: { age?: number | null; sexe?: string | null }
  /** La ligne de constantes créée ici, pour que le reste du dossier (liste,
   *  courbes) la voie sans recharger. */
  onMesure: (ligne: LigneVital) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [faits, setFaits] = useState<FaitSuivi[]>([])
  const [indisponible, setIndisponible] = useState(false)
  const [courbe, setCourbe] = useState<string | null>(null)
  const [saisie, setSaisie] = useState(false)
  /** Le score qu'un « Calculer » d'une échéance demande d'ouvrir. */
  const [scoreDemande, setScoreDemande] = useState<string | null>(null)
  /** Les fiches facultatives ouvertes à la main (« + Ventilation (PPC) »). */
  const [fichesOuvertes, setFichesOuvertes] = useState<string[]>([])
  const aujourdhui = aujourdhuiMaroc()

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from('suivi_specialite')
      .select('id, type, fait_le, donnees, created_at, annule_le')
      .eq('patient_id', patientId).eq('doctor_id', doctorId)
      .order('created_at', { ascending: false })
    if (error) { setIndisponible(tableAbsente(error.code)); return }
    setFaits((data ?? []) as FaitSuivi[])
  }, [supabase, patientId, doctorId])
  useEffect(() => { charger() }, [charger])

  // Psychiatrie : une secrétaire qui voit le contenu des consultations, c'est
  // au médecin de le décider en connaissance de cause. Rappel discret, tant
  // que le mode confidentiel est désactivé.
  const [secretaireVoitTout, setSecretaireVoitTout] = useState(false)
  useEffect(() => {
    if (!config.rappelConfidentialite) return
    supabase.from('doctors').select('has_secretary, confidential_mode').eq('id', doctorId).maybeSingle()
      .then(({ data }) => setSecretaireVoitTout(!!data?.has_secretary && !data?.confidential_mode))
  }, [supabase, doctorId, config.rappelConfidentialite])

  async function ajouterFait(type: string, donnees: Record<string, unknown>, faitLe = aujourdhui): Promise<boolean> {
    const { error } = await supabase.from('suivi_specialite')
      .insert({ doctor_id: doctorId, patient_id: patientId, type, fait_le: faitLe, donnees })
    if (error) {
      alert(tableAbsente(error.code)
        ? 'Le suivi attend une migration de la base (v121).'
        : 'L’enregistrement a échoué. Vérifiez la connexion et réessayez.')
      return false
    }
    await charger()
    return true
  }

  const contexte: ContextePatient = {
    age: patient?.age ?? null,
    sexe: patient?.sexe ?? null,
    derniers: Object.fromEntries(config.indicateurs
      .map((i) => [i.key, etatIndicateur(mesures, i.key).derniere] as const)
      .filter((x): x is readonly [string, number] => x[1] != null)),
    fiches: Object.fromEntries(config.fiches.map((f) => [f.cle, ficheEnVigueur(faits, f.cle).actuelle?.donnees ?? undefined])),
  }

  const indicateur = (k: string) => config.indicateurs.find((i) => i.key === k)
  const affiches = [
    ...config.carte,
    ...(config.carteSiMesure ?? []).filter((k) => serie(mesures, k).length > 0),
  ].map(indicateur).filter((i): i is IndicateurSuivi => !!i)

  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-primary-600 flex items-center gap-1.5">
          <Activity className="h-4 w-4" /> Suivi — {config.nom}
        </h3>
        <button onClick={() => setSaisie(!saisie)}
          className="flex items-center gap-1 text-xs font-medium border border-primary-200 text-primary-600 rounded-lg px-2.5 py-1.5 hover:bg-primary-50 transition">
          {saisie ? <><X className="h-3.5 w-3.5" /> Fermer</> : <><Plus className="h-3.5 w-3.5" /> Saisir des résultats</>}
        </button>
      </div>

      {secretaireVoitTout && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
          Mode confidentiel désactivé : votre secrétaire peut voir le motif et le contenu des consultations.{' '}
          <a href="/settings" className="font-medium underline">L’activer dans les paramètres</a>
        </p>
      )}

      {saisie && (
        <FormulaireMesure
          config={config} aujourdhui={aujourdhui}
          onEnregistrer={async (values, jour) => {
            const ligne: Record<string, unknown> = { doctor_id: doctorId, patient_id: patientId, values }
            // Un résultat de laboratoire arrive souvent après coup : la date
            // est celle du prélèvement. Aujourd'hui → l'heure réelle.
            if (jour !== aujourdhui) ligne.measured_at = `${jour}T12:00:00Z`
            const { data, error } = await supabase.from('vital_signs').insert(ligne).select().single()
            if (error || !data) { alert('Les résultats n’ont pas été enregistrés. Vérifiez la connexion et réessayez.'); return false }
            onMesure(data as LigneVital)
            setSaisie(false)
            return true
          }}
        />
      )}

      {/* 1. Les chiffres */}
      {/* Quatre par ligne ; cinq ou six (FEVG, INR mesurés) → trois par ligne,
          pour deux rangées égales plutôt qu'une ligne orpheline. */}
      <div className={`grid grid-cols-2 gap-2 ${affiches.length > 4 ? 'sm:grid-cols-3' : 'lg:grid-cols-4'}`}>
        {affiches.map((ind) => (
          <TuileChiffre key={ind.key} ind={ind} config={config} mesures={mesures}
            active={courbe === ind.key} onClick={() => setCourbe(courbe === ind.key ? null : ind.key)} />
        ))}
      </div>
      {courbe && indicateur(courbe) && (
        <CourbeIndicateur ind={indicateur(courbe)!} config={config} mesures={mesures} />
      )}

      {indisponible ? (
        <p className="text-[11px] text-gray-400 italic">
          Les fiches et les échéances attendent une migration de la base (v121). Les chiffres, eux, s’enregistrent déjà.
        </p>
      ) : (
        <>
          {/* 2. Les fiches de traitement. Une fiche facultative vide ne prend
              pas de ligne : elle se propose en lien, plus bas. */}
          {config.fiches.filter((f) => !f.facultative || fichesOuvertes.includes(f.cle)
            || resumeFiche(f, ficheEnVigueur(faits, f.cle).actuelle?.donnees, aujourdhui)).map((f) => (
            <BlocFiche key={f.cle} fiche={f} faits={faits} aujourdhui={aujourdhui} patientId={patientId}
              ouverte={fichesOuvertes.includes(f.cle)}
              onFermer={() => setFichesOuvertes((o) => o.filter((c) => c !== f.cle))}
              onEnregistrer={(donnees) => ajouterFait(`fiche:${f.cle}`, donnees)} />
          ))}
          {(() => {
            const proposees = config.fiches.filter((f) => f.facultative && !fichesOuvertes.includes(f.cle)
              && !resumeFiche(f, ficheEnVigueur(faits, f.cle).actuelle?.donnees, aujourdhui))
            if (proposees.length === 0) return null
            return (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-gray-100 pt-3">
                {proposees.map((f) => (
                  <button key={f.cle} onClick={() => setFichesOuvertes((o) => [...o, f.cle])}
                    className="text-xs text-primary-600 hover:underline flex items-center gap-0.5">
                    <Plus className="h-3 w-3" /> {f.titre}
                  </button>
                ))}
              </div>
            )
          })()}

          {/* Oncologie : les cures, leurs doses calculées et signées. */}
          {config.cures && (
            <BlocCures faits={faits} mesures={mesures} patient={patient} patientId={patientId} aujourdhui={aujourdhui}
              onSigner={async (donnees, nouvelles) => {
                // Le poids (la taille, la créatinine) retapé pour la cure est
                // une vraie mesure : il rejoint le dossier et ses courbes.
                if (Object.keys(nouvelles).length > 0) {
                  const ligne: Record<string, unknown> = { doctor_id: doctorId, patient_id: patientId, values: nouvelles }
                  if (donnees.date !== aujourdhui) ligne.measured_at = `${donnees.date}T12:00:00Z`
                  const { data, error } = await supabase.from('vital_signs').insert(ligne).select().single()
                  if (error || !data) { alert('Le poids du jour n’a pas été enregistré : la cure n’a pas été signée. Vérifiez la connexion et réessayez.'); return false }
                  onMesure(data as LigneVital)
                }
                return ajouterFait('cure', donnees as unknown as Record<string, unknown>, donnees.date)
              }}
              onAnnuler={async (id) => {
                const { error } = await supabase.from('suivi_specialite')
                  .update({ annule_le: new Date().toISOString() }).eq('id', id).eq('doctor_id', doctorId)
                if (error) alert('L’annulation a échoué. Vérifiez la connexion et réessayez.')
                await charger()
              }} />
          )}

          {config.audiogramme && (
            <BlocAudiogramme faits={faits} aujourdhui={aujourdhui}
              onEnregistrer={async (donnees, jour, moyennes) => {
                // La perte moyenne de chaque oreille rejoint les constantes :
                // courbe, carte et échéance « audiogramme » la lisent là.
                const valeurs: Record<string, number> = {}
                if (moyennes.od != null) valeurs.perte_od = moyennes.od
                if (moyennes.og != null) valeurs.perte_og = moyennes.og
                if (Object.keys(valeurs).length > 0) {
                  const ligne: Record<string, unknown> = { doctor_id: doctorId, patient_id: patientId, values: valeurs }
                  if (jour !== aujourdhui) ligne.measured_at = `${jour}T12:00:00Z`
                  const { data, error } = await supabase.from('vital_signs').insert(ligne).select().single()
                  if (error || !data) { alert('L’audiogramme n’a pas été enregistré. Vérifiez la connexion et réessayez.'); return false }
                  onMesure(data as LigneVital)
                }
                return ajouterFait('audiogramme', donnees as unknown as Record<string, unknown>, jour)
              }}
              onAnnuler={async (id) => {
                const { error } = await supabase.from('suivi_specialite')
                  .update({ annule_le: new Date().toISOString() }).eq('id', id).eq('doctor_id', doctorId)
                if (error) alert('L’annulation a échoué. Vérifiez la connexion et réessayez.')
                await charger()
              }} />
          )}

          {(config.registres ?? []).map((r) => (
            <BlocRegistre key={r.cle} registre={r} faits={faits} aujourdhui={aujourdhui}
              onNoter={(donnees, jour) => ajouterFait(`registre:${r.cle}`, donnees, jour)}
              onAnnuler={async (id) => {
                const { error } = await supabase.from('suivi_specialite')
                  .update({ annule_le: new Date().toISOString() }).eq('id', id).eq('doctor_id', doctorId)
                if (error) alert('L’annulation a échoué. Vérifiez la connexion et réessayez.')
                await charger()
              }} />
          ))}

          {/* Les scores publiés de la spécialité — ceux d'un suivi non activé
              (et jamais calculés) restent cachés. */}
          {(config.scores ?? []).filter((s) => scoreVisible(s, faits)).map((s) => (
            <BlocScore key={s.cle} score={s} faits={faits} contexte={contexte}
              demande={scoreDemande === s.cle} onDemandeVue={() => setScoreDemande(null)}
              onEnregistrer={(reponses, total) => ajouterFait('score', { score: s.cle, total, reponses })} />
          ))}

          {/* 3. À faire */}
          {(() => {
            // Plusieurs suivis non activés : une seule ligne de boutons plutôt
            // qu'autant de lignes « Activer ».
            const inactifs = config.programmes.filter((p) => !p.ancre && !programmeActif(faits, p.cle))
            if (inactifs.length < 2) return null
            return (
              <div className="border-t border-gray-100 pt-3">
                <p className="text-[11px] font-medium text-gray-400 mb-1.5">Activer un suivi</p>
                <div className="flex flex-wrap gap-1.5">
                  {inactifs.map((p) => (
                    <button key={p.cle} title={p.aide}
                      onClick={() => ajouterFait('programme', { programme: p.cle, actif: true })}
                      className="text-xs rounded-full border border-primary-200 text-primary-700 px-2.5 py-1 hover:bg-primary-50 transition flex items-center gap-0.5">
                      <Plus className="h-3 w-3" /> {p.nom}
                    </button>
                  ))}
                </div>
              </div>
            )
          })()}
          {config.programmes.map((p) => {
            // Un suivi ancré (grossesse) n'a pas d'activation : il existe tant
            // que sa fiche porte la date. Sans elle, rien — la fiche, au-dessus,
            // est l'entrée.
            if (p.ancre) {
              if (!dateAncre(p, faits, aujourdhui)) return null
              return (
                <Etapes key={p.cle} nom={p.nom} etats={etatJalons(p, faits, aujourdhui)} aujourdhui={aujourdhui}
                  onNoter={(echeance, jour, sansObjet) => ajouterFait('examen', sansObjet ? { echeance, sans_objet: true } : { echeance }, jour)} />
              )
            }
            const actif = programmeActif(faits, p.cle)
            if (!actif) {
              if (config.programmes.filter((x) => !x.ancre && !programmeActif(faits, x.cle)).length >= 2) return null
              return (
                <div key={p.cle} className="flex items-center justify-between gap-3 border-t border-gray-100 pt-3">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-700">{p.nom}</p>
                    <p className="text-[11px] text-gray-400">{p.aide}</p>
                  </div>
                  <button onClick={() => ajouterFait('programme', { programme: p.cle, actif: true })}
                    className="shrink-0 text-xs font-medium bg-primary-500 text-white rounded-lg px-3 py-1.5 hover:bg-primary-600 transition">
                    Activer
                  </button>
                </div>
              )
            }
            return (
              <AFaire key={p.cle} nom={p.nom}
                etats={etatEcheances(p, mesures, faits, aujourdhui)}
                aujourdhui={aujourdhui}
                onFait={(echeance, jour) => ajouterFait('examen', { echeance }, jour)}
                onSaisir={() => setSaisie(true)}
                onCalculer={(cle) => setScoreDemande(cle)}
                onDesactiver={() => {
                  if (confirm(`Désactiver le « ${p.nom.toLowerCase()} » pour ce patient ? Les examens déjà notés sont conservés.`)) {
                    ajouterFait('programme', { programme: p.cle, actif: false })
                  }
                }}
              />
            )
          })}
        </>
      )}
    </div>
  )
}

// ── Une tuile de chiffre ────────────────────────────────────────────────────

function TuileChiffre({ ind, config, mesures, active, onClick }: {
  ind: IndicateurSuivi; config: ConfigSpecialite; mesures: Mesure[]; active: boolean; onClick: () => void
}) {
  const e = etatIndicateur(mesures, ind.key, ind.decimales ?? 1)
  const couple = ind.avec ? config.indicateurs.find((i) => i.key === ind.avec) : null
  const eCouple = couple ? etatIndicateur(mesures, couple.key, couple.decimales ?? 0) : null
  const cotes = couple ? ind.cotes : undefined
  // « 8/10 » : une unité qui commence par « / » se colle au chiffre.
  const colle = ind.unit?.startsWith('/') ? ind.unit : ''
  // La tension se lit en couple, et la diastolique doit dater du même jour.
  // Deux yeux se lisent côte à côte, chacun avec sa dernière valeur.
  const valeur = cotes
    ? (e.derniere == null && eCouple?.derniere == null ? null
      : `${cotes[0]} ${e.derniere != null ? nombre(e.derniere, ind.decimales ?? 1) + colle : '—'} · ${cotes[1]} ${eCouple?.derniere != null ? nombre(eCouple.derniere, couple!.decimales ?? 1) + colle : '—'}`)
    : e.derniere == null ? null
      : couple && eCouple?.derniere != null && eCouple.jour === e.jour
        ? `${nombre(e.derniere, 0)}/${nombre(eCouple.derniere, 0)}`
        : nombre(e.derniere, ind.decimales ?? 1)
  const titre = couple ? (ind.titreCouple ?? 'Tension') : ind.label
  // Le jour affiché : le plus récent des deux côtés, l'autre précisé s'il diffère.
  const jours = cotes ? [e.jour, eCouple?.jour].filter((j): j is string => !!j).sort() : []
  const jourAffiche = cotes ? jours[jours.length - 1] : e.jour
  const indiceMasse = ind.key === 'weight' ? imc(mesures) : null
  const Fleche = e.sens === 'hausse' ? ArrowUp : e.sens === 'baisse' ? ArrowDown : Minus

  return (
    <button onClick={onClick} disabled={e.nombre === 0 && !(cotes && eCouple && eCouple.nombre > 0)}
      className={`text-left rounded-lg border px-3 py-2 transition ${active ? 'border-primary-300 bg-primary-50' : 'border-gray-100 bg-gray-50 hover:border-gray-200'} disabled:cursor-default`}>
      <p className="text-[11px] text-gray-500">{titre}</p>
      {valeur == null ? (
        <p className="text-sm text-gray-400 mt-0.5">Pas encore mesuré</p>
      ) : (
        <>
          <p className="text-lg font-semibold text-gray-900 leading-tight">
            {/* Deux yeux : chaque côté reste sur sa ligne (« OG 8/10 » ne se coupe pas). */}
            {cotes
              ? valeur.split(' · ').map((v, i) => <Fragment key={i}>{i > 0 && ' · '}<span className="whitespace-nowrap">{v}</span></Fragment>)
              : colle ? `${valeur}${colle}` : valeur}
            {!colle && <> <span className="text-xs font-normal text-gray-500">{ind.unit}</span></>}
          </p>
          <p className="text-[11px] text-gray-500 flex items-center gap-1 flex-wrap">
            <span>le {formatDateShort(jourAffiche!)}</span>
            {cotes && jours.length === 2 && jours[0] !== jours[1] && (
              <span>({e.jour === jours[0] ? cotes[0] : cotes[1]} le {formatDateShort(jours[0])})</span>
            )}
            {/* Une flèche pour deux yeux ne dirait pas lequel a bougé : la courbe le montre. */}
            {!cotes && e.ecart != null && (
              <span className="inline-flex items-center gap-0.5 text-gray-600" title={`Précédente : ${nombre(e.precedente!, ind.decimales ?? 1)} ${ind.unit}`}>
                <Fleche className="h-3 w-3" />
                {/* La flèche porte le sens : le chiffre est l'écart, sans signe. */}
                {e.sens === 'stable' ? 'stable' : nombre(Math.abs(e.ecart), ind.decimales ?? 1)}
              </span>
            )}
          </p>
          {indiceMasse != null && <p className="text-[11px] text-gray-500">IMC {nombre(indiceMasse, 1)}</p>}
        </>
      )}
    </button>
  )
}

// ── La courbe d'un chiffre ──────────────────────────────────────────────────
//
// Sans couloir de référence, comme les courbes de constantes adultes : on
// trace ce qui a été mesuré.

function CourbeIndicateur({ ind, config, mesures }: { ind: IndicateurSuivi; config: ConfigSpecialite; mesures: Mesure[] }) {
  const couple = ind.avec ? config.indicateurs.find((i) => i.key === ind.avec) : null
  const s1 = serie(mesures, ind.key)
  const s2 = couple ? serie(mesures, couple.key) : []
  if (s1.length + s2.length < 2 || (!couple && s1.length < 2)) {
    return <p className="text-[11px] text-gray-400 italic">Une seule valeur pour l’instant : la courbe apparaîtra à la deuxième.</p>
  }
  const L = 600, H = 150, G = 36, D = 12, Hh = 14, B = 22
  const tous = [...s1, ...s2]
  const t = (j: string) => Date.parse(`${j}T00:00:00Z`)
  const t0 = Math.min(...tous.map((p) => t(p.jour))), t1 = Math.max(...tous.map((p) => t(p.jour)))
  let v0 = Math.min(...tous.map((p) => p.valeur)), v1 = Math.max(...tous.map((p) => p.valeur))
  if (v0 === v1) { v0 -= 1; v1 += 1 }
  const marge = (v1 - v0) * 0.1; v0 -= marge; v1 += marge
  const x = (j: string) => G + (t1 === t0 ? (L - G - D) / 2 : ((t(j) - t0) / (t1 - t0)) * (L - G - D))
  const y = (v: number) => Hh + (1 - (v - v0) / (v1 - v0)) * (H - Hh - B)
  const dec = ind.decimales ?? 1
  const trace = (s: typeof s1) => s.map((p, i) => `${i ? 'L' : 'M'}${x(p.jour).toFixed(1)},${y(p.valeur).toFixed(1)}`).join(' ')

  return (
    <div className="rounded-lg border border-gray-100 p-2">
      <p className="text-[11px] text-gray-500 px-1">
        {couple ? (ind.titreCouple ?? 'Tension artérielle') : ind.label}{ind.unit ? ` (${ind.unit})` : ''} — {s1.length} valeurs
        {ind.cotes && <> · <span className="text-primary-600">{ind.cotes[0]}</span> / <span className="text-gray-400">{ind.cotes[1]}</span></>}
      </p>
      <svg viewBox={`0 0 ${L} ${H}`} className="w-full h-auto" role="img" aria-label={`Évolution : ${ind.label}`}>
        {[v0 + marge, v1 - marge].map((v, i) => (
          <g key={i}>
            <line x1={G} x2={L - D} y1={y(v)} y2={y(v)} stroke="#f1f5f9" />
            <text x={G - 4} y={y(v) + 3} fontSize="10" textAnchor="end" fill="#94a3b8">{nombre(v, dec)}</text>
          </g>
        ))}
        {[s1, s2].filter((s) => s.length > 0).map((s, k) => (
          <g key={k}>
            <path d={trace(s)} fill="none" stroke={k ? '#94a3b8' : '#2563eb'} strokeWidth="2" />
            {s.map((p, i) => (
              <circle key={i} cx={x(p.jour)} cy={y(p.valeur)} r="3" fill={k ? '#94a3b8' : '#2563eb'}>
                <title>{`${formatDateShort(p.jour)} : ${nombre(p.valeur, dec)}`}</title>
              </circle>
            ))}
          </g>
        ))}
        <text x={G} y={H - 6} fontSize="10" fill="#94a3b8">{formatDateShort(new Date(t0).toISOString().slice(0, 10))}</text>
        <text x={L - D} y={H - 6} fontSize="10" textAnchor="end" fill="#94a3b8">{formatDateShort(new Date(t1).toISOString().slice(0, 10))}</text>
      </svg>
    </div>
  )
}

// ── Saisir des résultats ────────────────────────────────────────────────────

function FormulaireMesure({ config, aujourdhui, onEnregistrer }: {
  config: ConfigSpecialite; aujourdhui: string
  onEnregistrer: (values: Record<string, number>, jour: string) => Promise<boolean>
}) {
  const [jour, setJour] = useState(aujourdhui)
  const [saisie, setSaisie] = useState<Record<string, string>>({})
  const [enCours, setEnCours] = useState(false)
  const values = valeursSaisies(saisie, config.indicateurs.map((i) => i.key))
  const vide = Object.keys(values).length === 0

  return (
    <div className="rounded-lg bg-gray-50 p-3 space-y-2">
      <label className="flex items-center gap-2 text-xs text-gray-600">
        Date du résultat
        <input type="date" value={jour} max={aujourdhui} onChange={(e) => setJour(e.target.value || aujourdhui)}
          className="border border-gray-200 rounded-md px-2 py-1 text-xs bg-white" />
      </label>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {config.indicateurs.map((i) => (
          <label key={i.key} className="block">
            <span className="block text-[11px] text-gray-500 mb-0.5">{i.label}</span>
            <span className="relative block">
              <input type="text" inputMode="decimal" value={saisie[i.key] ?? ''}
                onChange={(e) => setSaisie((s) => ({ ...s, [i.key]: e.target.value }))}
                className="w-full border border-gray-200 rounded-md pl-2 pr-12 py-1.5 text-sm bg-white" />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400">{i.unit}</span>
            </span>
          </label>
        ))}
      </div>
      <button disabled={vide || enCours}
        onClick={async () => {
          setEnCours(true)
          const ok = await onEnregistrer(values, jour)
          setEnCours(false)
          if (ok) setSaisie({})
        }}
        className="text-xs font-medium bg-primary-500 text-white rounded-lg px-3 py-1.5 hover:bg-primary-600 transition disabled:opacity-50">
        {enCours ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </div>
  )
}

// ── Une fiche de traitement ─────────────────────────────────────────────────

function BlocFiche({ fiche, faits, aujourdhui, patientId, onEnregistrer, ouverte = false, onFermer }: {
  fiche: FicheSuivi; faits: FaitSuivi[]; aujourdhui: string; patientId: string; onEnregistrer: (d: Record<string, unknown>) => Promise<boolean>
  /** Ouverte en édition dès l'affichage (fiche facultative qu'on ajoute). */
  ouverte?: boolean
  onFermer?: () => void
}) {
  const { actuelle, anciennes } = ficheEnVigueur(faits, fiche.cle)
  const [edition, setEditionBrute] = useState(ouverte)
  // Fermer une fiche facultative ajoutée à la main la rend à son lien.
  const setEdition = (v: boolean) => { setEditionBrute(v); if (!v) onFermer?.() }
  const [brouillon, setBrouillon] = useState<Record<string, string>>({})
  const [enCours, setEnCours] = useState(false)
  const resume = resumeFiche(fiche, actuelle?.donnees, aujourdhui)
  const enAlerte = !!resume && !!actuelle?.donnees && !!fiche.alerte?.(actuelle.donnees, aujourdhui)
  const arret = fiche.libelleArret ?? 'Arrêté'

  const ouvrir = () => {
    const d = (actuelle?.donnees ?? {}) as Record<string, unknown>
    setBrouillon(Object.fromEntries(fiche.champs.map((c) => [c.cle, String(d[c.cle] ?? '')])))
    setEdition(true)
  }

  return (
    <div className="border-t border-gray-100 pt-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-gray-400">{fiche.titre}</p>
          {resume ? (
            <p className={`text-sm ${enAlerte ? 'text-red-700 font-medium' : 'text-gray-800'}`}>
              {resume}
              <span className="text-[11px] font-normal text-gray-400"> — noté le {formatDateShort(jourDe(actuelle!.created_at))}
                {anciennes.length > 0 && ` · ${anciennes.length} version${anciennes.length > 1 ? 's' : ''} précédente${anciennes.length > 1 ? 's' : ''}`}
              </span>
            </p>
          ) : (
            <p className="text-sm text-gray-400">Rien en cours.</p>
          )}
          {resume && fiche.document && (
            <a href={`${fiche.document.chemin}/${patientId}?back=/patients/${patientId}`}
              className="text-xs text-primary-600 hover:underline">{fiche.document.libelle}</a>
          )}
        </div>
        {!edition && (
          <button onClick={ouvrir} className="shrink-0 text-xs text-primary-600 hover:underline">
            {resume ? 'Modifier' : 'Renseigner'}
          </button>
        )}
      </div>
      {edition && (
        <div className="mt-2 rounded-lg bg-gray-50 p-3 space-y-2">
          {fiche.champs.some((c) => c.ouiNon) && (
            <div>
              <p className="text-[11px] text-gray-500 mb-1">Cochez ce qui est présent</p>
              <div className="flex flex-wrap gap-1.5">
                {fiche.champs.filter((c) => c.ouiNon).map((c) => (
                  <button key={c.cle} type="button" aria-pressed={brouillon[c.cle] === 'Oui'}
                    onClick={() => setBrouillon((b) => ({ ...b, [c.cle]: b[c.cle] === 'Oui' ? '' : 'Oui' }))}
                    className={`text-xs rounded-full border px-2.5 py-1 transition ${brouillon[c.cle] === 'Oui' ? 'bg-primary-500 border-primary-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'}`}>
                    {brouillon[c.cle] === 'Oui' && <Check className="inline h-3 w-3 mr-0.5 -mt-0.5" />}{c.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {fiche.champs.filter((c) => !c.ouiNon).map((c) => (
            <div key={c.cle}>
              <p className="text-[11px] text-gray-500 mb-1">{c.label}</p>
              {c.choix ? (
                <div className="flex flex-wrap gap-1.5">
                  {c.choix.map((v) => (
                    <button key={v} type="button"
                      onClick={() => setBrouillon((b) => ({ ...b, [c.cle]: b[c.cle] === v ? '' : v }))}
                      className={`text-xs rounded-full border px-2.5 py-1 transition ${brouillon[c.cle] === v ? 'bg-primary-500 border-primary-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'}`}>
                      {v}
                    </button>
                  ))}
                  {c.aide && <p className="basis-full text-[10px] text-gray-400">{c.aide}</p>}
                </div>
              ) : c.date ? (
                <div>
                  <input type="date" value={brouillon[c.cle] ?? ''} max={c.futur ? undefined : aujourdhui}
                    onChange={(e) => setBrouillon((b) => ({ ...b, [c.cle]: e.target.value }))}
                    className="border border-gray-200 rounded-md px-2 py-1.5 text-sm bg-white" />
                  {c.aide && <p className="text-[10px] text-gray-400 mt-0.5">{c.aide}</p>}
                </div>
              ) : (
                <input type="text" value={brouillon[c.cle] ?? ''} placeholder={c.aide}
                  onChange={(e) => setBrouillon((b) => ({ ...b, [c.cle]: e.target.value }))}
                  className="w-full border border-gray-200 rounded-md px-2 py-1.5 text-sm bg-white" />
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            <button disabled={enCours}
              onClick={async () => {
                setEnCours(true)
                const d = Object.fromEntries(Object.entries(brouillon).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
                const ok = await onEnregistrer(d)
                setEnCours(false)
                if (ok) setEdition(false)
              }}
              className="text-xs font-medium bg-primary-500 text-white rounded-lg px-3 py-1.5 hover:bg-primary-600 transition disabled:opacity-50">
              {enCours ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {resume && (
              <button disabled={enCours}
                onClick={async () => {
                  if (!confirm(fiche.libelleArret
                    ? `${fiche.libelleArret} ? La fiche est close ; l’historique est conservé.`
                    : `Noter qu’il n’y a plus d’${fiche.titre.toLowerCase()} en cours ? L’historique est conservé.`)) return
                  setEnCours(true)
                  const ok = await onEnregistrer({})
                  setEnCours(false)
                  if (ok) setEdition(false)
                }}
                className="text-xs text-gray-600 border border-gray-200 rounded-lg px-3 py-1.5 hover:bg-white transition">
                {arret}
              </button>
            )}
            <button onClick={() => setEdition(false)} className="text-xs text-gray-500 hover:underline">Annuler</button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Un score ────────────────────────────────────────────────────────────────
//
// Fermé : le dernier total, sa date, sa lecture. Ouvert : les questions, le
// total qui se met à jour à chaque clic, la référence publiée. Recalculer
// repart des réponses précédentes, corrigées par ce que le dossier sait
// aujourd'hui.

function BlocScore({ score, faits, contexte, onEnregistrer, demande = false, onDemandeVue }: {
  score: ScoreSuivi; faits: FaitSuivi[]; contexte: ContextePatient
  onEnregistrer: (reponses: ReponsesScore, total: number) => Promise<boolean>
  /** « Calculer » cliqué dans « À faire » : s'ouvrir. */
  demande?: boolean
  onDemandeVue?: () => void
}) {
  const resultats = resultatsScore(faits, score.cle)
  const dernier = resultats[0]
  const [edition, setEdition] = useState(false)
  const [reponses, setReponses] = useState<ReponsesScore>({})
  const ouvrirCalcul = () => { setReponses(reponsesDeDepart(score, faits, contexte)); setEdition(true) }
  useEffect(() => {
    if (!demande) return
    ouvrirCalcul()
    onDemandeVue?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demande])
  const [enCours, setEnCours] = useState(false)
  const valeur = valeurScore(score, reponses)
  const complet = scoreComplet(score, reponses)
  const fr = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: score.decimales ?? 0, maximumFractionDigits: score.decimales ?? 0 })
  const surMax = score.max != null ? <span className="text-gray-400"> / {score.max}</span> : null
  const articulaires = score.items.filter((it) => it.articulations)
  const alerteDernier = dernier ? score.alerte?.((dernier.fait.donnees?.reponses ?? {}) as ReponsesScore) : null
  const alerteEnCours = score.alerte?.(reponses) ?? null

  return (
    <div className="border-t border-gray-100 pt-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-gray-400">{score.nom}</p>
          {dernier ? (
            <>
              <p className="text-sm text-gray-800">
                <span className="font-semibold">{fr(dernier.total)}</span>
                {surMax}
                <span className="text-[11px] text-gray-400"> — le {formatDateShort(dernier.fait.fait_le)}
                  {resultats[1] && ` · précédent : ${fr(resultats[1].total)} le ${formatDateShort(resultats[1].fait.fait_le)}`}
                </span>
              </p>
              <p className="text-[11px] text-gray-500">{score.lecture(dernier.total, contexte)}</p>
              {alerteDernier && <p className="text-[11px] font-medium text-red-700">{alerteDernier}</p>}
            </>
          ) : (
            <p className="text-sm text-gray-400">Jamais calculé.</p>
          )}
        </div>
        {!edition && (
          <button onClick={ouvrirCalcul}
            className="shrink-0 text-xs text-primary-600 hover:underline">
            {dernier ? 'Recalculer' : 'Calculer'}
          </button>
        )}
      </div>
      {edition && (
        <div className="mt-2 rounded-lg bg-gray-50 p-3 space-y-2">
          {articulaires.length > 0 && (
            <SchemaArticulaire items={articulaires} reponses={reponses}
              onBasculer={(cle, articulation) => setReponses((r) => {
                // Depuis l'état courant : deux clics rapides comptent tous les deux.
                const cochees = articulationsCochees(r[cle])
                const liste = cochees.includes(articulation) ? cochees.filter((c) => c !== articulation) : [...cochees, articulation]
                return { ...r, [cle]: liste.join(',') }
              })} />
          )}
          {score.items.filter((it) => !it.articulations).map((it) => it.nombre ? (
            <ChampNombre key={it.cle} item={it} valeur={reponses[it.cle] ?? ''}
              onChange={(v) => setReponses((r) => ({ ...r, [it.cle]: v }))} />
          ) : it.options ? (
            <div key={it.cle}>
              <p className="text-[11px] text-gray-500 mb-1">{it.label}</p>
              <div className="flex flex-wrap gap-1.5">
                {it.options.map((o, i) => (
                  <button key={i} type="button"
                    onClick={() => setReponses((r) => ({ ...r, [it.cle]: String(i) }))}
                    className={`text-xs rounded-full border px-2.5 py-1 transition ${reponses[it.cle] === String(i) ? 'bg-primary-500 border-primary-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'}`}>
                    {/* « 3 » n'a pas besoin de « +3 » (échelles 0–5 du CAT). */}
                    {/* …ni un choix sans points (VS ou CRP du DAS28). */}
                    {o.label}{o.label !== String(o.points) && it.options!.some((x) => x.points !== 0) && <span className="opacity-70"> +{o.points}</span>}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <label key={it.cle} className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary-500"
                checked={reponses[it.cle] === 'oui'}
                onChange={(e) => setReponses((r) => ({ ...r, [it.cle]: e.target.checked ? 'oui' : '' }))} />
              <span className="flex-1">{it.label}</span>
              <span className="text-[11px] text-gray-400">+{it.points ?? 1}</span>
            </label>
          ))}
          <div className="border-t border-gray-200 pt-2">
            <p className="text-sm text-gray-800">
              {score.calculer ? 'Résultat' : 'Total'} : <span className="font-semibold">{valeur != null ? fr(valeur) : '—'}</span>{surMax}
            </p>
            {complet && valeur != null
              ? <>
                <p className="text-[11px] text-gray-600">{score.lecture(valeur, contexte)}</p>
                {alerteEnCours && <p className="text-[11px] font-medium text-red-700">{alerteEnCours}</p>}
              </>
              : <p className="text-[11px] text-gray-400">{score.calculer ? 'Complétez les valeurs pour lire le résultat.' : 'Répondez à toutes les questions à choix pour lire le résultat.'}</p>}
            <p className="text-[10px] text-gray-400 mt-0.5">{score.reference}</p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button disabled={enCours || !complet || valeur == null}
              onClick={async () => {
                if (valeur == null) return
                setEnCours(true)
                const gardees = Object.fromEntries(Object.entries(reponses).filter(([, v]) => v !== ''))
                const ok = await onEnregistrer(gardees, valeur)
                setEnCours(false)
                if (ok) setEdition(false)
              }}
              className="text-xs font-medium bg-primary-500 text-white rounded-lg px-3 py-1.5 hover:bg-primary-600 transition disabled:opacity-50">
              {enCours ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button onClick={() => setEdition(false)} className="text-xs text-gray-500 hover:underline">Annuler</button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Une valeur saisie dans un score (VS, EVA…) ──────────────────────────────

function ChampNombre({ item, valeur, onChange }: { item: ItemScore; valeur: string; onChange: (v: string) => void }) {
  const n = item.nombre!
  const hors = valeur.trim() !== '' && nombreSaisi(item, valeur) == null
  return (
    <label className="flex items-center gap-2 text-sm text-gray-700">
      <span className="flex-1">{item.label}</span>
      <input type="text" inputMode="decimal" value={valeur} onChange={(e) => onChange(e.target.value)}
        placeholder={`${n.min}–${n.max}`}
        className={`w-20 border rounded-md px-2 py-1 text-sm bg-white text-right ${hors ? 'border-red-300' : 'border-gray-200'}`} />
      <span className="w-12 text-[11px] text-gray-400">{n.unite ?? ''}</span>
    </label>
  )
}

// ── Le schéma des 28 articulations (DAS28) ──────────────────────────────────
//
// Une ligne par articulation, droite puis gauche ; pour chaque côté, une case
// « douloureuse » et une case « gonflée ». Le décompte se fait tout seul.

function SchemaArticulaire({ items, reponses, onBasculer }: {
  items: ItemScore[]; reponses: ReponsesScore; onBasculer: (cle: string, articulation: string) => void
}) {
  const colonnes = items.map((it) => ({ it, cochees: articulationsCochees(reponses[it.cle]) }))
  const court = (it: ItemScore) => (it.articulations === 'douloureuses' ? 'Doul.' : 'Gonfl.')
  return (
    <div>
      <p className="text-[11px] text-gray-500 mb-1">
        {colonnes.map(({ it, cochees }) => `${it.label} : ${cochees.length}`).join(' · ')}
      </p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] text-gray-400">
            <th className="text-left font-normal" />
            <th className="font-normal" colSpan={colonnes.length}>Droite</th>
            <th className="font-normal" colSpan={colonnes.length}>Gauche</th>
          </tr>
          <tr className="text-[10px] text-gray-400">
            <th />
            {['d', 'g'].flatMap((c) => colonnes.map(({ it }) => <th key={`${c}${it.cle}`} className="font-normal">{court(it)}</th>))}
          </tr>
        </thead>
        <tbody>
          {ARTICULATIONS_28.map((a) => (
            <tr key={a.cle}>
              <td className="text-gray-700 py-0.5">{a.label}</td>
              {['d', 'g'].flatMap((c) => colonnes.map(({ it, cochees }) => {
                const cle = `${a.cle}_${c}`
                const on = cochees.includes(cle)
                return (
                  <td key={`${cle}${it.cle}`} className="text-center py-0.5">
                    <button type="button" aria-pressed={on} aria-label={`${a.label} ${c === 'd' ? 'droite' : 'gauche'} ${it.articulations === 'douloureuses' ? 'douloureuse' : 'gonflée'}`}
                      onClick={() => onBasculer(it.cle, cle)}
                      className={`h-5 w-5 rounded border transition ${on ? (it.articulations === 'douloureuses' ? 'bg-amber-400 border-amber-400' : 'bg-primary-500 border-primary-500') : 'bg-white border-gray-300 hover:border-gray-400'}`} />
                  </td>
                )
              }))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Les étapes d'un suivi ancré (grossesse) ─────────────────────────────────
//
// Ce qui compte aujourd'hui : les étapes en retard, celles dont la fenêtre
// est ouverte, et LA prochaine — pas les six d'un coup. Le reste est replié.

function Etapes({ nom, etats, aujourdhui, onNoter }: {
  nom: string
  etats: ReturnType<typeof etatJalons>
  aujourdhui: string
  onNoter: (echeance: string, jour: string, sansObjet: boolean) => Promise<boolean>
}) {
  const [tout, setTout] = useState(false)
  const [datant, setDatant] = useState<string | null>(null)
  const [jour, setJour] = useState(aujourdhui)
  const prochaine = etats.find((e) => e.statut === 'a_venir')
  const utiles = etats.filter((e) => e.statut === 'en_retard' || e.statut === 'maintenant' || e === prochaine)
  const visibles = tout ? etats : utiles
  const caches = etats.length - utiles.length
  const pastille = { en_retard: 'bg-red-500', maintenant: 'bg-amber-400', a_venir: 'bg-gray-300', fait: 'bg-green-500' } as const

  return (
    <div className="border-t border-gray-100 pt-3">
      <p className="text-[11px] font-medium text-gray-400 mb-1.5">À faire — {nom}</p>
      <ul className="space-y-1">
        {visibles.map((e) => (
          <li key={e.jalon.cle} className="flex items-start gap-2 text-sm">
            <span className={`h-2 w-2 rounded-full shrink-0 mt-1.5 ${pastille[e.statut]}`} />
            <span className="flex-1 min-w-0">
              <span className="font-medium text-gray-800">{e.jalon.label}</span>{' '}
              <span className={`text-[11px] ${e.statut === 'en_retard' ? 'text-red-600' : 'text-gray-500'}`}>
                {phraseJalon(e, formatDateShort)}
              </span>
              {e.jalon.aide && e.statut !== 'fait' && <span className="block text-[10px] text-gray-400">{e.jalon.aide}</span>}
            </span>
            {e.statut !== 'fait' && e.statut !== 'a_venir' && (
              <span className="shrink-0">
                {datant === e.jalon.cle ? (
                  <span className="inline-flex items-center gap-1">
                    <input type="date" value={jour} max={aujourdhui} onChange={(ev) => setJour(ev.target.value || aujourdhui)}
                      className="border border-gray-200 rounded px-1 py-0.5 text-[11px]" />
                    <button onClick={async () => { if (await onNoter(e.jalon.cle, jour, false)) setDatant(null) }}
                      className="text-[11px] font-medium text-white bg-primary-500 rounded px-2 py-0.5">OK</button>
                    <button onClick={() => setDatant(null)} className="text-[11px] text-gray-400">Annuler</button>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <button onClick={() => { setJour(aujourdhui); setDatant(e.jalon.cle) }}
                      className="text-[11px] text-primary-600 hover:underline">Fait</button>
                    <button onClick={() => onNoter(e.jalon.cle, aujourdhui, true)}
                      className="text-[11px] text-gray-400 hover:underline">Sans objet</button>
                  </span>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {caches > 0 && (
        <button onClick={() => setTout(!tout)} className="mt-1.5 text-[11px] text-gray-500 hover:underline">
          {tout ? 'Masquer' : `Voir les ${etats.length} étapes`}
        </button>
      )}
    </div>
  )
}

// ── À faire ─────────────────────────────────────────────────────────────────

function AFaire({ nom, etats, aujourdhui, onFait, onSaisir, onCalculer, onDesactiver }: {
  nom: string
  etats: ReturnType<typeof etatEcheances>
  aujourdhui: string
  onFait: (echeance: string, jour: string) => Promise<boolean>
  onSaisir: () => void
  onCalculer: (score: string) => void
  onDesactiver: () => void
}) {
  const [voirAJour, setVoirAJour] = useState(false)
  const [datant, setDatant] = useState<string | null>(null)
  const [jour, setJour] = useState(aujourdhui)
  const aFaire = etats.filter((e) => e.statut !== 'a_jour')
  const aJour = etats.filter((e) => e.statut === 'a_jour')
  const pastille = { en_retard: 'bg-red-500', jamais: 'bg-gray-300', bientot: 'bg-amber-400', a_jour: 'bg-green-500' } as const
  const visibles = voirAJour ? etats : aFaire

  return (
    <div className="border-t border-gray-100 pt-3">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="text-[11px] font-medium text-gray-400">À faire — {nom}</p>
        <button onClick={onDesactiver} className="text-[11px] text-gray-400 hover:underline">Désactiver</button>
      </div>
      {aFaire.length === 0 && !voirAJour && (
        <p className="text-sm text-green-700 flex items-center gap-1"><Check className="h-4 w-4" /> Tout est à jour.</p>
      )}
      <ul className="space-y-1">
        {visibles.map((e) => (
          <li key={e.echeance.cle} className="flex items-start gap-2 text-sm">
            <span className={`h-2 w-2 rounded-full shrink-0 mt-1.5 ${pastille[e.statut]}`} />
            {/* La date passe à la ligne sur un téléphone plutôt que d'être
                coupée : « En retard depuis le… » ne dit pas depuis quand. */}
            <span className="flex-1 min-w-0">
              <span className="font-medium text-gray-800">{e.echeance.label}</span>{' '}
              <span className={`text-[11px] ${e.statut === 'en_retard' ? 'text-red-600' : 'text-gray-500'}`}>
                {phraseEcheance(e, formatDateShort)}
              </span>
            </span>
            <span className="shrink-0">
              {e.echeance.source === 'score' && e.echeance.score ? (
                <button onClick={() => onCalculer(e.echeance.score!)} className="text-[11px] text-primary-600 hover:underline">Calculer</button>
              ) : e.echeance.source === 'mesure' ? (
                <button onClick={onSaisir} className="text-[11px] text-primary-600 hover:underline">Saisir le résultat</button>
              ) : datant === e.echeance.cle ? (
                <span className="inline-flex items-center gap-1">
                  <input type="date" value={jour} max={aujourdhui} onChange={(ev) => setJour(ev.target.value || aujourdhui)}
                    className="border border-gray-200 rounded px-1 py-0.5 text-[11px]" />
                  <button onClick={async () => { if (await onFait(e.echeance.cle, jour)) setDatant(null) }}
                    className="text-[11px] font-medium text-white bg-primary-500 rounded px-2 py-0.5">OK</button>
                  <button onClick={() => setDatant(null)} className="text-[11px] text-gray-400">Annuler</button>
                </span>
              ) : (
                <button onClick={() => { setJour(aujourdhui); setDatant(e.echeance.cle) }}
                  className="text-[11px] text-primary-600 hover:underline">Fait</button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {aJour.length > 0 && (
        <button onClick={() => setVoirAJour(!voirAJour)} className="mt-1.5 text-[11px] text-gray-500 hover:underline">
          {voirAJour ? 'Masquer ce qui est à jour' : `${aJour.length} examen${aJour.length > 1 ? 's' : ''} à jour`}
        </button>
      )}
    </div>
  )
}
