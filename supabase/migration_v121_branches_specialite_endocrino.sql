-- ============================================================================
-- Migration v121 — BRANCHES DE SPÉCIALITÉ : LE SOCLE, ET L'ENDOCRINOLOGIE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- Chantier des onze spécialités (14 déc. 2026), phase 1. Deux choses :
--
-- 1. L'ENDOCRINOLOGUE peut avoir le Cabinet complet. Jusqu'ici le
--    déclencheur v78 l'en empêchait (aucune interface développée). Même
--    fonction que la v111, « endocrin|diabétolog » ajouté à la liste.
--    Aucune ligne de `doctors` n'est modifiée : un endocrinologue en Agenda y
--    reste jusqu'à ce que l'administration lui ouvre le Cabinet complet.
--
-- 2. La table `suivi_specialite` : les FAITS du suivi (« fond d'œil fait le
--    3 mars », « suivi du diabète activé », « schéma d'insuline en vigueur »).
--    Les CHIFFRES (HbA1c, LDL…) n'y sont pas : ce sont des constantes, déjà
--    rangées dans `vital_signs.values`. Une table pour toutes les spécialités
--    à venir : seul le champ `type` et le contenu de `donnees` changent.
--
--    Un fait ne se modifie pas et ne s'efface pas : on l'ANNULE (annule_le),
--    et il reste lisible. Le médecin, et lui seul, lit et écrit les faits de
--    SES patients — pas le secrétariat, pas le patient.
--
-- Doit rester synchronisée avec brancheDeveloppee() (lib/plan.ts) et
-- BRANCHES_SPECIALITE (lib/specialites.ts).
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
-- 1. Relancer la fonction de la v111 (sans « endocrin|diabétolog »).
--    Un endocrinologue passé en Cabinet complet entre-temps redescendrait en
--    Agenda à la prochaine modification de sa fiche.
-- 2. `drop table public.suivi_specialite;` — SEULEMENT si aucun médecin ne
--    s'en est servi (vérifier `select count(*) from public.suivi_specialite`),
--    sinon on perd des faits médicaux. Le code vit sans elle : la carte
--    affiche « Le suivi attend une migration ».
-- ============================================================================

-- ── 1. Ouverture de la branche ────────────────────────────────────────────

create or replace function public.branche_developpee(p_specialty text, p_specialties text[])
returns boolean language sql immutable set search_path = public as $$
  -- « Médecin généraliste » en toutes lettres, et non « général » seul :
  -- « Chirurgien général » contient le mot sans être de cette branche.
  select coalesce(
    array_to_string(
      case
        when p_specialties is not null and array_length(p_specialties, 1) > 0 then p_specialties
        when p_specialty is not null then array[p_specialty]
        else array[]::text[]
      end,
      ' | ')
      ~* '(m[ée]decin g[ée]n[ée]raliste|p[ée]diatr|dent|stomato|orthodont|odonto|gastro|dermato|endocrin|diab[ée]tolog)',
    false
  );
$$;

comment on function public.branche_developpee(text, text[]) is
  'Cette spécialité a-t-elle une interface médecin développée ? Généraliste, pédiatre, dentiste, gastro-entérologue, dermatologue (v111), endocrinologue (v121) à ce jour. Un tableau specialties VIDE retombe sur specialty (v83). Doit rester synchronisée avec brancheDeveloppee() dans lib/plan.ts.';

-- ── 2. Les faits du suivi ─────────────────────────────────────────────────

create table if not exists public.suivi_specialite (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  patient_id  uuid not null references public.patients(id) on delete cascade,
  -- 'examen' | 'programme' | 'fiche:<clé>' — libre pour les branches à venir,
  -- mais court et sans espace.
  type        text not null check (type ~ '^[a-z_]+(:[a-z_0-9]+)?$' and length(type) <= 60),
  fait_le     date not null default current_date,
  donnees     jsonb not null default '{}'::jsonb check (jsonb_typeof(donnees) = 'object'),
  created_at  timestamptz not null default now(),
  annule_le   timestamptz
);

create index if not exists idx_suivi_specialite_patient
  on public.suivi_specialite(patient_id, created_at desc);

-- Droits : les tables neuves reçoivent TOUT par défaut sur cette base
-- (constaté le 8 déc. 2026). On retire d'abord, on accorde ensuite le juste
-- nécessaire. Modifier = seulement poser `annule_le`.
revoke all on public.suivi_specialite from anon, authenticated;
grant select, insert on public.suivi_specialite to authenticated;
grant update (annule_le) on public.suivi_specialite to authenticated;
grant all on public.suivi_specialite to service_role;

alter table public.suivi_specialite enable row level security;

drop policy if exists "Médecin : lire" on public.suivi_specialite;
create policy "Médecin : lire" on public.suivi_specialite for select to authenticated
  using (doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

-- Le patient doit être celui du médecin : sans ce contrôle, un médecin
-- pourrait rattacher un fait au dossier d'un patient d'un autre cabinet.
drop policy if exists "Médecin : créer" on public.suivi_specialite;
create policy "Médecin : créer" on public.suivi_specialite for insert to authenticated
  with check (
    doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
    and exists (select 1 from public.patients p where p.id = patient_id and p.doctor_id = suivi_specialite.doctor_id)
    and annule_le is null
  );

drop policy if exists "Médecin : annuler" on public.suivi_specialite;
create policy "Médecin : annuler" on public.suivi_specialite for update to authenticated
  using (doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'))
  with check (doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));

-- Une annulation ne se défait pas : on ne « désannule » pas un fait, on en
-- crée un nouveau. Sans ce garde-fou, `update ... set annule_le = null`
-- passerait (le droit porte sur la colonne, pas sur la valeur).
create or replace function public.suivi_specialite_annulation()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.annule_le is not null then
    raise exception 'Ce fait est déjà annulé.';
  end if;
  if new.annule_le is null then
    raise exception 'Seule l''annulation est permise.';
  end if;
  return new;
end;
$$;
revoke all on function public.suivi_specialite_annulation() from public, anon, authenticated;

drop trigger if exists suivi_specialite_annulation on public.suivi_specialite;
create trigger suivi_specialite_annulation
  before update on public.suivi_specialite
  for each row execute function public.suivi_specialite_annulation();

notify pgrst, 'reload schema';

-- ── Vérification ────────────────────────────────────────────────────────────
-- 1. Les deux premières true, la dernière false :
-- select public.branche_developpee('Endocrinologue', null),
--        public.branche_developpee('Dermatologue', '{}'),
--        public.branche_developpee('Cardiologue', '{}');
-- 2. Les droits (attendu : authenticated = INSERT, SELECT ; anon : rien) :
-- select grantee, string_agg(privilege_type, ', ' order by privilege_type)
--   from information_schema.role_table_grants
--  where table_name = 'suivi_specialite' group by grantee;
