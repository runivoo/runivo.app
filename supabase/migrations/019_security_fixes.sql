-- ========================================================================
-- 019_security_fixes
-- ========================================================================
-- Fixes found in the full feature audit (docs/APP_FEATURES.md, section 34):
--   1. Static reward codes were readable by any signed-in caller.
--   2. The user-media bucket could be listed by anyone.
--   3. Likes, club rosters, lobbies and events were readable without signing in.
--   4. get_club_territory worked for non-members.
--   5. Anyone could host a "territory-war" event (double PACE) with any radius.
--   6. runs.activity_type had no constraint and unknown types had no speed check.
--   7. The streak-risk push could never fire east of about UTC+4.
--   8. The friend-zone alert ignored private places and "hide my zones".
--   9. Follow requests, club join decisions and challenge titles were unfiltered,
--      undeduped or silent.
--  10. Chat, lobbies and likes had no size or rate limits; post owners could not
--      remove comments on their own posts.
--  11. Live positions and safety-link positions were never purged.
--  12. The partner monthly fee counted held and rejected redemptions.
-- Needs only the files before it.

SET check_function_bodies = false;
SET client_min_messages = warning;
SET search_path = public, extensions;


-- ── 1. Static reward codes are server-only ────────────────────────────
-- A column grant, so `select static_code` fails for clients while every other
-- column keeps working. redeem_reward, store_catalog and get_my_rewards are
-- SECURITY DEFINER and read it themselves. Studio uses the service role.
-- New columns on this table need their own GRANT SELECT (column) to clients.

REVOKE SELECT ON public.pace_store_rewards FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, brand, title, description, pace_cost, tier, brand_color, brand_initial, value_label,
              category, status, sort_order, expires_at, created_at, updated_at, stock, partner_id,
              plus_only, min_rank, countries, cities, starts_at, code_mode, how_to_use, image_url)
  ON public.pace_store_rewards TO authenticated;


-- ── 2. user-media is no longer listable ───────────────────────────────
-- The bucket stays public (gear photos are shown by URL), but only the owner can
-- list or read through the storage API.

DROP POLICY IF EXISTS "user-media: public read" ON storage.objects;
CREATE POLICY "user-media: owner read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'user-media' AND (storage.foldername(name))[1] = (auth.uid())::text);


-- ── 3. Social tables need a sign-in ───────────────────────────────────

-- Who is in a club. Definer helpers, so a policy on club_members can ask about
-- club_members without recursing.
CREATE OR REPLACE FUNCTION public.i_am_club_member(p_club uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.club_members m WHERE m.club_id = p_club AND m.user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.i_am_club_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.i_am_club_member(uuid) TO authenticated, service_role;

-- A roster is visible for an open club, or to the club's own members.
CREATE OR REPLACE FUNCTION public.can_see_club_roster(p_club uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = p_club AND c.join_policy = 'open')
    OR public.i_am_club_member(p_club));
$$;
REVOKE ALL ON FUNCTION public.can_see_club_roster(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_club_roster(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "clubs: anyone can read" ON public.clubs;
CREATE POLICY "clubs: signed in can read" ON public.clubs FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "club_members: anyone can read" ON public.club_members;
CREATE POLICY "club_members: roster of open clubs and own clubs" ON public.club_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_see_club_roster(club_id));

DROP POLICY IF EXISTS "lobbies: anyone can read" ON public.lobbies;
CREATE POLICY "lobbies: creator or club members" ON public.lobbies FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR (club_id IS NOT NULL AND public.i_am_club_member(club_id)));

-- A lobby belongs to a club. Unlimited club-less lobbies with public names were
-- only a way to store text.
DROP POLICY IF EXISTS "lobbies: authenticated can create" ON public.lobbies;
CREATE POLICY "lobbies: members can create for their club" ON public.lobbies FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by AND club_id IS NOT NULL AND public.i_am_club_member(club_id));

DROP POLICY IF EXISTS "events: anyone can read" ON public.events;
CREATE POLICY "events: signed in can read" ON public.events FOR SELECT TO authenticated USING (true);

-- Likes follow the post: you see who liked what you can see.
DROP POLICY IF EXISTS "feed_post_likes: anyone can read" ON public.feed_post_likes;
CREATE POLICY "feed_post_likes: readers of the post" ON public.feed_post_likes FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.feed_posts p WHERE p.id = feed_post_likes.post_id));

