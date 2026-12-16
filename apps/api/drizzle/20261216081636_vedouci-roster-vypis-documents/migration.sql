CREATE TYPE "vypis_status" AS ENUM('missing', 'exempt_pedagogical', 'exempt_health', 'verified');--> statement-breakpoint
CREATE TABLE "oddil_vedouci" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"oddil_id" uuid NOT NULL,
	"vedouci_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "oddil_vedouci_turnus_id_vedouci_id_key" UNIQUE("turnus_id","vedouci_id")
);
--> statement-breakpoint
ALTER TABLE "oddil_vedouci" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vedouci" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"camp_id" uuid NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"role" text,
	"birth_date" date,
	"encrypted_birth_number" bytea,
	"address" text,
	"email" text,
	"phone" text,
	"bank_account" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "vedouci_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "vedouci_first_name_length" CHECK (char_length("first_name") BETWEEN 1 AND 100),
	CONSTRAINT "vedouci_last_name_length" CHECK (char_length("last_name") BETWEEN 1 AND 100)
);
--> statement-breakpoint
ALTER TABLE "vedouci" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vedouci_documents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"vedouci_id" uuid NOT NULL,
	"name" text NOT NULL,
	"file_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "vedouci_documents_name_length" CHECK (char_length("name") BETWEEN 1 AND 200)
);
--> statement-breakpoint
ALTER TABLE "vedouci_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vedouci_turnusy" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"vedouci_id" uuid NOT NULL,
	"turnus_id" uuid NOT NULL,
	"vypis_status" "vypis_status" DEFAULT 'missing'::"vypis_status" NOT NULL,
	"vypis_issue_date" date,
	"vypis_checked_at" timestamp with time zone,
	"vypis_checked_by_admin_id" uuid,
	"vypis_file_id" uuid,
	CONSTRAINT "vedouci_turnusy_vedouci_id_turnus_id_key" UNIQUE("vedouci_id","turnus_id"),
	CONSTRAINT "vedouci_turnusy_organisation_id_vedouci_id_turnus_id_key" UNIQUE("organisation_id","vedouci_id","turnus_id"),
	CONSTRAINT "vedouci_turnusy_vypis_issue_date" CHECK ("vypis_status" <> 'verified' OR "vypis_issue_date" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "vedouci_turnusy" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "oddil_vedouci_oddil_id_idx" ON "oddil_vedouci" ("oddil_id");--> statement-breakpoint
CREATE INDEX "vedouci_camp_id_last_name_idx" ON "vedouci" ("camp_id","last_name","first_name");--> statement-breakpoint
CREATE INDEX "vedouci_documents_vedouci_id_created_at_idx" ON "vedouci_documents" ("vedouci_id","created_at");--> statement-breakpoint
CREATE INDEX "vedouci_turnusy_turnus_id_idx" ON "vedouci_turnusy" ("turnus_id");--> statement-breakpoint
ALTER TABLE "oddil_vedouci" ADD CONSTRAINT "oddil_vedouci_oddily_fkey" FOREIGN KEY ("organisation_id","turnus_id","oddil_id") REFERENCES "oddily"("organisation_id","turnus_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "oddil_vedouci" ADD CONSTRAINT "oddil_vedouci_vedouci_turnusy_fkey" FOREIGN KEY ("organisation_id","vedouci_id","turnus_id") REFERENCES "vedouci_turnusy"("organisation_id","vedouci_id","turnus_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "vedouci" ADD CONSTRAINT "vedouci_camps_fkey" FOREIGN KEY ("organisation_id","camp_id") REFERENCES "camps"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "vedouci_documents" ADD CONSTRAINT "vedouci_documents_file_id_files_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "vedouci_documents" ADD CONSTRAINT "vedouci_documents_vedouci_fkey" FOREIGN KEY ("organisation_id","vedouci_id") REFERENCES "vedouci"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "vedouci_turnusy" ADD CONSTRAINT "vedouci_turnusy_vypis_file_id_files_id_fkey" FOREIGN KEY ("vypis_file_id") REFERENCES "files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "vedouci_turnusy" ADD CONSTRAINT "vedouci_turnusy_vedouci_fkey" FOREIGN KEY ("organisation_id","vedouci_id") REFERENCES "vedouci"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "vedouci_turnusy" ADD CONSTRAINT "vedouci_turnusy_turnusy_fkey" FOREIGN KEY ("organisation_id","turnus_id") REFERENCES "turnusy"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "oddil_vedouci" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "vedouci" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "vedouci_documents" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "vedouci_turnusy" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);