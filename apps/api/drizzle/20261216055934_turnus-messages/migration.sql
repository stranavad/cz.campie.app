CREATE TABLE "turnus_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"sent_by_admin_id" uuid,
	"audience_filter" jsonb NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"recipient_count" integer NOT NULL,
	"skipped_undeliverable_count" integer NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "turnus_messages_counts" CHECK ("recipient_count" >= 0 AND "skipped_undeliverable_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "turnus_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "turnus_messages_turnus_id_sent_at_idx" ON "turnus_messages" ("turnus_id","sent_at");--> statement-breakpoint
ALTER TABLE "turnus_messages" ADD CONSTRAINT "turnus_messages_sent_by_admin_id_admins_id_fkey" FOREIGN KEY ("sent_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "turnus_messages" ADD CONSTRAINT "turnus_messages_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "turnus_messages" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);