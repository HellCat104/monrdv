-- ============================================================================
-- Migration v110 — SOCLE DE SÉCURITÉ (phase 0 bis, toutes spécialités)
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
-- À lancer APRÈS la v108 (documents retirés) et la v91 (efface_le).
--
-- Cinq corrections de failles EXISTANTES, relevées par l'audit du 7 déc. 2026
-- (DERMATOLOGY_IMPLEMENTATION_PLAN.md, § E). Elles valent pour toutes les
-- spécialités ; aucune n'est propre à la dermatologie.
--
--   1. Un document déposé au dossier n'est plus montré d'office au patient.
--   2. Seules les fiches nées d'une réservation en ligne se rattachent
--      d'elles-mêmes au compte patient qui porte le même e-mail.
--   3. Les fichiers du dossier ne s'effacent ni ne se remplacent plus depuis
--      le navigateur (seul le fichier orphelin d'un envoi raté s'efface).
--   4. Les règles d'accès v43 vérifient vraiment que le patient est celui du
--      médecin, et 14 tables cliniques reçoivent le garde-fou v43.
--   5. Une consultation ou une endoscopie VALIDÉE ne se supprime plus.
--
-- (La 6e correction — le motif du rappel retiré de l'e-mail — est dans le
-- code, pas en base.)
--
-- ── AVANT DE LANCER : CONTRÔLE (lecture seule, facultatif mais conseillé) ──
--
-- Les §4 rendent invisibles, et non modifiables, les lignes dont le patient
-- n'appartient pas au médecin. Il ne devrait y en avoir AUCUNE. Pour s'en
-- assurer, lancer d'abord seul ce SELECT : chaque ligne doit afficher 0.
--
--   select 'consultation_notes' t, count(*) from consultation_notes x join patients p on p.id = x.patient_id where p.doctor_id <> x.doctor_id
--   union all select 'prescriptions', count(*) from prescriptions x join patients p on p.id = x.patient_id where p.doctor_id <> x.doctor_id
--   union all select 'patient_documents', count(*) from patient_documents x join patients p on p.id = x.patient_id where p.doctor_id <> x.doctor_id
--   union all select 'certificates', count(*) from certificates x join patients p on p.id = x.patient_id where p.doctor_id <> x.doctor_id
--   union all select 'vital_signs', count(*) from vital_signs x join patients p on p.id = x.patient_id where p.doctor_id <> x.doctor_id
--   union all select 'recalls', count(*) from recalls x join patients p on p.id = x.patient_id where p.doctor_id <> x.doctor_id;
--
-- Si un chiffre n'est pas 0 : ne pas lancer, me prévenir.
--
-- ── CE QUI EST MODIFIÉ DANS LES DONNÉES ─────────────────────────────────────
--
-- Rien n'est effacé. Deux colonnes sont ajoutées :
--   • patient_documents.visible_patient — VRAI pour tous les documents déjà
--     là (le patient continue de voir ce qu'il voyait), FAUX par défaut pour
--     les suivants. Posée sans UPDATE : ni le journal ni le verrou des
--     documents retirés ne se déclenchent.
--   • patients.cree_en_ligne — FAUX par défaut ; VRAI pour les fiches dont la
--     création coïncide (à 2 minutes près) avec une réservation en ligne.
--     Cette colonne n'est pas suivie par le journal médical (v106).
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
--
--   -- §1 et §2 : les colonnes peuvent rester ; l'application d'avant les ignore.
--   -- §3 :
--   drop policy if exists "patient_documents_pas_de_remplacement" on storage.objects;
--   drop policy if exists "patient_documents_effacer_orphelins_seulement" on storage.objects;
--   drop policy if exists "patient_documents_depot_chez_son_patient" on storage.objects;
--   -- §4 : relancer le bloc DO de la v43 (règles), et pour chaque table t de
--   --      la liste du §4 : drop trigger if exists trg_<t>_patient_doctor_integrity on public.<t>;
--   -- §5 :
--   drop trigger if exists trg_valide_sans_effacement on public.consultations;
--   drop trigger if exists trg_valide_sans_effacement on public.endoscopies;
-- ============================================================================


-- ── 1. Documents : visibles du patient sur décision du médecin ──────────────
--
-- Une colonne ajoutée avec une valeur par défaut est remplie sans réécrire
-- les lignes : tous les documents existants restent VISIBLES (aucun patient
-- ne perd ce qu'il voyait). Puis le défaut passe à FAUX : tout nouveau dépôt
-- reste interne au cabinet jusqu'à ce que le médecin le partage.

alter table public.patient_documents
  add column if not exists visible_patient boolean not null default true;

alter table public.patient_documents
  alter column visible_patient set default false;

comment on column public.patient_documents.visible_patient is
  'Montré au patient dans son espace (VRAI) ou réservé au cabinet (FAUX, défaut depuis la v110). Les documents antérieurs à la v110 sont restés visibles.';


-- ── 2. Fiches nées d'une réservation en ligne ───────────────────────────────
--
-- Le rattachement automatique au compte patient (app/patient/(protected)/
-- layout.tsx) ne vaut que pour ces fiches-là : celles qu'on a saisies au
-- cabinet peuvent porter l'e-mail d'un proche (adresse familiale partagée).
-- Elles se rattachent par la fusion, côté médecin, comme avant.

alter table public.patients
  add column if not exists cree_en_ligne boolean not null default false;

comment on column public.patients.cree_en_ligne is
  'Fiche créée par une réservation en ligne (VRAI) ou au cabinet (FAUX). Seules les premières se rattachent d''elles-mêmes au compte patient vérifié portant le même e-mail.';

-- Rattrapage : une réservation en ligne porte un consentement (consent_at,
-- v6) ; les rendez-vous saisis au cabinet n'en ont pas. Une fiche est dite
-- « née en ligne » si un tel rendez-vous a été créé dans les 2 minutes qui
-- suivent sa création (fiche et rendez-vous naissent dans la même requête).
-- Une fiche saisie au cabinet puis réservée en ligne des jours plus tard
-- n'est PAS concernée.
update public.patients p
   set cree_en_ligne = true
 where p.cree_en_ligne = false
   and exists (
     select 1 from public.appointments a
      where a.patient_id = p.id
        and a.consent_at is not null
        and a.created_at between p.created_at and p.created_at + interval '2 minutes'
   );


-- ── 3. Le dépôt de fichiers du dossier ──────────────────────────────────────
--
-- RESTRICTIVES, comme en v57/v74 : elles s'ajoutent à la règle v7 (« le
-- premier dossier du chemin est l'un de mes doctor_id ») sans la remplacer.
-- Le serveur (service_role) n'est pas concerné : l'effacement loi 09-08
-- passe par lui.
--
-- Fonctions SECURITY DEFINER pour ne pas dépendre des règles d'accès de la
-- table interrogée. Elles ne renvoient qu'un booléen sur un chemin exact.

create index if not exists idx_patient_documents_file_path
  on public.patient_documents(file_path);

create or replace function public.fichier_dossier_reference(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.patient_documents d where d.file_path = p_chemin);
$$;

-- Le 2e dossier du chemin est une fiche du médecin du 1er dossier, et ce
-- médecin est la personne connectée.
create or replace function public.chemin_dossier_valide(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.patients p
      join public.doctors d on d.id = p.doctor_id
     where d.id::text = split_part(p_chemin, '/', 1)
       and p.id::text = split_part(p_chemin, '/', 2)
       and d.email = auth.jwt() ->> 'email'
  );
$$;

revoke all on function public.fichier_dossier_reference(text) from public, anon;
revoke all on function public.chemin_dossier_valide(text) from public, anon;
grant execute on function public.fichier_dossier_reference(text) to authenticated;
grant execute on function public.chemin_dossier_valide(text) to authenticated;

-- a) Aucun remplacement : un fichier du dossier ne se réécrit pas.
drop policy if exists "patient_documents_pas_de_remplacement" on storage.objects;
create policy "patient_documents_pas_de_remplacement" on storage.objects
  as restrictive
  for update to anon, authenticated
  using      (bucket_id <> 'patient-documents')
  with check (bucket_id <> 'patient-documents');

-- b) Effacement : seulement le fichier qu'aucun document ne désigne (envoi
--    réussi puis enregistrement refusé — quota, coupure). Un fichier du
--    dossier se RETIRE (v108), il ne s'efface pas.
drop policy if exists "patient_documents_effacer_orphelins_seulement" on storage.objects;
create policy "patient_documents_effacer_orphelins_seulement" on storage.objects
  as restrictive
  for delete to anon, authenticated
  using (bucket_id <> 'patient-documents' or not public.fichier_dossier_reference(name));

