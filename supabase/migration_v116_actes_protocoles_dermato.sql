-- ════════════════════════════════════════════════════════════════════════════
-- v116 — Actes, produits tracés, protocoles et séances (phase 6 Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
--
-- ADDITIVE. Aucune donnée existante n'est réécrite. Les dentistes ne voient
-- aucun changement : leurs actes gardent toutes les nouvelles colonnes à NULL.
--
-- 1. actes_patient (registre des actes, v101) s'ouvre aux actes
--    dermatologiques : type (cryothérapie, laser…), catégorie médicale ou
--    esthétique, indication, localisation, lésion, consultation, description,
--    compte rendu, coût de revient. Un acte dermatologique ne s'efface pas :
--    il s'annule, avec un motif (la règle de suppression ne vaut plus que pour
--    les actes sans type, c'est-à-dire dentaires — inchangés).
--
-- 2. acte_produits — ce qui a été utilisé pendant un acte : produit, n° de
--    lot, péremption, quantité. Ajouter un produit tiré du stock le SORT du
--    stock (public.stock_mouvement, v88) dans la même transaction ; le retirer
--    (avec motif) le fait rentrer. Le stock peut devenir négatif, comme
--    aujourd'hui (décision d'Asmaa du 7 déc. 2026). Jamais effacé.
--
-- 3. protocoles_dermato + seances_protocole — un traitement en plusieurs
--    séances (« laser, 6 séances, toutes les 4 semaines »). Module séparé des
--    forfaits de séances (choix d'Asmaa du 8 déc. 2026). Réaliser une séance
--    crée son acte ET la marque réalisée dans une seule transaction, sous
--    verrou : deux écrans ne peuvent pas réaliser deux fois la même séance.
--    Le statut du protocole se recalcule seul ; annuler l'acte d'une séance la
--    remet « prévue ».
--
-- 4. patient_documents.acte_id — une photo ou un document rattaché à un acte
--    (pas de clé étrangère, pour la même raison que la v114 : le verrou v108
--    d'un document retiré ; cohérence vérifiée à l'écriture).
--
-- Droits : les privilèges par défaut du projet donnent TOUT aux nouvelles
-- tables (constaté le 8 déc. 2026). On accorde puis on RÉVOQUE explicitement.
--
-- Idempotente. Vérification et retour arrière en fin de fichier.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Le registre des actes s'ouvre à la dermatologie ──────────────────────

alter table public.actes_patient
  add column if not exists type_acte        text,
  add column if not exists categorie_acte   text,
  add column if not exists indication       text,
  add column if not exists localisation     text,
  add column if not exists lesion_id        uuid references public.lesions_cutanees(id) on delete set null,
  add column if not exists consultation_id  uuid references public.consultations(id) on delete set null,
  add column if not exists description      text,
  add column if not exists compte_rendu     text,
  add column if not exists cout             numeric(10,2),
  add column if not exists ajoute_au_rdv_le timestamptz,
  add column if not exists motif_annulation text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'actes_patient_dermato_valide'
                  and conrelid = 'public.actes_patient'::regclass) then
    alter table public.actes_patient add constraint actes_patient_dermato_valide check (
      (type_acte is null or type_acte in ('cryotherapie', 'electrocoagulation', 'peeling', 'laser',
        'injection', 'microneedling', 'biopsie', 'chirurgie', 'autre'))
      and (categorie_acte is null or categorie_acte in ('medical', 'esthetique'))
      and (type_acte is not null or categorie_acte is null)
      and (indication is null or length(indication) <= 500)
      and (localisation is null or length(localisation) <= 200)
      and (description is null or length(description) <= 2000)
      and (compte_rendu is null or length(compte_rendu) <= 8000)
      and (cout is null or (cout >= 0 and cout <= 1000000))
      and (motif_annulation is null or length(motif_annulation) <= 300)
    );
  end if;
end $$;

create index if not exists idx_actes_patient_dermato
  on public.actes_patient (patient_id, date_acte desc) where type_acte is not null;

