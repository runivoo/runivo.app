-- Health Connect (017_health_connect): Android's health store is a valid
-- connection and import source, alongside Apple Health and the watches.
\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok  %', what; END $$;
CREATE FUNCTION pg_temp.def(tbl regclass, name text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = tbl AND conname = name $$;

SELECT pg_temp.check(pg_temp.def('public.device_connections', 'device_connections_device_type_check') LIKE '%health_connect%', 'Health Connect is a device connection');
SELECT pg_temp.check(pg_temp.def('public.device_connections', 'device_connections_device_type_check') LIKE '%apple_health%', 'Apple Health still is');
SELECT pg_temp.check(pg_temp.def('public.runs', 'runs_import_source_check') LIKE '%health_connect%', 'a run can be imported from Health Connect');
SELECT pg_temp.check(pg_temp.def('public.runs', 'runs_import_source_check') LIKE '%polar%', 'the watch sources are kept');

SET LOCAL runivo.trusted_writer = 'on';
INSERT INTO auth.users (id, email) VALUES ('d1000000-0000-4000-8000-000000000001', 'hc-runner@example.com') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.device_connections (user_id, device_type, status) VALUES ('d1000000-0000-4000-8000-000000000001', 'health_connect', 'connected');
SELECT pg_temp.check(EXISTS (SELECT 1 FROM public.device_connections WHERE device_type = 'health_connect'), 'a runner can connect Health Connect');
DO $$ BEGIN
  INSERT INTO public.device_connections (user_id, device_type, status) VALUES ('d1000000-0000-4000-8000-000000000001', 'fitbit', 'connected');
  RAISE EXCEPTION 'FAILED: an unknown device type was accepted';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  unknown device types are still refused'; END $$;
ROLLBACK;
