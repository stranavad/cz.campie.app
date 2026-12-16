CREATE TABLE "friend_preferences" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"friend_participant_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "friend_preferences_organisation_id_pair_key" UNIQUE("organisation_id","participant_id","friend_participant_id"),
	CONSTRAINT "friend_preferences_distinct" CHECK ("participant_id" <> "friend_participant_id"),
	CONSTRAINT "friend_preferences_canonical_order" CHECK ("participant_id" < "friend_participant_id")
);
--> statement-breakpoint
ALTER TABLE "friend_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oddil_assignments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL CONSTRAINT "oddil_assignments_participant_id_key" UNIQUE,
	"oddil_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "oddil_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oddil_notes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL CONSTRAINT "oddil_notes_participant_id_key" UNIQUE,
	"note" text DEFAULT '' NOT NULL,
	"camp_friend_handled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "oddil_notes_note_length" CHECK (char_length("note") <= 5000)
);
--> statement-breakpoint
ALTER TABLE "oddil_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oddily" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "oddily_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "oddily_organisation_id_turnus_id_id_key" UNIQUE("organisation_id","turnus_id","id"),
	CONSTRAINT "oddily_name_length" CHECK (char_length("name") BETWEEN 1 AND 100),
	CONSTRAINT "oddily_position" CHECK ("position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "oddily" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "friend_preferences_friend_participant_id_idx" ON "friend_preferences" ("friend_participant_id");--> statement-breakpoint
CREATE INDEX "oddil_assignments_oddil_id_idx" ON "oddil_assignments" ("oddil_id");--> statement-breakpoint
CREATE INDEX "oddily_turnus_id_position_idx" ON "oddily" ("turnus_id","position");--> statement-breakpoint
ALTER TABLE "friend_preferences" ADD CONSTRAINT "friend_preferences_participant_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "friend_preferences" ADD CONSTRAINT "friend_preferences_friend_participant_fkey" FOREIGN KEY ("organisation_id","friend_participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "oddil_assignments" ADD CONSTRAINT "oddil_assignments_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "oddil_assignments" ADD CONSTRAINT "oddil_assignments_oddily_fkey" FOREIGN KEY ("organisation_id","oddil_id") REFERENCES "oddily"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "oddil_notes" ADD CONSTRAINT "oddil_notes_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "oddily" ADD CONSTRAINT "oddily_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "friend_preferences" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "oddil_assignments" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "oddil_notes" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "oddily" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);