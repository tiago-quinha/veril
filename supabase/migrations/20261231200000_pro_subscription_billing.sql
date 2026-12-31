-- Recurring PRO billing: expiry and Stripe subscription state.
-- Run this BEFORE deploying the code that writes these columns.
-- No existing row changes, and nobody gains or loses PRO.

alter table public.profiles
  -- PRO stops working after this moment. NULL on a PRO row means "no expiry",
  -- which is what every PRO account that predates this migration gets.
  add column if not exists pro_expires_at timestamptz,
  -- Last status Stripe reported (active, past_due, canceled, ...).
  add column if not exists subscription_status text,
  -- End of the last period the customer has paid for.
  add column if not exists subscription_period_end timestamptz,
  -- True when the subscription will not renew.
  add column if not exists subscription_cancel_at_period_end boolean not null default false;

-- Users may update their own profile row, and this existing trigger is what stops them
-- from changing protected fields. The first four were already protected.
create or replace function public.protect_profile_columns()
 returns trigger
 language plpgsql
 security definer
as $function$
begin
  -- If the caller is not the database service role, preserve original values for protected fields
  if auth.role() <> 'service_role' then
    new.subscription_tier := old.subscription_tier;
    new.ai_quota_limit := old.ai_quota_limit;
    new.is_admin := old.is_admin;
    new.role := old.role;
    -- Otherwise a user could extend their own PRO...
    new.pro_expires_at := old.pro_expires_at;
    new.subscription_status := old.subscription_status;
    new.subscription_period_end := old.subscription_period_end;
    new.subscription_cancel_at_period_end := old.subscription_cancel_at_period_end;
    -- ...or point their profile at another customer's billing.
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
  end if;
  return new;
end;
$function$;
