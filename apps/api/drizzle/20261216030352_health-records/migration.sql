CREATE TYPE "health_record_source" AS ENUM('digital', 'paper');--> statement-breakpoint
CREATE TYPE "health_record_status" AS ENUM('in_progress', 'filled');--> statement-breakpoint
CREATE TABLE "health_record_attachments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"health_record_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"encrypted_label" bytea,
	"uploaded_at" timestamp with time zone NOT NULL,
	"uploaded_by_actor" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "health_record_attachments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "health_records" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL CONSTRAINT "health_records_participant_id_key" UNIQUE,
	"form_version_id" uuid NOT NULL,
	"status" "health_record_status" NOT NULL,
	"source" "health_record_source" NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"encrypted_payload" bytea NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "health_records_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "health_records_version" CHECK ("version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "health_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "health_record_attachments_health_record_id_idx" ON "health_record_attachments" ("health_record_id");--> statement-breakpoint
ALTER TABLE "health_record_attachments" ADD CONSTRAINT "health_record_attachments_health_records_fkey" FOREIGN KEY ("organisation_id","health_record_id") REFERENCES "health_records"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "health_records" ADD CONSTRAINT "health_records_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "health_records" ADD CONSTRAINT "health_records_health_record_form_versions_fkey" FOREIGN KEY ("organisation_id","form_version_id") REFERENCES "health_record_form_versions"("organisation_id","id");--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "health_record_attachments" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "health_records" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);