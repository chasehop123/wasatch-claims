export const money = (n: number | string | null | undefined) =>
  n === null || n === undefined ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const STATUS_LABELS: Record<string, string> = {
  new: "New",
  needs_info: "Needs info",
  needs_lead: "Needs lead",
  awaiting_am: "Awaiting AM",
  approved: "Approved",
  denied: "Denied",
  closed: "Closed",
};

export const OPEN_STATUSES = ["new", "needs_info", "needs_lead", "awaiting_am"];
