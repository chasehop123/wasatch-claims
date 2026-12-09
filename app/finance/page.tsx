import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireMe } from "@/lib/session";
import { money } from "@/lib/format";
import { ROUTE_LABELS, type Route } from "@/lib/route";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const me = await requireMe();
  if (me.role !== "finance" && me.role !== "lead") redirect("/");
  const supabase = await createClient();
  // Finance's row-level security returns approved credits only, and finance has no update rights.
  const { data: credits } = await supabase
    .from("credits")
    .select("id, claim_id, route, amount, approved_at, claims(dealers(name)), approver:profiles!credits_approved_by_fkey(full_name)")
    .not("approved_by", "is", null)
    .order("approved_at", { ascending: false });
  const total = (credits ?? []).reduce((n, c) => n + Number(c.amount), 0);

  return (
    <>
      <h1>Approved credits</h1>
      <p className="muted">Read-only. Post these in the finance system; nothing here can be changed.</p>
      <table>
        <thead>
          <tr><th>Claim</th><th>Dealer</th><th>Route</th><th className="num">Amount</th><th>Approved by</th><th>Approved</th></tr>
        </thead>
        <tbody>
          {(credits ?? []).map((c) => (
            <tr key={c.id}>
              <td>{c.claim_id}</td>
              <td>{(c.claims as unknown as { dealers: { name: string } } | null)?.dealers?.name}</td>
              <td>{ROUTE_LABELS[c.route as Route]}</td>
              <td className="num">{money(c.amount)}</td>
              <td>{(c.approver as unknown as { full_name: string } | null)?.full_name}</td>
              <td>{c.approved_at ? new Date(c.approved_at).toLocaleDateString() : ""}</td>
            </tr>
          ))}
          <tr><td colSpan={3}><b>Total</b></td><td className="num"><b>{money(total)}</b></td><td colSpan={2}></td></tr>
        </tbody>
      </table>
    </>
  );
}
