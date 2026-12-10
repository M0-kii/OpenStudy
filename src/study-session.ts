export type Screen = 'launcher' | 'reader' | 'break' | 'settings' | 'progress';
export type LauncherLike = 'launcher' | 'break';

export interface SessionFlags {
  screen: Screen;
  busy: boolean;
  readerBusy: boolean;
  hasSelection: boolean;
  hasReader: boolean;
  settingsReturn: LauncherLike;
  progressReturn: LauncherLike;
}

export function isActiveSession(screen: Screen, settingsReturn: LauncherLike): boolean {
  return screen === 'reader' || screen === 'break' || (screen === 'settings' && settingsReturn === 'break');
}

export function canBegin(flags: SessionFlags): boolean {
  return flags.screen === 'launcher' && !flags.busy && flags.hasSelection;
}

export function canTakeBreak(flags: SessionFlags): boolean {
  return flags.screen === 'reader' && !flags.busy && !flags.readerBusy;
}

export function canResume(flags: SessionFlags): boolean {
  return flags.screen === 'break' && !flags.busy;
}

export function canEnd(flags: SessionFlags): boolean {
  return (flags.screen === 'reader' || flags.screen === 'break') && !flags.busy && !flags.readerBusy;
}

export function canOpenSettings(flags: SessionFlags): boolean {
  return !flags.busy && (flags.screen === 'launcher' || flags.screen === 'break');
}

export function canOpenProgress(flags: SessionFlags): boolean {
  return !flags.busy && flags.screen !== 'reader';
}

export function canGoLibrary(flags: SessionFlags): boolean {
  return !flags.busy && flags.screen !== 'reader';
}

export function settingsReturnFor(screen: Screen): LauncherLike {
  return screen === 'break' ? 'break' : 'launcher';
}

export function progressReturnFor(flags: SessionFlags): LauncherLike {
  if (flags.screen === 'settings') return flags.settingsReturn;
  return flags.screen === 'break' ? 'break' : 'launcher';
}

export function libraryTarget(flags: SessionFlags): Screen {
  if (flags.screen === 'settings') return flags.settingsReturn;
  if (flags.screen === 'progress') return flags.progressReturn;
  return flags.screen;
}

/** Break length policy: every Nth completed break is triple length. */
export function breakMinutesFor(
  settings: { breakMinutes: number; longBreakEvery: number },
  completedBreaks: number,
): number {
  const long = settings.longBreakEvery > 0 && completedBreaks > 0 && completedBreaks % settings.longBreakEvery === 0;
  return settings.breakMinutes * (long ? 3 : 1);
}

/** Focus/break clock state that used to live as loose globals in the shell. */
export class StudyClock {
  completedBreaks = 0;
  announced = false;
  breakDeadline: number | null = null;
  sessionSeconds = 0;

  startBreak(settings: { breakMinutes: number; longBreakEvery: number }, now = Date.now()): number {
    const minutes = breakMinutesFor(settings, this.completedBreaks);
    this.breakDeadline = minutes > 0 ? now + minutes * 60_000 : null;
    return minutes;
  }

  breakRemaining(now = Date.now()): number | null {
    if (this.breakDeadline === null) return null;
    return Math.max(0, this.breakDeadline - now);
  }

  finishBreak(): void {
    this.breakDeadline = null;
  }

  /** Records that focus time ran out. Returns true only on the first completion. */
  finishFocus(): boolean {
    if (this.announced) return false;
    this.announced = true;
    this.completedBreaks++;
    return true;
  }

  resetSession(): void {
    this.sessionSeconds = 0;
    this.announced = false;
    this.breakDeadline = null;
  }
}

/** Splits elapsed milliseconds into whole seconds plus remainder. */
export function accrueSeconds(elapsedMs: number, remainderSeconds: number): { seconds: number; remainder: number } {
  const clamped = Math.min(60_000, Math.max(0, elapsedMs));
  const total = remainderSeconds + clamped / 1000;
  const seconds = Math.floor(total);
  return { seconds, remainder: total - seconds };
}
