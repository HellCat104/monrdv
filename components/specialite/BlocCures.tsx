'use client'

// LES CURES DE CHIMIOTHÉRAPIE (oncologie, chantier du 14 déc. 2026, phase 10).
//
// Sur la carte : où en est le patient (« mFOLFOX6 · cure 3 sur 12 le 01/12 ·
// prochaine prévue le 15/12 ») et les doses de la dernière cure. Un bouton
// « Préparer la cure 4 » ouvre le calcul : protocole, poids, taille,
// créatinine du dossier ; doses calculées ligne par ligne, modifiables ; bilan
// pré-cure signalé en rouge. Rien ne s'enregistre sans la case « J'ai vérifié »
// et le bouton « Valider et signer ». Une cure signée ne se modifie pas : elle
// s'annule et on en prépare une autre.
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus, X, Printer } from 'lucide-react'
import { formatDateShort } from '@/lib/utils'
import { serie, jourDe, type FaitSuivi, type Mesure } from '@/lib/specialites'
import { curesSignees, resumeCures, type DonneesCure } from '@/lib/specialite-onco'
import {
  PROTOCOLES, AUTRE_PROTOCOLE, LIBELLE_UNITE, calculerCure, ligneDose, sexeFeminin,
  type LigneCure, type UniteDose,
} from '@/lib/onco-doses'

const REDUCTIONS = [0, 10, 20, 25, 30, 50]

function dernier(mesures: Mesure[], cle: string): { valeur: number; jour: string } | null {
  const s = serie(mesures, cle)
  const d = s[s.length - 1]
  return d ? { valeur: d.valeur, jour: d.jour } : null
}

const nombre = (s: string): number | null => {
  const v = parseFloat(s.replace(',', '.'))
  return Number.isFinite(v) && v > 0 ? v : null
}
const fr = (v: number, dec = 2) => v.toLocaleString('fr-FR', { maximumFractionDigits: dec })

