# Branche Dermatologie — plan de mise en œuvre

Fichier de suivi du chantier « module Dermatologie complet ». Mis à jour à la fin de chaque phase.

| Phase | Objet | État |
|---|---|---|
| 0 | Audit complet (lecture seule) | Terminée et validée le 7 déc. 2026 |
| 0 bis | Socle de sécurité préalable (toutes spécialités) | Terminée, v110 passée, en ligne le 7 déc. 2026 |
| 1 | Structure, ouverture de la branche, navigation, tableau de bord | Terminée, v111 passée, en ligne le 7 déc. 2026 (commit c3cb8cd) |
| 2 | Dossier patient dermatologique | Validée et mise en ligne le 8 déc. 2026 (v112 passée) |
| 3 | Consultation dermatologique | Validée et mise en ligne le 8 déc. 2026 (v113 passée) |
| 4 | Cartographie corporelle et photographies | Validée et mise en ligne le 8 déc. 2026 (v114 passée, commit 76ed56f) |
| 5 | Pathologies, scores validés, prescription | Validée et mise en ligne le 8 déc. 2026 (v115 donnée) |
| 6 | Actes, protocoles et séances | Validée et mise en ligne le 8 déc. 2026 (v116 passée) |
| 7 | Biopsies et examens | Validée et mise en ligne le 8 déc. 2026 (v117 passée) |
| 8 | Stocks et finances | Validée et mise en ligne le 8 déc. 2026 (v118 passée) |
| 9 | Secrétariat et automatisations | Validée et mise en ligne le 8 déc. 2026 (v119 passée) |
| 10 | Tests globaux, journée simulée | fait le 8 déc. 2026 — rapport ci-dessous ; v120 à passer |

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

## Phase 1 — Structure et navigation (7 déc. 2026)

| Élément | Réalisation | Où |
|---|---|---|
| Reconnaissance | `isDermatoDoctor` (« dermato » : Dermatologue, Dermatologie, Dermato-vénérologue). | `types/index.ts` |
| Cabinet complet | « dermato » ajouté aux branches développées, côté application ET côté base (le déclencheur v78 ne rétrograde plus le dermatologue). | `lib/plan.ts`, migration v111 |
| Plusieurs spécialités | Choisies dans Paramètres (existant : spécialité principale + supplémentaires). La dermatologie l’emporte sur les autres branches pour l’interface. | `Sidebar.tsx`, `lib/ordonnance.ts` |
| Navigation | Tableau de bord, Rendez-vous, Salle d’attente, Patients, Factures, Statistiques (communs) + **Mes modèles** et **Stock** ouverts au dermatologue. | `Sidebar.tsx` |
| Modèles d’ordonnance | Catégories dermatologiques (acné, eczéma, psoriasis, mycoses, urticaire, rosacée, phanères, pigmentation, après acte/biopsie, courantes) ; sélecteur de modèles dans l’ordonnance. Aucune posologie livrée. | `lib/dermato.ts` |
| Stock | Catégories dermatologiques (injectables, consommables d’actes, biopsie et petite chirurgie, pansements, dermocosmétique…). Lots : phase 8. | `lib/dermato.ts`, `lib/stock.ts` |
| Tableau de bord | Encart « Ma journée » : en attente, en consultation, à venir, terminées (rendez-vous du jour déjà chargés) ; raccourcis Nouveau patient, Nouveau rendez-vous, Salle d’attente, Dossiers, Ordonnances types, Stock, Statistiques. Alertes de stock affichées. Rappels de suivi, chiffres du mois, RDV du jour et de demain : existants. | `AccueilDermato.tsx`, `dashboard/page.tsx` |
| Raccourcis directs | `/patients?nouveau=1` et `/appointments?nouveau=1` ouvrent la fenêtre de création (ajout neutre pour les autres spécialités). | pages Patients, Rendez-vous |

### Décisions

- **Pas d’entrée de menu sans écran** : Photographies (phase 4), Actes et Protocoles (phase 6), Biopsies et examens (phase 7) apparaîtront avec leur écran. Consultations : parcours existant (salle d’attente → consultation, trame générale) jusqu’à la phase 3.
- Biopsies attendues, résultats non lus, séances à venir, impayés : ajoutés au tableau de bord dans leurs phases (7, 6, 8).
- Effet sur les autres branches : aucun, sauf un praticien qui cumulerait dermatologie ET gastro/dentaire — il passe à l’interface dermatologique (décision d’Asmaa).
- Aucun dermatologue n’est changé de forfait par la migration : l’administration ouvre le Cabinet complet au cas par cas.

### Tests

- 164 tests unitaires (dont 6 nouveaux : reconnaissance, branches, modèles, stock, compteurs) : tous réussis.
- Types et compilation complète : réussis.
- v111 rejouée deux fois sur base jetable : 10 cas conformes (dermato ouvert ; généraliste, pédiatre, dentiste, gastro inchangés ; cardiologue, chirurgien général refusés).
- Rendu de l’accueil vérifié dans le navigateur (ordinateur et téléphone 375 px, sans défilement horizontal) sur une page d’aperçu à données fictives, supprimée ensuite.
- Non vérifié : parcours connecté complet (pas de base en local).

## Phase 2 — Dossier patient dermatologique (7 déc. 2026)

Principe : le dossier existant (`PatientDossier`) reste le dossier ; la dermatologie y ajoute ce qui lui manque, derrière `isDermatoDoctor`. Rien de neuf n’est construit là où un mécanisme existe.

| Rubrique de la mission (B) | Réalisation | Où |
|---|---|---|
| 1. Identité, administratif | Existant (Infos patient). | — |
| 2. Antécédents médicaux, 5. Allergies, 6. Traitements en cours | Existants (fiche) ; repris dans la synthèse. Allergie : bandeau rouge existant. | — |
| 3. Antécédents dermatologiques | **Nouveau** : champ `antecedents_dermato` + **phototype** (Fitzpatrick I–VI) + **traitements déjà essayés** (réponse, effets indésirables), carte « Dermatologie » du formulaire. | v112, `PatientDossier`, `lib/dermato.ts` |
| 4. Antécédents familiaux | Champ existant (v80), jusqu’ici montré à la seule gastro : ouvert au dermatologue, exemple dermatologique. | `PatientDossier` |
| Synthèse | **Nouvelle carte « Synthèse dermatologique »** en tête de l’onglet Consultations : dernière visite, prochain RDV, dernière ordonnance, volumes ; phototype, antécédents, traitements ; ce qui n’est pas renseigné est nommé, avec « Compléter ». Aucune requête de plus. | `components/dermato/SyntheseDermato.tsx` |
| Pathologies | Fiche « Pathologies suivies » de la gastro **réutilisée** (statut, diagnostic, traitement, évolution ; journalisée) avec des exemples dermatologiques et sans compteur d’endoscopies. Le codage CIM-10 viendra en phase 5. | `SynthesePathologie` (props facultatives, gastro inchangée) |
| 7. Consultations, 8. Ordonnances, 15. Documents, 16. Paiements | Existants (onglets Consultations, Documents, Paiements). | — |
| Historique | **Chronologie** ouverte au dermatologue (notes, ordonnances, certificats, documents, rappels, consultations structurées). | `PatientDossier` |
| Chargement progressif | Historique des rendez-vous par tranches de 10 et chronologie par tranches de 30 (« Afficher plus »). Les photographies (phase 4) seront lues par pages, côté serveur. | `lib/dermato.ts` (`tranche`) |
| 9–14. Photos, cartographie, actes, biopsies, protocoles, séances | Pas d’onglet vide : ils arrivent avec leurs phases (4, 6, 7). | — |

