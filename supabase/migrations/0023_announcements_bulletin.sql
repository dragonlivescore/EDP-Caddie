-- ============================================================================
-- Migration 0023: Internal Bulletin Board (public.announcements)
-- Cho phép GOM / Caddie Master / System Admin đăng thông báo ghim cho 200 CD.
-- ============================================================================

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  content text not null check (char_length(btrim(content)) between 3 and 2000),
  priority text not null default 'normal' check (priority in ('normal', 'important')),
  is_pinned boolean not null default true,
  expires_at timestamptz null,
  created_by uuid not null references public.users(id) on delete restrict,
  created_by_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_announcements_active
  on public.announcements (is_pinned, priority, created_at desc);

alter table public.announcements enable row level security;
alter table public.announcements force row level security;

drop policy if exists announcements_select_visible on public.announcements;
create policy announcements_select_visible
  on public.announcements
  for select
  to authenticated
  using (
    (is_pinned = true and (expires_at is null or expires_at >= now()))
    or app.has_any_role(array['gom', 'caddy_master', 'system_admin'])
  );

drop policy if exists announcements_insert_admin on public.announcements;
create policy announcements_insert_admin
  on public.announcements
  for insert
  to authenticated
  with check (
    app.has_any_role(array['gom', 'caddy_master', 'system_admin'])
    and created_by = auth.uid()
  );

drop policy if exists announcements_update_admin on public.announcements;
create policy announcements_update_admin
  on public.announcements
  for update
  to authenticated
  using (
    app.has_any_role(array['gom', 'caddy_master', 'system_admin'])
  )
  with check (
    app.has_any_role(array['gom', 'caddy_master', 'system_admin'])
  );

drop policy if exists announcements_delete_admin on public.announcements;
create policy announcements_delete_admin
  on public.announcements
  for delete
  to authenticated
  using (
    app.has_any_role(array['gom', 'caddy_master', 'system_admin'])
  );

create or replace function public.fn_announcements_before_update()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.created_by := old.created_by;
  new.created_by_name := old.created_by_name;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_announcements_before_update on public.announcements;
create trigger trg_announcements_before_update
  before update on public.announcements
  for each row
  execute function public.fn_announcements_before_update();
