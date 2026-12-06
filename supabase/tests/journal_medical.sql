-- ============================================================================
-- TESTS DE LA BASE — journal des modifications médicales (migration v106)
--
-- ⚠ À LANCER SUR UNE BASE DE TEST UNIQUEMENT (voir supabase/TESTS-BASE.md).
--   Jamais sur la production : le script crée deux cabinets fictifs.
--
-- Tout se passe dans UNE transaction annulée à la fin (ROLLBACK) : la base
-- de test ressort telle qu'elle était entrée. Le tableau des résultats
-- s'affiche juste avant l'annulation.
--
-- Les rôles sont SIMULÉS comme PostgREST les pose : `set local role` +
-- `request.jwt.claims` (et `request.headers` pour l'en-tête du serveur).
--
-- Les numéros suivent la liste de la mission (phase 7). Suppose les
-- migrations v106 (journal), v107 (ordonnances versionnées) et v108
-- (documents retirés) passées. Tests 17 à 23 : lot 4.
-- ============================================================================

begin;

select set_config('request.jwt.claims', '', true);
select set_config('request.headers', '', true);

create temp table resultats (n int, test text, ok boolean, detail text);

-- ── Données fictives ────────────────────────────────────────────────────────
-- Cabinet A (médecin + secrétaire), cabinet B (un autre médecin).

insert into public.doctors (id, name, email, slug) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Dr Test A', 'journal-a@test.invalid', 'journal-test-a'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Dr Test B', 'journal-b@test.invalid', 'journal-test-b');

insert into public.cabinet_staff (doctor_id, email, name, status) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'journal-s@test.invalid', 'Secrétaire Test', 'active');

insert into public.patients (id, doctor_id, first_name, last_name, phone, allergies) values
  ('aaaaaaaa-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000001', 'Patient', 'A', '0600000001', 'Pénicilline, Aspirine'),
  ('aaaaaaaa-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000002', 'Patient', 'B', '0600000002', null);

-- Les identités simulées (posées telles que PostgREST les pose) :
--   A = médecin du cabinet A, B = médecin du cabinet B,
--   S = secrétaire de A, SERVEUR = le serveur (service_role).

-- ── 1. Création d'une consultation → un événement ──────────────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
insert into public.consultation_notes (id, doctor_id, patient_id, note)
values ('aaaaaaaa-0000-4000-8000-000000000021', 'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000011', 'Angine. Amoxicilline.');
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 1, 'Création d''une note → événement « création »',
       count(*) = 1,
       string_agg(action || ' / ' || acteur_role || ' / ' || coalesce(acteur_email, '∅'), '; ')
  from public.journal_medical
 where entite_id = 'aaaaaaaa-0000-4000-8000-000000000021'
   and action = 'creation' and entite = 'note' and acteur_role = 'medecin'
   and acteur_email = 'journal-a@test.invalid';