comment on column public.actes_patient.type_acte is
  'Dermatologie (v116) : cryotherapie | electrocoagulation | peeling | laser | injection | microneedling | biopsie | chirurgie | autre. NULL = acte dentaire.';
comment on column public.actes_patient.cout is
  'Dermatologie : coût de revient saisi par le médecin (facultatif). Le prix facturé reste `prix`.';
comment on column public.actes_patient.ajoute_au_rdv_le is
  'Dermatologie : quand le prix de l''acte a été ajouté au montant dû du rendez-vous (encaissement existant). Évite de l''ajouter deux fois.';

-- Les règles d'un acte dermatologique : références du même dossier, annulation
-- motivée, type qui ne s'efface pas.
create or replace function public.acte_dermato_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.type_acte is not null and new.type_acte is null then
    raise exception 'Un acte dermatologique garde son type.' using errcode = '23514';
  end if;
  if new.type_acte is null then
    return new;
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
  if new.appointment_id is not null and (tg_op = 'INSERT' or new.appointment_id is distinct from old.appointment_id) then
    if not exists (select 1 from public.appointments a
                    where a.id = new.appointment_id and a.patient_id = new.patient_id and a.doctor_id = new.doctor_id) then
      raise exception 'Ce rendez-vous n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;

  if new.statut = 'annule' and (tg_op = 'INSERT' or old.statut is distinct from 'annule') then
    new.motif_annulation := nullif(btrim(coalesce(new.motif_annulation, '')), '');
    if new.motif_annulation is null or length(new.motif_annulation) < 3 then
      raise exception 'Indiquez pourquoi cet acte est annulé.' using errcode = '23514';
    end if;
  end if;
  -- L'horodatage « ajouté au rendez-vous » ne se pose qu'une fois.
  if tg_op = 'UPDATE' and old.ajoute_au_rdv_le is not null
     and new.ajoute_au_rdv_le is distinct from old.ajoute_au_rdv_le and new.ajoute_au_rdv_le is not null then
    raise exception 'Le prix de cet acte a déjà été ajouté au rendez-vous.' using errcode = '23514';
  end if;
  return new;
end $$;

revoke all on function public.acte_dermato_regles() from public, anon, authenticated;

drop trigger if exists trg_acte_dermato_regles on public.actes_patient;
create trigger trg_acte_dermato_regles
  before insert or update on public.actes_patient
  for each row execute function public.acte_dermato_regles();

-- Un acte dermatologique ne s'efface pas depuis le cabinet : il s'annule.
-- La règle v101 reste pour les actes dentaires (type_acte NULL).
drop policy if exists "Médecin : supprimer ses actes" on public.actes_patient;
create policy "Médecin : supprimer ses actes" on public.actes_patient
  for delete using (
    type_acte is null
    and doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));


-- ── 2. Les produits utilisés pendant un acte ────────────────────────────────

create table if not exists public.acte_produits (
  id            uuid primary key default gen_random_uuid(),
  doctor_id     uuid not null references public.doctors(id) on delete cascade,
  patient_id    uuid not null references public.patients(id) on delete cascade,
  acte_id       uuid not null references public.actes_patient(id) on delete cascade,
  -- L'article du stock. NULL = produit noté sans gestion de stock.
  article_id    uuid references public.stock_articles(id) on delete set null,
  nom           text not null check (length(btrim(nom)) between 1 and 120),
  lot           text check (lot is null or length(lot) <= 60),
  peremption    date,
  quantite      numeric(12,2) not null check (quantite > 0 and quantite <= 100000),
  unite         text check (unite is null or length(unite) <= 30),
  -- Vrai quand l'ajout a fait sortir la quantité du stock.
  sortie_stock  boolean not null default false,
  retire_le     timestamptz,
  motif_retrait text check (motif_retrait is null or length(motif_retrait) <= 300),
  created_at    timestamptz not null default now()
);

