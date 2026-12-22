import './design-system.css';
import './style.css';
import './bars.css';
import { playChime, primeAlarm } from './alarm';
import { batteryAlertLevel } from './battery';
import { desktop, platform, type DocumentSelection, type MediaAction, type UpdateInfo } from './desktop';
import { highlightColors } from './highlights.ts';
import { addReading, lastDays, loadHistory, readingStreak, saveHistory } from './history.ts';
import { loadLibrary, reconnectDocument, recoverLibrary, saveLibrary, takeLibraryWarning, type SavedDocument } from './library';
import { LibraryStore } from './library-store.ts';
import { backupPayload, mergeBackup, parseBackup, parseBackupText } from './backup.ts';
import { availableCommands, commandById, runCommand, type AppCommand } from './command-registry.ts';
import {
  accrueSeconds, canBegin, canEnd, canGoLibrary, canOpenProgress, canOpenSettings, canResume, canTakeBreak,
  isActiveSession, libraryTarget, progressReturnFor, settingsReturnFor, StudyClock,
  type Screen, type SessionFlags,
} from './study-session.ts';
import { openReader, previewDocument, type AnyReader, type DocumentKind, type FindDirection, type FindResult, type PdfFit, type ReaderContentsEntry, type ReaderState, type ReadingPosition } from './readers';
import { FindLifecycle } from './readers/find-lifecycle.ts';
import { onPaperChange, paperTheme, setPaper } from './paper.ts';
import { loadSettings, presentationFor, saveSettings, type StudySettings } from './settings';
import { pdfFitMode, readingView } from './session.ts';
import { applySettings, bindSettingsControls, type SettingsControls } from './settings-view.ts';
import { clockLabel, StudyTimer } from './timer';
import { bindContextMenu, closeDialogAnimated, copyText, disclosure, drawIcons, setPlayIcon, type ContextCommand, type ContextTarget } from './window-ui';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element: ${id}`);
  return node as T;
}

function button(id: string): HTMLButtonElement {
  return element<HTMLButtonElement>(id);
}

const screens: Record<Screen, HTMLElement> = {
  launcher: element('launcher-screen'),
  reader: element('reader-screen'),
  break: element('break-screen'),
  settings: element('settings-screen'),
  progress: element('progress-screen'),
};
const workspace = document.querySelector<HTMLElement>('.workspace-shell');
const viewport = element('reader-viewport');
const launcherError = element('launcher-error');
const launcherLoading = element('launcher-loading');
const launcherLoadingText = element('launcher-loading-text');
const cancelOnline = button('cancel-online');
const retryOnlineButton = button('retry-online');
const readerError = element('reader-error');
const breakError = element('break-error');
const settingsError = element('settings-error');
const settingsCategories = element('settings-categories');
const settingsTabs = Array.from(settingsCategories.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
const themeInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="theme-choice"]'));
const themeModeInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="theme-mode"]'));
const paperSelect = element<HTMLSelectElement>('appearance-paper');
const readerFontSelect = element<HTMLSelectElement>('appearance-font');
const motionSelect = element<HTMLSelectElement>('appearance-motion');
const timerSelect = element<HTMLSelectElement>('session-minutes');
const defaultMinutes = element<HTMLSelectElement>('default-minutes');
const showCountdown = element<HTMLInputElement>('show-countdown');
const continuousPdf = element<HTMLInputElement>('continuous-pdf');
const breakMinutes = element<HTMLSelectElement>('break-minutes');
const longBreakEvery = element<HTMLSelectElement>('long-break-every');
const blockAppSwitching = element<HTMLInputElement>('block-app-switching');
const batteryAlerts = element<HTMLInputElement>('battery-alerts');
const batteryAlarm = element<HTMLInputElement>('battery-alarm');
const readerContinuousPdf = element<HTMLInputElement>('reader-continuous-pdf');
const pdfNight = element<HTMLInputElement>('pdf-night');
const fontSizeSelect = element<HTMLSelectElement>('font-size');
const autoTheme = element<HTMLInputElement>('auto-theme');
const dayAccent = element<HTMLSelectElement>('day-accent');
const nightAccent = element<HTMLSelectElement>('night-accent');
const updateNotice = element('update-notice');
const updateAction = button('update-action');
const pdfPageJump = element<HTMLFormElement>('pdf-page-jump');
const readerPage = element<HTMLInputElement>('reader-page');
const readerProgress = element<HTMLInputElement>('reader-progress');
const recentList = element('recent-list');
const recentGrid = element('recent-grid');
const recentDocuments = element('recent-documents');
const pickerButtons = ['choose-file', 'choose-file-inline'].map(button);
const openSourceToggle = button('open-source');
const openSourceMenu = disclosure(openSourceToggle, element('open-source-menu'));
const continueButton = button('continue-reading');
const reconnectButton = button('reconnect-document');
const selectedDocument = element('selected-document');
const preview = element('document-preview');
const noteDialog = element<HTMLDialogElement>('note-dialog');
const notesDialog = element<HTMLDialogElement>('notes-dialog');
const optionsDialog = element<HTMLDialogElement>('options-dialog');
const shortcutsDialog = element<HTMLDialogElement>('shortcuts-dialog');
const commandPalette = element<HTMLDialogElement>('command-palette');
const commandQuery = element<HTMLInputElement>('command-query');
const commandResults = element('command-results');
const linkDialog = element<HTMLDialogElement>('link-dialog');
const linkInput = element<HTMLInputElement>('pdf-link');
const linkError = element('link-error');
const contentsPanel = element('reader-contents');
const pinContents = button('pin-contents');
const findPanel = element('reader-find');
const findInput = element<HTMLInputElement>('find-query');
const searchResult = element('search-result');
const batteryAlert = element('battery-alert');
const os = platform();
const windowMenuToggle = button('window-menu-toggle');
const sidebarToggle = button('sidebar-toggle');
const toolbarToggle = button('reader-toolbar-toggle');
const sessionToggle = button('reader-session-toggle');
const windowMenu = element('window-menu');
const windowCommands = Array.from(windowMenu.querySelectorAll<HTMLButtonElement>('[data-command]'));
const appMenu = disclosure(windowMenuToggle, windowMenu);
const readerToolbar = disclosure(toolbarToggle, element('reader-toolbar'), element('reader-chrome'));
const sessionMenu = disclosure(sessionToggle, element('reader-session-card'), element('reader-session-dock'));
const notesMenu = disclosure(button('notes-toggle'), element('notes-menu'));
const musicMenu = disclosure(button('music-toggle'), element('music-menu'));
toolbarToggle.addEventListener('click', () => { notesMenu.close(); musicMenu.close(); });
if (os === 'macos') {
  element('open-file-shortcut').textContent = '⌘O';
  element('shortcut-open').textContent = '⌘O';
  element('shortcut-find').textContent = '⌘F';
  element('shortcut-palette').textContent = '⌘K';
}
drawIcons();
document.addEventListener('cancel', (event) => {
  const dialog = event.target;
  if (dialog instanceof HTMLDialogElement) {
    event.preventDefault();
    closeDialogAnimated(dialog);
  }
}, true);
for (const control of document.querySelectorAll<HTMLButtonElement>('[data-music]')) {
  control.addEventListener('click', () => void runMusic(control.dataset.music as MediaAction));
}
if (os === 'browser') {
  for (const group of document.querySelectorAll<HTMLElement>('[data-music-group]')) group.hidden = true;
}

const controls: SettingsControls = {
  defaultMinutes, timerSelect, showCountdown, themeInputs, themeModeInputs, autoTheme, dayAccent, nightAccent, paperSelect, readerFontSelect, motionSelect,
  continuousPdf, readerContinuousPdf, pdfNight, breakMinutes, longBreakEvery, blockAppSwitching, batteryAlerts, batteryAlarm, sidebarToggle, workspace,
  sidebarCollapseIcon: element('sidebar-collapse-icon'),
  sidebarExpandIcon: element('sidebar-expand-icon'),
  setTheme: () => applyAppearance(),
  setPreferences: (next) => {
    const presentation = presentationFor(next, systemDark());
    document.documentElement.dataset.accent = presentation.accent;
    if (presentation.palette) document.documentElement.dataset.palette = presentation.accent;
    else delete document.documentElement.dataset.palette;
    document.documentElement.dataset.paper = next.paper;
    document.documentElement.dataset.font = next.readerFont;
    document.documentElement.dataset.motion = next.motion;
    document.documentElement.dataset.pdfNight = String(next.pdfNight);
    setPaper(next.paper);
  },
};

let library: SavedDocument[] = [];
const libraryStore = new LibraryStore(library, saveLibrary);
const clock = new StudyClock();
let selection: { document: SavedDocument; bytes?: ArrayBuffer } | undefined;
let imageUrl: string | undefined;
let reader: AnyReader | undefined;
let reading: ReaderState | undefined;
let timer: StudyTimer | undefined;
let screen: Screen = 'launcher';
let settingsReturn: 'launcher' | 'break' = 'launcher';
let progressReturn: 'launcher' | 'break' = 'launcher';
let settings = loadSettings();
let busy = false;
let readerBusy = false;
let queuedPdfPage: number | undefined;
let canSave = true;
let lastDocument: SavedDocument | undefined;
let missingDocument: SavedDocument | undefined;
let replacementLink: SavedDocument | undefined;
let onlineRequest: AbortController | undefined;
let retryOnline: (() => void) | undefined;
let history = loadHistory();
let readingMark: number | undefined;
let readingRemainder = 0;
let batteryCheckPending = false;
let batteryLevel = 0;
let dismissedBatteryLevel = 0;
let alarmedBatteryLevel = 0;
let readerEntryHintShown = false;
let readerEntryHintTimer: ReturnType<typeof setTimeout> | undefined;
let musicPlaying = false;
let musicStatusTimer: ReturnType<typeof setTimeout> | undefined;
let contentsLinks: { entry: ReaderContentsEntry; button: HTMLButtonElement }[] = [];
let contentsPinned = false;
let reopenContents = false;

function showError(node: HTMLElement, message = ''): void {
  if (node.textContent !== message) node.textContent = message;
  node.hidden = !message;
}

function accrueReading(now = performance.now()): void {
  if (readingMark === undefined) return;
  const { seconds, remainder } = accrueSeconds(now - readingMark, readingRemainder);
  readingMark = now;
  readingRemainder = remainder;
  if (!seconds) return;
  clock.sessionSeconds += seconds;
  history = addReading(history, seconds, selection?.document.path ?? 'Unknown');
  try {
    saveHistory(history);
  } catch (error) {
    console.error(error);
  }
}

function startReadingClock(): void {
  readingMark = performance.now();
  readingRemainder = 0;
}

function stopReadingClock(): void {
  accrueReading();
  readingMark = undefined;
}

function setScreen(next: Screen): void {
  if (next !== screen) {
    queuedPdfPage = undefined;
    for (const error of [launcherError, readerError, breakError, settingsError]) showError(error);
    appMenu.close();
    openSourceMenu.close();
    notesMenu.close();
    musicMenu.close();
    clearTimeout(readerEntryHintTimer);
    delete screens.reader.dataset.entryHint;
    readerToolbar.close();
    sessionMenu.close();
    closeReaderPanel(contentsPanel);
    closeReaderPanel(findPanel);
  }
  screen = next;
  batteryAlert.hidden = (next !== 'reader' && next !== 'break') || batteryLevel <= dismissedBatteryLevel;
  for (const [name, node] of Object.entries(screens)) {
    node.hidden = name !== next;
    if (name === next && busy) node.setAttribute('aria-busy', 'true');
    else node.removeAttribute('aria-busy');
  }
  if (workspace) workspace.dataset.session = activeSession() ? 'active' : 'idle';
  const libraryNav = button('nav-library');
  const settingsNav = button('open-settings');
  libraryNav.setAttribute('aria-controls', activeSession() ? 'break-screen' : 'launcher-screen');
  if (next === 'launcher' || next === 'break') libraryNav.setAttribute('aria-current', 'page');
  else libraryNav.removeAttribute('aria-current');
  if (next === 'settings') settingsNav.setAttribute('aria-current', 'page');
  else settingsNav.removeAttribute('aria-current');
  const progressNav = button('nav-progress');
  if (next === 'progress') progressNav.setAttribute('aria-current', 'page');
  else progressNav.removeAttribute('aria-current');
  if (next === 'progress') renderProgress();
  syncControls();
}

function activeSession(): boolean {
  return isActiveSession(screen, settingsReturn);
}

function sessionFlags(): SessionFlags {
  return {
    screen, busy, readerBusy,
    hasSelection: Boolean(selection),
    hasReader: Boolean(reader),
    settingsReturn, progressReturn,
  };
}

function syncControls(): void {
  const canChoose = !busy && !activeSession();
  for (const picker of [...pickerButtons, openSourceToggle, button('open-link')]) picker.disabled = !canChoose;
  continueButton.disabled = !canChoose;
  reconnectButton.disabled = !canChoose;
  retryOnlineButton.disabled = !canChoose;
  for (const row of recentList.querySelectorAll<HTMLButtonElement>('button')) row.disabled = !canChoose;
  for (const card of recentGrid.querySelectorAll<HTMLButtonElement>('button')) card.disabled = !canChoose;
  button('nav-library').disabled = busy;
  button('nav-progress').disabled = busy;
  button('open-settings').disabled = busy;
  button('close-settings').disabled = busy;
  button('start-session').disabled = busy || !selection;
  button('resume-session').disabled = busy;
  button('end-from-break').disabled = busy;
  button('take-break').disabled = busy;
  button('end-session').disabled = busy;
  for (const command of windowCommands) {
    if (command.dataset.command === 'shortcuts') continue;
    const source = button(command.dataset.command!);
    command.disabled = source.disabled;
    const current = source.getAttribute('aria-current');
    if (current) command.setAttribute('aria-current', current);
    else command.removeAttribute('aria-current');
  }
}

function setBusy(value: boolean): void {
  busy = value;
  if (value) screens[screen].setAttribute('aria-busy', 'true');
  else screens[screen].removeAttribute('aria-busy');
  syncControls();
}

function renderLibrary(): void {
  recentList.replaceChildren();
  element('recent-empty').hidden = library.length > 0;

  const recent = [...library].sort((a, b) => b.updatedAt - a.updatedAt);
  lastDocument = recent.find((entry) => entry.position);
  element('continue-document').hidden = !lastDocument || !selectedDocument.hidden;
  if (lastDocument) {
    element('continue-title').textContent = lastDocument.title;
    element('continue-kind').textContent = kindLabel(lastDocument.kind);
    element('continue-location').textContent = lastDocument.label ?? kindLabel(lastDocument.kind);
    button('continue-review-notes').hidden = lastDocument.notes.length === 0;
    const cover = element<HTMLImageElement>('continue-cover');
    cover.dataset.thumb = lastDocument.path;
    const cached = thumbnailCache.get(lastDocument.path);
    cover.hidden = !cached;
    if (cached) cover.src = cached;
    void loadThumbnail(lastDocument);
  }

  for (const entry of recent.slice(0, 5)) {
    const item = document.createElement('li');
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'recent-item';
    row.dataset.path = entry.path;
    row.disabled = busy || activeSession();
    if (entry.path === selection?.document.path) row.setAttribute('aria-current', 'true');
    const title = document.createElement('bdi');
    title.className = 'recent-title';
    title.textContent = entry.title;
    row.title = entry.title;
    const detail = document.createElement('bdi');
    detail.className = 'recent-meta';
    detail.textContent = entry.label ?? kindLabel(entry.kind);
    const glyph = document.createElement('span');
    glyph.className = 'recent-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    const glyphIcon = document.createElement('i');
    glyphIcon.className = 'icon';
    glyphIcon.dataset.lucide = entry.kind === 'epub' ? 'book-open' : entry.kind === 'markdown' ? 'file-code' : 'file-text';
    glyph.append(glyphIcon);
    row.append(glyph, title, detail);
    row.addEventListener('click', () => void openRecent(entry));
    item.append(row);
    recentList.append(item);
  }

  recentDocuments.hidden = recent.length === 0;
  recentGrid.replaceChildren();
  for (const entry of recent.slice(0, 8)) {
    const item = document.createElement('li');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'recent-card';
    card.dataset.path = entry.path;
    card.disabled = busy || activeSession();
    if (entry.path === selection?.document.path) card.setAttribute('aria-current', 'true');
    const thumb = document.createElement('span');
    thumb.className = 'recent-card-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.className = 'recent-card-img';
    img.alt = '';
    img.dataset.thumb = entry.path;
    const cached = thumbnailCache.get(entry.path);
    if (cached) {
      img.src = cached;
    } else {
      img.hidden = true;
      void loadThumbnail(entry);
    }
    thumb.append(img);
    const cardTitle = document.createElement('bdi');
    cardTitle.className = 'recent-card-title';
    cardTitle.textContent = entry.title;
    card.title = entry.title;
    const meta = document.createElement('span');
    meta.className = 'recent-card-meta';
    meta.textContent = entry.label ? `${kindLabel(entry.kind)} · ${entry.label}` : kindLabel(entry.kind);
    card.append(thumb, cardTitle, meta);
    card.addEventListener('click', () => void openRecent(entry));
    item.append(card);
    recentGrid.append(item);
  }
  drawIcons();
}

function kindLabel(kind: DocumentKind): string {
  return kind === 'markdown' ? 'Markdown' : kind.toUpperCase();
}

const thumbnailCache = new Map<string, string>();
const thumbnailAttempts = new Set<string>();

function applyThumbnail(path: string, src: string): void {
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-thumb]')) {
    if (img.dataset.thumb !== path) continue;
    img.src = src;
    img.hidden = false;
  }
}

async function loadThumbnail(entry: SavedDocument): Promise<void> {
  if (entry.online || thumbnailAttempts.has(entry.path)) return;
  thumbnailAttempts.add(entry.path);
  try {
    const bytes = await readSavedDocument(entry);
    const cover = await previewDocument(entry.kind, bytes);
    if (!cover.image) return;
    thumbnailCache.set(entry.path, cover.image);
    applyThumbnail(entry.path, cover.image);
  } catch {
    // The plate placeholder stays; missing covers are not an error state.
  }
}

function forgetThumbnail(path: string): void {
  const cached = thumbnailCache.get(path);
  if (cached) URL.revokeObjectURL(cached);
  thumbnailCache.delete(path);
  thumbnailAttempts.delete(path);
}

function clearPreview(): void {
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = undefined;
  preview.replaceChildren();
  preview.classList.remove('has-preview');
}

function showSelection(entry: SavedDocument, bytes?: ArrayBuffer, cover?: Awaited<ReturnType<typeof previewDocument>>): void {
  selection = { document: entry, bytes };
  clearPreview();
  imageUrl = cover?.image;
  if (imageUrl) {
    const image = document.createElement('img');
    image.alt = '';
    image.src = imageUrl;
    preview.classList.add('has-preview');
    preview.append(image);
  }
  element('selected-name').textContent = entry.title;
  element('selected-meta').textContent = entry.label ?? cover?.details ?? kindLabel(entry.kind);
  selectedDocument.hidden = false;
  button('launcher-review-notes').hidden = entry.notes.length === 0;
}

function openRecent(entry: SavedDocument): Promise<boolean> {
  return selectDocument(async (signal) => ({
    ...entry, bytes: await readSavedDocument(entry, signal),
  }), (error) => showReopenError(entry, error, () => void openRecent(entry)), undefined, entry.online ? entry.path : undefined);
}

function beginOnlineRequest(url: string, status: HTMLElement): AbortController {
  const host = new URL(url).host;
  const request = new AbortController();
  onlineRequest = request;
  showError(status, `Opening PDF from ${host}…`);
  if (status === launcherLoadingText) {
    launcherLoading.hidden = false;
    cancelOnline.hidden = false;
    cancelOnline.focus();
  }
  return request;
}

function finishOnlineRequest(request: AbortController | undefined): void {
  if (!request || onlineRequest !== request) return;
  onlineRequest = undefined;
  cancelOnline.hidden = true;
}

function readSavedDocument(entry: SavedDocument, signal?: AbortSignal): Promise<ArrayBuffer> {
  return entry.online ? desktop.readOnlinePdf(entry.path, signal) : desktop.readDocument(entry.path);
}

function documentError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : error;
  if (error instanceof Error && error.name === 'PasswordException') return 'This PDF is password-protected. Choose an unlocked copy.';
  if (typeof message === 'string' && message.includes('reset after damaged data')) return message;
  if (typeof message === 'string' && message.includes('smaller than 256 MB')) return 'Choose a document smaller than 256 MB.';
  return fallback;
}

function showReopenError(entry: SavedDocument, error: unknown, retry?: () => void): void {
  missingDocument = entry;
  retryOnline = entry.online ? retry : undefined;
  retryOnlineButton.hidden = !retryOnline;
  reconnectButton.textContent = entry.online ? 'Update PDF link' : 'Locate file';
  reconnectButton.hidden = false;
  showError(launcherError, documentError(error, entry.online
    ? 'This PDF link could not be opened. If the link has changed, update it here.'
    : 'This file could not be reopened. If it moved, locate it to keep your place and notes.'));
}

type ChosenDocument = DocumentSelection & { online?: true };

async function selectDocument(
  pick: (signal?: AbortSignal) => Promise<ChosenDocument | null>,
  onError: (error: unknown) => void,
  replacement?: SavedDocument,
  onlineUrl?: string,
  startPage?: number,
): Promise<boolean> {
  if (busy || activeSession()) return false;
  element('session-summary').hidden = true;
  if (screen === 'settings') setScreen('launcher');
  const initiator = document.activeElement;
  setBusy(true);
  if (!replacement) {
    missingDocument = undefined;
    reconnectButton.hidden = true;
    retryOnlineButton.hidden = true;
    showError(launcherError);
  }
  let opened = false;
  let kind: DocumentKind | undefined;
  let request: AbortController | undefined;
  try {
    if (onlineUrl) request = beginOnlineRequest(onlineUrl, linkDialog.open ? element('link-status') : launcherLoadingText);
    const file = await pick(request?.signal);
    request?.signal.throwIfAborted();
    if (!file) return false;
    if (!request) {
      launcherLoadingText.textContent = 'Opening document…';
      launcherLoading.hidden = false;
    }
    const extension = file.name.split('.').pop()?.toLowerCase();
    kind = file.online ? 'pdf' : extension === 'md' || extension === 'markdown' ? 'markdown'
      : extension === 'pdf' || extension === 'epub' ? extension : undefined;
    if (!kind) throw new Error('Choose a PDF, EPUB, or Markdown file.');
    const source = { path: file.path, name: file.name, kind, online: file.online };
    const repaired = replacement ? reconnectDocument(library, replacement, source) : undefined;
    const cover = await previewDocument(kind, file.bytes, request?.signal);
    if (request?.signal.aborted) {
      if (cover.image) URL.revokeObjectURL(cover.image);
      return false;
    }
    const existing = library.find((entry) => entry.path === file.path);
    const saved = repaired?.document ?? existing ?? {
      ...source,
      title: cover.title || file.name.replace(/\.[^.]+$/, ''),
      updatedAt: 0,
      notes: [],
    };
    if (startPage && kind === 'pdf') saved.position = { kind: 'pdf', page: startPage, zoom: 1, scroll: 0, fit: 'auto' };
    if (repaired) {
      try {
        saveLibrary(repaired.library);
      } catch {
        if (cover.image) URL.revokeObjectURL(cover.image);
        throw new Error('OpenStudy could not save the new location. Try again.');
      }
      libraryStore.setAll(repaired.library);
    }
    missingDocument = undefined;
    reconnectButton.hidden = true;
    retryOnlineButton.hidden = true;
    showError(launcherError);
    showSelection(saved, file.bytes, cover);
    renderLibrary();
    opened = true;
    return true;
  } catch (error) {
    if (request?.signal.aborted) return false;
    if (!replacement && kind === 'markdown' && error instanceof Error) showError(launcherError, error.message);
    else onError(error);
    return false;
  } finally {
    finishOnlineRequest(request);
    launcherLoading.hidden = true;
    setBusy(false);
    if (opened && !linkDialog.open) button('start-session').focus();
    else if (!linkDialog.open && !retryOnlineButton.hidden) retryOnlineButton.focus();
    else if (!launcherError.hidden && !reconnectButton.hidden && !linkDialog.open) reconnectButton.focus();
    else if (!linkDialog.open) {
      const restore = initiator instanceof HTMLButtonElement && !initiator.closest('[inert], [hidden]')
        ? initiator : openSourceToggle;
      restore.focus();
    }
  }
}

async function forgetDocument(entry: SavedDocument): Promise<void> {
  if (busy || activeSession() || !library.includes(entry)) return;
  setBusy(true);
  showError(launcherError);
  try {
    await desktop.forgetDocument(entry.path);
    forgetThumbnail(entry.path);
    libraryStore.setAll(library.filter((other) => other !== entry));
    saveLibrary(library);
    if (selection?.document === entry) {
      selection = undefined;
      selectedDocument.hidden = true;
      clearPreview();
    }
    if (lastDocument === entry || replacementLink === entry || missingDocument === entry) {
      lastDocument = replacementLink = missingDocument = undefined;
      reconnectButton.hidden = retryOnlineButton.hidden = true;
      retryOnline = undefined;
    }
    if (notesDialog.open && notesEntry === entry) closeDialogAnimated(notesDialog);
    renderLibrary();
  } catch (error) {
    showError(launcherError, error instanceof Error ? error.message : 'Could not remove this document.');
  } finally {
    setBusy(false);
  }
}

function syncReadingPosition(): boolean {
  if (!selection || !activeSession() || !reading) return false;
  const entry = selection.document;
  entry.position = { ...reading.position };
  entry.label = reading.label;
  entry.updatedAt = Date.now();
  return true;
}

function persist(): boolean {
  libraryStore.cancelScheduled();
  if (!syncReadingPosition()) return false;
  const entry = selection!.document;
  const added = libraryStore.add(entry);
  const showFailure = () => showError(screen === 'reader' ? readerError : screen === 'settings' ? settingsError : breakError, 'OpenStudy could not save your reading progress.');
  if (!canSave) {
    if (added) libraryStore.remove(entry);
    showFailure();
    return false;
  }
  if (libraryStore.flush()) return true;
  if (added) libraryStore.remove(entry);
  showFailure();
  return false;
}

function updateReading(state: ReaderState): void {
  reading = state;
  updateActiveContents(state);
  const view = readingView(state, readerContinuousPdf.checked);
  const location = element('reader-location');
  location.textContent = view.location;
  location.hidden = view.showPageJump;
  pdfPageJump.hidden = !view.showPageJump;
  if (view.page !== undefined && view.total !== undefined) {
    readerPage.max = view.total;
    if (document.activeElement !== readerPage) readerPage.value = view.page;
    readerProgress.max = view.total;
    readerProgress.style.setProperty('--attr-max', view.total);
    readerProgress.disabled = view.total === '1';
    if (!readerProgress.matches(':active')) {
      readerProgress.value = view.page;
      readerProgress.style.setProperty('--control-value', view.page);
      readerProgress.setAttribute('aria-valuetext', view.location);
    }
    element('reader-page-total').textContent = `/ ${view.total}`;
  }
  const locationStatus = element('reader-location-status');
  if (locationStatus.textContent !== view.location) locationStatus.textContent = view.location;
  const breakLocation = element('break-location');
  breakLocation.textContent = view.location;
  breakLocation.hidden = view.location === selection?.document.title;
  readerProgress.hidden = !view.showPageJump;
  button('previous-page').disabled = !view.canPrevious;
  button('next-page').disabled = !view.canNext;
  element('zoom-level').textContent = view.zoomLabel;
  if (view.epubLayout) {
    const size = String(view.epubLayout.fontSize);
    if (!Array.from(fontSizeSelect.options).some((option) => option.value === size)) {
      fontSizeSelect.append(new Option(`${size}px`, size));
    }
    fontSizeSelect.value = size;
    element<HTMLSelectElement>('line-height').value = String(view.epubLayout.lineHeight);
    element<HTMLSelectElement>('reading-width').value = String(view.epubLayout.width);
  }
  if (reader) libraryStore.schedule(250, () => { persist(); });
}

function updateClock(): void {
  const remaining = timer?.milliseconds(performance.now());
  for (const id of ['session-clock', 'break-clock']) {
    const node = document.getElementById(id);
    if (!node) continue;
    node.hidden = remaining === undefined || (id === 'session-clock' && remaining > 0 && !settings.showCountdown);
    if (remaining !== undefined) {
      const label = remaining ? clockLabel(remaining) : 'Time’s up';
      if (node.textContent !== label) node.textContent = label;
    }
  }
  const announcement = document.getElementById('timer-announcement');
  if (remaining === 0 && clock.finishFocus()) {
    playChime();
    if (announcement) announcement.textContent = 'Study time is up.';
  } else if (announcement && (remaining === undefined || (remaining > 0 && announcement.textContent))) {
    announcement.textContent = '';
  }
}

async function checkBattery(): Promise<void> {
  if (!settings.batteryAlerts || !reader || (screen !== 'reader' && screen !== 'break') || batteryCheckPending) return;
  const session = reader;
  batteryCheckPending = true;
  try {
    const status = await desktop.getBatteryStatus();
    if (reader !== session || !settings.batteryAlerts) return;
    batteryLevel = batteryAlertLevel(status);
    if (!batteryLevel) dismissedBatteryLevel = alarmedBatteryLevel = 0;
    const visible = batteryLevel > dismissedBatteryLevel && (screen === 'reader' || screen === 'break');
    if (visible && status) {
      const message = batteryLevel === 2
        ? `Battery at ${status.percent}%. Plug in now to keep reading.`
        : `Battery at ${status.percent}%. Plug in when you can.`;
      if (element('battery-message').textContent !== message) element('battery-message').textContent = message;
      if (settings.batteryAlarm && batteryLevel > alarmedBatteryLevel) {
        playChime();
        alarmedBatteryLevel = batteryLevel;
      }
    }
    batteryAlert.hidden = !visible;
  } catch {
    // A failed probe should not interrupt reading.
  } finally {
    batteryCheckPending = false;
  }
}

function showReaderEntryHint(): void {
  if (readerEntryHintShown) return;
  readerEntryHintShown = true;
  const key = 'openstudy.reader-entry-hint.v1';
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {
    // The in-memory flag is enough for this launch when storage is unavailable.
  }
  screens.reader.dataset.entryHint = '';
  readerToolbar.preview(true);
  readerEntryHintTimer = setTimeout(() => {
    delete screens.reader.dataset.entryHint;
    readerToolbar.preview(false);
  }, 5500);
}

async function startSession(entry = selection?.document, position = entry?.position, minutes = Number(timerSelect.value)): Promise<void> {
  if (!canBegin({ ...sessionFlags(), hasSelection: Boolean(entry) }) || !entry) return;
  clock.sessionSeconds = 0;
  element('session-summary').hidden = true;
  primeAlarm();
  setBusy(true);
  showError(readerError);
  let openingDocument = false;
  let request: AbortController | undefined;
  const retry = () => void startSession(entry, position, minutes);
  try {
    let bytes = selection?.document === entry ? selection.bytes : undefined;
    if (!bytes && entry.online) {
      showError(launcherError);
      retryOnlineButton.hidden = reconnectButton.hidden = true;
      request = beginOnlineRequest(entry.path, launcherLoadingText);
      openingDocument = true;
      bytes = await readSavedDocument(entry, request.signal);
      request.signal.throwIfAborted();
      finishOnlineRequest(request);
      launcherLoading.hidden = true;
      openingDocument = false;
    }
    element('reader-title').textContent = entry.title;
    element('break-title').textContent = entry.title;
    pdfPageJump.hidden = true;
    element('reader-location').hidden = false;
    element('reader-location').textContent = '';
    element('reader-location-status').textContent = '';
    element('epub-options').hidden = entry.kind !== 'epub';
    element('pdf-reading-options').hidden = entry.kind !== 'pdf';
    readerContinuousPdf.checked = settings.pdfContinuous;
    button('reader-options').hidden = entry.kind === 'markdown';
    const previousLabel = entry.kind === 'markdown' ? 'Scroll back' : 'Previous page';
    const nextLabel = entry.kind === 'markdown' ? 'Scroll forward' : 'Next page';
    for (const [id, label] of [['previous-page', previousLabel], ['next-page', nextLabel]]) {
      button(id).setAttribute('aria-label', label);
      button(id).title = label;
    }
    findInput.value = '';
    showError(searchResult);
    element('contents-list').replaceChildren();
    contentsLinks = [];
    setContentsPinned(false);
    reopenContents = false;
    screens.reader.dataset.kind = entry.kind;
    reading = undefined;
    missingDocument = undefined;
    retryOnlineButton.hidden = reconnectButton.hidden = true;
    batteryLevel = dismissedBatteryLevel = alarmedBatteryLevel = 0;
    showReaderSkeleton();
    setScreen('reader');
    await desktop.setFullscreen(true, os === 'windows' && settings.blockAppSwitching);
    openingDocument = true;
    bytes ??= await readSavedDocument(entry);
    reader = await openReader(viewport, entry.kind, bytes, position, updateReading, {
      pdfContinuous: settings.pdfContinuous,
      getHighlights: () => entry.highlights ?? [],
      onHighlight: (highlight) => {
        const list = entry.highlights ??= [];
        const saved = libraryStore.update(
          () => { list.push(highlight); syncReadingPosition(); },
          () => { list.pop(); },
        );
        if (!saved) bookmarkFeedback('Could not save the highlight.');
      },
      paper: entry.kind === 'epub'
        ? { theme: paperTheme, onChange: (listener) => onPaperChange(() => listener()) }
        : undefined,
    });
    if (selection?.document === entry) selection.bytes = undefined;
    else showSelection(entry);
    timer = minutes > 0 ? new StudyTimer(minutes) : undefined;
    clock.announced = false;
    timer?.resume(performance.now());
    startReadingClock();
    updateClock();
    persist();
    void checkBattery();
    viewport.focus();
    showReaderEntryHint();
  } catch (error) {
    reader?.destroy();
    reader = undefined;
    viewport.replaceChildren();
    await desktop.setFullscreen(false).catch(console.error);
    setScreen('launcher');
    if (request?.signal.aborted) return;
    if (openingDocument && library.includes(entry)) showReopenError(entry, error, retry);
    else showError(launcherError, documentError(error, 'The reader could not start. Try opening the document again.'));
  } finally {
    finishOnlineRequest(request);
    launcherLoading.hidden = true;
    setBusy(false);
    if (screen === 'launcher') {
      if (!retryOnlineButton.hidden) retryOnlineButton.focus();
      else if (missingDocument && !reconnectButton.hidden) reconnectButton.focus();
      else if (request?.signal.aborted) (selectedDocument.hidden ? continueButton : button('start-session')).focus();
    }
  }
}

let breakStartedAt = 0;
let breakTotalMs = 0;

function updateBreakClock(): void {
  const node = element('break-clock');
  const bar = element('break-progress');
  const fill = element('break-progress-fill');
  const sessionInfo = element('break-session');
  sessionInfo.hidden = clock.sessionSeconds === 0;
  if (clock.sessionSeconds > 0) {
    const readMinutes = Math.floor(clock.sessionSeconds / 60);
    sessionInfo.textContent = readMinutes >= 1 ? `${readMinutes} min read this session` : 'Under a minute read this session';
  }
  const left = clock.breakRemaining();
  if (left === null) {
    node.hidden = true;
    bar.hidden = true;
    return;
  }
  if (!left) {
    clock.finishBreak();
    node.textContent = 'Break over';
    element('timer-announcement').textContent = 'Break over.';
    fill.style.width = '100%';
    return;
  }
  node.textContent = `Break ${clockLabel(left)} remaining`;
  bar.hidden = breakTotalMs <= 0;
  const elapsed = breakStartedAt > 0 ? Date.now() - breakStartedAt : 0;
  fill.style.width = `${Math.min(100, Math.max(0, (elapsed / breakTotalMs) * 100))}%`;
}

async function takeBreak(): Promise<void> {
  if (!canTakeBreak(sessionFlags())) return;
  setBusy(true);
  showError(breakError);
  timer?.pause(performance.now());
  stopReadingClock();
  const saved = persist();
  try {
    await desktop.setFullscreen(false);
    reopenContents = contentsPinned && !contentsPanel.hidden;
    setScreen('break');
    if (!saved) showError(breakError, 'OpenStudy could not save your reading progress.');
    updateClock();
    const breakMinutes = clock.startBreak(settings);
    breakTotalMs = breakMinutes * 60_000;
    breakStartedAt = breakTotalMs > 0 ? Date.now() : 0;
    updateBreakClock();
    void checkBattery();
  } catch (error) {
    console.error(error);
    timer?.resume(performance.now());
    showError(readerError, 'Could not leave fullscreen. You can still close OpenStudy.');
  } finally {
    setBusy(false);
    if (!screens.break.hidden) button('resume-session').focus();
  }
}

async function resumeSession(): Promise<boolean> {
  if (!canResume(sessionFlags())) return false;
  clock.finishBreak();
  primeAlarm();
  setBusy(true);
  showError(breakError);
  try {
    await desktop.setFullscreen(true, os === 'windows' && settings.blockAppSwitching);
    setScreen('reader');
    if (reader?.kind === 'pdf') await reader.setPdfContinuous(settings.pdfContinuous);
    readingMark = performance.now();
    timer?.resume(performance.now());
    updateClock();
    void checkBattery();
    viewport.focus();
    return true;
  } catch (error) {
    console.error(error);
    await desktop.setFullscreen(false).catch(console.error);
    setScreen('break');
    showError(breakError, 'Could not enter fullscreen. Try resuming again.');
    return false;
  } finally {
    setBusy(false);
    if (!screens.reader.hidden && reopenContents) {
      reopenContents = false;
      void openContents(false);
    }
  }
}

function showSessionSummary(seconds: number): void {
  if (seconds < 30) return;
  const minutes = Math.round(seconds / 60);
  element('session-summary-time').textContent = minutes >= 1 ? `${minutes} min` : 'Under a minute';
  const streak = readingStreak(history);
  element('session-summary-streak').textContent = `${streak} day${streak === 1 ? '' : 's'} in a row`;
  element('session-summary').hidden = false;
}

async function endSession(): Promise<void> {
  if (!canEnd(sessionFlags())) return;
  setBusy(true);
  const summarySeconds = clock.sessionSeconds;
  try {
    stopReadingClock();
    if (screen === 'reader') await desktop.setFullscreen(false);
    if (!persist()) {
      showError(screen === 'break' ? breakError : readerError, screen === 'break'
        ? 'OpenStudy could not save your reading progress. Resume and try again.'
        : 'OpenStudy could not save your reading progress. Try again.');
      return;
    }
    reader?.destroy();
    reader = undefined;
    reading = undefined;
    timer = undefined;
    viewport.replaceChildren();
    selectedDocument.hidden = true;
    selection = undefined;
    clearPreview();
    timerSelect.value = String(settings.defaultMinutes);
    renderLibrary();
    setScreen('launcher');
    showSessionSummary(summarySeconds);
    clock.sessionSeconds = 0;
    updateClock();
    showError(launcherError);
  } catch (error) {
    console.error(error);
    showError(screen === 'break' ? breakError : readerError, 'Could not end this session. You can still close OpenStudy.');
  } finally {
    setBusy(false);
    if (!screens.launcher.hidden) (element('continue-document').hidden ? openSourceToggle : continueButton).focus();
  }
}

async function readerAction(action: (active: AnyReader) => Promise<unknown>): Promise<void> {
  if (!reader || readerBusy || busy || screen !== 'reader') return;
  readerBusy = true;
  viewport.setAttribute('aria-busy', 'true');
  showError(readerError);
  try {
    await action(reader);
  } catch (error) {
    console.error(error);
    showError(readerError, 'Could not complete that reading action. Try again.');
  } finally {
    readerBusy = false;
    viewport.removeAttribute('aria-busy');
    if (queuedPdfPage !== undefined) {
      const page = queuedPdfPage;
      queuedPdfPage = undefined;
      void jumpToPdfPage(page);
    }
    findLife.runQueued();
  }
}

let notesEntry: SavedDocument | undefined;

function exportNotes(): void {
  if (!notesEntry || !notesEntry.notes.length && !notesEntry.bookmarks?.length && !notesEntry.highlights?.length) return;
  const bookmarks = notesEntry.bookmarks ?? [];
  const highlights = notesEntry.highlights ?? [];
  const body = [
    `# Notes — ${notesEntry.title}`, '',
    ...notesEntry.notes.flatMap((note) => [`## ${note.label || 'Passage'}`, '', note.text, '']),
    ...(bookmarks.length ? ['## Bookmarks', '', ...bookmarks.map((bookmark) => `- ${bookmark.label}`), ''] : []),
    ...(highlights.length ? ['## Highlights', '', ...highlights.map((highlight) => `- ${highlight.text}`), ''] : []),
  ].join('\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  const name = notesEntry.title.normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'notes';
  link.href = url;
  link.download = `${name}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showNotes(entry = selection?.document): void {
  if (!entry || busy || readerBusy) return;
  const doc = entry;
  notesEntry = doc;
  const list = element('notes-list');
  const notes = entry.notes;
  list.replaceChildren();
  element('notes-empty').hidden = notes.length > 0;
  button('export-notes').disabled = notes.length === 0 && !entry.bookmarks?.length && !entry.highlights?.length;

  async function jumpTo(position: ReadingPosition): Promise<void> {
    closeDialogAnimated(notesDialog);
    if (screen === 'launcher') {
      const target = position.kind === 'pdf' && doc.position?.kind === 'pdf'
        ? { ...position, fit: doc.position.fit, zoom: doc.position.zoom }
        : position;
      await startSession(doc, target, selectedDocument.hidden ? settings.defaultMinutes : Number(timerSelect.value));
      return;
    }
    if (screen === 'break' && !await resumeSession()) return;
    await readerAction((active) => active.goTo(position));
    viewport.focus();
  }

  function jumpButton(position: ReadingPosition, label: string): HTMLButtonElement {
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'quiet-button';
    jump.textContent = screen === 'launcher' ? `Study from ${label}` : `Go to ${label}`;
    jump.addEventListener('click', () => void jumpTo(position));
    return jump;
  }

  for (const note of notes) {
    const row = document.createElement('li');
    const text = document.createElement('p');
    text.textContent = note.text;
    row.append(text, jumpButton(note.position, note.label));
    list.append(row);
  }

  const bookmarks = entry.bookmarks ?? [];
  const bookmarkList = element('bookmark-list');
  bookmarkList.replaceChildren();
  element('bookmarks-heading').hidden = bookmarks.length === 0;
  for (const bookmark of bookmarks) {
    const row = document.createElement('li');
    row.append(jumpButton(bookmark.position, bookmark.label));
    bookmarkList.append(row);
  }

  const highlights = doc.highlights ?? [];
  const highlightList = element('highlight-list');
  highlightList.replaceChildren();
  element('highlights-heading').hidden = highlights.length === 0;
  for (const highlight of highlights) {
    const row = document.createElement('li');
    const text = document.createElement('p');
    text.textContent = highlight.text;
    row.append(text, jumpButton(highlight.position, 'highlight'));
    highlightList.append(row);
  }

  notesDialog.showModal();
}

function formatReading(seconds: number): string {
  if (seconds < 60) return '<1 min';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function showReaderSkeleton(): void {
  const skeleton = document.createElement('div');
  skeleton.className = 'reader-skeleton';
  skeleton.setAttribute('aria-hidden', 'true');
  const page = document.createElement('div');
  page.className = 'reader-skeleton-page';
  for (const width of [42, 94, 100, 96, 88, 100, 58, 92, 84]) {
    const line = document.createElement('span');
    line.className = 'reader-skeleton-line';
    line.style.width = `${width}%`;
    page.append(line);
  }
  skeleton.append(page);
  viewport.replaceChildren(skeleton);
}

function renderProgress(): void {
  const days = lastDays(history);
  const max = Math.max(1, ...days.map((day) => day.seconds));
  const week = element('progress-week');
  week.replaceChildren();
  const bars = document.createElement('div');
  bars.className = 'progress-bars';
  const labels = document.createElement('div');
  labels.className = 'progress-labels';
  for (const [index, day] of days.entries()) {
    const today = index === days.length - 1;
    const track = document.createElement('span');
    track.className = 'progress-track';
    if (today) track.classList.add('is-today');
    const fill = document.createElement('span');
    fill.className = 'progress-fill';
    fill.style.height = `${Math.round((day.seconds / max) * 100)}%`;
    track.append(fill);
    const column = document.createElement('div');
    column.className = 'progress-day';
    if (today) column.classList.add('is-today');
    const label = document.createElement('span');
    label.className = 'progress-label';
    label.textContent = today
      ? 'Today'
      : new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
    const value = document.createElement('span');
    value.className = 'progress-value';
    value.textContent = day.seconds ? `${Math.round(day.seconds / 60)}m` : '–';
    column.append(label, value);
    bars.append(track);
    labels.append(column);
  }
  week.append(bars, labels);
  element('progress-empty').hidden = days.some((day) => day.seconds > 0);

  const totals = new Map<string, number>();
  let totalSeconds = 0;
  let activeDays = 0;
  for (const day of lastDays(history, 365)) {
    if (day.seconds > 0) {
      totalSeconds += day.seconds;
      activeDays++;
    }
    for (const [name, seconds] of Object.entries(day.documents)) totals.set(name, (totals.get(name) ?? 0) + seconds);
  }
  element('progress-total').textContent = formatReading(totalSeconds);
  element('progress-average').textContent = activeDays ? formatReading(totalSeconds / activeDays) : '—';
  const streak = readingStreak(history);
  element('progress-streak').textContent = `${streak} day${streak === 1 ? '' : 's'}`;

  const list = element('progress-documents');
  list.replaceChildren();
  // shortcut: older entries are keyed by title; the fallback keeps those minutes visible without a migration.
  const documentTitle = (key: string) => library.find((entry) => entry.path === key)?.title
    ?? key.split(/[\\/]/).pop() ?? key;
  for (const [name, seconds] of [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    const row = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = documentTitle(name);
    const time = document.createElement('span');
    time.textContent = formatReading(seconds);
    const entry = library.find((candidate) => candidate.path === name);
    if (entry) {
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'progress-document';
      open.append(title, time);
      open.addEventListener('click', () => {
        setScreen('launcher');
        void openRecent(entry);
      });
      row.append(open);
    } else {
      row.append(title, time);
    }
    list.append(row);
  }
}

function notificationCopy(): string {
  switch (os) {
    case 'windows':
      return 'In Settings → System → Notifications, expand “Turn on do not disturb automatically” and enable “When using an app in full-screen mode”. Windows handles the rule for all fullscreen apps.';
    case 'macos':
      return 'In System Settings → Focus, create a Study focus and add OpenStudy as an app schedule. Focus runs while you use OpenStudy, including windowed breaks. For a session-only focus, use the manual toggle in Control Center.';
    case 'linux':
      return 'On KDE Plasma, enable “while a fullscreen application is focused” in Notifications settings. On GNOME, turn on Do Not Disturb from the notification list or Notifications settings. Other desktops manage quieting in their own settings.';
    default:
      return 'For fewer interruptions, enable Do Not Disturb in your desktop settings.';
  }
}

function changeSettings(next: StudySettings, errorNode = settingsError): boolean {
  showError(errorNode);
  try {
    saveSettings(next);
    settings = next;
    applySettings(settings, controls);
    if (!settings.batteryAlerts) {
      batteryLevel = dismissedBatteryLevel = alarmedBatteryLevel = 0;
      batteryAlert.hidden = true;
    }
    updateClock();
    return true;
  } catch (error) {
    console.error(error);
    applySettings(settings, controls);
    showError(errorNode, 'OpenStudy could not save your settings. Try again.');
    return false;
  }
}

function systemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolvedTheme(): 'dark' | 'light' {
  return presentationFor(settings, systemDark()).resolvedTheme;
}

function applyAppearance(): void {
  const resolved = resolvedTheme();
  if (document.documentElement.dataset.theme === resolved) return;
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#fafafa' : '#0a0a0a');
  void desktop.setWindowTheme(resolved).catch(console.error);
}

function selectSettingsTab(selected: HTMLButtonElement): void {
  for (const tab of settingsTabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    element(tab.getAttribute('aria-controls')!).hidden = !active;
  }
}

for (const tab of settingsTabs) tab.addEventListener('click', () => selectSettingsTab(tab));
settingsCategories.addEventListener('keydown', (event) => {
  const current = settingsTabs.indexOf(event.target as HTMLButtonElement);
  if (current < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const last = settingsTabs.length - 1;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
    : (current + (event.key === 'ArrowRight' ? 1 : -1) + settingsTabs.length) % settingsTabs.length;
  selectSettingsTab(settingsTabs[next]);
  settingsTabs[next].focus();
});

function returnFromSettings(): void {
  if (screen !== 'settings' || busy) return;
  setScreen(settingsReturn);
  button('open-settings').focus();
}

for (const picker of pickerButtons) {
  picker.addEventListener('click', () => {
    openSourceMenu.close();
    void selectDocument(desktop.pickDocument, (error) => showError(launcherError,
      documentError(error, 'Choose a readable PDF, EPUB, or Markdown file.')));
  });
}

function showLinkDialog(replacement?: SavedDocument): void {
  if (busy || activeSession()) return;
  if (screen === 'settings') setScreen('launcher');
  openSourceMenu.close();
  replacementLink = replacement;
  element('link-heading').textContent = replacement ? 'Update PDF link' : 'Open PDF link';
  linkInput.value = replacement?.path ?? '';
  showError(linkError);
  button('submit-link').textContent = 'Open PDF';
  linkDialog.showModal();
  linkInput.select();
}

button('open-link').addEventListener('click', () => showLinkDialog());
cancelOnline.addEventListener('click', () => onlineRequest?.abort());
retryOnlineButton.addEventListener('click', () => retryOnline?.());
reconnectButton.addEventListener('click', () => {
  if (!missingDocument) return;
  if (missingDocument.online) showLinkDialog(missingDocument);
  else void selectDocument(desktop.pickDocument, (error) => showError(launcherError, documentError(error,
    error instanceof Error && !/password/i.test(error.name) ? error.message : 'Choose the original file.')), missingDocument);
});
button('cancel-link').addEventListener('click', () => {
  onlineRequest?.abort();
  closeDialogAnimated(linkDialog);
  if (!busy) (replacementLink ? reconnectButton : openSourceToggle).focus();
});
linkDialog.addEventListener('cancel', () => onlineRequest?.abort());
linkInput.addEventListener('input', () => {
  showError(linkError);
  button('submit-link').textContent = 'Open PDF';
});
element('link-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  let url: URL;
  try {
    url = new URL(linkInput.value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
  } catch {
    showError(linkError, 'Enter an HTTP or HTTPS PDF link without a username or password.');
    return;
  }
  const pageFragment = /^#page=(\d+)$/i.exec(url.hash);
  const startPage = pageFragment ? Math.max(1, Math.min(1_000_000, Number(pageFragment[1]))) : undefined;
  url.hash = '';
  const segment = url.pathname.split('/').filter(Boolean).pop() ?? url.hostname;
  let name = segment;
  try { name = decodeURIComponent(segment); } catch { /* Keep a malformed escape readable. */ }
  showError(linkError);
  const submit = button('submit-link');
  linkInput.readOnly = submit.disabled = true;
  button('cancel-link').focus();
  const opened = await selectDocument(async (signal) => ({
    path: url.href, name, online: true, bytes: await desktop.readOnlinePdf(url.href, signal),
  }), (error) => {
    showError(linkError, documentError(error, 'Could not open this PDF link. Check that it opens a PDF directly.'));
    submit.textContent = 'Retry';
  }, replacementLink, url.href, startPage);
  linkInput.readOnly = submit.disabled = false;
  showError(element('link-status'));
  if (opened) {
    closeDialogAnimated(linkDialog);
    button('start-session').focus();
  } else if (linkDialog.open) submit.focus();
  else openSourceToggle.focus();
});
continueButton.addEventListener('click', () => {
  if (lastDocument) void startSession(lastDocument, lastDocument.position, settings.defaultMinutes);
});
button('start-session').addEventListener('click', () => void startSession());
button('resume-session').addEventListener('click', () => void resumeSession());
button('take-break').addEventListener('click', () => void takeBreak());
button('end-session').addEventListener('click', () => void endSession());
button('end-from-break').addEventListener('click', () => void endSession());
button('previous-page').addEventListener('click', () => void readerAction((active) => active.previous()));
button('next-page').addEventListener('click', () => void readerAction((active) => active.next()));
button('dismiss-battery').addEventListener('click', () => {
  dismissedBatteryLevel = alarmedBatteryLevel = batteryLevel;
  batteryAlert.hidden = true;
  element(screen === 'break' ? 'resume-session' : 'reader-viewport').focus();
});
async function jumpToPdfPage(page: number): Promise<void> {
  const position = reading?.position;
  if (screen !== 'reader' || busy || position?.kind !== 'pdf' || !Number.isInteger(page)
    || page < 1 || page > (reading?.pageCount ?? 0)) return;
  if (readerBusy) {
    queuedPdfPage = page;
    return;
  }
  await readerAction((active) => active.goTo({ ...position, page, scroll: 0 }));
  if (reading?.position.kind === 'pdf') readerPage.value = String(reading.position.page);
}

pdfPageJump.addEventListener('submit', (event) => {
  event.preventDefault();
  void jumpToPdfPage(readerPage.valueAsNumber);
});
readerPage.addEventListener('blur', (event) => {
  if (event.relatedTarget instanceof Node && pdfPageJump.contains(event.relatedTarget)) return;
  if (reading?.position.kind === 'pdf') readerPage.value = String(reading.position.page);
});
readerProgress.addEventListener('input', () => {
  readerProgress.setAttribute('aria-valuetext', `Page ${readerProgress.value} of ${readerProgress.max}`);
  readerProgress.style.setProperty('--control-value', readerProgress.value);
});
readerProgress.addEventListener('change', () => void jumpToPdfPage(readerProgress.valueAsNumber));
button('zoom-in').addEventListener('click', () => void readerAction((active) => active.zoom(1)));
button('zoom-out').addEventListener('click', () => void readerAction((active) => active.zoom(-1)));
for (const fit of ['page', 'width'] as const) {
  button(`fit-${fit}`).addEventListener('click', () => {
    void readerAction(async (active) => {
      if (active.kind === 'pdf') await active.setPdfFit(fit);
      closeDialogAnimated(optionsDialog);
      viewport.focus();
    });
  });
}
button('reader-options').addEventListener('click', () => {
  if (!reader || busy || readerBusy) return;
  if (reading?.position.kind === 'pdf') {
    const current = pdfFitMode(reading.position.fit, readerContinuousPdf.checked);
    button('fit-page').setAttribute('aria-pressed', String(current === 'page'));
    button('fit-width').setAttribute('aria-pressed', String(current === 'width'));
  }
  optionsDialog.showModal();
});
button('close-options').addEventListener('click', () => closeDialogAnimated(optionsDialog));

function showShortcuts(): void {
  shortcutsDialog.showModal();
  button('close-shortcuts').focus();
}
button('close-shortcuts').addEventListener('click', () => closeDialogAnimated(shortcutsDialog));

function musicFeedback(message: string): void {
  const node = screen === 'reader' ? element('music-status') : screen === 'break' ? element('break-music-status') : undefined;
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  clearTimeout(musicStatusTimer);
  musicStatusTimer = setTimeout(() => { node.hidden = true; }, 1600);
}

function setMusicIcons(): void {
  for (const node of document.querySelectorAll<HTMLButtonElement>('[data-music="play_pause"]')) setPlayIcon(node, musicPlaying);
}

async function runMusic(action: MediaAction): Promise<void> {
  const optimistic = action === 'play_pause';
  if (optimistic) {
    musicPlaying = !musicPlaying;
    setMusicIcons();
  }
  try {
    await desktop.mediaControl(action);
    if (screen === 'reader' || screen === 'break') {
      musicFeedback(action === 'next' ? 'Next track' : action === 'previous' ? 'Previous track' : musicPlaying ? 'Playing' : 'Paused');
    }
  } catch (error) {
    if (optimistic) {
      musicPlaying = !musicPlaying;
      setMusicIcons();
    }
    const node = screen === 'reader' ? readerError : screen === 'break' ? breakError : launcherError;
    showError(node, error instanceof Error ? error.message : 'Could not control music.');
  }
}

function openSavedLocation(entry: SavedDocument, position: ReadingPosition): void {
  if (screen === 'reader' && selection?.document === entry) {
    void readerAction((active) => active.goTo(position));
    return;
  }
  if (screen === 'launcher') void startSession(entry, position, settings.defaultMinutes);
}

function buildCommands(): AppCommand[] {
  const mod = os === 'macos' ? '⌘' : 'Ctrl+';
  const notBusy = (flags: SessionFlags) => !flags.busy;
  const inReader = (flags: SessionFlags) => flags.screen === 'reader' && !flags.busy && !flags.readerBusy;
  const click = (id: string) => () => button(id).click();
  const commands: AppCommand[] = [
    { id: 'choose-file', label: 'Open a file', hint: `${mod}O`, available: (f) => f.screen === 'launcher' && !f.busy, run: click('choose-file') },
    { id: 'open-link', label: 'Open a PDF link', available: (f) => f.screen === 'launcher' && !f.busy, run: () => showLinkDialog() },
    { id: 'nav-library', label: 'Study space', available: canGoLibrary, run: () => setScreen(libraryTarget(sessionFlags())) },
    { id: 'nav-progress', label: 'Progress', available: canOpenProgress, run: () => { progressReturn = progressReturnFor(sessionFlags()); setScreen('progress'); } },
    { id: 'open-settings', label: 'Settings', available: canOpenSettings, run: () => { settingsReturn = settingsReturnFor(screen); setScreen('settings'); } },
    { id: 'shortcuts', label: 'Keyboard shortcuts', hint: '?', available: notBusy, run: showShortcuts },
    { id: 'music-play_pause', label: 'Play or pause music', available: notBusy, run: () => void runMusic('play_pause') },
    { id: 'music-next', label: 'Next track', available: notBusy, run: () => void runMusic('next') },
    { id: 'music-previous', label: 'Previous track', available: notBusy, run: () => void runMusic('previous') },
    { id: 'find-document', label: 'Find in document', hint: `${mod}F`, available: inReader, run: () => openFind() },
    { id: 'add-bookmark', label: 'Bookmark this spot', available: inReader, run: click('add-bookmark') },
    { id: 'review-notes', label: 'Look up later', available: inReader, run: click('review-notes') },
    { id: 'take-break', label: 'Take a break', hint: 'Esc', available: canTakeBreak, run: () => void takeBreak() },
    { id: 'resume-session', label: 'Resume studying', available: canResume, run: () => void resumeSession() },
    { id: 'end-session', label: 'End session', available: canEnd, run: () => void endSession() },
    { id: 'previous-page', label: 'Previous page', available: inReader, run: click('previous-page') },
    { id: 'next-page', label: 'Next page', available: inReader, run: click('next-page') },
    { id: 'toggle-contents', label: 'Contents', available: inReader, run: click('toggle-contents') },
    { id: 'toggle-find', label: 'Find', available: inReader, run: click('toggle-find') },
    { id: 'reader-options', label: 'Reading options', available: inReader, run: click('reader-options') },
    { id: 'add-note', label: 'Add note', available: inReader, run: click('add-note') },
    { id: 'end-from-break', label: 'End session', available: canEnd, run: click('end-from-break') },
    { id: 'break-review-notes', label: 'Look up later', available: (f) => f.screen === 'break' && !f.busy, run: click('break-review-notes') },
  ];
  if (screen === 'launcher') {
    for (const entry of library.slice(0, 8)) {
      commands.push({
        id: `recent:${entry.path}`, label: entry.title, hint: `Recent · ${kindLabel(entry.kind)}`,
        available: (f) => f.screen === 'launcher' && !f.busy, run: () => void openRecent(entry),
      });
    }
    const current = selection?.document;
    if (current) {
      commands.push({
        id: 'forget-current', label: `Forget ${current.title}`, hint: 'Remove from library',
        available: (f) => f.screen === 'launcher' && !f.busy, run: () => void forgetDocument(current),
      });
    }
  }
  const searchable = screen === 'reader'
    ? selection ? [selection.document] : []
    : screen === 'launcher' ? library : [];
  const atSavedPlace = (entry: SavedDocument) => (flags: SessionFlags) =>
    (flags.screen === 'launcher' && !flags.busy)
    || (flags.screen === 'reader' && selection?.document === entry);
  let markIndex = 0;
  for (const entry of searchable) {
    for (const note of entry.notes) {
      commands.push({
        id: `note:${markIndex++}`, label: note.text, hint: `Note · ${entry.title}`,
        available: atSavedPlace(entry), run: () => openSavedLocation(entry, note.position),
      });
    }
    for (const highlight of entry.highlights ?? []) {
      commands.push({
        id: `highlight:${markIndex++}`, label: highlight.text, hint: `Highlight · ${entry.title}`,
        available: atSavedPlace(entry), run: () => openSavedLocation(entry, highlight.position),
      });
    }
  }
  return commands;
}

function paletteCommands(): AppCommand[] {
  return availableCommands(buildCommands(), sessionFlags());
}

function paletteGroupId(command: AppCommand): string {
  if (command.id.startsWith('recent:')) return 'recent';
  if (command.id.startsWith('note:') || command.id.startsWith('highlight:')) return 'notes';
  return 'actions';
}

const paletteGroups = [
  { id: 'actions', label: 'Actions', icon: 'list', limit: 10 },
  { id: 'recent', label: 'Recent', icon: 'file-text', limit: 6 },
  { id: 'notes', label: 'Notes & highlights', icon: 'notebook-pen', limit: 6 },
] as const;

function renderPalette(): void {
  const query = commandQuery.value.trim().toLowerCase();
  const matches = paletteCommands().filter((command) => !query
    || command.label.toLowerCase().includes(query) || command.hint?.toLowerCase().includes(query));
  commandResults.replaceChildren();
  let shown = 0;
  for (const group of paletteGroups) {
    const limit = !query && group.id === 'actions' ? 5 : group.limit;
    const groupMatches = matches.filter((command) => paletteGroupId(command) === group.id).slice(0, limit);
    if (!groupMatches.length) continue;
    const heading = document.createElement('li');
    heading.className = 'command-group-label';
    heading.setAttribute('role', 'presentation');
    const icon = document.createElement('i');
    icon.className = 'icon';
    icon.dataset.lucide = group.icon;
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = group.label;
    heading.append(icon, label);
    commandResults.append(heading);
    for (const command of groupMatches) {
      const row = document.createElement('li');
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'command-result';
      option.setAttribute('role', 'option');
      const label = document.createElement('span');
      label.textContent = command.label;
      option.append(label);
      if (command.hint) {
        const hint = document.createElement('kbd');
        hint.textContent = command.hint;
        option.append(hint);
      }
      option.addEventListener('click', () => {
        commandPalette.close();
        command.run();
      });
      row.append(option);
      commandResults.append(row);
      shown++;
    }
  }
  if (!shown) {
    const empty = document.createElement('li');
    empty.className = 'command-empty';
    empty.textContent = 'No matching commands.';
    commandResults.append(empty);
    return;
  }
  drawIcons();
}

function openPalette(): void {
  if (busy) return;
  commandQuery.value = '';
  renderPalette();
  commandPalette.showModal();
  commandQuery.focus();
}

commandQuery.addEventListener('input', renderPalette);
commandQuery.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const buttons = [...commandResults.querySelectorAll<HTMLButtonElement>('button')];
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = current < 0 ? (step > 0 ? 0 : buttons.length - 1) : (current + step + buttons.length) % buttons.length;
    buttons[next].focus();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const active = document.activeElement;
    const target = active instanceof HTMLButtonElement && commandResults.contains(active)
      ? active : commandResults.querySelector('button');
    target?.click();
  }
});
readerContinuousPdf.addEventListener('change', async () => {
  const previous = settings.pdfContinuous;
  const enabled = readerContinuousPdf.checked;
  readerContinuousPdf.disabled = true;
  try {
    await readerAction(async (active) => {
      if (active.kind !== 'pdf') return;
      await active.setPdfContinuous(enabled);
      if (!changeSettings({ ...settings, pdfContinuous: enabled }, readerError)) {
        readerContinuousPdf.checked = previous;
        await active.setPdfContinuous(previous);
      }
    });
  } finally {
    readerContinuousPdf.disabled = false;
    readerContinuousPdf.checked = settings.pdfContinuous;
  }
});
element<HTMLSelectElement>('line-height').addEventListener('change', (event) => {
  const lineHeight = Number((event.target as HTMLSelectElement).value);
  void readerAction(async (active) => { if (active.kind === 'epub') await active.setEpubLayout({ lineHeight }); });
});
fontSizeSelect.addEventListener('change', () => {
  void readerAction(async (active) => { if (active.kind === 'epub') await active.setEpubLayout({ fontSize: Number(fontSizeSelect.value) }); });
});
element<HTMLSelectElement>('reading-width').addEventListener('change', (event) => {
  const width = Number((event.target as HTMLSelectElement).value);
  void readerAction(async (active) => { if (active.kind === 'epub') await active.setEpubLayout({ width }); });
});
function closeReaderPanel(panel: HTMLElement, focus = false): void {
  if (!panel.hidden && panel === findPanel) {
    findLife.clear();
    reader?.clearFind();
  }
  panel.hidden = true;
  const toggle = button(panel === contentsPanel ? 'toggle-contents' : 'toggle-find');
  toggle.setAttribute('aria-expanded', 'false');
  if (focus) (toggle.closest('[inert]') ? viewport : toggle).focus();
}

function setContentsPinned(pinned: boolean): void {
  contentsPinned = pinned;
  contentsPanel.toggleAttribute('data-pinned', pinned);
  pinContents.setAttribute('aria-pressed', String(pinned));
  pinContents.textContent = pinned ? 'Unpin' : 'Pin';
}

function updateActiveContents(state: ReaderState): void {
  if (contentsPanel.hidden) return;
  let current: HTMLButtonElement | undefined;
  let currentPage = 0;
  for (const link of contentsLinks) {
    const { entry } = link;
    if (state.position.kind === 'pdf' && entry.page !== undefined) {
      if (entry.page >= currentPage && entry.page <= state.position.page) {
        currentPage = entry.page;
        current = link.button;
      }
    } else if (entry.current ? entry.current(state.position) : entry.label === state.label) {
      current = link.button;
    }
  }
  for (const link of contentsLinks) {
    if (link.button === current) link.button.setAttribute('aria-current', 'location');
    else link.button.removeAttribute('aria-current');
  }
}

async function openContents(focus = true): Promise<void> {
  if (!reader || busy) return;
  const active = reader;
  if (!contentsPinned) closeReaderPanel(findPanel);
  contentsPanel.hidden = false;
  button('toggle-contents').setAttribute('aria-expanded', 'true');
  if (focus) button('close-contents').focus();
  if (contentsLinks.length) {
    if (reading) updateActiveContents(reading);
    return;
  }
  const list = element('contents-list');
  const status = element('contents-status');
  list.replaceChildren();
  showError(status, 'Loading contents…');
  try {
    const entries = await active.contents();
    if (reader !== active || contentsPanel.hidden) return;
    showError(status, entries.length ? '' : 'No table of contents.');
    const items = document.createDocumentFragment();
    contentsLinks = entries.map((entry) => {
      const item = document.createElement('li');
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'quiet-button';
      jump.dir = 'auto';
      jump.textContent = entry.label;
      item.style.setProperty('--contents-depth', String(Math.min(6, Math.max(0, entry.depth))));
      jump.addEventListener('click', () => void readerAction(async () => {
        await entry.goTo();
        if (!contentsPinned) {
          closeReaderPanel(contentsPanel);
          viewport.focus();
        }
      }));
      item.append(jump);
      items.append(item);
      return { entry, button: jump };
    });
    list.replaceChildren(items);
    if (reading) updateActiveContents(reading);
  } catch {
    if (reader === active) showError(status, 'Could not load contents.');
  }
}

function openFind(): void {
  if (!reader || busy || !reader.find) return;
  if (!contentsPinned) closeReaderPanel(contentsPanel);
  findPanel.hidden = false;
  button('toggle-find').setAttribute('aria-expanded', 'true');
  findInput.focus();
  findInput.select();
}

button('toggle-contents').addEventListener('click', () => {
  if (contentsPanel.hidden) void openContents();
  else closeReaderPanel(contentsPanel, true);
});
pinContents.addEventListener('click', () => {
  setContentsPinned(!contentsPinned);
  if (!contentsPinned) closeReaderPanel(findPanel);
});
button('toggle-find').addEventListener('click', () => {
  if (findPanel.hidden) openFind();
  else closeReaderPanel(findPanel, true);
});
button('close-contents').addEventListener('click', () => closeReaderPanel(contentsPanel, true));
button('close-find').addEventListener('click', () => closeReaderPanel(findPanel, true));
findInput.addEventListener('input', () => {
  findLife.clear();
  reader?.clearFind();
  showError(searchResult);
});
findInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  button(event.shiftKey ? 'find-previous' : 'find-next').click();
});
findPanel.addEventListener('submit', (event) => {
  event.preventDefault();
  const direction = (event as SubmitEvent).submitter === button('find-previous') ? 'previous' : 'next';
  findDocument(findInput.value.trim(), direction);
});

const findLife = new FindLifecycle({
  query: () => findInput.value.trim(),
  hidden: () => findPanel.hidden,
  message: (text) => showError(searchResult, text),
  busy: () => readerBusy || busy,
  search: async (query, direction, onProgress) => {
    let result: FindResult | undefined;
    await readerAction(async (active) => {
      result = await active.find(query, direction, onProgress);
    });
    return result;
  },
});

function findDocument(query: string, direction: FindDirection): void {
  void findLife.run(query, direction);
}

let bookmarkFeedbackTimer: ReturnType<typeof setTimeout> | undefined;

function bookmarkFeedback(message: string): void {
  const node = element('bookmark-feedback');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(bookmarkFeedbackTimer);
  bookmarkFeedbackTimer = setTimeout(() => { node.hidden = true; }, 1600);
}

button('add-bookmark').addEventListener('click', () => {
  if (!selection || !reading || !reader || busy || readerBusy) return;
  const bookmarks = selection.document.bookmarks ??= [];
  const saved = libraryStore.update(
    () => { bookmarks.push({ position: { ...reading!.position }, label: reading!.label, createdAt: Date.now() }); syncReadingPosition(); },
    () => { bookmarks.pop(); },
  );
  if (!saved) {
    bookmarkFeedback('Could not save the bookmark.');
    return;
  }
  bookmarkFeedback('Bookmark saved');
});

for (const buttonEl of document.querySelectorAll<HTMLButtonElement>('.highlight-button')) {
  buttonEl.addEventListener('click', () => {
    const color = buttonEl.dataset.highlight as typeof highlightColors[number] | undefined;
    if (!color || !highlightColors.includes(color)) return;
    void readerAction((active) => active.highlight(color));
  });
}

const noteText = element<HTMLTextAreaElement>('note-text');
button('add-note').addEventListener('click', () => {
  if (!reading || !reader || busy || readerBusy) return;
  noteText.value = '';
  showError(element('note-save-error'));
  noteDialog.showModal();
  noteText.focus();
});
element('note-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = noteText.value.trim();
  if (!selection || !reading || !text) return;
  const notes = selection.document.notes;
  const saved = libraryStore.update(
    () => { notes.push({ text, position: { ...reading!.position }, label: reading!.label }); syncReadingPosition(); },
    () => { notes.pop(); },
  );
  if (!saved) {
    showError(element('note-save-error'), 'Could not save your note. Your draft is still here.');
    return;
  }
  showError(readerError);
  closeDialogAnimated(noteDialog);
});
button('cancel-note').addEventListener('click', () => closeDialogAnimated(noteDialog));
button('review-notes').addEventListener('click', () => showNotes());
button('launcher-review-notes').addEventListener('click', () => showNotes());
button('break-review-notes').addEventListener('click', () => showNotes());
button('continue-review-notes').addEventListener('click', () => showNotes(lastDocument));
button('close-notes').addEventListener('click', () => closeDialogAnimated(notesDialog));
button('export-notes').addEventListener('click', exportNotes);

const notificationsDescription = element('notifications-description');
const osSettingsButton = button('open-os-settings');
notificationsDescription.textContent = notificationCopy();
element('launcher-notifications').textContent = notificationCopy();
osSettingsButton.hidden = os !== 'windows';
button('launcher-os-settings').hidden = os !== 'windows';
element('windows-focus-setting').hidden = os !== 'windows';
for (const select of [dayAccent, nightAccent]) {
  for (const input of themeInputs) {
    const card = input.closest('.theme-card');
    const option = document.createElement('option');
    option.value = input.value;
    option.textContent = card?.querySelector('.theme-card-name')?.textContent ?? input.value;
    select.append(option);
  }
}
applySettings(settings, controls);
bindSettingsControls(controls, (patch) => changeSettings({ ...settings, ...patch }));
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (settings.autoTheme || settings.theme === 'system') applySettings(settings, controls);
});

function downloadJson(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

button('export-library').addEventListener('click', () => {
  downloadJson('openstudy-library.json', backupPayload(library, settings, history));
  element('library-backup-status').textContent = 'Export saved.';
});

function applyBackup(parsed: unknown, verb = 'Imported'): string {
  const report = mergeBackup({ library, history }, parseBackup(parsed));
  libraryStore.setAll(report.library);
  if (!libraryStore.flush()) throw new Error('Could not save the imported library.');
  history = report.history;
  saveHistory(history);

  if (report.settings) {
    settings = report.settings;
    try { saveSettings(settings); } catch (error) { console.error(error); }
    applySettings(settings, controls);
  }

  renderLibrary();
  return `${verb} ${report.added} document${report.added === 1 ? '' : 's'}.${report.warning ? ` ${report.warning}` : ''}`;
}

const importFile = element<HTMLInputElement>('import-library-file');
button('import-library').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const file = importFile.files?.item(0);
  if (!file) return;
  const status = element('library-backup-status');
  try {
    status.textContent = applyBackup(parseBackupText(await file.text()));
  } catch {
    status.textContent = 'That file could not be read as a library export.';
  }
  importFile.value = '';
});

button('restore-backup').addEventListener('click', async () => {
  const status = element('library-backup-status');
  try {
    const json = await desktop.readBackup();
    if (!json) {
      status.textContent = 'No automatic backup yet.';
      return;
    }
    status.textContent = applyBackup(parseBackupText(json), 'Restored');
    void writeBackupNow();
  } catch {
    status.textContent = 'That backup could not be restored.';
  }
});

let availableUpdate: UpdateInfo | undefined;

async function checkForUpdate(manual = false): Promise<void> {
  const status = element('update-status');
  if (os === 'browser') {
    if (manual) status.textContent = 'Update checks run in the desktop app.';
    return;
  }
  const action = button('check-update');
  if (manual) {
    action.disabled = true;
    status.textContent = 'Checking GitHub for a new release…';
  }
  try {
    const info = await desktop.checkUpdate();
    availableUpdate = info ?? undefined;
    updateNotice.hidden = !info;
    if (info) {
      status.textContent = `Version ${info.latest} is available (you have ${info.current}).`;
      updateAction.textContent = `Update to ${info.latest}`;
    } else if (manual) {
      status.textContent = 'OpenStudy is up to date.';
    }
  } catch {
    if (manual) status.textContent = 'Could not reach GitHub. Try again later.';
  } finally {
    if (manual) action.disabled = false;
  }
}

button('check-update').addEventListener('click', () => void checkForUpdate(true));
updateAction.addEventListener('click', () => {
  if (!availableUpdate) return;
  void desktop.openReleasePage(availableUpdate.url).catch(() => showError(launcherError, 'Could not open the release page.'));
});

async function writeBackupNow(): Promise<void> {
  if (os === 'browser' || !canSave) return;
  const status = element('auto-backup-status');
  try {
    await desktop.writeBackup(JSON.stringify(backupPayload(library, settings, history)));
    status.textContent = `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
  } catch (error) {
    console.error(error);
    status.textContent = 'Backup failed.';
  }
}
sidebarToggle.addEventListener('click', () => {
  const errorNode = screen === 'settings' ? settingsError : screen === 'break' ? breakError : launcherError;
  changeSettings({ ...settings, sidebarCollapsed: !settings.sidebarCollapsed }, errorNode);
});
button('open-settings').addEventListener('click', () => {
  if (!canOpenSettings(sessionFlags())) return;
  settingsReturn = settingsReturnFor(screen);
  setScreen('settings');
  element('settings-heading').focus();
});
button('close-settings').addEventListener('click', returnFromSettings);
button('nav-progress').addEventListener('click', () => {
  if (!canOpenProgress(sessionFlags())) return;
  progressReturn = progressReturnFor(sessionFlags());
  setScreen('progress');
  element('progress-heading').focus();
});
button('progress-back').addEventListener('click', () => {
  setScreen(progressReturn);
  element(progressReturn === 'break' ? 'resume-session' : 'workspace-title').focus();
});
button('dismiss-summary').addEventListener('click', () => { element('session-summary').hidden = true; });
button('nav-library').addEventListener('click', () => {
  if (!canGoLibrary(sessionFlags())) return;
  const target = libraryTarget(sessionFlags());
  setScreen(target);
  element(target === 'break' ? 'resume-session' : 'workspace-title').focus();
});
for (const [trigger, errorNode] of [[osSettingsButton, settingsError], [button('launcher-os-settings'), launcherError]] as const) {
  trigger.addEventListener('click', async () => {
    showError(errorNode);
    try {
      await desktop.openNotificationSettings();
    } catch {
      showError(errorNode, 'Could not open Windows Settings. Open it manually to change notifications.');
    }
  });
}

