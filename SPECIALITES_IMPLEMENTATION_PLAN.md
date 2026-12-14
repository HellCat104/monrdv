# Onze nouvelles branches de spécialité — plan de chantier

Mission d'Asmaa du 14 déc. 2026 : s'inspirer des pages de spécialités de GestiCab (magicahealthtech.com),
sans les copier, pour donner une interface médecin à : cardiologie, ORL, gynécologie, pneumologie,
psychiatrie, rhumatologie, ophtalmologie, pédiatrie, endocrinologie, urologie, oncologie.

Mots d'ordre : **simple, efficace, intuitif**. Pas une interface chargée : une interface utile.
Le médecin qui ouvre le dossier doit comprendre la situation du patient **tout de suite**.

Méthode : une phase à la fois, arrêt et validation d'Asmaa à la fin de chaque phase, tests à chaque phase.

---

## Étape 1 — Ce que fait GestiCab (lu le 14 déc. 2026)

Toutes leurs pages suivent le même moule : un « socle » commun (dossier, agenda, ordonnances, FSE CNSS,
IA, rappels WhatsApp), puis 6 à 9 fonctions propres à la spécialité, presque toujours de trois sortes :

1. **des chiffres suivis en courbe** (TA, LDL, HbA1c, VEMS, PSA, PIO, DAS28, PHQ-9, marqueurs…) ;
2. **des scores calculés** (SCORE2, DAS28, IPSS, PHQ-9, CAT, Epworth…) ;
3. **des échéances / checklists** (complications du diabète, bilan avant biothérapie, dossier
   chirurgical, examens de grossesse, contrôles avant cure).

