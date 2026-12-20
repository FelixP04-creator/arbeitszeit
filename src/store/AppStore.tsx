import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { RateKind, Settings, TimerState, WorkEntry } from '../lib/types';
import { DEFAULT_SETTINGS } from '../lib/types';
import {
  cachedAccessToken,
  deleteEvent,
  ensureToken,
  insertEvent,
  patchEvent,
  revokeToken,
} from '../lib/google';
import { timeOfDay } from '../lib/format';
import { todayISO } from '../lib/dates';
import { db, clearEntries, loadAll, persistEntry, persistSettings, removeEntryRow, replaceAll } from './db';

export interface EntryDraft {
  id?: string;
  date: string;
  start: string;
  end: string;
  breakMin: number;
  rateCents: number;
  rateKind: RateKind;
  tipsCents: number;
  note: string;
}

type ToastTone = 'neutral' | 'success' | 'error';

export interface AppContextValue {
  ready: boolean;
  entries: WorkEntry[];
  settings: Settings;
  timer: TimerState | null;
  toast: { id: number; message: string; tone: ToastTone } | null;
  showToast: (message: string, tone?: ToastTone) => void;
  saveEntry: (draft: EntryDraft) => Promise<WorkEntry>;
  deleteEntry: (id: string) => Promise<void>;
  startTimer: (rateKind?: RateKind, rateCents?: number) => void;
  updateTimer: (patch: Partial<TimerState>) => void;
  stopTimer: () => Promise<WorkEntry | null>;
  cancelTimer: () => void;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  connectGoogle: () => Promise<void>;
  disconnectGoogle: () => void;
  syncAll: (options?: { includeMissing?: boolean; silent?: boolean }) => Promise<void>;
  syncBusy: boolean;
  pendingSyncCount: number;
  googleConnected: boolean;
  googleError: string | null;
  importBackup: (json: string) => Promise<void>;
  resetEntries: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);
