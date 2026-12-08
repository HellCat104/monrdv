-- ════════════════════════════════════════════════════════════════════════════
-- v115 — Pathologies, scores validés, surveillance (phase 5 de la Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
--
-- ADDITIVE. Aucune donnée existante n'est réécrite ; aucune colonne n'est
-- retirée ; les autres spécialités ne lisent ni n'écrivent ce qui suit.
--
-- 1. consultations.diagnostics_cim — les diagnostics codés de la consultation
--    (CIM-11, choix d'Asmaa du 8 déc. 2026) : [{ code, libelle, role,
--    systeme, version }]. Le code ET l'intitulé ET la version sont gardés tels
--    qu'au jour du diagnostic. Un diagnostic libre a un code nul.
--
-- 2. consultations.scores — les scores validés saisis ce jour (PASI, EASI,
--    SCORAD, SALT, DLQI, GEA, surface atteinte) : [{ type, donnees, options }].
--    On garde les ÉLÉMENTS ; la valeur est recalculée à l'affichage.
--
--    Ces deux colonnes, comme toutes celles de `consultations`, sont figées à
--    la validation par le verrou v81 (comparaison de la ligne entière) et
--    suivies par le journal v106 (déclencheur déjà posé sur la table).
--
-- 3. patient_pathologies.code_cim / libelle_cim / version_cim — le code
--    CIM-11 d'une pathologie suivie. Le libellé du médecin reste le sien ;
--    l'intitulé officiel est gardé à côté. Journal v106 déjà posé.
--
-- 4. plans_surveillance — les plans écrits par le dermatologue (« bilan
--    lipidique à 1 mois »…). MonRDV n'en livre AUCUN : le contenu médical est
--    celui du médecin. Appliquer un plan à un patient crée des rappels de
--    suivi (table `recalls`, source 'surveillance').
--
-- 5. recalls.source_type accepte 'surveillance'.
--
-- Idempotente : peut être relancée sans effet.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1 et 2. La consultation ─────────────────────────────────────────────────

alter table public.consultations add column if not exists diagnostics_cim jsonb;
alter table public.consultations add column if not exists scores jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'consultations_diagnostics_cim_liste'
                    and conrelid = 'public.consultations'::regclass) then
    alter table public.consultations
      add constraint consultations_diagnostics_cim_liste
      check (diagnostics_cim is null
             or (jsonb_typeof(diagnostics_cim) = 'array' and jsonb_array_length(diagnostics_cim) <= 20));
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'consultations_scores_liste'
                    and conrelid = 'public.consultations'::regclass) then
    alter table public.consultations
      add constraint consultations_scores_liste
      check (scores is null
             or (jsonb_typeof(scores) = 'array' and jsonb_array_length(scores) <= 20));
  end if;
end $$;

comment on column public.consultations.diagnostics_cim is
  'Dermatologie : diagnostics codés [{code (CIM-11 ou null), libelle, role principal|secondaire, systeme, version}]. Figé à la validation.';
comment on column public.consultations.scores is
  'Dermatologie : scores validés saisis ce jour [{type, donnees, options}]. Valeur recalculée par l''application à partir des éléments. Figé à la validation.';


-- ── 3. Le code des pathologies suivies ──────────────────────────────────────

alter table public.patient_pathologies add column if not exists code_cim text;
alter table public.patient_pathologies add column if not exists libelle_cim text;
alter table public.patient_pathologies add column if not exists version_cim text;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'patient_pathologies_code_cim_valide'
                    and conrelid = 'public.patient_pathologies'::regclass) then
    alter table public.patient_pathologies
      add constraint patient_pathologies_code_cim_valide
      check (
        (code_cim is null and libelle_cim is null and version_cim is null)
        -- « is not null » en tête : sans lui, un code nul rend l'expression
        -- NULL, et un CHECK qui vaut NULL laisse passer la ligne.
        or (code_cim is not null and code_cim ~ '^[0-9A-Z]{4}(\.[0-9A-Z]{1,2})?$'
            and libelle_cim is not null and length(libelle_cim) between 1 and 300
            and (version_cim is null or length(version_cim) <= 10))
      );
  end if;
end $$;

comment on column public.patient_pathologies.code_cim is
  'Code CIM-11 MMS (OMS, licence CC BY-ND 3.0 IGO). libelle_cim : intitulé officiel au jour du codage ; version_cim : version de la CIM (ex. 2026-01).';


-- ── 4. Les plans de surveillance du médecin ─────────────────────────────────