-- The legacy chat table is not used by any client; stop it taking unfiltered text.
REVOKE INSERT, UPDATE ON public.club_messages FROM PUBLIC, anon, authenticated;


-- ── 4. get_club_territory is for members ──────────────────────────────

CREATE OR REPLACE FUNCTION public.get_club_territory(p_club_id uuid)
  RETURNS TABLE(id uuid, owner_id uuid, owner_name text, polygon_coords jsonb, area_m2 double precision, freshness smallint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT t.id, t.owner_id, p.username,
         CASE WHEN public.zone_visible_to(auth.uid(), t.owner_id, t.near_private_place) THEN t.polygon_coords END,
         t.area_m2, t.freshness
    FROM public.territory_polygons t
    JOIN public.club_members m ON m.user_id = t.owner_id AND m.club_id = p_club_id
    JOIN public.profiles p ON p.id = t.owner_id
   WHERE public.i_am_club_member(p_club_id)
   LIMIT 2000;
$$;


-- ── 5. Events: hosting rules ──────────────────────────────────────────
-- A hosted event cannot be a territory war (those are made by create_territory_event,
-- which checks the club role), cannot claim a club the host does not moderate, and
-- cannot set its own counters or bonuses.

DROP POLICY IF EXISTS "events: premium can create" ON public.events;
CREATE POLICY "events: premium can create" ON public.events FOR INSERT TO authenticated
  WITH CHECK (
    (EXISTS (SELECT 1 FROM public.profiles
              WHERE profiles.id = auth.uid()
                AND public.effective_tier(profiles.subscription_tier) = ANY (ARRAY['premium'::text, 'admin'::text])))
    AND (
      (source = 'hosted'
        AND event_type <> 'territory-war'
        AND participant_count = 0
        AND pace_bonus = 0
        AND xp_multiplier = 1.0
        AND (club_id IS NULL OR public.is_club_moderator(club_id, auth.uid())))
      OR EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.subscription_tier = 'admin')
    ));

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_time_order;
ALTER TABLE public.events ADD CONSTRAINT events_time_order CHECK (ends_at > starts_at) NOT VALID;


