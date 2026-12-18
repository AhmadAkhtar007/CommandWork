// The panel's tab model and small file helpers, shared by Workspace and its start screen.
import { BookOpen, FileCode, FileSpreadsheet, FileText, Folder, GitCompareArrows, LayoutGrid, MessageSquareDashed, Presentation } from 'lucide-react';

export type Entry = { name: string; path: string; directory: boolean };
export type TabType = 'home' | 'files' | 'changes' | 'sidechat' | 'browser';
/** One strip for everything: any number of start screens ('home…') and browser pages ('page:<id>'), one each of 'files', 'changes', 'sidechat'. */
export type TabLayout = { order: string[]; active: string };
export const PAGE = 'page:';
export const kindOf = (id: string): TabType => (id.startsWith(PAGE) ? 'browser' : id.startsWith('home') ? 'home' : id as TabType);
export const HOME_LAYOUT: TabLayout = { order: ['home'], active: 'home' };
export const layoutKey = (thread: string) => 'cw_panel_tabs:' + thread;
export function readLayout(thread: string): TabLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(layoutKey(thread)) ?? 'null') as TabLayout | null;
    return saved && Array.isArray(saved.order) && typeof saved.active === 'string' ? saved : HOME_LAYOUT;
  } catch {
    return HOME_LAYOUT;
  }
}

export function getFileCategory(filename: string) {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'docx') return { label: 'Document', icon: FileText };
  if (ext === 'xlsx' || ext === 'csv') return { label: 'Spreadsheet', icon: FileSpreadsheet };
  if (ext === 'pptx') return { label: 'Slides', icon: Presentation };
  if (ext === 'pdf') return { label: 'PDF', icon: FileText };
  if (ext === 'md') return { label: 'Markdown', icon: BookOpen };
  return { label: 'File', icon: FileCode };
}

export const TAB_META: Record<Exclude<TabType, 'browser'>, { label: string; icon: typeof Folder }> = {
  home: { label: 'New tab', icon: LayoutGrid },
  files: { label: 'Files', icon: Folder },
  changes: { label: 'Changes', icon: GitCompareArrows },
  sidechat: { label: 'Side question', icon: MessageSquareDashed },
};

/** "Make something new": each fills the composer with the start of a request, like the home screen's starters. */
