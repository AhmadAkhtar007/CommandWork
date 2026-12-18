import { Globe, Plus, X } from 'lucide-react';
import { useRef, useState, useEffect } from 'react';
import type { BrowserState } from '@/lib/bridge';
import { PAGE, TAB_META, kindOf, type TabType } from './panel-layout';

/** The panel's tab strip: start screens, Files, Changes, Side question and browser pages, in one draggable row. */
export function TabStrip({ tabIds, activeId, pages, agentTabId, fileName, changeCount, running, onActivate, onClose, onMove, onNew }: {
  tabIds: string[]; activeId: string; pages?: BrowserState['tabs']; agentTabId?: string; fileName: string; changeCount: number; running: boolean;
  onActivate: (id: string) => void; onClose: (id: string) => void; onMove: (id: string, before: string) => void; onNew: () => void;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement | null>(null);
  // The tab being shown is always scrolled into view.
  useEffect(() => {
    strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, tabIds.length]);
  return (<>
  <div
    ref={strip}
    aria-label="Panel tabs"
    role="tablist"
    className="flex min-w-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto [-webkit-app-region:no-drag]"
    onWheel={e => { if (strip.current && !e.shiftKey) strip.current.scrollLeft += e.deltaY; }}
  >
    {tabIds.map(id => {
      const page = id.startsWith(PAGE) ? pages?.find(item => PAGE + item.id === id) : undefined;
      const meta = id.startsWith(PAGE) ? null : TAB_META[kindOf(id) as Exclude<TabType, 'browser'>];
      const Icon = meta?.icon ?? Globe;
      const isAgent = Boolean(page && page.id === agentTabId);
      const label = page ? (page.url && page.url !== 'about:blank' ? page.title : 'New page')
        : id === 'files' && fileName ? fileName : meta?.label;
      const isActive = id === activeId;
      return (
        <div
          key={id}
          role="tab"
          aria-selected={isActive}
          draggable
          onDragStart={() => setDragged(id)}
          onDragEnd={() => setDragged(null)}
          onDragOver={e => { if (dragged && dragged !== id) e.preventDefault(); }}
          onDrop={() => { if (dragged) onMove(dragged, id); setDragged(null); }}
          onMouseDown={e => { if (e.button === 1) { e.preventDefault(); if (!isAgent) onClose(id); } }}
          className={`group/tab flex h-7 min-w-24 max-w-44 shrink items-center gap-1.5 rounded-lg border pl-2 pr-1 text-xs transition-colors ${
            isActive ? 'border-white/[0.12] bg-white/[0.08] text-text' : 'border-transparent text-mutedtext hover:bg-white/[0.04] hover:text-text'
          } ${dragged === id ? 'opacity-40' : ''}`}
        >
          <button type="button" title={label} className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onActivate(id)}>
            <Icon className="size-3 shrink-0 text-mutedtext" />
            {isAgent && <span className="shrink-0 font-medium text-accent">Agent</span>}
            <span className="truncate">{label}</span>
            {id === 'changes' && changeCount > 0 && <span className="shrink-0 font-mono text-[10px] text-faint">{changeCount}</span>}
          </button>
          <button
            type="button"
            aria-label={`Close ${label}`}
            title={isAgent && running ? 'The agent is using this page' : 'Close tab'}
            disabled={isAgent && running}
            className={`shrink-0 rounded p-0.5 text-faint transition-colors hover:bg-white/[0.08] hover:text-text disabled:opacity-25 ${isActive ? '' : 'opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100'}`}
            onClick={() => onClose(id)}
          >
            <X className="size-3" />
          </button>
        </div>
      );
    })}
  </div>
  <button
    type="button"
    aria-label="New tab"
    title="New tab"
    className="flex size-7 shrink-0 items-center justify-center rounded-lg text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
    onClick={onNew}
  >
    <Plus className="size-3.5" />
  </button>
  </>);
}
