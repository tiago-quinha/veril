-- 1. Feedback is only written by the server, for someone who is signed in.
drop policy if exists "Users can insert their own feedback" on public.system_feedback;
revoke all on public.system_feedback from anon;
revoke insert, truncate, references, trigger on public.system_feedback from authenticated;

-- 2. A transaction, rule or budget can only point to a category of the same account.
create or replace function public.check_category_owner()
returns trigger language plpgsql security definer set search_path = public as $function$
begin
  if new.category_id is not null and exists (
    select 1 from public.categories c
    where c.id = new.category_id and c.user_id is not null and c.user_id <> new.user_id
  ) then
    raise exception 'category does not belong to this account' using errcode = '42501';
  end if;
  return new;
end;
$function$;
revoke execute on function public.check_category_owner() from public, anon, authenticated;

-- The names sort after trg_set_user_id, which fills in the owner
drop trigger if exists trg_zz_category_owner on public.tracker_expense;
create trigger trg_zz_category_owner before insert or update of category_id, user_id on public.tracker_expense
for each row execute function public.check_category_owner();
drop trigger if exists trg_zz_category_owner on public.merchant_rules;
create trigger trg_zz_category_owner before insert or update of category_id, user_id on public.merchant_rules
for each row execute function public.check_category_owner();
drop trigger if exists trg_zz_category_owner on public.budgets;
create trigger trg_zz_category_owner before insert or update of category_id, user_id on public.budgets
for each row execute function public.check_category_owner();

-- 3. One network cannot take the 100 founding places with made-up accounts.
-- Only a hash and a count are kept, with no link to any account.
create table if not exists public.founding_networks (
  network text primary key,
  places integer not null default 0
);
alter table public.founding_networks enable row level security;
revoke all on public.founding_networks from anon, authenticated;
grant select, insert, update, delete on public.founding_networks to service_role;

create or replace function public.grant_founding_pro()
returns trigger language plpgsql security definer set search_path = public as $function$
declare
  next_number integer;
  from_ip inet;
  net text;
  used integer;
begin
  if new.onboarding_completed is not true or old.onboarding_completed is true
     or old.founding_number is not null or old.stripe_subscription_id is not null then
    return new;
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = new.id
      and u.created_at >= '2027-01-01T00:00:00Z'
      and coalesce(u.raw_app_meta_data->>'demo', '') <> 'true'
  ) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('founding_members'));
  select coalesce(max(founding_number), 0) + 1 into next_number from public.profiles;
  if next_number > 100 then
    return new;
  end if;

  select s.ip into from_ip from auth.sessions s
  where s.user_id = new.id and s.ip is not null order by s.created_at limit 1;
  if from_ip is not null then
    -- An IPv6 home or phone owns a whole /64. Ten places leaves room for shared mobile addresses.
    net := md5(host(network(set_masklen(from_ip, case when family(from_ip) = 6 then 64 else 32 end))));
    select places into used from public.founding_networks where network = net;
    if coalesce(used, 0) >= 10 then
      return new;
    end if;
    insert into public.founding_networks (network, places) values (net, 1)
    on conflict (network) do update set places = public.founding_networks.places + 1;
  end if;

  new.founding_number := next_number;
  new.subscription_tier := 'PRO';
  new.pro_expires_at := now() + interval '6 months';
  return new;
end;
$function$;
revoke execute on function public.grant_founding_pro() from public, anon, authenticated;

notify pgrst, 'reload schema';
