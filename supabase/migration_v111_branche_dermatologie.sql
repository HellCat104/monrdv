-- ============================================================================
-- Migration v111 — OUVERTURE DE LA BRANCHE DERMATOLOGIE
-- À lancer dans Supabase → SQL Editor → New query → Run. Idempotente.
--
-- Le déclencheur v78 ramène au forfait Agenda tout médecin dont la spécialité
-- n'a pas d'interface développée. Jusqu'ici, un dermatologue ne pouvait donc
-- PAS avoir le Cabinet complet : l'administration le lui accordait, la base le
-- lui retirait sans le dire.
--
-- Cette migration ajoute « dermato » à la liste. Rien d'autre ne change : même
-- signature, mêmes branches, même repli sur `specialty` quand `specialties`
-- est vide (v83), même déclencheur. Aucune ligne n'est modifiée : un
-- dermatologue aujourd'hui en Agenda y reste jusqu'à ce que l'administration
-- lui ouvre le Cabinet complet.
--
-- Doit rester synchronisée avec brancheDeveloppee() dans lib/plan.ts.
--
-- ── RETOUR ARRIÈRE ─────────────────────────────────────────────────────────
-- Relancer le corps de la fonction de la v83 (sans « dermato »). Attention :
-- un dermatologue passé en Cabinet complet entre-temps redescendrait en
-- Agenda à la prochaine modification de sa fiche.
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
      ~* '(m[ée]decin g[ée]n[ée]raliste|p[ée]diatr|dent|stomato|orthodont|odonto|gastro|dermato)',
    false
  );
$$;

comment on function public.branche_developpee(text, text[]) is
  'Cette spécialité a-t-elle une interface médecin développée ? Généraliste, pédiatre, dentiste, gastro-entérologue, dermatologue (v111) à ce jour. Un tableau specialties VIDE retombe sur specialty (v83). Doit rester synchronisée avec brancheDeveloppee() dans lib/plan.ts.';

notify pgrst, 'reload schema';

-- ── Vérification ────────────────────────────────────────────────────────────
-- Les trois premières doivent répondre true, la dernière false :
-- select public.branche_developpee('Dermatologue', null),
--        public.branche_developpee(null, array['Dermatologue', 'Médecin esthétique']),
--        public.branche_developpee('Gastro-entérologue', '{}'),
--        public.branche_developpee('Cardiologue', '{}');
