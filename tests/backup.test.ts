import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupPayload, mergeBackup, parseBackup, parseBackupText } from '../src/backup.ts';
import type { SavedDocument } from '../src/library.ts';
import { loadSettings } from '../src/settings.ts';

const doc = (path: string): SavedDocument => ({
  path, name: path, title: path, kind: 'pdf', updatedAt: 1, notes: [],
});

test('backup payload round-trips through parse and merge without duplicating known documents', () => {
  const settings = loadSettings({ getItem: () => null });
  const payload = backupPayload([doc('/a.pdf')], settings, [
    { date: '2026-12-01', seconds: 60, documents: { '/a.pdf': 60 } },
  ]);
  const parsed = parseBackupText(JSON.stringify(payload));
  assert.equal(parsed.version, 1);

  const merged = mergeBackup({
    library: [doc('/a.pdf')],
    history: [{ date: '2026-12-01', seconds: 30, documents: { '/a.pdf': 30 } }],
  }, { ...parsed, history: [...payload.history, { date: '2026-12-02', seconds: 45, documents: {} }] });

  assert.equal(merged.added, 0);
  assert.equal(merged.library.length, 1);
  assert.deepEqual(merged.history.map((day) => [day.date, day.seconds]), [
    ['2026-12-01', 90],
    ['2026-12-02', 45],
  ]);
  assert.equal(merged.settings?.accent, settings.accent);
});

test('merge adds only new documents and rejects unsupported versions', () => {
  const merged = mergeBackup({ library: [doc('/a.pdf')], history: [] }, {
    version: 1,
    library: [doc('/a.pdf'), doc('/b.pdf')],
    history: [],
  });
  assert.equal(merged.added, 1);
  assert.deepEqual(merged.library.map((entry) => entry.path), ['/a.pdf', '/b.pdf']);
  assert.throws(() => parseBackup({ version: 2 }), /Unsupported/);
  assert.throws(() => mergeBackup({ library: [], history: [] }, { version: 1, library: 'nope' }), /Invalid library/);
});
