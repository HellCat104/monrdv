# Tester la sécurité de la base — ce qu'il faut créer

MonRDV n'a **pas de base de test**. Les tests automatiques (`npm test`)
vérifient la logique pure (synthèse, historique des dents, imagerie,
préparation de consultation), mais **pas** les règles de sécurité de la
base : isolation entre cabinets, droits des secrétaires, journaux
append-only. Ces règles vivent dans PostgreSQL (RLS, déclencheurs) et ne se
testent que contre une vraie base.

## Ce qu'il faut

1. **Un second projet Supabase, dédié aux tests.** Jamais la production : les
   tests créent et suppriment des cabinets et des patients.
2. **Les migrations rejouées dessus**, de `schema.sql` à la dernière, dans
   l'ordre de `ORDRE-DES-MIGRATIONS.md`.
3. **Trois comptes de test** : un dentiste A, un dentiste B (un autre
   cabinet), une secrétaire de A. Mots de passe générés, rangés dans un
   `.env.test` jamais commité.
4. **Ses clés** (`SUPABASE_TEST_URL`, `SUPABASE_TEST_ANON_KEY`,
   `SUPABASE_TEST_SERVICE_KEY`) dans `.env.test`.

## Les tests à écrire alors (scripts/tests/securite.test.mjs)

| Test | Ce qu'il prouve |
|---|---|
| A crée un patient ; B lit `patients` par son id | B reçoit 0 ligne |
| B lit `dental_charts`, `consultations`, `prescriptions`, `patient_documents` du patient de A | 0 ligne partout |
| B appelle `/api/dentaire/dent`, `/visites`, `/cloture` avec le patient ou le rdv de A | 404 |
| B insère une note avec `patient_id` = patient de A | refus (déclencheur v43) |
| La secrétaire de A appelle `/api/dentaire/*` | 404 (pas de compte médecin) |
| Mise à jour d'une ligne `tooth_history` | refus (append-only v55 + v100) |
| Ligne `tooth_history` sans changement d'état, de face ni de nature | refus (contrainte v100) |

## Plusieurs dentistes dans un même cabinet

Ce test n'a pas d'objet aujourd'hui : **un compte médecin = un cabinet**.
Deux dentistes ne partagent pas de patients. Le jour où le cabinet deviendra
une entité à part entière (plusieurs praticiens, rôle assistant), ces tests
seront le filet indispensable avant de réécrire les ~130 règles de sécurité.

## Journal des modifications médicales (v106), ordonnances versionnées (v107) et documents retirés (v108) — `supabase/tests/journal_medical.sql`

Script prêt, **à lancer sur la base de test seulement** (SQL Editor du projet
de test → coller → Run). Il crée deux cabinets fictifs dans une transaction
annulée à la fin, et affiche un tableau « réussi / ÉCHEC / à venir ».

| N° | Ce qu'il prouve |
|---|---|
| 1 | Créer une note produit un événement « création », au nom du médecin |
| 2 | Modifier une note garde l'ancienne valeur ; une trace par séance d'écriture |
| 3 | Finaliser une ordonnance : heure, auteur et empreinte posés par la base (une fausse date est écrasée) |
| 4 | Ordonnance finalisée : modifier le texte, revenir en brouillon, supprimer, annuler sans motif → refusé (navigateur et serveur) |
| 5 | Corriger crée une version 2 liée, motif obligatoire ; la 1 devient « remplacée » à la finalisation de la 2, pas avant ; pas de seconde correction de la même version |
| 6 | La version remplacée reste intacte (empreinte vérifiée) et ne se supprime pas |
| 7 | Retirer une allergie garde l'ancienne valeur et le motif « erronée » |
| 8 | Modifier une dent ne journalise que cette dent |
| 9 | Une écriture sur une version périmée du schéma dentaire ne passe pas, sans trace |
| 10 | Supprimer, modifier, vider ou remplir à la main le journal : refusé (serveur comme navigateur) |
| 11 | Le médecin B ne lit pas le journal du patient de A |
| 12 | La secrétaire ne lit ni le journal ni les notes médicales |
| 13 | L'auteur consigné est le vrai : l'en-tête « auteur » n'est cru que du serveur |
| 14 | L'événement est daté par le serveur, même si le client antidate la donnée |
| 15 | Une erreur en cours d'écriture ne laisse ni donnée sans trace, ni trace sans donnée |
| 16 | Une fusion de doublons reporte le journal sur la fiche conservée |
| 17 | Retirer un document sans motif : refusé par la base (v108) |
| 18 | Retrait avec motif : date et auteur posés par la base (non falsifiables), motif et raison au journal |
| 19 | Un document retiré ne se modifie pas ; il se remet dans le dossier, et la remise est tracée sans reprendre le motif |
| 20 | Effacement définitif d'un document : refusé au médecin comme au serveur |
| 21 | Un autre cabinet ne peut pas retirer le document |
| 22 | Allergie effacée depuis le navigateur avec un motif : motif et raison au journal, ancienne valeur gardée |
| 23 | La suppression de la fiche emporte ses documents sans blocage |

Limite connue : le test 9 prouve la règle de la base (mise à jour
conditionnée par la version) dans une seule session ; deux sessions
réellement simultanées se testent depuis l'application (deux onglets).
