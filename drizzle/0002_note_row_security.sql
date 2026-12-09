CREATE ROLE couples_notes_rls NOLOGIN NOINHERIT NOBYPASSRLS;
--> statement-breakpoint
GRANT couples_notes_rls TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO couples_notes_rls;
--> statement-breakpoint
GRANT SELECT ON public.profile, public.pair TO couples_notes_rls;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.note, public.note_creation_rate TO couples_notes_rls;
--> statement-breakpoint
GRANT UPDATE (title, description, link, schedule, is_secret) ON public.note TO couples_notes_rls;
--> statement-breakpoint
ALTER TABLE public.note ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY note_access ON public.note
  FOR ALL TO couples_notes_rls
  USING (
    EXISTS (
      SELECT 1
      FROM public.profile AS actor
      LEFT JOIN public.pair AS space ON space.id = note.pair_id
      WHERE actor.auth_user_id = nullif(current_setting('couples.auth_user_id', true), '')
        AND (
          (note.visibility = 'private' AND note.author_profile_id = actor.id)
          OR (
            note.visibility = 'shared' AND NOT note.is_secret
            AND actor.id IN (space.owner_profile_id, space.partner_profile_id)
            AND note.author_profile_id IN (space.owner_profile_id, space.partner_profile_id)
          )
        )
    )
  );
--> statement-breakpoint
CREATE POLICY note_insert_as_author ON public.note
  AS RESTRICTIVE FOR INSERT TO couples_notes_rls
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profile AS actor
      WHERE actor.auth_user_id = nullif(current_setting('couples.auth_user_id', true), '')
        AND actor.id = note.author_profile_id
    )
  );
