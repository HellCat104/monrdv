-- ============================================================================
-- Migration v128 — BRANCHE UROLOGIE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- Chantier des onze spécialités (14 déc. 2026), phase 8. Une seule chose :
-- l'UROLOGUE peut avoir le Cabinet complet. Même fonction que la v127,
-- « urolog » ajouté EN DÉBUT DE MOT (\yurolog) : « Neurologue » contient
-- « urolog » et doit rester fermé, comme le néphrologue.
--
-- Aucune table, aucune ligne modifiée. Les questionnaires (IPSS, IIEF-5), les
-- fiches (sonde double J, cancer de la prostate, lithiase) et les contrôles
-- vont dans `suivi_specialite` (v121), les chiffres (PSA, Qmax, résidu,
-- volume prostatique, créatinine) dans `vital_signs.values`.
--
-- Doit rester synchronisée avec brancheDeveloppee() (lib/plan.ts) et
-- BRANCHES_SPECIALITE (lib/specialites.ts).
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
-- Relancer la fonction de la v127 (sans « urolog »). Un urologue passé en
-- Cabinet complet entre-temps redescendrait en Agenda à la prochaine
-- modification de sa fiche.
-- ============================================================================

create or replace function public.branche_developpee(p_specialty text, p_specialties text[])
returns boolean language sql immutable set search_path = public as $$
  -- « Médecin généraliste » en toutes lettres, et non « général » seul :
  -- « Chirurgien général » contient le mot sans être de cette branche.
  select coalesce(
    array_to_string(
      case
        when p_specialties is not null and array_length(p_specialties, 1) > 0 then p_specialties
        when p_specialty is not null then array[p_specialty]
        else array[]::text[]
      end,
      ' | ')
      ~* '(m[ée]decin g[ée]n[ée]raliste|p[ée]diatr|dent|stomato|orthodont|odonto|gastro|dermato|endocrin|diab[ée]tolog|cardiolog|gyn[ée]co|obst[ée]tri|pneumo|phtisio|rhumato|ophtalm|\yorl\y|oto-?rhino|\yurolog)',
    false
  );
$$;

comment on function public.branche_developpee(text, text[]) is
  'Cette spécialité a-t-elle une interface médecin développée ? Généraliste, pédiatre, dentiste, gastro-entérologue, dermatologue (v111), endocrinologue (v121), cardiologue (v122), gynécologue-obstétricien (v123), pneumologue (v124), rhumatologue (v125), ophtalmologiste (v126), ORL (v127), urologue (v128) à ce jour. Un tableau specialties VIDE retombe sur specialty (v83). Doit rester synchronisée avec brancheDeveloppee() dans lib/plan.ts.';

notify pgrst, 'reload schema';
