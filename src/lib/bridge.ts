import type { EventMessage } from './types';

export interface BrowserState {
  targetId: string;
  url: string;
  loading: boolean;
  error: string;
  tabs: { id: string; title: string; url: string }[];
  agentTabId: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
  handoff?: boolean;
}

type DictationEvent = { type: 'ready' | 'end' } | { type: 'result'; segments: string[] } | { type: 'error'; code: string };

interface NativeBridge {
  browser(payload: unknown): Promise<unknown>;
  onBrowser(receive: (state: BrowserState) => void): () => void;
  files(payload: unknown): Promise<unknown>;
  request(action: string, payload?: unknown): Promise<unknown>;
  onEvent(receive: (event: EventMessage) => void): void;
  dictation(action: 'available' | 'start' | 'stop', language?: string): Promise<boolean | void>;
  onDictation(receive: (event: DictationEvent) => void): () => void;
  chooseAttachments(): Promise<string[]>;
  attachmentPath(file: File): string;
  stageAttachments(paths: string[], cwd: string): Promise<string[]>;
  pickFolder?(): Promise<string | null>;
  setPowerSave?(active: boolean): Promise<void>;
}

declare global {
  interface Window {
    commandwork?: NativeBridge;
  }
}

const native = window.commandwork;
const token = import.meta.env.VITE_CW_TOKEN as string | undefined;

export const isNative = Boolean(native);

export async function request<T = unknown>(action: string, payload: unknown = {}): Promise<T> {
  if (native) return (await native.request(action, payload)) as T;
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CommandWork-Token': token ?? '',
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error ?? 'CommandWork request failed.');
  return result as T;
}

export function onEvent(receive: (event: EventMessage) => void) {
  if (native) {
    native.onEvent(receive);
    return () => {};
  }
  const source = new EventSource('/api/events?token=' + encodeURIComponent(token ?? ''));
  source.onmessage = (event) => {
    try {
      receive(JSON.parse(event.data) as EventMessage);
    } catch {
      // ignore malformed frames
    }
  };
  return () => source.close();
}

export async function pickFolder(): Promise<string | null> {
  if (native?.pickFolder) return native.pickFolder();
  return null;
}

export async function setPowerSave(active: boolean): Promise<void> {
  if (native?.setPowerSave) await native.setPowerSave(active).catch(() => {});
}
