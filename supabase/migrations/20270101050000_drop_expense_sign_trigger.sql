-- The app already decides the sign; this trigger turned refunds and received payments into expenses.
drop trigger if exists trigger_fix_expense_sign on public.tracker_expense;
drop function if exists public.fix_expense_sign();
notify pgrst, 'reload schema';
