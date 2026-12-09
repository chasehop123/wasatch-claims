import type { SupabaseClient } from "@supabase/supabase-js";
import { suggestRoute, type Reason, type RouteResult } from "./route";
import { today } from "./dates";

export interface LineInfo {
  id: number;
  order_no: string;
  sku: string;
  qty: number;
  unit_price: number;
  orders: { dealer_id: string; invoiced_on: string; delivered_on: string | null };
  products: { name: string; is_seasonal: boolean; season_end: string | null; safety_rated: "yes" | "no" | "unknown" };
}

export const LINE_SELECT =
  "id, order_no, sku, qty, unit_price, orders(dealer_id, invoiced_on, delivered_on), products(name, is_seasonal, season_end, safety_rated)";

export async function getLine(supabase: SupabaseClient, id: number): Promise<LineInfo | null> {
  const { data } = await supabase.from("order_lines").select(LINE_SELECT).eq("id", id).single();
  return (data as unknown as LineInfo) ?? null;
}

export function routeFor(
  line: LineInfo,
  claim: { reason: Reason; qty: number; carton_damaged: boolean | null; reported_on?: string },
  photoCount: number,
): RouteResult {
  return suggestRoute({
    reason: claim.reason,
    qty: claim.qty,
    unitPrice: Number(line.unit_price),
    reportedOn: claim.reported_on ?? today(),
    deliveredOn: line.orders.delivered_on,
    invoicedOn: line.orders.invoiced_on,
    photoCount,
    cartonDamaged: claim.carton_damaged,
    product: {
      isSeasonal: line.products.is_seasonal,
      seasonEnd: line.products.season_end,
      safetyRated: line.products.safety_rated,
    },
  });
}

export function statusForRoute(route: RouteResult["route"]): string {
  if (route === "needs_info") return "needs_info";
  if (route === "needs_lead") return "needs_lead";
  return "new";
}
