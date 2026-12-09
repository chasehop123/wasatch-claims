import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireMe, isStaff } from "@/lib/session";
import { money } from "@/lib/format";
import { ROUTE_LABELS, AM_LIMIT, type Route } from "@/lib/route";
import { approveCredit } from "../claims/actions";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const me = await requireMe();
  if (!isStaff(me.role)) redirect("/");
  const { error, ok } = await searchParams;
  const supabase = await createClient();
  const { data: credits } = await supabase
    .from("credits")
    .select("id, claim_id, route, amount, created_at, claims(dealers(name)), creator:profiles!credits_created_by_fkey(full_name)")
    .is("approved_by", null)
    .order("created_at");

  return (
    <>
      <h1>Credits waiting for approval</h1>
      <p className="muted">
        Reps and the lead approve up to {money(AM_LIMIT)}. Anything over that needs any of the three account managers,
        and an account manager can't approve a credit they set up. The database enforces both.
      </p>
      {error && <div className="alert error">{error}</div>}
      {ok && <div className="alert ok">{ok}</div>}
      <table>
        <thead>
          <tr><th>Claim</th><th>Dealer</th><th>Route</th><th className="num">Amount</th><th>Set up by</th><th></th></tr>
        </thead>
        <tbody>
          {(credits ?? []).map((c) => {
            const dealer = (c.claims as unknown as { dealers: { name: string } } | null)?.dealers?.name;
            const creator = (c.creator as unknown as { full_name: string } | null)?.full_name;
            return (
              <tr key={c.id}>
                <td><Link href={`/claims/${c.claim_id}`}>{c.claim_id}</Link></td>
                <td>{dealer}</td>
                <td>{ROUTE_LABELS[c.route as Route]}</td>
                <td className="num">{money(c.amount)} {Number(c.amount) > AM_LIMIT && <span className="pill awaiting_am">AM</span>}</td>
                <td>{creator ?? "—"}</td>
                <td>
                  <form action={approveCredit}>
                    <input type="hidden" name="claim_id" value={c.claim_id} />
                    <input type="hidden" name="from" value="/approvals" />
                    <button>Approve</button>
                  </form>
                </td>
              </tr>
            );
          })}
          {credits?.length === 0 && <tr><td colSpan={6} className="muted">Nothing waiting.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
