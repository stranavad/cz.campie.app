-- Scrub personal data from append-only audit_entries for a deleted Vedoucí.
-- Runs as SECURITY DEFINER with search_path locked down (pg_temp last) and verifies that the
-- Vedoucí row no longer exists in the current Organisation so live audit trails cannot be altered.
CREATE OR REPLACE FUNCTION scrub_vedouci_audit_entries(p_vedouci uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_organisation uuid := nullif(current_setting('app.organisation_id', true), '')::uuid;
BEGIN
  IF v_organisation IS NULL THEN
    RAISE EXCEPTION 'scrub_vedouci_audit_entries needs a current Organisation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.vedouci
    WHERE id = p_vedouci AND organisation_id = v_organisation
  ) THEN
    RAISE EXCEPTION 'scrub_vedouci_audit_entries cannot scrub a live Vedouci record';
  END IF;

  UPDATE public.audit_entries
  SET changes = NULL,
      encrypted_fields = '{}'
  WHERE organisation_id = v_organisation
    AND target_type = 'vedouci'
    AND target_id = p_vedouci;
END;
$$;

REVOKE ALL ON FUNCTION scrub_vedouci_audit_entries(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION scrub_vedouci_audit_entries(uuid) TO campie_app;
