-- Mukwano Arcade · keep staff (admin) accounts out of public lists.
-- Already applied on the live database. Discover, my_likes and match_profile already skip admins via private.is_hidden().
-- This closes the remaining gaps: "Liked you" and liking someone from Plans.
-- Idempotent. Safe to re-apply.

create or replace function public.liked_me()
 returns table(id uuid, name text, age integer, town text, verified boolean, photo_url text)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  if not private.is_gold(auth.uid()) then
    return query select null::uuid, null::text, null::int, null::text, null::boolean, null::text
      from public.swipes s where s.target_id = auth.uid() and s.liked
       and not private.is_admin(s.swiper_id)
       and not exists (select 1 from public.swipes r where r.swiper_id = auth.uid() and r.target_id = s.swiper_id)
       and not private.is_blocked_between(auth.uid(), s.swiper_id);
    return;
  end if;
  return query select p.id, p.name, private.age_of(p.birthdate), p.town, p.verified, p.photo_url
    from public.swipes s join public.profiles p on p.id = s.swiper_id
    where s.target_id = auth.uid() and s.liked
      and not private.is_admin(p.id)
      and not exists (select 1 from public.swipes r where r.swiper_id = auth.uid() and r.target_id = s.swiper_id)
      and not private.is_blocked_between(auth.uid(), p.id);
end $function$;

create or replace function public.plans_can_like(pid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1
    from public.profiles p
    join public.profiles me on me.id = auth.uid()
    where p.id = pid
      and public.plans_encountered(pid)
      and p.photo_url is not null
      and not private.is_fake_hidden(p.id)
      and not private.is_admin(p.id)
      and p.gender = case me.seek when 'Men' then 'Man' else 'Woman' end
      and me.gender = case p.seek when 'Men' then 'Man' else 'Woman' end
      and private.age_of(p.birthdate) >= 18
      and not exists (select 1 from public.swipes s where s.swiper_id = me.id and s.target_id = p.id)
      and not private.is_blocked_between(me.id, p.id)
  );
$function$;
