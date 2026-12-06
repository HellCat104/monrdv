-- ============================================================================
-- Migration v108 — LES DOCUMENTS DU DOSSIER : RETIRÉS, JAMAIS EFFACÉS
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
-- À lancer APRÈS la v106 (journal) : elle s'appuie sur journal_acteur().
--
-- Additive : cinq colonnes VIDES sur `patient_documents`, trois déclencheurs.
-- Aucune ligne existante n'est modifiée. Aucun fichier n'est touché.
--
-- ── LE CONSTAT ─────────────────────────────────────────────────────────────
--
-- Le dossier n'offrait AUCUN moyen d'écarter un document : la radio déposée
-- sur le mauvais patient, le compte rendu en double y restaient pour
-- toujours. Le seul bouton qui existait (dans une ancienne fenêtre, devenue
-- inaccessible) effaçait le fichier ET sa ligne, sans trace ni retour.
--
-- ── LA RÈGLE ───────────────────────────────────────────────────────────────
--
-- Un document se RETIRE du dossier : il disparaît des listes, de l'impression
-- et de l'espace patient, mais la ligne et le fichier restent. Le retrait
-- exige un motif ; la base pose elle-même la date et l'auteur (jamais une
-- valeur envoyée par le navigateur). Il se défait (« remettre dans le
-- dossier »). Le journal (v106) trace l'un et l'autre, motif compris.
--
-- La suppression DÉFINITIVE n'est possible que par les portes qui existent
-- déjà pour le journal : la suppression de la fiche patient (cascade) et
-- l'effacement au titre de la loi 09-08 (fiche marquée `efface_le`).
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
--
--   drop trigger if exists trg_document_retrait on public.patient_documents;
--   drop trigger if exists trg_zz_document_motif_fin on public.patient_documents;
--   drop trigger if exists trg_document_sans_effacement on public.patient_documents;
--
-- Les colonnes peuvent rester : vides ou non, elles ne gênent rien. Un
-- document retiré redevient visible si l'application ne filtre plus.
-- ============================================================================

-- ── 1. Les colonnes ─────────────────────────────────────────────────────────

