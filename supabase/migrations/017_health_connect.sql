-- Health Connect (Android). The phone's health store is Apple Health on iOS and
-- Health Connect on Android; the runner's consent to save runs there is a
-- device_connections row, and a run imported from it is tagged with its source.
-- Both checks only allowed 'apple_health'.

ALTER TABLE public.device_connections DROP CONSTRAINT IF EXISTS device_connections_device_type_check;
ALTER TABLE public.device_connections ADD CONSTRAINT device_connections_device_type_check
  CHECK (device_type = ANY (ARRAY['apple_health', 'health_connect', 'garmin', 'coros', 'polar']));

ALTER TABLE public.runs DROP CONSTRAINT IF EXISTS runs_import_source_check;
ALTER TABLE public.runs ADD CONSTRAINT runs_import_source_check
  CHECK (import_source = ANY (ARRAY['apple_health', 'health_connect', 'garmin', 'coros', 'polar']));
