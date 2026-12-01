-- Reports on PaceX replies (018_ai_reports): a signed-in runner can report a
-- reply; nobody can read the reports from the app; the daily cap holds.
\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok  %', what; END $$;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('test.uid', u::text, true), set_config('test.role', 'authenticated', true) $$;

SET LOCAL runivo.trusted_writer = 'on';
INSERT INTO auth.users (id, email) VALUES ('a1000000-0000-4000-8000-000000000001', 'air-runner@example.com') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (id, username) VALUES ('a1000000-0000-4000-8000-000000000001', 'air_runner')
ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username;

SELECT pg_temp.as_user('a1000000-0000-4000-8000-000000000001');
SELECT public.report_ai_reply('Run 40 km today with a fever.', 'harmful');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.ai_reports WHERE reporter_id = 'a1000000-0000-4000-8000-000000000001' AND status = 'open'), 'a runner can report a PaceX reply');

DO $$ BEGIN
  PERFORM public.report_ai_reply('   ', 'other');
  RAISE EXCEPTION 'FAILED: an empty reply was accepted';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'bad_content' THEN RAISE; END IF; RAISE NOTICE 'ok  an empty reply is refused';
END $$;

SELECT pg_temp.check(NOT has_table_privilege('authenticated', 'public.ai_reports', 'SELECT'), 'runners cannot read reports');
SELECT pg_temp.check(NOT has_function_privilege('anon', 'public.report_ai_reply(text, text)', 'EXECUTE'), 'visitors cannot report');

INSERT INTO public.ai_reports (reporter_id, content, reason)
  SELECT 'a1000000-0000-4000-8000-000000000001', 'x', 'other' FROM generate_series(1, 29);
DO $$ BEGIN
  PERFORM public.report_ai_reply('one too many', 'other');
  RAISE EXCEPTION 'FAILED: the daily cap was not enforced';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'rate_limited' THEN RAISE; END IF; RAISE NOTICE 'ok  30 reports a day at most';
END $$;
ROLLBACK;
