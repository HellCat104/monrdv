-- ════════════════════════════════════════════════════════════════════════════
-- v112 — Dossier patient dermatologique (phase 2 de la branche Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
--
-- CE QUI MANQUAIT, ET RIEN D'AUTRE
--
-- La fiche porte déjà allergies, maladies chroniques, antécédents chirurgicaux
-- et familiaux, traitements de fond et étiquettes ; les pathologies suivies
-- ont leur table (v82). Il manquait trois informations propres à la peau :
--
--   phototype              — I à VI (Fitzpatrick). Il décide d'un laser, d'un
--                            peeling, d'une photothérapie, d'un conseil solaire.
--   antecedents_dermato    — l'histoire cutanée : acné sévère, eczéma de
--                            l'enfance, carcinome opéré, nævus surveillés…
--   traitements_anterieurs — ce qui a déjà été essayé, avec la réponse et les
--                            effets indésirables (« isotrétinoïne 2023, 6 mois,
--                            efficace ; chéilite »). Sans lui, on represcrit ce
--                            qui a échoué.
--
-- Trois colonnes FACULTATIVES sur `patients`, et non une table à part : la
-- fiche a déjà tout ce qu'il faut autour — le motif demandé quand on efface
-- une information (lib/motifs-dossier), le journal des modifications (v106),
-- la fusion des doublons, le droit d'accès du patient. Une table séparée
-- aurait dû reconstruire chacun de ces mécanismes, ou s'en passer.
--
-- Rien n'est réécrit : les colonnes arrivent vides. Les autres spécialités ne
-- les affichent pas.
--
-- Idempotente : peut être relancée sans effet.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Les colonnes ─────────────────────────────────────────────────────────

alter table public.patients add column if not exists phototype smallint;
alter table public.patients add column if not exists antecedents_dermato text;
alter table public.patients add column if not exists traitements_anterieurs text;

-- Un phototype vaut 1 à 6, ou rien. Contrainte nommée, posée une seule fois.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'patients_phototype_valide'
       and conrelid = 'public.patients'::regclass
  ) then
    alter table public.patients
      add constraint patients_phototype_valide
      check (phototype is null or phototype between 1 and 6);
  end if;
end $$;

comment on column public.patients.phototype is
  'Phototype de Fitzpatrick (1 à 6), saisi par le médecin. Null = non renseigné.';
comment on column public.patients.antecedents_dermato is
  'Antécédents dermatologiques personnels, en texte libre.';
comment on column public.patients.traitements_anterieurs is
  'Traitements déjà essayés, avec la réponse et les effets indésirables.';

-- ── 2. Le journal des modifications (v106) ──────────────────────────────────
--
-- Sur `patients`, le journal ne suit qu'une LISTE BLANCHE de colonnes
-- cliniques. Sans cette étape, un phototype corrigé ou un antécédent effacé
-- ne laisserait aucune trace. On rebranche le même déclencheur, avec la même
-- liste augmentée des trois colonnes. Si la v106 n'est pas passée, rien n'est
-- fait.

do $$
begin
  if to_regprocedure('public.journaliser_modification()') is not null then
    execute 'drop trigger if exists trg_journal_medical on public.patients';
    execute $t$
      create trigger trg_journal_medical after insert or update or delete on public.patients
      for each row execute function public.journaliser_modification(
        'dossier',
        '{"suivre":["allergies","chronic_conditions","current_treatments","surgeries","family_history","vaccinations","vaccines","conditions","anamnese","blood_group","milestones","notes","gestational_age_weeks","phototype","antecedents_dermato","traitements_anterieurs"]}'
      )
    $t$;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns
--       where table_schema = 'public' and table_name = 'patients'
--         and column_name in ('phototype', 'antecedents_dermato', 'traitements_anterieurs')) as colonnes,        -- 3
--     (select count(*) from pg_constraint where conname = 'patients_phototype_valide')                         as contrainte,       -- 1
--     (select count(*) from information_schema.triggers
--       where event_object_table = 'patients' and trigger_name = 'trg_journal_medical'
--         and action_statement like '%traitements_anterieurs%')                                                as journal_branche;  -- 3 (insert, update, delete)
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Les colonnes sont facultatives et lues avec prudence par l'application : on
-- peut les laisser. Pour les retirer (efface leur contenu, à sauvegarder
-- d'abord : select id, phototype, antecedents_dermato, traitements_anterieurs
-- from patients where coalesce(phototype::text, antecedents_dermato, traitements_anterieurs) is not null) :
--   alter table public.patients drop constraint if exists patients_phototype_valide;
--   alter table public.patients drop column if exists phototype,
--     drop column if exists antecedents_dermato, drop column if exists traitements_anterieurs;
-- puis relancer la section 5 de migration_v106_journal_medical.sql pour
-- rebrancher le journal sur sa liste d'origine.
