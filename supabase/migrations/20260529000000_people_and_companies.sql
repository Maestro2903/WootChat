-- ============================================================
-- Migration: CRM Restructure — People & Companies Module
--
-- Adds support for separate, first-class CRM entities:
--   - public.companies
--   - public.people
--   - public.people_lists
--   - public.company_lists
--   - public.people_list_members
--   - public.company_list_members
--   - public.people_tags
--   - public.company_tags
--   - public.people_imports
--   - public.company_imports
--   - public.people_import_rows
--   - public.company_import_rows
-- ============================================================

-- ──────────────────────────────────────────
-- 1. Create Core Tables
-- ──────────────────────────────────────────

-- Companies Table
create table if not exists public.companies (
  id           uuid        primary key default gen_random_uuid(),
  owner_id     text        not null,  -- Clerk user ID
  name         text        not null,
  website      text,
  domain       text,
  phone        text,
  industry     text,
  company_size text,
  linkedin_url text,
  country      text,
  state        text,
  city         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- People (Contacts) Table
create table if not exists public.people (
  id           uuid        primary key default gen_random_uuid(),
  owner_id     text        not null,  -- Clerk user ID
  company_id   uuid        references public.companies(id) on delete set null,
  first_name   text,
  last_name    text,
  full_name    text,
  email        text,
  phone        text,
  job_title    text,
  linkedin_url text,
  website      text,
  country      text,
  state        text,
  city         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ──────────────────────────────────────────
-- 2. Lists & Tags Tables
-- ──────────────────────────────────────────

-- People Lists Definition
create table if not exists public.people_lists (
  id         uuid        primary key default gen_random_uuid(),
  owner_id   text        not null,  -- Clerk user ID
  name       text        not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Company Lists Definition
create table if not exists public.company_lists (
  id         uuid        primary key default gen_random_uuid(),
  owner_id   text        not null,  -- Clerk user ID
  name       text        not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- People List Membership Junction
create table if not exists public.people_list_members (
  list_id   uuid references public.people_lists(id) on delete cascade,
  people_id uuid references public.people(id) on delete cascade,
  owner_id  text not null,  -- Clerk user ID
  primary key (list_id, people_id)
);

-- Company List Membership Junction
create table if not exists public.company_list_members (
  list_id    uuid references public.company_lists(id) on delete cascade,
  company_id uuid references public.companies(id) on delete cascade,
  owner_id   text not null,  -- Clerk user ID
  primary key (list_id, company_id)
);

-- People Tags Table
create table if not exists public.people_tags (
  id        uuid        primary key default gen_random_uuid(),
  people_id uuid        not null references public.people(id) on delete cascade,
  tag       text        not null,
  owner_id  text        not null,  -- Clerk user ID
  created_at timestamptz not null default now(),
  unique (people_id, tag)
);

-- Company Tags Table
create table if not exists public.company_tags (
  id         uuid        primary key default gen_random_uuid(),
  company_id uuid        not null references public.companies(id) on delete cascade,
  tag        text        not null,
  owner_id   text        not null,  -- Clerk user ID
  created_at timestamptz not null default now(),
  unique (company_id, tag)
);

-- ──────────────────────────────────────────
-- 3. Import Tracker Tables
-- ──────────────────────────────────────────

-- People CSV Import Tracking
create table if not exists public.people_imports (
  id              uuid        primary key default gen_random_uuid(),
  owner_id        text        not null,  -- Clerk user ID
  file_name       text        not null,
  status          text        not null default 'uploading', -- 'uploading', 'mapping', 'processing', 'completed', 'failed'
  total_rows      integer     not null default 0,
  processed_rows  integer     not null default 0,
  successful_rows integer     not null default 0,
  failed_rows     integer     not null default 0,
  error_message   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Company CSV Import Tracking
create table if not exists public.company_imports (
  id              uuid        primary key default gen_random_uuid(),
  owner_id        text        not null,  -- Clerk user ID
  file_name       text        not null,
  status          text        not null default 'uploading', -- 'uploading', 'mapping', 'processing', 'completed', 'failed'
  total_rows      integer     not null default 0,
  processed_rows  integer     not null default 0,
  successful_rows integer     not null default 0,
  failed_rows     integer     not null default 0,
  error_message   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- People CSV Raw Row Records
create table if not exists public.people_import_rows (
  id            uuid primary key default gen_random_uuid(),
  import_id     uuid not null references public.people_imports(id) on delete cascade,
  owner_id      text not null,  -- Clerk user ID
  row_data      jsonb not null,  -- raw CSV object index values
  status        text not null default 'pending', -- 'pending', 'completed', 'failed'
  error_message text
);

-- Company CSV Raw Row Records
create table if not exists public.company_import_rows (
  id            uuid primary key default gen_random_uuid(),
  import_id     uuid not null references public.company_imports(id) on delete cascade,
  owner_id      text not null,  -- Clerk user ID
  row_data      jsonb not null,  -- raw CSV object index values
  status        text not null default 'pending', -- 'pending', 'completed', 'failed'
  error_message text
);

-- ──────────────────────────────────────────
-- 4. Triggers to Auto-Update updated_at
-- ──────────────────────────────────────────

create or replace trigger companies_updated_at
  before update on public.companies
  for each row execute procedure public.handle_updated_at();

create or replace trigger people_updated_at
  before update on public.people
  for each row execute procedure public.handle_updated_at();

create or replace trigger people_lists_updated_at
  before update on public.people_lists
  for each row execute procedure public.handle_updated_at();

create or replace trigger company_lists_updated_at
  before update on public.company_lists
  for each row execute procedure public.handle_updated_at();

create or replace trigger people_imports_updated_at
  before update on public.people_imports
  for each row execute procedure public.handle_updated_at();

create or replace trigger company_imports_updated_at
  before update on public.company_imports
  for each row execute procedure public.handle_updated_at();

-- ──────────────────────────────────────────
-- 5. Enable Row-Level Security (RLS)
-- ──────────────────────────────────────────

alter table public.companies            enable row level security;
alter table public.people               enable row level security;
alter table public.people_lists          enable row level security;
alter table public.company_lists         enable row level security;
alter table public.people_list_members   enable row level security;
alter table public.company_list_members  enable row level security;
alter table public.people_tags           enable row level security;
alter table public.company_tags          enable row level security;
alter table public.people_imports        enable row level security;
alter table public.company_imports       enable row level security;
alter table public.people_import_rows    enable row level security;
alter table public.company_import_rows   enable row level security;

-- ──────────────────────────────────────────
-- 6. Clerk JWT Auth RLS Policies
-- ──────────────────────────────────────────

-- Companies
create policy "clerk: view own companies"   on public.companies for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own companies" on public.companies for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own companies" on public.companies for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own companies" on public.companies for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- People
create policy "clerk: view own people"   on public.people for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own people" on public.people for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own people" on public.people for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own people" on public.people for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- People Lists
create policy "clerk: view own people_lists"   on public.people_lists for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own people_lists" on public.people_lists for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own people_lists" on public.people_lists for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own people_lists" on public.people_lists for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- Company Lists
create policy "clerk: view own company_lists"   on public.company_lists for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own company_lists" on public.company_lists for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own company_lists" on public.company_lists for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own company_lists" on public.company_lists for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- List members (People)
create policy "clerk: view own people_list_members"   on public.people_list_members for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own people_list_members" on public.people_list_members for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own people_list_members" on public.people_list_members for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- List members (Company)
create policy "clerk: view own company_list_members"   on public.company_list_members for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own company_list_members" on public.company_list_members for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own company_list_members" on public.company_list_members for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- People Tags
create policy "clerk: view own people_tags"   on public.people_tags for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own people_tags" on public.people_tags for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own people_tags" on public.people_tags for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- Company Tags
create policy "clerk: view own company_tags"   on public.company_tags for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own company_tags" on public.company_tags for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own company_tags" on public.company_tags for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- People Imports
create policy "clerk: view own people_imports"   on public.people_imports for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own people_imports" on public.people_imports for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own people_imports" on public.people_imports for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own people_imports" on public.people_imports for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- Company Imports
create policy "clerk: view own company_imports"   on public.company_imports for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own company_imports" on public.company_imports for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own company_imports" on public.company_imports for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own company_imports" on public.company_imports for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- People Import Rows
create policy "clerk: view own people_import_rows"   on public.people_import_rows for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own people_import_rows" on public.people_import_rows for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own people_import_rows" on public.people_import_rows for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own people_import_rows" on public.people_import_rows for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- Company Import Rows
create policy "clerk: view own company_import_rows"   on public.company_import_rows for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own company_import_rows" on public.company_import_rows for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own company_import_rows" on public.company_import_rows for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own company_import_rows" on public.company_import_rows for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- ──────────────────────────────────────────
-- 7. Supabase Storage Imports Bucket & Policies
-- ──────────────────────────────────────────

insert into storage.buckets (id, name, public)
values ('imports', 'imports', false)
on conflict (id) do nothing;

create policy "clerk: allow upload to imports" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'imports');

create policy "clerk: allow view own imports" on storage.objects
  for select to authenticated
  using (bucket_id = 'imports');

create policy "clerk: allow delete own imports" on storage.objects
  for delete to authenticated
  using (bucket_id = 'imports');

-- ──────────────────────────────────────────
-- 8. Alter Leads Table for Campaign Memberships
-- ──────────────────────────────────────────

alter table public.leads
  add column if not exists person_id uuid references public.people(id) on delete cascade;

create index if not exists idx_leads_person_id on public.leads(person_id);

