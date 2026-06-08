-- Create Folders table
create table if not exists public.folders (
  id         uuid primary key default gen_random_uuid(),
  owner_id   text not null,
  name       text not null,
  created_at timestamptz default now()
);

create index if not exists idx_folders_owner on public.folders(owner_id);

-- Alter people_lists and company_lists to reference folders
alter table public.people_lists add column if not exists folder_id uuid references public.folders(id) on delete set null;
alter table public.company_lists add column if not exists folder_id uuid references public.folders(id) on delete set null;

-- Enable RLS on Folders
alter table public.folders enable row level security;

create policy "clerk: view own folders"   on public.folders for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own folders" on public.folders for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own folders" on public.folders for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own folders" on public.folders for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);


-- Create API Provider Type enum and API Providers table
do $$
begin
  if not exists (select 1 from pg_type where typname = 'api_provider_type') then
    create type api_provider_type as enum ('evolution', 'waba');
  end if;
end $$;

create table if not exists public.api_providers (
  id                uuid primary key default gen_random_uuid(),
  owner_id          text not null unique,
  provider          api_provider_type not null,
  waba_phone_number_id  text,
  waba_access_token     text,
  waba_business_account_id text,
  waba_test_message_sent boolean default false,
  created_at        timestamptz default now(),
  updated_at        timestamptz default now()
);

create index if not exists idx_api_providers_owner on public.api_providers(owner_id);

-- Enable RLS on API Providers
alter table public.api_providers enable row level security;

create policy "clerk: view own api_providers"   on public.api_providers for select to authenticated using ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: insert own api_providers" on public.api_providers for insert to authenticated with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: update own api_providers" on public.api_providers for update to authenticated using ((auth.jwt() ->> 'sub') = owner_id) with check ((auth.jwt() ->> 'sub') = owner_id);
create policy "clerk: delete own api_providers" on public.api_providers for delete to authenticated using ((auth.jwt() ->> 'sub') = owner_id);

-- Create handle_updated_at trigger for api_providers
create or replace trigger api_providers_updated_at
  before update on public.api_providers
  for each row execute procedure public.handle_updated_at();