const TIMER_KEY = 'stundenklar.timer';

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadTimer(): TimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimerState;
    if (!parsed || typeof parsed.startMs !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function storeTimer(timer: TimerState | null): void {
  try {
    if (timer) localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
    else localStorage.removeItem(TIMER_KEY);
  } catch {
    /* egal */
  }
}

function sortEntries(entries: WorkEntry[]): WorkEntry[] {
  return [...entries].sort((a, b) => `${b.date}T${b.start}`.localeCompare(`${a.date}T${a.start}`));
}

function normalizeEntry(raw: unknown): WorkEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.date !== 'string' || typeof value.start !== 'string' || typeof value.end !== 'string') {
    return null;
  }
  const pause = Number(value.breakMin ?? value.pause ?? 0);
  const rate = Number(value.rateCents ?? 0);
  const tips = Number(value.tipsCents ?? 0);
  return {
    id: typeof value.id === 'string' && value.id ? value.id : newId(),
    date: value.date,
    start: value.start,
    end: value.end,
    breakMin: Math.max(0, Number.isFinite(pause) ? pause : 0),
    rateCents: Math.max(0, Number.isFinite(rate) ? rate : 0),
    rateKind: value.rateKind === 'special' ? 'special' : 'standard',
    tipsCents: Math.max(0, Number.isFinite(tips) ? tips : 0),
    note: typeof value.note === 'string' ? value.note : '',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
    calendar:
      value.calendar && typeof value.calendar === 'object'
        ? (value.calendar as WorkEntry['calendar'])
        : undefined,
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState<WorkEntry[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [timer, setTimer] = useState<TimerState | null>(() => loadTimer());
  const [toast, setToast] = useState<{ id: number; message: string; tone: ToastTone } | null>(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  const settingsRef = useRef(settings);
  const entriesRef = useRef(entries);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await loadAll();
        if (cancelled) return;
        const storedSettings: Partial<Settings> = loaded.settings ?? {};
        const merged: Settings = {
          ...DEFAULT_SETTINGS,
          ...storedSettings,
          googleClientId:
            storedSettings.googleClientId?.trim() || DEFAULT_SETTINGS.googleClientId,
        };
        setSettings(merged);
        setEntries(sortEntries(loaded.entries));
        if (merged.googleClientId) {
          setGoogleConnected(Boolean(cachedAccessToken(merged.googleClientId)));
        }
      } catch (error) {
        console.error('Laden fehlgeschlagen', error);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      try {
        localStorage.setItem('stundenklar.theme', settings.theme);
      } catch {
        /* egal */
      }
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.theme]);

  useEffect(() => {
    storeTimer(timer);
  }, [timer]);

  const showToast = useCallback((message: string, tone: ToastTone = 'neutral') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const updateSettingsInternal = useCallback(async (next: Settings) => {
    settingsRef.current = next;
    setSettings(next);
    await persistSettings(next);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settingsRef.current, ...patch };
      await updateSettingsInternal(next);
    },
    [updateSettingsInternal],
  );

  const pushEntry = useCallback(
    async (entry: WorkEntry, token: string, current: Settings): Promise<WorkEntry> => {
      const calendarId = current.calendarId?.trim() || 'primary';
      let eventId = entry.calendar?.eventId;
      if (eventId) {
        try {
          await patchEvent(entry, calendarId, eventId, token, current.rounding);
        } catch (error) {
          if (error instanceof Error && error.message === 'EVENT_NOT_FOUND') {
            eventId = await insertEvent(entry, calendarId, token, current.rounding);
          } else {
            throw error;
          }
        }
      } else {
        eventId = await insertEvent(entry, calendarId, token, current.rounding);
      }
      const updated: WorkEntry = {
        ...entry,
        calendar: { calendarId, eventId, syncedAt: new Date().toISOString() },
      };
      await persistEntry(updated);
      setEntries((previous) => sortEntries(previous.map((item) => (item.id === updated.id ? updated : item))));
      return updated;
    },
    [],
  );

  const markPending = useCallback((entry: WorkEntry, current: Settings): WorkEntry => {
    if (!current.googleClientId) return entry;
    const calendarId = current.calendarId?.trim() || 'primary';
    const existing = entry.calendar;
    return {
      ...entry,
      calendar: {
        calendarId,
        eventId: existing?.eventId ?? '',
        syncedAt: existing?.syncedAt ?? '',
        pending: existing?.eventId ? 'update' : 'create',
      },
    };
  }, []);

  const saveEntry = useCallback(
    async (draft: EntryDraft): Promise<WorkEntry> => {
      const current = settingsRef.current;
      const existing = draft.id ? entriesRef.current.find((item) => item.id === draft.id) : undefined;
      const now = new Date().toISOString();
      let entry: WorkEntry = {
        id: draft.id ?? newId(),
        date: draft.date,
        start: draft.start,
        end: draft.end,
        breakMin: Math.max(0, Math.round(draft.breakMin)),
        rateCents: Math.max(0, Math.round(draft.rateCents)),
        rateKind: draft.rateKind,
        tipsCents: Math.max(0, Math.round(draft.tipsCents)),
        note: draft.note.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        calendar: existing?.calendar,
      };

      if (current.autoSync && current.googleClientId) {
        entry = markPending(entry, current);
      }

      await persistEntry(entry);
      setEntries((previous) => {
        const without = previous.filter((item) => item.id !== entry.id);
        return sortEntries([...without, entry]);
      });

      const token = cachedAccessToken(current.googleClientId);
      if (token && current.autoSync) {
        try {
          entry = await pushEntry(entry, token, current);
        } catch (error) {
          console.warn('Kalender-Sync fehlgeschlagen', error);
        }
      }
      return entry;
    },
    [markPending, pushEntry],
  );

  const flushDeletions = useCallback(
    async (token: string, current: Settings): Promise<number> => {
      const queue = current.pendingDeletions ?? [];
      if (queue.length === 0) return 0;
      const remaining: { calendarId: string; eventId: string }[] = [];
      let removed = 0;
      for (const item of queue) {
        try {
          await deleteEvent(item.calendarId, item.eventId, token);
          removed += 1;
        } catch {
          remaining.push(item);
        }
      }
      if (remaining.length !== queue.length) {
        await updateSettingsInternal({ ...current, pendingDeletions: remaining });
      }
      return removed;
    },
    [updateSettingsInternal],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      const current = settingsRef.current;
      const entry = entriesRef.current.find((item) => item.id === id);
      if (!entry) return;
      await removeEntryRow(id);
      setEntries((previous) => previous.filter((item) => item.id !== id));

      if (!entry.calendar?.eventId) return;
      const queue = current.pendingDeletions ?? [];
      const nextQueue = [
        ...queue.filter((item) => item.eventId !== entry.calendar?.eventId),
        { calendarId: entry.calendar.calendarId, eventId: entry.calendar.eventId },
      ];
      const nextSettings = { ...current, pendingDeletions: nextQueue };
      await updateSettingsInternal(nextSettings);
      const token = cachedAccessToken(current.googleClientId);
      if (token) {
        await flushDeletions(token, nextSettings);
      }
    },
    [flushDeletions, updateSettingsInternal],
  );

  const startTimer = useCallback(
    (rateKind: RateKind = 'standard', rateCents?: number) => {
      const current = settingsRef.current;
      const next: TimerState = {
        startMs: Date.now(),
        date: todayISO(),
        breakMin: 0,
        note: '',
        rateKind,
        rateCents: rateCents ?? (rateKind === 'special' ? current.specialRateCents : current.standardRateCents),
        tipsCents: 0,
      };
      setTimer(next);
    },
    [],
  );

  const updateTimer = useCallback((patch: Partial<TimerState>) => {
    setTimer((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const stopTimer = useCallback(async (): Promise<WorkEntry | null> => {
    const active = timer;
    if (!active) return null;
    const end = timeOfDay(Date.now());
    setTimer(null);
    const activeStartTime = timeOfDay(active.startMs);
    if (end === activeStartTime && active.date === todayISO()) {
      showToast('Die Schicht ist noch keine Minute lang.', 'error');
      setTimer(active);
      return null;
    }
    const entry = await saveEntry({
      date: active.date,
      start: timeOfDay(active.startMs),
      end,
      breakMin: active.breakMin,
      rateCents: active.rateCents,
      rateKind: active.rateKind,
      tipsCents: active.tipsCents,
      note: active.note,
    });
    showToast('Schicht gespeichert', 'success');
    return entry;
  }, [saveEntry, showToast, timer]);

  const syncAll = useCallback(
    async (options: { includeMissing?: boolean; silent?: boolean } = {}) => {
      const current = settingsRef.current;
      if (!current.googleClientId) {
        if (!options.silent) showToast('Bitte zuerst die Google-Client-ID eintragen.', 'error');
        return;
      }
      setSyncBusy(true);
      setGoogleError(null);
      try {
        const token = await ensureToken(current.googleClientId, !options.silent);
        setGoogleConnected(true);
        const removed = await flushDeletions(token, current);
        const targets = entriesRef.current.filter((entry) => {
          if (entry.calendar?.pending) return true;
          if (entry.calendar?.eventId) return false;
          return Boolean(options.includeMissing && current.autoSync);
        });
        let synced = 0;
        let failed = 0;
        for (const entry of targets) {
          try {
            let pushed = entry;
            if (entry.calendar && !entry.calendar.eventId) {
              pushed = { ...entry, calendar: undefined };
            }
            await pushEntry(pushed, token, current);
            synced += 1;
          } catch (error) {
            failed += 1;
            console.warn('Eintrag konnte nicht synchronisiert werden', entry.id, error);
          }
        }
        if (!options.silent) {
          const parts = [`${synced} Termin${synced === 1 ? '' : 'e'}`];
          if (removed > 0) parts.push(`${removed} gelöscht`);
          if (failed > 0) parts.push(`${failed} fehlgeschlagen`);
          showToast(`${parts.join(' · ')} abgeglichen`, failed ? 'error' : 'success');
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Google-Sync fehlgeschlagen.';
        setGoogleError(message);
        setGoogleConnected(false);
        if (!options.silent) showToast(message, 'error');
      } finally {
        setSyncBusy(false);
      }
    },
    [flushDeletions, pushEntry, showToast],
  );

  const connectGoogle = useCallback(async () => {
    const current = settingsRef.current;
    if (!current.googleClientId.trim()) {
      showToast('Bitte zuerst die Google-Client-ID eintragen.', 'error');
      return;
    }
    setSyncBusy(true);
    setGoogleError(null);
    try {
      await ensureToken(current.googleClientId.trim(), true);
      setGoogleConnected(true);
      showToast('Mit Google verbunden', 'success');
      await syncAll({ silent: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google-Anmeldung fehlgeschlagen.';
      setGoogleError(message);
      setGoogleConnected(false);
      showToast(message, 'error');
    } finally {
      setSyncBusy(false);
    }
  }, [showToast, syncAll]);

  const disconnectGoogle = useCallback(() => {
    revokeToken();
    setGoogleConnected(false);
    setGoogleError(null);
    showToast('Google-Verbindung getrennt');
  }, [showToast]);

  const importBackup = useCallback(
    async (json: string) => {
      const parsed = JSON.parse(json) as {
        entries?: unknown[];
        settings?: Record<string, unknown>;
        theme?: string;
      };
      if (!parsed || !Array.isArray(parsed.entries)) {
        throw new Error('Die Datei enthält keine gültigen Einträge.');
      }
      const rawSettings = (parsed.settings ?? {}) as Record<string, unknown>;
      const nextSettings: Settings = {
        ...DEFAULT_SETTINGS,
        ...settingsRef.current,
        ...(typeof rawSettings.standardRateCents === 'number'
          ? { standardRateCents: rawSettings.standardRateCents }
          : typeof rawSettings.wage === 'number'
            ? { standardRateCents: Math.round(rawSettings.wage * 100) }
            : {}),
        ...(typeof rawSettings.specialRateCents === 'number'
          ? { specialRateCents: rawSettings.specialRateCents }
          : {}),
        ...(typeof rawSettings.monthlyLimitCents === 'number'
          ? { monthlyLimitCents: rawSettings.monthlyLimitCents }
          : typeof rawSettings.monthlyLimit === 'number'
            ? { monthlyLimitCents: Math.round(rawSettings.monthlyLimit * 100) }
            : {}),
        ...(typeof rawSettings.weeklyHours === 'number' ? { weeklyHours: rawSettings.weeklyHours } : {}),
        ...(rawSettings.rounding === 5 || rawSettings.rounding === 15 ? { rounding: rawSettings.rounding } : {}),
        ...(parsed.theme === 'light' || parsed.theme === 'dark' ? { theme: parsed.theme } : {}),
      };
      const normalized = parsed.entries
        .map(normalizeEntry)
        .filter((entry): entry is WorkEntry => Boolean(entry))
        .map((entry) => ({
          ...entry,
          rateCents:
            entry.rateCents > 0
              ? entry.rateCents
              : entry.rateKind === 'special'
                ? nextSettings.specialRateCents
                : nextSettings.standardRateCents,
        }));
      await replaceAll(normalized, nextSettings);
      setEntries(sortEntries(normalized));
      setSettings(nextSettings);
      settingsRef.current = nextSettings;
      showToast(`${normalized.length} Einträge importiert`, 'success');
    },
    [showToast],
  );

  const resetEntries = useCallback(async () => {
    await clearEntries();
    setEntries([]);
    setTimer(null);
    showToast('Alle Einträge gelöscht');
  }, [showToast]);

  const pendingSyncCount = useMemo(() => {
    const entryPending = entries.filter((entry) => entry.calendar?.pending).length;
    return entryPending + (settings.pendingDeletions?.length ?? 0);
  }, [entries, settings.pendingDeletions]);

  const value: AppContextValue = {
    ready,
    entries,
    settings,
    timer,
    toast,
    showToast,
    saveEntry,
    deleteEntry,
    startTimer,
    updateTimer,
    stopTimer,
    cancelTimer: () => setTimer(null),
    updateSettings,
    connectGoogle,
    disconnectGoogle,
    syncAll,
    syncBusy,
    pendingSyncCount,
    googleConnected,
    googleError,
    importBackup,
    resetEntries,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp muss innerhalb von AppProvider verwendet werden.');
  return context;
}

export { db };
