-- Separate accounts shown as cards. The main account stays implicit (wallet_id is null).
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  style text not null default 'graphite',
  last4 text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  opening_balance numeric not null default 0,
  opening_date timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Which account each banking app belongs to. wallet_id null means the main account.
create table if not exists public.wallet_routes (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_app text not null,
  wallet_id uuid references public.wallets(id) on delete cascade,
  primary key (user_id, source_app)
);

alter table public.tracker_expense add column if not exists wallet_id uuid references public.wallets(id) on delete set null;
alter table public.tracker_expense add column if not exists source_app text;
create index if not exists tracker_expense_wallet_idx on public.tracker_expense (user_id, wallet_id);

alter table public.wallets enable row level security;
alter table public.wallet_routes enable row level security;
create policy "own wallets" on public.wallets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own wallet routes" on public.wallet_routes for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (wallet_id is null or exists (
    select 1 from public.wallets w where w.id = wallet_id and w.user_id = auth.uid())));

revoke all on public.wallets, public.wallet_routes from anon;
grant select, insert, update, delete on public.wallets, public.wallet_routes to authenticated, service_role;
notify pgrst, 'reload schema';
