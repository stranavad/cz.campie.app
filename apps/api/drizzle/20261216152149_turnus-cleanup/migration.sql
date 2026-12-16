CREATE TABLE "turnus_cleanups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"categories" text[] NOT NULL,
	"cleared_by_admin_id" uuid NOT NULL,
	"cleared_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "turnus_cleanups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "document_uploads" ADD COLUMN "cleared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "turnusy" ADD COLUMN "cleanup_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "turnus_cleanups_turnus_id_cleared_at_idx" ON "turnus_cleanups" ("turnus_id","cleared_at");--> statement-breakpoint
ALTER TABLE "turnus_cleanups" ADD CONSTRAINT "turnus_cleanups_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "turnus_cleanups" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);