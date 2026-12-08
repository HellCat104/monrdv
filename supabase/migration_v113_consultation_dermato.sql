-- ════════════════════════════════════════════════════════════════════════════
-- v113 — Consultation dermatologique (phase 3 de la branche Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
--
-- ON RÉUTILISE LA CONSULTATION STRUCTURÉE, ON NE LA DOUBLE PAS
--
-- La table `consultations` (v81) sert déjà la gastro, le dentaire et le
-- généraliste : brouillon puis validation, verrou après validation (v81),
-- interdiction de supprimer une consultation validée (v110), garde-fou
-- patient ↔ médecin (v110), journal des modifications (v106), effacement au
-- titre de la loi 09-08. Une table « consultations_dermato » aurait dû
-- reconstruire chacun de ces mécanismes.
--
-- Il manquait seulement ce que la dermatologie écrit et que les autres
-- n'écrivent pas :
--
--   type_visite             — première consultation ou suivi
--   motifs_secondaires      — « et aussi : une tache sur le dos »
--   debut_troubles          — date ou ancienneté d'apparition, telle que dite
--   evolution               — extension, poussées, saisonnalité…
--   facteurs_declenchants   — soleil, stress, cosmétique, médicament…
--   traitements_en_cours    — repris du dossier, amendés ce jour
--   traitements_anterieurs  — repris du dossier (v112), amendés ce jour
--   reponse_traitements     — efficace, partielle, échec
--   effets_indesirables     — ce que les traitements ont provoqué
--   examen_cutane           — les lésions décrites une par une (localisation,
--                             type, nombre, dimensions, couleur, forme,
--                             bordures, surface, répartition, symptômes,
--                             évolution, observation)
--   diagnostics_secondaires
--   diagnostic_differentiel
--   actes                   — gestes réalisés ou prévus ce jour
--
-- Toutes FACULTATIVES, toutes vides à l'arrivée : rien n'est réécrit, et les
-- autres spécialités ne les lisent ni ne les écrivent.
--
-- PLUS une table : les MODÈLES DE CONSULTATION du médecin (« Mes modèles »).
-- Les trames livrées ne déposent que des intitulés ; le médecin écrit les
-- siennes, ou personnalise une trame livrée (sa version la remplace alors).
--
-- Idempotente : peut être relancée sans effet.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Les colonnes de la consultation ──────────────────────────────────────

alter table public.consultations add column if not exists type_visite text;
alter table public.consultations add column if not exists motifs_secondaires text;
alter table public.consultations add column if not exists debut_troubles text;
alter table public.consultations add column if not exists evolution text;
alter table public.consultations add column if not exists facteurs_declenchants text;
alter table public.consultations add column if not exists traitements_en_cours text;
alter table public.consultations add column if not exists traitements_anterieurs text;
alter table public.consultations add column if not exists reponse_traitements text;
alter table public.consultations add column if not exists effets_indesirables text;
alter table public.consultations add column if not exists examen_cutane jsonb;
alter table public.consultations add column if not exists diagnostics_secondaires text;
alter table public.consultations add column if not exists diagnostic_differentiel text;
alter table public.consultations add column if not exists actes text;

-- Deux valeurs possibles, ou rien ; une liste de lésions est une LISTE.
-- Contraintes nommées, posées une seule fois.
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'consultations_type_visite_valide'
                    and conrelid = 'public.consultations'::regclass) then
    alter table public.consultations
      add constraint consultations_type_visite_valide
      check (type_visite is null or type_visite in ('premiere', 'suivi'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'consultations_examen_cutane_liste'
                    and conrelid = 'public.consultations'::regclass) then
    alter table public.consultations
      add constraint consultations_examen_cutane_liste
      check (examen_cutane is null or jsonb_typeof(examen_cutane) = 'array');
  end if;
end $$;

comment on column public.consultations.type_visite is
  'Dermatologie : premiere | suivi. Null = non précisé.';
comment on column public.consultations.examen_cutane is
  'Dermatologie : lésions décrites ce jour, une entrée par lésion ou groupe de lésions (localisation, type, nombre, dimensions, couleur, forme, bordures, surface, repartition, symptomes, evolution, observation). Figé à la validation.';


-- ── 2. Les modèles de consultation du médecin ───────────────────────────────

create table if not exists public.consultation_modeles (
  id         uuid primary key default gen_random_uuid(),
  doctor_id  uuid not null references public.doctors(id) on delete cascade,
  -- La branche dont il dépose les rubriques : un modèle de dermatologie n'a
  -- pas de sens dans l'écran du gastro-entérologue.
  branche    text not null check (branche in ('dermatologie')),
  nom        text not null check (length(btrim(nom)) between 1 and 120),
  -- La trame livrée que ce modèle REMPLACE dans la liste, si le médecin l'a
  -- personnalisée. Null = un modèle à lui, en plus.
  remplace   text check (remplace is null or length(remplace) <= 60),
  -- { "cle_de_rubrique": "texte déposé dans la rubrique vide" }
  champs     jsonb not null default '{}'::jsonb
               check (jsonb_typeof(champs) = 'object'),
  archive_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.consultation_modeles is
  'Modèles de consultation écrits par le médecin. Ils ne remplissent que les rubriques vides ; archivés, jamais supprimés depuis l''écran.';

create index if not exists idx_consultation_modeles_medecin
  on public.consultation_modeles(doctor_id, branche) where archive_le is null;

-- Depuis le 30 oct. 2026, une table neuve n'hérite d'aucun droit.
grant select, insert, update, delete on public.consultation_modeles to service_role, authenticated;
-- Rien pour `anon`.

-- Le médecin seul : la secrétaire n'écrit pas de consultation.
alter table public.consultation_modeles enable row level security;

drop policy if exists "Médecin : lire" on public.consultation_modeles;
create policy "Médecin : lire" on public.consultation_modeles for select
  using (consultation_modeles.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : créer" on public.consultation_modeles;
create policy "Médecin : créer" on public.consultation_modeles for insert
  with check (consultation_modeles.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : modifier" on public.consultation_modeles;
create policy "Médecin : modifier" on public.consultation_modeles for update
  using (consultation_modeles.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'))
  with check (consultation_modeles.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : effacer" on public.consultation_modeles;
create policy "Médecin : effacer" on public.consultation_modeles for delete
  using (consultation_modeles.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

-- La date de modification se tient seule.
create or replace function public.consultation_modeles_maj()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_consultation_modeles_maj on public.consultation_modeles;
create trigger trg_consultation_modeles_maj
  before update on public.consultation_modeles
  for each row execute function public.consultation_modeles_maj();

notify pgrst, 'reload schema';

-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns
--       where table_schema = 'public' and table_name = 'consultations'
--         and column_name in ('type_visite','motifs_secondaires','debut_troubles','evolution',
--           'facteurs_declenchants','traitements_en_cours','traitements_anterieurs',
--           'reponse_traitements','effets_indesirables','examen_cutane',
--           'diagnostics_secondaires','diagnostic_differentiel','actes'))           as colonnes,     -- 13
--     (select count(*) from pg_constraint
--       where conname in ('consultations_type_visite_valide','consultations_examen_cutane_liste')) as contraintes, -- 2
--     (select count(*) from pg_policies where tablename = 'consultation_modeles')    as regles,       -- 4
--     (select count(*) from information_schema.role_table_grants
--       where table_name = 'consultation_modeles' and grantee = 'authenticated')     as droits;       -- 4
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Les colonnes et la table sont lues avec prudence par l'application : on peut
-- les laisser. Pour les retirer (efface leur contenu — sauvegarder d'abord :
--   select id, type_visite, motifs_secondaires, debut_troubles, evolution,
--          facteurs_declenchants, traitements_en_cours, traitements_anterieurs,
--          reponse_traitements, effets_indesirables, examen_cutane,
--          diagnostics_secondaires, diagnostic_differentiel, actes
--     from consultations where examen_cutane is not null or type_visite is not null;
--   select * from consultation_modeles;) :
--   ATTENTION : le verrou v81 refuse toute modification d'une consultation
--   validée ; retirer une colonne n'est pas une modification de ligne et
--   passe, mais efface la description des lésions des comptes rendus validés.
--   drop table if exists public.consultation_modeles;
--   drop function if exists public.consultation_modeles_maj();
--   alter table public.consultations
--     drop constraint if exists consultations_type_visite_valide,
--     drop constraint if exists consultations_examen_cutane_liste,
--     drop column if exists type_visite, drop column if exists motifs_secondaires,
--     drop column if exists debut_troubles, drop column if exists evolution,
--     drop column if exists facteurs_declenchants, drop column if exists traitements_en_cours,
--     drop column if exists traitements_anterieurs, drop column if exists reponse_traitements,
--     drop column if exists effets_indesirables, drop column if exists examen_cutane,
--     drop column if exists diagnostics_secondaires, drop column if exists diagnostic_differentiel,
--     drop column if exists actes;