-- ── 6. Activity types ─────────────────────────────────────────────────
-- Known ids only (the app's ActivityType list plus treadmill). NOT VALID so
-- existing rows are not re-checked; every new row is.

ALTER TABLE public.runs DROP CONSTRAINT IF EXISTS runs_activity_type_known;
ALTER TABLE public.runs ADD CONSTRAINT runs_activity_type_known CHECK (activity_type IN (
  'run', 'jog', 'sprint', 'walk', 'hike', 'trail_run', 'trail', 'cycle', 'interval', 'tempo', 'fartlek', 'race',
  'cross_country', 'stair_climb', 'hiit', 'strength', 'swim', 'wheelchair', 'ski', 'long_run', 'stroller', 'treadmill'
)) NOT VALID;

-- Same function as 004, with one change: a type that is neither on foot nor a
-- ride (swim, ski, hiit, ...) now gets the ride ceiling instead of no check.
CREATE OR REPLACE FUNCTION public.validate_run_distance() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE
  point_count      int := 0;
  max_plausible_m  numeric;
  polyline_m       numeric;
  v_type           text := COALESCE(NEW.activity_type, 'run');
  v_foot           boolean := v_type IN ('run', 'trail_run', 'trail', 'walk', 'hike', 'stroller', 'wheelchair', 'treadmill');
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.distance_m IS NULL OR NEW.distance_m < 0 THEN
    RAISE EXCEPTION 'runs.distance_m must be a non-negative number';
  END IF;

  IF NEW.duration_sec IS NULL OR NEW.duration_sec < 0 THEN
    RAISE EXCEPTION 'runs.duration_sec must be a non-negative number';
  END IF;

  -- Rides, and every other type that is not on foot, get 22 m/s (the engine's
  -- MAX_RIDE_SEGMENT_SPEED_MS) plus 10% headroom.
  IF NOT v_foot THEN
    max_plausible_m := NEW.duration_sec * 22 * 1.1;
    IF NEW.distance_m > max_plausible_m THEN
      RAISE EXCEPTION
        'runs.distance_m % implausible for a % of duration_sec % (max %m at 22 m/s)',
        NEW.distance_m, v_type, NEW.duration_sec, round(max_plausible_m);
    END IF;
  END IF;

  -- Self-propelled (ENGINE.TERRITORY_ACTIVITIES plus treadmill).
  IF v_foot THEN
    max_plausible_m := NEW.duration_sec * (CASE WHEN v_type = 'wheelchair' THEN 9 WHEN v_type = 'treadmill' THEN 6.5 ELSE 5.5 END) * 1.1;
    IF NEW.distance_m > max_plausible_m THEN
      RAISE EXCEPTION
        'runs.distance_m % implausible for duration_sec % (max %m at 5.5 m/s)',
        NEW.distance_m, NEW.duration_sec, round(max_plausible_m);
    END IF;

    IF NEW.started_at IS NOT NULL AND NEW.finished_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.runs r
      WHERE r.user_id = NEW.user_id
        AND r.id <> NEW.id
        AND COALESCE(r.activity_type, 'run') IN ('run', 'trail_run', 'trail', 'walk', 'hike', 'stroller', 'wheelchair', 'treadmill')
        AND r.started_at < NEW.finished_at
        AND r.finished_at > NEW.started_at
    ) THEN
      RAISE EXCEPTION
        'runs: started_at/finished_at overlaps another run already recorded for this user';
    END IF;
  END IF;

  IF jsonb_typeof(NEW.gps_points) = 'array' THEN
    point_count := jsonb_array_length(NEW.gps_points);
  END IF;

  -- Treadmill runs carry no trace; they never claim zones or earn PACE.
  IF v_type = 'treadmill' THEN
    RETURN NEW;
  END IF;

  IF NEW.distance_m > 1000 AND point_count < 10 THEN
    RAISE EXCEPTION
      'runs.distance_m % requires a GPS trace (got % points)',
      NEW.distance_m, point_count;
  END IF;

  IF NEW.distance_m > 1000 AND point_count >= 10 THEN
    polyline_m := public.gps_polyline_length_m(NEW.gps_points);
    IF polyline_m > 0 AND NEW.distance_m > polyline_m * 2.5 THEN
      RAISE EXCEPTION
        'runs.distance_m % implausible for a %m GPS trace (% points)',
        NEW.distance_m, round(polyline_m), point_count;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


-- ── 7. Streak-risk push works in every timezone ───────────────────────
-- Before: UTC hour 17-21 AND local hour 9-21, which never overlap east of UTC+4.
-- Now: the runner's own evening (local 17-21). "Yesterday" is judged on the
-- earlier of the local and UTC dates, because last_run_date is a UTC date.

CREATE OR REPLACE FUNCTION public.send_streak_risk(p_now timestamp with time zone DEFAULT now()) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r record; v_sent int := 0;
  v_utc date := (p_now AT TIME ZONE 'UTC')::date;
BEGIN
  FOR r IN
    SELECT p.id, p.streak_days,
           (local_time(p.timezone, p_now))::date AS local_day,
           extract(hour FROM local_time(p.timezone, p_now))::int AS local_hour
      FROM profiles p
     WHERE p.notifications_enabled AND p.run_reminders_enabled
       AND p.streak_days >= 3
       AND extract(hour FROM local_time(p.timezone, p_now)) BETWEEN 17 AND 21
       AND p.last_run_date = LEAST((local_time(p.timezone, p_now))::date, v_utc) - 1
  LOOP
    IF queue_notification(
         r.id, 'streak_risk',
         'Your ' || r.streak_days || '-day streak ends in ' || (24 - r.local_hour) || ' hours',
         'Any run keeps it alive. Even a short one counts.',
         '/run',
         'streak_risk:' || to_char(r.local_day, 'YYYY-MM-DD'),
         false, p_now) THEN
      v_sent := v_sent + 1;
    END IF;
  END LOOP;
  RETURN v_sent;
END;
$$;


-- ── 8. Friend-zone alert respects privacy ─────────────────────────────

CREATE OR REPLACE FUNCTION public.notify_friend_zone_nearby() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  r record;
  v_name text;
  v_hidden boolean;
