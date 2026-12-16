CREATE TABLE "organisation_usage_totals" (
	"organisation_id" uuid PRIMARY KEY,
	"active_modules" "camp_module"[] DEFAULT '{}'::"camp_module"[] NOT NULL,
	"stored_file_bytes" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organisation_usage_totals_stored_file_bytes" CHECK ("stored_file_bytes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "organisation_usage_turnusy" (
	"organisation_id" uuid,
	"camp_id" uuid NOT NULL,
	"camp_name" text NOT NULL,
	"camp_modules" "camp_module"[] DEFAULT '{}'::"camp_module"[] NOT NULL,
	"turnus_id" uuid,
	"turnus_name" text NOT NULL,
	"turnus_start_date" date NOT NULL,
	"turnus_end_date" date NOT NULL,
	"registered_participants" integer DEFAULT 0 NOT NULL,
	"cancelled_participants" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "organisation_usage_turnusy_pkey" PRIMARY KEY("organisation_id","turnus_id"),
	CONSTRAINT "organisation_usage_turnusy_participants" CHECK ("registered_participants" >= 0 AND "cancelled_participants" >= 0),
	CONSTRAINT "organisation_usage_turnusy_dates" CHECK ("turnus_end_date" >= "turnus_start_date")
);
--> statement-breakpoint
ALTER TABLE "organisation_usage_totals" ADD CONSTRAINT "organisation_usage_totals_organisation_id_organisations_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "organisation_usage_turnusy" ADD CONSTRAINT "organisation_usage_turnusy_organisations_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE;