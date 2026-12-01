-- Audit fixes (019_security_fixes): reward codes, read access, event hosting, activity types,
-- streak push in every timezone, friend-zone privacy, club decisions, dedupe, limits, purge.
\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok  %', what; END $$;
CREATE FUNCTION pg_temp.as_user(u uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('test.uid', u::text, true), set_config('test.role', 'authenticated', true) $$;
CREATE FUNCTION pg_temp.as_service() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('test.role', 'service_role', true) $$;
-- Runs one statement and answers with its SQLSTATE and message, or 'ok'.
CREATE FUNCTION pg_temp.err(q text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ':' || SQLERRM; END $$;

SET LOCAL runivo.trusted_writer = 'on';
INSERT INTO auth.users (id, email) VALUES
  ('d9000000-0000-4000-8000-00000000000a', 'host@example.com'),
  ('d9000000-0000-4000-8000-00000000000b', 'stranger@example.com'),
  ('d9000000-0000-4000-8000-00000000000c', 'asker@example.com'),
  ('d9000000-0000-4000-8000-00000000000d', 'asker2@example.com')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (id, username) VALUES
  ('d9000000-0000-4000-8000-00000000000a', 'hosty'),
  ('d9000000-0000-4000-8000-00000000000b', 'strangerx'),
  ('d9000000-0000-4000-8000-00000000000c', 'askerone'),
  ('d9000000-0000-4000-8000-00000000000d', 'askertwo')
ON CONFLICT (id) DO NOTHING;

-- ── Reward codes ─────────────────────────────────────────────────────
SELECT pg_temp.as_service();
INSERT INTO public.pace_store_rewards (id, brand, title, description, pace_cost, value_label, status, code_mode, static_code)
VALUES ('d9100000-0000-4000-8000-000000000001', 'Brand', 'Static reward', 'desc', 50, '10% off', 'available', 'static', 'SECRET-CODE');
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000b');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check(pg_temp.err('SELECT static_code FROM public.pace_store_rewards') LIKE '42501:%', 'a signed-in runner cannot read static_code');
SELECT pg_temp.check(pg_temp.err('SELECT * FROM public.pace_store_rewards') LIKE '42501:%', 'select * on the rewards table is refused too');
SELECT pg_temp.check((SELECT count(*) FROM public.pace_store_rewards WHERE title = 'Static reward') = 1, 'the rest of the reward row is still readable');
RESET ROLE;

-- ── Clubs: rosters and lobbies ───────────────────────────────────────
SELECT pg_temp.as_service();
INSERT INTO public.clubs (id, name, owner_id, join_policy) VALUES
  ('d9200000-0000-4000-8000-000000000001', 'Open Striders', 'd9000000-0000-4000-8000-00000000000a', 'open'),
  ('d9200000-0000-4000-8000-000000000002', 'Closed Striders', 'd9000000-0000-4000-8000-00000000000a', 'invite_only');
INSERT INTO public.club_members (club_id, user_id, role) VALUES
  ('d9200000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-00000000000a', 'admin'),
  ('d9200000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-00000000000a', 'admin');
INSERT INTO public.lobbies (id, club_id, name, created_by) VALUES
  ('d9210000-0000-4000-8000-000000000001', 'd9200000-0000-4000-8000-000000000002', 'Closed lobby', 'd9000000-0000-4000-8000-00000000000a');

SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000b');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check((SELECT count(*) FROM public.club_members WHERE club_id = 'd9200000-0000-4000-8000-000000000001') = 1, 'a stranger sees the roster of an open club');
SELECT pg_temp.check((SELECT count(*) FROM public.club_members WHERE club_id = 'd9200000-0000-4000-8000-000000000002') = 0, 'a stranger does not see the roster of an invite-only club');
SELECT pg_temp.check((SELECT count(*) FROM public.clubs WHERE id IN ('d9200000-0000-4000-8000-000000000001', 'd9200000-0000-4000-8000-000000000002')) = 2, 'both clubs are listed for signed-in runners');
SELECT pg_temp.check((SELECT count(*) FROM public.lobbies WHERE club_id = 'd9200000-0000-4000-8000-000000000002') = 0, 'a stranger does not see an invite-only club lobby');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.lobbies (name, created_by) VALUES ('Anywhere', 'd9000000-0000-4000-8000-00000000000b')$q$) LIKE '42501:%', 'a lobby without a club cannot be created');
SELECT pg_temp.check((SELECT count(*) FROM public.get_club_territory('d9200000-0000-4000-8000-000000000002')) = 0, 'club territory is empty for a non-member');
RESET ROLE;
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check((SELECT count(*) FROM public.club_members WHERE club_id = 'd9200000-0000-4000-8000-000000000002') = 1, 'a member sees their own invite-only roster');
SELECT pg_temp.check((SELECT count(*) FROM public.lobbies WHERE club_id = 'd9200000-0000-4000-8000-000000000002') = 1, 'a member sees their club lobby');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.lobby_messages (lobby_id, user_id, content) VALUES ('d9210000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-00000000000a', repeat('x', 600))$q$) LIKE '23514:%', 'a chat message over 500 characters is refused');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.lobby_messages (lobby_id, user_id, content) VALUES ('d9210000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-00000000000a', 'hello')$q$) = 'ok', 'a member can still chat');
RESET ROLE;