comment on table public.acte_produits is
  'Dermatologie (v116) : produits utilisés pendant un acte (lot, péremption, quantité). Écrits par public.acte_ajouter_produit / acte_retirer_produit, qui tiennent le stock à jour. Jamais effacés depuis le cabinet.';

create index if not exists idx_acte_produits_acte on public.acte_produits (acte_id);
create index if not exists idx_acte_produits_lot on public.acte_produits (doctor_id, lower(lot)) where lot is not null;

grant select on public.acte_produits to authenticated;
grant all on public.acte_produits to service_role;
revoke all on public.acte_produits from anon;
revoke insert, update, delete, truncate, references, trigger on public.acte_produits from authenticated;

alter table public.acte_produits enable row level security;
drop policy if exists "Médecin : lire" on public.acte_produits;
create policy "Médecin : lire" on public.acte_produits for select
  using (acte_produits.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email'));
-- Écriture : seulement par les deux fonctions ci-dessous (SECURITY DEFINER),
-- qui vérifient elles-mêmes que l'acte est celui du médecin connecté.

create or replace function public.acte_ajouter_produit(
  p_acte uuid, p_article uuid, p_nom text, p_lot text, p_peremption date,
  p_quantite numeric, p_unite text
)
returns public.acte_produits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acte    public.actes_patient;
  v_article public.stock_articles;
  v_nom     text := btrim(coalesce(p_nom, ''));
  v_ligne   public.acte_produits;
begin
  select a.* into v_acte from public.actes_patient a
   where a.id = p_acte
     and a.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
   for update;
  if not found or v_acte.type_acte is null then
    raise exception 'Acte introuvable.' using errcode = 'P0002';
  end if;
  if v_acte.statut = 'annule' then
    raise exception 'Cet acte est annulé.' using errcode = '23514';
  end if;
  if p_quantite is null or p_quantite <= 0 then
    raise exception 'La quantité doit être supérieure à zéro.' using errcode = '23514';
  end if;

  if p_article is not null then
    select s.* into v_article from public.stock_articles s
     where s.id = p_article and s.doctor_id = v_acte.doctor_id;
    if not found then
      raise exception 'Article de stock introuvable.' using errcode = 'P0002';
    end if;
    if v_nom = '' then v_nom := v_article.nom; end if;
  end if;
  if v_nom = '' then
    raise exception 'Nommez le produit.' using errcode = '23514';
  end if;

  insert into public.acte_produits
    (doctor_id, patient_id, acte_id, article_id, nom, lot, peremption, quantite, unite, sortie_stock)
  values
    (v_acte.doctor_id, v_acte.patient_id, v_acte.id, p_article, left(v_nom, 120),
     nullif(left(btrim(coalesce(p_lot, '')), 60), ''), p_peremption, p_quantite,
     nullif(left(btrim(coalesce(p_unite, case when p_article is not null then v_article.unite end, '')), 30), ''),
     p_article is not null)
  returning * into v_ligne;

  -- La sortie de stock, dans la même transaction. Le motif ne nomme pas le
  -- patient : l'historique du stock peut être lu par l'équipe.
  if p_article is not null then
    perform public.stock_mouvement(p_article, 'sortie', p_quantite,
      'Acte du ' || to_char(v_acte.date_acte, 'DD/MM/YYYY') || ' — ' || v_acte.libelle);
  end if;
  return v_ligne;
end $$;

create or replace function public.acte_retirer_produit(p_ligne uuid, p_motif text)
returns public.acte_produits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ligne public.acte_produits;
  v_motif text := btrim(coalesce(p_motif, ''));
begin
  select l.* into v_ligne from public.acte_produits l
   where l.id = p_ligne
     and l.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> 'email')
   for update;
  if not found then
    raise exception 'Produit introuvable.' using errcode = 'P0002';
  end if;
  if v_ligne.retire_le is not null then
    raise exception 'Ce produit est déjà retiré.' using errcode = '23514';
  end if;
  if length(v_motif) < 3 then
    raise exception 'Indiquez pourquoi ce produit est retiré.' using errcode = '23514';
  end if;
  update public.acte_produits set retire_le = now(), motif_retrait = left(v_motif, 300)
   where id = p_ligne returning * into v_ligne;
  if v_ligne.sortie_stock and v_ligne.article_id is not null then
    perform public.stock_mouvement(v_ligne.article_id, 'entree', v_ligne.quantite,
      'Correction : produit retiré d''un acte (' || left(v_motif, 100) || ')');
  end if;
  return v_ligne;