BEGIN
  IF NEW.geom IS NULL OR NEW.near_private_place THEN RETURN NEW; END IF;
  SELECT username, hide_zones_from_map INTO v_name, v_hidden FROM profiles WHERE id = NEW.owner_id;
  IF COALESCE(v_hidden, false) THEN RETURN NEW; END IF;
  FOR r IN
    SELECT DISTINCT f.follower_id AS uid
      FROM followers f
      JOIN profiles fp ON fp.id = f.follower_id AND fp.friend_zone_alerts
     WHERE f.following_id = NEW.owner_id
       AND NOT is_blocked_between(f.follower_id, NEW.owner_id)
       AND EXISTS (SELECT 1 FROM territory_polygons t
                    WHERE t.owner_id = f.follower_id
                      AND ST_DWithin(t.geom::geography, NEW.geom::geography, 300))
  LOOP
    PERFORM queue_notification(
      r.uid, 'territory_claimed',
      v_name || ' just claimed a zone next to yours',
      'Go and see what they took, or claim the ground around it first.',
      '/map', 'friend_zone:' || NEW.owner_id || ':' || to_char(now(), 'YYYY-MM-DD'), false);
  END LOOP;
  RETURN NEW;
END;
$$;


-- ── 9. Follow requests, club decisions, challenge titles ──────────────

-- Same function as 014; the request notification now has a dedupe key, so
-- withdraw-and-request cycling cannot push the same person again the same day.
CREATE OR REPLACE FUNCTION public.set_follow(p_target uuid, p_follow boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_me   uuid := auth.uid();
  v_vis  text;
  v_name text;
  v_new  boolean;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  IF p_target IS NULL OR p_target = v_me THEN RAISE EXCEPTION 'cannot follow yourself' USING ERRCODE = '22023'; END IF;

  IF NOT COALESCE(p_follow, false) THEN
    DELETE FROM public.followers WHERE follower_id = v_me AND following_id = p_target;
    DELETE FROM public.follow_requests WHERE follower_id = v_me AND following_id = p_target;
    RETURN 'none';
  END IF;

  IF EXISTS (SELECT 1 FROM public.followers WHERE follower_id = v_me AND following_id = p_target) THEN
    RETURN 'following';
  END IF;
  IF public.is_blocked_between(v_me, p_target) THEN RAISE EXCEPTION 'blocked' USING ERRCODE = '42501'; END IF;

  SELECT profile_visibility INTO v_vis FROM public.profiles WHERE id = p_target;
  IF NOT FOUND THEN RAISE EXCEPTION 'not found' USING ERRCODE = '22023'; END IF;

  IF v_vis = 'private' THEN
    DELETE FROM public.follow_requests WHERE follower_id = v_me AND following_id = p_target;
    RETURN 'none';
  END IF;

  IF v_vis = 'public' THEN
    INSERT INTO public.followers (follower_id, following_id) VALUES (v_me, p_target) ON CONFLICT DO NOTHING;
    DELETE FROM public.follow_requests WHERE follower_id = v_me AND following_id = p_target;
    RETURN 'following';
  END IF;

  INSERT INTO public.follow_requests (follower_id, following_id) VALUES (v_me, p_target)
  ON CONFLICT DO NOTHING
  RETURNING true INTO v_new;
  IF v_new THEN
    SELECT username INTO v_name FROM public.profiles WHERE id = v_me;
    INSERT INTO public.notifications (user_id, type, title, body, action_url, dedupe_key)
    VALUES (p_target, 'follow', COALESCE(v_name, 'A runner') || ' asked to follow you',
            'Tap to accept or decline.', '/profile/' || v_me::text,
            'follow_request:' || v_me::text || ':' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'))
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  END IF;
  RETURN 'requested';
END;
$$;

-- The requester is told when a club accepts or declines them.
CREATE OR REPLACE FUNCTION public.notify_club_request_decision() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_club text;
BEGIN
  IF OLD.status = 'pending' AND NEW.status IN ('accepted', 'rejected') THEN
    SELECT name INTO v_club FROM public.clubs WHERE id = NEW.club_id;
    IF v_club IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, type, title, body, action_url, dedupe_key)
      VALUES (NEW.user_id, 'club_join',
              CASE WHEN NEW.status = 'accepted' THEN 'You''re in: ' || v_club ELSE v_club || ' didn''t approve your request' END,
              CASE WHEN NEW.status = 'accepted' THEN 'Say hello in the club chat.' ELSE 'You can look for another club.' END,
              CASE WHEN NEW.status = 'accepted' THEN '/club/' || NEW.club_id::text ELSE '/clubs' END,
              'club_request:' || NEW.id::text || ':' || NEW.status)
      ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_club_request_decision() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_notify_club_request_decision ON public.club_join_requests;
CREATE TRIGGER trg_notify_club_request_decision AFTER UPDATE OF status ON public.club_join_requests
  FOR EACH ROW EXECUTE FUNCTION public.notify_club_request_decision();

-- Challenge titles appear in other people's push text, so they get the word filter.
DROP TRIGGER IF EXISTS trg_filter_challenges ON public.group_challenges;
CREATE TRIGGER trg_filter_challenges BEFORE INSERT OR UPDATE OF title ON public.group_challenges
  FOR EACH ROW EXECUTE FUNCTION public.reject_blocked_text('title');


-- ── 10. Limits and moderation ─────────────────────────────────────────

ALTER TABLE public.lobby_messages DROP CONSTRAINT IF EXISTS lobby_messages_content_length;
ALTER TABLE public.lobby_messages ADD CONSTRAINT lobby_messages_content_length
  CHECK (char_length(content) BETWEEN 1 AND 500) NOT VALID;

DROP TRIGGER IF EXISTS a_rate_limit ON public.lobby_messages;
CREATE TRIGGER a_rate_limit BEFORE INSERT ON public.lobby_messages
  FOR EACH ROW EXECUTE FUNCTION public.limit_user_writes('180');

DROP TRIGGER IF EXISTS a_rate_limit ON public.feed_post_likes;
CREATE TRIGGER a_rate_limit BEFORE INSERT ON public.feed_post_likes
  FOR EACH ROW EXECUTE FUNCTION public.limit_user_writes('240');

-- The owner of a post can remove comments written on it (the author already can).
DROP POLICY IF EXISTS comments_post_owner_delete ON public.feed_post_comments;
CREATE POLICY comments_post_owner_delete ON public.feed_post_comments FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.feed_posts p WHERE p.id = feed_post_comments.post_id AND p.user_id = auth.uid()));


