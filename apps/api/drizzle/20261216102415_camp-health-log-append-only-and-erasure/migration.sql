-- Append-only protection for the Camp health log: the API role may never hard-delete or truncate any clinical
-- log table, may never update immutable incident revisions, may only update non-identifying incident metadata
-- or soft-cancellation columns on incidents and soft-cancellation columns on Ticks, and may never alter or
-- reverse a row once soft-cancelled.
REVOKE DELETE, TRUNCATE ON health_incidents, health_incident_revisions, participant_ticks FROM campie_app;
REVOKE UPDATE ON health_incident_revisions FROM campie_app;
REVOKE UPDATE ON health_incidents FROM campie_app;
GRANT UPDATE (occurred_at, visible_to_guardians, notified_guardians_at, cancelled_at, cancelled_by_admin_id, encrypted_cancel_reason)
  ON health_incidents TO campie_app;
REVOKE UPDATE ON participant_ticks FROM campie_app;
GRANT UPDATE (cancelled_at, cancelled_by_admin_id, encrypted_cancel_reason)
  ON participant_ticks TO campie_app;

CREATE OR REPLACE FUNCTION prevent_cancelled_health_log_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cancelled Camp health log entries are immutable' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER health_incidents_prevent_cancelled_update
  BEFORE UPDATE ON health_incidents
  FOR EACH ROW
  EXECUTE FUNCTION prevent_cancelled_health_log_update();

CREATE TRIGGER participant_ticks_prevent_cancelled_update
  BEFORE UPDATE ON participant_ticks
  FOR EACH ROW
  EXECUTE FUNCTION prevent_cancelled_health_log_update();

-- Extend Registration erasure to also delete the append-only Camp health log rows of erased Participants.
CREATE OR REPLACE FUNCTION erase_registration_protected(p_registration uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_organisation uuid := nullif(current_setting('app.organisation_id', true), '')::uuid;
  v_participants uuid[];
  v_emails text[];
  v_marks uuid[];
BEGIN
  IF v_organisation IS NULL THEN
    RAISE EXCEPTION 'erase_registration_protected needs a current Organisation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.registrations
    WHERE id = p_registration AND organisation_id = v_organisation AND erased_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'erase_registration_protected found no such Registration marked erased';
  END IF;

  SELECT coalesce(array_agg(id), '{}') INTO v_participants
  FROM public.participants WHERE registration_id = p_registration AND organisation_id = v_organisation;

  -- The addresses only this Registration uses: another, live Registration keeps its traces.
  SELECT coalesce(array_agg(DISTINCT email), '{}') INTO v_emails
  FROM (
    SELECT email FROM public.registration_guardians
    WHERE registration_id = p_registration AND organisation_id = v_organisation
    UNION
    SELECT email FROM public.registration_access_emails
    WHERE registration_id = p_registration AND organisation_id = v_organisation
  ) own
  WHERE NOT EXISTS (
    SELECT 1 FROM public.registration_guardians g JOIN public.registrations r ON r.id = g.registration_id
    WHERE g.organisation_id = v_organisation AND g.email = own.email
      AND r.id <> p_registration AND r.erased_at IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM public.registration_access_emails a JOIN public.registrations r ON r.id = a.registration_id
    WHERE a.organisation_id = v_organisation AND a.email = own.email
      AND r.id <> p_registration AND r.erased_at IS NULL
  );

  DELETE FROM public.consent_withdrawals w USING public.consent_signatures s
  WHERE w.signature_id = s.id AND s.organisation_id = v_organisation AND s.participant_id = ANY (v_participants);

  DELETE FROM public.consent_signatures
  WHERE organisation_id = v_organisation AND participant_id = ANY (v_participants);

  DELETE FROM public.health_incident_revisions r USING public.health_incidents i
  WHERE r.incident_id = i.id AND i.organisation_id = v_organisation AND i.participant_id = ANY (v_participants);

  DELETE FROM public.health_incidents
  WHERE organisation_id = v_organisation AND participant_id = ANY (v_participants);

  DELETE FROM public.participant_ticks
  WHERE organisation_id = v_organisation AND participant_id = ANY (v_participants);

  UPDATE public.price_adjustments SET note = ''
  WHERE organisation_id = v_organisation AND registration_id = p_registration;

  SELECT coalesce(array_agg(id), '{}') INTO v_marks
  FROM public.undeliverable_emails WHERE organisation_id = v_organisation AND email = ANY (v_emails);

  UPDATE public.audit_entries
  SET changes = NULL,
      encrypted_fields = '{}',
      ip_address = NULL,
      actor_identity = CASE WHEN actor_kind = 'guardian' THEN NULL ELSE actor_identity END
  WHERE organisation_id = v_organisation
    AND (
      target_id = p_registration
      OR target_id = ANY (v_participants)
      OR target_id = ANY (v_marks)
      OR (actor_kind = 'guardian' AND actor_identity = ANY (v_emails))
    );

  DELETE FROM public.undeliverable_emails WHERE organisation_id = v_organisation AND id = ANY (v_marks);
  DELETE FROM public.guardian_login_links WHERE organisation_id = v_organisation AND email = ANY (v_emails);
  DELETE FROM public.guardian_login_requests WHERE organisation_id = v_organisation AND email = ANY (v_emails);
  DELETE FROM public.guardian_sessions WHERE organisation_id = v_organisation AND email = ANY (v_emails);
END;
$$;

REVOKE ALL ON FUNCTION erase_registration_protected(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION erase_registration_protected(uuid) TO campie_app;