-- ── 2. Modification d'une note → l'ancienne valeur est conservée ───────────
-- La note est créée par un autre auteur (ici l'éditeur SQL), pour que la
-- modification du médecin ne tombe pas dans sa propre « séance d'écriture ».

insert into public.consultation_notes (id, doctor_id, patient_id, note)
values ('aaaaaaaa-0000-4000-8000-000000000022', 'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000011', 'Version 1');

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
update public.consultation_notes set note = 'Version 2' where id = 'aaaaaaaa-0000-4000-8000-000000000022';
-- Deuxième retouche dans la même séance : regroupée (décision du 6 déc.).
update public.consultation_notes set note = 'Version 3' where id = 'aaaaaaaa-0000-4000-8000-000000000022';
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 2, 'Modification d''une note → avant/après conservés, une trace par séance',
       count(*) = 1 and bool_and(avant ->> 'note' = 'Version 1' and apres ->> 'note' = 'Version 2'),
       string_agg(coalesce(avant ->> 'note', '∅') || ' → ' || coalesce(apres ->> 'note', '∅'), '; ')
  from public.journal_medical
 where entite_id = 'aaaaaaaa-0000-4000-8000-000000000022' and action = 'modification';

-- ── 3. Finalisation d'une ordonnance ──────────────────────────────────────
-- Le médecin envoie une fausse date de finalisation : la base l'écrase par
-- la sienne, et relève l'empreinte du texte.

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
insert into public.prescriptions (id, doctor_id, patient_id, content)
values ('aaaaaaaa-0000-4000-8000-000000000031', 'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000011', 'Amoxicilline 1 g — 1 cp x3/j, 7 jours');
select set_config('test.t3_avant', clock_timestamp()::text, true);
update public.prescriptions
   set statut = 'finalisee', finalisation_origine = 'impression', finalisee_le = '2000-01-01T00:00:00Z'
 where id = 'aaaaaaaa-0000-4000-8000-000000000031';
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 3, 'Finalisation : statut, heure et empreinte posés par la base, événement au journal',
       p.statut = 'finalisee'
   and p.finalisee_le >= current_setting('test.t3_avant')::timestamptz
   and p.empreinte = encode(sha256(convert_to(p.content, 'UTF8')), 'hex')
   and p.finalisation_origine = 'impression'
   and p.finalisee_par_role = 'medecin'
   and (select count(*) from public.journal_medical j
         where j.entite_id = p.id::text and j.action = 'finalisation' and j.acteur_role = 'medecin') = 1,
       p.statut || ' / ' || coalesce(p.finalisee_le::text, '∅')
  from public.prescriptions p where p.id = 'aaaaaaaa-0000-4000-8000-000000000031';

-- ── 4. Modifier directement une ordonnance finalisée ───────────────────────
-- Refusé au médecin (navigateur) comme au serveur ; la suppression aussi.

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
do $$
declare refus int := 0;
begin
  begin
    update public.prescriptions set content = 'Amoxicilline 500 mg' where id = 'aaaaaaaa-0000-4000-8000-000000000031';
  exception when others then refus := refus + 1; end;
  begin
    update public.prescriptions set statut = 'brouillon' where id = 'aaaaaaaa-0000-4000-8000-000000000031';
  exception when others then refus := refus + 1; end;
  begin
    delete from public.prescriptions where id = 'aaaaaaaa-0000-4000-8000-000000000031';
  exception when others then refus := refus + 1; end;
  begin
    update public.prescriptions set statut = 'annulee' where id = 'aaaaaaaa-0000-4000-8000-000000000031';  -- sans motif
  exception when others then refus := refus + 1; end;
  perform set_config('test.t4_medecin', refus::text, true);
end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare refus int := 0;
begin
  begin
    update public.prescriptions set content = 'Falsifiée' where id = 'aaaaaaaa-0000-4000-8000-000000000031';
  exception when others then refus := refus + 1; end;
  perform set_config('test.t4_serveur', refus::text, true);
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 4, 'Ordonnance finalisée : texte, statut, suppression, annulation sans motif → refusés',
       current_setting('test.t4_medecin') = '4' and current_setting('test.t4_serveur') = '1'
   and (select content from public.prescriptions where id = 'aaaaaaaa-0000-4000-8000-000000000031')
       = 'Amoxicilline 1 g — 1 cp x3/j, 7 jours',
       'médecin : ' || current_setting('test.t4_medecin') || '/4, serveur : ' || current_setting('test.t4_serveur') || '/1';

-- ── 5. Correction : une nouvelle version liée ──────────────────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
do $$
begin
  begin  -- sans motif : refusé
    insert into public.prescriptions (doctor_id, patient_id, content, remplace_id)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000011',
            'Sans motif', 'aaaaaaaa-0000-4000-8000-000000000031');
    perform set_config('test.t5_sans_motif', 'accepté', true);
  exception when others then
    perform set_config('test.t5_sans_motif', 'refusé', true);
  end;
end $$;
insert into public.prescriptions (id, doctor_id, patient_id, content, remplace_id, motif_correction, version)
values ('aaaaaaaa-0000-4000-8000-000000000032', 'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000011', 'Amoxicilline 500 mg — 1 cp x3/j, 7 jours',
        'aaaaaaaa-0000-4000-8000-000000000031', 'Erreur de posologie', 99);
select set_config('test.t5_v1_pendant',
  (select statut from public.prescriptions where id = 'aaaaaaaa-0000-4000-8000-000000000031'), true);
