import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireMe, isStaff } from "@/lib/session";
import { OPEN_STATUSES, STATUS_LABELS } from "@/lib/format";
import { ROUTE_LABELS, REASON_LABELS, type Route, type Reason } from "@/lib/route";

export const dynamic = "force-dynamic";

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await requireMe();
  if (me.role === "finance") redirect("/finance");
  const { status } = await searchParams;
  const supabase = await createClient();

  // Row-level security decides which claims come back: a dealer only ever gets its own.
  let q = supabase
    .from("claims")
    .select("id, status, reason, qty, suggested_route, final_route, reported_on, dealers(name), order_lines(order_no, sku)")
    .order("created_at", { ascending: false });
  if (status) q = q.eq("status", status);
  const { data: claims, error } = await q;

  const { data: all } = await supabase.from("claims").select("status");
  const counts: Record<string, number> = {};
  for (const c of all ?? []) counts[c.status] = (counts[c.status] ?? 0) + 1;
  const open = OPEN_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0);

  return (
    <>
      <h1>{me.role === "dealer" ? "Your claims" : "Claims"}</h1>
      {error && <div className="alert error">{error.message}</div>}

      <div className="counts">
        <Link href="/" className="count" style={{ textDecoration: "none", color: "inherit" }}>
          <b>{open}</b><span>Open</span>
        </Link>
        {OPEN_STATUSES.map((s) => (
          <Link key={s} href={`/?status=${s}`} className="count" style={{ textDecoration: "none", color: "inherit" }}>
            <b>{counts[s] ?? 0}</b><span>{STATUS_LABELS[s]}</span>
          </Link>
        ))}
      </div>

      {status && <p className="muted">Showing: {STATUS_LABELS[status]} · <Link href="/">show all</Link></p>}

      <table>
        <thead>
          <tr>
            <th>Claim</th>
            {isStaff(me.role) && <th>Dealer</th>}
            <th>Order</th>
            <th>Reason</th>
            <th className="num">Qty</th>
            <th>Route</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {(claims ?? []).map((c) => {
            const line = c.order_lines as unknown as { order_no: string; sku: string } | null;
            const dealer = c.dealers as unknown as { name: string } | null;
            const route = (c.final_route ?? c.suggested_route) as Route | null;
            return (
              <tr key={c.id}>
                <td><Link href={`/claims/${c.id}`}>{c.id}</Link></td>
                {isStaff(me.role) && <td>{dealer?.name}</td>}
                <td>{line?.order_no} · {line?.sku}</td>
                <td>{REASON_LABELS[c.reason as Reason]}</td>
                <td className="num">{c.qty}</td>
                <td>{route ? ROUTE_LABELS[route] : "—"}{!c.final_route && route ? <span className="muted"> (suggested)</span> : null}</td>
                <td><span className={`pill ${c.status}`}>{STATUS_LABELS[c.status]}</span></td>
              </tr>
            );
          })}
          {claims?.length === 0 && (
            <tr><td colSpan={7} className="muted">No claims.</td></tr>
          )}
        </tbody>
      </table>
    </>
  );
}