-- ── Events ───────────────────────────────────────────────────────────
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.events (title, event_type, starts_at, ends_at, source) VALUES ('War', 'territory-war', now() + interval '1 day', now() + interval '2 days', 'hosted')$q$) LIKE '42501:%', 'a runner cannot host a territory war');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.events (title, event_type, starts_at, ends_at, source) VALUES ('Sunday run', 'community-run', now() + interval '1 day', now() + interval '2 days', 'hosted')$q$) = 'ok', 'a runner can still host a community run');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.events (title, event_type, starts_at, ends_at, source, participant_count) VALUES ('Fake crowd', 'community-run', now() + interval '1 day', now() + interval '2 days', 'hosted', 50)$q$) LIKE '42501:%', 'a host cannot set their own participant count');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.events (title, event_type, starts_at, ends_at, source, pace_bonus) VALUES ('Bonus', 'community-run', now() + interval '1 day', now() + interval '2 days', 'hosted', 9)$q$) LIKE '42501:%', 'a host cannot set a PACE bonus');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.events (title, event_type, starts_at, ends_at, source) VALUES ('Backwards', 'community-run', now() + interval '2 days', now() + interval '1 day', 'hosted')$q$) LIKE '23514:%', 'an event cannot end before it starts');
RESET ROLE;
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000b');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.events (title, event_type, starts_at, ends_at, source, club_id) VALUES ('Not my club', 'community-run', now() + interval '1 day', now() + interval '2 days', 'hosted', 'd9200000-0000-4000-8000-000000000001')$q$) LIKE '42501:%', 'a non-moderator cannot attach an event to a club');
RESET ROLE;

-- ── Activity types ───────────────────────────────────────────────────
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.runs (user_id, activity_type, started_at, finished_at, distance_m, duration_sec, avg_pace, gps_points) VALUES ('d9000000-0000-4000-8000-00000000000a', 'bogus', now() - interval '5 hours', now() - interval '4 hours', 500, 600, '5:00', '[]')$q$) LIKE '23514:%', 'an unknown activity type is refused');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.runs (user_id, activity_type, started_at, finished_at, distance_m, duration_sec, avg_pace, gps_points) VALUES ('d9000000-0000-4000-8000-00000000000a', 'swim', now() - interval '5 hours', now() - interval '4 hours', 20000, 600, '0:30', '[]')$q$) LIKE '%implausible for a swim%', 'an impossible swim speed is refused');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.runs (user_id, activity_type, started_at, finished_at, distance_m, duration_sec, avg_pace, gps_points) VALUES ('d9000000-0000-4000-8000-00000000000a', 'swim', now() - interval '5 hours', now() - interval '4 hours', 500, 1200, '40:00', '[]')$q$) = 'ok', 'a believable swim is accepted');
RESET ROLE;

