CREATE TYPE "camp_letter_status" AS ENUM('pending', 'printed', 'declined');--> statement-breakpoint
CREATE TYPE "camp_letter_writer_kind" AS ENUM('guardian', 'access_email', 'share_link');--> statement-breakpoint
ALTER TYPE "audit_actor_kind" ADD VALUE 'share_link' BEFORE 'system';--> statement-breakpoint
ALTER TYPE "camp_module" ADD VALUE 'campLetters';--> statement-breakpoint
CREATE TABLE "camp_letter_share_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"token_hash" text NOT NULL CONSTRAINT "camp_letter_share_links_token_hash_key" UNIQUE,
	"created_by_email" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "camp_letter_share_links_organisation_id_id_key" UNIQUE("organisation_id","id")
);
--> statement-breakpoint
ALTER TABLE "camp_letter_share_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "camp_letters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"target_delivery_date" date NOT NULL,
	"status" "camp_letter_status" DEFAULT 'pending'::"camp_letter_status" NOT NULL,
	"writer_kind" "camp_letter_writer_kind" NOT NULL,
	"writer_email" text NOT NULL,
	"share_link_id" uuid,
	"share_writer_token_hash" text,
	"encrypted_payload" bytea NOT NULL,
	"photo_file_id" uuid,
	"printed_at" timestamp with time zone,
	"printed_by_admin_id" uuid,
	"declined_at" timestamp with time zone,
	"declined_by_admin_id" uuid,
	"encrypted_decline_reason" bytea,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "camp_letters_share_link_consistency" CHECK (("writer_kind" = 'share_link') = ("share_link_id" IS NOT NULL) AND ("writer_kind" = 'share_link') = ("share_writer_token_hash" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "camp_letters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "camps" ADD COLUMN "camp_letters_share_links_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "camp_letter_share_links_participant_id_idx" ON "camp_letter_share_links" ("participant_id");--> statement-breakpoint
CREATE INDEX "camp_letters_participant_id_target_delivery_date_idx" ON "camp_letters" ("participant_id","target_delivery_date");--> statement-breakpoint
CREATE INDEX "camp_letters_turnus_id_status_target_delivery_date_idx" ON "camp_letters" ("turnus_id","status","target_delivery_date");--> statement-breakpoint
CREATE INDEX "camp_letters_share_link_id_idx" ON "camp_letters" ("share_link_id");--> statement-breakpoint
ALTER TABLE "camp_letter_share_links" ADD CONSTRAINT "camp_letter_share_links_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "camp_letters" ADD CONSTRAINT "camp_letters_photo_file_id_files_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "camp_letters" ADD CONSTRAINT "camp_letters_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id");--> statement-breakpoint
ALTER TABLE "camp_letters" ADD CONSTRAINT "camp_letters_participants_fkey" FOREIGN KEY ("organisation_id","participant_id") REFERENCES "participants"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "camp_letters" ADD CONSTRAINT "camp_letters_share_links_fkey" FOREIGN KEY ("organisation_id","share_link_id") REFERENCES "camp_letter_share_links"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "camp_letter_share_links" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "camp_letters" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);