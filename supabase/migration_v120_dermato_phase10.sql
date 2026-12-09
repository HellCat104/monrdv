-- ════════════════════════════════════════════════════════════════════════════
-- v120 — Dermatologie, phase 10 (tests globaux) : trois corrections de base
-- ════════════════════════════════════════════════════════════════════════════
-- 1. DEUX INDEX. Les onglets Actes et Protocoles du dossier lisent
--    acte_produits et seances_protocole PAR PATIENT ; aucun index ne portait
--    sur patient_id : toute la table, tous cabinets confondus, était parcourue
--    à chaque ouverture d'onglet.
--
-- 2. DROITS. Sur ce projet, une table neuve reçoit TOUS les droits pour anon
--    et authenticated (constaté le 8 déc. 2026). Les v115, v116 et v118
--    les retirent ; les v113 et v114 non. La RLS protégeait déjà (aucune ligne
--    sans e-mail dans le jeton, aucune politique DELETE) : c'est une défense en
--    profondeur, sans effet sur l'application.
--      · consultation_modeles : rien pour anon ; le médecin garde lecture,
--        création, modification et suppression (l'écran « Mes modèles » s'en
--        sert) ;
--      · lesions_cutanees, consentements_photo : rien pour anon ; le médecin
--        lit, crée, modifie — jamais de suppression (une lésion se « retire »,
--        un consentement se « révoque », la trace reste).
--
-- 3. AJOUTER LE PRIX D'UN ACTE AU RENDEZ-VOUS, EN UNE SEULE TRANSACTION.
--    Le navigateur calculait le nouveau montant dû à partir de la valeur lue à
--    l'ouverture de l'écran, puis l'envoyait tel quel : deux ajouts rapprochés
--    (laser puis biopsie, ou deux onglets) partaient du même montant, et le
--    premier était perdu alors que les deux actes portaient la marque
--    « ajouté ». La fonction relit le rendez-vous SOUS VERROU, additionne, pose
--    la marque et écrit — tout ou rien. Mêmes refus qu'avant (déjà facturé,
--    devis, déjà ajouté), plus : rendez-vous annulé.
--    SECURITY INVOKER : elle s'exécute avec les droits du médecin connecté,
--    sous la RLS — elle ne voit que ses actes et ses rendez-vous.
--    Sans cette migration, l'écran garde l'ancien chemin (il le détecte).
--
-- ADDITIVE. Aucune donnée réécrite, aucune table supprimée, aucune autre
-- spécialité concernée. Idempotente. Vérification et retour arrière en fin
-- de fichier.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Index ────────────────────────────────────────────────────────────────

create index if not exists idx_acte_produits_patient
  on public.acte_produits (patient_id, created_at desc);

create index if not exists idx_seances_protocole_patient
  on public.seances_protocole (patient_id, numero);


-- ── 2. Droits des tables v113 / v114 ────────────────────────────────────────

revoke all on public.consultation_modeles from anon;
revoke truncate, references, trigger on public.consultation_modeles from authenticated;

revoke all on public.lesions_cutanees from anon;
revoke delete, truncate, references, trigger on public.lesions_cutanees from authenticated;

revoke all on public.consentements_photo from anon;
revoke delete, truncate, references, trigger on public.consentements_photo from authenticated;


-- ── 3. Ajouter le prix d'un acte au rendez-vous ─────────────────────────────

create or replace function public.ajouter_acte_au_rdv(p_acte uuid)
returns numeric
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_acte  record;
  v_rdv   record;
  v_tarif numeric;
  v_du    numeric;
begin
  select id, appointment_id, prix, statut, ajoute_au_rdv_le
    into v_acte
    from public.actes_patient where id = p_acte
    for update;
  if not found then
    raise exception 'Acte introuvable.' using errcode = 'MRACT';
  end if;
  if v_acte.statut = 'annule' then
    raise exception 'Cet acte est annulé.' using errcode = 'MRACT';
  end if;
  if v_acte.ajoute_au_rdv_le is not null then
    raise exception 'Le prix de cet acte a déjà été ajouté au rendez-vous.' using errcode = 'MRACT';
  end if;
  if v_acte.appointment_id is null then
    raise exception 'Aucun rendez-vous rattaché à cet acte.' using errcode = 'MRACT';
  end if;
  if coalesce(v_acte.prix, 0) <= 0 then
    raise exception 'Cet acte n’a pas de prix.' using errcode = 'MRACT';
  end if;

  select id, status, amount_due, invoice_no, quote_id, consultation_type_id
    into v_rdv
    from public.appointments where id = v_acte.appointment_id
    for update;
  if not found then
    raise exception 'Rendez-vous introuvable.' using errcode = 'MRACT';
  end if;
  if v_rdv.status = 'cancelled' then
    raise exception 'Ce rendez-vous est annulé : rattachez l’acte à la visite qui a eu lieu.' using errcode = 'MRACT';
  end if;
  if v_rdv.invoice_no is not null then
    raise exception 'Ce rendez-vous est déjà facturé : le prix de l’acte ne peut plus s’y ajouter.' using errcode = 'MRACT';
  end if;
  if v_rdv.quote_id is not null then
    raise exception 'Ce rendez-vous est réglé sur un devis : ajoutez l’acte au devis.' using errcode = 'MRACT';
  end if;

  if v_rdv.amount_due is null and v_rdv.consultation_type_id is not null then
    select default_price into v_tarif from public.consultation_types where id = v_rdv.consultation_type_id;
  end if;
  v_du := round(coalesce(v_rdv.amount_due, v_tarif, 0) + v_acte.prix, 2);
  if v_du > 100000 then
    raise exception 'Montant total invalide (plus de 100 000 DH).' using errcode = 'MRACT';
  end if;

  update public.appointments set amount_due = v_du where id = v_rdv.id;
  update public.actes_patient set ajoute_au_rdv_le = now() where id = v_acte.id;
  return v_du;
end $$;

revoke all on function public.ajouter_acte_au_rdv(uuid) from public, anon;
grant execute on function public.ajouter_acte_au_rdv(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from pg_indexes where indexname in
--       ('idx_acte_produits_patient', 'idx_seances_protocole_patient'))                 as index_,      -- 2
--     (select count(*) from information_schema.role_table_grants
--       where grantee = 'anon' and table_name in
--       ('consultation_modeles', 'lesions_cutanees', 'consentements_photo'))            as droits_anon, -- 0
--     (select count(*) from information_schema.role_table_grants
--       where grantee = 'authenticated' and privilege_type = 'DELETE'
--       and table_name in ('lesions_cutanees', 'consentements_photo'))                  as suppression, -- 0
--     has_function_privilege('authenticated', 'ajouter_acte_au_rdv(uuid)', 'execute')  as fonction,    -- true
--     has_function_privilege('anon', 'ajouter_acte_au_rdv(uuid)', 'execute')           as anon_;       -- false
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- L'écran revient de lui-même à l'ancien chemin si la fonction disparaît.
--   drop function public.ajouter_acte_au_rdv(uuid);
--   drop index public.idx_acte_produits_patient;
--   drop index public.idx_seances_protocole_patient;
-- Les droits retirés n'étaient utilisés par aucun écran ; les rendre :
--   grant select, insert, update, delete on public.consultation_modeles to anon;
--   grant select, insert, update on public.lesions_cutanees to anon;
--   grant select, insert, update on public.consentements_photo to anon;
--   grant delete on public.lesions_cutanees, public.consentements_photo to authenticated;
