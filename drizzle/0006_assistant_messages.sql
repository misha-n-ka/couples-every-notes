ALTER TABLE "user" ADD COLUMN "assistant_version" uuid DEFAULT gen_random_uuid() NOT NULL;
--> statement-breakpoint
CREATE TABLE "assistant_messages" (
  "id" bigserial PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL CONSTRAINT "assistant_messages_user_id_user_id_fk" REFERENCES "user"("id") ON DELETE CASCADE,
  "question" text NOT NULL,
  "result" jsonb NOT NULL,
  "context_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "assistant_messages_user_id_idx" ON "assistant_messages" ("user_id", "id");
