// Dates are plain 'YYYY-MM-DD' strings, handled in UTC so they never shift by time zone.

export function toDate(s: string): Date {
  return new Date(s + "T00:00:00Z");
}

export function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function today(): string {
  return iso(new Date());
}

export function addDays(s: string, n: number): string {
  const d = toDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

function isWeekday(d: Date): boolean {
  const day = d.getUTCDay();
  return day !== 0 && day !== 6;
}

/** Business days after `from`, up to and including `to` (weekends skipped, no holidays). */
export function businessDaysBetween(from: string, to: string): number {
  const d = toDate(from);
  const end = toDate(to);
  let count = 0;
  while (d < end) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isWeekday(d)) count++;
  }
  return count;
}

/** The date that is `n` business days before `s`. */
export function subtractBusinessDays(s: string, n: number): string {
  const d = toDate(s);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() - 1);
    if (isWeekday(d)) left--;
  }
  return iso(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}
