-- ════════════════════════════════════════════════════════════════════════════
-- v117 — Biopsies et examens (phase 7 Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
--
-- ADDITIVE. Aucune donnée existante n'est réécrite. Rien n'est reconstruit :
--
-- 1. `resultats` (v81, le suivi des résultats de la gastro-entérologie) sert
--    aussi au dermatologue. Il gagne de quoi suivre un examen de bout en bout :
--    indication, laboratoire, dates de prescription / prélèvement / envoi,
--    résultat saisi, décision médicale, suivi complémentaire, lésion et acte
--    (la biopsie) d'origine. Les lignes dermatologiques portent
--    `branche = 'dermato'` ; celles de la gastro gardent NULL et ne changent
--    pas de comportement (même suppression, mêmes statuts, mêmes écrans).
--    Deux types s'ajoutent (microbiologie, allergologie) et un statut
--    (« annulé ») : les listes ne font que s'allonger.
--    Un examen dermatologique ne s'efface pas : il s'annule, avec un motif.
--    Une fois lu par le médecin, son résultat et son document sont figés.
--
-- 2. `cabinet_laboratoires` (v93, l'annuaire des prothésistes) devient
--    l'annuaire de TOUS les laboratoires du cabinet, avec un type. Les
--    laboratoires existants sont des prothésistes : ils prennent ce type par
--    défaut, sans rien d'autre de changé.
--
-- Aucune nouvelle table : pas de droits à accorder ni à retirer.
-- Idempotente. Vérification et retour arrière en fin de fichier.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. L'annuaire des laboratoires, typé ────────────────────────────────────

alter table public.cabinet_laboratoires
  add column if not exists type_labo text not null default 'prothese';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'cabinet_laboratoires_type_labo_check'
                  and conrelid = 'public.cabinet_laboratoires'::regclass) then
    alter table public.cabinet_laboratoires add constraint cabinet_laboratoires_type_labo_check
      check (type_labo in ('prothese', 'anatomopathologie', 'biologie', 'imagerie', 'microbiologie', 'autre'));
  end if;
end $$;

comment on column public.cabinet_laboratoires.type_labo is
  'v117 : prothese (dentaire, valeur des laboratoires existants) | anatomopathologie | biologie | imagerie | microbiologie | autre.';


-- ── 2. Le suivi des résultats s'ouvre à la dermatologie ─────────────────────

alter table public.resultats
  add column if not exists branche              text,
  add column if not exists indication           text,
  add column if not exists laboratoire_id       uuid references public.cabinet_laboratoires(id) on delete set null,
  add column if not exists laboratoire_nom      text,
  add column if not exists prescrit_le          date,
  add column if not exists preleve_le           date,
  add column if not exists envoye_le            date,
  add column if not exists lesion_id            uuid references public.lesions_cutanees(id) on delete set null,
  add column if not exists acte_id              uuid references public.actes_patient(id) on delete set null,
  add column if not exists resultat             text,
  add column if not exists decision             text,
  add column if not exists suivi_complementaire text,
  add column if not exists suivi_fait_le        timestamptz,
  add column if not exists annule_le            timestamptz,
  add column if not exists motif_annulation     text;

-- Les listes de types et de statuts s'allongent (sur-ensembles des listes
-- v81) : on retire l'ancienne règle, quel que soit son nom, et on pose la
-- nouvelle. Aucune ligne existante ne peut la violer.
do $$
declare r record;
begin
  for r in select conname from pg_constraint
            where conrelid = 'public.resultats'::regclass and contype = 'c'
              and conname not in ('resultats_type_v117', 'resultats_statut_v117', 'resultats_dermato_valide')
              and (pg_get_constraintdef(oid) ~ 'type_resultat' or pg_get_constraintdef(oid) ~ 'statut')
  loop
    execute format('alter table public.resultats drop constraint %I', r.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'resultats_type_v117' and conrelid = 'public.resultats'::regclass) then
    alter table public.resultats add constraint resultats_type_v117 check (type_resultat in
      ('biologie', 'anatomopathologie', 'imagerie', 'microbiologie', 'allergologie', 'autre'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'resultats_statut_v117' and conrelid = 'public.resultats'::regclass) then
    alter table public.resultats add constraint resultats_statut_v117 check (statut in
      ('attendu', 'recu', 'examine', 'suivi_requis', 'annule'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'resultats_dermato_valide' and conrelid = 'public.resultats'::regclass) then
    alter table public.resultats add constraint resultats_dermato_valide check (
      (branche is null or branche = 'dermato')
      and (indication is null or length(indication) <= 500)
      and (laboratoire_nom is null or length(laboratoire_nom) <= 120)
      and (resultat is null or length(resultat) <= 8000)
      and (decision is null or length(decision) <= 2000)
      and (suivi_complementaire is null or length(suivi_complementaire) <= 1000)
      and (motif_annulation is null or length(motif_annulation) <= 300)
      and (statut <> 'annule' or (annule_le is not null and length(btrim(coalesce(motif_annulation, ''))) >= 3))
    );
  end if;
end $$;

create index if not exists idx_resultats_dermato
  on public.resultats (doctor_id, statut, attendu_le) where branche = 'dermato';
create index if not exists idx_resultats_acte on public.resultats (acte_id) where acte_id is not null;

comment on column public.resultats.branche is
  'v117 : ''dermato'' pour les examens du dermatologue (suivi complet, jamais effacés, annulés avec motif). NULL = gastro, inchangé.';
comment on column public.resultats.examine_le is
  'Lecture validée par le médecin (date et heure).';

-- Les règles d'un examen dermatologique.
create or replace function public.resultat_dermato_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.branche is not distinct from 'dermato' and new.branche is distinct from 'dermato' then
    raise exception 'Un examen dermatologique le reste.' using errcode = '23514';
  end if;
  if new.branche is distinct from 'dermato' then
    return new;
  end if;

  -- Références du même dossier.
  if new.lesion_id is not null and (tg_op = 'INSERT' or new.lesion_id is distinct from old.lesion_id) then
    if not exists (select 1 from public.lesions_cutanees l
                    where l.id = new.lesion_id and l.patient_id = new.patient_id and l.doctor_id = new.doctor_id) then
      raise exception 'Cette lésion n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  if new.acte_id is not null and (tg_op = 'INSERT' or new.acte_id is distinct from old.acte_id) then
    if not exists (select 1 from public.actes_patient a
                    where a.id = new.acte_id and a.patient_id = new.patient_id and a.doctor_id = new.doctor_id) then
      raise exception 'Cet acte n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  if new.consultation_id is not null and (tg_op = 'INSERT' or new.consultation_id is distinct from old.consultation_id) then
    if not exists (select 1 from public.consultations c
                    where c.id = new.consultation_id and c.patient_id = new.patient_id and c.doctor_id = new.doctor_id) then
      raise exception 'Cette consultation n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  if new.document_id is not null and (tg_op = 'INSERT' or new.document_id is distinct from old.document_id) then
    if not exists (select 1 from public.patient_documents d
                    where d.id = new.document_id and d.patient_id = new.patient_id and d.doctor_id = new.doctor_id) then
      raise exception 'Ce document n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  if new.laboratoire_id is not null and (tg_op = 'INSERT' or new.laboratoire_id is distinct from old.laboratoire_id) then
    if not exists (select 1 from public.cabinet_laboratoires l
                    where l.id = new.laboratoire_id and l.doctor_id = new.doctor_id) then
      raise exception 'Ce laboratoire n''est pas celui du cabinet.' using errcode = '23514';
    end if;
  end if;

  -- Dates dans l'ordre (prescription ≤ prélèvement ≤ envoi).
  if new.prescrit_le is not null and new.preleve_le is not null and new.preleve_le < new.prescrit_le then
    raise exception 'Le prélèvement ne peut pas précéder la prescription.' using errcode = '23514';
  end if;
  if new.preleve_le is not null and new.envoye_le is not null and new.envoye_le < new.preleve_le then
    raise exception 'L''envoi ne peut pas précéder le prélèvement.' using errcode = '23514';
  end if;

  -- Statuts : reçu → date de réception ; lu → date de lecture, et l'on ne
  -- revient plus en arrière ; annulé → seulement ce qui n'est pas reçu.
  if new.statut = 'recu' and new.recu_le is null then new.recu_le := current_date; end if;
  if new.statut in ('examine', 'suivi_requis') then
    if new.recu_le is null then new.recu_le := current_date; end if;
    if new.examine_le is null then new.examine_le := now(); end if;
  end if;
  if tg_op = 'UPDATE' and old.statut in ('examine', 'suivi_requis') and new.statut in ('attendu', 'recu', 'annule') then
    raise exception 'Un résultat lu ne revient pas en arrière.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and old.examine_le is not null
     and (new.resultat is distinct from old.resultat
          -- (document qui devient NULL : effacé avec le dossier — clé étrangère
          -- « on delete set null » ; on laisse passer.)
          or (new.document_id is not null and new.document_id is distinct from old.document_id)
          or new.examine_le is distinct from old.examine_le) then
    raise exception 'Ce résultat a été lu : il ne se modifie plus.' using errcode = '23514';
  end if;
  if new.statut = 'annule' then
    if tg_op = 'UPDATE' and old.statut not in ('attendu', 'annule') then
      raise exception 'Seul un examen en attente s''annule.' using errcode = '23514';
    end if;
    if new.annule_le is null then new.annule_le := now(); end if;
    new.motif_annulation := nullif(btrim(coalesce(new.motif_annulation, '')), '');
  elsif new.statut = 'attendu' then
    new.annule_le := null; new.motif_annulation := null;
  end if;
  if new.suivi_fait_le is not null and new.suivi_complementaire is null then
    raise exception 'Aucun suivi complémentaire n''était demandé.' using errcode = '23514';
  end if;
  return new;
end $$;

revoke all on function public.resultat_dermato_regles() from public, anon, authenticated;

drop trigger if exists trg_resultat_dermato_regles on public.resultats;
create trigger trg_resultat_dermato_regles
  before insert or update on public.resultats
  for each row execute function public.resultat_dermato_regles();

-- Un examen dermatologique ne s'efface pas depuis le cabinet (il s'annule).
-- La règle v81 reste pour la gastro (branche NULL).
drop policy if exists "Médecin : effacer" on public.resultats;
create policy "Médecin : effacer" on public.resultats
  for delete using (
    branche is null
    and doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'resultats'
--       and column_name in ('branche','indication','laboratoire_id','laboratoire_nom','prescrit_le','preleve_le',
--         'envoye_le','lesion_id','acte_id','resultat','decision','suivi_complementaire','suivi_fait_le',
--         'annule_le','motif_annulation'))                                                            as colonnes,  -- 15
--     (select count(*) from information_schema.columns where table_schema = 'public'
--       and table_name = 'cabinet_laboratoires' and column_name = 'type_labo')                        as labo,      -- 1
--     (select count(*) from pg_constraint where conrelid = 'public.resultats'::regclass
--       and conname in ('resultats_type_v117','resultats_statut_v117','resultats_dermato_valide'))     as regles,    -- 3
--     (select count(*) from pg_constraint where conrelid = 'public.resultats'::regclass and contype = 'c'
--       and conname not in ('resultats_type_v117','resultats_statut_v117','resultats_dermato_valide')
--       and (pg_get_constraintdef(oid) ~ 'type_resultat' or pg_get_constraintdef(oid) ~ 'statut'))    as anciennes, -- 0
--     (select count(*) from pg_trigger where tgname = 'trg_resultat_dermato_regles')                  as declencheur; -- 1
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Les colonnes peuvent rester (NULL pour la gastro). Pour revenir aux règles v81 :
--   drop trigger trg_resultat_dermato_regles on resultats;
--   drop policy "Médecin : effacer" on resultats;
--   create policy "Médecin : effacer" on resultats for delete
--     using (doctor_id in (select id from doctors where email = auth.jwt() ->> 'email'));
--   (les listes de types et de statuts ne se raccourcissent qu'après avoir
--   vérifié qu'aucune ligne n'utilise microbiologie, allergologie ou annule :
--   select count(*) from resultats where type_resultat in ('microbiologie','allergologie') or statut = 'annule';)