-- ── 11. Housekeeping: stale positions and the rate log ────────────────

CREATE OR REPLACE FUNCTION public.purge_stale_data() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- A live position is useful for seconds; clearLivePosition only ages it.
  DELETE FROM public.live_run_positions WHERE updated_at < now() - interval '2 hours';
  -- A safety link keeps no location once it has ended or expired.
  UPDATE public.safety_shares
     SET lat = NULL, lng = NULL, position_at = NULL
   WHERE (lat IS NOT NULL OR lng IS NOT NULL)
     AND (expires_at < now() - interval '1 hour' OR ended_at < now() - interval '1 hour');
  DELETE FROM public.rate_events WHERE at < now() - interval '2 days';
END;
$$;
REVOKE ALL ON FUNCTION public.purge_stale_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_stale_data() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('purge-stale-data', '*/30 * * * *', $cmd$SELECT public.purge_stale_data()$cmd$);
  ELSE
    RAISE WARNING 'pg_cron is not enabled: stale live positions and safety-link locations will not be purged.';
  END IF;
END $$;


-- ── 12. Partner fee counts only redemptions that were not held or rejected ──

CREATE OR REPLACE FUNCTION public.partner_monthly_report(p_partner_id uuid, p_month date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  pt partners%ROWTYPE;
  v_from timestamptz := date_trunc('month', p_month)::timestamptz;
  v_to   timestamptz := (date_trunc('month', p_month) + interval '1 month')::timestamptz;
  v_redemptions int;
  v_views int;
  v_billable boolean;
  v_billable_count int;
BEGIN
  SELECT * INTO pt FROM partners WHERE id = p_partner_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT count(*) FILTER (WHERE event = 'redeem'), count(*) FILTER (WHERE event = 'view')
    INTO v_redemptions, v_views
    FROM reward_events
   WHERE partner_id = p_partner_id AND created_at >= v_from AND created_at < v_to;

  -- Redemptions that were cleared or approved. Held and rejected ones are not billed.
  SELECT COALESCE(b.billable, 0) INTO v_billable_count FROM public.billable_redemptions(p_partner_id, p_month) b;

  v_billable := pt.billing_model = 'cost_per_redemption'
                AND (pt.billing_starts_on IS NULL OR date_trunc('month', pt.billing_starts_on) <= date_trunc('month', p_month));

  RETURN jsonb_build_object(
    'partner',       jsonb_build_object('id', pt.id, 'name', pt.name, 'billing_model', pt.billing_model,
                                        'fee_per_redemption', pt.fee_per_redemption, 'fee_currency', pt.fee_currency),
    'month',         to_char(v_from AT TIME ZONE 'UTC', 'YYYY-MM'),
    'totals',        jsonb_build_object('views', v_views, 'redemptions', v_redemptions, 'billable_redemptions', v_billable_count,
                                        'redemption_rate', CASE WHEN v_views > 0 THEN round(v_redemptions::numeric / v_views, 4) ELSE NULL END),
    'fee_owed',      CASE WHEN v_billable THEN round(v_billable_count * pt.fee_per_redemption, 2) ELSE 0 END,
    'rewards', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'reward_id', r.id, 'title', r.title, 'pace_cost', r.pace_cost,
               'views', x.views, 'redemptions', x.redemptions,
               'redemption_rate', CASE WHEN x.views > 0 THEN round(x.redemptions::numeric / x.views, 4) ELSE NULL END,
               'codes_left', (SELECT count(*) FROM reward_codes c WHERE c.reward_id = r.id AND c.assigned_to IS NULL))
             ORDER BY x.redemptions DESC, r.title)
        FROM pace_store_rewards r
        CROSS JOIN LATERAL (
          SELECT count(*) FILTER (WHERE e.event = 'view')   AS views,
                 count(*) FILTER (WHERE e.event = 'redeem') AS redemptions
            FROM reward_events e
           WHERE e.reward_id = r.id AND e.created_at >= v_from AND e.created_at < v_to) x
       WHERE r.partner_id = p_partner_id), '[]'::jsonb),
    'by_city', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('city', city, 'views', v, 'redemptions', rd) ORDER BY rd DESC, city)
        FROM (SELECT COALESCE(city, 'Other') AS city,
                     count(*) FILTER (WHERE event = 'view') AS v,
                     count(*) FILTER (WHERE event = 'redeem') AS rd
                FROM reward_events
               WHERE partner_id = p_partner_id AND created_at >= v_from AND created_at < v_to
               GROUP BY 1) s), '[]'::jsonb),
    'by_rank', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('rank', rank, 'views', v, 'redemptions', rd) ORDER BY rank_index(rank))
        FROM (SELECT COALESCE(rank, 'pacer') AS rank,
                     count(*) FILTER (WHERE event = 'view') AS v,
                     count(*) FILTER (WHERE event = 'redeem') AS rd
                FROM reward_events
               WHERE partner_id = p_partner_id AND created_at >= v_from AND created_at < v_to
               GROUP BY 1) s), '[]'::jsonb)
  );