alter table public.patient_documents
  add column if not exists archive_le        timestamptz,
  add column if not exists archive_par       uuid,
  add column if not exists archive_par_nom   text,
  add column if not exists motif_archive     text,
  add column if not exists motif_archive_type text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'patient_documents_motif_archive_type_check') then
    alter table public.patient_documents
      add constraint patient_documents_motif_archive_type_check
      check (motif_archive_type is null or motif_archive_type in ('erronee', 'obsolete', 'autre'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'patient_documents_motif_archive_longueur') then
    alter table public.patient_documents
      add constraint patient_documents_motif_archive_longueur
      check (motif_archive is null or length(motif_archive) <= 1000);
  end if;
end $$;

comment on column public.patient_documents.archive_le is
  'Retiré du dossier le… (NULL = visible). Le fichier et la ligne sont conservés. Posé par la base.';
comment on column public.patient_documents.motif_archive is
  'Motif du retrait, obligatoire. Type : erronee (erroné ou mal classé), obsolete, autre.';

-- Les listes ne lisent que les documents visibles.
create index if not exists idx_patient_documents_visibles
  on public.patient_documents(patient_id, created_at desc) where archive_le is null;

-- ── 2. Retirer, remettre : la base pose l'heure, l'auteur, et exige le motif ─
--
-- SECURITY DEFINER pour appeler journal_acteur() (réservée, v106). On ne lit
-- jamais `current_user` (leçon v52) : l'appelant vient du jeton.

create or replace function public.document_retrait()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acteur jsonb;
  v_fusion boolean := coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on';
  v_ignorees text[] := array['updated_at'];
begin
  -- RETRAIT : NULL → date.
  if old.archive_le is null and new.archive_le is not null then
    new.motif_archive := nullif(btrim(coalesce(new.motif_archive, '')), '');
    if new.motif_archive is null or length(new.motif_archive) < 3 then
      raise exception 'Indiquez pourquoi ce document est retiré du dossier.'
        using errcode = 'P0001';
    end if;
    if new.motif_archive_type is null then new.motif_archive_type := 'autre'; end if;
    v_acteur := public.journal_acteur();
    new.archive_le := now();
    new.archive_par := nullif(v_acteur ->> 'user_id', '')::uuid;
    new.archive_par_nom := coalesce(v_acteur ->> 'nom', v_acteur ->> 'email', 'Système');
    -- Le journal (déclencheur AFTER, même instruction) lit le motif ici. Il
    -- est RENDU juste après par trg_zz_document_motif_fin : sans cela, il
    -- s'appliquerait à toute modification suivante de la même transaction.
    perform set_config('monrdv.motif_avant_document', coalesce(current_setting('monrdv.motif', true), ''), true);
    perform set_config('monrdv.motif_par_document', 'on', true);
    perform set_config('monrdv.motif',
      jsonb_build_object('motif', new.motif_archive,
                         'type', case when new.motif_archive_type in ('erronee', 'obsolete') then new.motif_archive_type else 'autre' end)::text,
      true);
    return new;
  end if;

  -- REMISE dans le dossier : date → NULL. Le retrait passé reste au journal.
  if old.archive_le is not null and new.archive_le is null then
    new.archive_par := null;
    new.archive_par_nom := null;
    new.motif_archive := null;
    new.motif_archive_type := null;
    return new;
  end if;

  -- Un document RETIRÉ ne se modifie pas : on le remet d'abord. Seule la
  -- fusion de deux fiches le déplace (rattachement, rien d'autre).
  if old.archive_le is not null then
    if v_fusion then v_ignorees := v_ignorees || 'patient_id'; end if;
    if to_jsonb(new) - v_ignorees is distinct from to_jsonb(old) - v_ignorees then
      raise exception 'Ce document est retiré du dossier : remettez-le avant de le modifier.'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- Document visible : les champs du retrait ne se remplissent pas sans retrait.
  new.archive_par := old.archive_par;
  new.archive_par_nom := old.archive_par_nom;
  new.motif_archive := old.motif_archive;
  new.motif_archive_type := old.motif_archive_type;
  return new;
end $$;

revoke all on function public.document_retrait() from public, anon, authenticated;

drop trigger if exists trg_document_retrait on public.patient_documents;
create trigger trg_document_retrait
  before update on public.patient_documents
  for each row execute function public.document_retrait();

-- Rendre le motif d'avant, une fois le journal écrit. Les déclencheurs d'un
-- même moment se suivent dans l'ordre ALPHABÉTIQUE de leur nom :
-- « trg_zz_… » passe après « trg_journal_medical ».
create or replace function public.document_motif_fin()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('monrdv.motif_par_document', true), '') = 'on' then
    perform set_config('monrdv.motif', coalesce(current_setting('monrdv.motif_avant_document', true), ''), true);
    perform set_config('monrdv.motif_par_document', '', true);
  end if;
  return null;
end $$;

drop trigger if exists trg_zz_document_motif_fin on public.patient_documents;
create trigger trg_zz_document_motif_fin
  after update on public.patient_documents
  for each row execute function public.document_motif_fin();

-- ── 3. Pas d'effacement définitif hors des deux portes prévues ──────────────
--
-- Mêmes portes que le journal (v106) : fiche supprimée (cascade : la ligne
-- patient n'existe déjà plus) ou fiche effacée au titre de la loi 09-08.
-- Plus une troisième, propre aux documents qui pointent AUSSI vers le
-- médecin : la suppression du cabinet entier (la cascade depuis `doctors`
-- peut atteindre le document avant la fiche patient). Sans elle, supprimer
-- un compte médecin buterait sur un garde-fou de plus.
-- `efface_le` est lu par to_jsonb : si la v91 manquait, la colonne serait
-- absente et l'expression vaudrait NULL, sans faire échouer la fonction.

create or replace function public.document_sans_effacement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vivante boolean;
begin
  if not exists (select 1 from public.doctors d where d.id = old.doctor_id) then
    return old;  -- cabinet supprimé : cascade
  end if;
  select (to_jsonb(p) ->> 'efface_le') is null into v_vivante
    from public.patients p where p.id = old.patient_id;
  if coalesce(v_vivante, false) then
    raise exception 'Un document du dossier ne s''efface pas : retirez-le du dossier (avec un motif). Seules la suppression de la fiche ou son effacement (loi 09-08) l''effacent.'
      using errcode = '42501';
  end if;
  return old;
end $$;

revoke all on function public.document_sans_effacement() from public, anon, authenticated;

drop trigger if exists trg_document_sans_effacement on public.patient_documents;
create trigger trg_document_sans_effacement
  before delete on public.patient_documents
  for each row execute function public.document_sans_effacement();

notify pgrst, 'reload schema';

-- ── Vérification (facultative) ──────────────────────────────────────────────
-- select tgname from pg_trigger
--  where tgrelid = 'public.patient_documents'::regclass and not tgisinternal;
-- → trg_document_retrait, trg_document_sans_effacement, trg_journal_medical,
--   trg_zz_document_motif_fin,
--   trg_quota_stockage (et ceux qui existaient déjà).
