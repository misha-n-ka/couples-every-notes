ALTER TABLE public.note
  ADD COLUMN revision integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE public.note
  ADD CONSTRAINT note_revision_nonnegative CHECK (revision >= 0);
--> statement-breakpoint
CREATE TABLE public.note_copy_origin (
  source_note_id uuid NOT NULL,
  source_revision integer NOT NULL,
  copy_note_id uuid NOT NULL,
  copy_revision integer NOT NULL,
  owner_profile_id uuid NOT NULL,
  CONSTRAINT note_copy_origin_revisions_nonnegative
    CHECK (source_revision >= 0 AND copy_revision >= 0),
  CONSTRAINT note_copy_origin_copy_note_id_unique UNIQUE (copy_note_id),
  CONSTRAINT note_copy_origin_source_owner_unique
    UNIQUE (source_note_id, owner_profile_id),
  CONSTRAINT note_copy_origin_copy_note_id_note_id_fk
    FOREIGN KEY (copy_note_id) REFERENCES public.note(id) ON DELETE CASCADE,
  CONSTRAINT note_copy_origin_owner_profile_id_profile_id_fk
    FOREIGN KEY (owner_profile_id) REFERENCES public.profile(id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE public.note_copy_origin ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT ON public.note_copy_origin TO couples_notes_rls;
--> statement-breakpoint
CREATE POLICY note_copy_origin_owner_read ON public.note_copy_origin
  FOR SELECT TO couples_notes_rls
  USING (
    EXISTS (
      SELECT 1 FROM public.profile AS owner
      WHERE owner.id = note_copy_origin.owner_profile_id
        AND owner.auth_user_id = nullif(current_setting('couples.auth_user_id', true), '')
    )
  );
--> statement-breakpoint
CREATE TABLE public.pair_close_notification (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  reserved_until timestamp with time zone,
  CONSTRAINT pair_close_notification_user_id_user_id_fk
    FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX pair_close_notification_user_id_created_at_idx
  ON public.pair_close_notification(user_id, created_at);
--> statement-breakpoint
GRANT UPDATE (revision) ON public.note TO couples_notes_rls;
