import { currentThreadKey } from '@/state/actions';
import { getState, setState } from '@/state/store';
import type { ConversationReference } from '@/lib/types';

export interface Draft {
  text: string;
  files: string[];
  staged: string[];
  /** Long pastes, shown as cards and sent inside <pasted_text> blocks. */
  pastes?: string[];
  /** The chosen output type, kept with this chat's draft so it never leaks into another chat. */
  make?: string;
  /** Pasted pictures (base64), sent to the agent as images. */
  images?: { data: string; mimeType: string }[];
}

export const emptyDraft: Draft = { text: '', files: [], staged: [] };

export function readDraft(key: string): Draft {
  try {
    const value = localStorage.getItem('cw_draft:' + key);
    return value ? JSON.parse(value) as Draft : emptyDraft;
  } catch {
    return emptyDraft;
  }
}

export function writeDraft(key: string, draft: Draft) {
  try {
    if (!draft.text && !draft.files.length && !draft.staged.length && !draft.pastes?.length && !draft.make && !draft.images?.length) localStorage.removeItem('cw_draft:' + key);
    else localStorage.setItem('cw_draft:' + key, JSON.stringify(draft));
  } catch { /* Keep the active draft available during this session. */ }
  window.dispatchEvent(new CustomEvent('cw-draft', { detail: { key, draft } }));
}

export interface PendingDraftReplace {
  key: string;
  text: string;
  staged: string[];
  references: ConversationReference[];
}

export function applyPromptReuse({ key, text, staged, references }: PendingDraftReplace) {
  setState(state => ({ references: { ...state.references, [key]: references } }));
  writeDraft(key, { text, files: [], staged });
  document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus();
}

export function reusePrompt(text: string, staged: string[], references: ConversationReference[]) {
  const key = currentThreadKey();
  const draft = readDraft(key);
  if (draft.text || draft.files.length || draft.staged.length || getState().references[key]?.length) {
    window.dispatchEvent(new CustomEvent<PendingDraftReplace>('cw-confirm-draft', {
      detail: { key, text, staged, references },
    }));
    return;
  }
  applyPromptReuse({ key, text, staged, references });
}
