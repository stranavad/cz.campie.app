ALTER TYPE "email_type" ADD VALUE 'attendance_confirmation';--> statement-breakpoint
CREATE TABLE "attendance_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL CONSTRAINT "attendance_confirmations_participant_id_key" UNIQUE,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"amount_czk" integer,
	"note" text,
	"issued_at" timestamp with time zone NOT NULL,
	"issued_by_admin_id" uuid,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "attendance_confirmations_dates" CHECK ("from_date" <= "to_date"),
	CONSTRAINT "attendance_confirmations_amount" CHECK ("amount_czk" is null or "amount_czk" >= 0)
);
--> statement-breakpoint
ALTER TABLE "attendance_confirmations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "camps" ADD COLUMN "guardian_registration_confirmation_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_confirmations" ADD CONSTRAINT "attendance_confirmations_issued_by_admin_id_admins_id_fkey" FOREIGN KEY ("issued_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "attendance_confirmations" ADD CONSTRAINT "attendance_confirmations_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "attendance_confirmations" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);