# Branche Dermatologie — plan de mise en œuvre

Fichier de suivi du chantier « module Dermatologie complet ». Mis à jour à la fin de chaque phase.

| Phase | Objet | État |
|---|---|---|
| 0 | Audit complet (lecture seule) | Terminée et validée le 7 déc. 2026 |
| 0 bis | Socle de sécurité préalable (toutes spécialités) | **Développée le 7 déc. 2026 — migration v110 à lancer, en attente de validation** |
| 1 | Structure, ouverture de la branche, navigation, tableau de bord | — |
| 2 | Dossier patient dermatologique | — |
| 3 | Consultation dermatologique | — |
| 4 | Cartographie corporelle et photographies | — |
| 5 | Pathologies, scores validés, prescription | — |
| 6 | Actes, protocoles et séances | — |
| 7 | Biopsies et examens | — |
| 8 | Stocks et finances | — |
| 9 | Secrétariat et automatisations | — |
| 10 | Tests globaux, journée simulée | — |

---

## Phase 0 — Audit (7 déc. 2026)

Méthode : six audits en lecture seule menés en parallèle (architecture et branches ; dossier et
consultation ; ordonnances et examens ; facturation, stock et secrétariat ; base de données et
sécurité ; parcours patient). Aucun fichier modifié. Limites : pas de base accessible (état réel
des migrations en production non vérifiable), aucun test exécuté pendant l'audit.

### A. Architecture actuelle

- Next.js 14 (App Router) + Supabase (Postgres, Auth, Storage), Tailwind + composants maison
  `components/ui`, icônes lucide. Base à Dublin ; déploiement Vercel (migration vers des serveurs
  marocains prévue mi-décembre 2026).
- Un médecin = un cabinet (`doctor_id`). Pas de multi-praticiens. Secrétaires dans
  `cabinet_staff`, accès par routes serveur (`getStaffContext`) + permissions fines, coupées par
  le mode confidentiel ; aucune politique RLS ne leur ouvre les données cliniques.
- Tronc (forfait Agenda) + branches (forfait Cabinet complet) : généraliste (chemin par défaut),
  pédiatre (défaut + croissance/vaccins), dentiste, gastro. Psychiatrie : code présent mais
  inatteignable.
- **Une branche = des tests de spécialité par regex répétés dans ~40 fichiers**, sans registre.
  « Dermatologue » existe comme libellé (`SPECIALITES_LIST`) mais n'est capté par aucun détecteur.
- **Un dermatologue ne peut pas avoir le Cabinet complet aujourd'hui** : la fonction SQL
  `branche_developpee` (v83) et `lib/plan.ts` ne reconnaissent que 4 branches ; le déclencheur v78
  repasse tout autre médecin en Agenda sans le dire.

### B. Réutilisable (ne pas reconstruire)

| Besoin dermato | Existant à réutiliser |
|---|---|
| Consultation structurée | `ConsultationStructuree` (rubriques + trames en paramètres), table `consultations` (v81) figée à la validation |
| Compte rendu imprimable | `DocumentGastro` + `lib/document-entete.ts` (déjà utilisé par 3 branches) |
| Pathologies chroniques | `patient_pathologies` (v82) + `SynthesePathologie` |
| Ordonnances | moteur versionné v107 (empreinte, corrections motivées), favoris, lignes récentes, `prescription_templates` + écran `/modeles` |
| Biopsies / anapath | table `resultats` (v81, type `anatomopathologie`) + catégorie document `anatomopathologie` |
| Rappels de suivi | `recalls` (statuts, `source_type`) |
| Photos / documents | `patient_documents` + dépôt privé ; quota, export, effacement, retrait motivé (v108), journal déjà branchés |
| Comparaison avant/après | `VisionneuseCliches` et `ImagerieDentaire` (comparaison côte à côte) — à généraliser |
| Traçabilité | journal médical v106 (déclencheur commun, inaltérable) + écran Historique ; `audit_logs` pour les lectures |
| Consentements | famille `consentement` de `lib/certificats.ts` |
| Protocoles multi-séances payés | devis : `quotes` / `quote_items.session_no` / `quote_payments` (versements partiels réels) / échéancier |
| Facturation | numérotation sans trou F-/AV-, factures immuables, avoirs, caisse secrétaire, comptabilité de caisse (devis accepté ≠ recette) |
| Catalogue d'actes et motifs | `consultation_types` (prix, code, `rdv`, `acte`, couleur) |
| Feuilles de soins | CNSS, CNOPS, FAR déjà reproduites (gabarits « médecin » choisis automatiquement hors dentiste) |
| Stock | `stock_articles` / `stock_mouvements` / `stock_mouvement()` ; consommation à la clôture mémorisée par motif (v99) |
| Secrétariat | agenda, salle d'attente, sans-RDV, urgences, postes, messages sur le RDV, permissions |
| Garde serveur de branche | patron `requireDentiste()` / `patientDuCabinet()` |