end $$;

revoke all on function public.acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text) from public, anon;
revoke all on function public.acte_retirer_produit(uuid, text) from public, anon;
grant execute on function public.acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text) to authenticated, service_role;
grant execute on function public.acte_retirer_produit(uuid, text) to authenticated, service_role;


-- ── 3. Les protocoles et leurs séances ──────────────────────────────────────

create table if not exists public.protocoles_dermato (
  id              uuid primary key default gen_random_uuid(),
  doctor_id       uuid not null references public.doctors(id) on delete cascade,
  patient_id      uuid not null references public.patients(id) on delete cascade,
  intitule        text not null check (length(btrim(intitule)) between 1 and 120),
  type_acte       text not null check (type_acte in ('cryotherapie', 'electrocoagulation', 'peeling', 'laser',
                    'injection', 'microneedling', 'biopsie', 'chirurgie', 'autre')),
  categorie_acte  text not null default 'medical' check (categorie_acte in ('medical', 'esthetique')),
  indication      text check (indication is null or length(indication) <= 500),
  localisation    text check (localisation is null or length(localisation) <= 200),
  lesion_id       uuid references public.lesions_cutanees(id) on delete set null,
  frequence_jours int not null check (frequence_jours between 1 and 365),
  date_debut      date not null,
  -- Prix convenu pour l'ensemble (facultatif, information) ; le paiement
  -- passe par l'encaissement des rendez-vous.
  prix_convenu    numeric(10,2) check (prix_convenu is null or (prix_convenu >= 0 and prix_convenu <= 1000000)),
  observations    text check (observations is null or length(observations) <= 4000),
  statut          text not null default 'en_cours' check (statut in ('en_cours', 'termine', 'arrete')),
  motif_arret     text check (motif_arret is null or length(motif_arret) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint protocoles_dermato_arret_motive check (statut <> 'arrete' or length(btrim(coalesce(motif_arret, ''))) >= 3)
);

create table if not exists public.seances_protocole (
  id                uuid primary key default gen_random_uuid(),
  protocole_id      uuid not null references public.protocoles_dermato(id) on delete cascade,
  doctor_id         uuid not null references public.doctors(id) on delete cascade,
  patient_id        uuid not null references public.patients(id) on delete cascade,
  numero            int not null check (numero between 1 and 100),
  date_prevue       date not null,
  statut            text not null default 'prevue' check (statut in ('prevue', 'realisee', 'annulee')),
  -- L'acte qui a réalisé la séance : un acte ne réalise qu'une séance.
  acte_id           uuid unique references public.actes_patient(id) on delete set null,
  realisee_le       timestamptz,
  observation       text check (observation is null or length(observation) <= 2000),
  motif_annulation  text check (motif_annulation is null or length(motif_annulation) <= 300),
  updated_at        timestamptz not null default now(),
  constraint seances_protocole_numero_unique unique (protocole_id, numero),
  constraint seances_protocole_coherente check (
    (statut = 'realisee') = (realisee_le is not null)
    and (statut <> 'annulee' or length(btrim(coalesce(motif_annulation, ''))) >= 3)
  )
);

comment on table public.protocoles_dermato is
  'Dermatologie (v116) : traitement en plusieurs séances. Le statut se recalcule depuis les séances (sauf « arrêté », décision motivée du médecin). Jamais effacé depuis le cabinet.';
comment on table public.seances_protocole is
  'Dermatologie (v116) : séances d''un protocole. Réalisée par public.realiser_seance (acte + séance, une transaction, sous verrou). Annulée avec motif.';

create index if not exists idx_protocoles_dermato_patient on public.protocoles_dermato (patient_id, created_at desc);
create index if not exists idx_seances_protocole_protocole on public.seances_protocole (protocole_id, numero);
create index if not exists idx_seances_protocole_a_venir on public.seances_protocole (doctor_id, date_prevue) where statut = 'prevue';

grant select, insert, update on public.protocoles_dermato to authenticated;
grant select, insert, update on public.seances_protocole to authenticated;
grant all on public.protocoles_dermato to service_role;
grant all on public.seances_protocole to service_role;
revoke all on public.protocoles_dermato from anon;
revoke all on public.seances_protocole from anon;
revoke delete, truncate, references, trigger on public.protocoles_dermato from authenticated;
revoke delete, truncate, references, trigger on public.seances_protocole from authenticated;

alter table public.protocoles_dermato enable row level security;
alter table public.seances_protocole enable row level security;

do $$
declare t text;
begin
  foreach t in array array['protocoles_dermato', 'seances_protocole'] loop
    execute format('drop policy if exists "Médecin : lire" on public.%I', t);
    execute format('create policy "Médecin : lire" on public.%I for select using (%I.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> ''email''))', t, t);
    execute format('drop policy if exists "Médecin : créer" on public.%I', t);
    execute format('create policy "Médecin : créer" on public.%I for insert with check (%I.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> ''email''))', t, t);
    execute format('drop policy if exists "Médecin : modifier" on public.%I', t);
    execute format('create policy "Médecin : modifier" on public.%I for update using (%I.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> ''email'')) with check (%I.doctor_id in (select d.id from public.doctors d where d.email = auth.jwt() ->> ''email''))', t, t, t);
  end loop;
end $$;

-- Règles des protocoles : lésion du même dossier, horodatage.
create or replace function public.protocole_dermato_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return new;
  end if;
  if new.lesion_id is not null and (tg_op = 'INSERT' or new.lesion_id is distinct from old.lesion_id) then
    if not exists (select 1 from public.lesions_cutanees l
                    where l.id = new.lesion_id and l.patient_id = new.patient_id and l.doctor_id = new.doctor_id) then
      raise exception 'Cette lésion n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  if new.statut <> 'arrete' then new.motif_arret := null; end if;
  return new;
end $$;

-- Règles des séances : même dossier que le protocole, transitions permises.
create or replace function public.seance_protocole_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_proto public.protocoles_dermato;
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
  -- (acte_id qui devient NULL : l'acte a été effacé avec le dossier — clé
  -- étrangère « on delete set null » ; on laisse passer.)
  if tg_op = 'UPDATE' and old.statut = 'realisee' and new.statut = 'realisee'
     and ((new.acte_id is not null and new.acte_id is distinct from old.acte_id)
          or new.date_prevue is distinct from old.date_prevue)
     and coalesce(current_setting('monrdv.realisation_seance', true), '') <> 'on' then
    raise exception 'Une séance réalisée ne change ni d''acte ni de date.' using errcode = '23514';
  end if;
  if new.statut <> 'annulee' then new.motif_annulation := null; end if;
  return new;
end $$;

-- Le statut du protocole suit ses séances : terminé quand plus rien n'est
-- prévu et qu'au moins une séance a été faite. « Arrêté » ne bouge pas.
create or replace function public.protocole_recalculer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := coalesce(new.protocole_id, old.protocole_id);
  v_prevues int; v_realisees int;
begin
  select count(*) filter (where statut = 'prevue'), count(*) filter (where statut = 'realisee')
    into v_prevues, v_realisees
    from public.seances_protocole where protocole_id = v_id;
  update public.protocoles_dermato
     set statut = case when v_prevues = 0 and v_realisees > 0 then 'termine' else 'en_cours' end
   where id = v_id and statut <> 'arrete'
     and statut is distinct from (case when v_prevues = 0 and v_realisees > 0 then 'termine' else 'en_cours' end);
  return null;
end $$;

revoke all on function public.protocole_dermato_regles() from public, anon, authenticated;
revoke all on function public.seance_protocole_regles() from public, anon, authenticated;
revoke all on function public.protocole_recalculer() from public, anon, authenticated;

drop trigger if exists trg_protocole_dermato_regles on public.protocoles_dermato;
create trigger trg_protocole_dermato_regles
  before insert or update on public.protocoles_dermato
  for each row execute function public.protocole_dermato_regles();

drop trigger if exists trg_seance_protocole_regles on public.seances_protocole;
create trigger trg_seance_protocole_regles
  before insert or update on public.seances_protocole
  for each row execute function public.seance_protocole_regles();

drop trigger if exists trg_zz_protocole_recalculer on public.seances_protocole;
create trigger trg_zz_protocole_recalculer
  after insert or update or delete on public.seances_protocole
  for each row execute function public.protocole_recalculer();

-- Créer un protocole et ses séances d'un seul geste (dates : début + k ×
-- fréquence). p_protocole : intitule, type_acte, categorie_acte, indication,
-- localisation, lesion_id, frequence_jours, date_debut, prix_convenu, observations.
create or replace function public.creer_protocole_dermato(p_patient uuid, p_protocole jsonb, p_nombre int)
returns public.protocoles_dermato
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_doctor uuid;
  v_proto  public.protocoles_dermato;
  k int;
