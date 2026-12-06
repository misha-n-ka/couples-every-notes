CREATE TABLE "note_creation_rate" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_profile_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "note_creation_rate" ADD CONSTRAINT "note_creation_rate_author_profile_id_profile_id_fk" FOREIGN KEY ("author_profile_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_creation_rate_author_created_at_idx" ON "note_creation_rate" USING btree ("author_profile_id","created_at");