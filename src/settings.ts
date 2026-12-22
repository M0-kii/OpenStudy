export type StudyTheme = 'dark' | 'light' | 'system';
export type Accent =
  | 'ochre' | 'sage' | 'slate' | 'rose'
  | 'botanical' | 'warm' | 'nordic' | 'matcha' | 'daylight'
  | 'midnight' | 'forest' | 'nord' | 'obsidian' | 'violet';
export type Paper = 'paper' | 'sepia' | 'night';
export type ReaderFont = 'sans' | 'serif';
export type Motion = 'full' | 'reduced';

const themes: StudyTheme[] = ['dark', 'light', 'system'];
const accents: Accent[] = [
  'ochre', 'sage', 'slate', 'rose',
  'botanical', 'warm', 'nordic', 'matcha', 'daylight',
  'midnight', 'forest', 'nord', 'obsidian', 'violet',
];
const papers: Paper[] = ['paper', 'sepia', 'night'];
const readerFonts: ReaderFont[] = ['sans', 'serif'];
const motions: Motion[] = ['full', 'reduced'];

const paletteBases: Partial<Record<Accent, 'light' | 'dark'>> = {
  botanical: 'light', warm: 'light', nordic: 'light', matcha: 'light', daylight: 'light',
  midnight: 'dark', forest: 'dark', nord: 'dark', obsidian: 'dark', violet: 'dark',
};

export function paletteBase(accent: Accent): 'light' | 'dark' | undefined {
  return paletteBases[accent];
}

export interface StudySettings {
  defaultMinutes: number;
  showCountdown: boolean;
  pdfContinuous: boolean;
  sidebarCollapsed: boolean;
  theme: StudyTheme;
  accent: Accent;
  paper: Paper;
  motion: Motion;
  breakMinutes: number;
  longBreakEvery: number;
  blockAppSwitching: boolean;
  batteryAlerts: boolean;
  batteryAlarm: boolean;
  pdfNight: boolean;
  autoTheme: boolean;
  dayAccent: Accent;
  nightAccent: Accent;
  readerFont: ReaderFont;
}

/** The accent the app is using right now; day/night pairing follows system dark mode. */
export function effectiveAccent(settings: StudySettings, systemDark: boolean): Accent {
  if (!settings.autoTheme) return settings.accent;
  return systemDark ? settings.nightAccent : settings.dayAccent;
}

export interface Presentation {
  accent: Accent;
  palette?: 'light' | 'dark';
  resolvedTheme: 'light' | 'dark';
  /** Mode-chip value to show checked: the palette base, forced system, or the stored theme. */
  modeChecked: 'light' | 'dark' | 'system';
}

/** Single derivation of what the UI should show for a settings + system-dark pair. */
export function presentationFor(settings: StudySettings, systemDark: boolean): Presentation {
  const accent = effectiveAccent(settings, systemDark);
  const palette = paletteBase(accent);
  const resolvedTheme = palette ?? (settings.autoTheme || settings.theme === 'system'
    ? (systemDark ? 'dark' : 'light')
    : settings.theme);
  const modeChecked = palette ?? (settings.autoTheme ? 'system' : settings.theme);
  return { accent, palette, resolvedTheme, modeChecked };
}

const key = 'openstudy.settings.v1';
const defaults: StudySettings = {
  defaultMinutes: 0,
  showCountdown: true,
  pdfContinuous: false,
  sidebarCollapsed: false,
  theme: 'dark',
  accent: 'ochre',
  paper: 'paper',
  motion: 'full',
  breakMinutes: 5,
  longBreakEvery: 4,
  blockAppSwitching: false,
  batteryAlerts: true,
  batteryAlarm: true,
  pdfNight: false,
  autoTheme: false,
  dayAccent: 'warm',
  nightAccent: 'midnight',
  readerFont: 'serif',
};
const minutePresets = [0, 15, 25, 45, 60];
const breakPresets = [0, 5, 10, 15];
const cyclePresets = [0, 2, 3, 4];

export function normalizeSettings(value: unknown): StudySettings {
  if (value === null || typeof value !== 'object') return { ...defaults };
  const { defaultMinutes, showCountdown, pdfContinuous, sidebarCollapsed, theme, accent, paper, motion, breakMinutes, longBreakEvery, blockAppSwitching, batteryAlerts, batteryAlarm, pdfNight, autoTheme, dayAccent, nightAccent, readerFont } = value as Partial<StudySettings>;
  return {
    defaultMinutes: typeof defaultMinutes === 'number' && minutePresets.includes(defaultMinutes) ? defaultMinutes : defaults.defaultMinutes,
    showCountdown: typeof showCountdown === 'boolean' ? showCountdown : defaults.showCountdown,
    pdfContinuous: pdfContinuous === true,
    sidebarCollapsed: sidebarCollapsed === true,
    theme: themes.includes(theme as StudyTheme) ? theme as StudyTheme : defaults.theme,
    accent: accents.includes(accent as Accent) ? accent as Accent : defaults.accent,
    paper: papers.includes(paper as Paper) ? paper as Paper : defaults.paper,
    motion: motions.includes(motion as Motion) ? motion as Motion : defaults.motion,
    breakMinutes: breakPresets.includes(breakMinutes as number) ? breakMinutes as number : defaults.breakMinutes,
    longBreakEvery: cyclePresets.includes(longBreakEvery as number) ? longBreakEvery as number : defaults.longBreakEvery,
    blockAppSwitching: blockAppSwitching === true,
    batteryAlerts: batteryAlerts !== false,
    batteryAlarm: batteryAlarm !== false,
    pdfNight: pdfNight === true,
    autoTheme: autoTheme === true,
    dayAccent: accents.includes(dayAccent as Accent) ? dayAccent as Accent : defaults.dayAccent,
    nightAccent: accents.includes(nightAccent as Accent) ? nightAccent as Accent : defaults.nightAccent,
    readerFont: readerFonts.includes(readerFont as ReaderFont) ? readerFont as ReaderFont : defaults.readerFont,
  };
}

export function loadSettings(storage?: Pick<Storage, 'getItem'>): StudySettings {
  try {
    const saved = (storage ?? localStorage).getItem(key);
    return saved ? normalizeSettings(JSON.parse(saved)) : { ...defaults };
  } catch {
    return { ...defaults };
  }
}

export function saveSettings(settings: StudySettings, storage: Pick<Storage, 'setItem'> = localStorage): void {
  storage.setItem(key, JSON.stringify(normalizeSettings(settings)));
}
