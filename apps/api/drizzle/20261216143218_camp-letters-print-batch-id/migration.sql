ALTER TABLE "camp_letters" ADD COLUMN "print_batch_id" uuid;--> statement-breakpoint
CREATE INDEX "camp_letters_turnus_id_print_batch_id_idx" ON "camp_letters" ("turnus_id","print_batch_id");