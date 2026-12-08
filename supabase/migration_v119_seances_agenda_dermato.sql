-- ════════════════════════════════════════════════════════════════════════════
-- v119 — Les séances des protocoles dans l'agenda (phase 9 Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
-- Une séance de protocole (v116) n'avait qu'une date PRÉVUE : elle n'existait
-- ni dans l'agenda, ni chez la secrétaire. Une séance « prévue le 12 » sans
-- rendez-vous est une séance que personne n'a réservée.
--
-- Cette migration :
--   1. relie une séance à SON rendez-vous (seances_protocole.appointment_id) ;
--   2. fait suivre la séance quand le rendez-vous bouge : déplacé → la date
--      prévue suit ; annulé, ou patient marqué absent → la séance redevient
--      « à programmer » ;
--   3. crée le rendez-vous ET le lien dans une seule transaction
--      (programmer_seance), réservée aux routes serveur.
--
-- ADDITIVE. Aucune donnée existante n'est réécrite, aucune table supprimée.
-- Les autres spécialités n'ont aucune séance : le déclencheur posé sur les
-- rendez-vous ne trouve rien à mettre à jour chez elles.
-- Idempotente. Vérification et retour arrière en fin de fichier.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Le lien ──────────────────────────────────────────────────────────────

alter table public.seances_protocole
  add column if not exists appointment_id uuid references public.appointments(id) on delete set null;

comment on column public.seances_protocole.appointment_id is
  'v119 : rendez-vous pris pour cette séance. Tant que la séance est prévue, sa date prévue EST celle du rendez-vous (tenu par seance_protocole_regles). Rendez-vous annulé ou patient absent : le lien tombe, la séance redevient à programmer.';

create index if not exists idx_seances_protocole_rdv
  on public.seances_protocole (appointment_id) where appointment_id is not null;


-- ── 2. Règles des séances : celles de la v116, plus le lien au rendez-vous ──

create or replace function public.seance_protocole_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_proto public.protocoles_dermato;
  v_rdv   record;
begin
  new.updated_at := now();
  if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return new;
  end if;
  select * into v_proto from public.protocoles_dermato where id = new.protocole_id;
  if not found or v_proto.patient_id <> new.patient_id or v_proto.doctor_id <> new.doctor_id then
    raise exception 'Cette séance n''appartient pas à ce protocole.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.protocole_id <> old.protocole_id then
    raise exception 'Une séance ne change pas de protocole.' using errcode = '23514';
  end if;

  -- « Réalisée » ne s'écrit que par realiser_seance (qui pose le drapeau), ou
  -- se défait quand l'acte de la séance est annulé (déclencheur de l'acte).
  if new.statut = 'realisee' and (tg_op = 'INSERT' or old.statut <> 'realisee')
     and coalesce(current_setting('monrdv.realisation_seance', true), '') <> 'on' then
    raise exception 'Une séance se réalise en enregistrant son acte.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.statut = 'realisee' and new.statut <> 'realisee'
     and coalesce(current_setting('monrdv.realisation_seance', true), '') <> 'on' then
    raise exception 'Pour défaire une séance réalisée, annulez son acte.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.statut = 'realisee' and new.statut = 'realisee'
     and ((new.acte_id is not null and new.acte_id is distinct from old.acte_id)
          or new.date_prevue is distinct from old.date_prevue)
     and coalesce(current_setting('monrdv.realisation_seance', true), '') <> 'on' then
    raise exception 'Une séance réalisée ne change ni d''acte ni de date.' using errcode = '23514';
  end if;
  if new.statut <> 'annulee' then new.motif_annulation := null; end if;

  -- v119 : le rendez-vous de la séance.
  if new.appointment_id is not null then
    select a.id, a.doctor_id, a.patient_id, a.date, a.status::text as statut,
           coalesce(a.attendance, '') = 'absent' as absent
      into v_rdv from public.appointments a where a.id = new.appointment_id;
    if new.appointment_id is distinct from (case when tg_op = 'UPDATE' then old.appointment_id end) then
      -- Un lien NOUVEAU : rendez-vous du même dossier, actif, séance à faire.
      if not found or v_rdv.doctor_id <> new.doctor_id or v_rdv.patient_id <> new.patient_id then
        raise exception 'Ce rendez-vous n''appartient pas à ce dossier.' using errcode = '23514';
      end if;
      if v_rdv.statut = 'cancelled' or v_rdv.absent then
        raise exception 'Ce rendez-vous est annulé ou le patient était absent.' using errcode = '23514';
      end if;
      if new.statut <> 'prevue' then
        raise exception 'Seule une séance prévue se rattache à un rendez-vous.' using errcode = '23514';
      end if;
    end if;
    -- Tant que la séance est à faire, le rendez-vous fait foi : sa date est
    -- la date prévue, et un rendez-vous annulé (ou manqué : patient marqué
    -- absent) ne retient plus la séance.
    if new.statut = 'prevue' then
      if not found or v_rdv.statut = 'cancelled' or v_rdv.absent then
        new.appointment_id := null;
      else
        new.date_prevue := v_rdv.date;
      end if;
    end if;
  end if;
  return new;
