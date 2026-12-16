CREATE TYPE "tick_removal_status" AS ENUM('removed_whole', 'head_left', 'to_doctor');--> statement-breakpoint
CREATE TYPE "tick_side" AS ENUM('front', 'back');--> statement-breakpoint
ALTER TYPE "email_type" ADD VALUE 'health_incident_shared' BEFORE 'attendance_confirmation';--> statement-breakpoint
CREATE TABLE "health_incident_revisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"incident_id" uuid NOT NULL,
	"revision_number" integer NOT NULL,
	"encrypted_payload" bytea NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_admin_id" uuid NOT NULL,
	CONSTRAINT "health_incident_revisions_incident_id_revision_number_key" UNIQUE("incident_id","revision_number"),
	CONSTRAINT "health_incident_revisions_revision_number" CHECK ("revision_number" >= 1)
);
--> statement-breakpoint
ALTER TABLE "health_incident_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "health_incidents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"visible_to_guardians" boolean DEFAULT false NOT NULL,
	"notified_guardians_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_admin_id" uuid,
	"encrypted_cancel_reason" bytea,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_admin_id" uuid NOT NULL,
	CONSTRAINT "health_incidents_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "health_incidents_cancellation" CHECK (("cancelled_at" IS NULL) = ("encrypted_cancel_reason" IS NULL) AND ("cancelled_at" IS NULL) = ("cancelled_by_admin_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "health_incidents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "participant_ticks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"sequence_number" integer NOT NULL,
	"side" "tick_side" NOT NULL,
	"x_pct" real NOT NULL,
	"y_pct" real NOT NULL,
	"removal_status" "tick_removal_status" NOT NULL,
	"found_at" timestamp with time zone NOT NULL,
	"encrypted_note" bytea,
	"found_by_admin_id" uuid NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_admin_id" uuid,
	"encrypted_cancel_reason" bytea,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "participant_ticks_participant_id_sequence_number_key" UNIQUE("participant_id","sequence_number"),
	CONSTRAINT "participant_ticks_sequence_number" CHECK ("sequence_number" >= 1),
	CONSTRAINT "participant_ticks_coords" CHECK ("x_pct" >= 0 AND "x_pct" <= 100 AND "y_pct" >= 0 AND "y_pct" <= 100),
	CONSTRAINT "participant_ticks_cancellation" CHECK (("cancelled_at" IS NULL) = ("encrypted_cancel_reason" IS NULL) AND ("cancelled_at" IS NULL) = ("cancelled_by_admin_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "participant_ticks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "health_incidents_turnus_id_occurred_at_idx" ON "health_incidents" ("turnus_id","occurred_at");--> statement-breakpoint
CREATE INDEX "health_incidents_participant_id_idx" ON "health_incidents" ("participant_id");--> statement-breakpoint
CREATE INDEX "participant_ticks_turnus_id_found_at_idx" ON "participant_ticks" ("turnus_id","found_at");--> statement-breakpoint
ALTER TABLE "health_incident_revisions" ADD CONSTRAINT "health_incident_revisions_health_incidents_fkey" FOREIGN KEY ("organisation_id","incident_id") REFERENCES "health_incidents"("organisation_id","id");--> statement-breakpoint
ALTER TABLE "health_incidents" ADD CONSTRAINT "health_incidents_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id");--> statement-breakpoint
ALTER TABLE "health_incidents" ADD CONSTRAINT "health_incidents_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id");--> statement-breakpoint
ALTER TABLE "participant_ticks" ADD CONSTRAINT "participant_ticks_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id");--> statement-breakpoint
ALTER TABLE "participant_ticks" ADD CONSTRAINT "participant_ticks_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id");--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "health_incident_revisions" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "health_incidents" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "participant_ticks" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);