export default function BlocCures({
  faits, mesures, patient, patientId, aujourdhui, onSigner, onAnnuler,
}: {
  faits: FaitSuivi[]
  mesures: Mesure[]
  patient?: { age?: number | null; sexe?: string | null }
  patientId: string
  aujourdhui: string
  /** Enregistre la cure (et, s'ils ont changé, poids, taille, créatinine du
   *  jour). Vrai si c'est fait. */
  onSigner: (donnees: DonneesCure, nouvellesMesures: Record<string, number>) => Promise<boolean>
  onAnnuler: (id: string) => Promise<void>
}) {
  const cures = curesSignees(faits)
  const [derniere] = cures
  const [ouvert, setOuvert] = useState(false)
  const [historique, setHistorique] = useState(false)
  const resume = resumeCures(faits, aujourdhui)

  const prochaineMeme = derniere ? derniere.donnees.numero + 1 : 1

  return (
    <div className="border-t border-gray-100 pt-3 space-y-1.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-gray-400">Chimiothérapie</p>
          {resume
            ? <p className={`text-sm ${/dépassée/.test(resume) ? 'text-red-700 font-medium' : 'text-gray-800'}`}>{resume}</p>
            : <p className="text-sm text-gray-400">Aucune cure enregistrée.</p>}
        </div>
        {!ouvert && (
          <button onClick={() => setOuvert(true)} className="text-xs text-primary-600 hover:underline shrink-0 flex items-center gap-0.5">
            <Plus className="h-3 w-3" /> {derniere ? `Préparer la cure ${prochaineMeme}` : 'Préparer une cure'}
          </button>
        )}
      </div>

      {derniere && !ouvert && (
        <div className="text-[11px] text-gray-600 space-y-0.5">
          {derniere.donnees.doses.map((d, i) => <p key={i}>{ligneDose(d)}</p>)}
          <p className="text-gray-400">
            Surface {derniere.donnees.surface != null ? `${fr(derniere.donnees.surface)} m²` : '—'}
            {derniere.donnees.poids != null && ` · ${fr(derniere.donnees.poids, 1)} kg`}
            {derniere.donnees.clairance != null && ` · clairance ${derniere.donnees.clairance} mL/min`}
            {' · '}signée le {formatDateShort(jourDe(derniere.created_at))}
          </p>
          <div className="flex flex-wrap gap-x-3 pt-0.5">
            <Link href={`/specialite/cure/${derniere.id}?back=/patients/${patientId}`}
              className="text-primary-600 hover:underline flex items-center gap-0.5"><Printer className="h-3 w-3" /> Prescription</Link>
            {cures.length > 1 && (
              <button onClick={() => setHistorique(!historique)} className="text-primary-600 hover:underline">
                {historique ? 'Masquer les cures précédentes' : `Voir les ${cures.length - 1} cure${cures.length > 2 ? 's' : ''} précédente${cures.length > 2 ? 's' : ''}`}
              </button>
            )}
            <button onClick={async () => {
              if (window.confirm(`Annuler la cure ${derniere.donnees.numero} du ${formatDateShort(derniere.donnees.date)} ? Elle restera visible comme annulée dans l’historique de la base, mais ne comptera plus.`)) await onAnnuler(derniere.id)
            }} className="text-gray-400 hover:underline">Annuler cette cure</button>
          </div>
          {historique && (
            <ul className="pt-1 space-y-0.5">
              {cures.slice(1).map((c) => (
                <li key={c.id} className="flex flex-wrap gap-x-2">
                  <span>{c.donnees.protocole} · cure {c.donnees.numero} le {formatDateShort(c.donnees.date)}</span>
                  <Link href={`/specialite/cure/${c.id}?back=/patients/${patientId}`} className="text-primary-600 hover:underline">Prescription</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {ouvert && (
        <FormulaireCure faits={faits} mesures={mesures} patient={patient} aujourdhui={aujourdhui}
          onFermer={() => setOuvert(false)}
          onSigner={async (d, m) => { const ok = await onSigner(d, m); if (ok) setOuvert(false); return ok }} />
      )}
    </div>
  )
}

function FormulaireCure({
  faits, mesures, patient, aujourdhui, onFermer, onSigner,
}: {
  faits: FaitSuivi[]
  mesures: Mesure[]
  patient?: { age?: number | null; sexe?: string | null }
  aujourdhui: string
  onFermer: () => void
  onSigner: (donnees: DonneesCure, nouvellesMesures: Record<string, number>) => Promise<boolean>
}) {
  const cures = curesSignees(faits)
  const [derniere] = cures
  const mPoids = dernier(mesures, 'weight')
  const mTaille = dernier(mesures, 'height')
  const mCreat = dernier(mesures, 'creatinine')
  const mPnn = dernier(mesures, 'pnn')
  const mPlaq = dernier(mesures, 'plaquettes')

  const depart = derniere ? PROTOCOLES.find((p) => p.cle === derniere.donnees.protocole_cle) : undefined
  const [cle, setCle] = useState<string>(derniere?.donnees.protocole_cle ?? '')
  const [nomLibre, setNomLibre] = useState(derniere && derniere.donnees.protocole_cle === AUTRE_PROTOCOLE ? derniere.donnees.protocole : '')
  const [lignes, setLignes] = useState<LigneCure[]>(() =>
    // La cure suivante reprend les lignes de la précédente, réductions
    // comprises : une dose réduite le reste jusqu'à décision contraire.
    derniere ? derniere.donnees.doses.map(({ doseMg: _d, manque: _m, ...l }) => l) : [])
  const [numero, setNumero] = useState(String(derniere ? derniere.donnees.numero + 1 : 1))
  const [prevues, setPrevues] = useState(String(derniere?.donnees.prevues ?? depart?.cures ?? ''))
  const [cycle, setCycle] = useState(String(derniere?.donnees.cycle ?? depart?.cycle ?? ''))
  const [date, setDate] = useState(aujourdhui)
  const [poids, setPoids] = useState(mPoids ? String(mPoids.valeur) : '')
  const [taille, setTaille] = useState(mTaille ? String(mTaille.valeur) : '')
  const [creat, setCreat] = useState(mCreat ? String(mCreat.valeur) : '')
  const [age, setAge] = useState(patient?.age != null ? String(patient.age) : '')
  const [sexe, setSexe] = useState<string>(sexeFeminin(patient?.sexe) == null ? '' : patient!.sexe!)
  const [verifie, setVerifie] = useState(false)
  const [enCours, setEnCours] = useState(false)

  const choisir = (nouvelle: string) => {
    setCle(nouvelle)
    setVerifie(false)
    const p = PROTOCOLES.find((x) => x.cle === nouvelle)
    // Changer de protocole = une nouvelle ligne de traitement : cure 1.
    const meme = derniere?.donnees.protocole_cle === nouvelle
    setNumero(String(meme ? derniere!.donnees.numero + 1 : 1))
    if (p) {
      setLignes(meme ? derniere!.donnees.doses.map(({ doseMg: _d, manque: _m, ...l }) => l) : p.lignes.map((l) => ({ ...l, reduction: 0 })))
      setCycle(String(p.cycle)); setPrevues(String(p.cures ?? ''))
    } else if (nouvelle === AUTRE_PROTOCOLE && !meme) {
      setLignes([{ molecule: '', dose: 0, unite: 'mg/m2', administration: '', jours: 'J1', reduction: 0 }])
    }
  }

  const memeProtocole = cures.filter((c) => c.donnees.protocole_cle === cle)
  const cure1 = memeProtocole.find((c) => c.donnees.numero === 1)
  const precedente = memeProtocole.find((c) => c.donnees.date <= date)
  const nfsLe = mPnn && mPlaq ? (mPnn.jour < mPlaq.jour ? mPnn.jour : mPlaq.jour) : null
  const vPoids = nombre(poids), vTaille = nombre(taille), vCreat = nombre(creat)

  const r = useMemo(() => calculerCure({
    lignes, poids: vPoids, taille: vTaille, age: nombre(age), sexe: sexe || null, creatinine: vCreat,
    // Une créatinine retapée à la main est celle du jour.
    creatinineLe: vCreat == null ? null : mCreat && vCreat === mCreat.valeur ? mCreat.jour : date,
    pnn: mPnn?.valeur ?? null, plaquettes: mPlaq?.valeur ?? null, nfsLe,
    date, cycle: nombre(cycle) ?? 0,
    poidsCure1: cure1?.donnees.poids ?? null,
    precedenteLe: precedente?.donnees.date ?? null,
  }), [lignes, vPoids, vTaille, age, sexe, vCreat, mCreat, mPnn, mPlaq, nfsLe, date, cycle, cure1, precedente])

  const nom = cle === AUTRE_PROTOCOLE ? nomLibre.trim() : PROTOCOLES.find((p) => p.cle === cle)?.nom ?? ''
  const manques = [
    !cle && 'choisir un protocole',
    cle === AUTRE_PROTOCOLE && !nomLibre.trim() && 'nommer le protocole',
    lignes.length === 0 && 'au moins une molécule',
    lignes.some((l) => !l.molecule.trim()) && 'nommer chaque molécule',
    r.doses.some((d) => d.doseMg == null) && 'compléter ce qui manque au calcul',
    !(nombre(numero)) && 'numéro de cure',
    !(nombre(cycle)) && 'durée du cycle',
  ].filter(Boolean) as string[]

  const modifier = (i: number, champ: Partial<LigneCure>) => {
    setVerifie(false)
    setLignes((ls) => ls.map((l, j) => (j === i ? { ...l, ...champ } : l)))
  }

  const signer = async () => {
    if (manques.length || !verifie) return
    setEnCours(true)
    const nouvelles: Record<string, number> = {}
    if (vPoids != null && (!mPoids || mPoids.valeur !== vPoids || mPoids.jour !== date)) nouvelles.weight = vPoids
    if (vTaille != null && (!mTaille || mTaille.valeur !== vTaille)) nouvelles.height = vTaille
    if (vCreat != null && (!mCreat || mCreat.valeur !== vCreat)) nouvelles.creatinine = vCreat
    const ok = await onSigner({
      protocole: nom, protocole_cle: cle, numero: nombre(numero)!, prevues: nombre(prevues), cycle: nombre(cycle)!,
      date, poids: vPoids, taille: vTaille, surface: r.surface, creatinine: vCreat, clairance: r.clairance,
      doses: r.doses, alertes: r.alertes, pnn: mPnn?.valeur ?? null, plaquettes: mPlaq?.valeur ?? null, nfs_le: nfsLe,
      verifie: true,
    }, nouvelles)
    setEnCours(false)
    if (!ok) setVerifie(false)
  }

  const champ = 'border border-gray-200 rounded-md px-2 py-1 text-sm bg-white'
  const dateDe = (m: { jour: string } | null) => m ? <span className="text-[10px] text-gray-400"> dossier : le {formatDateShort(m.jour)}</span> : null

  return (
    <div className="bg-gray-50 rounded-lg p-3 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-gray-700">Préparer une cure</p>
        <button onClick={onFermer} aria-label="Fermer" className="text-gray-400 hover:text-gray-600"><X className="h-4 w-4" /></button>
      </div>

      {/* Protocole */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
        <label className="col-span-2 text-[11px] text-gray-500">Protocole
          <select value={cle} onChange={(e) => choisir(e.target.value)} className={`${champ} w-full block`}>
            <option value="">Choisir…</option>
            {PROTOCOLES.map((p) => <option key={p.cle} value={p.cle}>{p.nom}</option>)}
            <option value={AUTRE_PROTOCOLE}>Autre protocole…</option>
          </select>
        </label>
        <label className="text-[11px] text-gray-500">Cure n°
          <input inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} className={`${champ} w-full block`} /></label>
        <label className="text-[11px] text-gray-500">sur (prévues)
          <input inputMode="numeric" value={prevues} onChange={(e) => setPrevues(e.target.value)} className={`${champ} w-full block`} /></label>
        <label className="text-[11px] text-gray-500">Cycle (jours)
          <input inputMode="numeric" value={cycle} onChange={(e) => setCycle(e.target.value)} className={`${champ} w-full block`} /></label>
      </div>
      {cle === AUTRE_PROTOCOLE && (
        <input placeholder="Nom du protocole" value={nomLibre} onChange={(e) => setNomLibre(e.target.value)} className={`${champ} w-full`} />
      )}

      {/* Paramètres du patient */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className="text-[11px] text-gray-500">Date de la cure
          <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setVerifie(false) }} className={`${champ} w-full block`} /></label>
        <label className="text-[11px] text-gray-500">Poids (kg){dateDe(mPoids)}
          <input inputMode="decimal" value={poids} onChange={(e) => { setPoids(e.target.value); setVerifie(false) }} className={`${champ} w-full block`} /></label>
        <label className="text-[11px] text-gray-500">Taille (cm){dateDe(mTaille)}
          <input inputMode="decimal" value={taille} onChange={(e) => { setTaille(e.target.value); setVerifie(false) }} className={`${champ} w-full block`} /></label>
        <label className="text-[11px] text-gray-500">Créatinine (mg/L){dateDe(mCreat)}
          <input inputMode="decimal" value={creat} onChange={(e) => { setCreat(e.target.value); setVerifie(false) }} className={`${champ} w-full block`} /></label>
        {patient?.age == null && (
          <label className="text-[11px] text-gray-500">Âge (ans)
            <input inputMode="numeric" value={age} onChange={(e) => { setAge(e.target.value); setVerifie(false) }} className={`${champ} w-full block`} /></label>
        )}
        {sexeFeminin(patient?.sexe) == null && (
          <label className="text-[11px] text-gray-500">Sexe
            <select value={sexe} onChange={(e) => { setSexe(e.target.value); setVerifie(false) }} className={`${champ} w-full block`}>
              <option value="">—</option><option value="F">Femme</option><option value="M">Homme</option>
            </select></label>
        )}
      </div>
      <p className="text-xs text-gray-700">
        Surface corporelle (Mosteller) : <span className="font-semibold">{r.surface != null ? `${fr(r.surface)} m²` : '—'}</span>
        {' · '}Clairance (Cockcroft-Gault) : <span className="font-semibold">{r.clairance != null ? `${r.clairance} mL/min` : '—'}</span>
      </p>

      {/* Les doses */}
      {lignes.length > 0 && (
        <div className="space-y-2">
          {lignes.map((l, i) => {
            const d = r.doses[i]
            return (
              <div key={i} className="bg-white border border-gray-100 rounded-md p-2 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input value={l.molecule} placeholder="Molécule" onChange={(e) => modifier(i, { molecule: e.target.value })}
                    className={`${champ} flex-1 min-w-[8rem] font-medium`} />
                  <span className="text-sm whitespace-nowrap">
                    {d?.doseMg != null
                      ? <span className="font-semibold text-gray-900">{d.doseMg.toLocaleString('fr-FR')} mg</span>
                      : <span className="text-red-700 text-xs">{d?.manque}</span>}
                  </span>
                  <button onClick={() => { setVerifie(false); setLignes((ls) => ls.filter((_, j) => j !== i)) }}
                    aria-label={`Retirer ${l.molecule || 'la ligne'}`} className="text-gray-300 hover:text-gray-500"><X className="h-3.5 w-3.5" /></button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                  <input inputMode="decimal" aria-label={`Dose de référence ${l.molecule}`} value={l.dose || ''}
                    onChange={(e) => modifier(i, { dose: nombre(e.target.value) ?? 0 })} className={`${champ} w-20`} />
                  <select aria-label={`Unité ${l.molecule}`} value={l.unite} onChange={(e) => modifier(i, { unite: e.target.value as UniteDose })} className={champ}>
                    {(Object.keys(LIBELLE_UNITE) as UniteDose[]).map((u) => <option key={u} value={u}>{LIBELLE_UNITE[u]}</option>)}
                  </select>
                  <select aria-label={`Réduction ${l.molecule}`} value={l.reduction} onChange={(e) => modifier(i, { reduction: Number(e.target.value) })}
                    className={`${champ} ${l.reduction > 0 ? 'text-amber-700 font-medium' : ''}`}>
                    {REDUCTIONS.map((p) => <option key={p} value={p}>{p === 0 ? 'Pleine dose' : `Réduite de ${p} %`}</option>)}
                  </select>
                  <input value={l.administration} placeholder="Administration" onChange={(e) => modifier(i, { administration: e.target.value })} className={`${champ} w-36`} />
                  <input value={l.jours} placeholder="Jours" onChange={(e) => modifier(i, { jours: e.target.value })} className={`${champ} w-24`} />
                </div>
                {l.note && <p className="text-[11px] text-amber-700">{l.note}</p>}
              </div>
            )
          })}
        </div>
      )}
      {cle && (
        <button onClick={() => { setVerifie(false); setLignes((ls) => [...ls, { molecule: '', dose: 0, unite: 'mg/m2', administration: '', jours: 'J1', reduction: 0 }]) }}
          className="text-xs text-primary-600 hover:underline flex items-center gap-0.5"><Plus className="h-3 w-3" /> Ajouter une molécule</button>
      )}

      {/* Bilan pré-cure */}
      <div className="text-xs space-y-0.5">
        <p className="text-gray-700">
          Bilan : PNN {mPnn ? `${mPnn.valeur.toLocaleString('fr-FR')}/mm³` : '—'}
          {' · '}plaquettes {mPlaq ? `${mPlaq.valeur.toLocaleString('fr-FR')}/mm³` : '—'}
          {nfsLe && <span className="text-gray-400"> (NFS du {formatDateShort(nfsLe)})</span>}
        </p>
        {r.alertes.map((a) => <p key={a} className="text-red-700 font-medium">{a}</p>)}
        {r.alertes.length === 0 && cle && <p className="text-green-700">Rien à signaler dans le bilan pré-cure.</p>}
      </div>

      <p className="text-[10px] text-gray-400">
        Doses de référence usuelles, à vérifier et à adapter : chacune se modifie ligne par ligne. La prescription engage le médecin qui la signe.
      </p>
      <label className="flex items-start gap-2 text-xs text-gray-800">
        <input type="checkbox" checked={verifie} disabled={manques.length > 0} onChange={(e) => setVerifie(e.target.checked)} className="mt-0.5" />
        J’ai vérifié le protocole, chaque dose calculée et le bilan pré-cure.
      </label>
      {manques.length > 0 && <p className="text-[11px] text-gray-500">Pour signer : {manques.join(', ')}.</p>}
      <div className="flex gap-2">
        <button onClick={signer} disabled={!verifie || manques.length > 0 || enCours}
          className="bg-primary-600 text-white text-xs font-medium rounded-lg px-3 py-1.5 disabled:opacity-40">
          {enCours ? 'Enregistrement…' : 'Valider et signer la prescription'}
        </button>
        <button onClick={onFermer} className="text-xs text-gray-500 hover:underline">Annuler</button>
      </div>
    </div>
  )
}