end $$;

revoke all on function public.seance_protocole_regles() from public, anon, authenticated;


-- ── 3. Le rendez-vous bouge (date, statut, présence), la séance suit ─────────────────────────────────
-- Une mise à jour « à blanc » du lien suffit : la règle ci-dessus recalcule la
-- date prévue, ou retire le lien si le rendez-vous est annulé. Une seule
-- source de vérité, pas deux logiques à garder alignées.

create or replace function public.seances_suivent_rdv()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.seances_protocole
     set appointment_id = appointment_id
   where appointment_id = new.id and statut = 'prevue';
  return null;
end $$;

revoke all on function public.seances_suivent_rdv() from public, anon, authenticated;

drop trigger if exists trg_zz_seances_suivent_rdv on public.appointments;
create trigger trg_zz_seances_suivent_rdv
  after update of date, status, attendance on public.appointments
  for each row
  when (old.date is distinct from new.date or old.status is distinct from new.status
        or old.attendance is distinct from new.attendance)
  execute function public.seances_suivent_rdv();


-- ── 4. Programmer une séance : le rendez-vous et le lien, ensemble ──────────
-- Appelée par les routes serveur seulement (médecin ou secrétaire, après
-- contrôle de la session, du cabinet et des permissions). Les conflits de
-- créneau remontent tels quels (23505 même heure, 23P01 chevauchement) : la
-- route les traduit, séance par séance.

create or replace function public.programmer_seance(
  p_seance    uuid,
  p_doctor    uuid,
  p_date      date,
  p_time      time,
  p_type      uuid,
  p_duree     int,
  p_specialty text,
  p_token     text,
  p_poste     uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seance public.seances_protocole;
  v_proto  public.protocoles_dermato;
  v_rdv    uuid;
begin
  select * into v_seance from public.seances_protocole
   where id = p_seance and doctor_id = p_doctor for update;
  if not found then
    raise exception 'Séance introuvable.' using errcode = 'P0002';
  end if;
  if v_seance.statut <> 'prevue' then
    raise exception 'Cette séance n''est plus à programmer (réalisée ou annulée).' using errcode = '23514';
  end if;
  select * into v_proto from public.protocoles_dermato where id = v_seance.protocole_id;
  if v_proto.statut = 'arrete' then
    raise exception 'Ce protocole est arrêté.' using errcode = '23514';
  end if;
  if v_seance.appointment_id is not null and exists (
       select 1 from public.appointments a
        where a.id = v_seance.appointment_id and a.status::text <> 'cancelled'
          and coalesce(a.attendance, '') <> 'absent') then
    raise exception 'Cette séance a déjà un rendez-vous.' using errcode = '23514';
  end if;
  if p_date is null or p_time is null then
    raise exception 'Date et heure requises.' using errcode = '23514';
  end if;

  insert into public.appointments
    (doctor_id, patient_id, date, time, status, notes, cancel_token, consultation_type_id,
     specialty, duration_minutes, consent_at, poste_id)
  values
    (p_doctor, v_seance.patient_id, p_date, p_time, 'confirmed', null, p_token, p_type,
     p_specialty, coalesce(p_duree, 30), null, p_poste)
  returning id into v_rdv;

  update public.seances_protocole set appointment_id = v_rdv where id = p_seance;
  return v_rdv;
end $$;

revoke all on function public.programmer_seance(uuid, uuid, date, time, uuid, int, text, text, uuid) from public, anon, authenticated;
grant execute on function public.programmer_seance(uuid, uuid, date, time, uuid, int, text, text, uuid) to service_role;

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns where table_schema = 'public'
--       and table_name = 'seances_protocole' and column_name = 'appointment_id')        as lien,          -- 1
--     (select count(*) from pg_trigger where tgname = 'trg_zz_seances_suivent_rdv')       as declencheur,   -- 1
--     (select count(*) from pg_proc where proname = 'programmer_seance')                  as fonction,      -- 1
--     has_function_privilege('authenticated',
--       'programmer_seance(uuid,uuid,date,time,uuid,integer,text,text,uuid)', 'execute') as navigateur;    -- false
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Les rendez-vous créés restent des rendez-vous ordinaires. Pour retirer le lien
-- (les séances gardent leur date prévue) :
--   drop trigger trg_zz_seances_suivent_rdv on public.appointments;
--   drop function public.seances_suivent_rdv();
--   drop function public.programmer_seance(uuid, uuid, date, time, uuid, int, text, text, uuid);
--   alter table public.seances_protocole drop column appointment_id;
-- puis rejouer la fonction seance_protocole_regles() de la v116 (section 3).
