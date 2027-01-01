-- Sign-up failed when someone else already had the same text before the "@".
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  handle text := COALESCE(
    NULLIF(new.raw_user_meta_data->>'username', ''),
    NULLIF(SPLIT_PART(COALESCE(new.email, ''), '@', 1), ''),
    'user'
  );
BEGIN
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = handle AND id <> new.id) THEN
    handle := handle || '-' || SUBSTR(REPLACE(new.id::text, '-', ''), 1, 8);
  END IF;

  INSERT INTO public.profiles (
    id, username, full_name, paycheck_keyword, role, is_admin,
    onboarding_completed, target_monthly_income, target_monthly_spend,
    currency, language, subscription_tier, ai_provider, custom_api_key,
    decay_weight, ai_quota_usage, ai_quota_limit, projection_overrides
  )
  VALUES (
    new.id, handle, COALESCE(new.raw_user_meta_data->>'full_name', ''), 'SALARY', 'user', false,
    false, 2500, 1500,
    'EUR', 'en-US',
    CASE WHEN NOW() <= '2026-08-31 23:59:59+00'::timestamptz THEN 'PRO' ELSE 'FREE' END,
    'gemini', '',
    0.12, 0, 100, '[]'::jsonb
  )
  ON CONFLICT (id) DO UPDATE SET
    subscription_tier = CASE
      WHEN NOW() <= '2026-08-31 23:59:59+00'::timestamptz AND (profiles.subscription_tier IS NULL OR profiles.subscription_tier = 'FREE' OR profiles.subscription_tier = 'free') THEN 'PRO'
      ELSE profiles.subscription_tier
    END;
  RETURN new;
END;
$function$;

NOTIFY pgrst, 'reload schema';
