create extension if not exists "pgcrypto";

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  due_date date,
  estimate_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_created_at_idx on public.projects (created_at desc);

alter table public.projects enable row level security;

create policy "Service role can manage projects"
on public.projects
for all
using (auth.role() = 'service_role')
with check (auth.role() = 'service_role');
