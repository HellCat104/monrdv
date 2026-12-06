-- ============================================================================
-- Migration v106 — LE JOURNAL MÉDICAL : AUCUNE MODIFICATION SANS TRACE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
-- Additive : aucune table existante n'est modifiée, aucune donnée touchée.
--
-- ── POURQUOI LA BASE, ET PAS LE SERVEUR ─────────────────────────────────────
--
-- L'essentiel des écritures médicales part DIRECTEMENT du navigateur (notes,
-- ordonnances, antécédents, allergies, documents, constantes, certificats) :
-- un journal tenu dans les routes du serveur ne les verrait jamais. Ici,
-- chaque table médicale reçoit un déclencheur qui écrit l'événement DANS LA
-- MÊME TRANSACTION que la modification. Si l'événement ne peut pas être écrit,
-- la modification est annulée : il ne peut exister aucune modification sans
-- sa trace, quelle que soit la voie (interface, serveur, appel direct à
-- l'API).
--
-- ── CE QUI EXISTAIT ET RESTE ────────────────────────────────────────────────
--
--   · `tooth_history` (v55) : l'historique dent par dent, plus fin que ce
--     journal pour l'odontogramme. Il reste tel quel ; ce journal capte en
--     plus ce qu'il ignorait (la note de la dent, ses dates), et le capte
--     dans la même transaction que le schéma.
--   · `audit_logs` (v44) : les LECTURES (dossier consulté, imprimé, exporté).
--     Deux tables, deux finalités : on n'y mélange pas les modifications.
--
-- ── L'AUTEUR ────────────────────────────────────────────────────────────────
--
-- Jamais une valeur envoyée par le navigateur :
--   · utilisateur connecté (navigateur) : son identité vient de son jeton,
--     vérifié par Supabase ; son rôle est lu dans la base (médecin,
--     secrétaire active, patient) ;
--   · serveur (clé service_role) : le serveur DÉCLARE l'auteur dans l'en-tête
--     `x-monrdv-acteur`. Cet en-tête n'est cru QUE sous la clé service_role,
--     que seul le serveur détient : un navigateur qui l'enverrait serait
--     identifié par son propre jeton, l'en-tête étant ignoré ;
--   · serveur sans déclaration : « système » ;
--   · éditeur SQL : « sql ».
-- Nom et e-mail sont RECOPIÉS : l'événement reste lisible si le compte
-- disparaît. L'heure est celle du serveur de base (clock_timestamp, UTC).
--
-- ── NOTES EN SAISIE CONTINUE ────────────────────────────────────────────────
--
-- Les notes s'enregistrent toutes les 1,5 s pendant la frappe. Décision du
-- 6 déc. 2026 : une trace par SÉANCE D'ÉCRITURE. Un même auteur qui modifie
-- une même note dans les 15 minutes de sa trace précédente ne crée pas de
-- nouvel événement ; une pause plus longue, ou un autre auteur, en crée un,
-- avec la version d'avant. Aucune version ENREGISTRÉE n'est perdue ; seules
-- les frappes intermédiaires d'une même séance ne sont pas gardées. Une
-- signature, une validation, une suppression sont toujours tracées.
--
-- ── PROTECTION ──────────────────────────────────────────────────────────────
--
-- Le journal ne se modifie ni ne s'efface, même par le serveur :
--   · aucun droit d'ajout ni de modification accordé à personne (les
--     déclencheurs écrivent avec les droits du propriétaire de la fonction) ;
--     le serveur a le seul droit DELETE, dont il a besoin pour l'effacement
--     loi 09-08, et que le déclencheur refuse dans tous les autres cas ;
--   · déclencheur qui refuse UPDATE et DELETE, et TRUNCATE.
-- Trois portes, nommées, les mêmes que pour `tooth_history` :
--   · la fusion de deux fiches du même cabinet (rattachement, rien d'autre) ;
--   · la suppression de la fiche patient (cascade) ;
--   · l'effacement au titre de la loi 09-08 (fiche marquée `efface_le`).
-- Lecture : seulement par le serveur (aucune règle d'accès pour les comptes
-- connectés), qui vérifie le cabinet et TRACE chaque consultation du journal.
-- ============================================================================

-- ── 1. La table ─────────────────────────────────────────────────────────────

create table if not exists public.journal_medical (
  id              uuid primary key default gen_random_uuid(),
  -- Aujourd'hui, un cabinet = un médecin : cabinet_id vaut doctor_id. La
  -- colonne existe dès maintenant pour que le passage à plusieurs praticiens
  -- n'ait rien à réécrire dans un journal qui ne se réécrit pas.
  cabinet_id      uuid not null,
  -- Le praticien propriétaire de la donnée (pas forcément l'auteur).
  doctor_id       uuid,
  patient_id      uuid not null references public.patients(id) on delete cascade,
  -- Ce qui a été touché : « ordonnance », « note », « dossier »…
  entite          text not null check (length(entite) between 1 and 40),
  table_source    text not null,
  entite_id       text not null,
  action          text not null check (action in (
                    'creation', 'modification', 'suppression', 'signature',
                    'validation', 'finalisation', 'realisation', 'correction',
                    'annulation', 'restauration')),
  -- Les seuls champs modifiés, avec leur valeur avant et après.
  champs          text[] not null default '{}',
  avant           jsonb,
  apres           jsonb,
  motif           text check (motif is null or length(motif) <= 1000),
  -- « n'est plus d'actualité » ≠ « était une erreur de saisie ».
  motif_type      text check (motif_type is null or motif_type in ('obsolete', 'erronee', 'correction', 'autre')),
  version_precedente_id uuid,
  acteur_user_id  uuid,
  acteur_role     text not null check (acteur_role in ('medecin', 'secretaire', 'patient', 'systeme', 'sql', 'inconnu')),
  acteur_nom      text,
  acteur_email    text,
  origine         text not null check (origine in ('interface', 'serveur', 'automatisme', 'sql')),
  role_technique  text,
  appointment_id  uuid,
  cree_le         timestamptz not null default clock_timestamp()
);

comment on table public.journal_medical is
  'Journal des modifications médicales (v106). Écrit UNIQUEMENT par le déclencheur journaliser_modification, dans la transaction de la modification. Inaltérable (journal_medical_inalterable). Lu uniquement par le serveur.';

create index if not exists idx_journal_medical_patient  on public.journal_medical (patient_id, cree_le desc);
create index if not exists idx_journal_medical_cabinet  on public.journal_medical (cabinet_id, cree_le desc);
create index if not exists idx_journal_medical_entite   on public.journal_medical (table_source, entite_id, cree_le desc);
create index if not exists idx_journal_medical_acteur   on public.journal_medical (acteur_user_id, cree_le desc) where acteur_user_id is not null;

-- RLS sans aucune règle : aucun compte connecté ne lit ni n'écrit.
alter table public.journal_medical enable row level security;

-- Droits : le serveur lit ; il peut demander une suppression, que le verrou
-- ci-dessous refuse sauf pour une fiche effacée (loi 09-08) — c'est la purge
-- de l'effacement. Personne n'insère ni ne modifie : les déclencheurs écrivent
-- avec les droits du propriétaire de leur fonction.
revoke all on public.journal_medical from public;
revoke all on public.journal_medical from anon, authenticated, service_role;
grant select, delete on public.journal_medical to service_role;

-- ── 2. Inaltérable ──────────────────────────────────────────────────────────
--
-- `efface_le` (v91) est lu par to_jsonb : si la v91 n'est pas passée, la
-- colonne manque et un accès direct ferait échouer la fonction.

create or replace function public.journal_medical_inalterable()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vivante boolean;
begin
  if tg_op = 'UPDATE' then
    -- Seule porte : la fusion de deux fiches du même cabinet. Le patient
    -- change, rien d'autre.
    if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on'
       and (to_jsonb(new) - 'patient_id') = (to_jsonb(old) - 'patient_id')
       and exists (select 1 from public.patients p
                    where p.id = new.patient_id and p.doctor_id = new.cabinet_id) then
      return new;
    end if;
    raise exception 'Journal médical : un événement enregistré ne peut pas être modifié.'
      using errcode = '42501';
  end if;

  -- DELETE : seulement si la fiche n'existe plus (cascade de sa suppression)
  -- ou si elle est effacée au titre de la loi 09-08.
  select (to_jsonb(p) ->> 'efface_le') is null into v_vivante
    from public.patients p where p.id = old.patient_id;
  if coalesce(v_vivante, false) then
    raise exception 'Journal médical : un événement ne peut pas être supprimé. Seules la suppression de la fiche ou son effacement (loi 09-08) l''effacent.'
      using errcode = '42501';
  end if;
  return old;
end $$;

drop trigger if exists trg_journal_medical_inalterable on public.journal_medical;
create trigger trg_journal_medical_inalterable
  before update or delete on public.journal_medical
  for each row execute function public.journal_medical_inalterable();

create or replace function public.journal_medical_sans_truncate()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Journal médical : TRUNCATE interdit.' using errcode = '42501';
end $$;

drop trigger if exists trg_journal_medical_sans_truncate on public.journal_medical;
create trigger trg_journal_medical_sans_truncate
  before truncate on public.journal_medical
  for each statement execute function public.journal_medical_sans_truncate();

-- ── 3. Qui agit ─────────────────────────────────────────────────────────────
--
-- ATTENTION (leçon v52) : dans une fonction SECURITY DEFINER, `current_user`
-- vaut le PROPRIÉTAIRE de la fonction. On ne l'utilise jamais : l'appelant se
-- lit dans les « claims » du jeton, que PostgREST pose pour chaque requête.

create or replace function public.journal_acteur()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_claims   jsonb;
  v_role     text;
  v_uid      uuid;
  v_email    text;
  v_declare  jsonb;
  v_r        jsonb;
begin
  begin
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    v_claims := null;
  end;
  v_role := coalesce(v_claims ->> 'role', 'sql');

  if v_role = 'authenticated' then
    begin
      v_uid := nullif(v_claims ->> 'sub', '')::uuid;
    exception when others then
      v_uid := null;
    end;
    v_email := lower(v_claims ->> 'email');

    select jsonb_build_object('role', 'medecin', 'nom', d.name) into v_r
      from public.doctors d where lower(d.email) = v_email limit 1;
    if v_r is null then
      select jsonb_build_object('role', 'secretaire', 'nom', s.name) into v_r
        from public.cabinet_staff s
       where (s.auth_user_id = v_uid or lower(s.email) = v_email)
         and s.status = 'active'
       limit 1;
    end if;
    if v_r is null and v_uid is not null
       and exists (select 1 from public.patients p where p.user_id = v_uid) then
      v_r := jsonb_build_object('role', 'patient', 'nom', null);
    end if;
    return coalesce(v_r, jsonb_build_object('role', 'inconnu', 'nom', null))
        || jsonb_build_object('user_id', v_uid, 'email', v_email,
                              'origine', 'interface', 'role_technique', v_role);
  end if;

  if v_role = 'service_role' then
    -- L'auteur déclaré par le serveur, en JSON base64 dans l'en-tête.
    begin
      v_declare := convert_from(
        decode(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-monrdv-acteur', 'base64'),
        'UTF8')::jsonb;
      if v_declare ->> 'role' in ('medecin', 'secretaire', 'patient', 'systeme') then
        return jsonb_build_object(
          'role',    v_declare ->> 'role',
          'user_id', nullif(v_declare ->> 'user_id', '')::uuid,
          'email',   left(lower(v_declare ->> 'email'), 200),
          'nom',     left(v_declare ->> 'nom', 200),
          'origine', case when v_declare ->> 'origine' = 'automatisme' then 'automatisme' else 'serveur' end,
          'role_technique', 'service_role');
      end if;
    exception when others then
      null;  -- en-tête absent ou illisible : « système », ci-dessous
    end;
    return jsonb_build_object('role', 'systeme', 'user_id', null, 'email', null, 'nom', null,
                              'origine', 'serveur', 'role_technique', 'service_role');
  end if;

  if v_role = 'anon' then
    return jsonb_build_object('role', 'inconnu', 'user_id', null, 'email', null, 'nom', null,
                              'origine', 'interface', 'role_technique', 'anon');
  end if;

  return jsonb_build_object('role', 'sql', 'user_id', null, 'email', null, 'nom', null,
                            'origine', 'sql', 'role_technique', v_role);
end $$;

-- Le motif : posé par une fonction serveur (variable de transaction), ou
-- envoyé avec la requête (en-tête `x-monrdv-motif`, JSON base64). Le motif
-- n'est pas un droit : il est accepté de toute requête, mais borné et
-- contrôlé pour ne jamais faire échouer la modification qu'il accompagne.
create or replace function public.journal_motif()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  begin
    v := nullif(current_setting('monrdv.motif', true), '')::jsonb;
  exception when others then
    v := null;
  end;
  if v is null then
    begin
      v := convert_from(
        decode(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-monrdv-motif', 'base64'),
        'UTF8')::jsonb;
    exception when others then
      v := null;
    end;
  end if;
  if v is null or jsonb_typeof(v) <> 'object' then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'motif', nullif(left(btrim(v ->> 'motif'), 1000), ''),
    'type',  case when v ->> 'type' in ('obsolete', 'erronee', 'correction', 'autre') then v ->> 'type' end);
end $$;

-- ── 4. Le déclencheur commun ────────────────────────────────────────────────
--
-- Arguments : tg_argv[0] = l'entité (« note », « ordonnance »…) ;
--             tg_argv[1] = options JSON :
--   suivre         : liste blanche des colonnes (ex. colonnes cliniques de
--                    `patients` — l'administratif n'est pas médical) ;
--   ignorer        : colonnes techniques à ne pas tracer ;
--   parent         : {table, cle} pour une table sans patient_id ;
--   detail         : colonne jsonb à comparer clé par clé (odontogramme) ;
--   regrouper_min  : séance d'écriture (notes), en minutes.

create or replace function public.journaliser_modification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entite    text := tg_argv[0];
  v_options   jsonb := coalesce(nullif(tg_argv[1], '')::jsonb, '{}'::jsonb);
  v_old       jsonb;
  v_new       jsonb;
  v_ligne     jsonb;
  v_ignorees  text[];
  v_suivies   text[];
  v_patient   uuid;
  v_cabinet   uuid;
  v_efface    boolean;
  v_trouve    boolean;
  v_champs    text[] := '{}';
  v_avant     jsonb := '{}'::jsonb;
  v_apres     jsonb := '{}'::jsonb;
  v_cle       text;
  v_detail    text;
  v_sous      text;
  v_d_avant   jsonb;
  v_d_apres   jsonb;
  v_action    text;
  v_statut    text;
  v_acteur    jsonb;
  v_motif     jsonb;
  v_entite_id text;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_ligne := coalesce(v_new, v_old);

  v_ignorees := array['updated_at', 'created_at']
    || coalesce(array(select jsonb_array_elements_text(v_options -> 'ignorer')), '{}');
  if v_options ? 'suivre' then
    v_suivies := array(select jsonb_array_elements_text(v_options -> 'suivre'));
  end if;

  -- 1. Le patient et le cabinet.
  if v_options ? 'parent' then
    execute format('select patient_id, doctor_id from public.%I where id = $1',
                   v_options -> 'parent' ->> 'table')
       into v_patient, v_cabinet
      using (v_ligne ->> (v_options -> 'parent' ->> 'cle'))::uuid;
  elsif tg_table_name = 'patients' then
    v_patient := (v_ligne ->> 'id')::uuid;
    v_cabinet := (v_ligne ->> 'doctor_id')::uuid;
  else
    v_patient := (v_ligne ->> 'patient_id')::uuid;
    v_cabinet := (v_ligne ->> 'doctor_id')::uuid;
  end if;
  if v_patient is null or v_cabinet is null then
    return null;
  end if;

  -- Fiche en cours de suppression (cascade) ou effacée (loi 09-08) : on ne
  -- recopie pas dans le journal ce que l'on est précisément en train
  -- d'effacer.
  select true, (to_jsonb(p) ->> 'efface_le') is not null
    into v_trouve, v_efface
    from public.patients p where p.id = v_patient;
  if not coalesce(v_trouve, false) or coalesce(v_efface, false) then
    return null;
  end if;

  -- 2. Les champs modifiés.
  for v_cle in select jsonb_object_keys(v_ligne) loop
    continue when v_cle = any(v_ignorees);
    continue when v_suivies is not null and not (v_cle = any(v_suivies));
    if tg_op = 'UPDATE' then
      continue when (v_new -> v_cle) is not distinct from (v_old -> v_cle);
      v_avant := v_avant || jsonb_build_object(v_cle, v_old -> v_cle);
      v_apres := v_apres || jsonb_build_object(v_cle, v_new -> v_cle);
    elsif tg_op = 'INSERT' then
      continue when (v_ligne -> v_cle) = 'null'::jsonb;
      v_apres := v_apres || jsonb_build_object(v_cle, v_ligne -> v_cle);
    else
      v_avant := v_avant || jsonb_build_object(v_cle, v_ligne -> v_cle);
    end if;
    v_champs := v_champs || v_cle;
  end loop;

  if cardinality(v_champs) = 0 then
    return null;  -- rien de médical n'a changé
  end if;

  -- Fusion de doublons : le seul changement de patient n'est pas une
  -- modification médicale (la fusion est tracée à part, dans audit_logs).
  if tg_op = 'UPDATE' and v_champs = array['patient_id']
     and coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return null;
  end if;

  -- 2 bis. Colonne jsonb comparée clé par clé (odontogramme : dent par dent).
  v_detail := v_options ->> 'detail';
  if v_detail is not null and v_detail = any(v_champs) and tg_op = 'UPDATE' then
    v_d_avant := '{}'::jsonb;
    v_d_apres := '{}'::jsonb;
    for v_sous in
      select k from jsonb_object_keys(coalesce(v_old -> v_detail, '{}'::jsonb)) k
      union
      select k from jsonb_object_keys(coalesce(v_new -> v_detail, '{}'::jsonb)) k
    loop
      if (v_old -> v_detail -> v_sous) is distinct from (v_new -> v_detail -> v_sous) then
        v_d_avant := v_d_avant || jsonb_build_object(v_sous, v_old -> v_detail -> v_sous);
        v_d_apres := v_d_apres || jsonb_build_object(v_sous, v_new -> v_detail -> v_sous);
        v_champs := v_champs || (v_detail || '.' || v_sous);
      end if;
    end loop;
    v_champs := array_remove(v_champs, v_detail);
    v_avant := v_avant || jsonb_build_object(v_detail, v_d_avant);
    v_apres := v_apres || jsonb_build_object(v_detail, v_d_apres);
  end if;

  -- 3. La nature de l'action.
  v_action := case tg_op when 'INSERT' then 'creation' when 'DELETE' then 'suppression' else 'modification' end;
  if tg_op = 'UPDATE' then
    v_statut := coalesce(v_new ->> 'statut', v_new ->> 'status');
    if 'signed_at' = any(v_champs) and v_old ->> 'signed_at' is null then
      v_action := 'signature';
    elsif 'archive_le' = any(v_champs) then
      v_action := case when v_new ->> 'archive_le' is null then 'restauration' else 'suppression' end;
    elsif 'statut' = any(v_champs) or 'status' = any(v_champs) then
      v_action := case
        when v_statut in ('validee', 'valide') then 'validation'
        when v_statut in ('finalisee')         then 'finalisation'
        when v_statut in ('fini', 'termine')   then 'realisation'
        when v_statut in ('annule', 'annulee') then 'annulation'
        when v_statut in ('remplacee')         then 'correction'
        else 'modification' end;
    end if;
  end if;

  v_entite_id := coalesce(v_ligne ->> 'id', v_ligne ->> 'patient_id');
  v_acteur := public.journal_acteur();

  -- 4. Séance d'écriture : une trace par auteur et par période (notes).
  if v_action = 'modification' and (v_options ->> 'regrouper_min') is not null then
    if exists (
      select 1 from public.journal_medical j
       where j.table_source = tg_table_name
         and j.entite_id = v_entite_id
         and j.acteur_user_id is not distinct from (v_acteur ->> 'user_id')::uuid
         and j.acteur_role = v_acteur ->> 'role'
         and j.cree_le > clock_timestamp() - make_interval(mins => (v_options ->> 'regrouper_min')::int)
    ) then
      return null;
    end if;
  end if;

  v_motif := public.journal_motif();

  insert into public.journal_medical (
    cabinet_id, doctor_id, patient_id, entite, table_source, entite_id, action,
    champs, avant, apres, motif, motif_type,
    acteur_user_id, acteur_role, acteur_nom, acteur_email, origine, role_technique,
    appointment_id
  ) values (
    v_cabinet, v_cabinet, v_patient, v_entite, tg_table_name, v_entite_id, v_action,
    v_champs,
    case when tg_op = 'INSERT' then null else v_avant end,
    case when tg_op = 'DELETE' then null else v_apres end,
    v_motif ->> 'motif', v_motif ->> 'type',
    (v_acteur ->> 'user_id')::uuid, v_acteur ->> 'role', v_acteur ->> 'nom', v_acteur ->> 'email',
    v_acteur ->> 'origine', v_acteur ->> 'role_technique',
    case when (v_ligne ->> 'appointment_id') ~ '^[0-9a-f-]{36}$' then (v_ligne ->> 'appointment_id')::uuid end
  );

  return null;
end $$;

-- Ces fonctions ne s'appellent pas : elles se déclenchent.
revoke all on function public.journaliser_modification() from public, anon, authenticated;
revoke all on function public.journal_acteur() from public, anon, authenticated;
revoke all on function public.journal_motif() from public, anon, authenticated;

-- ── 5. Le branchement ───────────────────────────────────────────────────────
--
-- Une table absente (migration de spécialité non passée) est simplement
-- sautée : relancer cette migration plus tard la branchera.

do $$
declare
  t record;
begin
  for t in
    select * from (values
      -- Dossier : SEULES les colonnes cliniques. Nom, téléphone, adresse,
      -- e-mail relèvent de l'administratif, pas du dossier médical.
      ('patients', 'dossier', '{"suivre":["allergies","chronic_conditions","current_treatments","surgeries","family_history","vaccinations","vaccines","conditions","anamnese","blood_group","milestones","notes","gestational_age_weeks"]}'),
      ('consultation_notes',  'note',             '{"regrouper_min":15}'),
      ('prescriptions',       'ordonnance',       '{"regrouper_min":15}'),
      ('consultations',       'consultation',     '{"regrouper_min":15}'),
      ('endoscopies',         'endoscopie',       '{"regrouper_min":15}'),
      ('resultats',           'resultat',         '{}'),
      ('patient_pathologies', 'pathologie',       '{}'),
      ('vital_signs',         'constantes',       '{}'),
      ('certificates',        'certificat',       '{}'),
      ('vaccinations',        'vaccination',      '{}'),
      ('patient_documents',   'document',         '{}'),
      ('dental_charts',       'odontogramme',     '{"detail":"teeth"}'),
      ('actes_patient',       'acte',             '{}'),
      ('quotes',              'plan_traitement',  '{}'),
      ('quote_items',         'ligne_plan',       '{"parent":{"table":"quotes","cle":"quote_id"}}'),
      ('perio_charts',        'parodontie',       '{}'),
      ('ortho_treatments',    'orthodontie',      '{}'),
      ('ortho_visits',        'visite_ortho',     '{"parent":{"table":"ortho_treatments","cle":"treatment_id"}}'),
      ('lab_works',           'prothese_labo',    '{"ignorer":["cost_expense_id"]}'),
      ('care_sheets',         'feuille_soins',    '{}')
    ) as v(nom_table, entite, options)
  loop
    if to_regclass('public.' || t.nom_table) is not null then
      execute format('drop trigger if exists trg_journal_medical on public.%I', t.nom_table);
      execute format(
        'create trigger trg_journal_medical after insert or update or delete on public.%I '
        'for each row execute function public.journaliser_modification(%L, %L)',
        t.nom_table, t.entite, t.options);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ── Vérification (facultative, lecture seule) ──────────────────────────────
--   -- Les tables branchées :
--   select event_object_table as table_branchee
--     from information_schema.triggers
--    where trigger_name = 'trg_journal_medical'
--    group by 1 order by 1;
--
--   -- Personne d'autre que le serveur ne peut lire, et personne ne peut écrire :
--   select has_table_privilege('authenticated', 'public.journal_medical', 'select') as lecture_navigateur,  -- false
--          has_table_privilege('service_role',  'public.journal_medical', 'insert') as insertion_serveur,   -- false
--          has_table_privilege('service_role',  'public.journal_medical', 'update') as modification_serveur; -- false
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Débrancher (les données médicales ne sont jamais touchées) :
--   do $$ declare t text; begin
--     for t in select event_object_table from information_schema.triggers
--               where trigger_name = 'trg_journal_medical' group by 1 loop
--       execute format('drop trigger if exists trg_journal_medical on public.%I', t);
--     end loop; end $$;
-- La table du journal peut être GARDÉE (recommandé : c'est l'historique déjà
-- recueilli). La supprimer exige de retirer d'abord ses verrous :
--   drop trigger trg_journal_medical_inalterable on public.journal_medical;
--   drop trigger trg_journal_medical_sans_truncate on public.journal_medical;
--   drop table public.journal_medical;
