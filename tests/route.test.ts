import { describe, expect, it } from "vitest";
import { suggestRoute } from "../lib/route";
import { CASES, deliveredOn, invoicedOn, products } from "../lib/seedData";

// Fixed "today" so results never depend on the day the tests run (a Wednesday).
const TODAY = "2026-12-09";
const PRODUCTS = products(TODAY);

function run(id: string) {
  const c = CASES.find((x) => x.id === id)!;
  const p = PRODUCTS.find((x) => x.sku === c.sku)!;
  return {
    c,
    r: suggestRoute({
      reason: c.reason,
      qty: c.claimQty,
      unitPrice: p.unit_price,
      reportedOn: TODAY,
      deliveredOn: deliveredOn(c, TODAY),
      invoicedOn: invoicedOn(c, TODAY),
      photoCount: c.photos,
      cartonDamaged: c.cartonDamaged,
      product: { isSeasonal: p.is_seasonal, seasonEnd: p.season_end, safetyRated: p.safety_rated },
    }),
  };
}

describe("training cases (rules were written against these)", () => {
  for (const c of CASES.filter((x) => x.set === "training")) {
    it(`${c.id} routes to ${c.expected}${c.expectedNeedsAm ? " and needs an AM" : ""}`, () => {
      const { r } = run(c.id);
      expect(r.route).toBe(c.expected);
      expect(r.needsAm).toBe(c.expectedNeedsAm);
    });
  }

  it("R-106 replacement value is $1,846, over the $500 limit", () => {
    expect(run("R-106").r.amount).toBe(1846);
  });

  it("R-111 return credit is $620.10 less 10% = $558.09, still over $500", () => {
    expect(run("R-111").r.amount).toBe(558.09);
  });
});

describe("held-out cases (not used to write the rules)", () => {
  for (const c of CASES.filter((x) => x.set === "heldout")) {
    it(`${c.id} routes to ${c.expected}`, () => {
      const { r } = run(c.id);
      expect(r.route).toBe(c.expected);
      expect(r.needsAm).toBe(c.expectedNeedsAm);
    });
  }
});

describe("edges of the rules", () => {
  const base = {
    reason: "transit_damage" as const, qty: 1, unitPrice: 100, reportedOn: TODAY,
    invoicedOn: "2026-11-20", photoCount: 1, cartonDamaged: true,
    product: { isSeasonal: false, seasonEnd: null, safetyRated: "no" as const },
  };
  it("exactly 10 business days after delivery is still inside the window", () => {
    expect(suggestRoute({ ...base, deliveredOn: "2026-11-25" }).route).toBe("replacement");
  });
  it("11 business days is outside the window", () => {
    expect(suggestRoute({ ...base, deliveredOn: "2026-11-24" }).route).toBe("needs_lead");
  });
  it("a damaged helmet is replaced and flagged never to be resold", () => {
    const r = suggestRoute({ ...base, deliveredOn: "2026-12-07", product: { ...base.product, safetyRated: "yes" } });
    expect(r.route).toBe("replacement");
    expect(r.notes.join(" ")).toMatch(/never be resold/);
  });
  it("an unopened return at 121 days is denied", () => {
    expect(suggestRoute({ ...base, reason: "unopened_return", deliveredOn: null, invoicedOn: "2026-08-10" }).route).toBe("deny");
  });

  it("R-201 fix: crushed retail box on a safety item goes to the lead, not a packaging credit", () => {
    const r = suggestRoute({ ...base, reason: "retail_box_crushed", cartonDamaged: false, deliveredOn: "2026-12-04",
      product: { ...base.product, safetyRated: "yes" } });
    expect(r.route).toBe("needs_lead");
  });
  it("R-207 fix: seasonal item with no season end on file goes to the lead", () => {
    const r = suggestRoute({ ...base, reason: "unopened_return", deliveredOn: null, invoicedOn: "2026-08-31",
      product: { isSeasonal: true, seasonEnd: null, safetyRated: "no" } });
    expect(r.route).toBe("needs_lead");
  });
});
