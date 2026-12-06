-- ============================================================================
-- Migration v103 — FUSIONNER DEUX FICHES SANS RIEN PERDRE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- ── LE DÉFAUT ───────────────────────────────────────────────────────────────
--
-- La fusion de deux fiches en double (route /api/patients/merge) déplaçait
-- une LISTE ÉCRITE À LA MAIN de tables vers la fiche conservée, puis
-- supprimait le doublon. Tout ce qui manquait à la liste partait avec lui,
-- en cascade, sans erreur ni trace : devis et versements, feuilles de soins,
-- travaux de labo, parodonte, orthodontie, vaccins, consultations,
-- endoscopies, résultats, pathologies, registre des actes, consommation des
-- forfaits. La liste datait d'avant ces tables ; chaque table ajoutée depuis
-- l'avait rallongée en silence.
--
-- Deux défauts de plus :
--   · la fusion se faisait en plusieurs requêtes : une erreur au milieu
--     laissait la moitié du dossier sur une fiche, la moitié sur l'autre ;
--   · si les deux fiches avaient un odontogramme, celui du doublon était
--     détruit.
--
-- ── CE QUE FAIT CETTE MIGRATION ─────────────────────────────────────────────
--
-- Une fonction `fusionner_fiches_patient` qui fait TOUT dans une seule
-- transaction : si une étape échoue, rien n'a bougé.
--
-- Elle ne tient plus de liste : elle lit dans le catalogue de PostgreSQL
-- toutes les clés étrangères qui pointent vers `patients`, et les déplace
-- toutes. Une table créée demain sera reprise sans qu'on y pense.
--
-- Les odontogrammes sont réunis dent par dent ; en cas de conflit sur une
-- même dent, la fiche conservée l'emporte. L'historique des dents du doublon,
-- lui, est entièrement repris : rien de ce qui a été constaté ne disparaît.
--
-- Une consultation VALIDÉE est figée (v81) : son patient ne pouvait pas
-- changer, donc la fusion échouait. Le verrou laisse désormais passer le seul
-- changement de patient, et seulement pendant une fusion.
--
-- La fonction n'est exécutable que par le serveur (service_role). La route
-- vérifie avant l'appel que les deux fiches appartiennent au médecin
-- connecté ; la fonction le revérifie (même cabinet) avant de toucher à quoi
-- que ce soit.
-- ============================================================================

-- ── 1. Le verrou des documents validés laisse passer la fusion ─────────────
--
-- Fonction réécrite À L'IDENTIQUE de la v81, à une ligne près : pendant une
-- fusion (variable de transaction posée par la fonction plus bas), le
-- changement de `patient_id` n'est pas un changement de contenu.

create or replace function public.fige_document_valide()
returns trigger language plpgsql set search_path = public as $$
declare
  ignorees text[] := array['appointment_id', 'consultation_id', 'updated_at'];
begin
  if tg_op = 'UPDATE' and old.statut in ('validee', 'valide') then
    -- On autorise la seule transition qui a du sens : rien.
    if new.statut is distinct from old.statut then
      raise exception 'Un document validé ne peut pas changer de statut (%).', old.id
        using errcode = 'P0001';
    end if;
    -- Pendant une fusion de doublons, le document change de fiche sans
    -- changer de contenu.
    if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
      ignorees := ignorees || 'patient_id';
    end if;
    -- Toute modification de fond est refusée. On compare l'ancienne et la
    -- nouvelle ligne en ignorant les seules colonnes de rattachement.
    if to_jsonb(new) - ignorees is distinct from to_jsonb(old) - ignorees then
      raise exception 'Ce document est validé : son contenu ne peut plus être modifié (%).', old.id
        using errcode = 'P0001';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- ── 2. La fusion ────────────────────────────────────────────────────────────

