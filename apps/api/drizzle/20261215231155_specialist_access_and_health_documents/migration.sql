CREATE TYPE "permission_area" AS ENUM('registrations', 'campSettings', 'health', 'oddily', 'vedouci');--> statement-breakpoint
ALTER TABLE "document_types" ADD COLUMN "health" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "support_grants" ADD COLUMN "areas" "permission_area"[] DEFAULT ARRAY['registrations','campSettings','oddily','vedouci']::"permission_area"[] NOT NULL;--> statement-breakpoint
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_health_requirement" CHECK ("kind" = 'requirement' OR NOT "health");--> statement-breakpoint
ALTER TABLE "support_grants" ADD CONSTRAINT "support_grants_areas_non_empty" CHECK (cardinality("areas") > 0);