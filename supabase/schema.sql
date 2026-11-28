-- Trial by Fire: accounts (username + password, no email) and saved games.
-- Paste this whole file into Supabase -> SQL Editor -> New query -> Run. Safe to re-run.
--
-- Security model (as in kt-gems): the page only holds the public (publishable) key. Every table has
-- row-level security ON with NO policies, so that key cannot read or write them directly. The page can
-- only call the functions at the bottom, which check everything:
--   tbf_sign_up(name, pass)              -> a session token (a new account)
--   tbf_sign_in(name, pass)              -> a session token
--   tbf_whoami(token)                    -> the account's name (null when the token is not valid)
--   tbf_put(token, kind, key, data)      -> saves one thing (kind: 'result' | 'pref'; games in progress stay in the browser)
--   tbf_delete(token, kind, key)         -> removes one thing
--   tbf_get(token)                       -> everything this account saved, finished games WITHOUT their map ("run"; hasRun: true instead)
--   tbf_get_result(token, key)           -> one finished game, complete (to look at it again)
--   tbf_sign_out(token)                  -> ends the session
-- Passwords are stored as bcrypt hashes (pgcrypto), never as text.

create extension if not exists pgcrypto with schema extensions;

-- the earlier version used Supabase Auth; its tables are not used any more
drop table if exists public.runs;
drop table if exists public.results;
drop table if exists public.prefs;

create table if not exists public.tbf_accounts (
    id         uuid primary key default gen_random_uuid(),
    name       text not null unique check (name ~ '^[a-z0-9_.-]{3,30}$'),
    pass_hash  text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.tbf_sessions (
    token      uuid primary key default gen_random_uuid(),
    account_id uuid not null references public.tbf_accounts (id) on delete cascade,
    created_at timestamptz not null default now()
);

-- what an account saved: a game in progress per quest ('run', key = quest), finished games ('result',
-- key = its id), preferences ('pref', key = its name)
create table if not exists public.tbf_saves (
    account_id uuid not null references public.tbf_accounts (id) on delete cascade,
    kind       text not null check (kind in ('run', 'result', 'pref')),
    key        text not null,
    data       jsonb,
    updated_at timestamptz not null default now(),
    primary key (account_id, kind, key)
);

alter table public.tbf_accounts enable row level security;
alter table public.tbf_sessions enable row level security;
alter table public.tbf_saves    enable row level security;

-- ---------- functions (the only way in) ----------
create or replace function public.tbf_account_of(p_token uuid) returns uuid
language sql stable security definer set search_path = public as $$
    select account_id from tbf_sessions where token = p_token
$$;

create or replace function public.tbf_sign_up(p_name text, p_pass text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_token uuid;
begin
    if length(coalesce(p_pass, '')) < 6 then raise exception 'Password: at least 6 characters'; end if;
    if exists (select 1 from tbf_accounts where name = lower(trim(p_name))) then raise exception 'That username is taken'; end if;
    insert into tbf_accounts (name, pass_hash) values (lower(trim(p_name)), crypt(p_pass, gen_salt('bf'))) returning id into v_id;
    insert into tbf_sessions (account_id) values (v_id) returning token into v_token;
    return v_token;
end $$;

create or replace function public.tbf_sign_in(p_name text, p_pass text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_token uuid;
begin
    select id into v_id from tbf_accounts where name = lower(trim(p_name)) and pass_hash = crypt(p_pass, pass_hash);
    if v_id is null then raise exception 'Wrong username or password'; end if;
    insert into tbf_sessions (account_id) values (v_id) returning token into v_token;
    return v_token;
end $$;

create or replace function public.tbf_whoami(p_token uuid) returns text
language sql stable security definer set search_path = public as $$
    select a.name from tbf_sessions s join tbf_accounts a on a.id = s.account_id where s.token = p_token
$$;

create or replace function public.tbf_sign_out(p_token uuid) returns void
language sql security definer set search_path = public as $$
    delete from tbf_sessions where token = p_token
$$;

create or replace function public.tbf_put(p_token uuid, p_kind text, p_key text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid := tbf_account_of(p_token);
begin
    if v_id is null then raise exception 'Not signed in'; end if;
    insert into tbf_saves (account_id, kind, key, data, updated_at) values (v_id, p_kind, p_key, p_data, now())
    on conflict (account_id, kind, key) do update set data = excluded.data, updated_at = now();
end $$;

create or replace function public.tbf_delete(p_token uuid, p_kind text, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid := tbf_account_of(p_token);
begin
    if v_id is null then raise exception 'Not signed in'; end if;
    delete from tbf_saves where account_id = v_id and kind = p_kind and key = p_key;
end $$;

create or replace function public.tbf_get(p_token uuid) returns table (kind text, key text, data jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := tbf_account_of(p_token);
begin
    if v_id is null then raise exception 'Not signed in'; end if;
    return query select s.kind, s.key,
        case when s.kind = 'result' then (s.data - 'run') || jsonb_build_object('hasRun', s.data ? 'run') else s.data end
    from tbf_saves s where s.account_id = v_id and s.kind <> 'run';
end $$;

create or replace function public.tbf_get_result(p_token uuid, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid := tbf_account_of(p_token);
begin
    if v_id is null then raise exception 'Not signed in'; end if;
    return (select s.data from tbf_saves s where s.account_id = v_id and s.kind = 'result' and s.key = p_key);
end $$;

-- games in progress are no longer kept here
delete from tbf_saves where kind = 'run';

revoke all on function public.tbf_account_of(uuid) from public, anon, authenticated;
grant execute on function public.tbf_sign_up(text, text), public.tbf_sign_in(text, text), public.tbf_whoami(uuid),
    public.tbf_sign_out(uuid), public.tbf_put(uuid, text, text, jsonb), public.tbf_delete(uuid, text, text),
    public.tbf_get(uuid), public.tbf_get_result(uuid, text) to anon, authenticated;
