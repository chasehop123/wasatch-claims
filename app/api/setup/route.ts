// One-time demo setup: visit /api/setup?secret=YOUR_SETUP_SECRET after deploying.
// Creates the demo accounts, dealers, products, the 12 orders from Sam's cases, and the 5 training claims.
// Safe to run again: it skips anything that already exists.

import { createAdminClient } from "@/lib/supabase/server";
import { CASES, DEALERS, DEMO_STAFF, dealerEmail, deliveredOn, invoicedOn, products } from "@/lib/seedData";
import { routeFor, statusForRoute, type LineInfo } from "@/lib/claims";
import { today } from "@/lib/dates";

export const dynamic = "force-dynamic";

function placeholderPhoto(label: string): Blob {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">
  <rect width="640" height="480" fill="#d9e0dc"/><rect x="170" y="140" width="300" height="200" fill="#b08b5a" stroke="#6b5232" stroke-width="6"/>
  <text x="320" y="400" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#1d2a24">${label}</text>
  <text x="320" y="430" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#5d6b64">Demo placeholder photo</text></svg>`;
  return new Blob([svg], { type: "image/svg+xml" });
}

export async function GET(request: Request) {
  const secret = new URL(request.url).searchParams.get("secret");
  if (!process.env.SETUP_SECRET || secret !== process.env.SETUP_SECRET) {
    return Response.json({ error: "Wrong or missing secret" }, { status: 401 });
  }
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 8) {
    return Response.json({ error: "Set DEMO_PASSWORD (8+ characters) first" }, { status: 400 });
  }

  const db = createAdminClient();
  const log: string[] = [];
  const t = today();
  const fail = (step: string, msg: string) => Response.json({ error: `${step}: ${msg}`, log }, { status: 500 });

  // Records
  let r = await db.from("dealers").upsert(DEALERS.map((d) => ({ ...d, email: dealerEmail(d.id) })));
  if (r.error) return fail("dealers", r.error.message);
  r = await db.from("products").upsert(products(t).map((p) => ({ ...p })));
  if (r.error) return fail("products", r.error.message);
  r = await db.from("orders").upsert(
    CASES.map((c) => ({ order_no: c.orderNo, dealer_id: c.dealerId, invoiced_on: invoicedOn(c, t), delivered_on: deliveredOn(c, t) })),
  );
  if (r.error) return fail("orders", r.error.message);
  r = await db.from("order_lines").upsert(
    CASES.map((c) => ({ order_no: c.orderNo, line_no: 1, sku: c.sku, qty: c.lineQty, unit_price: products(t).find((p) => p.sku === c.sku)!.unit_price })),
    { onConflict: "order_no,line_no" },
  );
  if (r.error) return fail("order lines", r.error.message);
  log.push(`${DEALERS.length} dealers, ${CASES.length} orders loaded`);

  // Accounts (the login service is Supabase Auth; roles live in profiles)
  const { data: existing } = await db.auth.admin.listUsers({ perPage: 1000 });
  const byEmail = new Map((existing?.users ?? []).map((u) => [u.email, u.id]));
  const people = [
    ...DEMO_STAFF.map((s) => ({ ...s, dealer_id: null as string | null })),
    ...DEALERS.map((d) => ({ email: dealerEmail(d.id), full_name: d.name, role: "dealer" as const, dealer_id: d.id })),
  ];
  for (const p of people) {
    let id = byEmail.get(p.email);
    if (!id) {
      const { data, error } = await db.auth.admin.createUser({ email: p.email, password, email_confirm: true });
      if (error || !data.user) return fail(`user ${p.email}`, error?.message ?? "not created");
      id = data.user.id;
    }
    const { error } = await db.from("profiles").upsert({ user_id: id, full_name: p.full_name, role: p.role, dealer_id: p.dealer_id });
    if (error) return fail(`profile ${p.email}`, error.message);
  }
  log.push(`${people.length} accounts ready (password: DEMO_PASSWORD)`);

  // Training claims, with placeholder photos where Sam said photos came in
  for (const c of CASES.filter((x) => x.set === "training")) {
    const { data: found } = await db.from("claims").select("id").eq("id", c.id).maybeSingle();
    if (found) continue;
    const { data: line } = await db
      .from("order_lines")
      .select("id, order_no, sku, qty, unit_price, orders(dealer_id, invoiced_on, delivered_on), products(name, is_seasonal, season_end, safety_rated)")
      .eq("order_no", c.orderNo)
      .single();
    const info = line as unknown as LineInfo;
    const route = routeFor(info, { reason: c.reason, qty: c.claimQty, carton_damaged: c.cartonDamaged, reported_on: t }, c.photos);
    const ins = await db.from("claims").insert({
      id: c.id, dealer_id: c.dealerId, order_line_id: info.id, qty: c.claimQty, reason: c.reason,
      carton_damaged: c.cartonDamaged, description: c.description, reported_on: t,
      suggested_route: route.route, route_reason: route.why, status: statusForRoute(route.route),
    });
    if (ins.error) return fail(`claim ${c.id}`, ins.error.message);
    for (let i = 1; i <= c.photos; i++) {
      const path = `${c.id}/placeholder-${i}.svg`;
      await db.storage.from("claim-photos").upload(path, placeholderPhoto(`${c.id} photo ${i}`), { contentType: "image/svg+xml", upsert: true });
      await db.from("claim_photos").insert({ claim_id: c.id, path });
    }
    log.push(`${c.id} added → ${route.route}`);
  }

  return Response.json({ ok: true, log });
}
