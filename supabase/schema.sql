-- =============================================================================
-- Russian Roulette Online — Supabase (PostgreSQL) Schema
-- Run this in the Supabase Dashboard -> SQL Editor -> New query
-- =============================================================================

-- 1. User profiles (extends Supabase's built-in auth.users table)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique not null check (char_length(username) between 2 and 24),
  avatar_url text,
  is_guest boolean not null default false,
  elo integer not null default 1000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Lifetime player statistics (1-to-1 with profiles)
create table if not exists public.player_stats (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  games_played integer not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  shots_survived integer not null default 0,
  times_shot integer not null default 0,
  death_wishes_triggered integer not null default 0,
  death_wishes_backfired integer not null default 0,
  wins_by_character jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 3. Matches
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  status text not null check (status in ('lobby', 'active', 'finished', 'abandoned')),
  mode text not null default 'casual' check (mode in ('casual', 'ranked', 'private')),
  rounds_played integer not null default 0,
  outcome text check (outcome in ('WIN', 'DRAW')),
  winner_user_id uuid references public.profiles (id) on delete set null,
  rng_seed_hash text,
  rng_seed text, -- revealed only after status = 'finished'
  ruleset jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_matches_room_code on public.matches (room_code);
create index if not exists idx_matches_status on public.matches (status);
create index if not exists idx_matches_created_at on public.matches (created_at desc);

-- 4. Players in each match
create table if not exists public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  seat smallint not null check (seat between 0 and 3),
  character text check (character in ('MEDIC', 'GUNSMITH', 'DAREDEVIL', 'GAMBLER')),
  final_hp smallint not null default 0,
  placement smallint, -- 1 = winner (or tied on draw)
  eliminated_round integer,
  elo_delta integer not null default 0,
  primary key (match_id, user_id),
  unique (match_id, seat)
);

create index if not exists idx_match_players_user_id on public.match_players (user_id);

-- 5. Match event log (powers replays and provably-fair verification)
create table if not exists public.match_events (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  seq integer not null,
  round integer not null,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);

create index if not exists idx_match_events_match_seq on public.match_events (match_id, seq);

-- 6. Friendships
create table if not exists public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- =============================================================================
-- Auto-create profile + stats when a user signs up via Supabase Auth
-- =============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_name text;
begin
  base_name := coalesce(
    new.raw_user_meta_data ->> 'username',
    'player_' || substr(new.id::text, 1, 8)
  );

  insert into public.profiles (id, username, is_guest)
  values (
    new.id,
    base_name,
    coalesce(new.is_anonymous, false)
  );

  insert into public.player_stats (user_id)
  values (new.id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- =============================================================================
-- Row Level Security (RLS)
-- The game server uses the SERVICE_ROLE key (bypasses RLS) for all match writes.
-- Browser clients use the ANON key and can only read public data + edit their own profile.
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.player_stats enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.match_events enable row level security;
alter table public.friendships enable row level security;

-- Profiles: anyone can read (leaderboards, lobbies); users update only their own
create policy "Profiles are viewable by everyone"
  on public.profiles for select using (true);

create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id);

-- Stats: public read; server-only writes
create policy "Stats are viewable by everyone"
  on public.player_stats for select using (true);

-- Matches & match_players: public read for history/replays; server-only writes
create policy "Matches are viewable by everyone"
  on public.matches for select using (true);

create policy "Match players are viewable by everyone"
  on public.match_players for select using (true);

-- Match events: only readable once the match is finished (protects hidden Death Wish / inventory!)
create policy "Finished match events are viewable by everyone"
  on public.match_events for select
  using (
    exists (
      select 1 from public.matches m
      where m.id = match_events.match_id
        and m.status = 'finished'
    )
  );

-- Friendships: users can see and manage their own
create policy "Users can view own friendships"
  on public.friendships for select
  using (auth.uid() = user_id or auth.uid() = friend_id);

create policy "Users can create friend requests"
  on public.friendships for insert
  with check (auth.uid() = user_id);

create policy "Users can update own friendships"
  on public.friendships for update
  using (auth.uid() = user_id or auth.uid() = friend_id);

create policy "Users can delete own friendships"
  on public.friendships for delete
  using (auth.uid() = user_id or auth.uid() = friend_id);
