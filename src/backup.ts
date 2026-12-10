import { normalizeHistory, type DayEntry } from './history.ts';
import { normalizeLibrary, takeLibraryWarning, type SavedDocument } from './library.ts';
import { normalizeSettings, type StudySettings } from './settings.ts';

export interface BackupPayload {
  version: 1;
  library: SavedDocument[];
  settings: StudySettings;
  history: DayEntry[];
}

export interface MergeReport {
  library: SavedDocument[];
  history: DayEntry[];
  settings?: StudySettings;
  added: number;
  warning?: string;
}

const version = 1;

export function backupPayload(library: SavedDocument[], settings: StudySettings, history: DayEntry[]): BackupPayload {
  return { version, library, settings, history };
}

export function parseBackup(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || (raw as Record<string, unknown>).version !== version) {
    throw new Error('Unsupported export version');
  }
  return raw as Record<string, unknown>;
}

export function parseBackupText(text: string): Record<string, unknown> {
  return parseBackup(JSON.parse(text) as unknown);
}

/** Merges an imported/restored payload into current state. Pure except for the library warning counter. */
export function mergeBackup(
  current: { library: SavedDocument[]; history: DayEntry[] },
  payload: Record<string, unknown>,
): MergeReport {
  const incoming = normalizeLibrary(payload.library);
  const warning = takeLibraryWarning();
  const known = new Set(current.library.map((entry) => entry.path));
  const added: SavedDocument[] = [];
  for (const entry of incoming) {
    if (known.has(entry.path)) continue;
    known.add(entry.path);
    added.push(entry);
  }

  const byDate = new Map(current.history.map((day) => [day.date, day]));
  for (const day of normalizeHistory(payload.history)) {
    const existing = byDate.get(day.date);
    if (existing) {
      const documents = { ...existing.documents };
      for (const [name, seconds] of Object.entries(day.documents)) documents[name] = (documents[name] ?? 0) + seconds;
      byDate.set(day.date, { date: day.date, seconds: existing.seconds + day.seconds, documents });
    } else byDate.set(day.date, day);
  }
  const history = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-365);

  const settings = payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings)
    ? normalizeSettings(payload.settings)
    : undefined;

  return {
    library: [...current.library, ...added],
    history,
    settings,
    added: added.length,
    warning,
  };
}