begin
  select d.id into v_doctor from public.doctors d where d.email = auth.jwt() ->> 'email';
  if v_doctor is null then raise exception 'Médecin introuvable.' using errcode = 'P0002'; end if;
  if p_nombre is null or p_nombre < 1 or p_nombre > 60 then
    raise exception 'Entre 1 et 60 séances.' using errcode = '23514';
  end if;
  insert into public.protocoles_dermato
    (doctor_id, patient_id, intitule, type_acte, categorie_acte, indication, localisation, lesion_id,
     frequence_jours, date_debut, prix_convenu, observations)
  values
    (v_doctor, p_patient, p_protocole ->> 'intitule', p_protocole ->> 'type_acte',
     coalesce(p_protocole ->> 'categorie_acte', 'medical'),
     nullif(btrim(coalesce(p_protocole ->> 'indication', '')), ''),
     nullif(btrim(coalesce(p_protocole ->> 'localisation', '')), ''),
     nullif(p_protocole ->> 'lesion_id', '')::uuid,
     (p_protocole ->> 'frequence_jours')::int, (p_protocole ->> 'date_debut')::date,
     nullif(p_protocole ->> 'prix_convenu', '')::numeric,
     nullif(btrim(coalesce(p_protocole ->> 'observations', '')), ''))
  returning * into v_proto;
  for k in 1 .. p_nombre loop
    insert into public.seances_protocole (protocole_id, doctor_id, patient_id, numero, date_prevue)
    values (v_proto.id, v_doctor, p_patient, k, v_proto.date_debut + (k - 1) * v_proto.frequence_jours);
  end loop;
  select * into v_proto from public.protocoles_dermato where id = v_proto.id;
  return v_proto;
