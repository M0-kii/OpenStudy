import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LibraryStore } from '../src/library-store.ts';
import type { SavedDocument } from '../src/library.ts';

const doc = (path: string): SavedDocument => ({
  path, name: path, title: path, kind: 'pdf', updatedAt: 1, notes: [],
});

test('library store rolls back a mutation when saving fails and keeps array identity', () => {
  const documents: SavedDocument[] = [doc('/a.pdf')];
  let shouldFail = false;
  const saved: string[][] = [];
  const store = new LibraryStore(documents, (docs) => {
    if (shouldFail) throw new Error('disk full');
    saved.push(docs.map((entry) => entry.path));
  });

  const entry = doc('/b.pdf');
  assert.equal(store.update(() => { store.documents.push(entry); }, () => { store.documents.pop(); }), true);
  assert.equal(store.documents, documents);
  assert.deepEqual(saved, [['/a.pdf', '/b.pdf']]);

  shouldFail = true;
  const notes = documents[0].notes;
  const ok = store.update(
    () => { notes.push({ text: 'x', position: { kind: 'pdf', page: 1, scroll: 0, zoom: 1 }, label: 'Page 1' }); },
    () => { notes.pop(); },
  );
  assert.equal(ok, false);
  assert.equal(notes.length, 0);
  assert.equal(store.documents, documents);
});

test('library store setAll replaces contents in place', () => {
  const documents: SavedDocument[] = [doc('/a.pdf')];
  const store = new LibraryStore(documents, () => {});
  store.setAll([doc('/c.pdf')]);
  assert.deepEqual(documents.map((entry) => entry.path), ['/c.pdf']);
  assert.equal(store.flush(), true);
});
