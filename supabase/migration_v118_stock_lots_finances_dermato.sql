-- ════════════════════════════════════════════════════════════════════════════
-- v118 — Stock par lots, coût figé, sorties sous zéro tracées (phase 8 Dermatologie)
-- ════════════════════════════════════════════════════════════════════════════
--
-- ADDITIVE. Aucune donnée existante n'est réécrite, aucune table supprimée.
-- Le stock reste celui de la v88 (`stock_articles` / `stock_mouvements` /
-- `stock_mouvement()`), partagé avec les dentistes. Rien n'est reconstruit :
--
-- 1. LOTS. Un article peut être « suivi par lots » (case à cocher, offerte au
--    dermatologue seulement). Chaque entrée porte alors un n° de lot, une
--    péremption, un prix d'achat. La quantité de l'article reste LA vérité ;
--    les lots en sont le détail. Une quantité de l'article non couverte par
--    les lots (stock d'avant l'activation) se lit « hors lot » — calculée,
--    jamais stockée.
--    Une sortie sans lot désigné prend d'abord le lot qui périme le plus tôt.
--    La péremption affichée sur l'article devient celle du lot le plus proche
--    encore en stock.
--
-- 2. COÛT FIGÉ. Chaque mouvement garde le prix unitaire du moment (celui du
--    lot, sinon celui de l'article). Chaque produit utilisé pendant un acte
--    aussi : une hausse de prix ultérieure ne change pas le coût d'un acte
--    passé. Les sorties faites pour un acte sont reliées à la ligne de
--    l'acte (`acte_produit_id`), pour ne pas compter deux fois le même
--    produit dans le coût des consommables.
--
-- 3. SOUS ZÉRO (arbitrage d'Asmaa du 8 déc. 2026) : chez un DERMATOLOGUE,
--    une sortie qui ferait passer le stock sous zéro est refusée, sauf si
--    le médecin la confirme avec un motif. Elle passe alors, et le mouvement
--    garde le motif et l'auteur (« exception »). Chez les autres spécialités,
--    rien ne change : la sortie passe comme depuis la v88.
--
-- 4. `actes_patient.cout` (v116) devient « autres frais » : le coût d'un acte
--    est désormais produits du stock + autres frais. Seul le commentaire
--    change ; les valeurs restent.
--
-- `stock_mouvement()` et `acte_ajouter_produit()` gagnent des paramètres
-- FACULTATIFS : l'ancienne version est retirée et la nouvelle créée dans la
-- même transaction (deux versions coexistantes rendraient l'appel ambigu).
-- Les appels existants, qui nomment leurs paramètres, restent valides.
--
-- Idempotente. Vérification et retour arrière en fin de fichier.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Les articles : suivi par lots ────────────────────────────────────────

alter table public.stock_articles
  add column if not exists suivi_lots boolean not null default false;

comment on column public.stock_articles.suivi_lots is
  'v118 : chaque entrée porte un n° de lot, une péremption et un prix (table stock_lots). La quantité de l''article reste la vérité ; la part non couverte par les lots se lit « hors lot ». La péremption de l''article devient celle du lot le plus proche encore en stock.';


-- ── 2. Les lots ─────────────────────────────────────────────────────────────

create table if not exists public.stock_lots (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.doctors(id) on delete cascade,
  article_id  uuid not null references public.stock_articles(id) on delete cascade,
  numero      text not null check (length(btrim(numero)) between 1 and 60),
  peremption  date,
  prix_achat  numeric(10,2) check (prix_achat is null or (prix_achat >= 0 and prix_achat <= 1000000)),
  fournisseur text check (fournisseur is null or length(fournisseur) <= 120),
  -- Ce qui reste de CE lot. Jamais négatif : un lot vide est vide.
  quantite    numeric(12,2) not null default 0 check (quantite >= 0),
  recu_le     date not null default (now() at time zone 'Africa/Casablanca')::date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.stock_lots is
  'v118 : lots d''un article suivi par lots. Quantité tenue par public.stock_mouvement() ; jamais effacés depuis le cabinet (un lot vide garde sa traçabilité).';

create unique index if not exists idx_stock_lots_numero
  on public.stock_lots (article_id, lower(btrim(numero)));
create index if not exists idx_stock_lots_article
  on public.stock_lots (article_id, peremption) where quantite > 0;

drop trigger if exists trg_touche_stock_lot on public.stock_lots;
create trigger trg_touche_stock_lot
  before update on public.stock_lots
  for each row execute function public.touche_stock_article();

-- Le lot appartient au cabinet de son article.
create or replace function public.stock_lot_regles()
returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.stock_articles a
                  where a.id = new.article_id and a.doctor_id = new.doctor_id) then
    raise exception 'Article introuvable.' using errcode = 'P0002';
  end if;
  if tg_op = 'UPDATE' and (new.article_id <> old.article_id or new.doctor_id <> old.doctor_id) then
    raise exception 'Un lot ne change pas d''article.' using errcode = '23514';
  end if;
  new.numero := btrim(new.numero);
  return new;
end $$;

drop trigger if exists trg_stock_lot_regles on public.stock_lots;
create trigger trg_stock_lot_regles
  before insert or update on public.stock_lots
  for each row execute function public.stock_lot_regles();

-- Les tables neuves reçoivent TOUT par défaut : on retire, puis on accorde.
revoke all on public.stock_lots from anon, authenticated;
grant select, insert, update on public.stock_lots to authenticated;
grant all on public.stock_lots to service_role;

alter table public.stock_lots enable row level security;

drop policy if exists "Médecin : lire ses lots" on public.stock_lots;
create policy "Médecin : lire ses lots" on public.stock_lots
  for select using (doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));
drop policy if exists "Médecin : créer un lot" on public.stock_lots;
create policy "Médecin : créer un lot" on public.stock_lots
  for insert with check (doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));
drop policy if exists "Médecin : modifier un lot" on public.stock_lots;
create policy "Médecin : modifier un lot" on public.stock_lots
  for update using (doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'))
          with check (doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));
-- Pas de suppression : un lot vide reste lisible (qui a reçu quel lot).


-- ── 3. Les mouvements : lot, coût, exception, acte ──────────────────────────

alter table public.stock_mouvements
  add column if not exists lot_id          uuid references public.stock_lots(id) on delete set null,
  add column if not exists cout_unitaire   numeric(10,2),
  add column if not exists exception_motif text check (exception_motif is null or length(exception_motif) <= 300),
  add column if not exists saisi_par       text,
  add column if not exists acte_produit_id uuid references public.acte_produits(id) on delete set null;

comment on column public.stock_mouvements.cout_unitaire is
  'v118 : prix unitaire au moment du mouvement (celui du lot, sinon celui de l''article). NULL avant la v118 ou prix inconnu.';
comment on column public.stock_mouvements.exception_motif is
  'v118 : sortie confirmée alors qu''elle faisait passer le stock sous zéro (dermatologie). Le motif donné par le médecin.';
comment on column public.stock_mouvements.acte_produit_id is
  'v118 : la sortie a été faite pour ce produit d''un acte. Sert à ne pas compter deux fois le coût des consommables.';

create index if not exists idx_stock_mouvements_cabinet
  on public.stock_mouvements (doctor_id, created_at desc);
create index if not exists idx_stock_mouvements_lot
  on public.stock_mouvements (lot_id) where lot_id is not null;


-- ── 4. Les produits d'un acte : lot du stock et coût figé ───────────────────

alter table public.acte_produits
  add column if not exists stock_lot_id  uuid references public.stock_lots(id) on delete set null,
  add column if not exists cout_unitaire numeric(10,2);

comment on column public.acte_produits.cout_unitaire is
  'v118 : prix d''achat unitaire figé au moment de l''acte (celui du lot, sinon de l''article). NULL : prix inconnu, ou ligne d''avant la v118.';

create index if not exists idx_acte_produits_stock_lot
  on public.acte_produits (stock_lot_id) where stock_lot_id is not null;

comment on column public.actes_patient.cout is
  'Dermatologie : autres frais de l''acte (machine, sous-traitance…), facultatif. Coût de l''acte = produits du stock (acte_produits) + autres frais (v118). Le prix facturé reste `prix`.';


-- ── 5. Le seul chemin vers la quantité, désormais attentif aux lots ─────────
--
-- Mêmes règles que la v88 pour un article sans lots, chez un non-dermatologue :
-- rien ne change. SECURITY INVOKER, comme avant : la RLS s'applique.

drop function if exists public.stock_mouvement(uuid, text, numeric, text);

create or replace function public.stock_mouvement(
  p_article   uuid,
  p_sens      text,
  p_qte       numeric,
  p_motif     text    default null,
  p_lot       uuid    default null,
  p_exception text    default null
)
returns public.stock_articles
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_article   public.stock_articles;
  v_lot       public.stock_lots;
  v_motif     text := nullif(btrim(coalesce(p_motif, '')), '');
  v_exception text := nullif(left(btrim(coalesce(p_exception, '')), 300), '');
  v_par       text := nullif(auth.jwt() ->> 'email', '');
  v_dermato   boolean;
  v_reste     numeric(12,2);
  v_part      numeric(12,2);
  v_courant   numeric(12,2);
  v_ancien    numeric(12,2);
begin
  if p_sens not in ('entree', 'sortie', 'inventaire') then
    raise exception 'Sens de mouvement inconnu : %', p_sens;
  end if;
  if p_qte is null or p_qte <= 0 then
    raise exception 'La quantité doit être supérieure à zéro.';
  end if;

  select * into v_article from public.stock_articles
   where id = p_article for update;
  if not found then
    raise exception 'Article introuvable.';
  end if;

  if p_lot is not null then
    select * into v_lot from public.stock_lots
     where id = p_lot and article_id = p_article for update;
    if not found then
      raise exception 'Lot introuvable pour cet article.' using errcode = 'P0002';
    end if;
  end if;

  v_courant := v_article.quantite;

  -- ── Entrée ────────────────────────────────────────────────────────────
  if p_sens = 'entree' then
    v_courant := v_courant + p_qte;
    if p_lot is not null then
      update public.stock_lots set quantite = quantite + p_qte where id = p_lot;
    end if;
    insert into public.stock_mouvements
      (doctor_id, article_id, sens, quantite, quantite_apres, motif, lot_id, cout_unitaire, saisi_par)
    values
      (v_article.doctor_id, p_article, 'entree', p_qte, v_courant, v_motif, p_lot,
       coalesce(v_lot.prix_achat, v_article.prix_achat), v_par);

  -- ── Inventaire ────────────────────────────────────────────────────────
  elsif p_sens = 'inventaire' then
    if p_lot is not null then
      -- On a compté CE lot : l'écart se reporte sur l'article.
      v_ancien := v_lot.quantite;
      update public.stock_lots set quantite = p_qte where id = p_lot;
      v_courant := v_courant + (p_qte - v_ancien);
    else
      v_courant := p_qte;
    end if;
    insert into public.stock_mouvements
      (doctor_id, article_id, sens, quantite, quantite_apres, motif, lot_id, cout_unitaire, saisi_par)
    values
      (v_article.doctor_id, p_article, 'inventaire', p_qte, v_courant, v_motif, p_lot,
       coalesce(v_lot.prix_achat, v_article.prix_achat), v_par);

  -- ── Sortie ────────────────────────────────────────────────────────────
  else
    -- Sous zéro chez un dermatologue : seulement avec un motif d'exception.
    if v_courant - p_qte < 0 then
      select coalesce(
               array_to_string(
                 case when d.specialties is not null and array_length(d.specialties, 1) > 0
                      then d.specialties else array[d.specialty] end, ' | ') ~* 'dermato',
               false)
        into v_dermato
        from public.doctors d where d.id = v_article.doctor_id;
      if coalesce(v_dermato, false) and v_exception is null then
        raise exception 'Stock insuffisant : il reste % %, la sortie de % le ferait passer à %.',
          v_courant, v_article.unite, p_qte, v_courant - p_qte
          using errcode = 'MRSTK';
      end if;
    else
      v_exception := null;   -- rien d'exceptionnel : on ne garde pas un motif inutile
    end if;

    if p_lot is not null then
      if p_qte > v_lot.quantite then
        raise exception 'Le lot % n''en contient que %.', v_lot.numero, v_lot.quantite
          using errcode = 'MRLOT';
      end if;
      update public.stock_lots set quantite = quantite - p_qte where id = p_lot;
      v_courant := v_courant - p_qte;
      insert into public.stock_mouvements
        (doctor_id, article_id, sens, quantite, quantite_apres, motif, lot_id, cout_unitaire, exception_motif, saisi_par)
      values
        (v_article.doctor_id, p_article, 'sortie', p_qte, v_courant, v_motif, p_lot,
         coalesce(v_lot.prix_achat, v_article.prix_achat), v_exception, v_par);

    elsif v_article.suivi_lots then
      -- Le lot qui périme le plus tôt d'abord.
      v_reste := p_qte;
      for v_lot in
        select * from public.stock_lots
         where article_id = p_article and quantite > 0
         order by peremption nulls last, recu_le, created_at
         for update
      loop
        exit when v_reste <= 0;
        v_part := least(v_reste, v_lot.quantite);
        update public.stock_lots set quantite = quantite - v_part where id = v_lot.id;
        v_courant := v_courant - v_part;
        v_reste := v_reste - v_part;
        insert into public.stock_mouvements
          (doctor_id, article_id, sens, quantite, quantite_apres, motif, lot_id, cout_unitaire, exception_motif, saisi_par)
        values
          (v_article.doctor_id, p_article, 'sortie', v_part, v_courant, v_motif, v_lot.id,
           coalesce(v_lot.prix_achat, v_article.prix_achat),
           case when v_courant < 0 then v_exception end, v_par);
      end loop;
      -- Ce que les lots ne couvrent pas sort « hors lot ».
      if v_reste > 0 then
        v_courant := v_courant - v_reste;
        insert into public.stock_mouvements
          (doctor_id, article_id, sens, quantite, quantite_apres, motif, lot_id, cout_unitaire, exception_motif, saisi_par)
        values
          (v_article.doctor_id, p_article, 'sortie', v_reste, v_courant, v_motif, null,
           v_article.prix_achat, case when v_courant < 0 then v_exception end, v_par);
      end if;

    else
      v_courant := v_courant - p_qte;
      insert into public.stock_mouvements
        (doctor_id, article_id, sens, quantite, quantite_apres, motif, cout_unitaire, exception_motif, saisi_par)
      values
        (v_article.doctor_id, p_article, 'sortie', p_qte, v_courant, v_motif,
         v_article.prix_achat, case when v_courant < 0 then v_exception end, v_par);
    end if;
  end if;

  -- La quantité, et, pour un article suivi par lots, la péremption la plus
  -- proche parmi les lots encore en stock. Tant que l'article n'a encore
  -- aucun lot, la date saisie à la main reste.
  if v_article.suivi_lots and exists (select 1 from public.stock_lots l where l.article_id = p_article) then
    update public.stock_articles
       set quantite = v_courant,
           peremption = (select min(l.peremption) from public.stock_lots l
                          where l.article_id = p_article and l.quantite > 0)
     where id = p_article
     returning * into v_article;
  else
    update public.stock_articles set quantite = v_courant
     where id = p_article
     returning * into v_article;
  end if;

  return v_article;
end $$;

comment on function public.stock_mouvement(uuid, text, numeric, text, uuid, text) is
  'Seul chemin vers stock_articles.quantite (v88), attentif aux lots (v118). Sortie sous zéro chez un dermatologue : refusée (MRSTK) sans p_exception. Écrit le(s) mouvement(s) et met à jour l''article dans la même transaction, sous verrou de ligne.';

revoke all on function public.stock_mouvement(uuid, text, numeric, text, uuid, text) from public, anon;
grant execute on function public.stock_mouvement(uuid, text, numeric, text, uuid, text)
  to service_role, authenticated;


-- ── 6. L'entrée d'un lot ────────────────────────────────────────────────────
--
-- Crée le lot (ou complète un lot du même numéro), puis passe par
-- stock_mouvement(). Le prix du lot devient le dernier prix d'achat connu de
-- l'article.

create or replace function public.stock_entree_lot(
  p_article     uuid,
  p_numero      text,
  p_peremption  date,
  p_qte         numeric,
  p_prix        numeric default null,
  p_fournisseur text    default null,
  p_motif       text    default null
)
returns public.stock_articles
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_article public.stock_articles;
  v_lot     public.stock_lots;
  v_numero  text := btrim(coalesce(p_numero, ''));
begin
  if v_numero = '' then
    raise exception 'Indiquez le numéro de lot.' using errcode = '23514';
  end if;
  if p_qte is null or p_qte <= 0 then
    raise exception 'La quantité doit être supérieure à zéro.' using errcode = '23514';
  end if;
  if p_prix is not null and p_prix < 0 then
    raise exception 'Le prix ne peut pas être négatif.' using errcode = '23514';
  end if;

  select * into v_article from public.stock_articles where id = p_article for update;
  if not found then
    raise exception 'Article introuvable.' using errcode = 'P0002';
  end if;
  if not v_article.suivi_lots then
    raise exception 'Cet article n''est pas suivi par lots.' using errcode = '23514';
  end if;

  select * into v_lot from public.stock_lots
   where article_id = p_article and lower(btrim(numero)) = lower(v_numero)
   for update;
  if found then
    if v_lot.peremption is not null and p_peremption is not null and v_lot.peremption <> p_peremption then
      raise exception 'Le lot % existe déjà avec une autre péremption (%).', v_lot.numero, to_char(v_lot.peremption, 'DD/MM/YYYY')
        using errcode = '23514';
    end if;
    update public.stock_lots
       set peremption  = coalesce(peremption, p_peremption),
           prix_achat  = coalesce(p_prix, prix_achat),
           fournisseur = coalesce(nullif(left(btrim(coalesce(p_fournisseur, '')), 120), ''), fournisseur)
     where id = v_lot.id
     returning * into v_lot;
  else
    insert into public.stock_lots (doctor_id, article_id, numero, peremption, prix_achat, fournisseur, quantite)
    values (v_article.doctor_id, p_article, left(v_numero, 60), p_peremption, p_prix,
            nullif(left(btrim(coalesce(p_fournisseur, '')), 120), ''), 0)
    returning * into v_lot;
  end if;

  if p_prix is not null then
    update public.stock_articles set prix_achat = p_prix where id = p_article;
  end if;

  return public.stock_mouvement(p_article, 'entree', p_qte,
    coalesce(nullif(btrim(coalesce(p_motif, '')), ''), 'Réception du lot ' || v_lot.numero), v_lot.id, null);
end $$;

revoke all on function public.stock_entree_lot(uuid, text, date, numeric, numeric, text, text) from public, anon;
grant execute on function public.stock_entree_lot(uuid, text, date, numeric, numeric, text, text)
  to service_role, authenticated;


-- ── 7. Les produits d'un acte (v116), attentifs aux lots ────────────────────

drop function if exists public.acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text);

