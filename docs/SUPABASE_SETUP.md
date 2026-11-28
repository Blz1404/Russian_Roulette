# Supabase Setup Guide

Supabase is a great fit for this game: it gives you a managed **PostgreSQL** database, **built-in Auth** (including anonymous guest accounts that can upgrade later), and **Row Level Security (RLS)** on a generous free tier.

> **Important architecture note:** Use Supabase for **Auth + permanent data** (profiles, stats, match history, replays, friends). Keep **live turn-by-turn gameplay** on your Node/Socket.IO game server so hidden information (inventories, Death Wish) and RNG stay server-authoritative and fast.

---

## Step 1: Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and sign in (GitHub login is easiest).
2. Click **New project**.
3. Pick an organization, enter a name (e.g. `russian-roulette-online`), generate a strong **Database Password** (save it somewhere safe), and choose the **Region** closest to your players.
4. Click **Create new project** and wait ~1–2 minutes for provisioning.

## Step 2: Run the Database Schema
1. In the left sidebar, open **SQL Editor**.
2. Click **New query**.
3. Open [`supabase/schema.sql`](../supabase/schema.sql) in this repo, copy all of it, paste it into the SQL Editor, and click **Run**.
4. Verify in **Table Editor** (left sidebar) that these 6 tables exist:
   - `profiles`
   - `player_stats`
   - `matches`
   - `match_players`
   - `match_events`
   - `friendships`

Notice that `match_events` has an RLS policy that **blocks reading events until `status = 'finished'`**, so no one can peek at a live match's hidden Death Wishes or inventories using the browser key.

## Step 3: Enable Guest (Anonymous) Sign-In
So players can jump into a match without creating an account first:
1. Go to **Authentication → Providers** (or **Authentication → Sign In / Providers**).
2. Enable **Allow anonymous sign-ins**.
3. *(Optional)* Under **Authentication → Providers**, keep **Email** enabled, and enable **Google** or **Discord** OAuth if you want social login.

## Step 4: Copy Your API Keys into `.env`
1. Go to **Project Settings → API** (or **API Keys**).
2. Copy `.env.example` in the repo root to `.env`.
3. Fill in:
   - `SUPABASE_URL` and `VITE_SUPABASE_URL` → **Project URL**
   - `SUPABASE_ANON_KEY` and `VITE_SUPABASE_ANON_KEY` → **anon / public** key (safe for the browser)
   - `SUPABASE_SERVICE_ROLE_KEY` → **service_role** key (**server-only** — never put this in `apps/web` or commit `.env`)
4. *(Optional)* If you later use Prisma/Drizzle migrations, click **Connect** at the top of the dashboard and copy the pooler connection string into `DATABASE_URL`.

## Step 5: How the Game Server & Client Will Use It
- **Browser (`apps/web`):** Uses `@supabase/supabase-js` with the `ANON` key to sign players in (guest or email/OAuth), fetch leaderboards/match history, and pass the user's JWT access token to the Socket.IO server on connect.
- **Game Server (`apps/server`):** Uses `@supabase/supabase-js` with the `SERVICE_ROLE` key to verify the player's JWT on socket connect, write match results + `match_events` in batches, and update `player_stats` / `elo`.
