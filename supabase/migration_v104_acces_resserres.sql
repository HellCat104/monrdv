-- ============================================================================
-- Migration v104 — TROIS ACCÈS TROP LARGES, RESSERRÉS
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- Aucune de ces trois portes n'est utilisée par l'application : le site passe
-- par le serveur pour tout ce qu'elles couvrent. Les fermer ne change rien à
-- l'usage, mais retire ce qu'un compte connecté pourrait faire en appelant la
-- base directement, sans passer par l'interface.
--
-- 1. WHATSAPP ET SECRÉTAIRE DÉSACTIVÉE
--    Deux règles (v73) laissaient une secrétaire lire les conversations et
--    messages WhatsApp du cabinet sans vérifier qu'elle était encore ACTIVE :
--    une secrétaire désactivée, dont le compte n'est pas supprimé, gardait
--    cet accès. L'écran des escalades passe par le serveur, qui vérifie, lui,
--    que la secrétaire est active : ces deux règles ne servaient à rien
--    d'autre qu'à ouvrir cette porte. On les retire.
--
-- 2. LE COMPTEUR DE FACTURES D'UN AUTRE MÉDECIN
--    `next_invoice_no` (v12) avance le compteur de N'IMPORTE QUEL médecin,
--    passé en paramètre, en contournant les règles d'accès (SECURITY
--    DEFINER). Aucune partie du site ne l'appelle : les numéros sont donnés
--    par des déclencheurs. Mais tout compte connecté pouvait l'appeler et
--    faire sauter des numéros dans la série d'un confrère. On retire le droit
--    de l'exécuter à tout le monde sauf au serveur.
--
-- 3. LES COMPTEURS MODIFIABLES DEPUIS LE NAVIGATEUR
--    Les compteurs de factures et d'avoirs étaient en lecture ET écriture
--    pour le médecin. Remettre le sien à zéro produisait deux factures au
--    même numéro. Seuls les déclencheurs (SECURITY DEFINER, qui ne passent
--    pas par ces règles) doivent les faire avancer : on passe en lecture
--    seule.
-- ============================================================================

-- ── 1. WhatsApp : plus d'accès direct pour la secrétaire ───────────────────

-- Les tables n'existent que si la v73 est passée : sans elles, rien à faire.
do $$
begin
  if to_regclass('public.whatsapp_conversations') is not null then
    drop policy if exists "Secrétaire : lire les conversations du cabinet" on public.whatsapp_conversations;
  end if;
  if to_regclass('public.whatsapp_messages') is not null then
    drop policy if exists "Secrétaire : lire les messages du cabinet" on public.whatsapp_messages;
  end if;
end $$;

-- ── 2. next_invoice_no réservé au serveur ──────────────────────────────────

do $$
begin
  if to_regprocedure('public.next_invoice_no(uuid)') is not null then
    revoke all on function public.next_invoice_no(uuid) from public;
    revoke all on function public.next_invoice_no(uuid) from anon, authenticated;
    grant execute on function public.next_invoice_no(uuid) to service_role;
  end if;
end $$;

-- ── 3. Compteurs en lecture seule ──────────────────────────────────────────

drop policy if exists "Médecin : ses compteurs" on public.invoice_counters;
create policy "Médecin : ses compteurs" on public.invoice_counters
  for select
  using (doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));

drop policy if exists "Médecin : ses compteurs d'avoirs" on public.credit_note_counters;
create policy "Médecin : ses compteurs d'avoirs" on public.credit_note_counters
  for select
  using (doctor_id in (select id from public.doctors where email = auth.jwt() ->> 'email'));

notify pgrst, 'reload schema';

-- ── Vérification (facultative) ──────────────────────────────────────────────
--   select tablename, policyname, cmd from pg_policies
--    where tablename in ('whatsapp_conversations', 'whatsapp_messages',
--                        'invoice_counters', 'credit_note_counters')
--    order by 1, 2;
--   -- attendu : plus aucune règle « Secrétaire », et cmd = SELECT pour les compteurs.
--
--   select has_function_privilege('authenticated', 'public.next_invoice_no(uuid)', 'execute');
--   -- attendu : false
--
-- ── Retour arrière ──────────────────────────────────────────────────────────
-- Relancer les blocs correspondants des migrations v73 (règles secrétaire),
-- v12 (« Médecin : ses compteurs », FOR ALL) et v17 (compteurs d'avoirs), et :
--   grant execute on function public.next_invoice_no(uuid) to authenticated;
