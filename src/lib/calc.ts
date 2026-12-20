import type { Totals, WorkEntry } from './types';
import { monthKey, weekBounds } from './dates';

export type Rounding = 0 | 5 | 15;

/** 'HH:mm' → Minuten seit Mitternacht. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(total: number): string {
  const normalized = ((total % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function roundToStep(minutes: number, step: Rounding): number {
  if (step <= 0) return Math.round(minutes);
  return Math.round(minutes / step) * step;
}

/**
 * Netto-Arbeitszeit in Minuten.
 * Ende <= Start ⇒ Schicht über Mitternacht.
 */
export function durationMinutes(
  start: string,
  end: string,
  breakMin = 0,
  rounding: Rounding = 0,
): number {
  const startMin = timeToMinutes(start);
  let endMin = timeToMinutes(end);
  if (endMin === startMin) return 0;
  if (endMin < startMin) endMin += 24 * 60;
  const gross = Math.max(0, endMin - startMin);
  const net = Math.max(0, gross - Math.max(0, Math.round(breakMin)));
  return Math.max(0, roundToStep(net, rounding));
}

export function entryMinutes(entry: Pick<WorkEntry, 'start' | 'end' | 'breakMin'>, rounding: Rounding = 0): number {
  return durationMinutes(entry.start, entry.end, entry.breakMin, rounding);
}

/** Lohn ohne Trinkgeld, in Cent. */
export function entryWageCents(entry: Pick<WorkEntry, 'start' | 'end' | 'breakMin' | 'rateCents'>, rounding: Rounding = 0): number {
  return Math.round((entryMinutes(entry, rounding) / 60) * Math.max(0, entry.rateCents));
}

/** Lohn + Trinkgeld, in Cent. */
export function entryTotalCents(
  entry: Pick<WorkEntry, 'start' | 'end' | 'breakMin' | 'rateCents' | 'tipsCents'>,
  rounding: Rounding = 0,
): number {
  return entryWageCents(entry, rounding) + Math.max(0, Math.round(entry.tipsCents));
}

export function summarize(entries: WorkEntry[], rounding: Rounding = 0): Totals {
  const totals: Totals = { count: entries.length, minutes: 0, wageCents: 0, tipsCents: 0, totalCents: 0 };
  for (const entry of entries) {
    const minutes = entryMinutes(entry, rounding);
    const wage = Math.round((minutes / 60) * Math.max(0, entry.rateCents));
    const tips = Math.max(0, Math.round(entry.tipsCents));
    totals.minutes += minutes;
    totals.wageCents += wage;
    totals.tipsCents += tips;
    totals.totalCents += wage + tips;
  }
  return totals;
}

export function entriesForMonth(entries: WorkEntry[], month: string): WorkEntry[] {
  return entries.filter((entry) => entry.date.startsWith(month));
}

export function entriesForYear(entries: WorkEntry[], year: number): WorkEntry[] {
  return entries.filter((entry) => entry.date.startsWith(`${year}-`));
}

export function entriesForToday(entries: WorkEntry[], today: string): WorkEntry[] {
  return entries.filter((entry) => entry.date === today);
}

export function entriesForWeek(entries: WorkEntry[], date: Date = new Date()): WorkEntry[] {
  const bounds = weekBounds(date);
  return entries.filter((entry) => entry.date >= bounds.start && entry.date <= bounds.end);
}

/** 12 Monatssummen eines Jahres. */
export function monthlyTotals(entries: WorkEntry[], year: number, rounding: Rounding = 0): Totals[] {
  const result: Totals[] = Array.from({ length: 12 }, () => ({
    count: 0,
    minutes: 0,
    wageCents: 0,
    tipsCents: 0,
    totalCents: 0,
  }));
  for (const entry of entries) {
    if (!entry.date.startsWith(`${year}-`)) continue;
    const monthIndex = Number(entry.date.slice(5, 7)) - 1;
    if (monthIndex < 0 || monthIndex > 11) continue;
    const minutes = entryMinutes(entry, rounding);
    const wage = Math.round((minutes / 60) * Math.max(0, entry.rateCents));
    const tips = Math.max(0, Math.round(entry.tipsCents));
    const bucket = result[monthIndex];
    bucket.count += 1;
    bucket.minutes += minutes;
    bucket.wageCents += wage;
    bucket.tipsCents += tips;
    bucket.totalCents += wage + tips;
  }
  return result;
}

/** Monatsschlüssel aller Einträge, neueste zuerst. */
export function availableMonths(entries: WorkEntry[]): string[] {
  return Array.from(new Set(entries.map((entry) => monthKey(entry.date)))).sort((a, b) => b.localeCompare(a));
}

/**
 * Hochrechnung des Monats anhand des bisherigen Tempos.
 * `dayOfMonth` ist 1-basiert.
 */
export function projectMonthCents(currentCents: number, dayOfMonth: number, days: number): number {
  if (dayOfMonth <= 0) return 0;
  return Math.round((currentCents / dayOfMonth) * days);
}
