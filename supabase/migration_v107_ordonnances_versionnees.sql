-- ============================================================================
-- Migration v107 — ORDONNANCES VERSIONNÉES : UNE ORDONNANCE REMISE NE SE
-- RÉÉCRIT PLUS
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
-- Suppose la v106 (journal médical) passée.
--
-- ── LE DÉFAUT ───────────────────────────────────────────────────────────────
--
-- Une ordonnance imprimée et remise au patient restait modifiable sans fin,
-- en écrasant son texte : le dossier ne disait plus ce que le pharmacien
-- avait sous les yeux. Le journal (v106) garde désormais l'ancien texte, mais
-- l'ordonnance elle-même doit cesser d'être réécrite.
--
-- ── LA RÈGLE ────────────────────────────────────────────────────────────────
--
-- Quatre statuts :
--   · BROUILLON  : en cours de rédaction, modifiable, supprimable ;
--   · FINALISÉE  : imprimée ou finalisée par le bouton. Son texte est FIGÉ
--                  (empreinte SHA-256 relevée à la finalisation) ;
--   · REMPLACÉE  : une correction a été finalisée. Elle reste au dossier,
--                  lisible et réimprimable avec la mention « Version
--                  remplacée » ;
--   · ANNULÉE    : retirée avec un motif obligatoire. Reste au dossier.
--
-- Corriger, c'est créer une NOUVELLE version liée (remplace_id), en
-- brouillon, avec son motif. C'est quand ELLE est finalisée que l'ancienne
-- passe à « remplacée » — jamais avant : un médecin qui abandonne sa
-- correction laisse l'ordonnance d'origine valable.
--
-- La base l'impose, quelle que soit la voie (écran, serveur, appel direct) :
-- le déclencheur refuse toute modification du texte d'une ordonnance
-- finalisée, toute suppression d'une ordonnance non brouillon, et pose
-- lui-même l'heure, l'auteur et l'empreinte de la finalisation (une valeur
-- envoyée par le navigateur est écrasée).
--
-- ── LES ORDONNANCES EXISTANTES (décision du 6 déc. 2026) ────────────────────
--
-- Toutes sont FINALISÉES (elles ont été remises), SAUF celles créées le jour
-- où cette migration est passée (heure du Maroc), qui restent en brouillon :
-- un médecin en pleine consultation peut encore les finir. Cette reprise ne
-- se fait qu'UNE fois, au premier passage (quand la colonne `statut`
-- n'existe pas encore) : relancer la migration plus tard ne finalise rien.
-- Elle est inscrite au journal médical, avec son motif.
--
-- Les trois portes du journal valent ici aussi : la fusion de doublons
-- (changement de patient), la suppression de la fiche (cascade) et
-- l'effacement loi 09-08 (fiche marquée `efface_le`).
-- ============================================================================

-- ── 1. Les colonnes, et la reprise des ordonnances existantes ──────────────

do $$
declare
  v_premiere_fois boolean;
begin
  select not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'prescriptions' and column_name = 'statut'
  ) into v_premiere_fois;

  alter table public.prescriptions
    add column if not exists statut               text not null default 'brouillon',
    add column if not exists version              integer not null default 1,
    add column if not exists racine_id            uuid references public.prescriptions(id),
    add column if not exists remplace_id          uuid references public.prescriptions(id),
    add column if not exists motif_correction     text,
    add column if not exists finalisee_le         timestamptz,
    add column if not exists finalisee_par        uuid,
    add column if not exists finalisee_par_nom    text,
    add column if not exists finalisee_par_role   text,
    add column if not exists finalisation_origine text,
    add column if not exists empreinte            text,
    add column if not exists annulee_le           timestamptz,
    add column if not exists annulee_par          uuid,
    add column if not exists motif_annulation     text;

  if v_premiere_fois then
    -- Le motif accompagne chaque événement « finalisation » du journal.
    perform set_config('monrdv.motif',
      '{"motif":"Mise en service des versions d''ordonnance (v107) : ordonnance antérieure figée telle qu''elle avait été remise.","type":"autre"}',
      true);
    update public.prescriptions
       set statut = 'finalisee',
           finalisee_le = created_at,
           finalisation_origine = 'reprise',
           empreinte = encode(sha256(convert_to(content, 'UTF8')), 'hex')
     where (created_at at time zone 'Africa/Casablanca')::date
         < (now()      at time zone 'Africa/Casablanca')::date;
    perform set_config('monrdv.motif', '', true);
  end if;
