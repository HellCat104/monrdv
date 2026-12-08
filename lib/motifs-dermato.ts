// LE CATALOGUE DERMATOLOGIQUE PRÊT À POSER — les motifs de rendez-vous d'un
// cabinet de dermatologie, chacun dans sa couleur.
//
// Un dermatologue qui s'installe commence avec une liste de motifs VIDE (ou,
// pour un compte qui a changé de spécialité, avec ceux de l'ancienne). Comme
// pour le catalogue dentaire (lib/motifs-dentaires.ts), on lui propose une
// liste COURTE, posée d'un clic depuis les Paramètres, qu'il modifie ensuite
// librement : renommer, supprimer, basculer « En ligne » / « Cabinet ».
//
// Ce sont des TYPES DE RENDEZ-VOUS, pas des actes ni des diagnostics : aucune
// cotation, aucun tarif (les honoraires sont libres), aucune indication
// médicale. Le détail (« biopsie du dos ») s'écrit en remarque sur le
// rendez-vous, et les actes faits se notent dans les actes du patient.
//
// En ligne : seuls les motifs qu'un patient sait choisir seul (une première
// consultation, un suivi, un dépistage). Une séance de laser ou une petite
// chirurgie se fixe au cabinet, après une consultation.
import type { FamilleMotifs } from './motifs-dentaires'

export const MOTIFS_DERMATO: FamilleMotifs[] = [
  { nom: 'Première consultation', couleur: 'ardoise',
    motifs: [{ nom: 'Première consultation', minutes: 30, enLigne: true }] },
  { nom: 'Consultation de suivi', couleur: 'indigo',
    motifs: [{ nom: 'Consultation de suivi', minutes: 20, enLigne: true }] },
  { nom: 'Dépistage des grains de beauté', couleur: 'turquoise',
    motifs: [{ nom: 'Dépistage des grains de beauté', minutes: 30, enLigne: true }] },
  { nom: 'Résultats d’examens', couleur: 'citron',
    motifs: [{ nom: 'Résultats d’examens', minutes: 15, enLigne: false }] },
  { nom: 'Petite chirurgie (biopsie, exérèse)', couleur: 'rose',
    motifs: [{ nom: 'Petite chirurgie (biopsie, exérèse)', minutes: 45, enLigne: false }] },
  { nom: 'Séance de laser', couleur: 'violet',
    motifs: [{ nom: 'Séance de laser', minutes: 30, enLigne: false }] },
  { nom: 'Acte technique (cryothérapie, peeling…)', couleur: 'menthe',
    motifs: [{ nom: 'Acte technique (cryothérapie, peeling…)', minutes: 30, enLigne: false }] },
  { nom: 'Consultation esthétique', couleur: 'fuchsia',
    motifs: [{ nom: 'Consultation esthétique', minutes: 30, enLigne: true }] },
]

export const NOMBRE_MOTIFS_DERMATO = MOTIFS_DERMATO.reduce((n, f) => n + f.motifs.length, 0)