update public.prescriptions set statut = 'finalisee' where id = 'aaaaaaaa-0000-4000-8000-000000000032';
do $$
begin
  begin  -- deuxième correction de la version 1 : refusée
    insert into public.prescriptions (doctor_id, patient_id, content, remplace_id, motif_correction)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000011',
            'Autre', 'aaaaaaaa-0000-4000-8000-000000000031', 'Doublon');
    perform set_config('test.t5_doublon', 'accepté', true);
  exception when others then
    perform set_config('test.t5_doublon', 'refusé', true);
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 5, 'Correction : version 2 liée, la 1 reste valable jusqu''à la finalisation, puis « remplacée »',
       v2.version = 2 and v2.racine_id = v1.id and v2.statut = 'finalisee'
   and current_setting('test.t5_v1_pendant') = 'finalisee'
   and v1.statut = 'remplacee'
   and current_setting('test.t5_sans_motif') = 'refusé'
   and current_setting('test.t5_doublon') = 'refusé'
   and (select count(*) from public.journal_medical j
         where j.entite_id = v1.id::text and j.action = 'correction'
           and j.motif = 'Erreur de posologie' and j.motif_type = 'correction') = 1
   and (select count(*) from public.journal_medical j
         where j.entite_id = v2.id::text and j.action = 'finalisation'
           and j.version_precedente_id = v1.id) = 1,
       'v2 : version ' || v2.version || ', v1 : ' || v1.statut
         || ', sans motif : ' || current_setting('test.t5_sans_motif')
         || ', 2e correction : ' || current_setting('test.t5_doublon')
  from public.prescriptions v1, public.prescriptions v2
 where v1.id = 'aaaaaaaa-0000-4000-8000-000000000031' and v2.id = 'aaaaaaaa-0000-4000-8000-000000000032';

-- ── 6. L'ancienne version reste imprimable à l'identique ─────────────────
-- (L'ordonnance n'est pas un fichier stocké : elle s'imprime depuis son texte.
-- Ce texte, figé et vérifiable par son empreinte, EST la pièce conservée.)

do $$
begin
  begin
    delete from public.prescriptions where id = 'aaaaaaaa-0000-4000-8000-000000000031';
    perform set_config('test.t6_suppr', 'accepté', true);
  exception when others then
    perform set_config('test.t6_suppr', 'refusé', true);
  end;
end $$;

insert into resultats
select 6, 'Version remplacée conservée : texte intact, empreinte vérifiée, suppression refusée',
       content = 'Amoxicilline 1 g — 1 cp x3/j, 7 jours'
   and empreinte = encode(sha256(convert_to(content, 'UTF8')), 'hex')
   and current_setting('test.t6_suppr') = 'refusé',
       'suppression : ' || current_setting('test.t6_suppr')
  from public.prescriptions where id = 'aaaaaaaa-0000-4000-8000-000000000031';

-- ── 7. Retrait d'une allergie, avec son motif ──────────────────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
select set_config('monrdv.motif', '{"motif":"Test de provocation négatif","type":"erronee"}', true);
update public.patients set allergies = 'Pénicilline' where id = 'aaaaaaaa-0000-4000-8000-000000000011';
select set_config('monrdv.motif', '', true);
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 7, 'Allergie retirée → ancienne valeur et motif « erronée » conservés',
       count(*) = 1 and bool_and(avant ->> 'allergies' = 'Pénicilline, Aspirine'
                                 and motif_type = 'erronee' and 'allergies' = any(champs)),
       string_agg(coalesce(avant ->> 'allergies', '∅') || ' / ' || coalesce(motif_type, '∅'), '; ')
  from public.journal_medical
 where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011' and entite = 'dossier' and action = 'modification';

-- ── 8. Une dent modifiée → seule cette dent apparaît ───────────────────────

