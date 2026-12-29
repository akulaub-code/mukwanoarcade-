-- Mukwano Arcade · suspend and ban
-- Idempotent. Apply AFTER 20261229_hide_admin_from_public.sql.
-- The live app keeps working if this file has not been applied yet: admin Suspend/Ban
-- buttons stay hidden, and signed-in users are not shown the sanctioned screen.
-- Does not apply itself. Paste into the Supabase SQL editor when you are ready.
--
-- What this file does:
-- 1. Adds public.account_sanctions (current suspend/ban) and public.moderation_actions (audit).
-- 2. Adds private.is_sanctioned(uid): banned, or suspended until a future time.
-- 3. Folds sanctions into private.is_hidden and private.is_fake_hidden so Discover,
--    likes, match profiles, and Plans hide sanctioned people and block them as viewers.
-- 4. Hides sanctioned people from Liked you, matches, match chat, and profile reads.
-- 5. Blocks sanctioned users from swiping, messaging, Plans writes, and prompt answers.
-- 6. Skips push alerts to or about sanctioned users.
-- 7. Adds admin-only RPCs to suspend, ban, unsuspend, and unban, plus my_account_status()
--    so a sanctioned user can see the lock screen. Admins cannot be sanctioned.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.account_sanctions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  kind text not null,
  until timestamptz,
  reason text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  constraint account_sanctions_kind_ok check (kind in ('suspend', 'ban')),
  constraint account_sanctions_reason_len check (char_length(btrim(reason)) between 3 and 200),
  constraint account_sanctions_until_ok check (
    (kind = 'ban' and until is null)
    or (kind = 'suspend' and until is not null)
  )
);

create table if not exists public.moderation_actions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  until timestamptz,
  reason text,
  created_at timestamptz not null default now(),
  constraint moderation_actions_action_ok check (action in ('suspend', 'ban', 'unsuspend', 'unban')),
  constraint moderation_actions_reason_len check (reason is null or char_length(reason) <= 200)
);

create index if not exists account_sanctions_kind_until_idx
  on public.account_sanctions (kind, until);
create index if not exists moderation_actions_user_created_idx
  on public.moderation_actions (user_id, created_at desc);
create index if not exists moderation_actions_actor_idx
  on public.moderation_actions (actor_id);
create index if not exists account_sanctions_created_by_idx
  on public.account_sanctions (created_by);

alter table public.account_sanctions enable row level security;
alter table public.moderation_actions enable row level security;

revoke all on table public.account_sanctions from public, anon, authenticated;
revoke all on table public.moderation_actions from public, anon, authenticated;
grant select on table public.account_sanctions to authenticated;
grant select on table public.moderation_actions to authenticated;
grant select, insert, update, delete on table public.account_sanctions to service_role;
grant select, insert, update, delete on table public.moderation_actions to service_role;

drop policy if exists "sanctions read own or admin" on public.account_sanctions;
create policy "sanctions read own or admin" on public.account_sanctions
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.am_i_admin())
  );