for (const command of windowCommands) {
  command.addEventListener('click', () => {
    appMenu.close();
    windowMenuToggle.focus();
    if (command.dataset.command === 'shortcuts') showShortcuts();
    else {
      const registered = commandById(buildCommands(), command.dataset.command!);
      if (registered && !registered.available(sessionFlags())) return;
      button(command.dataset.command!).click();
    }
  });
}

const windowControls = element('window-controls');
if (os !== 'browser') {
  windowControls.hidden = false;
  const maximize = button('window-maximize');
  let resizeFrame = 0;
  async function syncMaximizeButton(): Promise<void> {
    if (screen === 'reader') return;
    const maximized = await desktop.isWindowMaximized();
    maximize.setAttribute('aria-label', maximized ? 'Restore window' : 'Maximize window');
    maximize.title = maximized ? 'Restore' : 'Maximize';
    element('window-maximize-icon').hidden = maximized;
    element('window-restore-icon').hidden = !maximized;
  }
  const runWindow = (action: () => Promise<void>) => void action().catch((error) => {
    console.error(error);
    showInteractionError('The window command could not be completed.');
  });
  const maximizeOrRestore = async () => {
    await desktop.toggleMaximizeWindow();
    await syncMaximizeButton();
  };
  element('window-bar').addEventListener('mousedown', (event) => {
    if (event.button !== 0 || !(event.target instanceof Element)
      || event.target.closest('button, #window-menu') || !event.target.closest('[data-window-drag]')) return;
    runWindow(event.detail === 2 ? maximizeOrRestore : () => desktop.startDragging());
  });
  button('window-minimize').addEventListener('click', () => runWindow(() => desktop.minimizeWindow()));
  maximize.addEventListener('click', () => runWindow(maximizeOrRestore));
  button('window-close').addEventListener('click', () => {
    stopReadingClock();
    persist();
    runWindow(() => desktop.closeWindow());
  });
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => void syncMaximizeButton().catch(console.error));
  });
  void syncMaximizeButton().catch(console.error);
}