Autour de la fiche (mécanismes existants étendus aux trois nouveaux champs) : motif demandé si on efface ou réécrit le phototype, les antécédents ou les traitements essayés ; journal des modifications (filtre « Antécédents ») ; fusion des doublons (reprise des champs vides) ; droit d’accès du patient (export, avec repli si la v112 n’est pas passée) ; effacement à la demande du patient (les trois champs sont vidés).

### Migration v112 (additive)

Trois colonnes facultatives sur `patients` (`phototype` 1–6 contrôlé, `antecedents_dermato`, `traitements_anterieurs`) ; déclencheur du journal rebranché sur `patients` avec la même liste + ces trois colonnes. Aucune donnée réécrite. Retour arrière documenté dans le fichier. Sans elle : la carte « Dermatologie » l’annonce, la fiche s’enregistre normalement sans ces champs.

### Tests

- 174 tests unitaires (dont 10 nouveaux : phototypes, synthèse — annulés, absents, jour même, ordonnances annulées ou remplacées, dossier vide —, tranches, motif à l’effacement, filtre du journal) : tous réussis.
- v106 puis v112 rejouées sur base jetable : 14 vérifications (idempotence, fiche intacte, phototype 0 et 7 refusés, journal qui trace les trois champs et pas le nom, allergies toujours tracées).
- Types et compilation complète : réussis.
- Rendu de la synthèse vérifié (ordinateur, téléphone 375 px, sans défilement horizontal) sur une page d’aperçu fictive, supprimée ensuite.
- Non vérifié : parcours connecté (création, modification, relecture d’une vraie fiche) — pas de base en local ; à faire sur le compte de test après la v112.

## Phase 3 — Consultation dermatologique (8 déc. 2026)

Principe : la consultation structurée **partagée** (`ConsultationStructuree`, table `consultations`) est réutilisée — brouillon, validation qui fige (v81), suppression d’une consultation validée refusée (v110), journal (v106), effacement 09-08, retour vers la consultation en cours. La dermatologie y apporte ses rubriques, la description des lésions, ses trames et des modèles personnels. Toutes les extensions du composant sont **facultatives** : l’écran du généraliste a été comparé avant/après sur l’aperçu existant — HTML identique au caractère près.

| Section de la mission (C) | Réalisation | Où |
|---|---|---|
| Motif | Type de visite (première / suivi), motif principal, secondaires, date ou ancienneté d’apparition, évolution, symptômes, facteurs déclenchants. | `RUBRIQUES_DERMATO` |
| Interrogatoire | Antécédents (dermatologiques, personnels, familiaux, phototype — **repris du dossier**), allergies, traitements actuels et antérieurs (repris), réponse aux traitements, effets indésirables. | `repriseDuDossierDermato` |
| Examen | **Lésions décrites une à une** : localisation, type, nombre, dimensions, couleur, forme, bordures, surface, répartition, symptômes associés, évolution, observation — listes de mots ou saisie libre, dupliquer, retirer ; + observations libres. | `ExamenLesions`, colonne `examen_cutane` (jsonb, liste contrôlée) |
| Diagnostic | Principal, secondaires, hypothèses, différentiel. Code CIM-10 : phase 5 (recherche par intitulé). | — |
| Conduite à tenir | Traitement, examens complémentaires, actes, recommandations, prochain contrôle ; **documents à établir** (ordonnance, demande d’examen, certificat, courrier) : la consultation est enregistrée en brouillon, puis on y revient. | `liensDocuments` |
| Modèles personnalisables | 8 trames livrées (acné, eczéma, psoriasis, chute de cheveux, grains de beauté, mycose, urticaire, pigmentation) : des questions, jamais des réponses (vérifié par test). **Mes modèles › Consultations** : créer, modifier, dupliquer, archiver ; « Personnaliser » une trame livrée — la version du médecin la remplace. | `consultation_modeles` (v113), `ModelesConsultation` |
| Compte rendu | **Composé automatiquement** à partir de la saisie : cinq blocs, lésions mises en phrases (sans accord deviné), rubriques vides absentes ; « brouillon — document non validé » jusqu’à la validation par le médecin. « Aperçu du compte rendu » enregistre d’abord et ramène à la consultation. | `compteRenduDermato`, `/dermato/consultation/cr/[id]` |

Accès : dossier patient (bloc « Consultations dermatologiques » : nouveau, liste, brouillons, cloche de suivi — bloc du généraliste réutilisé) ; écran « consultation en cours » (bouton vers la consultation structurée, la dermatologie l’emporte pour un médecin à plusieurs spécialités). Fiche de synthèse imprimable : phototype, antécédents dermatologiques, traitements essayés (seulement s’ils sont renseignés).

Correction au passage : en revenant d’une ordonnance (`?id=`), la consultation dermatologique retrouve son rendez-vous (sinon l’enregistrement suivant l’en détachait). Le même défaut existe en gastro et chez le généraliste (non corrigé : hors périmètre).

### Migration v113 (additive)

13 colonnes facultatives sur `consultations` (`type_visite` contrôlé, `examen_cutane` liste contrôlée, …) ; table `consultation_modeles` (GRANT, RLS médecin 4 règles, date de modification, cascade à la suppression du cabinet). Aucune donnée réécrite. Sans elle : l’écran l’annonce et enregistre les rubriques déjà connues ; l’onglet des modèles l’annonce.

### Tests

- 186 tests unitaires (dont 12 nouveaux : rubriques ↔ colonnes ↔ migration, cinq blocs ordonnés, repli sans v113, autres spécialités sans bloc, trames = questions, modèles du médecin — remplacement, filtrage de champs piégés —, lésions, phrases, compte rendu, reprise du dossier) : tous réussis.
- v113 rejouée deux fois sur base jetable : 23 vérifications (consultation existante intacte, type de visite et liste de lésions contrôlés, lésions figées après validation, verrou intact pour les autres spécialités, modèles isolés entre médecins, anonyme refusé, cascade).
- Types, compilation complète : réussis.
- Navigateur (aperçu fictif, supprimé) : trame personnelle à la place de la livrée, choix du type de visite, reprise du dossier, ajout de lésion, documents à établir, compte rendu, téléphone 375 px sans défilement horizontal, échec d’enregistrement annoncé sans rien perdre ; écran du généraliste identique avant/après.
- Non vérifié : parcours connecté (créer, valider, relire) — à faire sur le compte de test après la v113.

## Phase 4 — Cartographie corporelle et photographies (8 déc. 2026)

Principe : les photos sont des **documents du dossier** (table `patient_documents`, dépôt privé `patient-documents`) d’une catégorie nouvelle, « photo clinique ». Elles héritent donc de tout le socle existant : dépôt privé (v110), liens temporaires, retrait avec motif sans effacement (v108), journal (v106), fusion de fiches, effacement 09-08, quota. Rien n’a été reconstruit.