create or replace function public.fusionner_fiches_patient(p_garder uuid, p_absorber uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cabinet_garder   uuid;
  v_cabinet_absorber uuid;
  v_dents_garder     jsonb;
  v_dents_absorber   jsonb;
  v_ligne            record;
  v_nombre           bigint;
  v_deplaces         jsonb := '{}'::jsonb;
begin
  if p_garder is null or p_absorber is null or p_garder = p_absorber then
    raise exception 'Fiches invalides' using errcode = '22023';
  end if;

  -- Verrouille les deux fiches (dans un ordre fixe : deux fusions croisées
  -- ne peuvent pas s'attendre l'une l'autre indéfiniment).
  perform 1 from public.patients
   where id in (p_garder, p_absorber)
   order by id
   for update;

  select doctor_id into v_cabinet_garder   from public.patients where id = p_garder;
  select doctor_id into v_cabinet_absorber from public.patients where id = p_absorber;
  if v_cabinet_garder is null or v_cabinet_absorber is null then
    raise exception 'Fiche introuvable' using errcode = 'P0002';
  end if;
  if v_cabinet_garder <> v_cabinet_absorber then
    raise exception 'Les deux fiches n''appartiennent pas au même cabinet' using errcode = '42501';
  end if;

  -- Une clé étrangère sur plusieurs colonnes ne saurait pas être déplacée
  -- par la boucle ci-dessous : plutôt que de la laisser partir en cascade,
  -- on refuse. Il n'en existe aucune aujourd'hui.
  if exists (
    select 1 from pg_constraint
     where contype = 'f'
       and confrelid = 'public.patients'::regclass
       and array_length(conkey, 1) > 1
  ) then
    raise exception 'Fusion impossible : une table liée aux patients a une clé composée, non prise en charge.'
      using errcode = '0A000';
  end if;

  -- Odontogramme : une seule ligne par patient (clé primaire). On réunit les
  -- deux schémas dent par dent ; sur une même dent, la fiche conservée
  -- l'emporte (`||` garde la valeur de droite).
  select teeth into v_dents_garder   from public.dental_charts where patient_id = p_garder;
  select teeth into v_dents_absorber from public.dental_charts where patient_id = p_absorber;
  if v_dents_absorber is not null then
    if v_dents_garder is null then
      update public.dental_charts set patient_id = p_garder where patient_id = p_absorber;
    else
      update public.dental_charts
         set teeth = v_dents_absorber || v_dents_garder, updated_at = now()
       where patient_id = p_garder;
      v_deplaces := v_deplaces || jsonb_build_object('dental_charts', 'réunis');
    end if;
  end if;

  -- Toutes les autres tables qui pointent vers une fiche patient, lues dans
  -- le catalogue : aucune liste à tenir à jour.
  perform set_config('monrdv.fusion_en_cours', 'on', true);

  for v_ligne in
    select c.conrelid::regclass as table_liee, a.attname as colonne
      from pg_constraint c
      join pg_attribute a
        on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'public.patients'::regclass
       and array_length(c.conkey, 1) = 1
       and c.conrelid <> 'public.dental_charts'::regclass
     order by 1, 2
  loop
    execute format('update %s set %I = $1 where %I = $2',
                   v_ligne.table_liee, v_ligne.colonne, v_ligne.colonne)
      using p_garder, p_absorber;
    get diagnostics v_nombre = row_count;
    if v_nombre > 0 then
      v_deplaces := v_deplaces || jsonb_build_object(v_ligne.table_liee::text, v_nombre);
    end if;
  end loop;

  perform set_config('monrdv.fusion_en_cours', '', true);

  -- La fiche en double est désormais vide de tout lien : sa suppression
  -- n'emporte plus rien.
  delete from public.patients where id = p_absorber;

  return v_deplaces;
end $$;

comment on function public.fusionner_fiches_patient(uuid, uuid) is
  'Fusionne deux fiches du même cabinet en une transaction : déplace toutes les lignes liées (lues dans le catalogue), réunit les odontogrammes, puis supprime le doublon. Réservée au service_role.';

-- Seul le serveur l'appelle. Sans ces lignes, n'importe quel compte connecté
-- pourrait l'appeler depuis le navigateur. C'est exactement la faille de
-- `merge_patients_atomic` (v44, août 2026), supprimée pour cette raison : une
-- fusion SECURITY DEFINER ouverte à `authenticated` laisse fusionner les
-- fiches de n'importe quel cabinet. Ne JAMAIS rouvrir ce droit.
revoke all on function public.fusionner_fiches_patient(uuid, uuid) from public;
revoke all on function public.fusionner_fiches_patient(uuid, uuid) from anon, authenticated;
grant execute on function public.fusionner_fiches_patient(uuid, uuid) to service_role;

notify pgrst, 'reload schema';

-- ── Vérification (facultative) ──────────────────────────────────────────────
-- Les tables que la fusion déplacera, lues comme elle les lit :
--
--   select c.conrelid::regclass as table_liee, a.attname as colonne
--     from pg_constraint c
--     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
--    where c.contype = 'f' and c.confrelid = 'public.patients'::regclass
--    order by 1;
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- (La route refuse alors de fusionner : elle ne retombe jamais sur
--  l'ancienne méthode qui perdait des données.)
--
--   drop function if exists public.fusionner_fiches_patient(uuid, uuid);
--   -- puis relancer le bloc `create or replace function public.fige_document_valide()`
--   -- de la migration v81 pour retrouver le verrou d'origine.