function showInteractionError(message: string): void {
  const dialog = document.querySelector('dialog[open]');
  if (!dialog) {
    showError(screen === 'reader' ? readerError : screen === 'settings' ? settingsError
      : screen === 'break' ? breakError : launcherError, message);
    return;
  }
  let status = dialog.querySelector<HTMLElement>('[data-command-error]');
  if (!status) {
    status = document.createElement('p');
    status.className = 'form-error';
    status.setAttribute('data-command-error', '');
    status.setAttribute('role', 'alert');
    dialog.append(status);
    dialog.addEventListener('close', () => status?.remove(), { once: true });
  }
  showError(status, message);
}

function contextCommands({ source, target }: ContextTarget): ContextCommand[] {
  const commands: ContextCommand[] = [];
  const field = target?.closest<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="search"], input[type="text"], input[type="url"]');
  const fieldValue = field?.value;
  const start = field?.selectionStart ?? 0;
  const end = field?.selectionEnd ?? start;
  const selected = fieldValue !== undefined ? fieldValue.slice(start, end) : source.getSelection()?.toString() ?? '';
  const withClipboard = (work: () => Promise<void>) => void work().catch(() => showInteractionError('Clipboard access is unavailable.'));
  if (selected) commands.push({ label: 'Copy', run: () => withClipboard(() => copyText(selected)) });
  if (field && !field.disabled && !field.readOnly) {
    function replaceSelection(text: string): void {
      if (!field?.isConnected || field.value !== fieldValue) return;
      const room = field.maxLength < 0 ? text.length : Math.max(0, field.maxLength - field.value.length + end - start);
      field.setRangeText(text.slice(0, room), start, end, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.focus();
    }
    if (selected) commands.push({ label: 'Cut', run: () => withClipboard(async () => {
      await copyText(selected);
      replaceSelection('');
    }) });
    if (navigator.clipboard?.readText) commands.push({ label: 'Paste', run: () => withClipboard(async () => {
      replaceSelection(await navigator.clipboard.readText());
    }) });
    return commands;
  }
  if (document.querySelector('dialog[open]')) return commands;

  const recentRow = target?.closest<HTMLElement>('.recent-item[data-path]');
  const recentEntry = recentRow ? library.find((entry) => entry.path === recentRow.dataset.path) : undefined;
  if (recentEntry && !busy && !activeSession()) {
    commands.push({ label: 'Forget document', run: () => void forgetDocument(recentEntry) });
  }

  const targets = screen === 'reader'
    ? ['previous-page', 'next-page', 'toggle-contents', 'toggle-find', 'reader-options', 'add-note', 'review-notes', 'take-break']
    : screen === 'break' ? ['resume-session', 'break-review-notes', 'end-from-break']
    : ['choose-file', 'open-link', 'nav-library', 'open-settings'];
  const registry = buildCommands();
  const flags = sessionFlags();
  for (const id of targets) {
    const registered = commandById(registry, id);
    if (registered && !registered.available(flags)) continue;
    const action = button(id);
    if (action.disabled || action.hidden || (screen === 'settings' && id === 'open-settings')) continue;
    const label = action.getAttribute('aria-label') || action.textContent?.trim();
    if (label) commands.push({ label, run: () => action.click() });
  }
  return commands;
}

