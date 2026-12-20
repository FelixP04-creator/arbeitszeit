import type { WorkEntry } from './types';
import { addDays, fromISODate, toISODate } from './dates';
import { entryMinutes, entryTotalCents, entryWageCents } from './calc';
import { formatEuro, formatDuration } from './format';

export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const TOKEN_KEY = 'stundenklar.google.token';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GoogleNamespace {
  accounts: {
    oauth2: {
      initTokenClient: (config: Record<string, unknown>) => {
        requestAccessToken: (overrides?: Record<string, unknown>) => void;
      };
      revoke: (token: string, callback?: () => void) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleNamespace;
  }
}

let gisPromise: Promise<void> | null = null;
let cachedToken: { clientId: string; token: string; expiresAt: number } | null = null;

function readSessionToken(clientId: string): string | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { clientId: string; token: string; expiresAt: number };
    if (parsed.clientId !== clientId || parsed.expiresAt <= Date.now()) return null;
    return parsed.token;
  } catch {
    return null;
  }
}

function storeSessionToken(clientId: string, token: string, expiresAt: number): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ clientId, token, expiresAt }));
  } catch {
    /* Privatmodus: Token bleibt nur im Speicher */
  }
}

export function cachedAccessToken(clientId: string): string | null {
  if (!clientId) return null;
  if (cachedToken && cachedToken.clientId === clientId && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  const session = readSessionToken(clientId);
  if (session) {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as { expiresAt: number }) : null;
    cachedToken = { clientId, token: session, expiresAt: parsed?.expiresAt ?? Date.now() + 60_000 };
    return session;
  }
  return null;
}

export function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Google-Anmeldung konnte nicht geladen werden.')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Google-Anmeldung konnte nicht geladen werden. Bitte Internetverbindung prüfen.'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
}

/** Öffnet den Google-OAuth-Flow und liefert ein Access-Token (1 Stunde gültig). */
export async function requestToken(
  clientId: string,
  prompt: '' | 'consent' | 'select_account' = '',
): Promise<string> {
  if (!clientId) throw new Error('Keine Google-Client-ID hinterlegt.');
  await loadGoogleIdentity();
  const google = window.google;
  if (!google?.accounts?.oauth2) throw new Error('Google-Anmeldung ist nicht verfügbar.');

  return new Promise<string>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPE,
      ux_mode: 'popup',
      callback: (response: TokenResponse) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || 'Google-Anmeldung abgebrochen.'));
          return;
        }
        const expiresIn = Number(response.expires_in ?? 3600);
        const expiresAt = Date.now() + Math.max(60, expiresIn - 90) * 1000;
        cachedToken = { clientId, token: response.access_token, expiresAt };
        storeSessionToken(clientId, response.access_token, expiresAt);
        resolve(response.access_token);
      },
      error_callback: (error: { message?: string; type?: string }) => {
        reject(new Error(error?.message || 'Google-Anmeldung wurde geschlossen.'));
      },
    });
    client.requestAccessToken({ prompt });
  });
}

/** Nutzt ein gültiges Token oder versucht eine stille Erneuerung. */
export async function ensureToken(clientId: string, interactive: boolean): Promise<string> {
  const existing = cachedAccessToken(clientId);
  if (existing) return existing;
  try {
    return await requestToken(clientId, '');
  } catch (error) {
    if (!interactive) throw error;
    return await requestToken(clientId, 'consent');
  }
}

export function revokeToken(): void {
  const token = cachedToken?.token;
  cachedToken = null;
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* egal */
  }
  if (token && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      /* egal */
    }
  }
}

async function calendarFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (response.status === 401) {
    cachedToken = null;
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* egal */
    }
    throw new Error('Google-Anmeldung abgelaufen. Bitte erneut verbinden.');
  }
  return response;
}

function eventDateTimes(entry: WorkEntry): { start: string; end: string } {
  const start = `${entry.date}T${entry.start}:00`;
  let endDate = entry.date;
  if (entry.end <= entry.start) {
    endDate = toISODate(addDays(fromISODate(entry.date), 1));
  }
  return { start, end: `${endDate}T${entry.end}:00` };
}

export function buildCalendarEvent(entry: WorkEntry, rounding: 0 | 5 | 15 = 0): Record<string, unknown> {
  const minutes = entryMinutes(entry, rounding);
  const wage = entryWageCents(entry, rounding);
  const total = entryTotalCents(entry, rounding);
  const { start, end } = eventDateTimes(entry);
  const lines = [
    `Dauer: ${formatDuration(minutes)} (${(minutes / 60).toFixed(2).replace('.', ',')} Std.)`,
    `Stundensatz: ${formatEuro(entry.rateCents)}`,
    `Lohn: ${formatEuro(wage)}`,
  ];
  if (entry.tipsCents > 0) lines.push(`Trinkgeld: ${formatEuro(entry.tipsCents)}`);
  lines.push(`Summe: ${formatEuro(total)}`);
  if (entry.note.trim()) lines.push(`Notiz: ${entry.note.trim()}`);
  lines.push('', 'Erstellt mit Stundenklar');

  return {
    summary: entry.note.trim() ? `Arbeitszeit – ${entry.note.trim()}` : 'Arbeitszeit',
    description: lines.join('\n'),
    start: { dateTime: start, timeZone: 'Europe/Berlin' },
    end: { dateTime: end, timeZone: 'Europe/Berlin' },
    extendedProperties: { private: { stundenklarEntryId: entry.id } },
    reminders: { useDefault: false, overrides: [] },
    transparency: 'opaque',
  };
}

const API = 'https://www.googleapis.com/calendar/v3';

function encodeCalendar(calendarId: string): string {
  return encodeURIComponent(calendarId || 'primary');
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: { message?: string } };
    return data.error?.message || `Kalender-Fehler (HTTP ${response.status})`;
  } catch {
    return `Kalender-Fehler (HTTP ${response.status})`;
  }
}

export async function insertEvent(
  entry: WorkEntry,
  calendarId: string,
  token: string,
  rounding: 0 | 5 | 15 = 0,
): Promise<string> {
  const response = await calendarFetch(`${API}/calendars/${encodeCalendar(calendarId)}/events`, token, {
    method: 'POST',
    body: JSON.stringify(buildCalendarEvent(entry, rounding)),
  });
  if (!response.ok) throw new Error(await readError(response));
  const data = (await response.json()) as { id?: string };
  if (!data.id) throw new Error('Kalender hat keine Termin-ID zurückgegeben.');
  return data.id;
}

export async function patchEvent(
  entry: WorkEntry,
  calendarId: string,
  eventId: string,
  token: string,
  rounding: 0 | 5 | 15 = 0,
): Promise<void> {
  const response = await calendarFetch(
    `${API}/calendars/${encodeCalendar(calendarId)}/events/${encodeURIComponent(eventId)}`,
    token,
    { method: 'PATCH', body: JSON.stringify(buildCalendarEvent(entry, rounding)) },
  );
  if (response.status === 404) throw new Error('EVENT_NOT_FOUND');
  if (!response.ok) throw new Error(await readError(response));
}

export async function deleteEvent(calendarId: string, eventId: string, token: string): Promise<void> {
  const response = await calendarFetch(
    `${API}/calendars/${encodeCalendar(calendarId)}/events/${encodeURIComponent(eventId)}`,
    token,
    { method: 'DELETE' },
  );
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error(await readError(response));
  }
}
