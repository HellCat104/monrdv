'use client'

// La fenêtre qui demande POURQUOI, avant un geste sensible sur le dossier :
// retirer un document, supprimer une note, effacer une allergie ou un
// antécédent. Le motif part avec la modification et se lit ensuite dans
// « Historique des modifications ».
//
// Un motif tapé à la va-vite vaut mieux que pas de motif : quelques mots
// suffisent. Mais il est obligatoire — le bouton ne s'active pas sans lui.
import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { lireMotif, type ChoixMotif, type TypeMotif } from '@/lib/motifs-dossier'

export default function DemandeMotif({
  ouvert, titre, explication, choix, libelleAction, danger = false, onValider, onFermer,
}: {
  ouvert: boolean
  titre: string
  explication?: React.ReactNode
  choix: ChoixMotif[]
  libelleAction: string
  danger?: boolean
  /** Renvoie un message d'erreur à afficher, ou rien si c'est fait. */
  onValider: (motif: { motif: string; type: TypeMotif }) => Promise<string | void>
  onFermer: () => void
}) {
  const [type, setType] = useState<TypeMotif | null>(null)
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState('')
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    if (ouvert) { setType(choix.length === 1 ? choix[0].cle : null); setTexte(''); setErreur(''); setEnvoi(false) }
  }, [ouvert, choix])

  async function valider() {
    const r = lireMotif(choix, type, texte)
    if (!r.ok) { setErreur(r.erreur); return }
    setEnvoi(true); setErreur('')
    try {
      const refus = await onValider(r.motif)
      if (refus) setErreur(refus)
    } catch {
      setErreur('L’opération a échoué. Réessayez.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <Dialog open={ouvert} onOpenChange={(o) => { if (!o && !envoi) onFermer() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{titre}</DialogTitle></DialogHeader>
        {explication && <div className="text-sm text-gray-600">{explication}</div>}

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-gray-700 mb-1">Raison</legend>
          {choix.map((c) => (
            <label key={c.cle} className={`flex items-start gap-2 rounded-lg border px-3 py-2 cursor-pointer text-sm ${type === c.cle ? 'border-primary-400 bg-primary-50' : 'border-gray-200 hover:bg-gray-50'}`}>
              <input type="radio" name="type-motif" className="mt-1" checked={type === c.cle} onChange={() => setType(c.cle)} />
              <span>
                <span className="font-medium text-gray-900">{c.libelle}</span>
                <span className="block text-xs text-gray-500">{c.aide}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <label className="block text-xs font-medium text-gray-700">
          Motif (obligatoire)
          <textarea
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Quelques mots suffisent."
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-normal"
          />
        </label>
        <p className="text-[11px] text-gray-400">Le motif, votre nom et l’heure sont conservés dans l’historique du dossier.</p>
        {erreur && <p className="text-sm text-red-600">{erreur}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={onFermer} disabled={envoi}>Annuler</Button>
          <Button onClick={valider} disabled={envoi || !type || texte.trim().length < 3}
            className={danger ? 'bg-red-500 hover:bg-red-600' : undefined}>
            {envoi ? '…' : libelleAction}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
