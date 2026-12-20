import { describe, expect, it } from 'vitest';
import {
  durationMinutes,
  entryMinutes,
  entryWageCents,
  monthlyTotals,
  projectMonthCents,
  summarize,
} from './calc';
import { weekBounds } from './dates';
import type { WorkEntry } from './types';
import { parseEuroToCents } from './format';

function entry(partial: Partial<WorkEntry>): WorkEntry {
  return {
    id: partial.id ?? 'e1',
    date: partial.date ?? '2026-12-01',
    start: partial.start ?? '09:00',
    end: partial.end ?? '17:00',
    breakMin: partial.breakMin ?? 0,
    rateCents: partial.rateCents ?? 1400,
    rateKind: partial.rateKind ?? 'standard',
    tipsCents: partial.tipsCents ?? 0,
    note: partial.note ?? '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    calendar: partial.calendar,
  };
}

describe('durationMinutes', () => {
  it('rechnet eine normale Schicht mit Pause', () => {
    expect(durationMinutes('09:00', '17:00', 30)).toBe(450);
  });

  it('unterstützt Schichten über Mitternacht', () => {
    expect(durationMinutes('22:00', '02:00')).toBe(240);
  });

  it('behandelt gleiche Zeiten als null Minuten', () => {
    expect(durationMinutes('09:00', '09:00')).toBe(0);
  });

  it('rundet netto auf 5 oder 15 Minuten', () => {
    expect(durationMinutes('09:00', '17:07', 0, 5)).toBe(485); // 487 → 485
    expect(durationMinutes('09:00', '17:08', 0, 5)).toBe(490); // 488 → 490
    expect(durationMinutes('09:00', '17:10', 0, 15)).toBe(495); // 490 → 495
  });

  it('lässt Pausen nicht negativ werden', () => {
    expect(durationMinutes('09:00', '10:00', 120)).toBe(0);
  });
});

describe('Lohn', () => {
  it('rechnet 7,5 h × 14 € = 105 €', () => {
    expect(entryWageCents(entry({ start: '09:00', end: '17:00', breakMin: 30 }))).toBe(10500);
  });

  it('rechnet Sondersatz 15 €', () => {
    expect(entryWageCents(entry({ start: '18:00', end: '23:00', rateCents: 1500 }))).toBe(7500);
  });
});

describe('summarize', () => {
  const entries = [
    entry({ id: 'a', date: '2026-12-01', start: '09:00', end: '17:00', breakMin: 30, tipsCents: 1000 }),
    entry({ id: 'b', date: '2026-12-02', start: '18:00', end: '22:00', rateCents: 1500, rateKind: 'special', tipsCents: 500 }),
  ];

  it('summiert Stunden, Lohn, Trinkgeld und Gesamt', () => {
    const totals = summarize(entries);
    expect(totals.count).toBe(2);
    expect(totals.minutes).toBe(450 + 240);
    expect(totals.wageCents).toBe(10500 + 6000);
    expect(totals.tipsCents).toBe(1500);
    expect(totals.totalCents).toBe(18000);
  });

  it('berücksichtigt die Rundungseinstellung', () => {
    const rounded = summarize([entry({ start: '09:00', end: '17:07' })], 5);
    expect(rounded.minutes).toBe(485);
  });
});

describe('Monatssummen', () => {
  it('verteilt Einträge auf die richtigen Monate', () => {
    const totals = monthlyTotals(
      [
        entry({ id: 'a', date: '2026-01-05', start: '09:00', end: '10:00' }),
        entry({ id: 'b', date: '2026-01-06', start: '09:00', end: '11:00' }),
        entry({ id: 'c', date: '2026-03-01', start: '09:00', end: '12:00' }),
      ],
      2026,
    );
    expect(totals[0].minutes).toBe(180);
    expect(totals[2].minutes).toBe(180);
    expect(totals[1].minutes).toBe(0);
  });
});

describe('Kalenderwoche', () => {
  it('beginnt montags und endet sonntags', () => {
    // 19.12.2026 ist ein Samstag
    expect(weekBounds(new Date(2026, 11, 19))).toEqual({ start: '2026-12-14', end: '2026-12-20' });
  });
});

describe('Hochrechnung', () => {
  it('rechnet das Monatstempo auf den ganzen Monat', () => {
    expect(projectMonthCents(10000, 10, 31)).toBe(31000);
  });
});

describe('parseEuroToCents', () => {
  it('akzeptiert Komma und Punkt', () => {
    expect(parseEuroToCents('14,50')).toBe(1450);
    expect(parseEuroToCents('14.5')).toBe(1450);
    expect(parseEuroToCents('0')).toBe(0);
  });

  it('lehnt Unsinn ab', () => {
    expect(parseEuroToCents('abc')).toBeNull();
    expect(parseEuroToCents('-5')).toBeNull();
  });
});

describe('entryMinutes', () => {
  it('nutzt die Pause aus dem Eintrag', () => {
    expect(entryMinutes(entry({ start: '10:00', end: '14:00', breakMin: 15 }))).toBe(225);
  });
});