| Section de la mission | Réalisation | Où |
|---|---|---|
| D. Vues | Face, dos, visage, cuir chevelu, mains (dos et paume), pieds (dessus et plante), ongles (20) — 7 vues, schémas dessinés pour l’application. Côtés du patient respectés (sa droite à gauche de l’écran de face, l’inverse de dos), gros orteil toujours en dedans. | `lib/cartographie.ts`, `SchemaCorps` |
| D. Extensibilité | Une vue = une entrée du registre `VUES` (zones, repères, aide) ; la base n’impose qu’un format d’identifiant. Ajouter une vue ne demande ni migration ni changement d’écran (vérifié par test). | `VUES` |
| D. Lésions | Numéro (L1, L2… attribué par la base, jamais réutilisé), vue, zone, point exact, type, description, taille, date de découverte, consultation liée. Persistent d’une consultation à l’autre ; « Retirer du suivi » avec motif, « Reprendre ». Pas d’effacement. | table `lesions_cutanees` (v114), `CartographieDermato` |
| E. Dépôt | « Importer depuis l’ordinateur » (jusqu’à 12) ou « Prendre une photo » (appareil photo du téléphone). Image recompressée dans le navigateur (2560 px) : position GPS et informations de l’appareil effacées ; miniature 480 px pour la galerie. | `PhotosDermato` |
| E. Rattachements | Patient, consultation (celle du jour par défaut), lésion, zone ; légende, date de prise, mesure, repères (annotations) posés sur l’image. | colonnes v114 |
| E. Consentement | Aucune photo sans consentement actif — **règle tenue par la base**, pas seulement par l’écran. Oral ou écrit ; portée « suivi » ou « suivi + enseignement après anonymisation » ; formulaire à signer (modèle de certificat réservé aux dermatologues) et formulaire signé joint. Retrait avec motif : plus aucune nouvelle photo ; un consentement retiré ne se réactive pas. | table `consentements_photo`, `MODELES_DERMATO` |
| E. Affichage | Galerie chronologique groupée par jour, filtres par lésion et par zone ; zones intimes floutées jusqu’au clic ; visionneuse plein écran (flèches, Échap). | `PhotosDermato` |
| E. Comparaison | Deux photos côte à côte, la plus ancienne à gauche, intervalle affiché, repères affichables ; « Première et dernière photo » d’une lésion. Purement visuelle : **aucune mesure ni interprétation automatique**. | `Comparaison` |
| Sécurité | Dépôt privé, liens valables 5 à 10 minutes ; jamais visibles dans l’espace patient (contrainte en base) ; noms de fichiers sans nom du patient ; chaque création, modification, retrait au journal du dossier avec motif. Aucune conformité CNDP n’est revendiquée par l’application. | v114 |

Accès : dossier patient d’un dermatologue, onglets **Cartographie** et **Photos** (après Consultations) ; depuis une lésion, « n photos » ouvre la galerie filtrée et « Photographier » ouvre le dépôt pré-rempli ; dans la consultation dermatologique, un encart rappelle les lésions suivies et le nombre de photos.

Effets sur l’existant : les photos cliniques n’apparaissent ni dans l’onglet Documents, ni dans la chronologie, ni dans la fiche imprimable (elles ont leur onglet). Elles **restent dans l’export du dossier par le médecin** (.zip, fiche par fiche ou en masse) — à trancher. L’export des données du patient (droit d’accès) contient lésions, consentements et la liste des photos (sans les images) ; l’effacement 09-08 efface lésions, consentements, photos et miniatures.

### Migration v114 (additive)

Tables `lesions_cutanees` et `consentements_photo` (GRANT sans DELETE, RLS médecin, garde-fou v43, journal) ; 10 colonnes facultatives sur `patient_documents` ; catégorie « photo_clinique » ajoutée à la liste ; contraintes (repères ≤ 100, jamais partagée au patient) ; déclencheur de contrôle (consentement actif, lésion et consultation du même dossier, miniature dans le dossier du patient) ; contrôle d’appartenance des fichiers étendu aux miniatures. Aucune donnée réécrite. Requête de vérification et retour arrière en fin de fichier. Sans elle : les deux onglets l’annoncent, rien d’autre ne change.

### Tests

- 208 tests unitaires (dont 22 nouveaux : registre des vues, identifiants ↔ règle de la base, côtés, mains, pieds, ongles, extensibilité, zones intimes, points, lésions, tri et regroupement des photos, comparaison, intervalle, repères, noms de fichiers, consentement, modèle réservé au dermatologue, sécurité de la migration et de l’écran, effacement, filtres du dossier) : tous réussis.
- v114 rejouée sur base jetable (après v43, v106, v108, v110) : 52 vérifications (numérotation, numéro figé, retrait avec motif, consultation d’un autre dossier refusée, photo sans consentement refusée, consentement retiré non réactivable, photo jamais partageable, miniature hors dossier refusée, médecins isolés, anonyme refusé, suppression refusée, fusion, effacement, journal).
- Types, compilation complète : réussis.
- Navigateur (aperçu fictif, supprimé) : 7 vues, ajout de lésion (L4), retirer / reprendre, galerie filtrée, flou, visionneuse, repères, enregistrement, comparaison ; dépôt d’une photo (lésion et zone pré-remplies) ; retrait du consentement puis consentement écrit avec formulaire joint ; retrait et remise d’une photo ; téléphone 375 px sans défilement horizontal, comparaison empilée ; écran du généraliste inchangé.
- Non vérifié : parcours connecté réel (appareil photo d’un vrai téléphone, liens signés réels) — à faire sur le compte de test après la v114.

## Phase 5 — Pathologies, scores validés et prescription (8 déc. 2026)

Arbitrages d’Asmaa (8 déc. 2026) : **CIM-11 dès maintenant** (et non CIM-10) ; **DLQI saisi par son total** (questionnaire non reproduit) ; **plans de surveillance : outil vide**, le contenu est celui du médecin.

| Section de la mission | Réalisation | Où |
|---|---|---|
| F. Modèles de pathologies | 14 trames livrées (acné, psoriasis, eczéma, dermatite atopique, rosacée, chute de cheveux, pelade, taches pigmentaires, grains de beauté, verrues, mycoses, urticaire, infections cutanées, lésion suspecte / cancer cutané) — **des questions, jamais des réponses** (vérifié par test). Le médecin personnalise ou crée les siennes dans Mes modèles (mécanisme des trames de la phase 3, réutilisé). | `TRAMES_DERMATO` |
| F. Scores validés | PASI (Fredriksson 1978), surface atteinte, DLQI (total, classes Hongbo 2005), EASI (Hanifin 2001, poids selon l’âge, classes Leshem 2015), SCORAD (ETFAD 1993 ; SCORAD objectif séparé, classes Kunz 1997 / Oranje 2007), SALT (Olsen 2004, classes S0–S5), GEA (Dréno 2011). Méthode et référence affichées sous chaque score. **Un score incomplet n’a aucune valeur** ; une valeur hors échelle est écartée, jamais corrigée ; seuls les éléments saisis sont enregistrés, la valeur est recalculée. La trame choisie suggère ses scores (PASI pour le psoriasis…). | `lib/scores-dermato.ts`, `ScoresDermato` |
| F. Évolution | Dossier patient : courbe par score, première et dernière mesure, écart en %, « PASI 50/75/90/100 atteint ». SCORAD complet et SCORAD objectif jamais mélangés. Aucune interprétation. | `EvolutionScores` |
| F. Codage | CIM-11 MMS (OMS, version 2026-01, licence CC BY-ND 3.0 IGO, intitulés français non modifiés, mention de la source affichée) : extrait dermatologique de 1 124 codes. Recherche par code ou par intitulé sans accents ; plusieurs diagnostics, un principal ; diagnostic libre sans code possible. Dans la consultation (rubrique « Codage CIM-11 », au compte rendu) et dans les pathologies suivies (code facultatif). | `lib/cim11.ts`, `DiagnosticsCim`, `SynthesePathologie` (prop `codage`, gastro inchangée) |
| G. Recherche de médicaments | Base marocaine réelle (cabdivin.com + med.ma, relevé du 08/12/2026, 13 179 présentations), **côté serveur uniquement** (route réservée aux médecins, 30 résultats au plus). Recherche par nom, DCI, laboratoire, dosage, forme. Statut affiché tel que publié par la source, avec sa date ; retirés et non commercialisés masqués par défaut, avertissement s’ils sont inclus. | `lib/medicaments.ts`, `/api/medicaments`, `RechercheMedicament` |
| G. Prescription | Dans l’éditeur d’ordonnance existant (rien reconstruit), panneau réservé aux dermatologues : posologie, fréquence, instructions d’application, durée, quantité ; ligne composée de ce que le médecin saisit, rien d’ajouté ; « Ajouter à l’ordonnance » et favori (favoris et modèles d’ordonnance existants réutilisés). | `OrdonnanceEditor` (prop `rechercheMedicaments`) |
| Aides à la surveillance | Mes modèles › Surveillance : plans du médecin (étapes et délais), créer, modifier, dupliquer, archiver. Aucun contenu fourni. Depuis le dossier : appliquer un plan à une date de début → aperçu, puis rappels de suivi existants (étapes de même date regroupées, étapes passées non programmées). | `lib/surveillance.ts`, `PlansSurveillance`, `SurveillancePatient` |

