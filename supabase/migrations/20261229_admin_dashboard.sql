-- Mukwano Arcade · Admin dashboard stats and user lookup
-- Idempotent. Apply this file in the Supabase SQL editor BEFORE or AFTER the matching site deploy.
-- The live app keeps working if this file has not been applied yet: existing admin queues still load,
-- and the dashboard shows a fallback until these RPCs exist.
-- Does not change Discover, matching, chat, or existing admin review RPCs.
-- Does not add a ban/suspend flag. Hidden-by-reports restore stays on admin_close_reports_on.

-- ---------------------------------------------------------------------------
-- Active users: distinct profiles with a recent swipe, sent message, match read,
-- plan message, prompt answer, hosted/joined meetup, or submitted verification.
-- There is no last_seen column, so these are the activity signals that exist.
-- ---------------------------------------------------------------------------

create or replace function private.admin_active_ids(p_since timestamptz)
returns table(user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select s.swiper_id from public.swipes s where s.created_at >= p_since
  union
  select m.sender_id from public.messages m where m.created_at >= p_since
  union
  select r.user_id from public.match_reads r where r.last_read_at >= p_since
  union
  select pm.sender_id from public.plan_messages pm where pm.created_at >= p_since
  union
  select a.user_id from public.prompt_answers a where a.created_at >= p_since
  union
  select pl.host_id from public.plans pl where pl.created_at >= p_since
  union
  select mem.user_id from public.plan_members mem where mem.joined_at >= p_since
  union
  select v.user_id from public.verifications v
   where coalesce(v.submitted_at, v.created_at) >= p_since;
$$;

revoke all on function private.admin_active_ids(timestamptz) from public, anon, authenticated;

create or replace function public.admin_dashboard_stats()
returns table(
  total_users bigint,
  signups_today bigint,
  signups_7d bigint,
  signups_30d bigint,
  active_7d bigint,
  active_30d bigint,
  matches bigint,
  messages bigint,
  pending_verifications bigint,
  open_reports bigint,
  open_plans bigint,
  verified_users bigint,
  hidden_users bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  kampala_today date := (now() at time zone 'Africa/Kampala')::date;
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  return query
  select
    (select count(*) from public.profiles),
    (select count(*) from public.profiles p
      where (p.created_at at time zone 'Africa/Kampala')::date = kampala_today),
    (select count(*) from public.profiles p where p.created_at >= now() - interval '7 days'),
    (select count(*) from public.profiles p where p.created_at >= now() - interval '30 days'),
    (select count(*) from private.admin_active_ids(now() - interval '7 days') a
      join public.profiles p on p.id = a.user_id),
    (select count(*) from private.admin_active_ids(now() - interval '30 days') a
      join public.profiles p on p.id = a.user_id),
    (select count(*) from public.matches),
    (select count(*) from public.messages),
    (select count(*) from public.verifications v where v.status = 'pending'),
    (select count(*) from public.reports r where r.status = 'open'),
    (select count(*) from public.plans pl where pl.status = 'open'),
    (select count(*) from public.profiles p where p.verified),
    (select count(*) from (
        select r.reported_id
          from public.reports r
         where r.reason = 'Fake profile' and r.status = 'open'
         group by r.reported_id
        having count(distinct r.reporter_id) >= 3
      ) h);
end
$$;

create or replace function public.admin_signup_series(p_days integer default 30)
returns table(day date, signups bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  days integer := greatest(7, least(coalesce(p_days, 30), 90));
  kampala_today date := (now() at time zone 'Africa/Kampala')::date;
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  return query
  select d::date,
         (select count(*) from public.profiles p
           where (p.created_at at time zone 'Africa/Kampala')::date = d::date)
    from generate_series(kampala_today - (days - 1), kampala_today, interval '1 day') as d
   order by 1;
end
$$;

create or replace function public.admin_list_users(
  p_query text default '',
  p_limit integer default 40,
  p_offset integer default 0
)
returns table(
  id uuid,
  name text,
  age integer,
  gender text,
  town text,
  verified boolean,
  photo_url text,
  intent text,
  created_at timestamptz,
  last_activity timestamptz,
  fake_reports bigint,
  hidden boolean,
  open_reports bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := btrim(coalesce(p_query, ''));
  lim integer := greatest(1, least(coalesce(p_limit, 40), 80));
  off integer := greatest(0, coalesce(p_offset, 0));
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  if char_length(q) > 40 then q := left(q, 40); end if;
  q := replace(replace(replace(q, '\', ''), '%', ''), '_', '');
  return query
  select p.id, p.name, private.age_of(p.birthdate), p.gender, p.town, p.verified, p.photo_url, p.intent, p.created_at,
         greatest(
           p.created_at,
           (select max(s.created_at) from public.swipes s where s.swiper_id = p.id),
           (select max(m.created_at) from public.messages m where m.sender_id = p.id),
           (select max(r.last_read_at) from public.match_reads r where r.user_id = p.id),
           (select max(pm.created_at) from public.plan_messages pm where pm.sender_id = p.id),
           (select max(a.created_at) from public.prompt_answers a where a.user_id = p.id)
         ),
         (select count(distinct r.reporter_id) from public.reports r
           where r.reported_id = p.id and r.reason = 'Fake profile' and r.status = 'open'),
         (select count(distinct r.reporter_id) from public.reports r
           where r.reported_id = p.id and r.reason = 'Fake profile' and r.status = 'open') >= 3,
         (select count(*) from public.reports r where r.reported_id = p.id and r.status = 'open')
    from public.profiles p
   where q = ''
      or p.name ilike '%' || q || '%'
      or p.town ilike '%' || q || '%'
   order by p.created_at desc
   limit lim offset off;
end
$$;

create or replace function public.admin_user_profile(p_id uuid)
returns table(
  id uuid,
  name text,
  age integer,
  gender text,
  seek text,
  town text,
  bio text,
  interests text[],
  verified boolean,
  photo_url text,
  intent text,
  created_at timestamptz,
  last_activity timestamptz,
  fake_reports bigint,
  hidden boolean,
  open_reports bigint,
  swipe_count bigint,
  match_count bigint,
  message_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  if p_id is null then raise exception 'NOT_FOUND'; end if;
  return query
  select p.id, p.name, private.age_of(p.birthdate), p.gender, p.seek, p.town, p.bio, p.interests, p.verified, p.photo_url, p.intent, p.created_at,
         greatest(
           p.created_at,
           (select max(s.created_at) from public.swipes s where s.swiper_id = p.id),
           (select max(m.created_at) from public.messages m where m.sender_id = p.id),
           (select max(r.last_read_at) from public.match_reads r where r.user_id = p.id),
           (select max(pm.created_at) from public.plan_messages pm where pm.sender_id = p.id),
           (select max(a.created_at) from public.prompt_answers a where a.user_id = p.id)
         ),
         (select count(distinct r.reporter_id) from public.reports r
           where r.reported_id = p.id and r.reason = 'Fake profile' and r.status = 'open'),
         (select count(distinct r.reporter_id) from public.reports r
           where r.reported_id = p.id and r.reason = 'Fake profile' and r.status = 'open') >= 3,
         (select count(*) from public.reports r where r.reported_id = p.id and r.status = 'open'),
         (select count(*) from public.swipes s where s.swiper_id = p.id),
         (select count(*) from public.matches m where m.user_a = p.id or m.user_b = p.id),
         (select count(*) from public.messages msg where msg.sender_id = p.id)
    from public.profiles p
   where p.id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end
$$;

revoke all on function public.admin_dashboard_stats() from public, anon;
revoke all on function public.admin_signup_series(integer) from public, anon;
revoke all on function public.admin_list_users(text, integer, integer) from public, anon;
revoke all on function public.admin_user_profile(uuid) from public, anon;

grant execute on function public.admin_dashboard_stats() to authenticated, service_role;
grant execute on function public.admin_signup_series(integer) to authenticated, service_role;
grant execute on function public.admin_list_users(text, integer, integer) to authenticated, service_role;
grant execute on function public.admin_user_profile(uuid) to authenticated, service_role;
