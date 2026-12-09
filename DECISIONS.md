# DECISIONS

## Stack
- **Database and login: Supabase (Postgres + Auth + Storage).** Why: the main rule is a UNIQUE constraint, the $500/AM rule is a trigger, and roles are row-level security, so the rules live in the database, not just the app. Auth and private photo storage come on the free tier. Revisit if: we outgrow the free tier or Wasatch needs it on its own servers.
- **App: Next.js 15 on Vercel.** Why: agents know it well, Vercel deploys every push to `main`, and the free tier covers about 60 claims a week. Revisit if: we need long-running background jobs.
- **MCP server: inside the same app at `/api/mcp`** (official TypeScript MCP SDK, Streamable HTTP). Why: one deploy, one set of rules. It has its own password (`MCP_PASSWORD`) and acts as one account set in environment variables (a rep), signing in through Supabase so row-level security and the triggers apply to it exactly as to a person. The role is read from the database on every tool call; no tool accepts a role. Revisit if: we need several AI clients acting as different people (then give each its own account).
- **Routing: plain rules in code (`lib/route.ts`), not an AI model.** Why: the same claim must always get the same route, and each rule is tested against Sam's cases. Revisit if: Sam wants help on "needs lead" cases; AI could draft a summary but never decide.
- **Order data: loaded from the overnight portal export.** Why: there's no live portal connection today. The demo loads Sam's 12 orders through `/api/setup`. Revisit if: the portal gets an API.
- **Tests: Vitest; database tests run the real migration in PGlite (Postgres in WebAssembly).** Why: proves the database refuses rule breaks without needing the live project. Revisit if: we add Supabase-specific features PGlite can't stand in for.

## Assumptions (Sam said "I'd have to check")
- Any of the three AMs may approve any dealer's credit. Revisit if: the rule is dealer-owner only.
- An AM may not approve a credit they created. Revisit if: Wasatch allows it.
- Late photos on an on-time claim go to "needs lead." Revisit if: the handbook sets a cutoff.
- Replacement value counts as a credit for the $500 rule. Revisit if: Sam says otherwise.
- Business days skip weekends only, not holidays. Revisit if: the handbook counts holidays.
- A product whose safety rating nobody has confirmed goes to "needs lead." Revisit if: Wasatch publishes a list of safety-rated products.
- We show approved credits to finance; we don't post them. Revisit if: Priya names a system to export to.
- Product prices in the demo are made up except where Sam gave totals (R-106 $1,846, R-111 $620).
- Safety items (helmets, harnesses, stoves) with a crushed retail box go to the lead, not a packaging credit. Added after held-out case R-201. Revisit if: Sam says undamaged-looking items can be repackaged.
- Seasonal items with no season-end date on file go to the lead. Added after held-out case R-207. Revisit if: Wasatch publishes season-end dates for every seasonal item.