create or replace function public.acte_ajouter_produit(
  p_acte       uuid,
  p_article    uuid,
  p_nom        text,
  p_lot        text,
  p_peremption date,
  p_quantite   numeric,
  p_unite      text,
  p_stock_lot  uuid default null,
  p_exception  text default null
)
returns public.acte_produits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acte    public.actes_patient;
  v_article public.stock_articles;
  v_lot     public.stock_lots;
  v_nom     text := btrim(coalesce(p_nom, ''));
  v_ligne   public.acte_produits;
  v_premier public.acte_produits;
  v_reste   numeric(12,2);
  v_part    numeric(12,2);
  v_motif   text;
  v_unite   text;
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

  -- ── Produit noté sans stock : comme en v116 ───────────────────────────
  if p_article is null then
    if p_stock_lot is not null then
      raise exception 'Un lot du stock suppose un article du stock.' using errcode = '23514';
    end if;
    if v_nom = '' then
      raise exception 'Nommez le produit.' using errcode = '23514';
    end if;
    insert into public.acte_produits
      (doctor_id, patient_id, acte_id, article_id, nom, lot, peremption, quantite, unite, sortie_stock)
    values
      (v_acte.doctor_id, v_acte.patient_id, v_acte.id, null, left(v_nom, 120),
       nullif(left(btrim(coalesce(p_lot, '')), 60), ''), p_peremption, p_quantite,
       nullif(left(btrim(coalesce(p_unite, '')), 30), ''), false)
    returning * into v_ligne;
    return v_ligne;
  end if;

  select s.* into v_article from public.stock_articles s
   where s.id = p_article and s.doctor_id = v_acte.doctor_id;
  if not found then
    raise exception 'Article de stock introuvable.' using errcode = 'P0002';
  end if;
  if v_nom = '' then v_nom := v_article.nom; end if;
  v_unite := nullif(left(btrim(coalesce(p_unite, v_article.unite, '')), 30), '');
  -- Le motif ne nomme pas le patient : l'historique du stock peut être lu par l'équipe.
  v_motif := 'Acte du ' || to_char(v_acte.date_acte, 'DD/MM/YYYY') || ' — ' || v_acte.libelle;

  -- Sous zéro : refusé d'emblée, avant toute écriture, sans motif d'exception.
  if v_article.quantite - p_quantite < 0 and nullif(btrim(coalesce(p_exception, '')), '') is null then
    raise exception 'Stock insuffisant : il reste % %, la sortie de % le ferait passer à %.',
      v_article.quantite, v_article.unite, p_quantite, v_article.quantite - p_quantite
      using errcode = 'MRSTK';
  end if;

  -- ── Un lot désigné, ou un article sans lots : une seule ligne ─────────
  if p_stock_lot is not null or not v_article.suivi_lots then
    if p_stock_lot is not null then
      select l.* into v_lot from public.stock_lots l
       where l.id = p_stock_lot and l.article_id = p_article;
      if not found then
        raise exception 'Lot introuvable pour cet article.' using errcode = 'P0002';
      end if;
    end if;
    insert into public.acte_produits
      (doctor_id, patient_id, acte_id, article_id, nom, lot, peremption, quantite, unite, sortie_stock,
       stock_lot_id, cout_unitaire)
    values
      (v_acte.doctor_id, v_acte.patient_id, v_acte.id, p_article, left(v_nom, 120),
       coalesce(v_lot.numero, nullif(left(btrim(coalesce(p_lot, '')), 60), '')),
       coalesce(v_lot.peremption, p_peremption), p_quantite, v_unite, true,
       p_stock_lot, coalesce(v_lot.prix_achat, v_article.prix_achat))
    returning * into v_ligne;
    perform public.stock_mouvement(p_article, 'sortie', p_quantite, v_motif, p_stock_lot, p_exception);
    update public.stock_mouvements set acte_produit_id = v_ligne.id
     where article_id = p_article and created_at = now() and acte_produit_id is null and sens = 'sortie';
    return v_ligne;
  end if;

  -- ── Article suivi par lots, sans lot désigné : le plus proche de la
  --    péremption d'abord, une ligne par lot entamé ─────────────────────
  v_reste := p_quantite;
  for v_lot in
    select * from public.stock_lots
     where article_id = p_article and quantite > 0
     order by peremption nulls last, recu_le, created_at
  loop
    exit when v_reste <= 0;
    v_part := least(v_reste, v_lot.quantite);
    insert into public.acte_produits
      (doctor_id, patient_id, acte_id, article_id, nom, lot, peremption, quantite, unite, sortie_stock,
       stock_lot_id, cout_unitaire)
    values
      (v_acte.doctor_id, v_acte.patient_id, v_acte.id, p_article, left(v_nom, 120),
       v_lot.numero, v_lot.peremption, v_part, v_unite, true,
       v_lot.id, coalesce(v_lot.prix_achat, v_article.prix_achat))
    returning * into v_ligne;
    if v_premier.id is null then v_premier := v_ligne; end if;
    perform public.stock_mouvement(p_article, 'sortie', v_part, v_motif, v_lot.id, p_exception);
    update public.stock_mouvements set acte_produit_id = v_ligne.id
     where article_id = p_article and created_at = now() and acte_produit_id is null and sens = 'sortie';
    v_reste := v_reste - v_part;
  end loop;

  if v_reste > 0 then
    insert into public.acte_produits
      (doctor_id, patient_id, acte_id, article_id, nom, lot, peremption, quantite, unite, sortie_stock,
       stock_lot_id, cout_unitaire)
    values
      (v_acte.doctor_id, v_acte.patient_id, v_acte.id, p_article, left(v_nom, 120),
       nullif(left(btrim(coalesce(p_lot, '')), 60), ''), p_peremption, v_reste, v_unite, true,
       null, v_article.prix_achat)
    returning * into v_ligne;
    if v_premier.id is null then v_premier := v_ligne; end if;
    -- Pas de lot désigné : stock_mouvement() n'entame plus aucun lot (tous vides).
    perform public.stock_mouvement(p_article, 'sortie', v_reste, v_motif, null, p_exception);
    update public.stock_mouvements set acte_produit_id = v_ligne.id
     where article_id = p_article and created_at = now() and acte_produit_id is null and sens = 'sortie';
  end if;

  return v_premier;
