# Wasatch Provisions Dealer Claims
Live: https://wasatch-claims.vercel.app

A claims tracker for Sam's support team. Dealers file damage and return claims, reps route them using the handbook rules, account managers approve credits over $500, and finance sees what was approved. The database itself refuses a second credit on the same order line.

See `SPEC.md` for what it does and `DECISIONS.md` for why it's built this way.

## Set it up (about 20 minutes, all free)

### 1. GitHub: put the code in a repository
1. Sign up at github.com.
2. Click **+ → New repository**, name it `wasatch-claims`, and create it.
3. On the empty repo page, click **uploading an existing file**, drag in everything from this folder (not `node_modules`), and click **Commit changes**.
4. Add teammates: **Settings → Collaborators → Add people**.

### 2. Supabase: the database and logins
1. Go to supabase.com and **sign in with GitHub**. Create a **New project** (any name, pick a database password, region West US).
2. Open **SQL Editor**, paste all of `supabase/migrations/001_schema.sql`, and click **Run**.
3. New query: paste `supabase/migrations/002_storage.sql` and **Run**.
4. Go to **Project Settings → API Keys** (use the **Legacy API keys** tab if you see one) and copy three things: the **Project URL** (Settings → Data API), the **anon public** key, and the **service_role** key.

### 3. Vercel: the live site
1. Go to vercel.com and **sign up with GitHub**.
2. **Add New → Project**, import `wasatch-claims`.
3. Under **Environment Variables**, add these (see `.env.example`):
   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key |
   | `SETUP_SECRET` | any long random text |
   | `DEMO_PASSWORD` | a password for all demo accounts (8+ characters) |
   | `MCP_PASSWORD` | another long random text |
   | `MCP_USER_EMAIL` | `mcp-agent@wasatch.demo` |
   | `MCP_USER_PASSWORD` | same as `DEMO_PASSWORD` |
4. Click **Deploy**. From now on, every push to `main` deploys automatically.

### 4. Load the demo data
Visit `https://YOUR-APP.vercel.app/api/setup?secret=YOUR_SETUP_SECRET`. You should see `"ok": true` and a log of what was created.

## Demo accounts (password = `DEMO_PASSWORD`)
| Email | Role |
|---|---|
| `sam@wasatch.demo` | Lead |
| `jordan@wasatch.demo`, `kim@wasatch.demo` | Rep |
| `alex@wasatch.demo`, `taylor@wasatch.demo` | Account manager |
| `priya@wasatch.demo` | Finance |
| `riverbend@dealer.demo`, `basin@dealer.demo`, `summit@dealer.demo`, … | Dealer (one per shop) |
| `mcp-agent@wasatch.demo` | Rep (the account the MCP server acts as) |

## Break the rules on purpose
In the Supabase SQL Editor, paste `supabase/break_it.sql` and **Run**. You get one row per attempt with the database's answer. It undoes its own changes.

## Use it from an AI client (MCP)
The MCP server is at `https://YOUR-APP.vercel.app/api/mcp`. It needs the password, either as `Authorization: Bearer MCP_PASSWORD` or as `?key=MCP_PASSWORD` on the URL.

In Claude: **Settings → Connectors → Add custom connector**, URL `https://YOUR-APP.vercel.app/api/mcp?key=YOUR_MCP_PASSWORD`.

Tools: `whoami`, `list_claims`, `get_claim`, `create_credit`, `approve_credit`. It acts as a rep, so try asking it to approve the R-106 credit after one is created: it refuses.

## Health check
`GET /api/health` returns 200 `{"status":"ok"}` when the app and database answer, 503 when not.

## Run the tests
```
npm install
npm test
```
43 tests: the handbook routes for all 12 of Sam's cases, and the database refusing each rule break (run against the real migration in PGlite).
