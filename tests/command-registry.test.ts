import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableCommands, commandById, runCommand, type AppCommand } from '../src/command-registry.ts';
import { canOpenSettings, type SessionFlags } from '../src/study-session.ts';

const flags = (patch: Partial<SessionFlags>): SessionFlags => ({
  screen: 'launcher', busy: false, readerBusy: false, hasSelection: true, hasReader: false,
  settingsReturn: 'launcher', progressReturn: 'launcher',
  ...patch,
});

test('registry filters by availability and refuses to run unavailable commands', () => {
  let ran = 0;
  const commands: AppCommand[] = [
    { id: 'settings', label: 'Settings', available: canOpenSettings, run: () => { ran++; } },
    { id: 'music', label: 'Music', available: (f) => !f.busy, run: () => { ran++; } },
  ];
  assert.deepEqual(availableCommands(commands, flags({ screen: 'reader' })).map((c) => c.id), ['music']);
  assert.equal(runCommand(commands, flags({ screen: 'reader' }), 'settings'), false);
  assert.equal(ran, 0);
  assert.equal(runCommand(commands, flags({ screen: 'break' }), 'settings'), true);
  assert.equal(ran, 1);
  assert.equal(commandById(commands, 'missing'), undefined);
  assert.equal(runCommand(commands, flags({}), 'missing'), false);
});
