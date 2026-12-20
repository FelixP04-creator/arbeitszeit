import Dexie, { type Table } from 'dexie';
import type { Settings, WorkEntry } from '../lib/types';

interface SettingsRow {
  key: string;
  value: Settings;
}

class StundenklarDatabase extends Dexie {
  entries!: Table<WorkEntry, string>;
  settings!: Table<SettingsRow, string>;

  constructor() {
    super('stundenklar');
    this.version(1).stores({
      entries: 'id, date',
      settings: 'key',
    });
  }
}

export const db = new StundenklarDatabase();

export async function loadAll(): Promise<{ entries: WorkEntry[]; settings: Settings | null }> {
  const [entries, settingsRow] = await Promise.all([db.entries.toArray(), db.settings.get('app')]);
  return { entries, settings: settingsRow?.value ?? null };
}

export async function persistEntry(entry: WorkEntry): Promise<void> {
  await db.entries.put(entry);
}

export async function removeEntryRow(id: string): Promise<void> {
  await db.entries.delete(id);
}

export async function persistSettings(settings: Settings): Promise<void> {
  await db.settings.put({ key: 'app', value: settings });
}

export async function replaceAll(entries: WorkEntry[], settings: Settings): Promise<void> {
  await db.transaction('rw', db.entries, db.settings, async () => {
    await db.entries.clear();
    await db.entries.bulkPut(entries);
    await db.settings.put({ key: 'app', value: settings });
  });
}

export async function clearEntries(): Promise<void> {
  await db.entries.clear();
}