insert into public.dental_charts (patient_id, doctor_id, teeth, updated_at)
values ('aaaaaaaa-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000001',
        '{"11":{"s":"saine"},"16":{"s":"carie"}}', '2026-01-01T00:00:00Z');

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
update public.dental_charts
   set teeth = '{"11":{"s":"saine"},"16":{"s":"obturation"}}', updated_at = clock_timestamp()
 where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011' and updated_at = '2026-01-01T00:00:00Z';
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 8, 'Dent 16 modifiée → l''événement ne porte que la dent 16',
       count(*) = 1 and bool_and(champs = array['teeth.16']
                                 and avant -> 'teeth' -> '16' ->> 's' = 'carie'
                                 and apres -> 'teeth' -> '16' ->> 's' = 'obturation'),
       string_agg(array_to_string(champs, ','), '; ')
  from public.journal_medical
 where table_source = 'dental_charts' and patient_id = 'aaaaaaaa-0000-4000-8000-000000000011'
   and action = 'modification';

-- ── 9. Deux utilisateurs sur le même schéma ────────────────────────────────
-- Le second enregistre sur la version qu'il avait sous les yeux (celle du
-- 1er janvier), déjà remplacée par le test 8 : la mise à jour ne touche
-- AUCUNE ligne (l'écran affiche « Le schéma a été modifié ailleurs »), et
-- rien n'est journalisé pour lui.

do $$
declare n int;
begin
  update public.dental_charts
     set teeth = '{"11":{"s":"extraction"}}', updated_at = clock_timestamp()
   where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011' and updated_at = '2026-01-01T00:00:00Z';
  get diagnostics n = row_count;
  perform set_config('test.t9', n::text, true);
end $$;

insert into resultats
select 9, 'Écriture concurrente sur une version périmée → refusée, sans trace',
       current_setting('test.t9') = '0'
         and (select teeth -> '16' ->> 's' from public.dental_charts
               where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011') = 'obturation'
         and (select count(*) from public.journal_medical
               where table_source = 'dental_charts' and apres::text like '%extraction%') = 0,
       'lignes touchées : ' || current_setting('test.t9');

-- ── 10. Supprimer ou modifier un événement du journal ──────────────────────

set local role service_role;
do $$
declare refus int := 0;
begin
  begin
    delete from public.journal_medical where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011';
  exception when others then refus := refus + 1; end;
  begin
    update public.journal_medical set motif = 'falsifié' where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011';
  exception when others then refus := refus + 1; end;
  begin
    truncate public.journal_medical;
  exception when others then refus := refus + 1; end;
  perform set_config('test.t10_serveur', refus::text, true);
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
do $$
declare refus int := 0;
begin
  begin
    delete from public.journal_medical where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011';
  exception when others then refus := refus + 1; end;
  begin
    insert into public.journal_medical (cabinet_id, patient_id, entite, table_source, entite_id, action, acteur_role, origine)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000011',
            'note', 'consultation_notes', 'x', 'creation', 'medecin', 'interface');
  exception when others then refus := refus + 1; end;
  perform set_config('test.t10_medecin', refus::text, true);
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 10, 'Suppression / modification / vidage / ajout manuel du journal → refusés',
       current_setting('test.t10_serveur') = '3' and current_setting('test.t10_medecin') = '2'
         and (select count(*) from public.journal_medical where motif = 'falsifié') = 0,
       'serveur : ' || current_setting('test.t10_serveur') || '/3 refusés, médecin : '
         || current_setting('test.t10_medecin') || '/2 refusés';

-- ── 11. Le journal d'un autre cabinet ──────────────────────────────────────
-- Le navigateur n'a AUCUN droit sur la table (ni lecture, ni écriture) :
-- seule la route serveur la lit, après avoir vérifié le cabinet.

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000102","email":"journal-b@test.invalid"}', true);
do $$
declare n int;
begin
  begin
    select count(*) into n from public.journal_medical
     where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011';
    perform set_config('test.t11', 'lu:' || n, true);
  exception when insufficient_privilege then
    perform set_config('test.t11', 'refus', true);
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 11, 'Médecin B lit le journal du patient de A → refus',
       current_setting('test.t11') = 'refus', current_setting('test.t11');

-- ── 12. La secrétaire ──────────────────────────────────────────────────────
-- Elle ne lit pas le journal (même son propre cabinet : réservé au médecin),
-- et ne peut pas lire les notes médicales par le navigateur.

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000103","email":"journal-s@test.invalid"}', true);
do $$
declare n int;
begin
  begin
    select count(*) into n from public.journal_medical;
    perform set_config('test.t12_journal', 'lu:' || n, true);
  exception when insufficient_privilege then
    perform set_config('test.t12_journal', 'refus', true);
  end;
  select count(*) into n from public.consultation_notes
   where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011';
  perform set_config('test.t12_notes', n::text, true);
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 12, 'Secrétaire : journal refusé, notes médicales invisibles',
       current_setting('test.t12_journal') = 'refus' and current_setting('test.t12_notes') = '0',
       'journal : ' || current_setting('test.t12_journal') || ', notes vues : ' || current_setting('test.t12_notes');

-- ── 13. L'auteur réel, et pas celui qu'on déclare ──────────────────────────
-- a) Un compte connecté qui envoie l'en-tête « x-monrdv-acteur » en se
--    disant secrétaire reste consigné sous sa vraie identité (l'en-tête
--    n'est cru que du serveur).
-- b) Le serveur, lui, déclare l'auteur pour qui il agit.

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
select set_config('request.headers',
  json_build_object('x-monrdv-acteur',
    encode(convert_to('{"role":"secretaire","email":"usurpation@test.invalid","nom":"Faux"}', 'UTF8'), 'base64'))::text, true);
