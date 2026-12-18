const outputPreviewKey = 'cw_auto_open_outputs';
const sendWithEnterKey = 'cw_send_with_enter';
const keepAwakeKey = 'cw_keep_awake';
const textSizeKey = 'cw_text_size';
const dictationLangKey = 'cw_dictation_lang';

export type ContentTextSize = 'compact' | 'default' | 'comfortable';

export function autoOpenOutputs() {
  try { return localStorage.getItem(outputPreviewKey) !== 'off'; }
  catch { return true; }
}

export function setAutoOpenOutputs(enabled: boolean) {
  try { localStorage.setItem(outputPreviewKey, enabled ? 'on' : 'off'); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
}

export function sendWithEnter() {
  try { return localStorage.getItem(sendWithEnterKey) !== 'off'; }
  catch { return true; }
}

export function setSendWithEnter(enabled: boolean) {
  try { localStorage.setItem(sendWithEnterKey, enabled ? 'on' : 'off'); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
}

export function keepAwakeWhileWorking() {
  try { return localStorage.getItem(keepAwakeKey) === 'on'; }
  catch { return false; }
}

export function setKeepAwakeWhileWorking(enabled: boolean) {
  try { localStorage.setItem(keepAwakeKey, enabled ? 'on' : 'off'); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
}

export function contentTextSize(): ContentTextSize {
  try {
    const val = localStorage.getItem(textSizeKey);
    return val === 'compact' || val === 'comfortable' ? val : 'default';
  } catch {
    return 'default';
  }
}

export function applyContentTextSize(size: ContentTextSize = contentTextSize()) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.textSize = size;
}

export function setContentTextSize(size: ContentTextSize) {
  try { localStorage.setItem(textSizeKey, size); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
  applyContentTextSize(size);
}

export function dictationLanguage(): string {
  try { return localStorage.getItem(dictationLangKey) || navigator.language || 'en-US'; }
  catch { return 'en-US'; }
}

export function setDictationLanguage(lang: string) {
  try { localStorage.setItem(dictationLangKey, lang); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
}

export function clearLocalCache(): number {
  let removed = 0;
  try {
    const prefixes = ['cw_draft:', 'cw_transcript:', 'cw_outputs:', 'cw_active:'];
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && prefixes.some(p => k.startsWith(p))) keys.push(k);
    }
    for (const k of keys) {
      localStorage.removeItem(k);
      removed++;
    }
  } catch { /* ignore */ }
  return removed;
}

/** Model, effort and mode a new chat starts with. Unset fields follow the last chat. */
export type NewChatDefaults = { model?: string; effort?: string; mode?: string };
const newChatDefaultsKey = 'cw_new_chat_defaults';

export function newChatDefaults(): NewChatDefaults {
  try { return JSON.parse(localStorage.getItem(newChatDefaultsKey) ?? '{}') ?? {}; }
  catch { return {}; }
}

export function setNewChatDefaults(defaults: NewChatDefaults) {
  try { localStorage.setItem(newChatDefaultsKey, JSON.stringify(defaults)); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
}

function flag(key: string, fallback: boolean) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : value === 'on'; }
  catch { return fallback; }
}
function setFlag(key: string, enabled: boolean) {
  try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* Storage full or unavailable: the choice applies now but is not saved. */ }
}

/** After each reply, the message box suggests the likely next message (a small model call). */
export const suggestNext = () => flag('cw_suggest_next', true);
export const setSuggestNext = (enabled: boolean) => setFlag('cw_suggest_next', enabled);

export type NotifyEvent = 'done' | 'approval' | 'failed';
export const notifyOn = (event: NotifyEvent) => flag('cw_notify_' + event, true);
export const setNotifyOn = (event: NotifyEvent, enabled: boolean) => setFlag('cw_notify_' + event, enabled);

/** Shows a Windows notification, only while CommandWork is in the background. */
export function notify(event: NotifyEvent, title: string, body: string) {
  if (!notifyOn(event) || typeof Notification === 'undefined' || document.hasFocus()) return;
  try { new Notification(title, { body, silent: event === 'done' }); } catch { /* Notifications unavailable. */ }
}

/** What the app opens on start: a new chat, or the chat that was open last. */
export type StartupChat = 'new' | 'last';
export function startupChat(): StartupChat {
  try { return localStorage.getItem('cw_startup') === 'last' ? 'last' : 'new'; } catch { return 'new'; }
}
export function setStartupChat(value: StartupChat) {
  try { localStorage.setItem('cw_startup', value); } catch { /* Storage full or unavailable. */ }
}
type LastChat = { projectPath: string; sessionId: string; title: string };
export function lastChat(): LastChat | null {
  try { return JSON.parse(localStorage.getItem('cw_last_chat') ?? 'null'); } catch { return null; }
}
export function rememberLastChat(chat: LastChat) {
  try { localStorage.setItem('cw_last_chat', JSON.stringify(chat)); } catch { /* Storage full or unavailable. */ }
}
