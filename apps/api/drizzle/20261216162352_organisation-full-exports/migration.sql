CREATE TYPE "organisation_full_export_status" AS ENUM('pending', 'ready', 'failed', 'expired');--> statement-breakpoint
CREATE TABLE "organisation_full_exports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"requested_by_admin_id" uuid NOT NULL,
	"status" "organisation_full_export_status" DEFAULT 'pending'::"organisation_full_export_status" NOT NULL,
	"file_id" uuid,
	"size_bytes" bigint,
	"created_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "organisation_full_exports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "files" ALTER COLUMN "size" SET DATA TYPE bigint USING "size"::bigint;--> statement-breakpoint
CREATE INDEX "organisation_full_exports_organisation_id_created_at_idx" ON "organisation_full_exports" ("organisation_id","created_at");--> statement-breakpoint
CREATE INDEX "organisation_full_exports_status_expires_at_idx" ON "organisation_full_exports" ("status","expires_at");--> statement-breakpoint
ALTER TABLE "organisation_full_exports" ADD CONSTRAINT "organisation_full_exports_organisation_id_organisations_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "organisation_full_exports" ADD CONSTRAINT "organisation_full_exports_file_id_files_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_content_type", ADD CONSTRAINT "files_content_type" CHECK (content_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip'));--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "organisation_full_exports" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);