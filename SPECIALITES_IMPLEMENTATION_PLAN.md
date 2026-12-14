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

## Phase 1 — socle + endocrinologie (14 déc. 2026, VALIDÉE, EN LIGNE)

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

En production (14 déc.) : v121 passée et vérifiée (droits, RLS, branches) ; poussée 9798479.
Essai réel sur Ben Ali passé temporairement en Endocrinologue, patient « Fatima ESSAI Diabète » :
carte, suivi, fond d'œil « Fait », insuline, courbe, consultation et compte rendu — tout fonctionne.
Deux défauts trouvés et corrigés (6bf1f16, en ligne, vérifiés) : rubrique « Constantes » (virgule,
écart, dernière valeur de chaque chiffre, datée) ; compte rendu sans les questions de trame vides.
Ben Ali remis en Dentiste.

## Phase 2 — cardiologie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Cardiologie » : tension, fréquence, LDL, poids + IMC ; FEVG et INR dès qu'ils sont
  mesurés (5 ou 6 chiffres → trois par ligne) ;
- fiche « Facteurs de risque » (cases présent/absent + tabac) — le résumé ne cite que ce qui est
  présent ; fiche « Traitement antithrombotique » (AVK, AOD, antiagrégant, double ; molécule ; durée) ;
- **scores** (nouveau dans le socle, servira à toutes les branches) : CHA₂DS₂-VA (ESC 2024, sans
  le sexe ; seuils 1 et 2) et HAS-BLED (Pisters 2010 ; seuil 3). Total en direct, lecture et
  référence affichées, réponses gardées avec le total ; le recalcul repart du précédent, l'âge du
  dossier et les facteurs déjà notés pré-remplis ; l'ancien résultat reste affiché ;
- suivis activables : « sous AVK » (INR mensuel), « sous AOD » (créatinine annuelle) ;
- consultation de cardiologie : 11 rubriques dont « ECG et échocardiographie au cabinet » (colonne
  existante) ; 6 trames (douleur thoracique, HTA, FA, insuffisance cardiaque, palpitations/malaise,
  bilan préopératoire), chacune avec les questions de l'ECG et de l'écho.

Écarté, volontairement : SCORE2 (tables calibrées pour l'Europe, pas le Maroc — un chiffre faux
affiché avec assurance) ; import de tracés ECG/Holter/écho (aucune connexion aux appareils).
Licences : CHA₂DS₂-VA et HAS-BLED sont des scores publiés, libres d'usage — rien à vérifier.

Migration **v122** : ouverture de la branche (« cardiolog », pas « cardi » : le chirurgien cardiaque
reste hors branche). Aucune table, aucune ligne modifiée.

Tests : 8 tests cardio + cohérence de chaque configuration (336 au total, tout passe) ; v122
rejouée sur PGlite (19/19) ; build OK ; carte essayée dans le navigateur avec données fictives
(fiche, recalcul pré-rempli 2 → 3, HAS-BLED, téléphone 375 px).

En production (14 déc.) : v122 passée et vérifiée ; poussée 8b2e218. Essai réel sur Ben Ali passé
temporairement en Cardiologue, patiente « Karima ESSAI Cardio » (73 ans) : facteurs de risque,
CHA₂DS₂-VA pré-rempli (HTA + 65–74 ans = 2), suivi sous AVK, INR et FEVG, consultation et compte
rendu — tout fonctionne. Défaut trouvé : une seule trame se pose à la fois, la trame « ECG et
écho » remplaçait donc celle de la FA (motif et histoire perdus). Corrigé en phase 3 : les
questions de l'ECG et de l'écho sont dans chaque trame ; la 6e trame devient « Bilan
préopératoire ». Un test vérifie désormais que chaque trame a son motif. Ben Ali remis en Dentiste.

## Phase 3 — gynécologie-obstétrique (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Gynécologie » : poids + IMC, tension ; hémoglobine et hauteur utérine dès
  qu'elles sont mesurées ;
- fiche « Grossesse en cours » : la DDR (ou DDR corrigée) suffit — terme du jour calculé
  (« 28 SA + 0 j ») et date prévue d'accouchement (DDR + 280 j) ; gémellaire, particularités ;
  au-delà de 42 SA, la carte demande de mettre la fiche à jour ; bouton « Grossesse terminée » ;
- **suivi de grossesse sans bouton « Activer »** : il existe tant que la DDR est là. Six étapes
  placées d'elles-mêmes (bilan initial 0–14 SA, écho T1 11–13, morphologique 20–25, HGPO 24–28,
  écho T3 30–35, PV streptocoque B 34–38) ; s'affichent seulement les étapes en retard, celles dont
  la fenêtre est ouverte, et la prochaine ; « Fait » daté ou « Sans objet » ; un examen d'une
  grossesse précédente ne compte pas ;
