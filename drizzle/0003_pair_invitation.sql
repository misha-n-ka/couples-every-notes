-- The former email flow could leave a space with no second participant.
-- Keep its notes with their authors, never expose them to a future partner.
LOCK TABLE "pair", "pair_invitation", "note" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
DELETE FROM "pair_invitation";
--> statement-breakpoint
UPDATE "note" SET "visibility" = 'private', "pair_id" = NULL
WHERE "pair_id" IN (SELECT "id" FROM "pair" WHERE "partner_profile_id" IS NULL);
--> statement-breakpoint
DELETE FROM "pair" WHERE "partner_profile_id" IS NULL;
--> statement-breakpoint
CREATE TABLE "pair_member" (
	"profile_id" uuid PRIMARY KEY NOT NULL,
	"pair_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pair" DROP CONSTRAINT "pair_singleton_unique";--> statement-breakpoint
ALTER TABLE "pair" DROP CONSTRAINT "pair_singleton_check";--> statement-breakpoint
ALTER TABLE "pair_invitation" DROP CONSTRAINT "pair_invitation_pair_id_pair_id_fk";
--> statement-breakpoint
ALTER TABLE "pair_invitation" DROP COLUMN "pair_id";--> statement-breakpoint
ALTER TABLE "pair" ALTER COLUMN "partner_profile_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "pair_invitation" ADD COLUMN "inviter_profile_id" uuid PRIMARY KEY NOT NULL;--> statement-breakpoint
ALTER TABLE "pair_member" ADD CONSTRAINT "pair_member_profile_id_profile_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pair_member" ADD CONSTRAINT "pair_member_pair_id_pair_id_fk" FOREIGN KEY ("pair_id") REFERENCES "public"."pair"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pair_invitation" ADD CONSTRAINT "pair_invitation_inviter_profile_id_profile_id_fk" FOREIGN KEY ("inviter_profile_id") REFERENCES "public"."profile"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pair_invitation" DROP COLUMN "email";--> statement-breakpoint
ALTER TABLE "pair" DROP COLUMN "singleton";
--> statement-breakpoint
INSERT INTO "pair_member" ("profile_id", "pair_id")
SELECT "owner_profile_id", "id" FROM "pair"
UNION ALL
SELECT "partner_profile_id", "id" FROM "pair";
--> statement-breakpoint
-- A unique index on each seat alone would allow the same profile in both roles.
CREATE FUNCTION public.sync_pair_members() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.pair_member WHERE pair_id = OLD.id;
  END IF;
  INSERT INTO public.pair_member (profile_id, pair_id)
  VALUES (NEW.owner_profile_id, NEW.id), (NEW.partner_profile_id, NEW.id);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER pair_members_changed
AFTER INSERT OR UPDATE OF owner_profile_id, partner_profile_id ON public.pair
FOR EACH ROW EXECUTE FUNCTION public.sync_pair_members();