Effet à connaître : un rappel de surveillance est un rappel de suivi ordinaire — à l’échéance, le patient reçoit la relance habituelle par e-mail (sans le motif).

### Migration v115 (additive)

Colonnes `diagnostics_cim` et `scores` sur `consultations` (listes de 20 au plus) ; `code_cim`, `libelle_cim`, `version_cim` sur `patient_pathologies` (tout ou rien, format CIM-11) ; table `plans_surveillance` (GRANT sans DELETE, RLS médecin, étapes validées en base) ; origine « surveillance » ajoutée aux rappels. Aucune donnée réécrite. Requête de vérification (5 / 3 / 3 / 3 / 1) et retour arrière en fin de fichier. Sans elle : la consultation garde ses rubriques actuelles et l’annonce ; Surveillance l’annonce.

### Tests

- 229 tests unitaires (dont 21 nouveaux : calculs PASI, EASI adulte/enfant, SCORAD et SCORAD objectif, SALT, DLQI, GEA, surface sur exemples chiffrés ; score incomplet sans valeur ; valeurs hors échelle écartées ; séries SCORAD séparées ; réponse PASI ; compte rendu ; extrait CIM-11 et format de tous les codes ; recherche CIM ; diagnostic principal ; statuts et recherche sur la base réelle ; ligne d’ordonnance ; route réservée aux médecins et outil réservé aux dermatologues ; regroupement des rappels ; validation des plans ; 14 pathologies en questions ; migration additive). Test existant de la phase 3 étendu aux colonnes v115.
- v115 rejouée sur base jetable : 40 vérifications.
- Types, compilation complète : réussis. La base des médicaments reste côté serveur (contrôlé dans les fichiers envoyés au navigateur) ; l’extrait CIM-11 est chargé à la demande (≈ 20 Ko compressé).
- Navigateur (aperçu fictif, supprimé) : PASI complet = 30,4 et incomplet sans valeur ; codage CIM-11 (principal / secondaire) ; recherche de médicament, ligne composée, ajout et favori ; création d’un plan (6 semaines = 42 j) et erreurs ; application d’un plan (étapes passées signalées, rappel créé) ; évolution PASI −87,2 % → PASI 75 ; téléphone 375 px sans défilement horizontal ; bac à sable du généraliste inchangé.
- Non vérifié : parcours connecté réel (recherche de médicaments authentifiée, rappels en base) — à faire sur le compte de test après la v115.

## Phase 6 — Actes, protocoles et séances (8 déc. 2026)

Arbitrages d’Asmaa (8 déc. 2026) : **protocoles = module séparé** (les forfaits de séances restent inchangés) ; **les produits utilisés sortent du stock** (stock négatif toujours accepté) ; **paiement par l’encaissement existant** (le prix de l’acte s’ajoute au montant dû du rendez-vous).

| Section de la mission | Réalisation | Où |
|---|---|---|
| H. Actes | Onglet « Actes » du dossier (dermatologues seuls) : cryothérapie, électrocoagulation, peeling, laser, injection, microneedling, biopsie, petite chirurgie, autre ; catégorie médical / esthétique. Indication, localisation ou lésion suivie (cartographie), consultation liée, description, compte rendu, prix, coût de revient. Filtre par type. **Pas de suppression** : annulation avec motif (journal). Registre commun `actes_patient` réutilisé (rien reconstruit). | `ActesDermato`, `lib/actes-dermato.ts` |
| H. Compte rendu d’acte | Document imprimable / PDF, même en-tête que les autres documents ; rubriques vides absentes. | `/dermato/acte/cr/[id]` |
| H. Avant / après | « Photographier » depuis l’acte (photos rattachées à l’acte, consentement de la phase 4 exigé) et « Voir » les photos de l’acte dans l’onglet Photos (comparaison existante). | `PhotosDermato` (prop `acteId` de la demande) |
| I. Protocoles et séances | Onglet « Protocoles » : création (type, intitulé, nombre de séances, intervalle, date de début, prix convenu) → séances datées. Vue synthèse (avancement, prochaine séance, retards, prix convenu / facturé / reste) et vue chronologique. Réaliser une séance = enregistrer son acte (prérempli) ; annuler avec motif / rétablir ; reprogrammer ; ajouter une séance ; arrêter avec motif / reprendre ; observations. Terminé automatiquement quand plus rien n’est prévu. | `ProtocolesDermato` |
| K. Traçabilité des produits | Produits d’un acte : article du stock (sortie de stock automatique, motif sans nom de patient) ou nom libre ; lot, péremption (alerte « périmé » / « moins de 30 jours »), quantité. Retrait avec motif → retour en stock. Coût des produits au prix d’achat affiché. Lots et stock complet : phase 8. | `acte_produits`, fonctions `acte_ajouter_produit` / `acte_retirer_produit` |
| Paiement | Statut lu sur le rendez-vous (à encaisser, réglé en partie, réglé) ; bouton « Ajouter X DH au rendez-vous » : une seule fois (verrou en base), refusé si le rendez-vous est déjà facturé ou réglé sur devis ; la secrétaire encaisse comme aujourd’hui. | `ajouterPrixAuRdv` |

Robustesse : double réalisation d’une séance (deux écrans) refusée proprement ; protocole modifié ailleurs → rien n’est écrasé (verrou optimiste) ; annuler l’acte d’une séance la rend « prévue » ; références (lésion, consultation, rendez-vous, document) vérifiées en base comme appartenant au même dossier.

Données du patient : export (droit d’accès) complété des actes, produits, protocoles et séances ; effacement (loi 09-08) complété dans le bon ordre. Journal : entités « Produit utilisé pendant un acte », « Protocole de soins », « Séance de protocole » (filtre Plans de traitement) et libellés des nouveaux champs.

### Migration v116 (additive)

11 colonnes sur `actes_patient` (NULL pour les dentistes) ; tables `acte_produits` (lecture seule côté cabinet, écritures par fonctions), `protocoles_dermato`, `seances_protocole` (sans DELETE ; droits anon retirés, droits superflus retirés) ; `patient_documents.acte_id` ; règle de suppression des actes restreinte aux actes non dermatologiques. Aucune donnée réécrite. Vérification attendue : **11 / 3 / 7 / 7 / 4**. Retour arrière en fin de fichier. Sans elle : les deux onglets l’annoncent, le reste du dossier fonctionne.

### Tests

