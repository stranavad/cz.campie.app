-- A published Health record form version is immutable once created: the API may add and read
-- versions but never change or remove one.
REVOKE UPDATE, DELETE, TRUNCATE ON health_record_form_versions FROM campie_app;
