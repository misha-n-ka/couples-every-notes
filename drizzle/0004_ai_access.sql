CREATE TABLE "ai_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"private_notes" boolean DEFAULT false NOT NULL,
	"private_events" boolean DEFAULT false NOT NULL,
	"shared_notes" boolean DEFAULT false NOT NULL,
	"shared_events" boolean DEFAULT false NOT NULL,
	"window_started_at" timestamp with time zone,
	"request_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "note" ADD COLUMN "ai_allowed" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
GRANT UPDATE (ai_allowed) ON public.note TO couples_notes_rls;