update public.patients set surgeries = 'Appendicectomie 2010' where id = 'aaaaaaaa-0000-4000-8000-000000000011';
reset role;

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.headers',
  json_build_object('x-monrdv-acteur',
    encode(convert_to('{"role":"secretaire","email":"journal-s@test.invalid","nom":"Secrétaire Test"}', 'UTF8'), 'base64'))::text, true);
update public.patients set family_history = 'Diabète (mère)' where id = 'aaaaaaaa-0000-4000-8000-000000000011';
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.headers', '', true);

insert into resultats
select 13, 'Auteur : l''en-tête est ignoré du navigateur, cru du seul serveur',
       (select count(*) from public.journal_medical
         where 'surgeries' = any(champs) and acteur_role = 'medecin'
           and acteur_email = 'journal-a@test.invalid' and origine = 'interface') = 1
   and (select count(*) from public.journal_medical
         where 'family_history' = any(champs) and acteur_role = 'secretaire'
           and acteur_email = 'journal-s@test.invalid' and origine = 'serveur') = 1
   and (select count(*) from public.journal_medical where acteur_email = 'usurpation@test.invalid') = 0,
       null;

-- ── 14. L'horodatage vient du serveur ──────────────────────────────────────
-- Une note antidatée par le client garde sa date à elle ; l'événement, lui,
-- est daté de l'instant réel de l'écriture.

select set_config('test.t14_avant', clock_timestamp()::text, true);
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
insert into public.consultation_notes (id, doctor_id, patient_id, note, created_at)
values ('aaaaaaaa-0000-4000-8000-000000000023', 'aaaaaaaa-0000-4000-8000-000000000001',
        'aaaaaaaa-0000-4000-8000-000000000011', 'Note antidatée', '2020-01-01T08:00:00Z');
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 14, 'Horodatage : l''événement est daté par le serveur, pas par le client',
       count(*) = 1 and bool_and(cree_le >= current_setting('test.t14_avant')::timestamptz
                                 and cree_le <= clock_timestamp()),
       string_agg(cree_le::text, '; ')
  from public.journal_medical
 where entite_id = 'aaaaaaaa-0000-4000-8000-000000000023';

-- ── 15. Cohérence après une erreur ─────────────────────────────────────────
-- a) Une modification qui échoue en cours de route ne laisse aucune trace.
-- b) Si la TRACE ne peut pas s'écrire, la modification médicale est refusée
--    elle aussi : on simule une panne du journal par une contrainte
--    impossible, posée et retirée dans ce test.

do $$
begin
  begin
    update public.patients set blood_group = 'O-' where id = 'aaaaaaaa-0000-4000-8000-000000000011';
    raise exception 'panne simulée après l''écriture';
  exception when others then null;
  end;
end $$;

alter table public.journal_medical add constraint test_panne_journal check (entite <> 'dossier') not valid;
do $$
begin
  begin
    update public.patients set current_treatments = 'Metformine' where id = 'aaaaaaaa-0000-4000-8000-000000000011';
    perform set_config('test.t15b', 'modification passée sans trace', true);
  exception when check_violation then
    perform set_config('test.t15b', 'refusée', true);
  end;
