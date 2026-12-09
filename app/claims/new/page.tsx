import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireMe } from "@/lib/session";
import { LINE_SELECT, type LineInfo } from "@/lib/claims";
import { REASON_LABELS } from "@/lib/route";
import { createClaim } from "../actions";

export const dynamic = "force-dynamic";

export default async function NewClaimPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const me = await requireMe();
  if (me.role === "finance") redirect("/finance");
  const { error } = await searchParams;
  const supabase = await createClient();
  // Dealers only get their own order lines back (row-level security).
  const { data } = await supabase.from("order_lines").select(LINE_SELECT).order("order_no");
  const lines = (data ?? []) as unknown as LineInfo[];

  return (
    <>
      <h1>New claim</h1>
      {error && <div className="alert error">{error}</div>}
      <div className="card">
        <form action={createClaim} className="stack">
          <label>
            Order line
            <select name="order_line_id" required defaultValue="">
              <option value="" disabled>Choose the order and item…</option>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  Order {l.order_no} · {l.products.name} · qty {l.qty}
                  {me.role !== "dealer" ? ` · ${l.orders.dealer_id}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            How many items?
            <input name="qty" type="number" min={1} required />
          </label>
          <label>
            What happened?
            <select name="reason" required defaultValue="">
              <option value="" disabled>Choose a reason…</option>
              {Object.entries(REASON_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>
            Was the outer shipping carton damaged?
            <select name="carton_damaged" defaultValue="">
              <option value="">Not sure / doesn't apply</option>
              <option value="yes">Yes</option>
              <option value="no">No, the carton was fine</option>
            </select>
          </label>
          <label>
            Details
            <textarea name="description" placeholder="What you found, when you unpacked it, anything else we should know." />
          </label>
          <label>
            Photos
            <small>Required for damage. Show the carton and the item.</small>
            <input name="photos" type="file" accept="image/*" multiple />
          </label>
          <div><button>Send claim</button></div>
        </form>
      </div>
    </>
  );
}
