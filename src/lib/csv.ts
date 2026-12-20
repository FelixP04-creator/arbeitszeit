import type { WorkEntry } from './types';
import { entryMinutes, entryTotalCents, entryWageCents, type Rounding } from './calc';
import { formatDateDE } from './format';

const SEP = ';';

function escapeCell(value: string | number): string {
  const text = String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function centsCell(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function hoursCell(minutes: number): string {
  return (minutes / 60).toFixed(2).replace('.', ',');
}

/** CSV mit Semikolon, deutschem Dezimalkomma und BOM — öffnet sauber in Excel. */
export function buildCsv(entries: WorkEntry[], rounding: Rounding = 0): string {
  const header = [
    'Datum',
    'Wochentag',
    'Beginn',
    'Ende',
    'Pause (Min)',
    'Stunden',
    'Stundensatz (EUR)',
    'Lohn (EUR)',
    'Trinkgeld (EUR)',
    'Summe (EUR)',
    'Notiz',
    'Kalender',
  ];
  const rows = entries.map((entry) => {
    const minutes = entryMinutes(entry, rounding);
    const date = formatDateDE(entry.date);
    return [
      entry.date,
      date.slice(0, 2),
      entry.start,
      entry.end,
      entry.breakMin,
      hoursCell(minutes),
      centsCell(entry.rateCents),
      centsCell(entryWageCents(entry, rounding)),
      centsCell(entry.tipsCents),
      centsCell(entryTotalCents(entry, rounding)),
      entry.note,
      entry.calendar ? 'ja' : 'nein',
    ].map(escapeCell);
  });
  return '\ufeff' + [header.map(escapeCell), ...rows].map((row) => row.join(SEP)).join('\r\n');
}

export function csvFileName(month: string): string {
  return month === 'all' ? 'stundenklar-alle-eintraege.csv' : `stundenklar-${month}.csv`;
}

export function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
