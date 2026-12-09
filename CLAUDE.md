# CLAUDE.md

Build from SPEC.md. Record any stack change or new assumption in DECISIONS.md.

## Non-negotiables
- Rules live in the database (`supabase/migrations/001_schema.sql`): `credits.order_line_id` UNIQUE; trigger blocks approval of credits over $500 unless the approver is an AM who didn't create it; row-level security on every table; no delete policies.
- Never use the Supabase service-role key in browser code or in the MCP server. It is only for `/api/setup` and `/api/health`.
- The MCP server never accepts a role from the model. It reads the role of its one configured account from the database.
- Routing rules are plain, deterministic code in `lib/route.ts`, with tests.

## Workflow
- Write tests first from SPEC.md "Done means," then make them pass. `npm test` must pass before every push.
- Training cases (R-103, R-104, R-106, R-109, R-111) are what rules are written against. Held-out cases (R-101, R-102, R-105, R-107, R-108, R-110, R-112) are for testing only: don't tune rules to them.
- Small commits with clear messages. Pull before you push; open a pull request for anything bigger than a small fix.
