// Checks supabase/break_it.sql gives the expected refusals and leaves the data untouched.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("break_it.sql: every rule break is refused and nothing is left behind", async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `);
  await db.exec(readFileSync("supabase/migrations/001_schema.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
    insert into profiles (user_id, full_name, role) values
      ('00000000-0000-0000-0000-000000000001','Sam (Support lead)','lead'),
      ('00000000-0000-0000-0000-000000000002','Jordan Reyes (Rep)','rep'),
      ('00000000-0000-0000-0000-000000000003','Alex Moreno (Account manager)','am');
    insert into dealers (id, name) values ('D-BAS','Basin Gear');
    insert into products (sku, name, unit_price) values ('BS-2P','Basin 2P Tent',142);
    insert into orders (order_no, dealer_id, invoiced_on, delivered_on) values ('20520','D-BAS','2026-11-23','2026-11-26');
    insert into order_lines (order_no, line_no, sku, qty, unit_price) values ('20520',1,'BS-2P',13,142);
    insert into claims (id, dealer_id, order_line_id, qty, reason) values ('R-106','D-BAS',1,13,'transit_damage');
  `);
  await db.exec(readFileSync("supabase/break_it.sql", "utf8").replace(/select \* from public\.break_the_rules\(\);\s*$/, ""));
  const { rows } = await db.query<{ attempt: string; database_said: string }>("select * from public.break_the_rules()");
  console.log("\n" + rows.map((x) => `${x.attempt}\n   → ${x.database_said}`).join("\n"));

  expect(rows).toHaveLength(7);
  expect(rows.filter((x) => x.database_said === "NOT REFUSED")).toHaveLength(0);
  expect(rows[1].database_said).toMatch(/one_credit_per_order_line/);
  const left = await db.query("select * from credits");
  expect(left.rows).toHaveLength(0);
  const claim = await db.query<{ status: string }>("select status from claims where id='R-106'");
  expect(claim.rows[0].status).toBe("new");
});
