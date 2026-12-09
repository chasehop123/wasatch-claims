// Handbook routing rules (Section 7 and the return rules Sam gave us).
// Plain rules, no AI: the same claim always gets the same route, and every rule is tested.

import { businessDaysBetween, daysBetween } from "./dates";

export type Reason =
  | "transit_damage"
  | "retail_box_crushed"
  | "unopened_return"
  | "opened_return"
  | "defect"
  | "lost_delivery"
  | "other";

export type Route =
  | "packaging_credit"
  | "replacement"
  | "return"
  | "deny"
  | "needs_info"
  | "needs_lead";

export interface RouteInput {
  reason: Reason;
  qty: number;
  unitPrice: number;
  reportedOn: string; // YYYY-MM-DD
  deliveredOn: string | null;
  invoicedOn: string;
  photoCount: number;
  cartonDamaged: boolean | null; // null = not said
  product: {
    isSeasonal: boolean;
    seasonEnd: string | null;
    safetyRated: "yes" | "no" | "unknown";
  };
}

export interface RouteResult {
  route: Route;
  /** Suggested credit in dollars (replacement value counts as a credit for the $500 rule). */
  amount: number | null;
  needsAm: boolean;
  why: string;
  notes: string[];
}

export const PHOTO_WINDOW_BUSINESS_DAYS = 10;
export const RETURN_WINDOW_DAYS = 120;
export const RESTOCKING_FEE = 0.1;
export const PACKAGING_CREDIT = 0.15;
export const AM_LIMIT = 500;

const money = (n: number) => Math.round(n * 100) / 100;

function result(route: Route, amount: number | null, why: string, notes: string[] = []): RouteResult {
  const amt = amount === null ? null : money(amount);
  return { route, amount: amt, needsAm: amt !== null && amt > AM_LIMIT, why, notes };
}

export function suggestRoute(c: RouteInput): RouteResult {
  const value = c.qty * c.unitPrice;
  const damageReasons: Reason[] = ["transit_damage", "retail_box_crushed"];

  if (damageReasons.includes(c.reason)) {
    if (c.photoCount === 0) {
      return result("needs_info", null, "Damage claims need photos before anything can be decided (handbook Section 7).");
    }
    if (!c.deliveredOn) {
      return result("needs_lead", null, "No delivery date on the order, so the 10-business-day window can't be checked.");
    }
    const bd = businessDaysBetween(c.deliveredOn, c.reportedOn);
    if (bd > PHOTO_WINDOW_BUSINESS_DAYS) {
      return result(
        "needs_lead",
        null,
        `Reported ${bd} business days after delivery, past the ${PHOTO_WINDOW_BUSINESS_DAYS}-day window, so it doesn't qualify as transit damage. Whether to make an exception is the lead's call.`,
      );
    }

    if (c.reason === "retail_box_crushed") {
      // Fix after held-out case R-201: a safety item in a crushed box may have taken a hit.
      if (c.product.safetyRated !== "no") {
        return result(
          "needs_lead",
          null,
          "Safety item (or safety rating unknown) with a crushed retail box: it may have taken a hit, so it can't just be repackaged and resold. Lead decides.",
        );
      }
      return result(
        "packaging_credit",
        value * PACKAGING_CREDIT,
        "Carton intact, retail box crushed: dealer chooses new packaging or a 15% credit.",
        ["Ask the dealer which they want: new packaging or the 15% credit."],
      );
    }

    // transit_damage
    if (c.cartonDamaged === false) {
      return result(
        "needs_lead",
        null,
        "Shipping carton wasn't damaged, so this looks like a defect rather than transit damage. Lead decides (may be warranty).",
      );
    }
    if (c.product.safetyRated === "unknown") {
      return result(
        "needs_lead",
        null,
        "Unit damaged in transit, but nobody has confirmed whether this product is safety-rated. Lead checks before any resale or discount is agreed.",
      );
    }
    const notes = ["Tell the dealer not to throw the damaged units away until the claim is settled."];
    if (c.product.safetyRated === "yes") {
      notes.push("Safety item: the damaged units must never be resold.");
    }
    return result("replacement", value, "Unit damaged in transit within the window, with photos: replace it.", notes);
  }

  if (c.reason === "unopened_return") {
    const age = daysBetween(c.invoicedOn, c.reportedOn);
    if (age > RETURN_WINDOW_DAYS) {
      return result("deny", null, `Invoiced ${age} days ago, past the ${RETURN_WINDOW_DAYS}-day return window.`);
    }
    // Fix after held-out case R-207: seasonal with no season-end date on file can't be checked.
    if (c.product.isSeasonal && !c.product.seasonEnd) {
      return result("needs_lead", null, "Seasonal item, but no season-end date is on file, so we can't tell if the season has closed. Lead checks.");
    }
    if (c.product.isSeasonal && c.product.seasonEnd && c.reportedOn > c.product.seasonEnd) {
      return result("deny", null, `Seasonal item and the season closed on ${c.product.seasonEnd}, so it can't come back.`, [
        "Inside 120 days, but seasonal: a common misroute.",
      ]);
    }
    return result(
      "return",
      value * (1 - RESTOCKING_FEE),
      `Unopened, invoiced ${age} days ago (inside ${RETURN_WINDOW_DAYS}), so it can come back with the 10% restocking fee.`,
    );
  }

  if (c.reason === "opened_return") {
    return result("deny", null, "Returns are for unopened stock only.", [
      "Telling a dealer no is the lead's call: Sam phones the dealer.",
    ]);
  }

  if (c.reason === "defect") {
    return result("needs_lead", null, "Sounds like a defect, not damage or a return. Lead decides whether it goes through warranty.");
  }

  if (c.reason === "lost_delivery") {
    return result("needs_lead", null, "Lost delivery: no handbook rule covers it. Lead checks carrier proof of delivery.");
  }

  return result("needs_lead", null, "Doesn't fit a handbook rule, so the lead decides.");
}

export const ROUTE_LABELS: Record<Route, string> = {
  packaging_credit: "Packaging credit (15%)",
  replacement: "Replacement",
  return: "Return (10% restocking fee)",
  deny: "Deny",
  needs_info: "Needs info from dealer",
  needs_lead: "Needs lead (Sam)",
};

export const REASON_LABELS: Record<Reason, string> = {
  transit_damage: "Damaged in shipping",
  retail_box_crushed: "Retail box crushed (shipping carton fine)",
  unopened_return: "Return unopened stock",
  opened_return: "Return opened stock",
  defect: "Doesn't work / defective",
  lost_delivery: "Never arrived",
  other: "Something else",
};
