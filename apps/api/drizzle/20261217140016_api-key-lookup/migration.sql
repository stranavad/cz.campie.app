-- Resolve an API key by its SHA-256 hash together with its Organisation's status before any
-- Organisation unit of work is open. Runs as SECURITY DEFINER with search_path locked down so
-- api_keys stays protected by row-level security for every normal query.
CREATE OR REPLACE FUNCTION lookup_api_key_by_hash(p_key_hash text)
RETURNS TABLE (
  id uuid,
  organisation_id uuid,
  name text,
  allowed_return_origins text[],
  revoked_at timestamptz,
  last_used_at timestamptz,
  organisation_status organisation_status
)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT
    k.id,
    k.organisation_id,
    k.name,
    k.allowed_return_origins,
    k.revoked_at,
    k.last_used_at,
    o.status AS organisation_status
  FROM public.api_keys k
  INNER JOIN public.organisations o ON o.id = k.organisation_id
  WHERE k.key_hash = p_key_hash
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION lookup_api_key_by_hash(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lookup_api_key_by_hash(text) TO campie_app;