bindContextMenu(element('context-menu'), contextCommands);
document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openPalette();
    return;
  }
  if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey
    && !(event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) {
    event.preventDefault();
    showShortcuts();
    return;
  }
  if (screen === 'reader' && event.key.toLowerCase() === 'f' && (event.ctrlKey || event.metaKey) && !event.altKey) {
    event.preventDefault();
    openFind();
    return;
  }
  if (event.key === 'Escape') {
    const panel = [findPanel, contentsPanel].find((candidate) => !candidate.hidden);
    if (panel) {
      event.preventDefault();
      closeReaderPanel(panel, true);
      return;
    }
    if (onlineRequest) {
      event.preventDefault();
      onlineRequest.abort();
      return;
    }
    for (const [menu, toggle] of [[appMenu, windowMenuToggle], [openSourceMenu, openSourceToggle], [sessionMenu, sessionToggle], [notesMenu, button('notes-toggle')], [musicMenu, button('music-toggle')], [readerToolbar, toolbarToggle]] as const) {
      if (!menu.isPinned()) continue;
      event.preventDefault();
      menu.close();
      toggle.focus();
      return;
    }
  }
  if (event.key === 'Escape' && screen === 'reader') {
    event.preventDefault();
    void takeBreak();
  }
  if (screen === 'reader' && !event.ctrlKey && !event.metaKey && !event.altKey
    && !(event.target instanceof Element && event.target.closest('button, input, textarea, select, [role="menu"]'))) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      runCommand(buildCommands(), sessionFlags(), event.key === 'ArrowLeft' ? 'previous-page' : 'next-page');
    }
  }
  if (event.key === 'Escape' && screen === 'settings') {
    event.preventDefault();
    returnFromSettings();
  }
  if (event.key === 'Escape' && screen === 'progress') {
    event.preventDefault();
    setScreen(progressReturn);
  }
  if (event.key.toLowerCase() === 'o' && (event.ctrlKey || event.metaKey) && screen === 'launcher') {
    event.preventDefault();
    runCommand(buildCommands(), sessionFlags(), 'choose-file');
  }
});
window.addEventListener('pagehide', () => { stopReadingClock(); persist(); });
if (os === 'browser') {
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) void takeBreak();
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'reader') accrueReading();
    readingMark = undefined;
    persist();
  } else if (screen === 'reader' && reading) {
    readingMark = performance.now();
  }
});

