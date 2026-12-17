ALTER TABLE "webhook_deliveries" ADD COLUMN "registration_id" uuid;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD COLUMN "event_metadata" jsonb;--> statement-breakpoint
CREATE INDEX "webhook_deliveries_registration_idx" ON "webhook_deliveries" ("organisation_id","registration_id");