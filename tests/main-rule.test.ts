// The main rule on its own: one credit per order line.
// RULE_OFF=1 runs the same tests against the schema with the rule removed, to show them failing.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

let db: PGlite;
const REP = "00000000-0000-0000-0000-000000000002";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin;
    create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
  let schema = readFileSync("supabase/migrations/001_schema.sql", "utf8");
  if (process.env.RULE_OFF) schema = schema.replace(/,\s*-- THE RULE[^\n]*\n\s*constraint one_credit_per_order_line unique \(order_line_id\)/, "");
  await db.exec(schema);
  await db.exec(`insert into auth.users (id) values ('${REP}');
    insert into profiles (user_id, full_name, role) values ('${REP}','Jordan','rep');
    insert into dealers (id, name) values ('D-SUM','Summit Supply');
    insert into products (sku, name, unit_price) values ('SB-DP','SwitchBack Daypack',89);
    insert into orders (order_no, dealer_id, invoiced_on) values ('20511','D-SUM','2026-11-29');
    insert into order_lines (order_no, line_no, sku, qty, unit_price) values ('20511',1,'SB-DP',12,89),('20511',2,'SB-DP',4,89);
    insert into claims (id, dealer_id, order_line_id, qty, reason) values
      ('FORM','D-SUM',1,3,'transit_damage'),('EMAIL','D-SUM',1,3,'transit_damage'),('OTHER-LINE','D-SUM',2,1,'transit_damage');`);
});

async function asRep(sql: string) {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query(`select set_config('request.jwt.claim.sub', '${REP}', true)`);
    return (await tx.query(sql)).rows;
  });
}

describe("main rule: one credit per order line", () => {
  it("the first credit on an order line is allowed", async () => {
    await expect(asRep("insert into credits (claim_id, route, amount) values ('FORM','replacement',267)")).resolves.toBeDefined();
  });
  it("a second credit on the same order line is refused, even from a different claim (form + email)", async () => {
    await expect(asRep("insert into credits (claim_id, route, amount) values ('EMAIL','replacement',267)"))
      .rejects.toThrow(/one_credit_per_order_line/);
  });
  it("a different order line on the same order can still be credited", async () => {
    await expect(asRep("insert into credits (claim_id, route, amount) values ('OTHER-LINE','replacement',89)")).resolves.toBeDefined();
  });
  it("the order line can't be faked: it always comes from the claim", async () => {
    await expect(asRep("insert into credits (claim_id, order_line_id, route, amount) values ('EMAIL', 999, 'replacement', 1)"))
      .rejects.toThrow(/one_credit_per_order_line/);
  });
});