-- ── Streak push in every timezone ────────────────────────────────────
SELECT pg_temp.as_service();
UPDATE public.profiles SET timezone = 'Asia/Kolkata', streak_days = 5, last_run_date = '2026-12-01' WHERE id = 'd9000000-0000-4000-8000-00000000000a';
UPDATE public.profiles SET timezone = 'America/Los_Angeles', streak_days = 5, last_run_date = '2026-11-30' WHERE id = 'd9000000-0000-4000-8000-00000000000b';
SELECT public.send_streak_risk('2026-12-02 03:30:00+00');   -- 09:00 in Kolkata, 19:30 the day before in Los Angeles
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'd9000000-0000-4000-8000-00000000000a' AND type = 'streak_risk'), 'no streak push at 09:00 in Kolkata');
SELECT pg_temp.check(EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'd9000000-0000-4000-8000-00000000000b' AND type = 'streak_risk'), 'a runner in Los Angeles gets it at 19:30 local');
SELECT public.send_streak_risk('2026-12-02 12:30:00+00');   -- 18:00 in Kolkata
SELECT pg_temp.check(EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'd9000000-0000-4000-8000-00000000000a' AND type = 'streak_risk'), 'a runner in Kolkata gets it at 18:00 local');

-- ── Friend-zone alert respects privacy ───────────────────────────────
SELECT pg_temp.check(pg_get_functiondef('public.notify_friend_zone_nearby()'::regprocedure) LIKE '%near_private_place%'
  AND pg_get_functiondef('public.notify_friend_zone_nearby()'::regprocedure) LIKE '%hide_zones_from_map%', 'the friend-zone alert checks private places and hidden zones');

-- ── Club decisions notify the requester ──────────────────────────────
INSERT INTO public.club_join_requests (id, club_id, user_id) VALUES
  ('d9300000-0000-4000-8000-000000000001', 'd9200000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-00000000000c'),
  ('d9300000-0000-4000-8000-000000000002', 'd9200000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-00000000000d');
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SELECT public.accept_club_join_request('d9300000-0000-4000-8000-000000000001');
SET LOCAL ROLE authenticated;
UPDATE public.club_join_requests SET status = 'rejected' WHERE id = 'd9300000-0000-4000-8000-000000000002';
RESET ROLE;
SELECT pg_temp.as_service();
SELECT pg_temp.check(EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'd9000000-0000-4000-8000-00000000000c' AND type = 'club_join' AND title LIKE 'You''re in:%'), 'an accepted request is announced');
SELECT pg_temp.check(EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'd9000000-0000-4000-8000-00000000000d' AND type = 'club_join' AND title LIKE '%didn''t approve%'), 'a declined request is announced');

-- ── Follow requests do not repeat ────────────────────────────────────
UPDATE public.profiles SET profile_visibility = 'followers' WHERE id = 'd9000000-0000-4000-8000-00000000000a';
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000c');
SELECT pg_temp.check(public.set_follow('d9000000-0000-4000-8000-00000000000a', true) = 'requested', 'a request is made');
SELECT public.set_follow('d9000000-0000-4000-8000-00000000000a', false);
SELECT public.set_follow('d9000000-0000-4000-8000-00000000000a', true);
SELECT pg_temp.as_service();
SELECT pg_temp.check((SELECT count(*) FROM public.notifications WHERE user_id = 'd9000000-0000-4000-8000-00000000000a' AND type = 'follow' AND title LIKE '%asked to follow%') = 1, 'withdrawing and asking again the same day does not push twice');

-- ── Challenge titles are filtered ────────────────────────────────────
INSERT INTO public.blocked_terms (term) VALUES ('zzbadwordzz') ON CONFLICT DO NOTHING;
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.group_challenges (creator_id, title, metric, target, ends_at) VALUES ('d9000000-0000-4000-8000-00000000000a', 'zzbadwordzz club', 'distance_km', 10, now() + interval '7 days')$q$) LIKE '%:%' AND pg_temp.err($q$INSERT INTO public.group_challenges (creator_id, title, metric, target, ends_at) VALUES ('d9000000-0000-4000-8000-00000000000a', 'zzbadwordzz club', 'distance_km', 10, now() + interval '7 days')$q$) <> 'ok', 'a challenge title with a blocked word is refused');
SELECT pg_temp.check(pg_temp.err($q$INSERT INTO public.group_challenges (creator_id, title, metric, target, ends_at) VALUES ('d9000000-0000-4000-8000-00000000000a', 'Easy weekly km', 'distance_km', 10, now() + interval '7 days')$q$) = 'ok', 'a normal challenge title is accepted');

