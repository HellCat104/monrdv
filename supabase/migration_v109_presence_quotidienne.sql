-- Migration v109 — LES JOURS OÙ CHAQUE CABINET UTILISE MONRDV.
--
-- Pour la page d'administration : savoir si un médecin (ou sa secrétaire)
-- ouvre MonRDV tous les jours. La date de dernière connexion de Supabase ne
-- le dit pas : une session reste ouverte des semaines, un médecin qui
-- travaille chaque jour sans se reconnecter y paraîtrait absent.
--
-- UNE LIGNE PAR PERSONNE ET PAR JOUR (heure du Maroc) : premier et dernier
-- signe d'activité de la journée. Rien sur les pages vues, rien sur les
-- patients. Le signe vient du navigateur, seulement après un clic ou une
-- touche (un onglet resté ouvert la nuit ne compte pas), au plus un toutes
-- les 15 minutes (components/shared/Presence.tsx → /api/presence).
--
-- Seul le serveur lit et écrit (service_role) : RLS activée, AUCUNE règle
-- pour `authenticated` — un médecin ne voit ni ses lignes ni celles des
-- autres.
--
-- Nouvelle table : le GRANT est dans le fichier (obligatoire depuis le
-- 30 octobre 2026).
--
-- Additive et rejouable. Sans elle, MonRDV fonctionne comme avant : le
-- signal est ignoré et la page d'administration indique que le suivi n'est
-- pas encore activé.

create table if not exists public.presence_quotidienne (
  user_id    uuid not null references auth.users(id) on delete cascade,
  jour       date not null,
  doctor_id  uuid not null references public.doctors(id) on delete cascade,
  role       text not null check (role in ('medecin', 'secretaire')),
  premiere   timestamptz not null default now(),
  derniere   timestamptz not null default now(),
  primary key (user_id, jour)
);

create index if not exists presence_quotidienne_cabinet_jour
  on public.presence_quotidienne (doctor_id, jour desc);

grant select, insert, update, delete on public.presence_quotidienne to service_role;
revoke all on public.presence_quotidienne from anon, authenticated;

alter table public.presence_quotidienne enable row level security;

notify pgrst, 'reload schema';
