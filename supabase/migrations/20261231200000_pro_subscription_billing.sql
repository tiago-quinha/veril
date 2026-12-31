-- Recurring PRO billing: expiry and Stripe subscription state.
-- Run this BEFORE deploying the code that writes these columns.
-- Additive only: no existing row changes, and nobody gains or loses PRO.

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