### C. À développer

- Ouverture de la branche (détecteur, `branche_developpee` SQL + TS, Sidebar, aiguillage consultation, dossier).
- Rubriques et trames de consultation dermato ; colonnes `examen_cutane`, `scores`.
- **Cartographie corporelle** : inexistante (aucun schéma de corps). Modèle « lésion » suivie dans le temps : inexistant.
- **Photos médicales sécurisées** : dépôt dédié privé, écriture par le serveur seulement, suppression des métadonnées (GPS), miniatures, consentement tracé, marquage « sensible », masquage au portail patient.
- Scores validés (PASI, BSA, DLQI, SCORAD…) : inexistants.
- **Base de médicaments : inexistante** (ordonnance en texte libre). **CIM-10 : inexistante.**
- Suivi des biopsies : étapes prélevé/envoyé, laboratoire anapath, lecture horodatée par le serveur et attribuée, décision, verrou, alerte de retard ; écran de suivi aujourd'hui réservé à la gastro.
- Registre d'actes non dentaire (`actes_patient` est verrouillé au dentiste), coût et produits par acte.
- Stock : lots, traçabilité par acte/patient (aujourd'hui refusés par choix en v88), stock négatif aujourd'hui permis par choix.
- Finances : facturé vs encaissé par période, impayés sur devis, rentabilité par acte.
- Motifs de RDV dermato (consultation, contrôle, dépistage grains de beauté, acte, séance laser…).

### D. Modifications de base envisagées (à confirmer phase par phase)

- Migration : `branche_developpee` + dermato (avec `lib/plan.ts`, ensemble).
- `consultations` : `examen_cutane`, `scores jsonb`.
- Nouvelles tables : `lesions_cutanees`, `lesion_observations` (journal, v43, RLS médecin, GRANT, effacement, export).
- `patient_documents` : `lesion_id`, `zone`, `miniature_path`, `consenti_le`, `sensible`, `visible_patient` ; catégorie `photo_clinique`.
- `resultats` : prélevé/envoyé, laboratoire, `examine_par` (déclencheur), décision, verrou, transitions.
- `recalls.source_type` élargi ; `cabinet_laboratoires.type`.
- `actes_patient` ouvert aux non-dentistes (localisation libre) ; `acte_consommables` ; éventuellement `stock_lots`.
- Référentiels datés et sourcés : médicaments, CIM-10 (si validés).
- Pour chaque nouvelle table : GRANT, RLS médecin (4 règles), déclencheur v43, journal v106, listes d'effacement et d'export, `notify pgrst`, compatibilité fusion v103 (pas de UNIQUE(patient_id)).

### E. Risques de régression et failles existantes

Failles **déjà présentes**, aggravées par des photos de peau :
1. Tout document déposé au dossier est montré et téléchargeable par le patient, sans réglage.
2. Une fiche saisie au cabinet est rattachée d'office au compte patient vérifié qui porte le même e-mail (e-mail familial partagé → dossier visible par un proche).
3. Les fichiers du dépôt peuvent être effacés/remplacés depuis le navigateur du médecin sans trace (le « jamais effacé » v108 ne couvre que la ligne).
4. Règles RLS v43 : la condition d'appartenance du patient est toujours vraie (colonne non préfixée) ; seul le déclencheur protège — et il manque sur la plupart des tables cliniques récentes (consultations, resultats, patient_pathologies, devis…).
5. Le rappel de suivi envoie son motif libre par e-mail (« surveillance mélanome » partirait chez le patient).
6. Quota de stockage contournable (taille déclarée par le navigateur).
7. Une consultation validée peut être supprimée (verrou en modification seulement).

Risques de régression :
- Chemin « par défaut » partagé généraliste/pédiatre ; ordres de ternaires (une seule branche par médecin multi-spécialités, Sidebar à branche unique).
- Double liste regex TS/SQL ; contraintes fermées (`categorie`, `source_type`) ; listes manuelles (journal, effacement).
- Tronc partagé : numérotation des factures, trois lecteurs des recettes, `stock_mouvement()`.
- Fuites existantes à ne pas propager : certificats dentaires visibles par tous ; catégories de modèles gastro ; routes ortho/perio/labo/devis gardées par le forfait, pas la spécialité.
- Fichiers à forte collision : `PatientDossier.tsx` (2 253 l.), `ConsultationClient.tsx` (1 620 l.).
- Chargements non bornés du dossier (toutes les photos signées d'un coup).

### F. Plan proposé

Voir le tableau en tête ; détail dans le compte rendu de la phase 0. Ajout proposé : **phase 0 bis
(socle de sécurité)** avant toute photo — corrige les failles 1 à 7 ci-dessus pour toutes les
spécialités.

### G. Questions en attente d'arbitrage

Voir le compte rendu de la phase 0 (7 déc. 2026).

---

## Phase 0 bis — Socle de sécurité (7 déc. 2026)

Corrige pour **toutes les spécialités** les failles 1, 2, 3, 4, 5 et 7 du § E. La faille 6
(quota contournable) reste à traiter : elle ne touche pas la confidentialité.

| Faille | Correction | Où |
|---|---|---|
| 1. Documents montrés d’office au patient | Nouvelle colonne `visible_patient` : documents existants restés visibles, nouveaux réservés au cabinet. Bouton « Patient / Cabinet » sur chaque document (dossier et fiche patient). Espace patient et lien de téléchargement filtrés. | v110 §1, `PartageDocument.tsx`, `lireDocumentsPartages`, `mon-dossier`, `api/patient/document/[id]` |
| 2. Rattachement d’une fiche cabinet au compte d’un proche | Colonne `cree_en_ligne` (rattrapage : fiche + RDV en ligne créés à 2 min près). Seules ces fiches se rattachent d’elles-mêmes ; les autres par la fusion. | v110 §2, `patient/(protected)/layout.tsx`, `api/appointments` |
| 3. Fichiers effaçables / remplaçables depuis le navigateur | 3 règles restrictives sur le dépôt `patient-documents` : pas de remplacement ; effacement des seuls orphelins ; dépôt seulement chez un patient à soi. | v110 §3 |
| 4. Règles v43 toujours vraies ; garde-fou absent de 14 tables | Règles réécrites avec colonnes préfixées ; déclencheur v43 posé sur consultations, endoscopies, resultats, patient_pathologies, dental_charts, perio_charts, ortho_treatments, lab_works, care_sheets, quotes, quote_payments, session_packages, session_package_uses, vaccinations. | v110 §4 |
| 5. Motif du rappel envoyé par e-mail | Motif retiré de l’e-mail de rappel de suivi. | `lib/email.ts`, `api/cron/reminders` |
| 7. Consultation validée supprimable | Déclencheur avant suppression sur consultations et endoscopies validées ; mêmes portes que v108 (cabinet ou fiche supprimés, effacement loi 09-08). | v110 §5 |

### Décisions

- Documents existants : **restés visibles** du patient (aucun retrait silencieux). Le médecin peut les passer en « Cabinet » un par un.
- Sans la v110, l’espace patient montre ce qu’il montrait ; le rattachement automatique, lui, s’arrête (on préfère un espace vide quelques heures à un dossier ouvert à un proche).
- L’export « droit d’accès » du patient continue de lister tous ses documents (loi 09-08).
- Écartées du déclencheur v43 : journal_medical (écrit par la base), whatsapp_conversations (patient facultatif), waitlist_entries (pas de patient).

### Tests

- 158 tests unitaires (dont 4 nouveaux sur la lecture des documents partagés) : tous réussis.
- Vérification des types et compilation complète : réussies.
- Migration rejouée deux fois (idempotence) sur une base PostgreSQL **jetable en mémoire** (PGlite), données fictives : 38 vérifications réussies, dont 3 témoins prouvant les failles AVANT la migration.
- Non vérifié : écrans dans le navigateur (pas de base en local), comportement réel du service de stockage Supabase (les règles ont été testées sur une table équivalente).

---

## Décisions architecturales

_(aucune encore — en attente de validation de la phase 0)_

## Tests effectués

- Phase 0 : aucun (audit en lecture seule).
- Phase 0 bis : voir sa section.

## Problèmes connus

Voir E.

## Tâches restantes

- Phase 0 bis : lancer la v110 (après le contrôle en tête du fichier), valider, puis mise en ligne.
- Faille 6 (quota) à planifier.
- Phases 1 à 10 ; questions G en attente.