end $$;
alter table public.journal_medical drop constraint test_panne_journal;

insert into resultats
select 15, 'Erreur en cours d''écriture : ni donnée sans trace, ni trace sans donnée',
       (select blood_group is null and current_treatments is null
          from public.patients where id = 'aaaaaaaa-0000-4000-8000-000000000011')
   and (select count(*) from public.journal_medical
         where 'blood_group' = any(champs) or 'current_treatments' = any(champs)) = 0
   and current_setting('test.t15b') = 'refusée',
       'b) ' || current_setting('test.t15b');

-- ── Bonus : la fusion de doublons ne perd pas le journal ───────────────────

insert into public.patients (id, doctor_id, first_name, last_name, phone)
values ('aaaaaaaa-0000-4000-8000-000000000013', 'aaaaaaaa-0000-4000-8000-000000000001', 'Patient', 'A bis', '0600000003');
update public.patients set allergies = 'Latex' where id = 'aaaaaaaa-0000-4000-8000-000000000013';
select public.fusionner_fiches_patient('aaaaaaaa-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000013');

insert into resultats
select 16, 'Fusion : les événements du doublon passent sur la fiche conservée',
       (select count(*) from public.journal_medical where patient_id = 'aaaaaaaa-0000-4000-8000-000000000013') = 0
   and (select count(*) from public.journal_medical
         where patient_id = 'aaaaaaaa-0000-4000-8000-000000000011' and apres ->> 'allergies' = 'Latex') = 1,
       null;

-- ════════════════ LOT 4 (migration v108) : documents retirés, motifs ═══════
-- Suppose la v108 passée en plus de la v106 et de la v107.

