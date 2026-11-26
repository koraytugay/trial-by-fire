-- Trial by Fire: tables for saving games in Supabase.
-- Paste this into the Supabase dashboard: SQL Editor -> New query -> Run.
--
-- Every row belongs to the signed-in user (user_id defaults to auth.uid()), and row-level security
-- lets each user read and write only their own rows. The public (anon) key in the page is safe with this.

-- The game in progress, one per quest
create table if not exists public.runs (
    user_id    uuid        not null default auth.uid() references auth.users on delete cascade,
    quest      int         not null,
    data       jsonb       not null,           -- the run, as the page keeps it in localStorage
    updated_at timestamptz not null default now(),
    primary key (user_id, quest)
);

-- Finished games (History)
create table if not exists public.results (
    user_id    uuid        not null default auth.uid() references auth.users on delete cascade,
    id         text        not null,           -- the id the page gives a result
    quest      int         not null,
    data       jsonb       not null,           -- the result, with the finished run to look at again
    created_at timestamptz not null default now(),
    primary key (user_id, id)
);

-- Small preferences (last character, last quest)
create table if not exists public.prefs (
    user_id uuid  not null default auth.uid() references auth.users on delete cascade,
    key     text  not null,
    value   jsonb,
    primary key (user_id, key)
);

alter table public.runs    enable row level security;
alter table public.results enable row level security;
alter table public.prefs   enable row level security;

drop policy if exists "own runs" on public.runs;
drop policy if exists "own results" on public.results;
drop policy if exists "own prefs" on public.prefs;
create policy "own runs"    on public.runs    for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own results" on public.results for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own prefs"   on public.prefs   for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