end $$;

-- Réaliser une séance : l'acte et la séance ensemble, sous verrou. Une
-- seconde tentative (autre écran, double clic) échoue proprement.
-- p_acte : libelle, date_acte, appointment_id, consultation_id, indication,
-- localisation, description, compte_rendu, prix, cout.
create or replace function public.realiser_seance(p_seance uuid, p_acte jsonb, p_observation text)
returns public.actes_patient
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_seance public.seances_protocole;
  v_proto  public.protocoles_dermato;
  v_acte   public.actes_patient;
begin
  select * into v_seance from public.seances_protocole where id = p_seance for update;
  if not found then raise exception 'Séance introuvable.' using errcode = 'P0002'; end if;
  if v_seance.statut <> 'prevue' then
    raise exception 'Cette séance n''est plus à faire (déjà réalisée ou annulée).' using errcode = '40001';
  end if;
  select * into v_proto from public.protocoles_dermato where id = v_seance.protocole_id;
  if v_proto.statut = 'arrete' then
    raise exception 'Ce protocole est arrêté : reprenez-le avant de réaliser une séance.' using errcode = '23514';
  end if;

  insert into public.actes_patient
    (doctor_id, patient_id, appointment_id, date_acte, libelle, prix, statut,
     type_acte, categorie_acte, indication, localisation, lesion_id, consultation_id,
     description, compte_rendu, cout)
  values
    (v_seance.doctor_id, v_seance.patient_id,
     nullif(p_acte ->> 'appointment_id', '')::uuid,
     coalesce(nullif(p_acte ->> 'date_acte', '')::date, current_date),
     coalesce(nullif(btrim(p_acte ->> 'libelle'), ''), v_proto.intitule || ' — séance ' || v_seance.numero),
     coalesce(nullif(p_acte ->> 'prix', '')::numeric, 0), 'fini',
     v_proto.type_acte, v_proto.categorie_acte,
     coalesce(nullif(btrim(coalesce(p_acte ->> 'indication', '')), ''), v_proto.indication),
     coalesce(nullif(btrim(coalesce(p_acte ->> 'localisation', '')), ''), v_proto.localisation),
     v_proto.lesion_id,
     nullif(p_acte ->> 'consultation_id', '')::uuid,
     nullif(btrim(coalesce(p_acte ->> 'description', '')), ''),
     nullif(btrim(coalesce(p_acte ->> 'compte_rendu', '')), ''),
     nullif(p_acte ->> 'cout', '')::numeric)
  returning * into v_acte;

  perform set_config('monrdv.realisation_seance', 'on', true);
  update public.seances_protocole
     set statut = 'realisee', acte_id = v_acte.id, realisee_le = now(),
         observation = coalesce(nullif(btrim(coalesce(p_observation, '')), ''), observation)
   where id = p_seance;
  perform set_config('monrdv.realisation_seance', '', true);
  return v_acte;