- 248 tests unitaires (19 nouveaux : types alignés sur la base, montants, saisie, ligne écrite, péremption, coût des produits, statuts de paiement, nouveau montant dû, compte rendu, dates des séances sans glissement de fuseau, état d’un protocole, séance ajoutée, bornes, libellés, messages d’erreur, journal, migration additive et droits, branchements réservés aux dermatologues, ordre de l’effacement).
- v116 rejouée sur base jetable : 64 vérifications (règles, droits, double réalisation, stock, annulation, effacement).
- Types et compilation complète : réussis.
- Navigateur (aperçu fictif, supprimé) : liste et filtres, détail d’un acte (produits, alerte, coût, paiement), ajout au rendez-vous (300 + 300 = 600 DH), formulaire ; protocole (25 %, séance en retard, prix convenu / reste), réalisation préremplie d’une séance, vue chronologique, aperçu des dates à la création ; téléphone 375 px sans défilement horizontal.
- Non vérifié : parcours connecté réel (à faire sur le compte de test après la v116).

## Phase 7 — Biopsies et examens (8 déc. 2026)

Arbitrages d’Asmaa (8 déc. 2026) : **annuaire des laboratoires du cabinet réutilisé**, avec un type (anatomopathologie, biologie, imagerie, microbiologie, prothèse, autre) ; **une biopsie propose d’office l’examen d’anatomopathologie** (case cochée, décochable) ; **alertes dans le tableau de bord des examens et sur le dossier**, aucun message ni e-mail au patient.

| Section de la mission | Réalisation | Où |
|---|---|---|
| J. Demande d’examen | Onglet « Examens » du dossier (dermatologues seuls) : type (anatomopathologie, biologie, microbiologie, imagerie, allergologie, autre), intitulé, indication, lésion suivie, acte d’origine, laboratoire destinataire (annuaire, ajout sur place avec téléphone et délai habituel ; les prothésistes ne sont pas proposés), dates de prescription, de prélèvement, d’envoi, de retour attendu (proposée d’après le délai du laboratoire, jamais inventée). « Bon de demande » imprimable : le document « examen » existant. Suivi des résultats existant (`resultats`, gastro) réutilisé, rien reconstruit. | `ExamensDermato`, `lib/examens-dermato.ts` |
| J. Prélèvement, envoi | « Prélevé le », puis « Envoyé au laboratoire le » (date de retour proposée). | idem |
| J. Résultat, document | « Résultat reçu » : texte recopié et/ou document — importé ici (PDF ou image, 10 Mo, rangé dans les Documents avec la bonne catégorie) ou déjà au dossier. Ouverture du document par lien temporaire. | idem |
| J. Validation de lecture, décision, suivi | « Valider la lecture » : lecture du médecin (obligatoire), décision médicale, suivi complémentaire, rappel daté facultatif (rappels de suivi existants : le patient reçoit la relance habituelle, sans le motif). Avec un suivi, l’examen reste signalé jusqu’à « Suivi fait ». Une fois lu, le résultat et son document sont figés (en base). | idem, `recalls` |
| Tableau de bord | « Examens et biopsies » (menu et accueil du dermatologue, forfait Cabinet complet) : Examens prescrits, Prélèvements effectués, Résultats attendus, Résultats reçus, Résultats consultés (30 derniers jours, suivis à faire en tête) ; alertes en tête ; chaque ligne ouvre l’onglet Examens du patient. | `/dermato/examens` |
| Alertes | Résultat en retard (date de retour passée, avec le nombre de jours), reçu non lu, suivi demandé non fait : calculées, jamais stockées. Bandeau dans l’onglet, pastille rouge sur l’onglet Examens du dossier, compteur sur le tableau de bord. | `alertesExamen` |
| Biopsie | À l’enregistrement d’une biopsie (onglet Actes), case « Créer l’examen d’anatomopathologie à suivre » cochée : examen prescrit et prélevé à la date de l’acte, rattaché à l’acte et à la lésion. | `ActesDermato` |

Pas de suppression : un examen s’annule avec motif tant que le résultat n’est pas arrivé, et se rétablit. Examen modifié depuis un autre écran : rien n’est écrasé, la liste se recharge. Le suivi des résultats en gastro-entérologie n’est pas modifié (ses lignes n’ont pas de branche ; ses règles restent les siennes).

Données du patient : export (droit d’accès) complété des biopsies et examens ; l’effacement (loi 09-08) contenait déjà les résultats. Journal : libellés des nouveaux champs (les résultats étaient déjà journalisés).

### Migration v117 (additive)

`cabinet_laboratoires.type_labo` (« prothèse » par défaut : les laboratoires existants des dentistes ne changent pas) ; 15 colonnes sur `resultats` (NULL pour la gastro) ; types et statuts élargis (microbiologie, allergologie ; « annulé ») ; règle de cohérence des lignes dermatologiques ; déclencheur de règles (même dossier pour lésion, acte, consultation, document ; laboratoire du cabinet ; ordre des dates ; pas de retour en arrière après lecture ; résultat figé une fois lu ; annulation avec motif) ; règle de suppression restreinte aux lignes non dermatologiques. Aucune table créée, aucune donnée réécrite. Vérification attendue : **15 / 1 / 3 / 0 / 1**. Retour arrière en fin de fichier. Sans elle : l’onglet et le tableau de bord l’annoncent ; une biopsie s’enregistre sans son examen, avec un message.

### Tests

- 261 tests unitaires (13 nouveaux : types alignés sur la base, étapes, alertes, rangement du tableau de bord, dates de retour, saisie, ligne écrite, examen né d’une biopsie, lecture et rappel, messages d’erreur, migration additive, branchements réservés aux dermatologues, export et journal).
- v117 rejouée sur base jetable : 41 vérifications (lignes gastro intactes et comportement gastro inchangé, règles dermatologiques, isolement entre cabinets, fusion de fiches, suppression d’un patient en cascade).
- Types et compilation complète : réussis.
- Navigateur (aperçu fictif, supprimé) : alertes (retard de 7 j, reçu non lu, suivi non fait), lecture validée avec suivi et rappel, création d’un examen (prothésiste exclu, retour proposé à 10 j), tableau de bord en cinq colonnes ; téléphone 375 px sans défilement horizontal.
- Parcours réel sur le compte de test (8 déc. 2026, après mise en ligne, fiche d’essai « Parcours Testatou ») : biopsie → examen d’anatomopathologie créé ; laboratoire ajouté sur place (type anatomopathologie, 10 j) ; envoi → retour attendu calculé ; annulation avec motif puis rétablissement ; résultat reçu avec PDF fictif importé et ouvert par lien temporaire ; pastille « 1 » sur l’onglet ; carte dans « Résultats reçus » et lien direct vers l’onglet ; lecture refusée vide puis validée avec suivi (date de lecture posée par la base) ; « Suivi fait » ; journal détaillé ; raccourci de l’accueil. Rappel non testé en réel (aucun message envoyé ; vérifié sur l’aperçu).

---

## Phase 8 — Stocks et finances (8 déc. 2026)

Arbitrages d’Asmaa (8 déc. 2026) : **sortie sous zéro chez le dermatologue = exception tracée** (refusée sans confirmation ; confirmée avec un motif, elle passe et l’historique garde le motif et l’auteur ; les autres spécialités ne changent pas) ; **suivi par lots au choix, article par article** ; **coût d’un acte = produits du stock + autres frais** (le champ « Coût de revient » de la phase 6 devient « Autres frais »).

