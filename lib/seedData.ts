// Demo data built from Sam's interview. Dates are relative to "today" so the demo works any day.
// Prices are our assumptions except where Sam gave a total (R-106 $1,846, R-111 $620).

import { addDays, subtractBusinessDays } from "./dates";
import type { Reason, Route } from "./route";

export const DEALERS = [
  { id: "D-RIV", name: "Riverbend Sports" },
  { id: "D-PIN", name: "Pine & Peak" },
  { id: "D-BAS", name: "Basin Gear" },
  { id: "D-ALP", name: "Alpenglow Gear" },
  { id: "D-SAW", name: "Sawtooth Supply" },
  { id: "D-SUM", name: "Summit Supply" },
  { id: "D-CAN", name: "Canyon Outfitters" },
  { id: "D-TRA", name: "Trailhead Co" },
  { id: "D-JUN", name: "Juniper Trail Co" },
  { id: "D-MES", name: "Mesa Mountain" },
  { id: "D-HIG", name: "High Basin Outfitters" },
  { id: "D-GRA", name: "Granite Peak" },
];

export function products(today: string) {
  return [
    { sku: "RL-HL", name: "RidgeLine Headlamp", unit_price: 34, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "WG-IG", name: "Insulated Winter Gloves", unit_price: 28, is_seasonal: true, season_end: addDays(today, -30), safety_rated: "no" },
    { sku: "BS-2P", name: "Basin 2P Tent", unit_price: 142, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "RL-FH", name: "RidgeLine Fleece Hat", unit_price: 20.67, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "SB-DP", name: "SwitchBack Daypack", unit_price: 89, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "SB-B1", name: "SwitchBack Bottle 1L", unit_price: 14, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "TG-BL", name: "TrailGuard Bike Light", unit_price: 45, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "KS-TP", name: "Kestrel Trekking Poles (pair)", unit_price: 79, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "EM-CL", name: "Ember Camp Lantern", unit_price: 39, is_seasonal: false, season_end: null, safety_rated: "unknown" },
    { sku: "SB-SP", name: "SwitchBack Sleeping Pad", unit_price: 69, is_seasonal: false, season_end: null, safety_rated: "no" },
    { sku: "TG-HM", name: "TrailGuard Helmet", unit_price: 95, is_seasonal: false, season_end: null, safety_rated: "yes" },
    { sku: "EM-ST", name: "Ember Camp Stove", unit_price: 65, is_seasonal: false, season_end: null, safety_rated: "yes" },
  ] as const;
}

export interface CaseDef {
  id: string;
  set: "training" | "heldout";
  dealerId: string;
  orderNo: string;
  sku: string;
  lineQty: number;
  claimQty: number;
  reason: Reason;
  cartonDamaged: boolean | null;
  photos: number;
  delivered: { businessDaysAgo: number } | { daysAgo: number };
  invoicedDaysAgo: number;
  description: string;
  expected: Route;
  expectedNeedsAm: boolean;
}