let dragDepth = 0;
function dragHasFiles(event: DragEvent): boolean {
  return !!event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files') && !busy && screen === 'launcher';
}
window.addEventListener('dragenter', (event) => {
  if (!dragHasFiles(event)) return;
  event.preventDefault();
  dragDepth++;
  element('drop-overlay').hidden = false;
});
window.addEventListener('dragover', (event) => {
  if (!dragHasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer!.dropEffect = 'copy';
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) element('drop-overlay').hidden = true;
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  element('drop-overlay').hidden = true;
  const file = event.dataTransfer?.files.item(0);
  if (!file || busy || screen !== 'launcher') return;
  void selectDocument(async () => {
    const name = file.name;
    const extension = name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'epub', 'md', 'markdown'].includes(extension ?? '')) throw new Error('Choose a PDF, EPUB, or Markdown file.');
    const nativePath = (file as File & { path?: string }).path;
    const path = nativePath ?? `preview:${name}:${file.lastModified}:${file.size}`;
    if (!nativePath) await desktop.cacheDocument(path, file);
    const bytes = nativePath ? await desktop.readDocument(path) : await file.arrayBuffer();
    return { name, path, bytes };
  }, (error) => showError(launcherError, documentError(error, 'Choose a PDF, EPUB, or Markdown file.')));
});
setInterval(updateClock, 250);
setInterval(updateBreakClock, 1000);
setInterval(() => void checkBattery(), 30_000);
setInterval(() => {
  if (screen !== 'reader' || document.hidden || !reading) return;
  accrueReading();
}, 15_000);

setScreen('launcher');
try {
  libraryStore.setAll(loadLibrary());
  renderLibrary();
  const libraryWarning = takeLibraryWarning();
  if (libraryWarning) showError(launcherError, libraryWarning);
} catch (error) {
  console.error(error);
  try {
    recoverLibrary();
    showError(launcherError, 'OpenStudy recovered from damaged reading history. A backup was kept under openstudy.library.v1.damaged.');
  } catch (repairError) {
    console.error(repairError);
    canSave = false;
    showError(launcherError, 'OpenStudy could not load your reading history.');
  }
}
setBusy(false);

async function startBackgroundTasks(): Promise<void> {
  if (os === 'browser') {
    element('auto-backup-row').hidden = true;
    return;
  }
  const status = element('auto-backup-status');
  try {
    status.textContent = (await desktop.readBackup()) ? 'Ready to restore.' : 'No backup yet.';
  } catch {
    status.textContent = '';
  }
  void writeBackupNow();
  setInterval(() => void writeBackupNow(), 3 * 60_000);
  void checkForUpdate();
}
void startBackgroundTasks();
