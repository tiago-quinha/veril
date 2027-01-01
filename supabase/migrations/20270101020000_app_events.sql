-- Anonymous counters (demo starts, APK downloads). No user data; only the server reads or writes.
create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  name text not null check (name in ('demo_start', 'apk_download')),
  created_at timestamptz not null default now()
);
alter table public.app_events enable row level security;
revoke all on public.app_events from anon, authenticated;
grant select, insert on public.app_events to service_role;
notify pgrst, 'reload schema';