end $$;

revoke all on function public.creer_protocole_dermato(uuid, jsonb, int) from public, anon;
revoke all on function public.realiser_seance(uuid, jsonb, text) from public, anon;
grant execute on function public.creer_protocole_dermato(uuid, jsonb, int) to authenticated, service_role;
grant execute on function public.realiser_seance(uuid, jsonb, text) to authenticated, service_role;

-- Annuler l'acte d'une séance la remet « prévue » : le protocole se met à jour.
create or replace function public.acte_annule_libere_seance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'annule' and old.statut is distinct from 'annule' then
    perform set_config('monrdv.realisation_seance', 'on', true);
    update public.seances_protocole
       set statut = 'prevue', acte_id = null, realisee_le = null
     where acte_id = new.id;
    perform set_config('monrdv.realisation_seance', '', true);
  end if;
  return null;
end $$;

revoke all on function public.acte_annule_libere_seance() from public, anon, authenticated;

drop trigger if exists trg_zz_acte_annule_libere_seance on public.actes_patient;
create trigger trg_zz_acte_annule_libere_seance
  after update of statut on public.actes_patient
  for each row when (new.type_acte is not null)
  execute function public.acte_annule_libere_seance();


-- ── 4. Photos et documents rattachés à un acte ──────────────────────────────

alter table public.patient_documents add column if not exists acte_id uuid;

comment on column public.patient_documents.acte_id is
  'Dermatologie (v116) : l''acte auquel la photo ou le document se rattache. Sans clé étrangère (verrou v108) ; cohérence vérifiée à l''écriture.';

create index if not exists idx_patient_documents_acte on public.patient_documents (acte_id) where acte_id is not null;

create or replace function public.document_acte_regles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(current_setting('monrdv.fusion_en_cours', true), '') = 'on' then
    return new;
  end if;
  if new.acte_id is not null and (tg_op = 'INSERT' or new.acte_id is distinct from old.acte_id) then
    if not exists (select 1 from public.actes_patient a
                    where a.id = new.acte_id and a.patient_id = new.patient_id and a.doctor_id = new.doctor_id) then
      raise exception 'Cet acte n''appartient pas à ce dossier.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.document_acte_regles() from public, anon, authenticated;

