CREATE TYPE "webhook_delivery_status" AS ENUM('pending', 'retrying', 'delivered', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "webhook_payload_level" AS ENUM('minimal', 'standard', 'full');--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"webhook_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_source" text,
	"camp_id" uuid,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"payload_level" "webhook_payload_level" NOT NULL,
	"included_download_urls" boolean NOT NULL,
	"status" "webhook_delivery_status" DEFAULT 'pending'::"webhook_delivery_status" NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"http_status" integer,
	"latency_ms" integer,
	"error_code" text,
	"response_snippet" text,
	"next_retry_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "webhook_deliveries_snippet_length" CHECK ("response_snippet" IS NULL OR char_length("response_snippet") <= 1024)
);
--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"organisation_id" uuid NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"camp_ids" uuid[],
	"events" text[] NOT NULL,
	"payload_level" "webhook_payload_level" DEFAULT 'standard'::"webhook_payload_level" NOT NULL,
	"include_download_urls" boolean DEFAULT false NOT NULL,
	"secret_prefix" text NOT NULL,
	"secret_encrypted" bytea NOT NULL,
	"previous_secret_encrypted" bytea,
	"previous_secret_expires_at" timestamp with time zone,
	"custom_headers_encrypted" bytea,
	"custom_header_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"auto_paused_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"created_by_admin_id" uuid,
	CONSTRAINT "webhooks_organisation_id_id_key" UNIQUE("organisation_id","id"),
	CONSTRAINT "webhooks_name_length" CHECK (char_length("name") BETWEEN 1 AND 100),
	CONSTRAINT "webhooks_events_non_empty" CHECK (cardinality("events") > 0),
	CONSTRAINT "webhooks_consecutive_failures_non_negative" CHECK ("consecutive_failures" >= 0)
);
--> statement-breakpoint
ALTER TABLE "webhooks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "support_grants" ADD COLUMN "allow_webhooks" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "webhook_deliveries_webhook_created_idx" ON "webhook_deliveries" ("organisation_id","webhook_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "webhook_deliveries_target_idx" ON "webhook_deliveries" ("organisation_id","target_type","target_id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_created_at_idx" ON "webhook_deliveries" ("created_at");--> statement-breakpoint
CREATE INDEX "webhooks_organisation_id_idx" ON "webhooks" ("organisation_id");--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhooks_fkey" FOREIGN KEY ("organisation_id","webhook_id") REFERENCES "webhooks"("organisation_id","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_organisation_id_organisations_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_created_by_admin_id_admins_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "support_grants" DROP CONSTRAINT "support_grants_areas_non_empty", ADD CONSTRAINT "support_grants_areas_non_empty" CHECK (cardinality("areas") > 0 OR "allow_webhooks" = true);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "webhook_deliveries" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "organisation_isolation" ON "webhooks" AS PERMISSIVE FOR ALL TO "campie_app" USING (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid) WITH CHECK (organisation_id = nullif(current_setting('app.organisation_id', true), '')::uuid);