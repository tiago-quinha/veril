create or replace function public.grant_founding_pro()
returns trigger language plpgsql security definer set search_path = public as $function$
declare
  next_number integer;
  signed_up_with text;
  from_ip inet;
  net text;
  used integer;
begin
  if new.onboarding_completed is not true or old.onboarding_completed is true
     or old.founding_number is not null or old.stripe_subscription_id is not null then
    return new;
  end if;
  select coalesce(u.raw_app_meta_data->>'provider', 'email') into signed_up_with from auth.users u
  where u.id = new.id
    and u.created_at >= '2027-01-01T00:00:00Z'
    and coalesce(u.raw_app_meta_data->>'demo', '') <> 'true';
  if signed_up_with is null then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('founding_members'));
  select coalesce(max(founding_number), 0) + 1 into next_number from public.profiles;
  if next_number > 100 then
    return new;
  end if;

  -- Only for email sign-ups: a Google session is opened by our server, so its address is not the person's.
  if signed_up_with = 'email' then
    select s.ip into from_ip from auth.sessions s
    where s.user_id = new.id and s.ip is not null order by s.created_at limit 1;
  end if;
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