-- c) Dépôt : chez un patient À SOI (chemin médecin/patient/fichier).
drop policy if exists "patient_documents_depot_chez_son_patient" on storage.objects;
create policy "patient_documents_depot_chez_son_patient" on storage.objects
  as restrictive
  for insert to anon, authenticated
  with check (bucket_id <> 'patient-documents' or public.chemin_dossier_valide(name));


-- ── 4. Le patient appartient bien au médecin ────────────────────────────────
--
-- a) Les règles v43. Dans `EXISTS (... FROM patients p WHERE p.id = patient_id
--    AND p.doctor_id = doctor_id)`, la colonne `doctor_id` non préfixée
--    désignait celle de `patients` (la table la plus proche) : la condition
--    valait p.doctor_id = p.doctor_id, toujours vraie. Seul le déclencheur
--    v43 protégeait. Même texte, colonnes préfixées.

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('consultation_notes', 'Médecin : gérer ses notes'),
      ('prescriptions',      'Médecin : gérer ses ordonnances'),
      ('patient_documents',  'Médecin : gérer ses documents patient'),
      ('certificates',       'Médecin : gérer ses certificats'),
      ('vital_signs',        'Médecin : gérer ses constantes'),
      ('recalls',            'Médecin : gérer ses rappels')
    ) as v(t, nom)
  loop
    if to_regclass('public.' || r.t) is null then continue; end if;
    execute format('drop policy if exists %I on public.%I', r.nom, r.t);
    execute format(
      'create policy %1$I on public.%2$I for all to authenticated
         using (%2$I.doctor_id in (select id from public.doctors where email = auth.jwt() ->> ''email'')
           and exists (select 1 from public.patients p where p.id = %2$I.patient_id and p.doctor_id = %2$I.doctor_id))
         with check (%2$I.doctor_id in (select id from public.doctors where email = auth.jwt() ->> ''email'')
           and exists (select 1 from public.patients p where p.id = %2$I.patient_id and p.doctor_id = %2$I.doctor_id))',
      r.nom, r.t);
  end loop;