end $$;

revoke all on function public.acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text, uuid, text) from public, anon;
grant execute on function public.acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text, uuid, text)
  to authenticated, service_role;

-- Le retrait d'un produit remet la quantité dans SON lot.
create or replace function public.acte_retirer_produit(p_ligne uuid, p_motif text)
returns public.acte_produits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ligne public.acte_produits;
  v_motif text := btrim(coalesce(p_motif, ''));
  v_lot   uuid;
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
    -- Le lot d'origine, s'il existe encore et appartient toujours à l'article.
    select l.id into v_lot from public.stock_lots l
     where l.id = v_ligne.stock_lot_id and l.article_id = v_ligne.article_id;
    perform public.stock_mouvement(v_ligne.article_id, 'entree', v_ligne.quantite,
      'Correction : produit retiré d''un acte (' || left(v_motif, 100) || ')', v_lot, null);
    update public.stock_mouvements set acte_produit_id = v_ligne.id
     where article_id = v_ligne.article_id and created_at = now() and acte_produit_id is null and sens = 'entree';
  end if;
  return v_ligne;
end $$;

revoke all on function public.acte_retirer_produit(uuid, text) from public, anon;
grant execute on function public.acte_retirer_produit(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';


-- ── Vérification (lecture seule) ────────────────────────────────────────────
--   select
--     (select count(*) from information_schema.columns where table_schema = 'public'
--       and ((table_name = 'stock_articles' and column_name = 'suivi_lots')
--         or (table_name = 'stock_mouvements' and column_name in ('lot_id','cout_unitaire','exception_motif','saisi_par','acte_produit_id'))
--         or (table_name = 'acte_produits' and column_name in ('stock_lot_id','cout_unitaire'))))  as colonnes,   -- 8
--     (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'stock_lots') as lots, -- 1
--     (select count(*) from pg_proc where proname = 'stock_mouvement')                                  as mouvement,  -- 1
--     (select count(*) from pg_proc where proname = 'acte_ajouter_produit')                             as produit,    -- 1
--     (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--       where table_name = 'stock_lots' and grantee = 'authenticated')                                  as droits,     -- INSERT,SELECT,UPDATE
--     (select count(*) from information_schema.role_table_grants
--       where table_name = 'stock_lots' and grantee = 'anon')                                           as anon;       -- 0
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Les colonnes et la table peuvent rester (vides pour les dentistes). Pour
-- revenir aux fonctions de la v88 et de la v116 :
--   drop function stock_mouvement(uuid, text, numeric, text, uuid, text);
--   drop function acte_ajouter_produit(uuid, uuid, text, text, date, numeric, text, uuid, text);
--   drop function stock_entree_lot(uuid, text, date, numeric, numeric, text, text);
--   puis rejouer les sections « stock_mouvement » de migration_v88_stock.sql et
--   « acte_ajouter_produit / acte_retirer_produit » de migration_v116_actes_protocoles_dermato.sql.
--   (Une sortie d'article suivi par lots faite entre-temps reste juste : la
--   quantité de l'article est la vérité ; les lots ne sont qu'un détail.)
