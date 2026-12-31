-- Only the server may count AI usage; users could reset their own quota.
revoke execute on function public.increment_ai_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.increment_ai_quota(uuid, integer) to service_role;

create or replace function public.protect_profile_columns()
returns trigger language plpgsql security definer as $function$
begin
  if auth.role() <> 'service_role' then
    new.subscription_tier := old.subscription_tier;
    new.ai_quota_limit := old.ai_quota_limit;
    new.ai_quota_usage := old.ai_quota_usage;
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

notify pgrst, 'reload schema';