drop trigger if exists trg_document_acte_regles on public.patient_documents;
create trigger trg_document_acte_regles
  before insert or update of acte_id on public.patient_documents
  for each row execute function public.document_acte_regles();


-- ── 5. Garde-fou patient ↔ médecin (v43) et journal (v106) ──────────────────

do $$
declare t text;
begin
  foreach t in array array['acte_produits', 'protocoles_dermato', 'seances_protocole'] loop
    execute format('drop trigger if exists trg_%I_patient_doctor_integrity on public.%I', t, t);
    execute format(
      'create trigger trg_%I_patient_doctor_integrity before insert or update of doctor_id, patient_id on public.%I for each row execute function public.assert_patient_belongs_to_doctor()',
      t, t);
  end loop;

  if to_regprocedure('public.journaliser_modification()') is not null then
    execute 'drop trigger if exists trg_journal_medical on public.acte_produits';
    execute $q$create trigger trg_journal_medical after insert or update or delete on public.acte_produits
      for each row execute function public.journaliser_modification('produit_acte', '{}')$q$;
    execute 'drop trigger if exists trg_journal_medical on public.protocoles_dermato';
    execute $q$create trigger trg_journal_medical after insert or update or delete on public.protocoles_dermato
      for each row execute function public.journaliser_modification('protocole', '{}')$q$;
    execute 'drop trigger if exists trg_journal_medical on public.seances_protocole';
    execute $q$create trigger trg_journal_medical after insert or update or delete on public.seances_protocole
      for each row execute function public.journaliser_modification('seance', '{}')$q$;
  end if;
end $$;

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns where table_schema = 'public'
--       and table_name = 'actes_patient' and column_name in ('type_acte','categorie_acte','indication',
--         'localisation','lesion_id','consultation_id','description','compte_rendu','cout',
--         'ajoute_au_rdv_le','motif_annulation'))                                              as colonnes,   -- 11
--     (select count(*) from information_schema.tables where table_schema = 'public'
--       and table_name in ('acte_produits','protocoles_dermato','seances_protocole'))           as tables,     -- 3
--     (select count(*) from pg_policies where tablename in ('acte_produits','protocoles_dermato','seances_protocole')) as regles, -- 7
--     (select count(*) from information_schema.role_table_grants where table_schema = 'public'
--       and table_name in ('acte_produits','protocoles_dermato','seances_protocole')
--       and grantee in ('anon','authenticated'))                                               as droits,     -- 7
--     (select count(*) from pg_proc where proname in ('acte_ajouter_produit','acte_retirer_produit',
--       'creer_protocole_dermato','realiser_seance'))                                          as fonctions;  -- 4
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- L'application lit ces tables avec prudence : on peut les laisser. Pour les
-- retirer (efface protocoles, séances et produits tracés — sauvegarder d'abord :
--   select * from protocoles_dermato; select * from seances_protocole; select * from acte_produits;
--   select * from actes_patient where type_acte is not null;) :
--   drop trigger trg_zz_acte_annule_libere_seance on actes_patient;
--   drop trigger trg_acte_dermato_regles on actes_patient;
--   drop trigger trg_document_acte_regles on patient_documents;
--   drop table seances_protocole; drop table protocoles_dermato; drop table acte_produits;
--   drop function realiser_seance(uuid, jsonb, text); drop function creer_protocole_dermato(uuid, jsonb, int);
--   drop function acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text);
--   drop function acte_retirer_produit(uuid, text);
--   (les actes dermatologiques restent dans actes_patient ; leurs colonnes
--   peuvent rester, elles sont NULL pour les dentistes.)
--   La règle de suppression v101 se rétablit par :
--   drop policy "Médecin : supprimer ses actes" on actes_patient;
--   create policy "Médecin : supprimer ses actes" on actes_patient for delete
--     using (doctor_id in (select id from doctors where email = auth.jwt() ->> 'email'));