Réutilisé, rien de reconstruit : l’écran Stock (articles, entrées, sorties, inventaire, seuils, fournisseurs, prix, journal), la sortie de stock des produits d’un acte (phase 6), l’encaissement du rendez-vous (paiement complet, partiel, différé ; espèces, carte, chèque, virement), l’onglet Comptabilité des Statistiques (recettes, dépenses, impayés, avoirs, exports).

| Demandé | Livré | Où |
|---|---|---|
| K. Lots, péremption | Case « Suivi par lots » sur la fiche d’un article (dermatologue). Chaque entrée porte n° de lot, péremption, prix, fournisseur ; un même n° complète le lot (refusé si la péremption diffère). La péremption de l’article devient celle du lot le plus proche encore en stock. Bouton « Lots » : lots en stock, épuisés, part « hors lot » (stock d’avant l’activation), et pour chaque lot les actes qui l’ont utilisé, avec le patient (rappel de lot). | `StockClient`, `components/stock/StockLots.tsx`, `stock_lots` |
| K. Mouvements | Sortie sans lot désigné : le lot qui périme le plus tôt d’abord, puis le suivant, puis le « hors lot ». Lot désigné : refusé s’il ne contient pas assez. Inventaire d’un lot : l’écart se reporte sur l’article. Onglet « Historique » : 200 derniers mouvements du cabinet, filtre « sorties confirmées sous zéro ». Journal d’un article : lot, exception, auteur. | `stock_mouvement()` |
| K. Sous zéro | Dermatologue : « Stock insuffisant : il reste…, la sortie de… le ferait passer à… » puis confirmation avec motif (3 caractères au moins). Sur l’écran Stock, dans les produits d’un acte. À la clôture d’une consultation : la sortie n’est pas faite et le message renvoie à l’écran Stock. Secrétariat : refus, « prévenez le médecin ». Autres spécialités : inchangé. | idem, routes `/api/stock`, `/api/cabinet/stock` |
| K. Traçabilité par acte | Produit d’un article suivi par lots : lot choisi automatiquement (ou désigné), n° et péremption repris du stock, une ligne par lot entamé. Coût unitaire **figé** au prix du lot : une hausse de prix ultérieure ne change pas le coût des actes passés. Retrait d’un produit : retour dans son lot. | `acte_ajouter_produit` / `acte_retirer_produit` |
| M. Coûts, rentabilité | Fiche d’un acte : « Coût : produits X + autres frais Y = Z · marge W ». Statistiques → **Rentabilité** (dermatologue) : Facturé, Encaissé, Reste à encaisser, Coût des consommables ; rentabilité par type d’acte (nombre, prix, produits, autres frais, marge, %) ; par activité (médical / esthétique) ; six derniers mois (facturé, encaissé, consommables). | `RentabiliteDermato`, `/api/dermato/rentabilite`, `lib/finances-dermato.ts` |

Facturé et encaissé ne sont jamais confondus : facturé = montants dus des rendez-vous à la date du rendez-vous (+ versements sur devis, − avoirs) ; encaissé = argent reçu à la date du paiement (mêmes chiffres que les recettes de Comptabilité). Coût des consommables = sorties du stock au prix d’achat (actes + autres sorties, sans double compte), distinct des achats (dépenses). Un prix inconnu n’est jamais compté zéro : il est signalé.

### Migration v118 (additive)

`stock_articles.suivi_lots` (faux par défaut) ; table `stock_lots` (lecture, création, modification ; pas de suppression ; rien pour anon) ; 5 colonnes sur `stock_mouvements` (lot, coût unitaire, motif d’exception, auteur, ligne d’acte) ; 2 sur `acte_produits` (lot du stock, coût unitaire) ; `stock_mouvement()` et `acte_ajouter_produit()` gagnent des paramètres facultatifs (ancienne version remplacée dans la même transaction ; les appels existants restent valides) ; `stock_entree_lot()` ; `acte_retirer_produit()` remet dans le lot. Aucune donnée réécrite. Vérification attendue : **8 / 1 / 1 / 1 / INSERT,SELECT,UPDATE / 0**. Retour arrière en fin de fichier. Sans elle : l’écran Stock et les actes fonctionnent comme avant (pas de lots, pas d’historique ; la case n’apparaît pas) ; la rentabilité se calcule au prix actuel des articles, et le dit.

### Tests

- 277 tests unitaires (16 nouveaux : hors lot, ordre de sortie, réception de lot, motif d’exception, coût figé, coût d’un acte, jour marocain, facturé / encaissé / reste, sorties déjà comptées, coût des consommables, rentabilité par type et activité, six mois, migration additive, journal, branchements réservés aux dermatologues).
- v118 rejouée sur base jetable par-dessus v88, v101, v116 : 62 vérifications (dentiste inchangé, sous zéro refusé puis tracé, secrétariat refusé, lots et ordre de sortie, coût figé, actes par lots, retrait dans le lot, cloisonnement entre cabinets, effacements).
- Types et compilation complète : réussis.
- Navigateur (aperçu fictif, supprimé) : « − » sur un article épuisé → confirmation motivée → sortie tracée ; lots et « utilisé pour 1 acte » avec le patient ; réception d’un lot (n°, péremption, prix) ; choix du lot à la sortie (lot épuisé exclu) ; historique avec exception ; onglet Rentabilité ; coût d’un acte ; produit suivi par lots (lot automatique, confirmation motivée) ; téléphone 375 px sans défilement horizontal.
- Non vérifié : parcours sur le compte de test (après la v118 et la mise en ligne).

---

## Phase 9 — Secrétariat et automatisations (8 déc. 2026)

Réutilisation : agenda, salle d’attente, sans-rendez-vous, urgences, statuts, confirmation, annulation, report, permissions de la secrétaire et mode confidentiel restent ceux du tronc commun (aucune modification). Ce qui manquait à un cabinet de dermatologie : **les séances des protocoles n’existaient pas dans l’agenda**, et la secrétaire ne voyait pas les patients à rappeler.

| Besoin | Réalisation | Où |
|---|---|---|
| Séances dans l’agenda | Une séance de protocole se relie à SON rendez-vous. « Prendre RDV » (dossier › Protocoles) ou « Programmer » (salle d’attente) : une heure, un motif facultatif (sa durée), une date par séance (la date prévue, modifiable) ; plusieurs séances d’un coup. Chaque séance est tentée seule : créneau pris, congé ou jour non travaillé → la séance est signalée, les autres sont prises. Confirmation au patient par e-mail (un seul message, sans motif), puis rappel de la veille habituel. | `ProgrammerSeances`, route `/api/cabinet/seances`, `programmer_seance` (v119) |
| Automatisations | Rendez-vous déplacé → la séance suit ; rendez-vous annulé ou patient marqué absent → la séance redevient « à programmer » ; protocole créé → le formulaire s’ouvre avec toutes les séances cochées ; séance réalisée → l’acte reprend son rendez-vous et sa date ; séance annulée → rappel que son rendez-vous reste dans l’agenda. | déclencheur v119, `ProtocolesDermato` |
| Accueil : séances à programmer | Encart de la salle d’attente (secrétaire et médecin) : patient, téléphone, « Séance 3 sur 6 », type (laser, peeling…), date prévue, retard. Le médecin voit en plus l’intitulé du protocole et les « rendez-vous passés, séance non enregistrée » (c’est à lui de dire ce qui s’est passé). | `SeancesAProgrammer` |
| Accueil : patients à rappeler | Encart de la salle d’attente de la secrétaire : rappels de suivi dus sous 7 jours, nom, téléphone, échéance ; « à appeler » quand le patient n’a pas d’e-mail ; « Traité ». **Jamais le motif du rappel.** | `RappelsAAppeler`, route `/api/cabinet/rappels` |
| Rappels internes du médecin | Tableau de bord › « À suivre » : séances à programmer (dont en retard), séances passées non enregistrées, séances de la semaine, résultats à lire, examens en retard, suivis à faire ; chaque pastille mène à l’écran où l’on agit. Rien quand tout est à jour. Les rappels de suivi (avec motif) restent dans leur encart existant. | `ASuivreDermato`, route `/api/dermato/a-suivre` |
| Permissions | Voir les séances : « Voir l’agenda ». Programmer : « Gérer les rendez-vous ». Patients à rappeler : agenda + fiches patients ; « Traité » : + gérer les rendez-vous. Mode confidentiel : ni type de séance, ni motif. La secrétaire ne lit jamais l’intitulé, l’indication, la localisation ni la lésion (contrôlé par un test). Rien de tout cela hors des cabinets de dermatologie au Cabinet complet. | routes ci-dessus |
| Rappels patients WhatsApp / SMS | **Non disponibles** : le système existant n’envoie que l’e-mail (décision du 14 oct. 2026 : WhatsApp limité à la confirmation, SMS reporté). Les séances programmées bénéficient du rappel e-mail de la veille, qui ne contient ni motif ni soin. | — |

