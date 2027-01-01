-- The first 100 real accounts created from 2027 get PRO for 6 months.
alter table public.profiles add column if not exists founding_number integer unique;
alter table public.profiles add column if not exists ai_quota_month text;

create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer as $function$
begin
  if auth.role() <> 'service_role' then
    new.subscription_tier := old.subscription_tier;
    new.ai_quota_limit := old.ai_quota_limit;
    new.ai_quota_usage := old.ai_quota_usage;
    new.ai_quota_month := old.ai_quota_month;
    new.founding_number := old.founding_number;
    new.is_admin := old.is_admin;
    new.role := old.role;
    new.pro_expires_at := old.pro_expires_at;
    new.subscription_status := old.subscription_status;
    new.subscription_period_end := old.subscription_period_end;
    new.subscription_cancel_at_period_end := old.subscription_cancel_at_period_end;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
  end if;
  return new;
end;
$function$;

-- Granted when onboarding is finished, so demo accounts and empty sign-ups take no place.
-- The trigger name sorts after the protection trigger on purpose.
create or replace function public.grant_founding_pro()
returns trigger language plpgsql security definer set search_path = public as $function$
declare
  next_number integer;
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
  if next_number <= 100 then
    new.founding_number := next_number;
    new.subscription_tier := 'PRO';
    new.pro_expires_at := now() + interval '6 months';
  end if;
  return new;
end;
$function$;

revoke execute on function public.grant_founding_pro() from public, anon, authenticated;

drop trigger if exists trg_zz_grant_founding on public.profiles;
create trigger trg_zz_grant_founding before update on public.profiles
for each row execute function public.grant_founding_pro();

notify pgrst, 'reload schema';
