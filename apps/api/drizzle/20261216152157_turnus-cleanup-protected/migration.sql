-- Protected Post-Turnus cleanup for append-only tables (`consent_signatures`, `consent_withdrawals`,
-- `health_incidents`, `health_incident_revisions`, `participant_ticks`) where `campie_app` has REVOKE DELETE.
-- Runs as SECURITY DEFINER with search_path locked down and strictly scoped to `app.organisation_id`.
CREATE OR REPLACE FUNCTION cleanup_turnus_protected(p_turnus_id uuid, p_categories text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_organisation uuid := nullif(current_setting('app.organisation_id', true), '')::uuid;
  v_participants uuid[];
BEGIN
  IF v_organisation IS NULL THEN
    RAISE EXCEPTION 'cleanup_turnus_protected needs a current Organisation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.turnusy
    WHERE id = p_turnus_id AND organisation_id = v_organisation
  ) THEN
    RAISE EXCEPTION 'cleanup_turnus_protected found no such Turnus';
  END IF;

  IF 'camp_health_log' = ANY (p_categories) THEN
    DELETE FROM public.health_incident_revisions rev
    USING public.health_incidents inc
    WHERE rev.incident_id = inc.id
      AND rev.organisation_id = v_organisation
      AND inc.organisation_id = v_organisation
      AND inc.turnus_id = p_turnus_id;

    DELETE FROM public.health_incidents
    WHERE organisation_id = v_organisation AND turnus_id = p_turnus_id;

    DELETE FROM public.participant_ticks
    WHERE organisation_id = v_organisation AND turnus_id = p_turnus_id;
  END IF;

  IF 'signed_consents' = ANY (p_categories) THEN
    SELECT coalesce(array_agg(p.id), '{}') INTO v_participants
    FROM public.participants p
    JOIN public.registrations r
      ON r.id = p.registration_id AND r.organisation_id = p.organisation_id
    WHERE r.organisation_id = v_organisation AND r.turnus_id = p_turnus_id;

    DELETE FROM public.consent_withdrawals w
    USING public.consent_signatures s
    WHERE w.signature_id = s.id
      AND w.organisation_id = v_organisation
      AND s.organisation_id = v_organisation
      AND s.participant_id = ANY (v_participants);

    DELETE FROM public.consent_signatures
    WHERE organisation_id = v_organisation AND participant_id = ANY (v_participants);

    -- Scrub consent signing and withdrawal audit entries so signer personal data cannot survive cleanup.
    UPDATE public.audit_entries
    SET changes = NULL,
        encrypted_fields = '{}',
        ip_address = NULL,
        actor_identity = CASE WHEN actor_kind IN ('guardian', 'share_link') THEN NULL ELSE actor_identity END
    WHERE organisation_id = v_organisation
      AND action IN ('consent.sign', 'consent.withdraw')
      AND target_id = ANY (v_participants);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION cleanup_turnus_protected(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cleanup_turnus_protected(uuid, text[]) TO campie_app;

-- Keep the Post-Turnus cleanup history append-only for the application role (Turnus cascades still work).
REVOKE UPDATE, DELETE, TRUNCATE ON turnus_cleanups FROM campie_app;
