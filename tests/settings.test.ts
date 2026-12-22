import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effectiveAccent, loadSettings, paletteBase, presentationFor, saveSettings } from '../src/settings.ts';

test('study settings persist validated values and recover from malformed storage', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };

  const defaults = {
    defaultMinutes: 0, showCountdown: true, pdfContinuous: false, sidebarCollapsed: false,
    theme: 'dark', accent: 'ochre', paper: 'paper', motion: 'full',
    breakMinutes: 5, longBreakEvery: 4,
    blockAppSwitching: false, batteryAlerts: true, batteryAlarm: true,
    pdfNight: false, autoTheme: false, dayAccent: 'warm', nightAccent: 'midnight', readerFont: 'serif',
  };
  assert.deepEqual(loadSettings(storage), defaults);

  const changed = {
    defaultMinutes: 45, showCountdown: false, pdfContinuous: true, sidebarCollapsed: true,
    theme: 'system', accent: 'sage', paper: 'sepia', motion: 'reduced',
    breakMinutes: 15, longBreakEvery: 2,
    blockAppSwitching: true, batteryAlerts: false, batteryAlarm: false,
    pdfNight: true, autoTheme: true, dayAccent: 'daylight', nightAccent: 'obsidian', readerFont: 'sans',
  } as const;
  saveSettings(changed, storage);
  assert.deepEqual(loadSettings(storage), changed);

  assert.equal(effectiveAccent(changed, false), 'daylight');
  assert.equal(effectiveAccent(changed, true), 'obsidian');
  assert.equal(effectiveAccent({ ...changed, autoTheme: false }, true), 'sage');
  assert.deepEqual(presentationFor(changed, true), {
    accent: 'obsidian', palette: 'dark', resolvedTheme: 'dark', modeChecked: 'dark',
  });
  assert.deepEqual(presentationFor(changed, false), {
    accent: 'daylight', palette: 'light', resolvedTheme: 'light', modeChecked: 'light',
  });
  assert.deepEqual(presentationFor({ ...changed, autoTheme: false, accent: 'sage', theme: 'system' }, true), {
    accent: 'sage', palette: undefined, resolvedTheme: 'dark', modeChecked: 'system',
  });

  assert.deepEqual(loadSettings({ getItem: () => '{bad json' }), defaults);
  assert.deepEqual(loadSettings({ getItem: () => { throw new Error('Unavailable'); } }), defaults);
  assert.deepEqual(loadSettings({ getItem: () => '{"defaultMinutes":75,"showCountdown":false}' }), { ...defaults, showCountdown: false });
  assert.deepEqual(loadSettings({ getItem: () => '{"defaultMinutes":"25","showCountdown":0}' }), defaults);
  assert.deepEqual(loadSettings({ getItem: () => '{"defaultMinutes":25,"showCountdown":false}' }), {
    ...defaults, defaultMinutes: 25, showCountdown: false,
  });
  assert.deepEqual(loadSettings({ getItem: () => '{"theme":"unknown"}' }), defaults);
  assert.deepEqual(loadSettings({ getItem: () => '{"blockAppSwitching":"true","batteryAlerts":"false"}' }), defaults);
  assert.deepEqual(loadSettings({ getItem: () => '{"batteryAlarm":"false"}' }), defaults);
  assert.deepEqual(loadSettings({ getItem: () => '{"accent":"bad","paper":"night","motion":"reduced"}' }), {
    ...defaults, paper: 'night', motion: 'reduced',
  });

  saveSettings({ ...changed, accent: 'botanical' }, storage);
  assert.equal(loadSettings(storage).accent, 'botanical');
  assert.equal(paletteBase('botanical'), 'light');
  assert.equal(paletteBase('obsidian'), 'dark');
  assert.equal(paletteBase('ochre'), undefined);
});
