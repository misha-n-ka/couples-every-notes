\set ON_ERROR_STOP on

BEGIN;

INSERT INTO public."user" (id, name, email)
VALUES ('rls-a', 'A', 'rls-a@example.invalid'),
       ('rls-b', 'B', 'rls-b@example.invalid'),
       ('rls-c', 'C', 'rls-c@example.invalid');
INSERT INTO public.profile (id, auth_user_id)
VALUES ('10000000-0000-4000-8000-000000000001', 'rls-a'),
       ('10000000-0000-4000-8000-000000000002', 'rls-b'),
       ('10000000-0000-4000-8000-000000000003', 'rls-c');
INSERT INTO public.pair (id, owner_profile_id, partner_profile_id)
VALUES ('20000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002');

SET LOCAL ROLE couples_notes_rls;

DO $$
DECLARE
  author_id constant uuid := '10000000-0000-4000-8000-000000000001';
  pair_id constant uuid := '20000000-0000-4000-8000-000000000001';
  secret_id constant uuid := '30000000-0000-4000-8000-000000000001';
  shared_id constant uuid := '30000000-0000-4000-8000-000000000002';
BEGIN
  IF NOT row_security_active('public.note') THEN
    RAISE EXCEPTION 'RLS is inactive for %', current_user;
  END IF;
  RAISE NOTICE 'role=%, row_security_active=true', current_user;

  PERFORM set_config('couples.auth_user_id', 'rls-a', true);
  INSERT INTO public.note (id, author_profile_id, pair_id, operation_key,
                           title, description, visibility, is_secret, schedule)
  VALUES (secret_id, author_id, NULL, gen_random_uuid(),
          'Secret event', 'Fixture', 'private', true, '{"kind":"all-day","date":"2030-01-01"}'),
         (shared_id, author_id, pair_id, gen_random_uuid(),
          'Shared note', 'Fixture', 'shared', false, NULL);
  IF NOT EXISTS (SELECT FROM public.note WHERE id = secret_id) THEN
    RAISE EXCEPTION 'Author cannot read the secret note';
  END IF;
  RAISE NOTICE 'author: secret SELECT 1';

  PERFORM set_config('couples.auth_user_id', 'rls-b', true);
  IF EXISTS (SELECT FROM public.note WHERE id = secret_id) THEN
    RAISE EXCEPTION 'Partner read the secret note';
  END IF;
  UPDATE public.note SET title = 'Forbidden edit' WHERE id = secret_id;
  IF FOUND THEN RAISE EXCEPTION 'Partner updated the secret note'; END IF;
  DELETE FROM public.note WHERE id = secret_id;
  IF FOUND THEN RAISE EXCEPTION 'Partner deleted the secret note'; END IF;
  RAISE NOTICE 'partner: secret SELECT 0, UPDATE 0, DELETE 0';

  UPDATE public.note SET title = 'Edited by partner' WHERE id = shared_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Partner cannot edit the shared note'; END IF;
  RAISE NOTICE 'partner: shared UPDATE 1';

  BEGIN
    INSERT INTO public.note (author_profile_id, pair_id, operation_key,
                             title, description, visibility, is_secret)
    VALUES (author_id, pair_id, gen_random_uuid(),
            'Forged shared note', 'Fixture', 'shared', false);
    RAISE EXCEPTION 'Partner inserted a note as another author';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'partner: forged author INSERT rejected (SQLSTATE 42501)';
  END;

  PERFORM set_config('couples.auth_user_id', 'rls-c', true);
  IF EXISTS (SELECT FROM public.note WHERE id IN (secret_id, shared_id)) THEN
    RAISE EXCEPTION 'Outsider read a note';
  END IF;
  RAISE NOTICE 'outsider: secret and shared SELECT 0';

  PERFORM set_config('couples.auth_user_id', '', true);
  IF EXISTS (SELECT FROM public.note WHERE id IN (secret_id, shared_id)) THEN
    RAISE EXCEPTION 'Request without identity read a note';
  END IF;
  RAISE NOTICE 'without identity: SELECT 0';
END
$$;

ROLLBACK;
