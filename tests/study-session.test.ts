import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accrueSeconds, breakMinutesFor, canBegin, canEnd, canGoLibrary, canOpenProgress, canOpenSettings,
  canResume, canTakeBreak, isActiveSession, libraryTarget, progressReturnFor, settingsReturnFor,
  StudyClock, type SessionFlags,
} from '../src/study-session.ts';

const flags = (patch: Partial<SessionFlags>): SessionFlags => ({
  screen: 'launcher', busy: false, readerBusy: false, hasSelection: true, hasReader: false,
  settingsReturn: 'launcher', progressReturn: 'launcher',
  ...patch,
});

test('session predicates gate every transition from one place', () => {
  assert.equal(canBegin(flags({})), true);
  assert.equal(canBegin(flags({ screen: 'reader' })), false);
  assert.equal(canBegin(flags({ hasSelection: false })), false);
  assert.equal(canTakeBreak(flags({ screen: 'reader', readerBusy: true })), false);
  assert.equal(canTakeBreak(flags({ screen: 'reader' })), true);
  assert.equal(canResume(flags({ screen: 'break' })), true);
  assert.equal(canResume(flags({ screen: 'reader' })), false);
  assert.equal(canEnd(flags({ screen: 'settings', settingsReturn: 'break' })), false);
  assert.equal(canEnd(flags({ screen: 'break' })), true);
  assert.equal(canOpenSettings(flags({ screen: 'reader' })), false);
  assert.equal(canOpenSettings(flags({ screen: 'break' })), true);
  assert.equal(canOpenProgress(flags({ screen: 'reader' })), false);
  assert.equal(canOpenProgress(flags({ screen: 'settings', settingsReturn: 'break' })), true);
  assert.equal(canGoLibrary(flags({ screen: 'progress', progressReturn: 'break' })), true);
  assert.equal(isActiveSession('settings', 'break'), true);
  assert.equal(isActiveSession('settings', 'launcher'), false);
});

test('return targets follow the screen the user came from', () => {
  assert.equal(settingsReturnFor('break'), 'break');
  assert.equal(settingsReturnFor('progress'), 'launcher');
  assert.equal(progressReturnFor(flags({ screen: 'settings', settingsReturn: 'break' })), 'break');
  assert.equal(progressReturnFor(flags({ screen: 'break' })), 'break');
  assert.equal(libraryTarget(flags({ screen: 'settings', settingsReturn: 'break' })), 'break');
  assert.equal(libraryTarget(flags({ screen: 'progress', progressReturn: 'launcher' })), 'launcher');
});

test('break policy triples every Nth break and the clock tracks focus completion once', () => {
  const settings = { breakMinutes: 5, longBreakEvery: 4 };
  assert.equal(breakMinutesFor(settings, 0), 5);
  assert.equal(breakMinutesFor(settings, 3), 5);
  assert.equal(breakMinutesFor(settings, 4), 15);
  assert.equal(breakMinutesFor({ breakMinutes: 5, longBreakEvery: 0 }, 4), 5);

  const clock = new StudyClock();
  assert.equal(clock.finishFocus(), true);
  assert.equal(clock.finishFocus(), false);
  assert.equal(clock.completedBreaks, 1);
  clock.startBreak({ breakMinutes: 5, longBreakEvery: 0 }, 1_000_000);
  assert.equal(clock.breakRemaining(1_060_000), 240_000);
  clock.finishBreak();
  assert.equal(clock.breakRemaining(1_060_000), null);
});

test('reading accrual caps a single gap at sixty seconds', () => {
  assert.deepEqual(accrueSeconds(120_000, 0), { seconds: 60, remainder: 0 });
  assert.deepEqual(accrueSeconds(1500, 0.25), { seconds: 1, remainder: 0.75 });
  assert.deepEqual(accrueSeconds(-5, 0), { seconds: 0, remainder: 0 });
});
