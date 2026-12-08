-- ════════════════════════════════════════════════════════════════════════════
-- v114 — Cartographie des lésions et photographies cliniques
--        (phase 4 de la branche Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
-- À lancer APRÈS la v113 (et donc après v106 journal, v108 retrait, v110
-- socle de sécurité).
--
-- ADDITIVE : deux tables neuves, dix colonnes VIDES sur `patient_documents`,
-- des déclencheurs. Aucune ligne existante n'est modifiée, aucun fichier
-- n'est touché, aucune autre spécialité ne lit ni n'écrit ces colonnes.
--
-- ── 1. LES LÉSIONS SUIVIES (`lesions_cutanees`) ────────────────────────────
--
-- Une lésion posée sur le schéma du corps : une vue (face, dos, visage, cuir
-- chevelu, mains, pieds, ongles), une zone, un point (x, y entre 0 et 1), un
-- numéro attribué par la base (L1, L2… par patient), un type, une
-- description, une taille, la date de découverte, la consultation où elle a
-- été notée. Elle reste d'une consultation à l'autre : c'est tout l'intérêt.
--
-- Elle ne s'EFFACE pas depuis le cabinet (aucune règle de suppression) : elle
-- se RETIRE du suivi, avec un motif (« excisée », « erreur de saisie »…). La
-- suppression réelle passe par les portes existantes : suppression de la
-- fiche (cascade) ou effacement loi 09-08 (serveur).
--
-- ── 2. LES CONSENTEMENTS À LA PHOTOGRAPHIE (`consentements_photo`) ─────────
--
-- Qui (le patient), quand, comment (oral ou écrit — le formulaire signé peut
-- être joint), pour quoi (le suivi seulement, ou aussi l'enseignement après
-- anonymisation). Il se RETIRE (date + motif), ne se réactive pas : un
-- nouveau consentement se recueille. Le retrait n'efface pas les photos déjà
-- prises — si le patient le demande, on les retire du dossier.
--
-- La BASE refuse une photo clinique sans consentement actif du même
-- patient : la règle ne dépend pas de l'écran.
--
-- ── 3. LES PHOTOS : DES DOCUMENTS DU DOSSIER, PAS UNE TABLE DE PLUS ────────
--
-- `patient_documents` porte déjà tout ce qu'une photo médicale exige : dépôt
-- privé, URL temporaires, retrait avec motif (v108), interdiction d'effacer
-- (v108), règles du dépôt (v110), quota (v63), journal (v106), effacement
-- loi 09-08. Une table « photos » aurait dû reconstruire chacun d'eux.
--
-- Nouvelle catégorie 'photo_clinique', et dix colonnes facultatives :
--   vue, zone            — où (registre lib/cartographie.ts)
--   lesion_id            — la lésion suivie photographiée
--   consultation_id      — la consultation pendant laquelle elle a été prise
--   legende, mesure      — description ; mesure si disponible (« 8 mm, règle »)
--   annotations          — repères posés sur l'image [{x, y, texte}], x/y 0..1
--   sensible             — floutée dans les vignettes (zone intime, visage)
--   consentement_id      — le consentement sous lequel elle a été prise
--   miniature_path       — la vignette (même dossier privé du dépôt)
-- La date de prise réutilise `date_examen` (v94).
--
-- Une photo clinique n'est JAMAIS partagée dans l'espace patient : la base le
-- refuse (contrainte), quelle que soit l'interface.
--
-- Pas de clés étrangères sur lesion_id / consentement_id / consultation_id :
-- une clé « on delete set null » réécrirait la ligne, et le verrou v108 (un
-- document retiré ne se modifie pas) ferait alors échouer la suppression d'un
-- brouillon de consultation ou d'une fiche. La cohérence est vérifiée par un
-- déclencheur à l'écriture (même patient, même médecin) ; une référence
-- devenue orpheline est simplement ignorée à l'affichage.
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
-- (en bas du fichier)
-- ════════════════════════════════════════════════════════════════════════════


-- ── 1. Les lésions suivies ──────────────────────────────────────────────────

create table if not exists public.lesions_cutanees (
  id              uuid primary key default gen_random_uuid(),
  doctor_id       uuid not null references public.doctors(id) on delete cascade,
  patient_id      uuid not null references public.patients(id) on delete cascade,
  numero          integer,
  vue             text not null,
  zone            text not null,
  x               numeric not null,
  y               numeric not null,
  type            text,
  description     text,
  taille          text,
  decouverte_le   date default current_date,
  consultation_id uuid references public.consultations(id) on delete set null,
  statut          text not null default 'suivie',
  retiree_le      timestamptz,
  motif_retrait   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint lesions_cutanees_statut check (statut in ('suivie', 'retiree')),
  constraint lesions_cutanees_point check (x >= 0 and x <= 1 and y >= 0 and y <= 1),
  constraint lesions_cutanees_vue check (vue ~ '^[a-z_]{1,40}$'),
  constraint lesions_cutanees_zone check (zone ~ '^[a-z0-9_]{1,60}$'),
  constraint lesions_cutanees_longueurs check (
    coalesce(length(type), 0) <= 200 and coalesce(length(description), 0) <= 4000
    and coalesce(length(taille), 0) <= 200 and coalesce(length(motif_retrait), 0) <= 1000)
);

comment on table public.lesions_cutanees is
  'Dermatologie (v114) : lésions posées sur le schéma du corps, suivies d''une consultation à l''autre. Retirées avec motif, jamais effacées depuis le cabinet.';

create index if not exists idx_lesions_cutanees_patient
  on public.lesions_cutanees(patient_id, numero);

grant select, insert, update on public.lesions_cutanees to authenticated;
grant select, insert, update, delete on public.lesions_cutanees to service_role;

alter table public.lesions_cutanees enable row level security;

-- Le médecin, sur SES patients. Aucune règle de suppression : une lésion se
-- retire. (Colonnes préfixées : leçon v110.)
drop policy if exists "Médecin : lire ses lésions" on public.lesions_cutanees;
create policy "Médecin : lire ses lésions" on public.lesions_cutanees for select to authenticated
  using (lesions_cutanees.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : noter une lésion" on public.lesions_cutanees;
create policy "Médecin : noter une lésion" on public.lesions_cutanees for insert to authenticated
  with check (lesions_cutanees.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
    and exists (select 1 from public.patients p where p.id = lesions_cutanees.patient_id and p.doctor_id = lesions_cutanees.doctor_id));

drop policy if exists "Médecin : modifier une lésion" on public.lesions_cutanees;
create policy "Médecin : modifier une lésion" on public.lesions_cutanees for update to authenticated
  using (lesions_cutanees.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'))
  with check (lesions_cutanees.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
    and exists (select 1 from public.patients p where p.id = lesions_cutanees.patient_id and p.doctor_id = lesions_cutanees.doctor_id));

-- Numéro, retrait, date de modification : posés par la base.
create or replace function public.lesion_cutanee_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- Un verrou par patient : deux lésions notées au même instant ne
    -- reçoivent pas le même numéro.
    perform pg_advisory_xact_lock(hashtext('lesions_cutanees:' || new.patient_id::text));
    select coalesce(max(l.numero), 0) + 1 into new.numero
      from public.lesions_cutanees l where l.patient_id = new.patient_id;
    new.statut := 'suivie';
    new.retiree_le := null;
    new.motif_retrait := null;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  -- UPDATE
  new.numero := old.numero;          -- l'identifiant ne change pas
  new.created_at := old.created_at;
  new.updated_at := now();
  if new.statut = 'retiree' and old.statut = 'suivie' then
    new.motif_retrait := nullif(btrim(coalesce(new.motif_retrait, '')), '');
    if new.motif_retrait is null or length(new.motif_retrait) < 3 then
      raise exception 'Indiquez pourquoi cette lésion n''est plus suivie.' using errcode = 'P0001';
    end if;
    new.retiree_le := now();
  elsif new.statut = 'suivie' then
    new.retiree_le := null;
    new.motif_retrait := null;
  else
    new.retiree_le := old.retiree_le;
    new.motif_retrait := coalesce(nullif(btrim(coalesce(new.motif_retrait, '')), ''), old.motif_retrait);
  end if;
  return new;
end $$;

revoke all on function public.lesion_cutanee_regles() from public, anon, authenticated;

drop trigger if exists trg_lesion_cutanee_regles on public.lesions_cutanees;
create trigger trg_lesion_cutanee_regles
  before insert or update on public.lesions_cutanees
  for each row execute function public.lesion_cutanee_regles();


-- ── 2. Les consentements à la photographie ──────────────────────────────────

create table if not exists public.consentements_photo (
  id              uuid primary key default gen_random_uuid(),
  doctor_id       uuid not null references public.doctors(id) on delete cascade,
  patient_id      uuid not null references public.patients(id) on delete cascade,
  mode            text not null,
  portee          text not null default 'suivi',
  recueilli_le    date not null default current_date,
  note            text,
  document_id     uuid references public.patient_documents(id) on delete set null,
  retire_le       timestamptz,
  motif_retrait   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint consentements_photo_mode check (mode in ('oral', 'ecrit')),
  constraint consentements_photo_portee check (portee in ('suivi', 'suivi_enseignement')),
  constraint consentements_photo_longueurs check (
    coalesce(length(note), 0) <= 2000 and coalesce(length(motif_retrait), 0) <= 1000)
);

comment on table public.consentements_photo is
  'Dermatologie (v114) : consentement du patient à la photographie médicale. portee = suivi (dossier seulement) | suivi_enseignement (aussi l''enseignement, anonymisé). Retiré avec motif, jamais réactivé.';

create index if not exists idx_consentements_photo_patient
  on public.consentements_photo(patient_id, recueilli_le desc);

grant select, insert, update on public.consentements_photo to authenticated;
grant select, insert, update, delete on public.consentements_photo to service_role;

alter table public.consentements_photo enable row level security;

drop policy if exists "Médecin : lire ses consentements" on public.consentements_photo;
create policy "Médecin : lire ses consentements" on public.consentements_photo for select to authenticated
  using (consentements_photo.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : recueillir un consentement" on public.consentements_photo;
create policy "Médecin : recueillir un consentement" on public.consentements_photo for insert to authenticated
  with check (consentements_photo.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
    and exists (select 1 from public.patients p where p.id = consentements_photo.patient_id and p.doctor_id = consentements_photo.doctor_id));

drop policy if exists "Médecin : modifier un consentement" on public.consentements_photo;
create policy "Médecin : modifier un consentement" on public.consentements_photo for update to authenticated
  using (consentements_photo.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'))
  with check (consentements_photo.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
    and exists (select 1 from public.patients p where p.id = consentements_photo.patient_id and p.doctor_id = consentements_photo.doctor_id));

create or replace function public.consentement_photo_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.retire_le := null;
    new.motif_retrait := null;
    new.created_at := now();
    new.updated_at := now();
    if new.document_id is not null and not exists (
      select 1 from public.patient_documents d
       where d.id = new.document_id and d.patient_id = new.patient_id and d.doctor_id = new.doctor_id) then
      raise exception 'Le formulaire joint n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
    return new;
  end if;

  new.created_at := old.created_at;
  new.updated_at := now();
  -- Retiré : définitif. Un nouveau consentement se recueille.
  if old.retire_le is not null then
    if new.retire_le is null then
      raise exception 'Un consentement retiré ne se réactive pas : recueillez-en un nouveau.' using errcode = 'P0001';
    end if;
    new.retire_le := old.retire_le;
    new.motif_retrait := old.motif_retrait;
    return new;
  end if;
  if new.retire_le is not null then
    new.motif_retrait := nullif(btrim(coalesce(new.motif_retrait, '')), '');
    if new.motif_retrait is null or length(new.motif_retrait) < 3 then
      raise exception 'Indiquez le motif du retrait du consentement.' using errcode = 'P0001';
    end if;
    new.retire_le := now();
  else
    new.motif_retrait := null;
  end if;
  if new.document_id is not null and new.document_id is distinct from old.document_id and not exists (
    select 1 from public.patient_documents d
     where d.id = new.document_id and d.patient_id = new.patient_id and d.doctor_id = new.doctor_id) then
    raise exception 'Le formulaire joint n''appartient pas à ce dossier.' using errcode = '23514';
  end if;
  return new;
end $$;

revoke all on function public.consentement_photo_regles() from public, anon, authenticated;

drop trigger if exists trg_consentement_photo_regles on public.consentements_photo;
create trigger trg_consentement_photo_regles
  before insert or update on public.consentements_photo
  for each row execute function public.consentement_photo_regles();


-- ── 3. Les photos cliniques : colonnes sur patient_documents ────────────────

alter table public.patient_documents
  add column if not exists vue             text,
  add column if not exists zone            text,
  add column if not exists lesion_id       uuid,
  add column if not exists consultation_id uuid,
  add column if not exists legende         text,
  add column if not exists mesure          text,
  add column if not exists annotations     jsonb,
  add column if not exists sensible        boolean not null default false,
  add column if not exists consentement_id uuid,
  add column if not exists miniature_path  text;

-- La catégorie : la liste v80, plus 'photo_clinique'.
alter table public.patient_documents drop constraint if exists patient_documents_categorie_check;
alter table public.patient_documents add constraint patient_documents_categorie_check
  check (categorie is null or categorie in ('biologie', 'imagerie', 'anatomopathologie', 'compte_rendu', 'autre', 'photo_clinique'));

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'patient_documents_annotations_liste'
                  and conrelid = 'public.patient_documents'::regclass) then
    alter table public.patient_documents add constraint patient_documents_annotations_liste
      check (annotations is null or (jsonb_typeof(annotations) = 'array' and jsonb_array_length(annotations) <= 100));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'patient_documents_photo_longueurs'
                  and conrelid = 'public.patient_documents'::regclass) then
    alter table public.patient_documents add constraint patient_documents_photo_longueurs
      check (coalesce(length(legende), 0) <= 2000 and coalesce(length(mesure), 0) <= 200
         and coalesce(length(vue), 0) <= 40 and coalesce(length(zone), 0) <= 60);
  end if;
  -- Une photo clinique reste au cabinet : jamais dans l'espace patient.
  if exists (select 1 from information_schema.columns where table_schema = 'public'
              and table_name = 'patient_documents' and column_name = 'visible_patient')
     and not exists (select 1 from pg_constraint where conname = 'patient_documents_photo_non_partagee'
                      and conrelid = 'public.patient_documents'::regclass) then
    alter table public.patient_documents add constraint patient_documents_photo_non_partagee
      check (categorie is distinct from 'photo_clinique' or visible_patient is not true);
  end if;
end $$;

comment on column public.patient_documents.lesion_id is
  'Photo clinique (v114) : la lésion suivie (lesions_cutanees). Sans clé étrangère, vérifiée à l''écriture.';
comment on column public.patient_documents.consentement_id is
  'Photo clinique (v114) : le consentement actif sous lequel la photo a été prise (obligatoire, vérifié par la base).';
comment on column public.patient_documents.miniature_path is
  'Photo clinique (v114) : vignette, dans le même dossier privé du dépôt. Protégée comme le fichier principal.';

create index if not exists idx_patient_documents_photos
  on public.patient_documents(patient_id, date_examen desc, created_at desc)
  where categorie = 'photo_clinique';
create index if not exists idx_patient_documents_miniature
  on public.patient_documents(miniature_path) where miniature_path is not null;

-- Consentement exigé, références du même dossier. Ne contrôle que ce qui
-- change : une fusion de fiches (patient_id seul) n'est pas concernée.
create or replace function public.photo_clinique_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return new;
  end if;

  if new.categorie = 'photo_clinique'
     and (tg_op = 'INSERT' or old.categorie is distinct from 'photo_clinique'
          or new.consentement_id is distinct from old.consentement_id) then
    if new.consentement_id is null or not exists (
      select 1 from public.consentements_photo c
       where c.id = new.consentement_id and c.patient_id = new.patient_id
         and c.doctor_id = new.doctor_id and c.retire_le is null) then
      raise exception 'Une photographie clinique exige le consentement actif du patient.' using errcode = '23514';
    end if;
  end if;

  if new.lesion_id is not null and (tg_op = 'INSERT' or new.lesion_id is distinct from old.lesion_id) then
    if not exists (select 1 from public.lesions_cutanees l
                    where l.id = new.lesion_id and l.patient_id = new.patient_id and l.doctor_id = new.doctor_id) then
      raise exception 'Cette lésion n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;

  if new.consultation_id is not null and (tg_op = 'INSERT' or new.consultation_id is distinct from old.consultation_id) then
    if not exists (select 1 from public.consultations c
                    where c.id = new.consultation_id and c.patient_id = new.patient_id and c.doctor_id = new.doctor_id) then
      raise exception 'Cette consultation n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;

  -- La vignette suit le fichier : même dossier médecin/patient.
  if new.miniature_path is not null and (tg_op = 'INSERT' or new.miniature_path is distinct from old.miniature_path) then
    if split_part(new.miniature_path, '/', 1) <> new.doctor_id::text
       or split_part(new.miniature_path, '/', 2) <> new.patient_id::text then
      raise exception 'Vignette hors du dossier du patient.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.photo_clinique_regles() from public, anon, authenticated;

drop trigger if exists trg_photo_clinique_regles on public.patient_documents;
create trigger trg_photo_clinique_regles
  before insert or update of categorie, consentement_id, lesion_id, consultation_id, miniature_path
  on public.patient_documents
  for each row execute function public.photo_clinique_regles();

-- La consultation (ou la lésion) doit-elle aussi exister côté lésion ?
create or replace function public.lesion_cutanee_references()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.consultation_id is not null and (tg_op = 'INSERT' or new.consultation_id is distinct from old.consultation_id) then
    if not exists (select 1 from public.consultations c
                    where c.id = new.consultation_id and c.patient_id = new.patient_id and c.doctor_id = new.doctor_id) then
      raise exception 'Cette consultation n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.lesion_cutanee_references() from public, anon, authenticated;

drop trigger if exists trg_lesion_cutanee_references on public.lesions_cutanees;
create trigger trg_lesion_cutanee_references
  before insert or update of consultation_id on public.lesions_cutanees
  for each row execute function public.lesion_cutanee_references();


-- ── 4. La vignette est protégée comme le fichier ────────────────────────────
--
-- v110 : le navigateur ne peut effacer un fichier du dépôt que si AUCUN
-- document ne le désigne. La vignette est désignée par `miniature_path` : la
-- même fonction la reconnaît désormais. (Rien d'autre ne change.)

create or replace function public.fichier_dossier_reference(p_chemin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.patient_documents d
                  where d.file_path = p_chemin or d.miniature_path = p_chemin);
$$;

revoke all on function public.fichier_dossier_reference(text) from public, anon;
grant execute on function public.fichier_dossier_reference(text) to authenticated;


-- ── 5. Garde-fou patient ↔ médecin (v43) et journal (v106) ──────────────────

do $$
declare t text;
begin
  foreach t in array array['lesions_cutanees', 'consentements_photo'] loop
    execute format('drop trigger if exists trg_%I_patient_doctor_integrity on public.%I', t, t);
    execute format(
      'create trigger trg_%I_patient_doctor_integrity before insert or update of doctor_id, patient_id on public.%I for each row execute function public.assert_patient_belongs_to_doctor()',
      t, t);
  end loop;

  if to_regprocedure('public.journaliser_modification()') is not null then
    execute 'drop trigger if exists trg_journal_medical on public.lesions_cutanees';
    execute $q$create trigger trg_journal_medical after insert or update or delete on public.lesions_cutanees
      for each row execute function public.journaliser_modification('lesion', '{}')$q$;
    execute 'drop trigger if exists trg_journal_medical on public.consentements_photo';
    execute $q$create trigger trg_journal_medical after insert or update or delete on public.consentements_photo
      for each row execute function public.journaliser_modification('consentement_photo', '{}')$q$;
  end if;
end $$;

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns where table_schema = 'public'
--       and table_name = 'patient_documents'
--       and column_name in ('vue','zone','lesion_id','consultation_id','legende','mesure',
--                           'annotations','sensible','consentement_id','miniature_path'))   as colonnes,      -- 10
--     (select count(*) from pg_policies where tablename = 'lesions_cutanees')               as regles_lesions, -- 3
--     (select count(*) from pg_policies where tablename = 'consentements_photo')            as regles_consent, -- 3
--     (select count(*) from information_schema.triggers
--       where event_object_table in ('lesions_cutanees','consentements_photo')
--         and trigger_name = 'trg_journal_medical')                                         as journal,       -- 6
--     (select count(*) from pg_constraint where conname = 'patient_documents_photo_non_partagee') as non_partage; -- 1
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- L'application lit ces tables et colonnes avec prudence : on peut les laisser.
-- Pour les retirer (efface les lésions, consentements et les informations des
-- photos — sauvegarder d'abord :
--   select * from lesions_cutanees; select * from consentements_photo;
--   select * from patient_documents where categorie = 'photo_clinique';) :
--   ATTENTION : les fichiers des photos restent dans le dépôt ; une photo
--   clinique devenue « sans catégorie » réapparaîtrait dans l'onglet Documents.
--   drop trigger if exists trg_photo_clinique_regles on public.patient_documents;
--   drop function if exists public.photo_clinique_regles();
--   drop table if exists public.lesions_cutanees cascade;
--   drop table if exists public.consentements_photo cascade;
--   drop function if exists public.lesion_cutanee_regles();
--   drop function if exists public.lesion_cutanee_references();
--   drop function if exists public.consentement_photo_regles();
--   -- La fonction v110 d'origine :
--   create or replace function public.fichier_dossier_reference(p_chemin text)
--   returns boolean language sql stable security definer set search_path = public
--   as $$ select exists (select 1 from public.patient_documents d where d.file_path = p_chemin); $$;
--   -- Puis, une fois les photos reclassées ou retirées :
--   alter table public.patient_documents
--     drop constraint if exists patient_documents_photo_non_partagee,
--     drop constraint if exists patient_documents_annotations_liste,
--     drop constraint if exists patient_documents_photo_longueurs;
--   (la contrainte de catégorie v80 ne peut être reposée qu'une fois aucune
--    ligne 'photo_clinique' restante.)