-- ── Likes follow the post; post owners can remove comments ───────────
INSERT INTO public.feed_posts (id, user_id, distance_km, post_type, visibility) VALUES
  ('d9400000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-00000000000a', 5, 'run', 'followers');
INSERT INTO public.followers (follower_id, following_id) VALUES ('d9000000-0000-4000-8000-00000000000c', 'd9000000-0000-4000-8000-00000000000a') ON CONFLICT DO NOTHING;
INSERT INTO public.feed_post_likes (post_id, user_id) VALUES ('d9400000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-00000000000c');
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000b');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check((SELECT count(*) FROM public.feed_post_likes WHERE post_id = 'd9400000-0000-4000-8000-000000000001') = 0, 'likes on a followers-only post are not visible to a stranger');
RESET ROLE;
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check((SELECT count(*) FROM public.feed_post_likes WHERE post_id = 'd9400000-0000-4000-8000-000000000001') = 1, 'the post owner sees the likes');
RESET ROLE;
SELECT pg_temp.as_service();
INSERT INTO public.feed_posts (id, user_id, distance_km, post_type, visibility) VALUES
  ('d9400000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-00000000000a', 5, 'run', 'everyone');
INSERT INTO public.feed_post_comments (id, post_id, user_id, content) VALUES
  ('d9410000-0000-4000-8000-000000000001', 'd9400000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-00000000000c', 'rude comment');
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
DELETE FROM public.feed_post_comments WHERE id = 'd9410000-0000-4000-8000-000000000001';
SELECT pg_temp.check((SELECT count(*) FROM public.feed_post_comments WHERE id = 'd9410000-0000-4000-8000-000000000001') = 0, 'the post owner can delete a comment on their post');
RESET ROLE;

-- ── Stale positions are purged ───────────────────────────────────────
SELECT pg_temp.as_service();
INSERT INTO public.live_run_positions (user_id, run_id, lat, lng, updated_at) VALUES
  ('d9000000-0000-4000-8000-00000000000a', 'old-run', 12.9, 77.6, now() - interval '5 hours');
INSERT INTO public.safety_shares (token, user_id, expires_at, ended_at, lat, lng, position_at) VALUES
  ('d9tok0000000000000000000000000000000000000000000000000000000000000001', 'd9000000-0000-4000-8000-00000000000a', now() - interval '3 hours', now() - interval '4 hours', 12.9, 77.6, now() - interval '4 hours');
SELECT public.purge_stale_data();
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.live_run_positions WHERE run_id = 'old-run'), 'an old live position is deleted');
SELECT pg_temp.check((SELECT lat FROM public.safety_shares WHERE token LIKE 'd9tok%') IS NULL, 'an ended safety link keeps no location');
SELECT pg_temp.as_user('d9000000-0000-4000-8000-00000000000a');
SET LOCAL ROLE authenticated;
SELECT pg_temp.check(pg_temp.err('SELECT public.purge_stale_data()') LIKE '42501:%', 'clients cannot run the purge');
RESET ROLE;

-- ── Two missions that could never be claimed ─────────────────────────
SELECT pg_temp.as_service();
INSERT INTO public.runs (user_id, activity_type, started_at, finished_at, distance_m, duration_sec, avg_pace, gps_points, verified_distance_m)
VALUES ('d9000000-0000-4000-8000-00000000000a', 'run', (now() AT TIME ZONE 'UTC')::date::timestamptz + interval '1 second', (now() AT TIME ZONE 'UTC')::date::timestamptz + interval '10 minutes', 2000, 600, '5:00', '[]', 2000);
SELECT pg_temp.check(public.mission_completed_today('d9000000-0000-4000-8000-00000000000a', 'New Route'), '"New Route" completes at 1.5 km');
SELECT pg_temp.check(NOT public.mission_completed_today('d9000000-0000-4000-8000-00000000000a', 'Chart New Ground'), '"Chart New Ground" needs two zones');
SELECT pg_temp.check(NOT public.mission_completed_today('d9000000-0000-4000-8000-00000000000a', 'No Such Mission'), 'an unknown mission is still refused');

ROLLBACK;