drop policy if exists "moderation actions admin read" on public.moderation_actions;
create policy "moderation actions admin read" on public.moderation_actions
  for select to authenticated
  using ((select public.am_i_admin()));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function private.is_sanctioned(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null
     and exists (
       select 1 from public.account_sanctions s
       where s.user_id = uid
         and (
           s.kind = 'ban'
           or (s.kind = 'suspend' and s.until > now())
         )
     );
$$;

revoke all on function private.is_sanctioned(uuid) from public, anon, authenticated;

create or replace function private.is_hidden(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select private.is_admin(uid)
      or private.is_sanctioned(uid)
      or (select count(distinct reporter_id) from public.reports
           where reported_id = uid and reason = 'Fake profile' and status = 'open') >= 3;
$$;

create or replace function private.is_fake_hidden(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null
     and (
       private.is_sanctioned(uid)
       or (select count(distinct reporter_id)
             from public.reports
            where reported_id = uid
              and reason = 'Fake profile'
              and status = 'open') >= 3
     );
$$;

-- ---------------------------------------------------------------------------
-- Dating visibility
-- ---------------------------------------------------------------------------

create or replace function public.can_see_profile(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select pid = auth.uid()
      or (
        not private.is_sanctioned(pid)
        and not private.is_sanctioned(auth.uid())
        and exists (select 1 from public.matches m
                    where (m.user_a = auth.uid() and m.user_b = pid)
                       or (m.user_b = auth.uid() and m.user_a = pid))
        and not private.is_blocked_between(auth.uid(), pid)
      );
$$;

create or replace function public.is_match_member(mid bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.matches m
     where m.id = mid
       and auth.uid() in (m.user_a, m.user_b)
       and not private.is_blocked_between(m.user_a, m.user_b)
       and not private.is_sanctioned(m.user_a)
       and not private.is_sanctioned(m.user_b)
  );
$$;

create or replace function public.liked_me()
returns table(id uuid, name text, age integer, town text, verified boolean, photo_url text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if private.is_sanctioned(auth.uid()) then
    return;
  end if;
  if not private.is_gold(auth.uid()) then
    return query select null::uuid, null::text, null::int, null::text, null::boolean, null::text
      from public.swipes s where s.target_id = auth.uid() and s.liked
       and not private.is_admin(s.swiper_id)
       and not private.is_hidden(s.swiper_id)
       and not exists (select 1 from public.swipes r where r.swiper_id = auth.uid() and r.target_id = s.swiper_id)
       and not private.is_blocked_between(auth.uid(), s.swiper_id);
    return;
  end if;
  return query select p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url
    from public.swipes s join public.profiles p on p.id = s.swiper_id
    where s.target_id = auth.uid() and s.liked
      and not private.is_admin(p.id)
      and not private.is_hidden(p.id)
      and not exists (select 1 from public.swipes r where r.swiper_id = auth.uid() and r.target_id = s.swiper_id)
      and not private.is_blocked_between(auth.uid(), p.id);
end
$$;

create or replace function public.my_likes()
returns table(id uuid, name text, age integer, town text, verified boolean, photo_url text, liked_at timestamptz, match_id bigint)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url, s.created_at, m.id
  from public.swipes s
  join public.profiles p on p.id = s.target_id
  left join public.matches m
    on m.user_a = least(s.swiper_id, s.target_id) and m.user_b = greatest(s.swiper_id, s.target_id)
  where s.swiper_id = auth.uid() and s.liked
    and not private.is_sanctioned(auth.uid())
    and not private.is_sanctioned(p.id)
    and not private.is_blocked_between(s.swiper_id, s.target_id)
    and (m.id is not null or not private.is_hidden(p.id))
    and not exists (select 1 from public.unmatches u
                    where u.user_a = least(s.swiper_id, s.target_id) and u.user_b = greatest(s.swiper_id, s.target_id))
  order by s.created_at desc
  limit 200;
$$;

create or replace function public.my_matches()
returns table(match_id bigint, other_id uuid, name text, age integer, town text, verified boolean, photo_url text, last_body text, last_at timestamptz, unread integer)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url,
         lm.body, coalesce(lm.created_at, m.created_at),
         (select count(*)::int from public.messages x
           where x.match_id = m.id and x.sender_id <> auth.uid()
             and x.created_at > coalesce((select r.last_read_at from public.match_reads r
                                          where r.match_id = m.id and r.user_id = auth.uid()), '-infinity'::timestamptz))
  from public.matches m
  join public.profiles p on p.id = case when m.user_a = auth.uid() then m.user_b else m.user_a end
  left join lateral (select body, created_at from public.messages x where x.match_id = m.id
                     order by created_at desc limit 1) lm on true
  where auth.uid() in (m.user_a, m.user_b)
    and not private.is_sanctioned(auth.uid())
    and not private.is_sanctioned(p.id)
    and not private.is_blocked_between(m.user_a, m.user_b)
  order by coalesce(lm.created_at, m.created_at) desc;
$$;

create or replace function public.match_profile(pid uuid)
returns table(id uuid, name text, age integer, town text, verified boolean, photo_url text, bio text, interests text[], intent text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url, p.bio, p.interests, p.intent
  from public.profiles p
  where p.id = pid and pid <> auth.uid()
    and not private.is_sanctioned(auth.uid())
    and not private.is_sanctioned(pid)
    and (public.can_see_profile(pid)
         or (exists (select 1 from public.swipes s where s.swiper_id = auth.uid() and s.target_id = pid and s.liked)
             and not private.is_blocked_between(auth.uid(), pid)
             and not private.is_hidden(pid)
             and not exists (select 1 from public.unmatches u
                             where u.user_a = least(auth.uid(), pid) and u.user_b = greatest(auth.uid(), pid))));
$$;

create or replace function public.discover(max_rows integer default 20, min_age integer default 18, max_age integer default 99, only_verified boolean default false)
returns table(id uuid, name text, age integer, town text, bio text, interests text[], verified boolean, photo_url text, intent text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, private.age_of(p.birthdate), p.town, p.bio, p.interests, p.verified, p.photo_url, p.intent
  from public.profiles p
  cross join public.profiles me
  left join private.towns tp on tp.name = p.town
  left join private.towns tm on tm.name = me.town
  where me.id = auth.uid()
    and not private.is_sanctioned(me.id)
    and p.id <> me.id
    and p.photo_url is not null
    and (not coalesce(only_verified, false) or p.verified)
    and not private.is_hidden(p.id)
    and p.gender = case me.seek when 'Men' then 'Man' else 'Woman' end
    and me.gender = case p.seek when 'Men' then 'Man' else 'Woman' end
    and private.age_of(p.birthdate) between greatest(coalesce(min_age, 18), 18) and least(coalesce(max_age, 99), 120)
    and not exists (select 1 from public.swipes s where s.swiper_id = me.id and s.target_id = p.id)
    and not private.is_blocked_between(me.id, p.id)
  order by p.verified desc,
           coalesce(p.town = me.town and me.town <> 'Other', false) desc,
           coalesce(tp.area = tm.area and tm.area <> 'Other', false) desc,
           (p.intent is not distinct from me.intent) desc,
           p.created_at desc
  limit least(greatest(coalesce(max_rows, 20), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- Write guards
-- ---------------------------------------------------------------------------

create or replace function public.on_swipe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare used int;
begin
  new.created_at := now();

  if private.is_sanctioned(new.swiper_id) then
    raise exception 'SANCTIONED' using hint = 'This account cannot swipe right now.';
  end if;
  if private.is_sanctioned(new.target_id) or private.is_hidden(new.target_id) then
    raise exception 'HIDDEN';
  end if;
  if new.liked and not exists (select 1 from public.profiles where id = new.swiper_id and photo_url is not null) then
    raise exception 'NO_PHOTO' using hint = 'Add a profile photo first.';
  end if;
  if new.liked and not private.is_gold(new.swiper_id) then
    select count(*) into used from public.swipes
     where swiper_id = new.swiper_id and liked
       and created_at >= date_trunc('day', now() at time zone 'Africa/Kampala') at time zone 'Africa/Kampala';
    if used >= 20 then
      raise exception 'DAILY_LIMIT';
    end if;
  end if;
  return new;
end
$$;

create or replace function public.message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare recent int; m public.matches;
begin
  if private.is_sanctioned(new.sender_id) then
    raise exception 'SANCTIONED' using hint = 'This account cannot send messages right now.';
  end if;
  select * into m from public.matches where id = new.match_id;
  if m.id is null
     or private.is_sanctioned(m.user_a)
     or private.is_sanctioned(m.user_b) then
    raise exception 'SANCTIONED';
  end if;
  if not exists (select 1 from public.profiles where id = new.sender_id and photo_url is not null) then
    raise exception 'NO_PHOTO' using hint = 'Add a profile photo first.';
  end if;
  if not exists (select 1 from public.profiles where id = new.sender_id and verified) then
    raise exception 'NOT_VERIFIED' using hint = 'Verify your selfie to start chatting.';
  end if;
  perform pg_advisory_xact_lock(hashtext('msg:' || new.sender_id::text));
  select count(*) into recent from public.messages
   where sender_id = new.sender_id and created_at > now() - interval '1 minute';
  if recent >= 20 then
    raise exception 'RATE_LIMIT' using hint = 'Max 20 messages a minute.';
  end if;
  new.created_at := now();
  return new;
end
$$;

create or replace function public.answer_weekly_prompt(p_body text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare pid bigint; aid bigint; me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  if private.is_sanctioned(me) or private.is_fake_hidden(me) then raise exception 'HIDDEN'; end if;
  if not private.is_verified_adult(me) then raise exception 'NOT_VERIFIED'; end if;
  select w.id into pid from public.weekly_prompts w where w.week_start = private.kampala_week_start();
  if pid is null then raise exception 'NO_PROMPT'; end if;
  insert into public.prompt_answers(prompt_id, user_id, body)
  values (pid, me, p_body)
  on conflict (prompt_id, user_id) do update
    set body = excluded.body, created_at = now(), removed_at = null
    where public.prompt_answers.user_id = me
  returning id into aid;
  return aid;
end
$$;

create or replace function private.prompt_answers_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare recent int;
begin
  if private.is_sanctioned(new.user_id) or private.is_fake_hidden(new.user_id) then
    raise exception 'HIDDEN';
  end if;
  if not private.is_verified_adult(new.user_id) then
    raise exception 'NOT_VERIFIED' using hint = 'Verify your selfie to answer this week''s question.';
  end if;
  if not exists (
    select 1 from public.weekly_prompts w
    where w.id = new.prompt_id
      and w.week_start = private.kampala_week_start()
  ) then
    raise exception 'NO_PROMPT';
  end if;
  perform pg_advisory_xact_lock(hashtext('pans:' || new.user_id::text));
  select count(*) into recent from public.prompt_answers
   where user_id = new.user_id and created_at > now() - interval '1 hour';
  if recent >= 5 then
    raise exception 'RATE_LIMIT' using hint = 'Max 5 prompt answers an hour.';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  new.removed_at := null;
  return new;
end
$$;

-- Keep the INSERT trigger. Upserts that update an existing answer are blocked in
-- answer_weekly_prompt(); an UPDATE trigger would also run when admins remove an answer.
drop trigger if exists prompt_answers_guard on public.prompt_answers;
create trigger prompt_answers_guard
  before insert on public.prompt_answers
  for each row execute function private.prompt_answers_guard();

-- plans_can_like: keep the live admin filter, and rely on is_fake_hidden for sanctions.
create or replace function public.plans_can_like(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.profiles me on me.id = auth.uid()
    where p.id = pid
      and public.plans_encountered(pid)
      and p.photo_url is not null
      and not private.is_fake_hidden(p.id)
      and not private.is_admin(p.id)
      and not private.is_sanctioned(me.id)
      and p.gender = case me.seek when 'Men' then 'Man' else 'Woman' end
      and me.gender = case p.seek when 'Men' then 'Man' else 'Woman' end
      and private.age_of(p.birthdate) >= 18
      and not exists (select 1 from public.swipes s where s.swiper_id = me.id and s.target_id = p.id)
      and not private.is_blocked_between(me.id, p.id)
  );
$$;

-- ---------------------------------------------------------------------------
-- Push: skip sanctioned recipients and actors
-- ---------------------------------------------------------------------------

create or replace function public.push_job(p_type text, p_id bigint, p_secret text)
returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare m public.matches; msg public.messages; actor uuid; who uuid[]; t text; b text; u text; g text;
begin
  if p_secret is null or p_secret <> coalesce(private.setting('notify_secret'), '') then raise exception 'BAD_SECRET'; end if;
  if p_type = 'match' then
    select * into m from public.matches where id = p_id;
    if m.id is null then return; end if;
    if private.is_sanctioned(m.user_a) or private.is_sanctioned(m.user_b) then return; end if;
    select s.swiper_id into actor from public.swipes s
     where (s.swiper_id, s.target_id) in ((m.user_a, m.user_b), (m.user_b, m.user_a)) and s.liked
     order by s.created_at desc limit 1;
    who := array_remove(array[m.user_a, m.user_b], actor);
    t := 'You have a new match 💛'; b := 'Open Mukwano Arcade to say hello.'; u := '/?open=matches'; g := 'match-' || m.id;
  elsif p_type = 'message' then
    select * into msg from public.messages where id = p_id;
    if msg.id is null then return; end if;
    if private.is_sanctioned(msg.sender_id) then return; end if;
    select * into m from public.matches where id = msg.match_id;
    if m.id is null or private.is_blocked_between(m.user_a, m.user_b) then return; end if;
    if private.is_sanctioned(m.user_a) or private.is_sanctioned(m.user_b) then return; end if;
    who := array[case when m.user_a = msg.sender_id then m.user_b else m.user_a end];
    t := coalesce((select name from public.profiles where id = msg.sender_id), 'Someone') || ' sent you a message';
    b := 'Tap to read it.'; u := '/?open=chat&m=' || m.id; g := 'chat-' || m.id;
  elsif p_type = 'verify' then
    if not exists (select 1 from public.verifications where id = p_id and status = 'pending') then return; end if;
    select array_agg(user_id) into who from public.admins;
    t := 'New selfie to review'; b := 'Someone is waiting to be verified.'; u := '/?open=admin'; g := 'verify';
  elsif p_type = 'prompt' then
    if not exists (select 1 from public.weekly_prompts where id = p_id) then return; end if;
    select array_agg(distinct s.user_id) into who
      from public.push_subscriptions s
     where not private.is_sanctioned(s.user_id)
       and not private.is_fake_hidden(s.user_id);
    t := 'This week''s question is up';
    b := 'Open Plans to answer and see what others said.';
    u := '/?open=plans';
    g := 'prompt-' || p_id;
  elsif p_type = 'plan_join' then
    declare
      alert public.plan_join_alerts;
      pl public.plans;
      joiner_name text;
    begin
      select * into alert from public.plan_join_alerts where id = p_id;
      if alert.id is null then return; end if;
      select * into pl from public.plans where id = alert.plan_id;
      if pl.id is null or pl.host_id = alert.joiner_id then return; end if;
      if private.is_blocked_between(pl.host_id, alert.joiner_id)
         or private.is_fake_hidden(pl.host_id)
         or private.is_fake_hidden(alert.joiner_id)
         or private.is_sanctioned(pl.host_id)
         or private.is_sanctioned(alert.joiner_id) then
        return;
      end if;
      who := array[pl.host_id];
      joiner_name := coalesce((select name from public.profiles where id = alert.joiner_id), 'Someone');
      t := joiner_name || ' joined ' || pl.title;
      b := 'Open the plan to see who is going.';
      u := '/?open=plans&p=' || pl.id;
      g := 'plan-join-' || pl.id || '-' || alert.joiner_id;
    end;
  else
    raise exception 'BAD_TYPE';
  end if;
  return query select s.endpoint, s.keys->>'p256dh', s.keys->>'auth', t, b, u, g
    from public.push_subscriptions s
   where s.user_id = any(who)
     and not private.is_sanctioned(s.user_id);
end
$$;

revoke all on function public.push_job(text, bigint, text) from public, anon, authenticated;
grant execute on function public.push_job(text, bigint, text) to service_role;

-- ---------------------------------------------------------------------------
-- Signed-in user: own sanction status (for the lock screen)
-- ---------------------------------------------------------------------------

create or replace function public.my_account_status()
returns table(status text, until timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rec public.account_sanctions;
begin
  if auth.uid() is null then
    return;
  end if;
  select * into rec from public.account_sanctions s where s.user_id = auth.uid();
  if rec.user_id is null then
    status := 'ok'; until := null; return next; return;
  end if;
  if rec.kind = 'ban' then
    status := 'banned'; until := null; return next; return;
  end if;
  if rec.kind = 'suspend' and rec.until > now() then
    status := 'suspended'; until := rec.until; return next; return;
  end if;
  status := 'ok'; until := null; return next;
end
$$;

revoke all on function public.my_account_status() from public, anon;
grant execute on function public.my_account_status() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Admin lookup: add sanction fields and a filter. Drop first because the
-- argument list and return type change.
-- ---------------------------------------------------------------------------

drop function if exists public.admin_list_users(text, integer, integer);
drop function if exists public.admin_list_users(text, integer, integer, text);

create function public.admin_list_users(
  p_query text default '',
  p_limit integer default 40,
  p_offset integer default 0,
  p_filter text default ''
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
  open_reports bigint,
  is_admin boolean,
  sanction_kind text,
  sanction_until timestamptz,
  sanction_reason text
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
  filt text := lower(btrim(coalesce(p_filter, '')));
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  if char_length(q) > 40 then q := left(q, 40); end if;
  q := replace(replace(replace(q, '\', ''), '%', ''), '_', '');
  if filt not in ('', 'suspended', 'banned', 'sanctioned') then filt := ''; end if;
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
         (select count(*) from public.reports r where r.reported_id = p.id and r.status = 'open'),
         private.is_admin(p.id),
         case
           when s.kind = 'ban' then 'ban'
           when s.kind = 'suspend' and s.until > now() then 'suspend'
           else null
         end,
         case when s.kind = 'suspend' and s.until > now() then s.until else null end,
         case
           when s.kind = 'ban' then s.reason
           when s.kind = 'suspend' and s.until > now() then s.reason
           else null
         end
    from public.profiles p
    left join public.account_sanctions s on s.user_id = p.id
   where (q = ''
      or p.name ilike '%' || q || '%'
      or p.town ilike '%' || q || '%')
     and (
       filt = ''
       or (filt = 'banned' and s.kind = 'ban')
       or (filt = 'suspended' and s.kind = 'suspend' and s.until > now())
       or (filt = 'sanctioned' and (s.kind = 'ban' or (s.kind = 'suspend' and s.until > now())))
     )
   order by p.created_at desc
   limit lim offset off;
end
$$;

drop function if exists public.admin_user_profile(uuid);

create function public.admin_user_profile(p_id uuid)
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
  message_count bigint,
  is_admin boolean,
  sanction_kind text,
  sanction_until timestamptz,
  sanction_reason text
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
         (select count(*) from public.messages msg where msg.sender_id = p.id),
         private.is_admin(p.id),
         case
           when s.kind = 'ban' then 'ban'
           when s.kind = 'suspend' and s.until > now() then 'suspend'
           else null
         end,
         case when s.kind = 'suspend' and s.until > now() then s.until else null end,
         case
           when s.kind = 'ban' then s.reason
           when s.kind = 'suspend' and s.until > now() then s.reason
           else null
         end
    from public.profiles p
    left join public.account_sanctions s on s.user_id = p.id
   where p.id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------

create or replace function private.moderation_reason(p_reason text, p_required boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare r text := btrim(coalesce(p_reason, ''));
begin
  if r = '' then
    if p_required then raise exception 'BAD_REASON'; end if;
    return null;
  end if;
  if char_length(r) < 3 or char_length(r) > 200 then raise exception 'BAD_REASON'; end if;
  return r;
end
$$;

revoke all on function private.moderation_reason(text, boolean) from public, anon, authenticated;

create or replace function public.admin_suspend_user(p_id uuid, p_days integer, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  days integer := coalesce(p_days, 7);
  reason text;
  until_at timestamptz;
begin
  if not private.is_admin(actor) then raise exception 'NOT_ADMIN'; end if;
  if p_id is null or not exists (select 1 from public.profiles p where p.id = p_id) then
    raise exception 'NOT_FOUND';
  end if;
  if private.is_admin(p_id) then raise exception 'CANNOT_SANCTION_ADMIN'; end if;
  if days not in (1, 3, 7, 30) then raise exception 'BAD_DURATION'; end if;
  reason := private.moderation_reason(p_reason, true);
  if exists (select 1 from public.account_sanctions s where s.user_id = p_id and s.kind = 'ban') then
    raise exception 'ALREADY_BANNED';
  end if;
  until_at := now() + make_interval(days => days);
  insert into public.account_sanctions(user_id, kind, until, reason, created_at, created_by)
  values (p_id, 'suspend', until_at, reason, now(), actor)
  on conflict (user_id) do update
    set kind = 'suspend', until = excluded.until, reason = excluded.reason,
        created_at = now(), created_by = actor;
  insert into public.moderation_actions(user_id, actor_id, action, until, reason)
  values (p_id, actor, 'suspend', until_at, reason);
end
$$;

create or replace function public.admin_ban_user(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  reason text;
begin
  if not private.is_admin(actor) then raise exception 'NOT_ADMIN'; end if;
  if p_id is null or not exists (select 1 from public.profiles p where p.id = p_id) then
    raise exception 'NOT_FOUND';
  end if;
  if private.is_admin(p_id) then raise exception 'CANNOT_SANCTION_ADMIN'; end if;
  reason := private.moderation_reason(p_reason, true);
  insert into public.account_sanctions(user_id, kind, until, reason, created_at, created_by)
  values (p_id, 'ban', null, reason, now(), actor)
  on conflict (user_id) do update
    set kind = 'ban', until = null, reason = excluded.reason,
        created_at = now(), created_by = actor;
  insert into public.moderation_actions(user_id, actor_id, action, until, reason)
  values (p_id, actor, 'ban', null, reason);
end
$$;

create or replace function public.admin_unsuspend_user(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if not private.is_admin(actor) then raise exception 'NOT_ADMIN'; end if;
  if p_id is null then raise exception 'NOT_FOUND'; end if;
  delete from public.account_sanctions s
   where s.user_id = p_id and s.kind = 'suspend';
  if not found then raise exception 'NOT_SUSPENDED'; end if;
  insert into public.moderation_actions(user_id, actor_id, action, until, reason)
  values (p_id, actor, 'unsuspend', null, null);
end
$$;

create or replace function public.admin_unban_user(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if not private.is_admin(actor) then raise exception 'NOT_ADMIN'; end if;
  if p_id is null then raise exception 'NOT_FOUND'; end if;
  delete from public.account_sanctions s
   where s.user_id = p_id and s.kind = 'ban';
  if not found then raise exception 'NOT_BANNED'; end if;
  insert into public.moderation_actions(user_id, actor_id, action, until, reason)
  values (p_id, actor, 'unban', null, null);
end
$$;

revoke all on function public.admin_list_users(text, integer, integer, text) from public, anon;
revoke all on function public.admin_user_profile(uuid) from public, anon;
revoke all on function public.admin_suspend_user(uuid, integer, text) from public, anon;
revoke all on function public.admin_ban_user(uuid, text) from public, anon;
revoke all on function public.admin_unsuspend_user(uuid) from public, anon;
revoke all on function public.admin_unban_user(uuid) from public, anon;

grant execute on function public.admin_list_users(text, integer, integer, text) to authenticated, service_role;
grant execute on function public.admin_user_profile(uuid) to authenticated, service_role;
grant execute on function public.admin_suspend_user(uuid, integer, text) to authenticated, service_role;
grant execute on function public.admin_ban_user(uuid, text) to authenticated, service_role;
grant execute on function public.admin_unsuspend_user(uuid) to authenticated, service_role;
grant execute on function public.admin_unban_user(uuid) to authenticated, service_role;