| Spécialité | Leur écran principal | Leurs fonctions propres |
|---|---|---|
| Cardiologie | Risque CV, TA et LDL dans le temps | ECG 12 dérivations importé, Holter, MAPA, épreuve d'effort, échocardiographie, SCORE2/Framingham, ordonnances types HTA/FA/IC |
| ORL | Audiogramme comparé + nasofibroscopie + dossier chirurgical | Audiogramme/tympanogramme, CR d'endoscopie illustré, chirurgie (consentement, bilan, bloc), allergologie/désensibilisation, Epworth/PPC, ORL de l'enfant |
| Gynécologie | Suivi de grossesse (SA, DPA, sérologies, biométrie) | DDR→DPA, examens du trimestre, échographies, partogramme, contraception (contre-indications), frottis/HPV, ménopause, PMA |
| Pneumologie | Spirométrie (VEMS, CVF, Tiffeneau) + CAT/mMRC | Spiromètre connecté, VEMS en courbe, asthme/BPCO (scores, plan d'action), sommeil/PPC, tuberculose, tabacologie, imagerie |
| Psychiatrie | Notes de séance verrouillées + PHQ-9 en courbe | Confidentialité renforcée, journal des accès, échelles, psychotropes, séances en série, rappels neutres, courriers |
| Rhumatologie | DAS28 + compte articulaire + biothérapie | DAS28/BASDAI/HAQ, bilan pré-biothérapie, calendrier d'injections, ostéoporose (T-scores), infiltrations tracées, kiné, dossier ALD |
| Ophtalmologie | Consultation OD/OG + 8 écrans spécialisés | OCT, champ visuel, fond d'œil, autoréf/tonomètre, ordonnance lunettes/lentilles, glaucome, kératocône, IVT, myopie de l'enfant |
| Pédiatrie | Courbes OMS | Croissance, calendrier vaccinal marocain, développement, dose au poids, dépistages par âge, prématurés |
| Endocrinologie | HbA1c en courbe + échéances des complications | Courbes, complications à date (FO, pieds, micro-albuminurie…), insulinothérapie, thyroïde (nodules), obésité, diabète et grossesse |
| Urologie | Courbe PSA + IPSS/IIEF + lithiase + chirurgie | IPSS/IIEF, PSA, lithiase calcul par calcul, surveillances programmées, dossier chirurgical, ECBU |
| Oncologie | Protocole de chimio, doses par m², checklist pré-cure | Protocoles, calendrier des cures, toxicités, surface corporelle, radiothérapie, RCP/TNM, marqueurs, soins de support |

**Ce que nous ne reprenons PAS** (hors de portée ou contraire à « simple et utile ») : connexion
aux appareils (HL7/DICOM/HPRIM), IA de diagnostic, FSE CNSS (pas d'homologation), partogramme de
salle d'accouchement, radiothérapie (logiciel du service), hôpital de jour. Rien n'est inventé côté
médical : pas de norme affichée comme un diagnostic, les seuils sont ceux que le médecin choisit.

---

## Ce que MonRDV a déjà (audit du 14 déc. 2026)

- Les 11 spécialités existent comme libellé. **Seule la pédiatrie a une branche** (courbes OMS,
  vaccins, développement). La psychiatrie a un début (trame de note, dossier épuré).
- **Les 10 autres n'ont pas le Cabinet complet** : la base (`branche_developpee`) et `lib/plan.ts`
  le refusent. Ouvrir une branche = une petite migration à passer par Asmaa.
- Réutilisable sans rien reconstruire :
  - l'écran de **consultation structurée** (rubriques + trames), déjà partagé par généraliste,
    gastro et dermato ;
  - les **constantes** : chaque mesure est rangée par clé (HbA1c, PSA, VEMS, PIO…), et la
    **courbe d'évolution** existe déjà → aucune nouvelle table pour les chiffres ;
  - le moteur de **scores** de la dermato (calcul + évolution) ;
  - les **plans de surveillance → rappels** de la dermato (échéances) ;
  - la **programmation de séances** en série (dermato).

---

## L'idée d'interface (commune aux 11)

En haut du dossier, **une seule carte « Suivi »**, propre à la spécialité, qui répond à :
« où en est ce patient ? ». Trois zones, pas plus :

1. **Les 3 ou 4 chiffres qui comptent**, avec la dernière valeur, la date et une flèche
   (monte / baisse / stable). Un clic → la courbe.
2. **Le score de la spécialité** (dernier résultat + son interprétation publiée).
3. **« À faire »** : les échéances en retard ou proches (en rouge seulement si en retard).

Puis la consultation structurée avec **4 à 6 trames** de la spécialité (pas trente).
Tout le reste existe déjà dans le tronc (agenda, ordonnance, documents, encaissement).

---

## Phasage proposé

| Phase | Contenu | Migration |
|---|---|---|
| 0 | Lecture GestiCab + audit + ce plan | — |
| 1 | **Socle** : carte « Suivi » générique, moteur de scores/échéances partagé, ouverture des branches | v121 (ouverture) |
| 2 | Endocrinologie : HbA1c/poids/TSH/LDL, échéances des complications, schéma d'insuline, trames | — |
| 3 | Cardiologie : TA/FC/LDL, facteurs de risque, CHA₂DS₂-VASc / HAS-BLED, CR ECG/écho simples | — |
| 4 | Gynécologie : grossesse (DDR→SA/DPA, calendrier des examens, sérologies), G/P, contraception, frottis | à voir |
| 5 | Pneumologie : EFR saisie (VEMS, CVF, Tiffeneau calculé), CAT/mMRC, paquets-années, tuberculose | — |
| 6 | Rhumatologie : schéma 28 articulations → DAS28, BASDAI, checklist biothérapie, T-scores, infiltrations | à voir |
| 7 | Ophtalmologie : examen OD/OG (acuité, réfraction, PIO), ordonnance de lunettes, courbe PIO | à voir |
| 8 | ORL : audiogramme saisi et comparé, Epworth, CR de nasofibroscopie, checklist chirurgicale | à voir |
| 9 | Urologie : IPSS/IIEF, courbe PSA, lithiase, surveillances, checklist chirurgicale (réutilise la 8) | à voir |
| 10 | Psychiatrie : PHQ-9/GAD-7 en courbe, notes réservées au médecin, traitement suivi, séances en série | à voir |
| 11 | Oncologie : parcours (RCP, protocole, cures faites/prévues), surface corporelle, marqueurs, ECOG | à voir |
| 12 | Pédiatrie : compléments (dépistages par âge, poids pour la prescription) — la branche existe | — |
| 13 | Tests globaux : journée simulée par spécialité sur le compte Ben Ali | — |

Chaque phase : tests automatiques + vérification à l'écran + arrêt pour validation.
Une seule mise en ligne par session ([[regrouper les mises en ligne]]).

---

## Décisions d'Asmaa (14 déc. 2026)

- Ordre : **par volume au Maroc** (endocrino, cardio, gynéco, pneumo, rhumato, ophtalmo, ORL, uro,
  psy, onco, puis compléments pédiatrie).
- Oncologie : **calcul complet** des doses (mg/m² × surface corporelle), validées et signées par le
  médecin.
- Questionnaires : **complets** à l'écran. ⚠ Avant mise en ligne de CAT, Epworth, ACT, IIEF-5 :
  vérifier/obtenir les licences d'usage dans un logiciel commercial (signalé à chaque phase).

## Phase 1 — socle + endocrinologie (14 déc. 2026, en local, NON POUSSÉE)

Livré (l'endocrinologie sert de première branche, le socle seul n'aurait rien eu de visible) :
- carte « Suivi » en tête du dossier : 4 chiffres (HbA1c, poids + IMC, tension, LDL ; TSH si
  mesurée), flèche et écart neutres, courbe au clic, saisie de résultats datée ;
- fiche « Insulinothérapie » (schéma, doses, objectif), versions conservées, « Arrêté » ;
- « Suivi du diabète » activable par patient : HbA1c 3 mois ; fond d'œil, pieds, microalbuminurie,
  créatinine, lipides, ECG 12 mois — retards en rouge, « Fait » daté ;
- consultation d'endocrinologie (10 rubriques, 5 trames) + compte rendu ;
- bloc « Consultations — Endocrinologie » (ordonnance, examens, certificat, courrier ; pas de vaccin) ;
- libellés HbA1c/LDL… dans le dossier, la courbe des constantes et le dossier imprimable.

Fichiers : `lib/specialites.ts` (moteur + registre), `lib/specialite-endocrino.ts`,
`components/specialite/CarteSuivi.tsx`, `app/specialite/consultation/…`,
migration **v121** (ouverture endocrino + table `suivi_specialite`, faits non modifiables, annulables).

Tests : 14 tests unitaires (326 au total, tout passe) ; v121 rejouée sur PGlite (20/20 :
isolation entre médecins, rien ne s'efface, anon sans droit) ; build OK ; carte essayée dans le
navigateur avec données fictives (courbe, saisie, « Fait », fiche, téléphone 375 px).

Reste pour valider en production : v121 à passer par Asmaa, poussée à autoriser, essai sur un
compte endocrinologue de test.

## Suivi

- [x] Phase 0 — 14 déc. 2026
- [x] Phase 1 — socle + endocrinologie, en local (14 déc. 2026) — en attente de validation