export const CASES: CaseDef[] = [
  // ---- Training: we designed the rules against these five ----
  { id: "R-103", set: "training", dealerId: "D-RIV", orderNo: "20498", sku: "RL-HL", lineQty: 6, claimQty: 6,
    reason: "retail_box_crushed", cartonDamaged: false, photos: 0, delivered: { businessDaysAgo: 3 }, invoicedDaysAgo: 8,
    description: "6 RidgeLine headlamps, retail boxes crushed, shipping carton looks fine. No photos yet.",
    expected: "needs_info", expectedNeedsAm: false },
  { id: "R-104", set: "training", dealerId: "D-PIN", orderNo: "20301", sku: "WG-IG", lineQty: 15, claimQty: 15,
    reason: "unopened_return", cartonDamaged: null, photos: 0, delivered: { daysAgo: 65 }, invoicedDaysAgo: 70,
    description: "Returning 15 insulated winter gloves, unopened.",
    expected: "deny", expectedNeedsAm: false },
  { id: "R-106", set: "training", dealerId: "D-BAS", orderNo: "20520", sku: "BS-2P", lineQty: 13, claimQty: 13,
    reason: "transit_damage", cartonDamaged: true, photos: 2, delivered: { businessDaysAgo: 9 }, invoicedDaysAgo: 16,
    description: "2 cartons of Basin 2P tents soaked through; carrier left them in the rain.",
    expected: "replacement", expectedNeedsAm: true },
  { id: "R-109", set: "training", dealerId: "D-ALP", orderNo: "20476", sku: "RL-HL", lineQty: 4, claimQty: 4,
    reason: "transit_damage", cartonDamaged: null, photos: 2, delivered: { businessDaysAgo: 14 }, invoicedDaysAgo: 24,
    description: "4 RidgeLine headlamps damaged in transit, found when unpacking.",
    expected: "needs_lead", expectedNeedsAm: false },
  { id: "R-111", set: "training", dealerId: "D-SAW", orderNo: "20188", sku: "RL-FH", lineQty: 30, claimQty: 30,
    reason: "unopened_return", cartonDamaged: null, photos: 0, delivered: { daysAgo: 114 }, invoicedDaysAgo: 118,
    description: "Returning 30 unopened RidgeLine fleece hats.",
    expected: "return", expectedNeedsAm: true },

  // ---- Held out: never used to write the rules; Stage 7 tests against these ----
  { id: "R-101", set: "heldout", dealerId: "D-SUM", orderNo: "20511", sku: "SB-DP", lineQty: 12, claimQty: 3,
    reason: "transit_damage", cartonDamaged: true, photos: 3, delivered: { businessDaysAgo: 4 }, invoicedDaysAgo: 10,
    description: "Carton crushed on one corner, 3 SwitchBack daypacks with torn fabric.",
    expected: "replacement", expectedNeedsAm: false },
  { id: "R-102", set: "heldout", dealerId: "D-CAN", orderNo: "19980", sku: "SB-B1", lineQty: 20, claimQty: 20,
    reason: "unopened_return", cartonDamaged: null, photos: 0, delivered: { daysAgo: 80 }, invoicedDaysAgo: 85,
    description: "Return 20 unopened SwitchBack Bottle 1L.",
    expected: "return", expectedNeedsAm: false },
  { id: "R-105", set: "heldout", dealerId: "D-TRA", orderNo: "20530", sku: "TG-BL", lineQty: 40, claimQty: 8,
    reason: "defect", cartonDamaged: null, photos: 2, delivered: { businessDaysAgo: 2 }, invoicedDaysAgo: 7,
    description: "8 of 40 TrailGuard bike lights don't power on out of the box.",
    expected: "needs_lead", expectedNeedsAm: false },
  { id: "R-107", set: "heldout", dealerId: "D-JUN", orderNo: "20443", sku: "RL-HL", lineQty: 10, claimQty: 10,
    reason: "lost_delivery", cartonDamaged: null, photos: 0, delivered: { daysAgo: 90 }, invoicedDaysAgo: 95,
    description: "Order shows delivered but never arrived. Shared alley loading dock.",
    expected: "needs_lead", expectedNeedsAm: false },
  { id: "R-108", set: "heldout", dealerId: "D-MES", orderNo: "20410", sku: "KS-TP", lineQty: 10, claimQty: 10,
    reason: "opened_return", cartonDamaged: null, photos: 0, delivered: { daysAgo: 26 }, invoicedDaysAgo: 30,
    description: "Return 10 opened pairs of Kestrel trekking poles; customers didn't like the grip.",
    expected: "deny", expectedNeedsAm: false },
  { id: "R-110", set: "heldout", dealerId: "D-HIG", orderNo: "20535", sku: "EM-CL", lineQty: 3, claimQty: 3,
    reason: "transit_damage", cartonDamaged: true, photos: 2, delivered: { businessDaysAgo: 1 }, invoicedDaysAgo: 6,
    description: "3 Ember camp lanterns with cracked lenses, carton dented. Dealer asks to sell them at a discount.",
    expected: "needs_lead", expectedNeedsAm: false },
  { id: "R-112", set: "heldout", dealerId: "D-GRA", orderNo: "20501", sku: "SB-SP", lineQty: 5, claimQty: 1,
    reason: "transit_damage", cartonDamaged: false, photos: 2, delivered: { businessDaysAgo: 3 }, invoicedDaysAgo: 9,
    description: "1 of 5 SwitchBack sleeping pads has a puncture. Carton and retail packaging fine.",
    expected: "needs_lead", expectedNeedsAm: false },
];

export function deliveredOn(c: CaseDef, today: string): string {
  return "businessDaysAgo" in c.delivered
    ? subtractBusinessDays(today, c.delivered.businessDaysAgo)
    : addDays(today, -c.delivered.daysAgo);
}

export function invoicedOn(c: CaseDef, today: string): string {
  return addDays(today, -c.invoicedDaysAgo);
}

export const DEMO_STAFF = [
  { email: "sam@wasatch.demo", full_name: "Sam (Support lead)", role: "lead" },
  { email: "jordan@wasatch.demo", full_name: "Jordan Reyes (Rep)", role: "rep" },
  { email: "kim@wasatch.demo", full_name: "Kim Ortiz (Rep)", role: "rep" },
  { email: "alex@wasatch.demo", full_name: "Alex Moreno (Account manager)", role: "am" },
  { email: "taylor@wasatch.demo", full_name: "Taylor Brooks (Account manager)", role: "am" },
  { email: "priya@wasatch.demo", full_name: "Priya (Finance)", role: "finance" },
  { email: "mcp-agent@wasatch.demo", full_name: "MCP agent (acts as a rep)", role: "rep" },
] as const;

export function dealerEmail(dealerId: string): string {
  return dealerId.toLowerCase().replace("d-", "") + "@dealer.demo";
}
