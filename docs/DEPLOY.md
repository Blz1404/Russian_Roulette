# Deploying Russian Roulette Online (100% Free Stack)

This repo is pre-configured with [`render.yaml`](../render.yaml), [`vercel.json`](../vercel.json), and [`netlify.toml`](../netlify.toml) so deployment takes ~5 minutes.

---

## Step 1: Push to GitHub

1. Go to [github.com/new](https://github.com/new) and create a new repository (e.g. `russian-roulette-online`, leave **Initialize with README** unchecked).
2. Copy the repository URL (`https://github.com/YOUR_USERNAME/russian-roulette-online.git`) and run in your project folder:
   ```bash
   git remote add origin https://github.com/YOUR_USERNAME/russian-roulette-online.git
   git push -u origin main
   ```
   *(Your `.env` file is protected by `.gitignore` and is never uploaded.)*

---

## Step 2: Deploy the Multiplayer Server on Render (Free)

1. Sign in at [render.com](https://render.com) with GitHub.
2. Click **New + → Web Service** (or **Blueprint** to auto-read `render.yaml`) and select your `russian-roulette-online` repo.
3. Verify settings:
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm -w @rr/server run start`
   - **Instance Type:** `Free`
4. Add these **Environment Variables**:
   - `SUPABASE_URL` = `https://rikcnrtxxbvnbjdgehug.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = *(your `sb_secret_...` key from local `.env`)*
   - `CORS_ORIGIN` = *(leave blank at first, or set to your Vercel/Netlify URL once Step 3 is done)*
5. Click **Deploy Web Service**. Once live, copy your Render URL (e.g. `https://russian-roulette-server.onrender.com`).

---

## Step 3: Deploy the Web Frontend on Vercel or Netlify (Free)

### Option A: Vercel
1. Sign in at [vercel.com](https://vercel.com) with GitHub → **Add New → Project** → import `russian-roulette-online`.
2. Vercel automatically reads `vercel.json` (`npm run build` → `apps/web/dist`).
3. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL` = `https://rikcnrtxxbvnbjdgehug.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = *(your `sb_publishable_...` key from local `.env`)*
   - `VITE_SERVER_URL` = *(your Render URL from Step 2, e.g. `https://russian-roulette-server.onrender.com`)*
4. Click **Deploy**!

### Option B: Netlify
1. Sign in at [netlify.com](https://netlify.com) with GitHub → **Add new site → Import an existing project** → pick `russian-roulette-online`.
2. Netlify automatically reads `netlify.toml` (`npm run build` → `apps/web/dist`).
3. Add the exact same 3 environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SERVER_URL`) under **Site configuration → Environment variables**, then click **Deploy**.
