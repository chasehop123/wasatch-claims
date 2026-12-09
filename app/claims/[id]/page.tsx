import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireMe, isStaff } from "@/lib/session";
import { getLine, routeFor } from "@/lib/claims";
import { money, STATUS_LABELS } from "@/lib/format";
import { REASON_LABELS, ROUTE_LABELS, AM_LIMIT, type Reason, type Route } from "@/lib/route";
import { addPhotos, approveCredit, createCredit, setStatus } from "../actions";

export const dynamic = "force-dynamic";

export default async function ClaimPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const me = await requireMe();
  const { id } = await params;
  const { error, ok } = await searchParams;
  const supabase = await createClient();

  const { data: claim } = await supabase.from("claims").select("*, dealers(name)").eq("id", id).single();
  if (!claim) notFound(); // also what a dealer sees for another dealer's claim

  const line = await getLine(supabase, claim.order_line_id);
  const { data: photos } = await supabase.from("claim_photos").select("id, path").eq("claim_id", id).order("id");
  const { data: credits } = await supabase.from("credits").select("*").eq("claim_id", id);
  const credit = credits?.[0];

  const signed = await Promise.all(
    (photos ?? []).map(async (p) => {
      const { data } = await supabase.storage.from("claim-photos").createSignedUrl(p.path, 3600);
      return { ...p, url: data?.signedUrl };
    }),
  );

  // Re-run the rules with today's photo count, so a claim that was missing photos updates itself.
  const live = line ? routeFor(line, claim, photos?.length ?? 0) : null;
  const staff = isStaff(me.role);
  const creditRoutes: Route[] = ["packaging_credit", "replacement", "return"];
  const suggestedCreditRoute = live && creditRoutes.includes(live.route) ? live.route : "replacement";

  return (
    <>
      <p><Link href="/">← All claims</Link></p>
      <h1>
        Claim {claim.id} <span className={`pill ${claim.status}`}>{STATUS_LABELS[claim.status]}</span>
      </h1>
      {error && <div className="alert error">{error}</div>}
      {ok && <div className="alert ok">{ok}</div>}

      <div className="card">
        <dl className="facts">
          <dt>Dealer</dt><dd>{(claim.dealers as { name: string } | null)?.name}</dd>
          <dt>Order line</dt><dd>Order {line?.order_no} · {line?.products.name} · {line?.qty} ordered at {money(line?.unit_price)}</dd>
          <dt>Claimed qty</dt><dd>{claim.qty}</dd>
          <dt>Reason</dt><dd>{REASON_LABELS[claim.reason as Reason]}</dd>
          <dt>Carton damaged</dt><dd>{claim.carton_damaged === null ? "Not said" : claim.carton_damaged ? "Yes" : "No"}</dd>
          <dt>Delivered</dt><dd>{line?.orders.delivered_on ?? "—"} (invoiced {line?.orders.invoiced_on})</dd>
          <dt>Reported</dt><dd>{claim.reported_on}</dd>
          <dt>Details</dt><dd>{claim.description || <span className="muted">—</span>}</dd>
        </dl>
      </div>

      <h2>Photos ({signed.length})</h2>
      <div className="card">
        {signed.length === 0 && <p className="muted">No photos yet.</p>}
        <div className="row">
          {signed.map((p) => (
            <a key={p.id} href={p.url} target="_blank">
              <img src={p.url} alt="" style={{ width: 140, height: 105, objectFit: "cover", borderRadius: 8, border: "1px solid var(--line)" }} />
            </a>
          ))}
        </div>
        <form action={addPhotos} className="row" style={{ marginTop: 12 }}>
          <input type="hidden" name="claim_id" value={claim.id} />
          <input name="photos" type="file" accept="image/*" multiple />
          <button className="secondary">Add photos</button>
        </form>
      </div>

      {staff && live && (
        <>
          <h2>Suggested route</h2>
          <div className="card">
            <p style={{ margin: 0 }}>
              <b>{ROUTE_LABELS[live.route]}</b>
              {live.amount !== null && <> · {money(live.amount)}</>}
              {live.needsAm && <> · <span className="pill awaiting_am">Needs an account manager (over {money(AM_LIMIT)})</span></>}
            </p>
            <p className="muted" style={{ margin: "6px 0 0" }}>{live.why}</p>
            {claim.route_reason?.startsWith("Possible duplicate") && (
              <p className="alert error" style={{ margin: "8px 0 0" }}>{claim.route_reason.split(".")[0]}.</p>
            )}
            {live.notes.length > 0 && <ul className="notes">{live.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          </div>
        </>
      )}

      <h2>Credit</h2>
      <div className="card">
        {credit ? (
          <>
            <p style={{ margin: 0 }}>
              {ROUTE_LABELS[credit.route as Route]} · <b>{money(credit.amount)}</b> ·{" "}
              {credit.approved_by ? <span className="pill approved">Approved {new Date(credit.approved_at).toLocaleDateString()}</span> : <span className="pill awaiting_am">Not approved yet</span>}
            </p>
            {staff && !credit.approved_by && (
              <form action={approveCredit} style={{ marginTop: 12 }}>
                <input type="hidden" name="claim_id" value={claim.id} />
                <button>Approve credit</button>
              </form>
            )}
          </>
        ) : staff ? (
          <form action={createCredit} className="row">
            <input type="hidden" name="claim_id" value={claim.id} />
            <label>Route
              <select name="route" defaultValue={suggestedCreditRoute}>
                {creditRoutes.map((r) => <option key={r} value={r}>{ROUTE_LABELS[r]}</option>)}
              </select>
            </label>
            <label>Amount ($)
              <input name="amount" type="number" step="0.01" min="0.01" required defaultValue={live?.amount ?? undefined} />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 400 }}>
              <input type="checkbox" name="approve_now" defaultChecked={!live?.needsAm} /> Approve now
            </label>
            <button>Create credit</button>
          </form>
        ) : (
          <p className="muted" style={{ margin: 0 }}>No credit yet.</p>
        )}
      </div>

      {staff && (
        <form action={setStatus} className="row">
          <input type="hidden" name="claim_id" value={claim.id} />
          <span className="muted">Set status:</span>
          {["needs_info", "needs_lead", "denied", "closed"].map((s) => (
            <button key={s} name="status" value={s} className="secondary">{STATUS_LABELS[s]}</button>
          ))}
        </form>
      )}
    </>
  );
}