insert into public.patient_documents (id, doctor_id, patient_id, file_path, file_name, file_size)
values ('aaaaaaaa-0000-4000-8000-000000000051', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000011', 'test/radio.png', 'radio.png', 10);

-- ── 17. Retirer un document sans motif est refusé par la base ──────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
do $$
begin
  begin
    update public.patient_documents set archive_le = now() where id = 'aaaaaaaa-0000-4000-8000-000000000051';
    perform set_config('test.t17', 'retrait accepté sans motif', true);
  exception when others then
    perform set_config('test.t17', 'refusé : ' || sqlerrm, true);
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 17, 'Retrait d''un document sans motif → refusé',
       current_setting('test.t17') like 'refusé%'
   and (select archive_le is null from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051'),
       current_setting('test.t17');

-- ── 18. Retrait avec motif : la base pose l'heure et l'auteur, le journal
--        garde le motif et sa raison ─────────────────────────────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
update public.patient_documents
   set archive_le = '2000-01-01', archive_par_nom = 'Usurpateur',
       motif_archive = 'Radio d''un autre patient', motif_archive_type = 'erronee'
 where id = 'aaaaaaaa-0000-4000-8000-000000000051';
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 18, 'Retrait avec motif → date et auteur posés par la base, motif au journal',
       (select archive_le > now() - interval '1 hour' and archive_par_nom = 'Dr Test A'
          from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051')
   and exists (select 1 from public.journal_medical
                where entite_id = 'aaaaaaaa-0000-4000-8000-000000000051' and action = 'suppression'
                  and 'archive_le' = any(champs)
                  and motif = 'Radio d''un autre patient' and motif_type = 'erronee'
                  and acteur_role = 'medecin'),
       (select archive_par_nom || ' / ' || archive_le::text from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051');

-- ── 19. Un document retiré ne se modifie pas ; il se remet ─────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
do $$
begin
  begin
    update public.patient_documents set file_name = 'autre.png' where id = 'aaaaaaaa-0000-4000-8000-000000000051';
    perform set_config('test.t19', 'modifié', true);
  exception when others then
    perform set_config('test.t19', 'refusé', true);
  end;
end $$;
update public.patient_documents set archive_le = null where id = 'aaaaaaaa-0000-4000-8000-000000000051';
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 19, 'Document retiré : modification refusée, remise possible et tracée',
       current_setting('test.t19') = 'refusé'
   and (select archive_le is null and motif_archive is null and file_name = 'radio.png'
          from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051')
   and exists (select 1 from public.journal_medical
                where entite_id = 'aaaaaaaa-0000-4000-8000-000000000051' and action = 'restauration'
                  -- le motif du retrait ne déborde pas sur la remise
                  and motif is null),
   and coalesce(current_setting('monrdv.motif', true), '') = '',
       current_setting('test.t19');

-- ── 20. L'effacement définitif est refusé, même au serveur ─────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
do $$
declare refus int := 0;
begin
  begin
    delete from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051';
  exception when others then refus := refus + 1; end;
  perform set_config('test.t20a', refus::text, true);
end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare refus int := 0;
begin
  begin
    delete from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051';
  exception when others then refus := refus + 1; end;
  perform set_config('test.t20b', refus::text, true);
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 20, 'Effacement définitif d''un document → refusé (médecin et serveur)',
       current_setting('test.t20a') = '1' and current_setting('test.t20b') = '1'
   and exists (select 1 from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051'),
       'médecin : ' || current_setting('test.t20a') || ' refus, serveur : ' || current_setting('test.t20b');

-- ── 21. Un autre cabinet ne peut pas retirer le document ───────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000102","email":"journal-b@test.invalid"}', true);
update public.patient_documents
   set archive_le = now(), motif_archive = 'Intrusion', motif_archive_type = 'autre'
 where id = 'aaaaaaaa-0000-4000-8000-000000000051';
reset role;
select set_config('request.jwt.claims', '', true);

insert into resultats
select 21, 'Un autre cabinet ne peut pas retirer le document',
       (select archive_le is null from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000051'),
       null;

-- ── 22. Le motif envoyé par le navigateur accompagne l'effacement d'une
--        allergie ─────────────────────────────────────────────────────────────

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000101","email":"journal-a@test.invalid"}', true);
select set_config('request.headers',
  jsonb_build_object('x-monrdv-motif',
    encode(convert_to('{"motif":"Test cutané négatif","type":"obsolete"}', 'UTF8'), 'base64'))::text, true);
update public.patients set allergies = null where id = 'aaaaaaaa-0000-4000-8000-000000000011';
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.headers', '', true);

insert into resultats
select 22, 'Allergie effacée avec motif → motif et raison au journal, ancienne valeur gardée',
       exists (select 1 from public.journal_medical
                where entite = 'dossier' and patient_id = 'aaaaaaaa-0000-4000-8000-000000000011'
                  and 'allergies' = any(champs) and apres ->> 'allergies' is null
                  and avant ->> 'allergies' is not null
                  and motif = 'Test cutané négatif' and motif_type = 'obsolete'),
       null;

-- ── 23. Supprimer la fiche emporte ses documents (porte prévue) ────────────

insert into public.patients (id, doctor_id, first_name, last_name, phone)
values ('aaaaaaaa-0000-4000-8000-000000000014', 'aaaaaaaa-0000-4000-8000-000000000001', 'Patient', 'À supprimer', '0600000004');
insert into public.patient_documents (id, doctor_id, patient_id, file_path, file_name, file_size)
values ('aaaaaaaa-0000-4000-8000-000000000052', 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000014', 'test/cr.pdf', 'cr.pdf', 10);
do $$
begin
  begin
    delete from public.patients where id = 'aaaaaaaa-0000-4000-8000-000000000014';
    perform set_config('test.t23', 'supprimée', true);
  exception when others then
    perform set_config('test.t23', 'bloquée : ' || sqlerrm, true);
  end;
end $$;

insert into resultats
select 23, 'Suppression de la fiche → ses documents partent sans blocage',
       current_setting('test.t23') = 'supprimée'
   and not exists (select 1 from public.patient_documents where id = 'aaaaaaaa-0000-4000-8000-000000000052'),
       current_setting('test.t23');

-- ── Résultats ──────────────────────────────────────────────────────────────

select n as "N°", test as "Test",
       case when ok then '✓ réussi' when ok is null then '… à venir' else '✗ ÉCHEC' end as "Résultat",
       detail as "Détail"
  from resultats order by n;

rollback;
