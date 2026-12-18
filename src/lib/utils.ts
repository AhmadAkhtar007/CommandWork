import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { friendlyError } from './errors';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function basename(value: string) {
  return value.split(/[\\/]/).filter(Boolean).pop() ?? value;
}

/** Compact age for lists: now, 5m, 3h, 2d, 3w, 4mo, 1y. Each unit takes over once the next boundary is crossed. */
export function relativeAge(updatedAt?: number, now = Date.now()) {
  if (!updatedAt) return '';
  const mins = Math.floor(Math.max(0, now - updatedAt) / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return mins + 'm';
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + 'h';
  const days = Math.floor(hours / 24);
  if (days < 7) return days + 'd';
  if (days < 30) return Math.floor(days / 7) + 'w';
  // Days 360-364 are 12 thirty-day months but not yet a year: cap at 11mo instead of printing 0y.
  if (days < 365) return Math.min(11, Math.floor(days / 30)) + 'mo';
  return Math.floor(days / 365) + 'y';
}

export function errorMessage(error: unknown) {
  return friendlyError(error);
}

/** The one title rule, shared by the sidebar, top bar and search: a rename wins, then the live title, then the saved one, then the first prompt. */
export function chatTitle(saved?: { title?: string; customTitle?: boolean }, liveTitle?: string, firstPrompt?: string) {
  if (saved?.customTitle && saved.title) return saved.title;
  return displayThreadTitle(liveTitle ?? saved?.title, firstPrompt);
}

export function displayThreadTitle(title?: string, firstPrompt?: string) {
  if (title?.startsWith('[CommandWork')) return 'Previous research task';
  const prompt = firstPrompt?.trim().replace(/\s+/g, ' ');
  const named = title?.trim();
  // A title that is just the prompt cut short by the engine reads as a typo; clip the prompt properly instead.
  const clipped = Boolean(named && prompt && prompt.length > named.length && prompt.startsWith(named));
  if (named && !clipped && !/^(untitled session|new chat|no repo loaded)$/i.test(named)) return named;
  if (prompt) return prompt.length > 56 ? prompt.slice(0, 56).replace(/\s+\S*$/, '') + '…' : prompt;
  return /^no repo loaded$/i.test(title?.trim() ?? '') ? 'General chat' : 'New Chat';
}
