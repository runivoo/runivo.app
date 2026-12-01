-- Reports on PaceX replies. Google Play's AI-generated content policy requires a
-- way to report offensive AI output without leaving the app. A reply may exist
-- only on the phone (live replies are not all stored), so the report carries the
-- reply's text rather than a row id.
--
-- Server only, like content_reports: no client policies; written by
-- report_ai_reply(), read by the admin (service role).

CREATE TABLE IF NOT EXISTS public.ai_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content     text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 8000),
  reason      text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 300),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS ai_reports_open_idx ON public.ai_reports (created_at DESC) WHERE status = 'open';
ALTER TABLE public.ai_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_reports FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ai_reports TO service_role;
COMMENT ON TABLE public.ai_reports IS 'Reports on PaceX (AI) replies. Moderation input only: written by report_ai_reply(), read by the admin (service role).';

CREATE OR REPLACE FUNCTION public.report_ai_reply(p_content text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF char_length(trim(coalesce(p_content, ''))) NOT BETWEEN 1 AND 8000 THEN RAISE EXCEPTION 'bad_content'; END IF;
  IF char_length(trim(coalesce(p_reason, ''))) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'bad_reason'; END IF;
  -- Same cap as other reports: one person cannot flood the queue.
  IF (SELECT count(*) FROM public.ai_reports WHERE reporter_id = v_uid AND created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;
  INSERT INTO public.ai_reports (reporter_id, content, reason) VALUES (v_uid, trim(p_content), trim(p_reason));
END;
$$;
REVOKE ALL ON FUNCTION public.report_ai_reply(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_ai_reply(text, text) TO authenticated, service_role;