### Migration v119 (additive)

`seances_protocole.appointment_id` (rendez-vous de la séance, effacé si le rendez-vous l’est) ; règles des séances reprises de la v116 + lien : rendez-vous du même dossier, actif, séance prévue ; tant que la séance est prévue, sa date est celle du rendez-vous ; déclencheur sur les rendez-vous (date, statut, présence) qui fait suivre la séance — sans effet chez les autres spécialités, qui n’ont pas de séances ; fonction `programmer_seance` (rendez-vous + lien dans une transaction) réservée au serveur. Aucune donnée réécrite. Vérification attendue : **1 / 1 / 1 / false**. Retour arrière en fin de fichier. Sans elle : encarts vides, « À suivre » compte les séances comme sans rendez-vous, la programmation répond « migration v119 ».

### Tests

- v119 rejouée sur base jetable par-dessus v43, v88, v101, v116 (contrainte anti-chevauchement des rendez-vous reproduite) : 41 vérifications (séance existante intacte ; fonction interdite au navigateur ; rendez-vous du bon médecin et du bon patient ; double programmation, séance d’un autre cabinet, créneau pris, chevauchement refusés sans rien créer ; déplacement suivi ; annulation et absence → à programmer, puis reprogrammable ; lien vers un autre dossier ou un rendez-vous annulé refusé ; séance réalisée figée ; protocole arrêté ; généraliste inchangé ; effacements). v116 et v118 rejouées : 64 et 62, inchangées.
- 292 tests unitaires (15 nouveaux : états d’une séance côté agenda, absent/annulé, demande de programmation et ses refus, traduction des refus, résumé, compteurs « À suivre », confidentialité des routes de l’accueil lue dans le code, migration additive, réservé au dermatologue).
- Vérification des types et compilation de production : OK.
- Navigateur (aperçu fictif, supprimé) : secrétaire sans intitulé ni séance non enregistrée, médecin avec ; programmation de 2 séances ; « Traité » ; « Prendre RDV » depuis le dossier → « RDV le … à … » et boutons masqués ; création d’un protocole → formulaire ouvert, 3 séances cochées ; refus partiel affiché en orange ; séance en retard proposée à la date du jour ; téléphone 375 px sans défilement horizontal.
- Non vérifié : parcours réel (rendez-vous créés en base, e-mail de confirmation) — à faire sur le compte de test après la v119.

## Phase 10 — Tests globaux et optimisation (8 déc. 2026)

**Méthode.**
- Journée simulée complète sur le compte de test (acné, psoriasis, chute de cheveux, laser, biopsie, résultat anapath, protocole multi-séances, encaissement, suivi) : tout est relié au bon patient. Les 6 défauts relevés ont été corrigés (7b2bc6a, f5e1762), puis revérifiés un à un en ligne.
- Cinq audits en lecture seule, un agent par domaine : permissions et sécurité, intégration et persistance, non-régression des autres spécialités, performance et affichage téléphone, multi-utilisateurs (secrétaire, multi-spécialités, patient).
- Tests automatiques : 303 (dont 7 de phase 10), types, compilation complète. Migration v120 rejouée sur PostgreSQL jetable : 22/22.

**Verdict des audits.**
- Aucune faille critique : pas d'accès d'un médecin aux données d'un confrère par l'URL, rien de médical chez la secrétaire, aucune photo chez le patient.
- Aucune régression critique pour les autres spécialités.

