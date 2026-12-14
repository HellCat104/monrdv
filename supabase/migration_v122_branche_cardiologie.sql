-- ============================================================================
-- Migration v122 — BRANCHE CARDIOLOGIE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- Chantier des onze spécialités (14 déc. 2026), phase 2. Une seule chose :
-- le CARDIOLOGUE peut avoir le Cabinet complet. Même fonction que la v121,
-- « cardiolog » ajouté à la liste (« cardiolog » et non « cardi » : un
-- chirurgien cardiaque n'est pas de cette branche).
--
-- Aucune table, aucune ligne modifiée. Les scores (CHA₂DS₂-VA, HAS-BLED), les
-- fiches et les suivis de la cardiologie vont dans `suivi_specialite` (v121),
-- les chiffres (INR, FEVG…) dans `vital_signs.values`.
--
-- Doit rester synchronisée avec brancheDeveloppee() (lib/plan.ts) et
-- BRANCHES_SPECIALITE (lib/specialites.ts).
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
-- Relancer la fonction de la v121 (sans « cardiolog »). Un cardiologue passé
-- en Cabinet complet entre-temps redescendrait en Agenda à la prochaine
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
      ~* '(m[ée]decin g[ée]n[ée]raliste|p[ée]diatr|dent|stomato|orthodont|odonto|gastro|dermato|endocrin|diab[ée]tolog|cardiolog)',
    false
  );
$$;

comment on function public.branche_developpee(text, text[]) is
  'Cette spécialité a-t-elle une interface médecin développée ? Généraliste, pédiatre, dentiste, gastro-entérologue, dermatologue (v111), endocrinologue (v121), cardiologue (v122) à ce jour. Un tableau specialties VIDE retombe sur specialty (v83). Doit rester synchronisée avec brancheDeveloppee() dans lib/plan.ts.';

notify pgrst, 'reload schema';
