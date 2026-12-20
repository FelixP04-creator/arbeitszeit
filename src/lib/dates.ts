const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' aus lokalen Datumswerten (keine UTC-Verschiebung). */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' → lokales Date-Objekt. */
export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

export function monthKey(date: Date | string): string {
  return typeof date === 'string' ? date.slice(0, 7) : toISODate(date).slice(0, 7);
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function addDays(d: Date, days: number): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Montag–Sonntag der Woche, in der `date` liegt. */
export function weekBounds(date: Date = new Date()): { start: string; end: string } {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = addDays(d, diffToMonday);
  return { start: toISODate(monday), end: toISODate(addDays(monday, 6)) };
}

export function compareDateTime(a: { date: string; start: string }, b: { date: string; start: string }): number {
  return `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`);
}
