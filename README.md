# Recipe Manager

A personal recipe manager and weekly meal planner built with Next.js, Prisma, and Supabase.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fgiulioprinaricotti%2Frecipe-manager&env=DATABASE_URL,DIRECT_URL,NEXTAUTH_SECRET,UNSPLASH_ACCESS_KEY&envDescription=See%20the%20README%20for%20how%20to%20obtain%20each%20value&envLink=https%3A%2F%2Fgithub.com%2Fgiulioprinaricotti%2Frecipe-manager%23environment-variables)

## Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com) project (free tier works)
- (Optional) An [Unsplash](https://unsplash.com/developers) API key for the cover image picker

## Supabase setup

1. Create a new project at [supabase.com/dashboard](https://supabase.com/dashboard)
2. Go to **Project Settings > Database**
3. Under **Connection string**, grab both:
   - **Transaction pooler** (port `6543`) — this is your `DATABASE_URL`
   - **Session pooler** (port `5432`) — this is your `DIRECT_URL`

Both strings look like:
```
postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:[port]/postgres
```

Append `?pgbouncer=true` to the `DATABASE_URL` (port 6543) only.

## Environment variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | Supabase pooled connection string (port 6543, with `?pgbouncer=true`) |
| `DIRECT_URL` | Supabase direct connection string (port 5432) |
| `NEXTAUTH_SECRET` | Random secret — generate with `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Your app URL (`http://localhost:3000` for local dev) |
| `UNSPLASH_ACCESS_KEY` | Unsplash API access key (optional) |
| `ANTHROPIC_API_KEY` | Anthropic API key (optional). Enables the "From text" import; the tab is hidden without it |

### Import from text

On the Add Recipe page, "From text" turns pasted free text (an Instagram caption, a message, a note) into a recipe draft that opens in the same review form as "From URL". It needs `ANTHROPIC_API_KEY` and uses Claude Haiku, at a fraction of a cent per recipe. Limits: 8000 characters per text and 20 imports per user per day. Usage is counted in the `ImportUsage` table (a new model in `prisma/schema.prisma`), so create that table before setting the key (`npx prisma db push` on a fresh database; on Supabase behind the pooler, run the `CREATE TABLE` in the SQL Editor, see `AGENTS.md`). Until the table exists the import answers "not available" instead of calling the model.

### Share from the phone and Instagram links

The site is an installable web app (`/manifest.webmanifest`). On Android, open it in Chrome and choose "Install app": after that "dueforchette" appears in the share menu of other apps. Sharing a link or a text opens Add Recipe with the import already running and the draft ready to review; nothing is saved until you press Save.

- A link to a recipe site goes through the "From URL" import.
- A link to an Instagram post or reel: the server reads the public caption from Instagram's embed page (no login, the request names this app) and runs it through the text import, so it needs `ANTHROPIC_API_KEY` and counts toward the daily limit. The recipe must be written in the caption. If Instagram does not serve the page, the app says so: copy the caption and share the text instead.
- A text (a copied caption, a chat message) goes through the text import.

Pasting an Instagram link in the "From URL" field works the same way. The share menu needs you to be signed in already; after a sign-in the shared content is not kept.

### Claude & MCP integration

Connect Claude (`claude.ai` web/mobile via OAuth 2.1, or Claude Desktop / Claude Code / T3 Code via a personal `df_...` Bearer token generated in `/settings`) to `https://www.dueforchette.it/api/mcp` (Streamable HTTP). Run the SQL migration `prisma/migrations/20261220_add_mcp_oauth_tokens.sql` in the Supabase SQL Editor before deploying.

## Local development

```bash
# Install dependencies
npm install

# Copy the example env file and fill in your values
cp .env.example .env

# Push the database schema to Supabase
npx prisma db push

# Create your first user
npx tsx scripts/create-user.ts your@email.com "Your Name" yourpassword

# Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in.

### Local QA state (one command)

`scripts/qa-state.sh` brings a throwaway local environment to a known state, so a
check starts from the terminal instead of clicking through the browser. It needs
Docker running and never touches the database in `.env`: it starts its own Postgres
(container `recipe-manager-qa-db`, port 54329) and a dev server on port 3100.

```bash
# DB + QA user + three recipes + this week's menu + dev server, then signs in,
# checks the week page and prints the shopping list Bring! would import
bash scripts/qa-state.sh

# Stop after a step: db | user | menu | server | list
bash scripts/qa-state.sh --to menu

# Stop the dev server and remove the QA database
bash scripts/qa-state.sh --stop
```

Sign in at [http://localhost:3100](http://localhost:3100) with `qa@dueforchette.test` /
`qa-password-local`. Re-running resets the QA user; logs are in `.qa/`.

## Deploy to Vercel

1. Click the **Deploy with Vercel** button above
2. Fill in the environment variables when prompted
3. After the deploy succeeds, push the database schema from your local machine:
   ```bash
   # Point DIRECT_URL at your production Supabase database
   DATABASE_URL="..." DIRECT_URL="..." npx prisma db push
   ```
4. Create a user the same way:
   ```bash
   DATABASE_URL="..." npx tsx scripts/create-user.ts your@email.com "Your Name" yourpassword
   ```

## Updating Bring! Article Catalogs

Static copies of Bring!'s locale article catalogs live in `src/lib/bring-catalog.{it,fr,en}.json` so shopping list items match Bring!'s icons without runtime network calls. Refresh them with:

```bash
curl -s https://web.getbring.com/locale/articles.it-IT.json -o src/lib/bring-catalog.it.json
curl -s https://web.getbring.com/locale/articles.fr-FR.json -o src/lib/bring-catalog.fr.json
curl -s https://web.getbring.com/locale/articles.en-US.json -o src/lib/bring-catalog.en.json
```
