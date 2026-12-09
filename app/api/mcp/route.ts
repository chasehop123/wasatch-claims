// MCP server over the product's own data, at /api/mcp (Streamable HTTP).
//
// Two locks:
// 1. A password on the server itself: MCP_PASSWORD, sent as "Authorization: Bearer <password>" or "?key=<password>".
// 2. It acts as ONE account, set in environment variables (MCP_USER_EMAIL / MCP_USER_PASSWORD, a rep).
//    Its role is read from the database on every call. No tool takes a role argument, so the model can't claim one.
//    Every query runs as that account, so row-level security and the database rules apply here too.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { signInAs } from "@/lib/supabase/server";
import { getLine, routeFor } from "@/lib/claims";
import { AM_LIMIT } from "@/lib/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], isError });

function passwordOk(req: Request): boolean {
  const expected = process.env.MCP_PASSWORD;
  if (!expected) return false;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const key = new URL(req.url).searchParams.get("key");
  return bearer === expected || key === expected;
}

function buildServer() {
  // Sign in as the one configured account the first time a tool runs (listing tools needs no database).
  let session: ReturnType<typeof signInAs> | null = null;
  const account = () => (session ??= signInAs(process.env.MCP_USER_EMAIL!, process.env.MCP_USER_PASSWORD!));

  // The role always comes from the database, never from the model.
  async function myRole(): Promise<string | null> {
    const { client: db, userId } = await account();
    const { data } = await db.from("profiles").select("role").eq("user_id", userId).single();
    return data?.role ?? null;
  }

  const server = new McpServer({ name: "wasatch-claims", version: "1.0.0" });

  server.registerTool(
    "whoami",
    { description: "Who this MCP server is acting as, and that account's role (read from the database)." },
    async () => {
      const { client: db, userId } = await account();
      const { data } = await db.from("profiles").select("full_name, role").eq("user_id", userId).single();
      return text(`Acting as ${data?.full_name} (role: ${data?.role}). Credits over $${AM_LIMIT} need an account manager.`);
    },
  );

  server.registerTool(
    "list_claims",
    {
      description: "List dealer damage and return claims, newest first. Optionally filter by status.",
      inputSchema: {
        status: z.enum(["new", "needs_info", "needs_lead", "awaiting_am", "approved", "denied", "closed"]).optional(),
      },
    },
    async ({ status }) => {
      const { client: db } = await account();
      let q = db.from("claims").select("id, status, reason, qty, suggested_route, final_route, dealers(name)").order("created_at", { ascending: false });
      if (status) q = q.eq("status", status);
      const { data, error } = await q;
      if (error) return text("Database error: " + error.message, true);
      if (!data.length) return text("No claims found.");
      return text(
        data
          .map((c) => `${c.id} · ${(c.dealers as unknown as { name: string })?.name} · ${c.reason} · qty ${c.qty} · ${c.final_route ?? c.suggested_route ?? "no route"} · ${c.status}`)
          .join("\n"),
      );
    },
  );

  server.registerTool(
    "get_claim",
    {
      description: "Get one claim with its order line, the handbook route suggestion, and any credit.",
      inputSchema: { claim_id: z.string().describe("Claim id, like R-106") },
    },
    async ({ claim_id }) => {
      const { client: db } = await account();
      const { data: c } = await db.from("claims").select("*, dealers(name)").eq("id", claim_id).maybeSingle();
      if (!c) return text(`No claim ${claim_id} that this account can see.`, true);
      const line = await getLine(db, c.order_line_id);
      const { count } = await db.from("claim_photos").select("id", { count: "exact", head: true }).eq("claim_id", claim_id);
      const route = line ? routeFor(line, c, count ?? 0) : null;
      const { data: credit } = await db.from("credits").select("route, amount, approved_by").eq("claim_id", claim_id).maybeSingle();
      return text(
        [
          `${c.id} · ${(c.dealers as { name: string }).name} · status ${c.status}`,
          `Order ${line?.order_no}: ${line?.products.name}, ${c.qty} of ${line?.qty} at $${line?.unit_price}`,
          `Reason: ${c.reason}; photos: ${count ?? 0}; ${c.description}`,
          route ? `Suggested: ${route.route}${route.amount !== null ? ` $${route.amount}` : ""}${route.needsAm ? " (needs an AM)" : ""}. ${route.why}` : "",
          credit ? `Credit: ${credit.route} $${credit.amount}, ${credit.approved_by ? "approved" : "not approved yet"}` : "Credit: none yet",
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "create_credit",
    {
      description:
        "Create the credit for a claim. One credit per order line: the database refuses a second one. Set approve_now to approve it in the same step (only allowed up to $500 unless you are an account manager).",
      inputSchema: {
        claim_id: z.string(),
        route: z.enum(["packaging_credit", "replacement", "return"]),
        amount: z.number().positive(),
        approve_now: z.boolean().optional(),
      },
    },
    async ({ claim_id, route, amount, approve_now }) => {
      const { client: db, userId } = await account();
      const role = await myRole();
      if (!role || !["rep", "lead", "am"].includes(role)) {
        return text(`Refused by the API: role "${role}" can't create credits.`, true);
      }
      if (approve_now && amount > AM_LIMIT && role !== "am") {
        return text(`Refused by the API: this account is a ${role}, and a $${amount} credit is over $${AM_LIMIT}, so an account manager has to approve it. Create it without approve_now and it will wait for an AM.`, true);
      }
      const { error } = await db.from("credits").insert({ claim_id, route, amount, approved_by: approve_now ? userId : null });
      if (error) return text("Refused by the database: " + error.message, true);
      return text(`Credit created for ${claim_id}: ${route} $${amount}${approve_now ? ", approved" : amount > AM_LIMIT ? ", waiting for an account manager" : ", not approved yet"}.`);
    },
  );

  server.registerTool(
    "approve_credit",
    {
      description: "Approve the waiting credit on a claim. Checks this account's role first: over $500 needs an account manager.",
      inputSchema: { claim_id: z.string() },
    },
    async ({ claim_id }) => {
      const { client: db, userId } = await account();
      const role = await myRole(); // checked before acting
      const { data: credit } = await db.from("credits").select("amount, approved_by").eq("claim_id", claim_id).maybeSingle();
      if (!credit) return text(`No credit on ${claim_id} yet.`, true);
      if (credit.approved_by) return text(`${claim_id} is already approved.`);
      if (!role || !["rep", "lead", "am"].includes(role)) return text(`Refused by the API: role "${role}" can't approve credits.`, true);
      if (Number(credit.amount) > AM_LIMIT && role !== "am") {
        return text(`Refused by the API: the credit on ${claim_id} is $${credit.amount}, over $${AM_LIMIT}. This account's role is "${role}" (from the database), and only an account manager can approve it.`, true);
      }
      const { error } = await db.from("credits").update({ approved_by: userId }).eq("claim_id", claim_id).is("approved_by", null);
      if (error) return text("Refused by the database: " + error.message, true);
      return text(`Approved the $${credit.amount} credit on ${claim_id}.`);
    },
  );

  return server;
}

async function handle(req: Request): Promise<Response> {
  if (!passwordOk(req)) {
    return Response.json({ error: "Unauthorized: wrong or missing MCP password" }, { status: 401 });
  }
  try {
    const server = buildServer();
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    return await transport.handleRequest(req);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

export { handle as GET, handle as POST, handle as DELETE };
