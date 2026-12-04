CREATE TABLE "pair_invitation" (
	"pair_id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pair_invitation_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "pair" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"owner_profile_id" uuid NOT NULL,
	"partner_profile_id" uuid,
	CONSTRAINT "pair_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "pair_singleton_check" CHECK ("pair"."singleton"),
	CONSTRAINT "pair_distinct_profiles_check" CHECK ("pair"."owner_profile_id" <> "pair"."partner_profile_id")
);
--> statement-breakpoint
ALTER TABLE "note" DROP CONSTRAINT "note_private_visibility_check";--> statement-breakpoint
ALTER TABLE "note" ADD COLUMN "pair_id" uuid;--> statement-breakpoint
ALTER TABLE "note" ADD COLUMN "is_secret" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "note" ADD COLUMN "schedule" jsonb;--> statement-breakpoint
ALTER TABLE "pair_invitation" ADD CONSTRAINT "pair_invitation_pair_id_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."pair"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pair" ADD CONSTRAINT "pair_owner_profile_id_profile_id_fk" FOREIGN KEY ("owner_profile_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pair" ADD CONSTRAINT "pair_partner_profile_id_profile_id_fk" FOREIGN KEY ("partner_profile_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_pair_id_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."pair"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_pair_id_idx" ON "note" USING btree ("pair_id");--> statement-breakpoint
ALTER TABLE "note" ADD CONSTRAINT "note_visibility_check" CHECK (("note"."visibility" = 'private' AND "note"."pair_id" IS NULL) OR
          ("note"."visibility" IN ('partner', 'shared') AND "note"."pair_id" IS NOT NULL AND NOT "note"."is_secret"));