- fiche « Gestité et parité » résumée « G3 P2 · 1 césarienne » ;
- fiche « Contraception » : méthode, depuis quand, date de changement (DIU, implant) — dépassée,
  elle est dite ;
- suivi activable « Dépistage gynécologique » : frottis ou HPV 3 ans, mammographie 2 ans ;
- consultation : rubrique « Échographie au cabinet » ; 6 trames (1re consultation de grossesse,
  suivi de grossesse, contraception, saignements ou douleurs pelviennes, ménopause, infertilité).

Ajouts au socle (serviront aux autres branches) : champ date dans les fiches, résumé calculé,
suivi « ancré » sur une date avec étapes à fenêtre, libellé de clôture propre à chaque fiche ;
la date d'une fiche se lit « noté le » (et non plus « depuis le »).

Écarté : partogramme et salle de naissance (la maternité) ; images de l'échographe (aucune
connexion) ; courbes de biométrie fœtale (références variables d'un échographiste à l'autre).
Arbitré par Asmaa (14 déc. 2026) : HGPO SEULEMENT EN CAS DE FACTEURS DE RISQUE. La fiche « Grossesse
en cours » porte « Facteurs de risque de diabète gestationnel : Aucun / Présents » (aide : IMC ≥ 25,
âge ≥ 35 ans, diabète chez un parent du 1er degré, diabète gestationnel ou bébé > 4 kg antérieurs) ;
l'étape HGPO 24–28 SA n'apparaît qu'avec « Présents », et le résumé de la grossesse le dit. Non
renseigné ou « Aucun » : pas d'HGPO (la glycémie à jeun du bilan initial reste le dépistage de toutes).
Test ajouté (437) ; vérifié dans le navigateur (5 étapes sans, HGPO « à faire d'ici le 20/12 » avec).

Migration **v123** : ouverture de la branche (« gynéco|obstétri » ; la sage-femme reste hors
branche). Aucune table, aucune ligne modifiée.

Tests : 10 tests gynéco (347 au total, tout passe) ; v123 rejouée sur PGlite (23/23) ; build OK ;
carte essayée dans le navigateur avec données fictives (Fait, Sans objet, contraception dépassée,
Grossesse terminée, téléphone 375 px).

En production (14 déc.) : v123 passée et vérifiée ; poussée ca07396. Essai réel sur Ben Ali passé
temporairement en Gynécologue, patiente « Salma ESSAI Grossesse » : DDR 15/06 → « 26 SA + 0 j ·
terme prévu le 22/03/2027 », G2 P1, étapes passées non notées en rouge puis notées à leur vraie
date, consultation « Grossesse — suivi » et compte rendu — tout fonctionne. Manque relevé : le
compte rendu ne disait pas le terme. Corrigé en phase 4 (fiches « datantes » reprises en tête des
constantes). Ben Ali remis en Dentiste.

## Phase 4 — pneumologie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Pneumologie » : VEMS (% de la théorique), VEMS/CVF, SpO₂, poids + IMC ; débit de
  pointe et index d'apnées-hypopnées dès qu'ils sont mesurés ;
- fiches « Tabagisme » (statut, paquets-années, autres expositions) et « Traitement inhalé » (fond,
  secours, technique d'inhalation vérifiée : correcte / à revoir) ; fiches facultatives « Ventilation
  (PPC) » et « Tuberculose en traitement » — un simple lien tant qu'elles ne servent pas ;
- questionnaires : ACT (asthme), CAT et mMRC (BPCO), Epworth (apnée) — chacun n'apparaît qu'avec son
  suivi activé (ou s'il a déjà servi) ;
- suivis : asthme (ACT 3 mois, spirométrie 1 an), BPCO (CAT 3 mois, spirométrie et vaccin
  antigrippal 1 an), apnée (Epworth et relevé d'observance PPC 1 an) ; « Calculer » ouvre le
  questionnaire ; tuberculose : mois de traitement en cours et bacilloscopies de fin de 2e, 5e et 6e
  mois placées depuis le début du traitement ;
- consultation : rubrique « Explorations au cabinet » ; 6 trames (asthme, BPCO, toux chronique,
  dyspnée, apnée du sommeil, tuberculose), chacune avec les questions de la spirométrie.

**Licences à vérifier avant mise en service** : ACT (QualityMetric/GSK), CAT (GSK), Epworth (Johns,
Mapi Research Trust). Le texte affiché suit la structure et le sens des versions françaises ; il
devra être remplacé par la version validée fournie avec la licence. mMRC : libre.

Ajouts au socle : scores rattachés à un suivi ; échéance « score » ; fiches facultatives ; plusieurs
suivis non activés regroupés en une ligne « Activer un suivi » (vaut aussi pour la cardiologie) ;
fiches « datantes » reprises dans la consultation (terme de grossesse, mois de tuberculose).

Écarté : connexion au spiromètre et au polygraphe ; calcul des valeurs théoriques (le spiromètre les
donne, et elles dépendent de l'origine ethnique).

Migration **v124** : ouverture de la branche (« pneumo|phtisio »). Aucune table, aucune ligne modifiée.

Tests : 10 tests pneumo (357 au total, tout passe) ; v124 rejouée sur PGlite (26/26) ; build OK ;
carte essayée dans le navigateur (Calculer → ACT pré-rempli, tuberculose ajoutée, BPCO activée,
téléphone 375 px).

En production (14 déc.) : v124 passée (Success, 2573 octets identiques) ; poussée 44c4c7c. Essai réel
sur Ben Ali passé temporairement en Pneumologue, patient « Driss ESSAI Asthme » : suivi de l'asthme
activé, ACT 17/25 calculé et enregistré, tabagisme, tuberculose (« 3e mois de traitement »,
bacilloscopie de fin de 2e mois signalée), mesures (VEMS 72 %, IMC 24,8), consultation « Tuberculose »
dont les constantes s'ouvrent sur la ligne de tuberculose, compte rendu « Pneumologue » conforme.
Ben Ali remis en Dentiste.

## Phase 5 — rhumatologie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Rhumatologie » : CRP, VS, douleur (EVA), poids + IMC ; uricémie, T-scores et
  vitamine D dès qu'ils sont mesurés ;
- fiches « Traitement de fond » (type, molécule et dose, date de début → « depuis le … (10 mois) ») et
  « Corticothérapie » (facultative) — toutes deux reprises en tête des constantes de la consultation ;
- DAS28 : schéma des 28 articulations (droite/gauche, douloureuse/gonflée), décompte automatique, VS ou
  CRP au choix (la dernière valeur du dossier pré-remplie), EVA du patient ; résultat à 2 décimales et
  lecture EULAR ; repart de zéro à chaque calcul ;
- BASDAI : six EVA de 0 à 10, formule publiée, seuil 4 ;
- suivis : polyarthrite (DAS28 et bilan de tolérance 3 mois, radios 1 an), spondyloarthrite (BASDAI
  3 mois, CRP 6 mois), biothérapie (tolérance 3 mois, dépistage tuberculose et grippe 1 an),
  ostéoporose (densitométrie 2 ans, vitamine D 1 an), goutte (uricémie 6 mois) ;
- consultation : rubrique « Échographie et gestes au cabinet » ; 6 trames (lombalgie/sciatique,
  polyarthrite, spondyloarthrite, arthrose, ostéoporose, goutte/arthrite aiguë).

Ajouts au socle : scores calculés par formule (sans « / max »), valeurs saisies bornées, schéma
articulaire, option « repartir de zéro », dernières mesures transmises au pré-remplissage.

Écarté : FRAX (outil protégé, à calculer sur le site officiel — rappelé dans la trame ostéoporose) ;
images d'échographie. DAS28 et BASDAI : formules publiées, pas de licence à demander.

Migration **v125** : ouverture de la branche (« rhumato »). Aucune table, aucune ligne modifiée.

Tests : 12 tests rhumato (369 au total, tout passe), dont les deux formules contrôlées à la main et
les seuils EULAR à la décimale ; v125 rejouée sur PGlite (29/29) ; build OK ; carte essayée dans le
navigateur. Défauts trouvés et corrigés à l'essai : deux clics rapides sur le schéma ne comptaient
qu'une articulation ; le choix VS/CRP affichait « +0 ».

En production (14 déc.) : v125 passée (Success, 2576 octets identiques) ; poussée c13a9fe. Essai réel
sur Ben Ali passé temporairement en Rhumatologue, patiente « Nadia ESSAI Polyarthrite » : mesures,
traitement de fond « depuis le 03/02/2026 (10 mois) », suivi de la polyarthrite activé, DAS28 avec la
VS du dossier pré-remplie, 4 douloureuses + 2 gonflées → 4,71 (contrôlé à la main), consultation
« Polyarthrite — suivi » et compte rendu « Rhumatologue ». Manques relevés : le DAS28 n'était pas
dans le compte rendu ; « Douleur : 6 /10 » au lieu de « 6/10 ». Corrigés en phase 6.
Ben Ali remis en Dentiste.

## Phase 6 — ophtalmologie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Ophtalmologie », tout ŒIL PAR ŒIL sur une même tuile : « Acuité visuelle corrigée
  OD 9/10 · OG 8/10 », « Pression intra-oculaire OD 16 · OG 17 mmHg » ; excavation papillaire (C/D) et
  pachymétrie dès qu'elles sont mesurées ; courbe à deux traits (OD bleu, OG gris) ;
- fiches « Correction optique » (OD, OG, addition, lunettes ou lentilles), « Traitement en cours »
  (collyres, PIO cible — facultative), « Cataracte opérée » (œil, date, implant → « OD opéré le
  01/12/2026 (J13) » — facultative) ; les trois reprises en tête de la consultation ;
- suivis : glaucome (PIO 4 mois, champ visuel et OCT 1 an), rétinopathie diabétique (fond d'œil 1 an),
  DMLA (acuité et OCT maculaire 2 mois), enfant (acuité 6 mois, cycloplégie 1 an) ; après cataracte :
  contrôles du lendemain (J1–J2), de la première semaine (J6–J10), du premier mois avec prescription
  des lunettes (J28–J45), placés d'eux-mêmes depuis la date d'opération ;
- consultation : rubrique « Examen ophtalmologique » et « Examens au cabinet » ; 6 trames (baisse de
  vision, contrôle de la vue adulte ou enfant, œil rouge, glaucome, rétinopathie diabétique,
  cataracte avant/après), chacune avec l'examen « (OD / OG) : » ligne par ligne.

Ajouts au socle : tuiles « couple de côtés » (OD/OG), unités « /10 » collées au chiffre, étapes
comptées en jours ; dans toutes les spécialités, le dernier résultat de chaque score est repris dans
la consultation (« DAS28 : 4,71 — Activité modérée », daté s'il n'est pas du jour).

Écarté : connexion aux appareils (réfractomètre, OCT, champ visuel), images, schéma du fond d'œil.

Migration **v126** : ouverture de la branche (« ophtalm » ; orthoptiste et opticien restent fermés).

Tests : 9 tests ophtalmo + 2 de reprise dans la consultation (381 au total, tout passe) ; v126 rejouée
sur PGlite (32/32) ; build OK ; carte essayée dans le navigateur (courbe à deux yeux, téléphone 375 px
— « OG 8/10 » qui se coupait en deux lignes, corrigé).

En production (14 déc.) : v126 passée (Success, 2601 octets identiques) ; poussée c08ad45. Essai réel
sur Ben Ali passé temporairement en Ophtalmologue, patient « Ahmed ESSAI Glaucome » : mesures
(« OD 8/10 · OG 5/10 », « OD 23 · OG 19 mmHg », C/D), collyres avec PIO cible, cataracte OG opérée le
02/12 (« J12 »), contrôle du lendemain noté le 03/12, suivi du glaucome activé, consultation
« Glaucome — suivi » et compte rendu « Ophtalmologue ». Amélioration relevée : six lignes de constantes
(AV OD, AV OG, PIO OD…) → regroupées par paire en phase 7. Ben Ali remis en Dentiste.

## Phase 7 — ORL (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — ORL » : perte auditive moyenne OREILLE PAR OREILLE sur une tuile (« OD 15 · OG 20 dB »),
  poids ; index d'apnées dès qu'il est mesuré ;
- fiches facultatives « Appareillage auditif » (côté, type, depuis quand → « Contour d'oreille des deux
  côtés · depuis le 10/06/2025 (18 mois) ») et « Aérateurs transtympaniques » (côté, date de pose →
  « En place des deux côtés · posés le 01/09/2026 (3 mois) »), reprises en tête de la consultation ;
- suivis : surdité (audiogramme 1 an), otite séromuqueuse (tympanométrie 3 mois, audiogramme 6 mois),
  ronflement et apnée (Epworth 1 an — le même texte que la pneumologie, même licence à vérifier) ;
  aérateurs : contrôles à 1, 6 et 12 mois placés depuis la date de pose, qui disparaissent quand la
  fiche est close (« Aérateurs tombés ou retirés ») ;
- consultation : « Examen ORL » et « Examens au cabinet » ; 6 trames (otalgie/otite, baisse d'audition
  et acouphènes, vertige, nez et sinus, gorge et voix, ronflement), chacune avec l'otoscopie
  « (OD / OG) : ».

Ajout au socle : dans la consultation, une mesure à deux côtés tient en une ligne (« Acuité visuelle
corrigée : OD 8/10 · OG 5/10 ») — vaut pour l'ophtalmologie.

Écarté : audiogramme fréquence par fréquence, images de nasofibroscopie ; SNOT-22 et THI
(questionnaires protégés).

Migration **v127** : ouverture de la branche — « ORL » en mot entier (\y…\y) et « oto-rhino » ;
orthophoniste et audioprothésiste restent fermés.

Tests : 8 tests ORL + 1 de regroupement par paire (391 au total, tout passe) ; v127 rejouée sur PGlite
(39/39, avec le vrai nom « ORL (Oto-rhino-laryngologiste) ») ; build OK ; carte essayée dans le
navigateur (Epworth qui apparaît avec le suivi du ronflement, appareillage, téléphone 375 px).

En production (14 déc.) : v127 passée (Success, 2707 octets identiques ; « ORL (Oto-rhino-laryngologiste) »
ouvert, orthophoniste fermé) ; poussée df2623a. Essai réel sur Ben Ali passé temporairement en ORL,
patient « Yassine ESSAI Otite » (5 ans) : perte auditive « OD 35 · OG 30 dB », aérateurs posés le 20/10
(contrôle à un mois signalé en retard), suivi de l'otite séromuqueuse, consultation et compte rendu
avec « Perte auditive moyenne : OD 35 dB · OG 30 dB » sur une ligne. Ben Ali remis en Dentiste.

## Phase 8 — urologie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Urologie » : PSA, débit maximal (Qmax), résidu post-mictionnel ; volume prostatique
  et créatinine dès qu'ils sont mesurés ;
- fiche « Sonde double J » (côté, pose, date limite de retrait) : « à retirer avant le … », « (dans 7
  jours) » à l'approche, puis « RETRAIT DÉPASSÉ » EN ROUGE sur la carte et en tête de la consultation ;
  « Sonde retirée » la clôt ;
- fiches facultatives « Cancer de la prostate » (ISUP, stade, prise en charge, depuis quand) et
  « Lithiase urinaire » (siège, taille, nature) ;
- questionnaires : IPSS (7 questions, libre d'usage) et IIEF-5 (licence à vérifier), chacun avec son
  suivi ;
- suivis : hypertrophie de prostate (IPSS 6 mois, PSA et débitmétrie 1 an), cancer de la prostate
  (PSA 6 mois, IRM 1 an), lithiase (imagerie et créatinine 1 an), dysfonction érectile (IIEF-5 6 mois) ;
- consultation : rubrique « Échographie et examens au cabinet » ; 6 trames (troubles urinaires, PSA
  élevé, colique néphrétique, hématurie, infection urinaire, dysfonction érectile).

Ajout au socle : une fiche peut s'afficher en rouge quand elle l'exige (`alerte`).

Défaut évité grâce à l'essai de la v128 : « Neurologue » contient « urolog » — un neurologue serait
passé en Cabinet complet avec l'interface d'urologie. « urolog » est désormais exigé en début de mot
(\burolog en JavaScript, \yurolog en SQL), testé des deux côtés.

Écarté : nomogrammes de risque, courbe de débitmétrie, calendrier mictionnel à l'écran.

Migration **v128** : ouverture de la branche (« \yurolog »). Aucune table, aucune ligne modifiée.

Tests : 8 tests urologie (400 au total, tout passe) ; v128 rejouée sur PGlite (42/42) ; build OK ;
carte essayée dans le navigateur (sonde en rouge, IPSS recalculé depuis « Calculer », sonde retirée,
téléphone 375 px).

En production (14 déc.) : poussée f1db0cd ; v128 passée (Success, 2749 octets identiques ; urologue
ouvert, NEUROLOGUE FERMÉ, psychiatre fermé). Essai réel sur Ben Ali passé temporairement en Urologue,
patient « Hassan ESSAI Prostate » (68 ans) : PSA 3,4, Qmax 8,5, résidu 120 ; sonde JJ gauche à retirer
avant le 10/12 → « RETRAIT DÉPASSÉ » en rouge (rgb 185,28,28) ; IPSS 15/35 ; consultation « Troubles
urinaires (prostate) » et compte rendu avec la sonde en première ligne. Ben Ali remis en Dentiste.

## Phase 9 — psychiatrie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Psychiatrie » : poids et tension ; lithiémie, glycémie, triglycérides dès qu'ils sont
  mesurés ;
- fiche « Traitement psychotrope » (molécules et posologie, depuis quand, observance), reprise en tête de
  la consultation ;
- fiche facultative « Risque suicidaire » (niveau, idées, plan de sécurité remis, entourage informé),
  datée, EN ROUGE si le risque est élevé ou s'il y a un plan ;
- questionnaires libres d'usage : PHQ-9 (dépression) et GAD-7 (anxiété), chacun avec son suivi. La
  question 9 du PHQ-9 (idées de mort) déclenche une ALERTE en rouge quel que soit le total, pendant le
  calcul, sur la carte et dans la consultation ;
- suivis : dépression (PHQ-9 chaque mois), troubles anxieux (GAD-7 tous les 3 mois), lithium
  (lithiémie, créatinine, TSH tous les 6 mois), antipsychotique (poids et tension 3 mois ; glycémie,
  lipides, ECG 1 an) ;
- consultation : « Entretien », « Examen psychiatrique », « Évaluation du risque » ; 6 trames (première
  consultation, épisode dépressif, troubles anxieux, bipolaire, psychose, addictions), chacune avec la
  ligne « Risque suicidaire ».

Ajout au socle : un questionnaire peut porter une alerte tirée d'une réponse précise (`alerte`).

Écarté : MADRS et échelles protégées, diagnostic proposé, « score de risque suicidaire » calculé.

Migration **v129** : ouverture de la branche (« psychiatr » : psychiatre, pédopsychiatre,
neuropsychiatre ; psychologue, psychomotricien, psychothérapeute fermés). Aucune table modifiée.

Tests : 9 tests psychiatrie (410 au total, tout passe) ; v129 rejouée sur PGlite (47/47) ; build OK ;
carte essayée dans le navigateur (risque en rouge, alerte question 9 qui apparaît et disparaît pendant
le calcul, téléphone 375 px).

En production (14 déc.) : poussée 1f600d8 ; v129 passée (Success, 2840 octets identiques ; psychiatre et
pédopsychiatre ouverts, psychologue et oncologue fermés). Essai réel sur Ben Ali passé temporairement en
Psychiatre, patiente « Samira ESSAI Dépression » (41 ans) : traitement, risque modéré, PHQ-9 11/27 avec
question 9 positive, compte rendu complet. Ben Ali remis en Dentiste.

Défaut trouvé par cet essai, commun à toutes les branches : la tension sortait en deux lignes
(« Tension systolique : 118 mmHg », « Tension diastolique : 74 mmHg »). Corrigé dans le socle
(`ligneFraction`) : « Tension : 118/74 mmHg — précédente : 125/80 le 01/06/2026 ». Part avec la phase 10.

## Phase 10 — oncologie (14 déc. 2026, VALIDÉE, EN LIGNE)

Livré :
- carte « Suivi — Oncologie » : poids, neutrophiles (PNN), plaquettes, hémoglobine ; ACE, CA 15-3,
  CA 125, CA 19-9 dès qu'ils sont mesurés ;
- fiche « Diagnostic » (localisation, histologie, TNM, stade, date du diagnostic, RCP) en tête de la
  consultation ; fiche facultative « Radiothérapie » (site, dose, dates) ;
- ECOG (domaine public) ;
- **cures de chimiothérapie** (décision d'Asmaa : calcul complet, validé et signé) :
  - 16 protocoles usuels (AC, EC, FEC, paclitaxel, docétaxel, TC, trastuzumab, mFOLFOX6, FOLFIRI,
    XELOX, capécitabine, carboplatine-paclitaxel, cisplatine-pémétrexed, carboplatine-étoposide,
    cisplatine hebdomadaire, gemcitabine) + « Autre protocole » ; doses de RÉFÉRENCE, toutes
    modifiables ligne par ligne ;
  - surface de Mosteller, clairance de Cockcroft-Gault (créatinine en mg/L), carboplatine par Calvert
    (DFG plafonné à 125 mL/min), doses en mg/m², mg/kg, AUC ou dose fixe, réduction de 10 à 50 %,
    capécitabine arrondie au comprimé de 150 mg ;
  - bilan pré-cure signalé EN ROUGE sans bloquer : PNN < 1 500, plaquettes < 100 000, NFS absente ou
    de plus de 7 jours, créatinine absente ou de plus d'un mois avec un sel de platine, clairance
    < 60 sous cisplatine, poids à ±10 % de la cure 1, surface > 2,2 m², cure avant la fin du cycle ;
  - rien ne s'enregistre sans la case « J'ai vérifié… » puis « Valider et signer » ; une cure signée
    ne se modifie pas, elle s'annule ; la suivante reprend protocole et réductions ;
  - le poids (taille, créatinine) retapé pour la cure rejoint le dossier comme mesure du jour ;
  - page imprimable « Prescription de chimiothérapie » (en-tête du cabinet, paramètres, doses, bilan
    et alertes, mention de la signature datée et heurée ; « PRESCRIPTION ANNULÉE » si annulée) ;
  - la dernière cure et ses doses en tête de la consultation ;
- suivis : surveillance après traitement (marqueurs 3 mois, imagerie 6 mois), surveillance cardiaque
  (FEVG 3 mois) ;
- consultation : « Tolérance et toxicités » (grade CTCAE), « Décision » ; 6 trames (première
  consultation, avant une cure, toxicité, surveillance, douleur et soins de support, annonce).

Écarté : posologies imposées par le logiciel, plafonnement automatique de la surface, toxicités
cotées à l'écran (texte libre dans la trame), radiothérapie dosimétrique.

Migration **v130** : ouverture de la branche (« oncolog|cancérolog » ; hématologue, radiologue
fermés). Aucune table modifiée.

Tests : 15 tests oncologie, toutes les doses vérifiées à la main (426 au total, tout passe) ; v130
rejouée sur PGlite (52/52) ; build OK ; calcul essayé dans le navigateur (mFOLFOX6 1,88 m² → 160 mg ;
réduction 20 % et poids 71 kg → 125 mg ; XELOX capécitabine 1 950 mg par prise ; alertes PNN et
créatinine ; cure 2 qui reprend la réduction et signale J0 ; annulation ; téléphone 375 px).

En production (14 déc.) : poussée 8e52213 ; v130 passée (Success, 2959 octets identiques ; oncologue et
cancérologue ouverts, hématologue fermé). Essai réel sur Ben Ali passé temporairement en Oncologue,
patient « Rachid ESSAI Côlon » (58 ans, 76 kg, 175 cm, créatinine 10 mg/L) : diagnostic pT3 N1 M0
stade III ; cure 1 mFOLFOX6 signée — surface 1,92 m², clairance 87 mL/min, oxaliplatine 163 mg,
acide folinique 768 mg, 5-FU 768 + 4 608 mg (vérifiés à la main) ; prescription imprimable conforme
(en-tête, paramètres, doses, bilan, « signée par Dr. Mohammed Ben Ali le 14/12/2026 à 12 h 57 ») ;
consultation « Avant une cure » et compte rendu avec la cure et ses doses. Ben Ali remis en Dentiste.

⚠ À faire relire par un oncologue avant usage réel : les 16 protocoles et leurs doses de référence.

## Phase 11 — compléments de pédiatrie (14 déc. 2026, VALIDÉE, EN LIGNE)

La pédiatrie avait déjà ses courbes OMS (âge corrigé du prématuré), le calendrier vaccinal et les
repères de développement. Ajouté, au pédiatre et au généraliste, sous le calendrier vaccinal :
- **Dépistages par âge** : TSH et audition néonatales, reflet rouge, hanches, strabisme (8–12 mois),
  hémoglobine (9–12 mois), première visite dentaire (1–3 ans), tension (3–4 ans, puis chaque année),
  scoliose (10–14 ans). La carte ne montre que l'essentiel (en retard en rouge, à faire maintenant,
  le prochain) ; « Fait » d'un clic, annulable ; un dépistage oublié depuis plus d'un an passe en
  « non renseigné » (pas de rouge pour la maternité d'un enfant de 10 ans vu pour la première fois).
  Enregistré dans `suivi_specialite` (type 'depistage') : aucune migration.
- **Doses au poids** : paracétamol, ibuprofène, amoxicilline, amoxicilline-acide clavulanique,
  céfixime, azithromycine, prednisolone ; mg par prise, rythme, mg par jour, mL de la forme
  choisie ; dose de référence et nombre de prises modifiables ; plafond adulte ; ibuprofène signalé
  avant 3 mois ; poids daté, signalé s'il a plus d'un mois avant 2 ans (trois mois après).

Tests : 10 tests (436 au total, tout passe) ; build OK ; cartes essayées dans le navigateur
(paracétamol 8,9 kg → 134 mg = 5,6 mL ; amoxicilline 10 kg en 2 prises → 400 mg = 8 mL ; « Fait »
puis annulation ; téléphone 375 px).

En production (14 déc.) : poussée 8069974 sur accord d'Asmaa. Essai réel sur Ben Ali passé
temporairement en Pédiatre, enfant fictif « Lina ESSAI Nourrisson » (10 mois) : les deux cartes
s'affichent dans l'onglet Croissance ; « Fait » pour l'audition et la TSH, toujours notés après
rechargement ; annulation de la TSH (elle repasse en retard) ; paracétamol 8,9 kg → 134 mg = 5,6 mL.
Défaut trouvé : une pesée enregistrée dans les constantes n'apparaissait dans le champ des doses
qu'après rechargement → corrigé (2a73e82, 436 tests, build OK), mis en ligne sur accord d'Asmaa et
vérifié en production (nouvelle pesée 9,1 kg → champ rempli aussitôt, 137 mg = 5,7 mL).
Ben Ali remis en Dentiste.

## Tests globaux de fin de chantier (14 déc. 2026, en production)

Ben Ali passé tour à tour dans chacune des 10 spécialités ouvertes ; pour chacune, le patient fictif
de la branche ouvert (carte « Suivi — … ») puis une nouvelle consultation (en-tête « Constantes et
résultats ») : endocrinologie, cardiologie, gynécologie, pneumologie, rhumatologie, ophtalmologie,
ORL, urologie, psychiatrie, oncologie — toutes conformes, aucune erreur dans la console. La tension
sort sur une ligne en production (« Tension : 132/80 mmHg — précédente : 142/86 le 12/08/2026 »).
Non-régression : la dermatologie garde sa propre interface (pas de carte de suivi), le dentiste son
schéma dentaire. Ben Ali remis en Dentiste.

## Suivi

- [x] Phase 0 — 14 déc. 2026
- [x] Phase 1 — socle + endocrinologie — validée, en ligne (14 déc. 2026)
- [x] Phase 2 — cardiologie — validée, en ligne (14 déc. 2026)
- [x] Phase 3 — gynécologie — validée, en ligne (14 déc. 2026)
- [x] Phase 4 — pneumologie — validée, en ligne (14 déc. 2026)
- [x] Phase 5 — rhumatologie — validée, en ligne (14 déc. 2026)
- [x] Phase 6 — ophtalmologie — validée, en ligne (14 déc. 2026)
- [x] Phase 7 — ORL — validée, en ligne (14 déc. 2026)
- [x] Phase 8 — urologie — validée, en ligne (14 déc. 2026)
- [x] Phase 9 — psychiatrie — validée, en ligne (14 déc. 2026)
- [x] Phase 10 — oncologie — validée, en ligne (14 déc. 2026)
- [x] Phase 11 — compléments de pédiatrie — en ligne (14 déc. 2026), correctif compris

## Compléments GestiCab (15 déc. 2026)

Les sept écarts relevés en comparant avec GestiCab, comblés sans migration (tout
passe par `suivi_specialite` et `vital_signs`) :

1. **Psychiatrie — discrétion** : la spécialité n'apparaît plus dans les
   e-mails au patient ni sur la page d'annulation (psychiatrie, psychologie,
   psychothérapie, addictologie, sexologie — `lib/discretion.ts`). Si le
   médecin a une secrétaire et n'a pas activé le mode confidentiel, un bandeau
   le lui signale dans la carte de suivi.
2. **Chirurgie ORL / urologie** : fiche « Intervention chirurgicale » (date du
   bloc, lieu, consultation d'anesthésie, bilan, consentement), en rouge à
   7 jours du bloc s'il manque une pièce ; contrôles J8 et M1 après le bloc ;
   consentement éclairé imprimable (`/specialite/consentement`) — texte À
   FAIRE RELIRE par un chirurgien.
3. **Ophtalmologie** : ordonnance de lunettes imprimable (`/specialite/lunettes`)
   tirée de la fiche « Correction », avec type de verres et écart pupillaire.
4. **ORL — audiogramme** : saisie 2 × 6 fréquences, graphique (OD rouge, OG
   bleu, précédent en pointillé), moyenne BIAP et degré de surdité ; la moyenne
   alimente la tuile « Perte auditive moyenne ».
5. **Rhumatologie** : rythme et date de la dernière injection de biothérapie
   → « prochaine injection le … », en rouge au-delà de 7 jours de retard ;
   registre des infiltrations avec alerte à 3 infiltrations de la même
   articulation en 12 mois.
6. **Pneumologie** : plan d'action écrit de l'asthme (zones verte / orange /
   rouge) imprimable (`/specialite/plan-asthme`), seuils de débit de pointe à
   80 % et 50 % du meilleur.
7. **Ordonnances types** : « Mes modèles » ouvert aux dix branches, avec des
   catégories propres à chacune (HTA, fibrillation atriale, insuffisance
   cardiaque… en cardiologie). Aucun modèle n'est livré pré-rempli : le
   médecin écrit les siens, comme en gastro, dentaire et dermatologie.
