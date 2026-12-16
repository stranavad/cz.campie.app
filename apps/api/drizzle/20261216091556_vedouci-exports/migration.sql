CREATE TYPE "vedouci_export_status" AS ENUM('pending', 'ready', 'expired');--> statement-breakpoint
CREATE TABLE "vedouci_exports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"admin_id" uuid NOT NULL,
	"camp_id" uuid NOT NULL,
	"turnus_id" uuid,
	"include_birth_number" boolean DEFAULT false NOT NULL,
	"status" "vedouci_export_status" DEFAULT 'pending'::"vedouci_export_status" NOT NULL,
	"file_id" uuid,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vedouci_exports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "vedouci_exports_status_created_at_idx" ON "vedouci_exports" ("status","created_at");--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "vedouci_exports" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);