END;
$$;


-- ── Privileges (the replaced functions keep the access they had) ──────

REVOKE ALL ON FUNCTION public.get_club_territory(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_club_territory(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.send_streak_risk(timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_streak_risk(timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION public.notify_friend_zone_nearby() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.set_follow(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_follow(uuid, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.partner_monthly_report(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.partner_monthly_report(uuid, date) TO service_role;


-- ── 13. Two missions that could never be claimed ──────────────────────
-- "New Route" (1.5 km) and "Chart New Ground" (2 zones) have rewards but no completion
-- rule, so the app showed them as done and the server refused every claim. Same function
-- as 006 with those two titles added.

CREATE OR REPLACE FUNCTION public.mission_completed_today(p_user_id uuid, p_title text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today       date := (now() AT TIME ZONE 'UTC')::date;
  v_distance_m  numeric;
  v_territories int;
  v_streak_days int;
BEGIN
  SELECT COALESCE(SUM(verified_distance_m), 0) INTO v_distance_m
    FROM public.runs
    WHERE user_id = p_user_id AND (started_at AT TIME ZONE 'UTC')::date = v_today
      AND NOT excluded
      AND integrity_status IN ('ok', 'cleared');

  SELECT COUNT(*) INTO v_territories
    FROM public.territory_polygons
    WHERE owner_id = p_user_id AND (claimed_at AT TIME ZONE 'UTC')::date = v_today;

  v_streak_days := public.nutrition_streak_days(p_user_id);

  RETURN CASE p_title
    WHEN 'Morning Miles'     THEN v_distance_m  >= 1000
    WHEN 'Calorie Crusher'   THEN v_distance_m  >= 2000
    WHEN 'Steady State'      THEN v_distance_m  >= 1500
    WHEN 'New Route'         THEN v_distance_m  >= 1500
    WHEN 'Push Further'      THEN v_distance_m  >= 3000
    WHEN 'Fat Burn Zone'     THEN v_distance_m  >= 4000
    WHEN 'Endurance Test'    THEN v_distance_m  >= 5000
    WHEN 'Long Haul'         THEN v_distance_m  >= 8000
    WHEN 'Land Grab'         THEN v_territories >= 1
    WHEN 'Chart New Ground'  THEN v_territories >= 2
    WHEN 'Territorial'       THEN v_territories >= 3
    WHEN 'Empire Builder'    THEN v_territories >= 5
    WHEN 'Fuel Right'        THEN v_streak_days >= 5
    ELSE false -- capture_enemy / speed_run / defend_zone / steal_rival / unknown titles: no server signal yet
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.mission_completed_today(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mission_completed_today(uuid, text) TO service_role;


-- ── 14. Deciding a held redemption tells the runner ───────────────────
-- Same function as 007, plus a notification: "your code is ready" or "your PACE is back".
-- (Held redemptions used to sit as "Being checked" with no word at the end.)

CREATE OR REPLACE FUNCTION public.review_redemption(p_redemption_id uuid, p_approve boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE red public.pace_redemptions%ROWTYPE; r public.pace_store_rewards%ROWTYPE; v_code text;
BEGIN
  SELECT * INTO red FROM public.pace_redemptions WHERE id = p_redemption_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF red.review_status <> 'held' THEN RETURN 'not_held'; END IF;
  SELECT * INTO r FROM public.pace_store_rewards WHERE id = red.reward_id;
  SELECT code INTO v_code FROM public.redemption_holds WHERE redemption_id = red.id;
  DELETE FROM public.redemption_holds WHERE redemption_id = red.id;

  IF p_approve THEN
    UPDATE public.pace_redemptions
       SET review_status = 'approved', reviewed_at = now(),
           fulfillment_code = v_code, fulfilled_at = CASE WHEN v_code IS NOT NULL THEN now() END
     WHERE id = red.id;
    INSERT INTO public.notifications (user_id, type, title, body, action_url, dedupe_key)
    VALUES (red.user_id, 'system', 'Your ' || r.brand || ' reward is ready',
            CASE WHEN v_code IS NOT NULL THEN 'We checked it. Your code is in My rewards.' ELSE 'We checked it. We will send your code soon.' END,
            '/store/mine', 'redemption_review:' || red.id::text)
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    RETURN 'approved';
  END IF;

  PERFORM set_config('runivo.trusted_writer', 'on', true);
  UPDATE public.profiles SET pace_balance = pace_balance + red.pace_spent WHERE id = red.user_id;
  PERFORM set_config('runivo.trusted_writer', 'off', true);
  IF v_code IS NOT NULL AND r.code_mode = 'pool' THEN
    UPDATE public.reward_codes SET assigned_to = NULL, assigned_at = NULL
     WHERE reward_id = r.id AND assigned_to = red.user_id AND code = v_code;
  END IF;
  IF r.stock IS NOT NULL THEN UPDATE public.pace_store_rewards SET stock = stock + 1 WHERE id = r.id; END IF;
  UPDATE public.pace_redemptions SET review_status = 'rejected', reviewed_at = now() WHERE id = red.id;
  INSERT INTO public.notifications (user_id, type, title, body, action_url, dedupe_key)
  VALUES (red.user_id, 'system', 'Your ' || r.brand || ' reward was not approved',
          'Your ' || red.pace_spent || ' PACE has been returned.', '/store/mine', 'redemption_review:' || red.id::text)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN 'rejected';
END;
$$;
REVOKE ALL ON FUNCTION public.review_redemption(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_redemption(uuid, boolean) TO service_role;