-- Une étape = { "intitule": "Bilan lipidique", "delai_jours": 30 } :
-- intitulé de 1 à 200 caractères, délai de 0 à 3650 jours après le début.
create or replace function public.plan_surveillance_etapes_valides(p jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare e jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return false; end if;
  if jsonb_array_length(p) < 1 or jsonb_array_length(p) > 30 then return false; end if;
  for e in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    -- coalesce partout : une clé absente donne NULL, et « if NULL » ne
    -- rejette rien.
    if coalesce(jsonb_typeof(e -> 'intitule'), '') <> 'string' then return false; end if;
    if coalesce(length(btrim(e ->> 'intitule')), 0) not between 1 and 200 then return false; end if;
    if coalesce(jsonb_typeof(e -> 'delai_jours'), '') <> 'number' then return false; end if;
    if (e ->> 'delai_jours')::numeric <> floor((e ->> 'delai_jours')::numeric)
       or (e ->> 'delai_jours')::numeric not between 0 and 3650 then return false; end if;
  end loop;
  return true;
end $$;

create table if not exists public.plans_surveillance (
  id         uuid primary key default gen_random_uuid(),
  doctor_id  uuid not null references public.doctors(id) on delete cascade,
  nom        text not null check (length(btrim(nom)) between 1 and 120),
  -- Le traitement ou la situation qu'il accompagne, en clair (facultatif).
  contexte   text check (contexte is null or length(contexte) <= 300),
  etapes     jsonb not null check (public.plan_surveillance_etapes_valides(etapes)),
  archive_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.plans_surveillance is
  'Plans de surveillance écrits par le médecin (étapes datées depuis le début du traitement). Aucun n''est livré par MonRDV. Archivés, jamais supprimés depuis l''écran.';

create index if not exists idx_plans_surveillance_medecin
  on public.plans_surveillance(doctor_id) where archive_le is null;

-- Depuis le 30 oct. 2026, une table neuve n'hérite d'aucun droit. Pas de
-- suppression : un plan s'archive.
grant select, insert, update on public.plans_surveillance to authenticated;
grant all on public.plans_surveillance to service_role;
-- Constaté le 8 déc. 2026 : les privilèges par défaut du projet donnent
-- encore TOUT à anon et authenticated sur une table neuve (vérification :
-- 7 droits au lieu de 3). On retire explicitement ce qui n'est pas voulu.
revoke all on public.plans_surveillance from anon;
revoke delete, truncate, references, trigger on public.plans_surveillance from authenticated;

alter table public.plans_surveillance enable row level security;

drop policy if exists "Médecin : lire" on public.plans_surveillance;
create policy "Médecin : lire" on public.plans_surveillance for select
  using (plans_surveillance.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : créer" on public.plans_surveillance;
create policy "Médecin : créer" on public.plans_surveillance for insert
  with check (plans_surveillance.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : modifier" on public.plans_surveillance;
create policy "Médecin : modifier" on public.plans_surveillance for update
  using (plans_surveillance.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'))
  with check (plans_surveillance.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

create or replace function public.plans_surveillance_maj()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_plans_surveillance_maj on public.plans_surveillance;
create trigger trg_plans_surveillance_maj
  before update on public.plans_surveillance
  for each row execute function public.plans_surveillance_maj();


-- ── 5. Les rappels issus d'un plan ──────────────────────────────────────────

-- La liste v81 + 'surveillance'. Les rappels existants ont tous une source de
-- l'ancienne liste (ou aucune) : la contrainte se pose sans réécrire.
alter table public.recalls drop constraint if exists recalls_source_type_check;
alter table public.recalls add constraint recalls_source_type_check
  check (source_type is null or source_type in ('consultation', 'endoscopie', 'resultat', 'surveillance'));

comment on column public.recalls.source_type is
  'consultation | endoscopie | resultat | surveillance — ce qui a motivé ce suivi. surveillance : source_id = plans_surveillance.id. NULL pour les rappels créés à la main.';

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns where table_schema = 'public'
--       and ((table_name = 'consultations' and column_name in ('diagnostics_cim','scores'))
--         or (table_name = 'patient_pathologies' and column_name in ('code_cim','libelle_cim','version_cim')))) as colonnes,    -- 5
--     (select count(*) from pg_constraint where conname in
--       ('consultations_diagnostics_cim_liste','consultations_scores_liste','patient_pathologies_code_cim_valide')) as contraintes, -- 3
--     (select count(*) from pg_policies where tablename = 'plans_surveillance')                                     as regles,      -- 3
--     (select count(*) from information_schema.role_table_grants
--       where table_name = 'plans_surveillance' and grantee = 'authenticated')                                       as droits,      -- 3
--     (select count(*) from pg_constraint where conname = 'recalls_source_type_check'
--       and pg_get_constraintdef(oid) like '%surveillance%')                                                          as rappels;     -- 1
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- L'application lit ces colonnes avec prudence : on peut les laisser. Pour les
-- retirer (efface leur contenu — sauvegarder d'abord :
--   select id, diagnostics_cim, scores from consultations where diagnostics_cim is not null or scores is not null;
--   select id, code_cim, libelle_cim, version_cim from patient_pathologies where code_cim is not null;
--   select * from plans_surveillance;
--   select * from recalls where source_type = 'surveillance';) :
--   delete from recalls where source_type = 'surveillance';   -- rappels issus d'un plan
--   alter table recalls drop constraint recalls_source_type_check;
--   alter table recalls add constraint recalls_source_type_check
--     check (source_type is null or source_type in ('consultation','endoscopie','resultat'));
--   drop table plans_surveillance;
--   drop function plan_surveillance_etapes_valides(jsonb);
--   alter table patient_pathologies drop constraint patient_pathologies_code_cim_valide,
--     drop column code_cim, drop column libelle_cim, drop column version_cim;
--   alter table consultations drop constraint consultations_diagnostics_cim_liste,
--     drop constraint consultations_scores_liste, drop column diagnostics_cim, drop column scores;
--   ATTENTION : supprimer une colonne de `consultations` ne passe pas par le
--   verrou v81 (ce n'est pas une modification de ligne) — c'est voulu, et
--   c'est aussi pourquoi la sauvegarde ci-dessus vient d'abord.