end $$;

-- Contraintes (posées après la reprise, nommées pour rester rejouables).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prescriptions_statut_valide') then
    alter table public.prescriptions add constraint prescriptions_statut_valide
      check (statut in ('brouillon', 'finalisee', 'remplacee', 'annulee'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prescriptions_origine_valide') then
    alter table public.prescriptions add constraint prescriptions_origine_valide
      check (finalisation_origine is null or finalisation_origine in ('impression', 'bouton', 'reprise'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prescriptions_motifs_bornes') then
    alter table public.prescriptions add constraint prescriptions_motifs_bornes
      check (length(coalesce(motif_correction, '')) <= 1000 and length(coalesce(motif_annulation, '')) <= 1000);
  end if;
  -- Une ordonnance finalisée, remplacée ou annulée a forcément été finalisée.
  if not exists (select 1 from pg_constraint where conname = 'prescriptions_finalisation_datee') then
    alter table public.prescriptions add constraint prescriptions_finalisation_datee
      check (statut = 'brouillon' or (finalisee_le is not null and empreinte is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prescriptions_annulation_motivee') then
    alter table public.prescriptions add constraint prescriptions_annulation_motivee
      check (statut <> 'annulee' or (annulee_le is not null and length(btrim(coalesce(motif_annulation, ''))) > 0));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'prescriptions_correction_motivee') then
    alter table public.prescriptions add constraint prescriptions_correction_motivee
      check (remplace_id is null or length(btrim(coalesce(motif_correction, ''))) > 0);
  end if;
end $$;

-- Une version n'est corrigée qu'une fois : deux corrections parallèles de la
-- même ordonnance produiraient deux « versions 2 ».
create unique index if not exists uniq_prescriptions_remplace on public.prescriptions (remplace_id) where remplace_id is not null;
create index if not exists idx_prescriptions_racine on public.prescriptions (racine_id) where racine_id is not null;

comment on column public.prescriptions.statut is
  'brouillon | finalisee | remplacee | annulee (v107). Texte figé dès la finalisation, imposé par trg_ordonnance_versions.';

-- ── 2. Le verrou ────────────────────────────────────────────────────────────
--
-- SECURITY DEFINER pour appeler journal_acteur() (réservée, v106) et lire la
-- version corrigée. Il ne s'appuie donc PAS sur la RLS : il revérifie
-- lui-même que la version corrigée est du même médecin et du même patient.

create or replace function public.ordonnance_versions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ancienne public.prescriptions%rowtype;
  v_acteur   jsonb;
  v_ignorees text[];
  v_fusion   boolean := coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on';
  v_vivante  boolean;
begin
  -- ── Suppression : le brouillon seulement (et les trois portes) ──
  if tg_op = 'DELETE' then
    if old.statut = 'brouillon' then
      return old;
    end if;
    select (to_jsonb(p) ->> 'efface_le') is null into v_vivante
      from public.patients p where p.id = old.patient_id;
    if coalesce(v_vivante, false) then
      raise exception 'Cette ordonnance a été remise au patient : elle ne peut pas être supprimée. Annulez-la avec un motif.'
        using errcode = 'P0001';
    end if;
    return old;
  end if;

  -- ── Création ──
  if tg_op = 'INSERT' then
    if new.statut not in ('brouillon', 'finalisee') then
      raise exception 'Une ordonnance naît en brouillon ou finalisée.' using errcode = 'P0001';
    end if;
    if new.remplace_id is not null then
      select * into v_ancienne from public.prescriptions where id = new.remplace_id for update;
      if not found or v_ancienne.doctor_id <> new.doctor_id or v_ancienne.patient_id <> new.patient_id then
        raise exception 'Ordonnance à corriger introuvable.' using errcode = 'P0002';
      end if;
      if v_ancienne.statut <> 'finalisee' then
        raise exception 'Seule une ordonnance finalisée se corrige (celle-ci est « % »).', v_ancienne.statut
          using errcode = 'P0001';
      end if;
      new.version   := v_ancienne.version + 1;
      new.racine_id := coalesce(v_ancienne.racine_id, v_ancienne.id);
    else
      new.version := 1;
      new.racine_id := null;
      new.motif_correction := null;
    end if;
    -- Rien de ce qui date ou signe ne vient du navigateur.
    new.finalisee_le := null; new.finalisee_par := null; new.finalisee_par_nom := null;
    new.finalisee_par_role := null; new.empreinte := null;
    new.annulee_le := null; new.annulee_par := null; new.motif_annulation := null;
    if new.statut = 'finalisee' then
      v_acteur := public.journal_acteur();
      new.finalisee_le       := clock_timestamp();
      new.finalisee_par      := (v_acteur ->> 'user_id')::uuid;
      new.finalisee_par_nom  := v_acteur ->> 'nom';
      new.finalisee_par_role := v_acteur ->> 'role';
      new.finalisation_origine := case when new.finalisation_origine in ('impression', 'bouton')
                                       then new.finalisation_origine else 'bouton' end;
      new.empreinte := encode(sha256(convert_to(new.content, 'UTF8')), 'hex');
    else
      new.finalisation_origine := null;
    end if;
    return new;
  end if;

  -- ── Modification ──
  -- Ce qui ne change jamais, quel que soit le statut.
  if new.id <> old.id or new.doctor_id <> old.doctor_id
     or new.version <> old.version
     or new.racine_id is distinct from old.racine_id
     or new.remplace_id is distinct from old.remplace_id
     or new.created_at <> old.created_at then
    raise exception 'Le rattachement et la version d''une ordonnance ne se modifient pas.' using errcode = 'P0001';
  end if;
  if new.patient_id <> old.patient_id and not v_fusion then
    raise exception 'Une ordonnance ne change pas de patient (hors fusion de doublons).' using errcode = 'P0001';
  end if;

  if old.statut = 'brouillon' then
    if new.statut not in ('brouillon', 'finalisee') then
      raise exception 'Un brouillon se finalise ou se supprime ; il ne s''annule pas.' using errcode = 'P0001';
    end if;
    -- Les champs de finalisation et d'annulation ne s'écrivent pas à la main.
    new.finalisee_le := null; new.finalisee_par := null; new.finalisee_par_nom := null;
    new.finalisee_par_role := null; new.empreinte := null;
    new.annulee_le := null; new.annulee_par := null; new.motif_annulation := null;
    if new.statut = 'finalisee' then
      if length(btrim(new.content)) = 0 then
        raise exception 'Une ordonnance vide ne se finalise pas.' using errcode = 'P0001';
      end if;
      v_acteur := public.journal_acteur();
      new.finalisee_le       := clock_timestamp();
      new.finalisee_par      := (v_acteur ->> 'user_id')::uuid;
      new.finalisee_par_nom  := v_acteur ->> 'nom';
      new.finalisee_par_role := v_acteur ->> 'role';
      new.finalisation_origine := case when new.finalisation_origine in ('impression', 'bouton')
                                       then new.finalisation_origine else 'bouton' end;
      new.empreinte := encode(sha256(convert_to(new.content, 'UTF8')), 'hex');
    else
      new.finalisation_origine := null;
    end if;
    return new;
  end if;

  -- Au-delà du brouillon, seules quelques colonnes bougent, selon le cas.
  -- Le rendez-vous peut toujours se détacher (RDV supprimé : ON DELETE SET NULL).
  v_ignorees := array['appointment_id'];
  if v_fusion then
    v_ignorees := v_ignorees || 'patient_id';
  end if;

  if old.statut = 'finalisee' and new.statut = 'annulee' then
    if length(btrim(coalesce(new.motif_annulation, ''))) = 0 then
      raise exception 'Le motif de l''annulation est obligatoire.' using errcode = 'P0001';
    end if;
    v_acteur := public.journal_acteur();
    new.annulee_le  := clock_timestamp();
    new.annulee_par := (v_acteur ->> 'user_id')::uuid;
    new.motif_annulation := left(btrim(new.motif_annulation), 1000);
    v_ignorees := v_ignorees || array['statut', 'annulee_le', 'annulee_par', 'motif_annulation'];
  elsif old.statut = 'finalisee' and new.statut = 'remplacee' then
    -- Seul le déclencheur de la version suivante pose ce statut.
    if coalesce(current_setting('monrdv.ordonnance_remplacee', true), '') <> old.id::text then
      raise exception 'Une ordonnance devient « remplacée » quand sa correction est finalisée, pas autrement.'
        using errcode = 'P0001';
    end if;
    v_ignorees := v_ignorees || 'statut';
  elsif new.statut is distinct from old.statut then
    raise exception 'Passage de « % » à « % » impossible.', old.statut, new.statut using errcode = 'P0001';
  end if;

  if (to_jsonb(new) - v_ignorees) is distinct from (to_jsonb(old) - v_ignorees) then
    raise exception 'Cette ordonnance est finalisée : son contenu ne peut plus être modifié. Utilisez « Corriger (nouvelle version) ».'
      using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke all on function public.ordonnance_versions() from public, anon, authenticated;

drop trigger if exists trg_ordonnance_versions on public.prescriptions;
create trigger trg_ordonnance_versions
  before insert or update or delete on public.prescriptions
  for each row execute function public.ordonnance_versions();

-- ── 3. La correction finalisée remplace l'ancienne version ────────────────
--
-- Déclencheur APRÈS : il tourne dans la même transaction que la
-- finalisation de la nouvelle version. Le nom (« trg_ordonnance_remplace »)
-- le fait passer après « trg_journal_medical » : l'événement de la nouvelle
-- version est écrit d'abord, puis celui de l'ancienne, avec le motif de la
-- correction.

create or replace function public.ordonnance_remplace_ancienne()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'finalisee' and new.remplace_id is not null
     and (tg_op = 'INSERT' or old.statut = 'brouillon') then
    perform set_config('monrdv.ordonnance_remplacee', new.remplace_id::text, true);
    perform set_config('monrdv.motif',
      jsonb_build_object('motif', new.motif_correction, 'type', 'correction')::text, true);
    update public.prescriptions
       set statut = 'remplacee'
     where id = new.remplace_id and statut = 'finalisee';
    perform set_config('monrdv.ordonnance_remplacee', '', true);
    perform set_config('monrdv.motif', '', true);
  end if;
  return null;
end $$;

revoke all on function public.ordonnance_remplace_ancienne() from public, anon, authenticated;

drop trigger if exists trg_ordonnance_remplace on public.prescriptions;
create trigger trg_ordonnance_remplace
  after insert or update on public.prescriptions
  for each row execute function public.ordonnance_remplace_ancienne();

-- ── 4. Le journal relie les versions ───────────────────────────────────────
--
-- La fonction du journal (v106) est reprise à l'identique, à un ajout près :
-- un événement sur une ligne qui porte `remplace_id` (une correction
-- d'ordonnance) renseigne `version_precedente_id`.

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
    champs, avant, apres, motif, motif_type, version_precedente_id,
    acteur_user_id, acteur_role, acteur_nom, acteur_email, origine, role_technique,
    appointment_id
  ) values (
    v_cabinet, v_cabinet, v_patient, v_entite, tg_table_name, v_entite_id, v_action,
    v_champs,
    case when tg_op = 'INSERT' then null else v_avant end,
    case when tg_op = 'DELETE' then null else v_apres end,
    v_motif ->> 'motif', v_motif ->> 'type',
    case when (v_ligne ->> 'remplace_id') ~ '^[0-9a-f-]{36}$' then (v_ligne ->> 'remplace_id')::uuid end,
    (v_acteur ->> 'user_id')::uuid, v_acteur ->> 'role', v_acteur ->> 'nom', v_acteur ->> 'email',
    v_acteur ->> 'origine', v_acteur ->> 'role_technique',
    case when (v_ligne ->> 'appointment_id') ~ '^[0-9a-f-]{36}$' then (v_ligne ->> 'appointment_id')::uuid end
  );

  return null;
end $$;

revoke all on function public.journaliser_modification() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ── Vérification (facultative, lecture seule) ──────────────────────────────
--   select statut, count(*) from public.prescriptions group by 1 order by 1;
--   -- attendu : des « finalisee » (les anciennes), et des « brouillon »
--   -- seulement pour celles d'aujourd'hui.
--
--   select count(*) = 2 from information_schema.triggers
--    where event_object_table = 'prescriptions'
--      and trigger_name in ('trg_ordonnance_versions', 'trg_ordonnance_remplace')
--    group by event_object_table;   -- (deux noms, plusieurs lignes par événement)
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Retirer les verrous rend les ordonnances de nouveau modifiables ; les
-- colonnes ajoutées peuvent rester (elles ne gênent pas l'ancien code) :
--   drop trigger if exists trg_ordonnance_remplace on public.prescriptions;
--   drop trigger if exists trg_ordonnance_versions on public.prescriptions;
--   drop function if exists public.ordonnance_remplace_ancienne();
--   drop function if exists public.ordonnance_versions();
-- Puis relancer la section 4 de la v106 (fonction journaliser_modification).
-- Supprimer les colonnes effacerait l'historique des versions : à ne faire
-- qu'après une sauvegarde, et seulement si aucune correction n'existe.
