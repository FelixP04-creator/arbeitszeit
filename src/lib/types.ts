export type RateKind = 'standard' | 'special';

export interface CalendarLink {
  calendarId: string;
  eventId: string;
  syncedAt: string;
  /** Offene Änderung, die noch zu Google übertragen werden muss. */
  pending?: 'create' | 'update' | 'delete';
}

export interface WorkEntry {
  id: string;
  /** Lokaler Kalendertag, YYYY-MM-DD */
  date: string;
  /** HH:mm */
  start: string;
  /** HH:mm — kleiner als start bedeutet Schicht über Mitternacht */
  end: string;
  breakMin: number;
  rateCents: number;
  rateKind: RateKind;
  tipsCents: number;
  note: string;
  createdAt: string;
  updatedAt: string;
  calendar?: CalendarLink;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Settings {
  standardRateCents: number;
  specialRateCents: number;
  monthlyLimitCents: number;
  weeklyHours: number;
  rounding: 0 | 5 | 15;
  theme: ThemeMode;
  googleClientId: string;
  calendarId: string;
  autoSync: boolean;
  /** Termine, die lokal gelöscht wurden und noch in Google entfernt werden müssen. */
  pendingDeletions?: { calendarId: string; eventId: string }[];
}

export interface TimerState {
  startMs: number;
  date: string;
  breakMin: number;
  note: string;
  rateKind: RateKind;
  rateCents: number;
  tipsCents: number;
}

export interface Totals {
  count: number;
  minutes: number;
  wageCents: number;
  tipsCents: number;
  totalCents: number;
}

export const DEFAULT_SETTINGS: Settings = {
  standardRateCents: 1400,
  specialRateCents: 1500,
  monthlyLimitCents: 60300,
  weeklyHours: 0,
  rounding: 0,
  theme: 'system',
  googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim(),
  calendarId: 'primary',
  autoSync: true,
  pendingDeletions: [],
};

export function createEmptyTotals(): Totals {
  return { count: 0, minutes: 0, wageCents: 0, tipsCents: 0, totalCents: 0 };
}
