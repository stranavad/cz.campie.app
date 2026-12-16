CREATE TABLE "health_record_form_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"camp_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"definition" jsonb NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"published_by" uuid,
	CONSTRAINT "health_record_form_versions_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "health_record_form_versions_camp_id_version_key" UNIQUE("camp_id","version"),
	CONSTRAINT "health_record_form_versions_version" CHECK ("version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "health_record_form_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "health_record_forms" (
	"organisation_id" uuid,
	"camp_id" uuid,
	"complete_by_days_before_start" integer DEFAULT 14,
	"draft" jsonb NOT NULL,
	CONSTRAINT "health_record_forms_pkey" PRIMARY KEY("organisation_id","camp_id"),
	CONSTRAINT "health_record_forms_complete_by_days_before_start" CHECK ("complete_by_days_before_start" IS NULL OR ("complete_by_days_before_start" >= 0 AND "complete_by_days_before_start" <= 365))
);
--> statement-breakpoint
ALTER TABLE "health_record_forms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "health_record_form_versions" ADD CONSTRAINT "health_record_form_versions_published_by_admins_id_fkey" FOREIGN KEY ("published_by") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "health_record_form_versions" ADD CONSTRAINT "health_record_form_versions_camps_fkey" FOREIGN KEY ("organisation_id","camp_id") REFERENCES "camps"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "health_record_forms" ADD CONSTRAINT "health_record_forms_camps_fkey" FOREIGN KEY ("organisation_id","camp_id") REFERENCES "camps"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "health_record_form_versions" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "health_record_forms" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);