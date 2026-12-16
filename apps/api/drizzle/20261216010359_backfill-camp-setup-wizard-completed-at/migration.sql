-- Existing Organisations that already configured a bank account, a Turnus and a published registration form
-- were already past the previous setup guide, so mark their ready Camps completed to avoid re-prompting them.
UPDATE camps
SET wizard_completed_at = now()
WHERE wizard_completed_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM organisations
    WHERE organisations.id = camps.organisation_id
      AND organisations.bank_account IS NOT NULL
  )
  AND EXISTS (
    SELECT 1
    FROM turnusy
    WHERE turnusy.organisation_id = camps.organisation_id
      AND turnusy.camp_id = camps.id
  )
  AND EXISTS (
    SELECT 1
    FROM registration_form_versions
    WHERE registration_form_versions.organisation_id = camps.organisation_id
      AND registration_form_versions.camp_id = camps.id
  );
