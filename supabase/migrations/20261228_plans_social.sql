-- Mukwano Arcade · Plans social tab
-- Idempotent. Apply this file in the Supabase SQL editor BEFORE merging the PR.
-- Does not change Discover matching, profiles RLS, or existing chat tables.
-- The notify Edge Function must be redeployed separately so it accepts types "prompt" and "plan_join".

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function private.kampala_week_start(ts timestamptz default now())
returns date
language sql
stable
set search_path = public
as $$
  select (date_trunc('week', ts at time zone 'Africa/Kampala'))::date;
$$;

create or replace function private.is_verified_adult(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null
     and exists (
       select 1 from public.profiles p
       where p.id = uid
         and p.verified
         and private.age_of(p.birthdate) >= 18
     );
$$;

create or replace function private.is_fake_hidden(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null
     and (select count(distinct reporter_id)
            from public.reports
           where reported_id = uid
             and reason = 'Fake profile'
             and status = 'open') >= 3;
$$;

create or replace function private.plans_interest_ok(interest text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select interest in (
    'Music', 'Church', 'Football', 'Cooking', 'Travel', 'Business', 'Movies', 'Fitness',
    'Road Trips', 'Cafes & Food', 'Reading', 'Tech', 'Photography', 'Fashion', 'Comedy',
    'Nature & Hiking', 'Dancing', 'Gaming', 'Art & Culture', 'Volunteering'
  );
$$;

revoke all on function private.kampala_week_start(timestamptz) from public, anon, authenticated;
revoke all on function private.is_verified_adult(uuid) from public, anon, authenticated;
revoke all on function private.is_fake_hidden(uuid) from public, anon, authenticated;
revoke all on function private.plans_interest_ok(text) from public, anon, authenticated;

-- Public wrappers used by RLS (authenticated must be able to execute these).
create or replace function public.plans_viewer_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and exists (select 1 from public.profiles where id = auth.uid())
     and not private.is_fake_hidden(auth.uid());
$$;

create or replace function public.plans_person_visible(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select pid is not null
     and public.plans_viewer_ok()
     and exists (select 1 from public.profiles p where p.id = pid)
     and not private.is_fake_hidden(pid)
     and (pid = auth.uid() or not private.is_blocked_between(auth.uid(), pid));
$$;

revoke all on function public.plans_viewer_ok() from public, anon;
revoke all on function public.plans_person_visible(uuid) from public, anon;
grant execute on function public.plans_viewer_ok() to authenticated, service_role;
grant execute on function public.plans_person_visible(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Reports: optional subject so a prompt answer, plan, or group message can be reported
-- ---------------------------------------------------------------------------

alter table public.reports add column if not exists subject_kind text;
alter table public.reports add column if not exists subject_id bigint;

alter table public.reports drop constraint if exists reports_subject_kind_check;
alter table public.reports
  add constraint reports_subject_kind_check
  check (subject_kind is null or subject_kind in ('prompt_answer', 'plan', 'plan_message'));

alter table public.reports drop constraint if exists reports_subject_pair_check;
alter table public.reports
  add constraint reports_subject_pair_check
  check ((subject_kind is null and subject_id is null) or (subject_kind is not null and subject_id is not null));

create unique index if not exists reports_subject_once
  on public.reports (reporter_id, subject_kind, subject_id)
  where subject_kind is not null;

create index if not exists reports_subject_lookup
  on public.reports (subject_kind, subject_id)
  where subject_kind is not null;

drop policy if exists "reports insert" on public.reports;
create policy "reports insert" on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'open'
    and subject_kind is null
    and subject_id is null
  );

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.weekly_prompts (
  id bigint generated always as identity primary key,
  question text not null,
  week_start date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint weekly_prompts_question_len check (char_length(btrim(question)) between 8 and 160),
  constraint weekly_prompts_week_unique unique (week_start)
);

create table if not exists public.prompt_answers (
  id bigint generated always as identity primary key,
  prompt_id bigint not null references public.weekly_prompts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint prompt_answers_body_len check (char_length(btrim(body)) between 1 and 180),
  constraint prompt_answers_once unique (prompt_id, user_id)
);

create table if not exists public.plans (
  id bigint generated always as identity primary key,
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  interest text not null,
  starts_at timestamptz not null,
  place text not null,
  capacity integer not null default 6,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  constraint plans_title_len check (char_length(btrim(title)) between 3 and 80),
  constraint plans_place_len check (char_length(btrim(place)) between 3 and 80),
  constraint plans_capacity_bounds check (capacity between 2 and 20),
  constraint plans_status_ok check (status in ('open', 'cancelled', 'removed')),
  constraint plans_interest_ok check (private.plans_interest_ok(interest))
);

create table if not exists public.plan_members (
  plan_id bigint not null references public.plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);

-- One row per person per plan, so leave-and-rejoin cannot spam the host.
create table if not exists public.plan_join_alerts (
  id bigint generated always as identity primary key,
  plan_id bigint not null references public.plans(id) on delete cascade,
  joiner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint plan_join_alerts_once unique (plan_id, joiner_id)
);

create table if not exists public.plan_messages (
  id bigint generated always as identity primary key,
  plan_id bigint not null references public.plans(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint plan_messages_body_len check (char_length(btrim(body)) between 1 and 1000)
);

create index if not exists prompt_answers_prompt_created_idx on public.prompt_answers (prompt_id, created_at desc);
create index if not exists prompt_answers_user_idx on public.prompt_answers (user_id);
create index if not exists plans_starts_idx on public.plans (starts_at);
create index if not exists plans_host_idx on public.plans (host_id);
create index if not exists plans_interest_idx on public.plans (interest);
create index if not exists plan_members_user_idx on public.plan_members (user_id);
create index if not exists plan_join_alerts_plan_idx on public.plan_join_alerts (plan_id);
create index if not exists plan_join_alerts_joiner_idx on public.plan_join_alerts (joiner_id);
create index if not exists plan_messages_plan_created_idx on public.plan_messages (plan_id, created_at);
create index if not exists plan_messages_sender_idx on public.plan_messages (sender_id);
create index if not exists weekly_prompts_created_by_idx on public.weekly_prompts (created_by);

alter table public.weekly_prompts enable row level security;
alter table public.prompt_answers enable row level security;
alter table public.plans enable row level security;
alter table public.plan_members enable row level security;
alter table public.plan_join_alerts enable row level security;
alter table public.plan_messages enable row level security;

revoke all on table public.weekly_prompts from public, anon, authenticated;
revoke all on table public.prompt_answers from public, anon, authenticated;
revoke all on table public.plans from public, anon, authenticated;
revoke all on table public.plan_members from public, anon, authenticated;
revoke all on table public.plan_join_alerts from public, anon, authenticated;
revoke all on table public.plan_messages from public, anon, authenticated;

grant select on table public.weekly_prompts to authenticated;
grant select on table public.prompt_answers to authenticated;
grant select on table public.plans to authenticated;
grant select on table public.plan_members to authenticated;
grant select on table public.plan_messages to authenticated;
grant select, insert, update, delete on table public.weekly_prompts to service_role;
grant select, insert, update, delete on table public.prompt_answers to service_role;
grant select, insert, update, delete on table public.plans to service_role;
grant select, insert, update, delete on table public.plan_members to service_role;
grant select, insert, update, delete on table public.plan_join_alerts to service_role;
grant select, insert, update, delete on table public.plan_messages to service_role;

-- Membership helper after tables exist
create or replace function public.is_plan_member(p_plan_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and exists (
       select 1 from public.plan_members m
       where m.plan_id = p_plan_id and m.user_id = auth.uid()
     );
$$;

revoke all on function public.is_plan_member(bigint) from public, anon;
grant execute on function public.is_plan_member(bigint) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

drop policy if exists "weekly prompts read" on public.weekly_prompts;
create policy "weekly prompts read" on public.weekly_prompts
  for select to authenticated
  using (public.plans_viewer_ok());

drop policy if exists "prompt answers read" on public.prompt_answers;
create policy "prompt answers read" on public.prompt_answers
  for select to authenticated
  using (
    removed_at is null
    and public.plans_person_visible(user_id)
  );

drop policy if exists "plans read" on public.plans;
create policy "plans read" on public.plans
  for select to authenticated
  using (
    public.plans_viewer_ok()
    and public.plans_person_visible(host_id)
    and (
      status = 'open'
      or public.is_plan_member(id)
      or host_id = (select auth.uid())
      or (select public.am_i_admin())
    )
  );

drop policy if exists "plan members read" on public.plan_members;
create policy "plan members read" on public.plan_members
  for select to authenticated
  using (
    public.plans_person_visible(user_id)
    and (
      (select public.am_i_admin())
      or public.is_plan_member(plan_id)
      -- Non-members may see only the host row, never the rest of the attendee list.
      or exists (
        select 1 from public.plans p
        where p.id = plan_id
          and p.host_id = user_id
          and p.status = 'open'
          and public.plans_person_visible(p.host_id)
      )
    )
  );

drop policy if exists "plan messages read" on public.plan_messages;
create policy "plan messages read" on public.plan_messages
  for select to authenticated
  using (
    removed_at is null
    and public.is_plan_member(plan_id)
    and public.plans_person_visible(sender_id)
  );

-- Writes go through SECURITY DEFINER RPCs so capacity, verification, blocks,
-- rate limits, and chat closing are enforced in one place.

-- ---------------------------------------------------------------------------
-- Write guards
-- ---------------------------------------------------------------------------

create or replace function private.prompt_answers_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare recent int;
begin
  if not private.is_verified_adult(new.user_id) then
    raise exception 'NOT_VERIFIED' using hint = 'Verify your selfie to answer this week''s question.';
  end if;
  if private.is_fake_hidden(new.user_id) then
    raise exception 'HIDDEN';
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

create or replace function private.plans_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare recent int;
begin
  if tg_op = 'INSERT' then
    if not private.is_verified_adult(new.host_id) then
      raise exception 'NOT_VERIFIED' using hint = 'Verify your selfie to create a plan.';
    end if;
    if private.is_fake_hidden(new.host_id) then
      raise exception 'HIDDEN';
    end if;
    if new.starts_at <= now() then
      raise exception 'BAD_TIME' using hint = 'Pick a day and time that has not already passed.';
    end if;
    if new.starts_at > now() + interval '60 days' then
      raise exception 'BAD_TIME' using hint = 'Plans can be at most 60 days ahead.';
    end if;
    perform pg_advisory_xact_lock(hashtext('plan:' || new.host_id::text));
    select count(*) into recent from public.plans
     where host_id = new.host_id and created_at > now() - interval '1 day';
    if recent >= 5 then
      raise exception 'RATE_LIMIT' using hint = 'Max 5 new plans a day.';
    end if;
    new.title := btrim(new.title);
    new.place := btrim(new.place);
    new.created_at := now();
    new.status := 'open';
  end if;
  return new;
end
$$;

create or replace function private.plans_add_host()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.plan_members(plan_id, user_id) values (new.id, new.host_id)
  on conflict do nothing;
  return new;
end
$$;

create or replace function private.plan_members_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare p public.plans; n int;
begin
  select * into p from public.plans where id = new.plan_id for update;
  if p.id is null then raise exception 'NO_PLAN'; end if;
  if p.status <> 'open' then raise exception 'PLAN_CLOSED'; end if;
  if new.user_id <> p.host_id and p.starts_at <= now() then raise exception 'PLAN_STARTED'; end if;
  if not private.is_verified_adult(new.user_id) then
    raise exception 'NOT_VERIFIED' using hint = 'Verify your selfie to join a plan.';
  end if;
  if private.is_fake_hidden(new.user_id) or private.is_fake_hidden(p.host_id) then
    raise exception 'HIDDEN';
  end if;
  if new.user_id <> p.host_id and private.is_blocked_between(new.user_id, p.host_id) then
    raise exception 'BLOCKED';
  end if;
  perform pg_advisory_xact_lock(hashtext('join:' || new.plan_id::text));
  select count(*) into n from public.plan_members where plan_id = new.plan_id;
  if n >= p.capacity then
    raise exception 'PLAN_FULL' using hint = 'This plan is full.';
  end if;
  new.joined_at := now();
  return new;
end
$$;

create or replace function private.plan_messages_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare p public.plans; recent int;
begin
  select * into p from public.plans where id = new.plan_id;
  if p.id is null then raise exception 'NO_PLAN'; end if;
  if p.status <> 'open' then raise exception 'CHAT_CLOSED'; end if;
  if now() >= p.starts_at + interval '1 day' then
    raise exception 'CHAT_CLOSED' using hint = 'This group chat closed one day after the meetup.';
  end if;
  if not exists (select 1 from public.plan_members where plan_id = new.plan_id and user_id = new.sender_id) then
    raise exception 'NOT_MEMBER';
  end if;
  if not private.is_verified_adult(new.sender_id) then
    raise exception 'NOT_VERIFIED' using hint = 'Verify your selfie to post in the group chat.';
  end if;
  if private.is_fake_hidden(new.sender_id) then
    raise exception 'HIDDEN';
  end if;
  perform pg_advisory_xact_lock(hashtext('pmsg:' || new.sender_id::text));
  select count(*) into recent from public.plan_messages
   where sender_id = new.sender_id and created_at > now() - interval '1 minute';
  if recent >= 20 then
    raise exception 'RATE_LIMIT' using hint = 'Max 20 messages a minute.';
  end if;
  new.body := btrim(new.body);
  new.created_at := now();
  new.removed_at := null;
  return new;
end
$$;

drop trigger if exists prompt_answers_guard on public.prompt_answers;
create trigger prompt_answers_guard
  before insert on public.prompt_answers
  for each row execute function private.prompt_answers_guard();

drop trigger if exists plans_guard on public.plans;
create trigger plans_guard
  before insert on public.plans
  for each row execute function private.plans_guard();

drop trigger if exists plans_add_host on public.plans;
create trigger plans_add_host
  after insert on public.plans
  for each row execute function private.plans_add_host();

drop trigger if exists plan_members_guard on public.plan_members;
create trigger plan_members_guard
  before insert on public.plan_members
  for each row execute function private.plan_members_guard();

drop trigger if exists plan_messages_guard on public.plan_messages;
create trigger plan_messages_guard
  before insert on public.plan_messages
  for each row execute function private.plan_messages_guard();

revoke all on function private.prompt_answers_guard() from public, anon, authenticated;
revoke all on function private.plans_guard() from public, anon, authenticated;
revoke all on function private.plans_add_host() from public, anon, authenticated;
revoke all on function private.plan_members_guard() from public, anon, authenticated;
revoke all on function private.plan_messages_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Push: new weekly prompt, and a host alert when someone joins a plan
-- ---------------------------------------------------------------------------

create or replace function private.on_plan_join_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare host uuid; alert_id bigint;
begin
  select host_id into host from public.plans where id = new.plan_id;
  if host is null or host = new.user_id then
    return null;
  end if;
  if private.is_blocked_between(host, new.user_id)
     or private.is_fake_hidden(host)
     or private.is_fake_hidden(new.user_id) then
    return null;
  end if;
  insert into public.plan_join_alerts(plan_id, joiner_id)
  values (new.plan_id, new.user_id)
  on conflict (plan_id, joiner_id) do nothing
  returning id into alert_id;
  if alert_id is not null then
    perform private.notify_push('plan_join', alert_id);
  end if;
  return null;
end
$$;

drop trigger if exists plan_members_join_push on public.plan_members;
create trigger plan_members_join_push
  after insert on public.plan_members
  for each row execute function private.on_plan_join_push();

revoke all on function private.on_plan_join_push() from public, anon, authenticated;


create or replace function private.on_prompt_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform private.notify_push('prompt', new.id);
  return null;
end
$$;

drop trigger if exists weekly_prompts_push on public.weekly_prompts;
create trigger weekly_prompts_push
  after insert on public.weekly_prompts
  for each row execute function private.on_prompt_push();

revoke all on function private.on_prompt_push() from public, anon, authenticated;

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
    select s.swiper_id into actor from public.swipes s
     where (s.swiper_id, s.target_id) in ((m.user_a, m.user_b), (m.user_b, m.user_a)) and s.liked
     order by s.created_at desc limit 1;
    who := array_remove(array[m.user_a, m.user_b], actor);
    t := 'You have a new match 💛'; b := 'Open Mukwano Arcade to say hello.'; u := '/?open=matches'; g := 'match-' || m.id;
  elsif p_type = 'message' then
    select * into msg from public.messages where id = p_id;
    if msg.id is null then return; end if;
    select * into m from public.matches where id = msg.match_id;
    if m.id is null or private.is_blocked_between(m.user_a, m.user_b) then return; end if;
    who := array[case when m.user_a = msg.sender_id then m.user_b else m.user_a end];
    t := coalesce((select name from public.profiles where id = msg.sender_id), 'Someone') || ' sent you a message';
    b := 'Tap to read it.'; u := '/?open=chat&m=' || m.id; g := 'chat-' || m.id;
  elsif p_type = 'verify' then
    if not exists (select 1 from public.verifications where id = p_id and status = 'pending') then return; end if;
    select array_agg(user_id) into who from public.admins;
    t := 'New selfie to review'; b := 'Someone is waiting to be verified.'; u := '/?open=admin'; g := 'verify';
  elsif p_type = 'prompt' then
    if not exists (select 1 from public.weekly_prompts where id = p_id) then return; end if;
    select array_agg(distinct s.user_id) into who from public.push_subscriptions s;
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
         or private.is_fake_hidden(alert.joiner_id) then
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
    from public.push_subscriptions s where s.user_id = any(who);
end
$$;

revoke all on function public.push_job(text, bigint, text) from public, anon, authenticated;
grant execute on function public.push_job(text, bigint, text) to service_role;

-- ---------------------------------------------------------------------------
-- Feed and actions
-- ---------------------------------------------------------------------------

create or replace function public.plans_current_prompt()
returns table(id bigint, question text, week_start date, created_at timestamptz, my_answer text)
language sql
stable
security definer
set search_path = public
as $$
  select w.id, w.question, w.week_start, w.created_at,
         (select a.body from public.prompt_answers a
           where a.prompt_id = w.id and a.user_id = auth.uid() and a.removed_at is null)
  from public.weekly_prompts w
  where public.plans_viewer_ok()
    and w.week_start = private.kampala_week_start()
  limit 1;
$$;

create or replace function public.plans_prompt_answers()
returns table(
  id bigint, user_id uuid, name text, age integer, town text, verified boolean,
  photo_url text, body text, created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url, a.body, a.created_at
  from public.prompt_answers a
  join public.weekly_prompts w on w.id = a.prompt_id
  join public.profiles p on p.id = a.user_id
  where public.plans_viewer_ok()
    and w.week_start = private.kampala_week_start()
    and a.removed_at is null
    and public.plans_person_visible(p.id)
    and private.is_verified_adult(p.id)
  order by a.created_at desc
  limit 100;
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

create or replace function public.plans_list_meetups()
returns table(
  id bigint, host_id uuid, host_name text, host_age integer, host_photo text, host_verified boolean,
  title text, interest text, starts_at timestamptz, place text, capacity integer,
  member_count integer, joined boolean, mine boolean, interest_match boolean, status text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.host_id, h.name, private.age_of(h.birthdate), h.photo_url, h.verified,
         p.title, p.interest, p.starts_at, p.place, p.capacity,
         (select count(*)::int from public.plan_members m where m.plan_id = p.id),
         exists (select 1 from public.plan_members m where m.plan_id = p.id and m.user_id = auth.uid()),
         p.host_id = auth.uid(),
         exists (
           select 1 from public.profiles me
           where me.id = auth.uid() and p.interest = any(me.interests)
         ),
         p.status
  from public.plans p
  join public.profiles h on h.id = p.host_id
  where public.plans_viewer_ok()
    and public.plans_person_visible(p.host_id)
    and p.status = 'open'
    and p.starts_at + interval '1 day' > now()
    and not exists (
      select 1 from public.plan_members m
      where m.plan_id = p.id
        and m.user_id <> auth.uid()
        and private.is_blocked_between(auth.uid(), m.user_id)
        and m.user_id = p.host_id
    )
  order by
    exists (select 1 from public.profiles me where me.id = auth.uid() and p.interest = any(me.interests)) desc,
    p.starts_at asc
  limit 80;
$$;

create or replace function public.create_meetup(
  p_title text, p_interest text, p_starts_at timestamptz, p_place text, p_capacity integer default 6
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid(); nid bigint;
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  insert into public.plans(host_id, title, interest, starts_at, place, capacity)
  values (me, p_title, p_interest, p_starts_at, p_place, coalesce(p_capacity, 6))
  returning id into nid;
  return nid;
end
$$;

create or replace function public.join_meetup(p_plan_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  insert into public.plan_members(plan_id, user_id) values (p_plan_id, me)
  on conflict do nothing;
end
$$;

create or replace function public.leave_meetup(p_plan_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid(); host uuid;
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  select host_id into host from public.plans where id = p_plan_id;
  if host is null then raise exception 'NO_PLAN'; end if;
  if host = me then raise exception 'HOST_MUST_CANCEL'; end if;
  delete from public.plan_members where plan_id = p_plan_id and user_id = me;
end
$$;

create or replace function public.cancel_meetup(p_plan_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  update public.plans set status = 'cancelled'
   where id = p_plan_id and host_id = me and status = 'open';
  if not found then raise exception 'NOT_HOST'; end if;
end
$$;

create or replace function public.meetup_detail(p_plan_id bigint)
returns table(
  id bigint, host_id uuid, title text, interest text, starts_at timestamptz, place text,
  capacity integer, status text, member_count integer, joined boolean, mine boolean,
  chat_open boolean, meetup_done boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.host_id, p.title, p.interest, p.starts_at, p.place, p.capacity, p.status,
         (select count(*)::int from public.plan_members m where m.plan_id = p.id),
         public.is_plan_member(p.id),
         p.host_id = auth.uid(),
         p.status = 'open' and now() < p.starts_at + interval '1 day' and public.is_plan_member(p.id),
         now() >= p.starts_at
  from public.plans p
  where p.id = p_plan_id
    and public.plans_viewer_ok()
    and public.plans_person_visible(p.host_id)
    and (p.status = 'open' or public.is_plan_member(p.id) or p.host_id = auth.uid() or public.am_i_admin());
$$;

create or replace function public.meetup_attendees(p_plan_id bigint)
returns table(id uuid, name text, age integer, town text, verified boolean, photo_url text, host boolean)
language sql
stable
security definer
set search_path = public
as $$
  select pr.id, pr.name, private.age_of(pr.birthdate), pr.town, pr.verified, pr.photo_url, pr.id = p.host_id
  from public.plans p
  join public.plan_members m on m.plan_id = p.id
  join public.profiles pr on pr.id = m.user_id
  where p.id = p_plan_id
    and public.plans_viewer_ok()
    and public.plans_person_visible(p.host_id)
    and public.plans_person_visible(pr.id)
    and (p.status = 'open' or public.is_plan_member(p.id) or p.host_id = auth.uid() or public.am_i_admin())
    and (
      public.is_plan_member(p.id)
      or public.am_i_admin()
      or pr.id = p.host_id
    )
  order by (pr.id = p.host_id) desc, m.joined_at;
$$;

create or replace function public.meetup_messages(p_plan_id bigint)
returns table(id bigint, sender_id uuid, sender_name text, body text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select msg.id, msg.sender_id, pr.name, msg.body, msg.created_at
  from public.plan_messages msg
  join public.profiles pr on pr.id = msg.sender_id
  where msg.plan_id = p_plan_id
    and msg.removed_at is null
    and public.is_plan_member(p_plan_id)
    and public.plans_person_visible(msg.sender_id)
  order by msg.created_at
  limit 200;
$$;

create or replace function public.send_plan_message(p_plan_id bigint, p_body text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid(); nid bigint;
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  insert into public.plan_messages(plan_id, sender_id, body)
  values (p_plan_id, me, p_body)
  returning id into nid;
  return nid;
end
$$;

-- Profile opened from Plans: same public fields Discover already exposes.
create or replace function public.plans_encountered(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select pid is not null and pid <> auth.uid() and public.plans_person_visible(pid) and (
    exists (
      select 1 from public.prompt_answers a
      join public.weekly_prompts w on w.id = a.prompt_id
      where a.user_id = pid and a.removed_at is null
        and w.week_start = private.kampala_week_start()
    )
    or exists (
      select 1 from public.plans p
      where p.host_id = pid and p.status = 'open' and public.plans_person_visible(p.host_id)
    )
    or exists (
      -- Fellow attendees are an encounter only after the viewer has joined that plan.
      select 1 from public.plan_members m
      join public.plans p on p.id = m.plan_id
      where m.user_id = pid
        and public.is_plan_member(p.id)
    )
    or exists (
      select 1 from public.plan_messages msg
      where msg.sender_id = pid
        and msg.removed_at is null
        and public.is_plan_member(msg.plan_id)
    )
  );
$$;

create or replace function public.plans_profile(pid uuid)
returns table(id uuid, name text, age integer, town text, verified boolean, photo_url text, bio text, interests text[], intent text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url, p.bio, p.interests, p.intent
  from public.profiles p
  where p.id = pid
    and public.plans_encountered(pid)
    and not private.is_fake_hidden(p.id)
    and not private.is_blocked_between(auth.uid(), p.id);
$$;

-- Like is offered only when Discover would also show this person to the viewer.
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
      and p.gender = case me.seek when 'Men' then 'Man' else 'Woman' end
      and me.gender = case p.seek when 'Men' then 'Man' else 'Woman' end
      and private.age_of(p.birthdate) >= 18
      and not exists (select 1 from public.swipes s where s.swiper_id = me.id and s.target_id = p.id)
      and not private.is_blocked_between(me.id, p.id)
  );
$$;

create or replace function public.report_plans_item(p_kind text, p_id bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid(); target uuid;
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_reason is null or char_length(btrim(p_reason)) < 1 or char_length(p_reason) > 200 then
    raise exception 'BAD_REASON';
  end if;
  if p_kind = 'prompt_answer' then
    select user_id into target from public.prompt_answers where id = p_id and removed_at is null;
  elsif p_kind = 'plan' then
    select host_id into target from public.plans where id = p_id and status <> 'removed';
  elsif p_kind = 'plan_message' then
    select sender_id into target from public.plan_messages where id = p_id and removed_at is null;
    if target is not null and not public.is_plan_member((select plan_id from public.plan_messages where id = p_id)) then
      raise exception 'NOT_MEMBER';
    end if;
  else
    raise exception 'BAD_KIND';
  end if;
  if target is null then raise exception 'NOT_FOUND'; end if;
  if target = me then raise exception 'CANNOT_REPORT_SELF'; end if;
  if not public.plans_person_visible(target) then raise exception 'NOT_FOUND'; end if;
  insert into public.reports(reporter_id, reported_id, reason, status, subject_kind, subject_id)
  values (me, target, btrim(p_reason), 'open', p_kind, p_id)
  on conflict (reporter_id, subject_kind, subject_id) where subject_kind is not null do nothing;
end
$$;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------

create or replace function public.admin_publish_prompt(p_question text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare me uuid := auth.uid(); nid bigint; wk date := private.kampala_week_start();
begin
  if not private.is_admin(me) then raise exception 'NOT_ADMIN'; end if;
  if p_question is null or char_length(btrim(p_question)) < 8 or char_length(btrim(p_question)) > 160 then
    raise exception 'BAD_QUESTION';
  end if;
  insert into public.weekly_prompts(question, week_start, created_by)
  values (btrim(p_question), wk, me)
  on conflict (week_start) do update
    set question = excluded.question
  returning id into nid;
  return nid;
end
$$;

drop function if exists public.admin_reports();
create function public.admin_reports()
returns table(
  id bigint, reporter_id uuid, reporter_name text, reported_id uuid, reported_name text,
  reported_verified boolean, reason text, status text, created_at timestamptz,
  subject_kind text, subject_id bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  return query select r.id, r.reporter_id, a.name, r.reported_id, b.name, b.verified, r.reason, r.status, r.created_at,
                      r.subject_kind, r.subject_id
    from public.reports r
    left join public.profiles a on a.id = r.reporter_id
    left join public.profiles b on b.id = r.reported_id
    order by (r.status = 'open') desc, r.created_at desc
    limit 500;
end
$$;

create or replace function public.admin_plans_queue()
returns table(kind text, id bigint, author_id uuid, author_name text, body text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  return query
    select 'prompt_answer'::text, a.id, a.user_id, p.name, a.body, a.created_at
      from public.prompt_answers a
      left join public.profiles p on p.id = a.user_id
     where a.removed_at is null
    union all
    select 'plan'::text, pl.id, pl.host_id, p.name, pl.title || ' · ' || pl.place, pl.created_at
      from public.plans pl
      left join public.profiles p on p.id = pl.host_id
     where pl.status = 'open'
    union all
    select 'plan_message'::text, m.id, m.sender_id, p.name, m.body, m.created_at
      from public.plan_messages m
      left join public.profiles p on p.id = m.sender_id
     where m.removed_at is null
    order by 6 desc
    limit 200;
end
$$;

create or replace function public.admin_remove_plans_item(p_kind text, p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not private.is_admin(auth.uid()) then raise exception 'NOT_ADMIN'; end if;
  if p_kind = 'prompt_answer' then
    update public.prompt_answers set removed_at = now() where id = p_id and removed_at is null;
  elsif p_kind = 'plan' then
    update public.plans set status = 'removed' where id = p_id and status <> 'removed';
  elsif p_kind = 'plan_message' then
    update public.plan_messages set removed_at = now() where id = p_id and removed_at is null;
  else
    raise exception 'BAD_KIND';
  end if;
  if not found then raise exception 'NOT_FOUND'; end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Grants for RPCs
-- ---------------------------------------------------------------------------

revoke all on function public.plans_current_prompt() from public, anon;
revoke all on function public.plans_prompt_answers() from public, anon;
revoke all on function public.answer_weekly_prompt(text) from public, anon;
revoke all on function public.plans_list_meetups() from public, anon;
revoke all on function public.create_meetup(text, text, timestamptz, text, integer) from public, anon;
revoke all on function public.join_meetup(bigint) from public, anon;
revoke all on function public.leave_meetup(bigint) from public, anon;
revoke all on function public.cancel_meetup(bigint) from public, anon;
revoke all on function public.meetup_detail(bigint) from public, anon;
revoke all on function public.meetup_attendees(bigint) from public, anon;
revoke all on function public.meetup_messages(bigint) from public, anon;
revoke all on function public.send_plan_message(bigint, text) from public, anon;
revoke all on function public.plans_encountered(uuid) from public, anon;
revoke all on function public.plans_profile(uuid) from public, anon;
revoke all on function public.plans_can_like(uuid) from public, anon;
revoke all on function public.report_plans_item(text, bigint, text) from public, anon;
revoke all on function public.admin_publish_prompt(text) from public, anon;
revoke all on function public.admin_reports() from public, anon;
revoke all on function public.admin_plans_queue() from public, anon;
revoke all on function public.admin_remove_plans_item(text, bigint) from public, anon;

grant execute on function public.plans_current_prompt() to authenticated, service_role;
grant execute on function public.plans_prompt_answers() to authenticated, service_role;
grant execute on function public.answer_weekly_prompt(text) to authenticated, service_role;
grant execute on function public.plans_list_meetups() to authenticated, service_role;
grant execute on function public.create_meetup(text, text, timestamptz, text, integer) to authenticated, service_role;
grant execute on function public.join_meetup(bigint) to authenticated, service_role;
grant execute on function public.leave_meetup(bigint) to authenticated, service_role;
grant execute on function public.cancel_meetup(bigint) to authenticated, service_role;
grant execute on function public.meetup_detail(bigint) to authenticated, service_role;
grant execute on function public.meetup_attendees(bigint) to authenticated, service_role;
grant execute on function public.meetup_messages(bigint) to authenticated, service_role;
grant execute on function public.send_plan_message(bigint, text) to authenticated, service_role;
grant execute on function public.plans_encountered(uuid) to authenticated, service_role;
grant execute on function public.plans_profile(uuid) to authenticated, service_role;
grant execute on function public.plans_can_like(uuid) to authenticated, service_role;
grant execute on function public.report_plans_item(text, bigint, text) to authenticated, service_role;
grant execute on function public.admin_publish_prompt(text) to authenticated, service_role;
grant execute on function public.admin_reports() to authenticated, service_role;
grant execute on function public.admin_plans_queue() to authenticated, service_role;
grant execute on function public.admin_remove_plans_item(text, bigint) to authenticated, service_role;

-- Realtime for group chat, matching the existing messages feed.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.plan_messages;
    exception when duplicate_object then
      null;
    end;
  end if;
end
$$;

-- Account deletion already deletes auth.users; profiles cascade, and these tables
-- cascade from profiles. Prompt rows keep the question with created_by set to null.