**Corrigé en phase 10** (non encore en ligne ; v120 à passer) :
1. Ajouter le prix d'un acte au rendez-vous : une seule transaction en base (v120 `ajouter_acte_au_rdv`, sous verrou). Avant, deux ajouts rapprochés s'écrasaient (défaut critique). Repli sur l'ancien chemin sans la v120.
2. Consultation : un enregistrement qui ne touche aucune ligne (session expirée) est signalé, au lieu d'afficher « Enregistré ».
3. Consultation sur téléphone : la barre de boutons passe à la ligne (« Valider » sortait de l'écran).
4. Date du jour en heure marocaine (consultation, séances à programmer, rappels) ; entre 0 h et 1 h, c'était la veille.
5. Acte et séance : les rendez-vous annulés ou manqués ne sont plus proposés ni choisis par défaut ; tri par heure.
6. Retour après un document : l'adresse `/\site` (externe) est refusée (pages dermato).
7. Comptoir : réception et inventaire refusés sur un article suivi par lots (sinon lots désaccordés et rappel de lot faux).
8. Photos : un seul décodage à la fois à l'envoi (risque de plantage sur téléphone), vignettes différées, comparaison avant/après côte à côte sur téléphone.
9. Onglet Rentabilité réservé au Cabinet complet (vide sans explication au forfait Agenda).
10. Salle d'attente : les encarts séances et rappels ne sont montés (ni leurs requêtes) que dans un cabinet de dermatologie.
11. Programmation des séances : en cas de coupure, le message invite à vérifier l'agenda au lieu d'affirmer que rien n'a été enregistré.
12. v120 : index `acte_produits(patient_id)` et `seances_protocole(patient_id)` ; droits superflus retirés sur `consultation_modeles`, `lesions_cutanees`, `consentements_photo`.

**Anomalies restantes à arbitrer** (décision métier ou chantier transversal) :
- A. Encaissement : un premier encaissement, même un acompte, pose le n° de facture et bloque l'ajout du prix d'un acte. La facture est recalculée à chaque affichage et ne liste pas les actes, et tout l'encaissé est daté du dernier paiement. À trancher : « un acompte vaut-il facture ? », puis une table des versements et une facture figée.
  → **Décidé le 9 déc. : un acompte vaut facture.** Comportement conservé (la v120 le garantit aussi en base). Reste ouvert : facture figée listant les actes, date de chaque versement.
- B. Protocole arrêté, séance annulée ou réalisée en avance : son rendez-vous reste dans l'agenda (le patient reçoit le rappel). Proposer l'annulation du RDV lié.
  → **Décidé et fait le 9 déc. :** annuler une séance annule son rendez-vous à venir ; arrêter un protocole annule ceux des séances prévues (route habituelle de l'agenda : e-mail d'annulation, créneau proposé à la liste d'attente ; RDV passé ou facturé non touché, échec affiché). Séance réalisée en avance : non traitée.
- C. « Traité » chez la secrétaire ferme un rappel médical (surveillance, suivi anapath), sans trace ni réouverture. Prévoir des statuts distincts (« RDV pris » / « joint »), l'auteur, et la réouverture par le médecin.
  → **Décidé le 9 déc. : conservé tel quel.**
- D. Annuler un acte : ni retour en stock, ni retrait du prix. Marge faussée, rappel de lot incomplet (sorties de clôture sans patient).
- E. Consultation : pas d'enregistrement automatique ni d'avertissement à la fermeture. Deux consultations possibles pour un même RDV (pas d'unicité en base, doublons existants à vérifier avant un index unique), pas de verrou entre deux onglets.
- F. Fusion de fiches : numéros de lésion en double (deux « L1 »). Renumérotation à ajouter dans la fusion (migration).
- G. Export patient (droit d'accès) : sans consultations structurées ni pathologies suivies ; photos listées deux fois ; texte d'une biopsie exporté avant la lecture du médecin. Le dossier imprimable et le .zip ignorent aussi la dermatologie (enjeu : déménagement des serveurs).
  → **Décidé le 9 déc. : l'export doit tout contenir. Fait** : toutes les tables du dossier (consultations, pathologies, vaccinations, examens toutes branches, actes dentaires et dermato, parodonte, orthodontie, feuilles de soins, laboratoire, avoirs, WhatsApp, journal des modifications…), lues en `*` pour ne plus se vider en silence, photos plus répétées dans les documents, section en échec nommée. Seuls sortent les notes personnelles du praticien, les jetons et les chemins de stockage. Le texte d'une biopsie avant lecture du médecin est désormais inclus (tout contenir). Reste : le dossier imprimable et le .zip côté médecin.
- H. Remarque du rendez-vous visible par le patient dans son espace (toutes spécialités).
  → **Décidé le 9 déc. : conservé tel quel.**
- I. Médecin dermatologue + autre spécialité : la dermatologie l'emporte (décision du 7 déc.), y compris le refus des sorties de stock sous zéro sur le stock dentaire.
- J. Forfait et spécialité tenus par l'application seulement, pas par la base (défaut antérieur, étendu).
- K. Secrétaire invitée par deux médecins : elle ne voit que le premier.
- L. Mesure d'audience Google ouverte par la politique de sécurité (59b98c7) : vérifier les pages concernées et le consentement (CNDP).
- M. Performance, pour toutes les spécialités :
  - le code dermato (≈ 55 Ko compressés) est chargé à chaque dossier patient (chargement à la demande à faire) ;
  - les onglets dermato relisent les mêmes données à chaque passage ;
  - la visionneuse charge les photos en pleine taille (version « écran » à prévoir).
- N. Mineurs :
  - consentement photo modifiable après recueil ;
  - photo déplaçable vers un autre patient sans contrôle du consentement ;
  - un seul e-mail pour plusieurs séances programmées ;
  - journal : programmations de la secrétaire attribuées au « système » ;
  - zones de toucher < 24 px (étoile CIM, croix des scores, lésions) ;
  - cartographie : la fiche s'ouvre sous le schéma sans défilement ;
  - compte rendu : marges de 48 px sur téléphone ;
  - libellé « Forme du consentement » affiché pour le mode du charting parodontal ;
  - `suivi_lots` activable hors dermato par appel direct.

**Non vérifié.**
- Affichage réel à 375 px : la fenêtre Chrome est en plein écran ; vérifié par lecture des classes.
- Écrans de la secrétaire et de l'espace patient en situation réelle (pas de connexion de test).
- Envoi réel des e-mails.
- Droits effectifs en base : requêtes de contrôle fournies dans la v120.

## Décisions architecturales

Réponses d’Asmaa aux questions G (7 déc. 2026) :

1. **Médicaments** : base marocaine réelle demandée (cabdivin.com, med.ma proposés). Asmaa déclare disposer de l’autorisation de réutilisation des deux sites (7 déc. 2026) ; collecte lancée ; base datée et sourcée, jamais inventée.
2. **CIM-10 dès la première version** : recherche par code ou par intitulé (« Acné vulgaire » sans connaître le code) ; plusieurs diagnostics, un principal et des secondaires ; diagnostic libre si aucun code ne convient ; modification sans perte d’historique ; modèle extensible vers la CIM-11.
3. **Stock** : suivi par lots — oui ; stock négatif — accepté (comme aujourd’hui). Précisé le 8 déc. 2026 (phase 8) : chez le dermatologue, sortie sous zéro seulement confirmée avec un motif, tracée ; lots au choix par article.
4. **Photos** : « fais au mieux » — choix technique laissé à l’équipe (voir phase 4).
5. **Plusieurs spécialités** : le médecin choisit ses spécialités dans les Paramètres. Un dermatologue garde l’interface dermatologique (notes par fiche patient, etc.).

## Tests effectués

- Phase 0 : aucun (audit en lecture seule).
- Phase 0 bis : voir sa section.
- Phase 1 : voir sa section.
- Phase 2 : voir sa section.
- Phase 3 : voir sa section.
- Phase 4 : voir sa section.
- Phase 5 : voir sa section.
- Phase 6 : voir sa section.
- Phase 7 : voir sa section.
- Phase 8 : voir sa section.
- Phase 9 : voir sa section.

## Problèmes connus

Voir E.

## Tâches restantes

- Ouvrir le Cabinet complet aux dermatologues concernés (administration).
- Phase 4 : trancher la présence des photos dans l’export du dossier par le médecin.
- Phase 5 : confirmer le passage de la v115 ; parcours connecté sur le compte de test. Le point 2 des décisions (CIM-10) est remplacé par la CIM-11 (arbitrage du 8 déc. 2026).
- Phases 5, 6, 8 et 9 : parcours connecté fait le 8 déc. 2026 (journée simulée sur le compte de test, 5 patients fictifs « ESSAI » sans e-mail). Six défauts relevés, CORRIGÉS et mis en ligne le 8 déc. 2026 (commit 7b2bc6a), vérifiés un à un sur le compte de test :
  - l’ordonnance ouverte depuis la consultation dermatologique est désormais rattachée au rendez-vous du jour (même chemin que l’ordonnance de l’agenda) ;
  - le compte rendu imprimable retire les questions des trames restées sans réponse (`sansQuestionsVides`, lib/dermato.ts) ;
  - un acompte s’affiche « payé/dû DH · reste X DH » en orange aussi sur la carte repliée d’une consultation terminée (agenda et dossier, toutes spécialités) ;
  - le choix du lot affiche « Chargement des lots… » (et « Lots indisponibles » en cas d’échec) au lieu de « Aucun lot en stock », et l’ajout attend la fin du chargement ;
  - le volet « Prochaine visite » ignore les rendez-vous du jour terminés (patient parti) et les absences ;
  - Paramètres → Motifs : « Catalogue dermatologique » à poser d’un clic (8 motifs, sans tarif, rejouable), lib/motifs-dermato.ts.
  - Suite du test : les motifs dermato posés s’affichaient chacun sous un titre répétant leur nom, et le texte de la carte disait à tort que seuls laser et chirurgie restent au cabinet — corrigé (non encore en ligne).
- Même rattachement manquant de l’ordonnance dans la consultation du généraliste et de la gastro : non touché (autres spécialités).
- Existant : l’historique des RDV du dossier n’affiche pas le motif (pas de jointure du motif).
- Existant hors périmètre : l’export des données du patient (droit d’accès) ne contient pas les consultations structurées, toutes branches ; reprise par `?id=` qui détache la consultation de son rendez-vous en gastro et chez le généraliste.
- Faille 6 (quota) à planifier.
- Phases 1 à 10 ; questions G en attente.
