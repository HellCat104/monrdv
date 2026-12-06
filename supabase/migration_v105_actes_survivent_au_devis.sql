-- ============================================================================
-- Migration v105 — UN ACTE RÉALISÉ NE DISPARAÎT PLUS AVEC SA LIGNE DE DEVIS
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
-- Suppose la v101 (registre des actes) passée.
--
-- ── LE DÉFAUT ───────────────────────────────────────────────────────────────
--
-- Un acte venu d'un devis est lié à sa ligne (`actes_patient.quote_item_id`),
-- et ce lien était en ON DELETE CASCADE. Supprimer la ligne du devis — ou le
-- devis entier, qui supprime ses lignes — effaçait donc l'acte du registre,
-- même marqué « fini », même déjà porté sur une feuille de soins. Un soin
-- réellement fait disparaissait du dossier parce qu'on corrigeait un devis.
--
-- ── LA RÈGLE ────────────────────────────────────────────────────────────────
--
-- Quand une ligne de devis est supprimée :
--   · l'acte qui n'était qu'un PROJET (« à faire » ou « annulé », et sur
--     aucune feuille de soins) part avec elle : il n'existait que par le
--     devis ;
--   · l'acte RÉALISÉ ou EN COURS, ou déjà sur une feuille de soins, reste
--     dans le registre. Il perd seulement son lien au devis et devient un
--     acte ordinaire, avec sa date, ses dents et son prix.
-- ============================================================================

-- ── 1. Le lien ne détruit plus : il se détache ─────────────────────────────

do $$
declare
  v_nom text;
begin
  select c.conname into v_nom
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.conrelid = 'public.actes_patient'::regclass
     and c.contype = 'f'
     and a.attname = 'quote_item_id';
  if v_nom is not null then
    execute format('alter table public.actes_patient drop constraint %I', v_nom);
  end if;
end $$;

alter table public.actes_patient
  add constraint actes_patient_quote_item_id_fkey
  foreign key (quote_item_id) references public.quote_items(id) on delete set null;

-- ── 2. Les simples projets partent avec la ligne ───────────────────────────
--
-- Déclencheur AVANT la suppression de la ligne : il retire les actes qui
-- n'étaient que prévus ; la clé étrangère détache ensuite les autres. Le tout
-- dans la même instruction : jamais d'état intermédiaire.

create or replace function public.actes_suivent_ligne_supprimee()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  delete from public.actes_patient
   where quote_item_id = old.id
     and statut in ('a_faire', 'annule')
     and care_sheet_id is null;
  return old;
end $$;

drop trigger if exists trg_actes_suivent_ligne_supprimee on public.quote_items;
create trigger trg_actes_suivent_ligne_supprimee
  before delete on public.quote_items
  for each row execute function public.actes_suivent_ligne_supprimee();

notify pgrst, 'reload schema';

-- ── Vérification (facultative) ──────────────────────────────────────────────
--   select confdeltype from pg_constraint
--    where conname = 'actes_patient_quote_item_id_fkey';
--   -- attendu : n  (set null)
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
--   drop trigger if exists trg_actes_suivent_ligne_supprimee on public.quote_items;
--   drop function if exists public.actes_suivent_ligne_supprimee();
--   alter table public.actes_patient drop constraint actes_patient_quote_item_id_fkey;
--   alter table public.actes_patient add constraint actes_patient_quote_item_id_fkey
--     foreign key (quote_item_id) references public.quote_items(id) on delete cascade;
