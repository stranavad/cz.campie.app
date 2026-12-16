CREATE TYPE "document_submission_mode" AS ENUM('anytime', 'days_before_start', 'paper_at_checkin');--> statement-breakpoint
CREATE TYPE "generated_document_template" AS ENUM('posudek', 'bezinfekcnost');--> statement-breakpoint
CREATE TYPE "generated_pdf_actor_kind" AS ENUM('admin', 'guardian');--> statement-breakpoint
CREATE TYPE "generated_pdf_job_status" AS ENUM('pending', 'ready', 'failed', 'expired');--> statement-breakpoint
CREATE TABLE "generated_pdf_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"camp_id" uuid,
	"turnus_id" uuid,
	"participant_id" uuid,
	"params" jsonb DEFAULT '{}' NOT NULL,
	"status" "generated_pdf_job_status" DEFAULT 'pending'::"generated_pdf_job_status" NOT NULL,
	"file_id" uuid,
	"requested_by_actor_kind" "generated_pdf_actor_kind" NOT NULL,
	"requested_by_actor_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "generated_pdf_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_types" ADD COLUMN "generated_template" "generated_document_template";--> statement-breakpoint
ALTER TABLE "document_types" ADD COLUMN "submission_mode" "document_submission_mode" DEFAULT 'anytime'::"document_submission_mode" NOT NULL;--> statement-breakpoint
ALTER TABLE "document_types" ADD COLUMN "open_days_before_start" integer;--> statement-breakpoint
CREATE INDEX "generated_pdf_jobs_status_expires_at_idx" ON "generated_pdf_jobs" ("status","expires_at");--> statement-breakpoint
CREATE INDEX "generated_pdf_jobs_participant_id_idx" ON "generated_pdf_jobs" ("participant_id");--> statement-breakpoint
ALTER TABLE "generated_pdf_jobs" ADD CONSTRAINT "generated_pdf_jobs_file_id_files_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_generated_template_requirement" CHECK ("kind" = 'requirement' OR "generated_template" IS NULL);--> statement-breakpoint
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_generated_template_health" CHECK ("generated_template" IS NULL OR "health");--> statement-breakpoint
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_submission_mode_requirement" CHECK ("kind" = 'requirement' OR "submission_mode" = 'anytime');--> statement-breakpoint
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_open_days_before_start" CHECK (("submission_mode" = 'days_before_start' AND "open_days_before_start" IS NOT NULL AND "open_days_before_start" >= 0 AND "open_days_before_start" <= 365) OR ("submission_mode" <> 'days_before_start' AND "open_days_before_start" IS NULL));--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "generated_pdf_jobs" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);