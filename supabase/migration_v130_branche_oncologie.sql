-- ============================================================================
-- Migration v130 — BRANCHE ONCOLOGIE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- Chantier des onze spécialités (14 déc. 2026), phase 10. Une seule chose :
-- l'ONCOLOGUE (et le cancérologue) peut avoir le Cabinet complet. Même
-- fonction que la v129, « oncolog » et « cancérolog » ajoutés. L'hématologue
-- et le radiologue restent fermés.
--
-- Aucune table, aucune ligne modifiée. Les cures signées (type 'cure'), les
-- fiches (diagnostic, radiothérapie), l'ECOG et les contrôles vont dans
-- `suivi_specialite` (v121) — un fait ne s'y modifie pas, il s'annule
-- (annule_le), ce qui convient à une prescription signée. Les chiffres (PNN,
-- plaquettes, hémoglobine, créatinine, marqueurs) vont dans
-- `vital_signs.values`.
--
-- Doit rester synchronisée avec brancheDeveloppee() (lib/plan.ts) et
-- BRANCHES_SPECIALITE (lib/specialites.ts).
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
-- Relancer la fonction de la v129 (sans « oncolog|cancérolog »). Un
-- oncologue passé en Cabinet complet entre-temps redescendrait en Agenda à la
-- prochaine modification de sa fiche. Les cures déjà signées restent en base.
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
      ~* '(m[ée]decin g[ée]n[ée]raliste|p[ée]diatr|dent|stomato|orthodont|odonto|gastro|dermato|endocrin|diab[ée]tolog|cardiolog|gyn[ée]co|obst[ée]tri|pneumo|phtisio|rhumato|ophtalm|\yorl\y|oto-?rhino|\yurolog|psychiatr|oncolog|canc[ée]rolog)',
    false
  );
$$;

comment on function public.branche_developpee(text, text[]) is
  'Cette spécialité a-t-elle une interface médecin développée ? Généraliste, pédiatre, dentiste, gastro-entérologue, dermatologue (v111), endocrinologue (v121), cardiologue (v122), gynécologue-obstétricien (v123), pneumologue (v124), rhumatologue (v125), ophtalmologiste (v126), ORL (v127), urologue (v128), psychiatre (v129), oncologue (v130) à ce jour. Un tableau specialties VIDE retombe sur specialty (v83). Doit rester synchronisée avec brancheDeveloppee() dans lib/plan.ts.';

notify pgrst, 'reload schema';
