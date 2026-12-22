import { presentationFor, type StudySettings } from './settings';

export interface SettingsControls {
  defaultMinutes: HTMLSelectElement;
  timerSelect: HTMLSelectElement;
  showCountdown: HTMLInputElement;
  themeInputs: HTMLInputElement[];
  themeModeInputs: HTMLInputElement[];
  autoTheme: HTMLInputElement;
  dayAccent: HTMLSelectElement;
  nightAccent: HTMLSelectElement;
  paperSelect: HTMLSelectElement;
  readerFontSelect: HTMLSelectElement;
  motionSelect: HTMLSelectElement;
  continuousPdf: HTMLInputElement;
  readerContinuousPdf: HTMLInputElement;
  pdfNight: HTMLInputElement;
  breakMinutes: HTMLSelectElement;
  longBreakEvery: HTMLSelectElement;
  blockAppSwitching: HTMLInputElement;
  batteryAlerts: HTMLInputElement;
  batteryAlarm: HTMLInputElement;
  sidebarToggle: HTMLButtonElement;
  workspace: HTMLElement | null;
  sidebarCollapseIcon: HTMLElement;
  sidebarExpandIcon: HTMLElement;
  setTheme(theme: StudySettings['theme']): void;
  setPreferences(settings: StudySettings): void;
}

export function applySettings(settings: StudySettings, controls: SettingsControls): void {
  controls.defaultMinutes.value = String(settings.defaultMinutes);
  controls.timerSelect.value = String(settings.defaultMinutes);
  controls.showCountdown.checked = settings.showCountdown;
  const presentation = presentationFor(settings, window.matchMedia('(prefers-color-scheme: dark)').matches);
  const { accent } = presentation;
  for (const input of controls.themeModeInputs) {
    input.checked = input.value === presentation.modeChecked;
    input.disabled = Boolean(presentation.palette) || settings.autoTheme;
  }
  for (const input of controls.themeInputs) input.checked = input.value === accent;
  controls.autoTheme.checked = settings.autoTheme;
  controls.dayAccent.value = settings.dayAccent;
  controls.nightAccent.value = settings.nightAccent;
  controls.paperSelect.value = settings.paper;
  controls.readerFontSelect.value = settings.readerFont;
  controls.motionSelect.value = settings.motion;
  controls.continuousPdf.checked = settings.pdfContinuous;
  controls.readerContinuousPdf.checked = settings.pdfContinuous;
  controls.pdfNight.checked = settings.pdfNight;
  controls.breakMinutes.value = String(settings.breakMinutes);
  controls.longBreakEvery.value = String(settings.longBreakEvery);
  controls.blockAppSwitching.checked = settings.blockAppSwitching;
  controls.batteryAlerts.checked = settings.batteryAlerts;
  controls.batteryAlarm.checked = settings.batteryAlarm;
  controls.batteryAlarm.disabled = !settings.batteryAlerts;

  controls.sidebarToggle.setAttribute('aria-expanded', String(!settings.sidebarCollapsed));
  const label = settings.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar';
  controls.sidebarToggle.setAttribute('aria-label', label);
  controls.sidebarToggle.title = label;
  controls.sidebarCollapseIcon.hidden = settings.sidebarCollapsed;
  controls.sidebarExpandIcon.hidden = !settings.sidebarCollapsed;
  if (controls.workspace) controls.workspace.dataset.sidebar = settings.sidebarCollapsed ? 'collapsed' : 'expanded';

  const applyPresentation = () => {
    controls.setTheme(settings.theme);
    controls.setPreferences(settings);
  };
  const signature = `${presentation.accent}|${presentation.resolvedTheme}|${presentation.palette ?? ''}|${settings.paper}|${settings.readerFont}|${settings.pdfNight}|${settings.motion}`;
  const viewTransitionDocument = document as Document & { startViewTransition?: (callback: () => void) => unknown };
  const reducedMotion = settings.motion === 'reduced'
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!lastPresentationSignature) {
    applyPresentation();
  } else if (viewTransitionDocument.startViewTransition && !reducedMotion && signature !== lastPresentationSignature) {
    viewTransitionDocument.startViewTransition(applyPresentation);
  } else {
    applyPresentation();
  }
  if (presentation.palette && presentation.palette !== lastPresentationSignature.split('|')[2]) {
    document.querySelector('details.theme-palettes')?.setAttribute('open', '');
  }
  lastPresentationSignature = signature;
}

let lastPresentationSignature = '';

/** Registers every settings control change as a settings patch. */
export function bindSettingsControls(controls: SettingsControls, change: (patch: Partial<StudySettings>) => void): void {
  controls.defaultMinutes.addEventListener('change', () => change({ defaultMinutes: Number(controls.defaultMinutes.value) }));
  controls.showCountdown.addEventListener('change', () => change({ showCountdown: controls.showCountdown.checked }));
  for (const input of controls.themeInputs) {
    input.addEventListener('change', () => {
      if (input.checked) change({ autoTheme: false, accent: input.value as StudySettings['accent'] });
    });
  }
  for (const input of controls.themeModeInputs) {
    input.addEventListener('change', () => {
      if (input.checked) change({ theme: input.value as StudySettings['theme'] });
    });
  }
  controls.autoTheme.addEventListener('change', () => change({ autoTheme: controls.autoTheme.checked }));
  controls.dayAccent.addEventListener('change', () => change({ dayAccent: controls.dayAccent.value as StudySettings['accent'] }));
  controls.nightAccent.addEventListener('change', () => change({ nightAccent: controls.nightAccent.value as StudySettings['accent'] }));
  controls.paperSelect.addEventListener('change', () => change({ paper: controls.paperSelect.value as StudySettings['paper'] }));
  controls.readerFontSelect.addEventListener('change', () => change({ readerFont: controls.readerFontSelect.value as StudySettings['readerFont'] }));
  controls.motionSelect.addEventListener('change', () => change({ motion: controls.motionSelect.value as StudySettings['motion'] }));
  controls.continuousPdf.addEventListener('change', () => change({ pdfContinuous: controls.continuousPdf.checked }));
  controls.pdfNight.addEventListener('change', () => change({ pdfNight: controls.pdfNight.checked }));
  controls.breakMinutes.addEventListener('change', () => change({ breakMinutes: Number(controls.breakMinutes.value) }));
  controls.longBreakEvery.addEventListener('change', () => change({ longBreakEvery: Number(controls.longBreakEvery.value) }));
  controls.blockAppSwitching.addEventListener('change', () => change({ blockAppSwitching: controls.blockAppSwitching.checked }));
  controls.batteryAlerts.addEventListener('change', () => change({ batteryAlerts: controls.batteryAlerts.checked }));
  controls.batteryAlarm.addEventListener('change', () => change({ batteryAlarm: controls.batteryAlarm.checked }));
}
