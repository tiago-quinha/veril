-- Table for sent alerts. Not used yet: the app keeps them in profiles.notification_preferences.
CREATE TABLE IF NOT EXISTS public.sent_alerts (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  alert_key text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, alert_key)
);
ALTER TABLE public.sent_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sent_alerts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sent_alerts TO service_role;

-- A row written without an owner used to be given to one fixed account. Refuse it instead.
CREATE OR REPLACE FUNCTION public.set_user_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.user_id IS NULL THEN
    NEW.user_id := auth.uid();
  END IF;
  IF NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required';
  END IF;
  RETURN NEW;
END;
$function$;

-- Trigger functions are not meant to be called through the API
REVOKE EXECUTE ON FUNCTION public.set_user_id() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_profile_columns() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.protect_profile_columns() SET search_path = public;
ALTER FUNCTION public.increment_ai_quota(uuid, integer) SET search_path = public;

CREATE INDEX IF NOT EXISTS tracker_expense_category_idx ON public.tracker_expense (category_id);
CREATE INDEX IF NOT EXISTS budgets_category_idx ON public.budgets (category_id);
CREATE INDEX IF NOT EXISTS merchant_rules_category_idx ON public.merchant_rules (category_id);

NOTIFY pgrst, 'reload schema';