end $$;

-- b) Le déclencheur v43 (assert_patient_belongs_to_doctor, inchangé) sur
--    les tables cliniques créées depuis. Il ne contrôle que les écritures
--    NOUVELLES (insertion, ou changement de médecin/patient) : les lignes
--    existantes ne sont pas relues. La fusion de fiches (v103) reste
--    possible : les deux fiches sont du même médecin.
--    Écartées volontairement : journal_medical (écrit par la base),
--    whatsapp_conversations (patient facultatif, ON DELETE SET NULL),
--    waitlist_entries (pas de patient_id).

do $$
declare t text;
begin
  foreach t in array array[
    'consultations', 'endoscopies', 'resultats', 'patient_pathologies',
    'dental_charts', 'perio_charts', 'ortho_treatments', 'lab_works',
    'care_sheets', 'quotes', 'quote_payments',
    'session_packages', 'session_package_uses', 'vaccinations'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_%I_patient_doctor_integrity on public.%I', t, t);
      execute format(
        'create trigger trg_%I_patient_doctor_integrity before insert or update of doctor_id, patient_id on public.%I for each row execute function public.assert_patient_belongs_to_doctor()',
        t, t);
    end if;
  end loop;
end $$;


-- ── 5. Une consultation ou une endoscopie validée ne se supprime pas ────────
--
-- Le verrou v81/v103 (fige_document_valide) ne couvrait que la modification.
-- Mêmes portes que les documents (v108) : cabinet supprimé, fiche supprimée
-- (cascade : la ligne patient n'est déjà plus visible), fiche effacée au
-- titre de la loi 09-08 (efface_le). Un brouillon reste supprimable.

create or replace function public.document_valide_sans_effacement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vivante boolean;
begin
  if old.statut not in ('validee', 'valide') then
    return old;
  end if;
  if not exists (select 1 from public.doctors d where d.id = old.doctor_id) then
    return old;  -- cabinet supprimé : cascade
  end if;
  select (to_jsonb(p) ->> 'efface_le') is null into v_vivante
    from public.patients p where p.id = old.patient_id;
  if coalesce(v_vivante, false) then
    raise exception 'Un document validé ne se supprime pas. Seules la suppression de la fiche ou son effacement (loi 09-08) l''effacent.'
      using errcode = '42501';
  end if;
  return old;
end $$;

revoke all on function public.document_valide_sans_effacement() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['consultations', 'endoscopies'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_valide_sans_effacement on public.%I', t);
      execute format(
        'create trigger trg_valide_sans_effacement before delete on public.%I for each row execute function public.document_valide_sans_effacement()',
        t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ── Vérification (facultative) ──────────────────────────────────────────────
-- select count(*) filter (where visible_patient) as visibles, count(*) from patient_documents;
--   → visibles = total (documents antérieurs restés visibles)
-- select count(*) filter (where cree_en_ligne) as en_ligne, count(*) from patients;
-- select policyname, permissive, cmd from pg_policies
--  where schemaname = 'storage' and policyname like 'patient_documents_%';
--   → 3 lignes RESTRICTIVE (UPDATE, DELETE, INSERT)
-- select tgrelid::regclass, tgname from pg_trigger
--  where tgname like '%patient_doctor_integrity' or tgname = 'trg_valide_sans_effacement'
--  order by 1;
