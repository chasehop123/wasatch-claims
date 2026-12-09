// Runs the real migration in a real Postgres (PGlite) with a small stand-in for Supabase's auth schema,
// then breaks every rule on purpose as each role and checks the database says no.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const SUPABASE_STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;

const U = {
  sam: "00000000-0000-0000-0000-000000000001",
  jordan: "00000000-0000-0000-0000-000000000002",
  alex: "00000000-0000-0000-0000-000000000003",
  taylor: "00000000-0000-0000-0000-000000000004",
  priya: "00000000-0000-0000-0000-000000000005",
  riverbend: "00000000-0000-0000-0000-000000000006",
  basin: "00000000-0000-0000-0000-000000000007",
};

let db: PGlite;
export const refusals: Record<string, string> = {};

async function as<T>(user: string, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user]);
    const r = await tx.query<T>(sql, params);
    return r.rows;
  });
}

async function refused(label: string, user: string, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await as(user, sql, params);
  } catch (e) {
    const msg = (e as Error).message;
    refusals[label] = msg;
    return msg;
  }
  throw new Error(`Expected the database to refuse: ${label}`);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync("supabase/migrations/001_schema.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id, email) values
      ('${U.sam}','sam'),('${U.jordan}','jordan'),('${U.alex}','alex'),('${U.taylor}','taylor'),
      ('${U.priya}','priya'),('${U.riverbend}','riverbend'),('${U.basin}','basin');
    insert into dealers (id, name) values ('D-RIV','Riverbend Sports'),('D-BAS','Basin Gear'),('D-SUM','Summit Supply');
    insert into profiles (user_id, full_name, role, dealer_id) values
      ('${U.sam}','Sam','lead',null),('${U.jordan}','Jordan','rep',null),('${U.alex}','Alex','am',null),
      ('${U.taylor}','Taylor','am',null),('${U.priya}','Priya','finance',null),
      ('${U.riverbend}','Riverbend','dealer','D-RIV'),('${U.basin}','Basin','dealer','D-BAS');
    insert into products (sku, name, unit_price) values ('SB-DP','SwitchBack Daypack',89),('BS-2P','Basin 2P Tent',142),('RL-HL','RidgeLine Headlamp',34);
    insert into orders (order_no, dealer_id, invoiced_on, delivered_on) values
      ('20511','D-SUM','2026-11-29','2026-12-03'),('20520','D-BAS','2026-11-23','2026-11-26'),('20498','D-RIV','2026-12-01','2026-12-04');
    insert into order_lines (order_no, line_no, sku, qty, unit_price) values
      ('20511',1,'SB-DP',12,89),('20520',1,'BS-2P',13,142),('20498',1,'RL-HL',6,34);
    insert into claims (id, dealer_id, order_line_id, qty, reason) values
      ('R-101','D-SUM',1,3,'transit_damage'),
      ('R-101-EMAIL','D-SUM',1,3,'transit_damage'),  -- same claim, sent again by email
      ('R-106','D-BAS',2,13,'transit_damage'),
      ('R-103','D-RIV',3,6,'retail_box_crushed');
  `);
});

describe("THE RULE: one credit per order line", () => {
  it("a rep credits R-101's line once ($267, under $500, approved by the rep)", async () => {
    const rows = await as<{ id: number }>(U.jordan,
      "insert into credits (claim_id, route, amount, approved_by) values ('R-101','replacement',267,$1) returning id", [U.jordan]);
    expect(rows).toHaveLength(1);
    const [claim] = await as<{ status: string }>(U.jordan, "select status from claims where id='R-101'");
    expect(claim.status).toBe("approved");
  });

  it("the duplicate email claim for the same line is refused", async () => {
    const msg = await refused("duplicate credit", U.jordan,
      "insert into credits (claim_id, route, amount) values ('R-101-EMAIL','replacement',267)");
    expect(msg).toMatch(/one_credit_per_order_line/);
  });

  it("the lead can't get around it either", async () => {
    await refused("duplicate credit (lead)", U.sam,
      "insert into credits (claim_id, route, amount) values ('R-101-EMAIL','replacement',1)");
  });
});

describe("credits over $500 need an account manager", () => {
  it("a rep can set up the $1,846 credit, and the claim waits on an AM", async () => {
    await as(U.jordan, "insert into credits (claim_id, route, amount) values ('R-106','replacement',1846)");
    const [claim] = await as<{ status: string }>(U.jordan, "select status from claims where id='R-106'");
    expect(claim.status).toBe("awaiting_am");
  });

  it("the rep approving it is refused", async () => {
    const msg = await refused("rep approves $1,846", U.jordan,
      "update credits set approved_by = $1 where claim_id = 'R-106'", [U.jordan]);
    expect(msg).toMatch(/over \$500/);
  });

  it("the lead approving it is refused", async () => {
    await refused("lead approves $1,846", U.sam, "update credits set approved_by = $1 where claim_id = 'R-106'", [U.sam]);
  });

  it("a rep can't approve in an AM's name", async () => {
    const msg = await refused("rep approves as AM", U.jordan,
      "update credits set approved_by = $1 where claim_id = 'R-106'", [U.alex]);
    expect(msg).toMatch(/only approve as yourself/);
  });

  it("an AM approves it", async () => {
    await as(U.alex, "update credits set approved_by = $1 where claim_id = 'R-106'", [U.alex]);
    const [claim] = await as<{ status: string }>(U.alex, "select status from claims where id='R-106'");
    expect(claim.status).toBe("approved");
  });

  it("an approved credit can't be changed afterward", async () => {
    await refused("change approved amount", U.jordan, "update credits set amount = 2000 where claim_id = 'R-106'");
  });

  it("an AM can't approve a credit they created", async () => {
    await as(U.taylor, "insert into credits (claim_id, route, amount) values ('R-103','packaging_credit',600)");
    const msg = await refused("AM approves own credit", U.taylor,
      "update credits set approved_by = $1 where claim_id = 'R-103'", [U.taylor]);
    expect(msg).toMatch(/they created/);
  });
});

describe("roles: each role sees and does only its own part", () => {
  it("a dealer sees only its own claims", async () => {
    const rows = await as<{ id: string }>(U.riverbend, "select id from claims order by id");
    expect(rows.map((r) => r.id)).toEqual(["R-103"]);
  });

  it("a dealer can't file a claim on another dealer's order", async () => {
    await refused("dealer files on another dealer's order", U.riverbend,
      "insert into claims (dealer_id, order_line_id, qty, reason) values ('D-BAS',2,1,'transit_damage')");
  });

  it("a dealer can't create a credit", async () => {
    const msg = await refused("dealer creates credit", U.riverbend,
      "insert into credits (claim_id, route, amount) values ('R-103','packaging_credit',30.6)");
    expect(msg).toMatch(/row-level security|Only reps/);
  });

  it("a dealer filing a claim can't set its outcome (status is reset to new)", async () => {
    const [row] = await as<{ status: string; final_route: string | null }>(U.riverbend,
      "insert into claims (dealer_id, order_line_id, qty, reason, status, final_route) values ('D-RIV',3,1,'transit_damage','approved','replacement') returning status, final_route");
    expect(row).toEqual({ status: "new", final_route: null });
  });

  it("finance sees approved credits only and can't change them", async () => {
    const rows = await as<{ claim_id: string }>(U.priya, "select claim_id from credits order by claim_id");
    expect(rows.map((r) => r.claim_id)).toEqual(["R-101", "R-106"]);
    const changed = await as(U.priya, "update credits set amount = 1 returning id");
    expect(changed).toHaveLength(0);
  });

  it("nobody can delete a claim", async () => {
    const deleted = await as(U.sam, "delete from claims where id = 'R-103' returning id").catch((e) => e);
    expect(Array.isArray(deleted) ? deleted.length : 0).toBe(0);
  });

  it("staff can't mark a claim approved without an approved credit", async () => {
    await refused("status set to approved by hand", U.jordan, "update claims set status = 'approved' where id = 'R-101-EMAIL'");
  });

  it("prints what the database said", () => {
    console.log("\n=== What the database said when we broke the rules ===");
    for (const [k, v] of Object.entries(refusals)) console.log(`- ${k}: ${v}`);
    expect(Object.keys(refusals).length).toBeGreaterThan(5);
  });
});
