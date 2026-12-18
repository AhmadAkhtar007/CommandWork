import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isNative, request } from '@/lib/bridge';
import { cn } from '@/lib/utils';
import { Card } from './parts';
import { iconButton, type Fail } from './helpers';
import type { WorkspaceProject } from '@/lib/types';

/** Facts the assistant keeps across chats. */
type MemoryItem = { topic: string; summary: string; detail: string };
type MemoryLists = { global: MemoryItem[]; project: MemoryItem[] };

function MemoryList({ items, empty, onSave, onForget }: {
  items: MemoryItem[]; empty: string;
  onSave: (topic: string, summary: string, detail?: string) => void; onForget: (topic: string) => void;
}) {
  const [open, setOpen] = useState('');
  const [adding, setAdding] = useState('');
  // A topic slug from the first words, e.g. "Invoices go out on the 1st" becomes invoices-go-out.
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 3).join('-') || 'note';
  function add() {
    const summary = adding.trim();
    if (!summary) return;
    let topic = slug(summary);
    for (let n = 2; items.some(item => item.topic === topic); n++) topic = slug(summary) + '-' + n;
    onSave(topic.slice(0, 48), summary);
    setAdding('');
  }
  return (
    <>
      {!items.length && <p className="pt-4 text-xs text-mutedtext">{empty}</p>}
      {items.map(item => (
        <div key={item.topic} className="border-b border-border py-3 last:border-b-0">
          <div className="flex items-center gap-2">
            <input aria-label={`Memory: ${item.topic}`} defaultValue={item.summary} maxLength={200}
              className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-[13px] text-text outline-none focus:bg-white/[0.05]"
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              onBlur={event => { const next = event.target.value.trim(); if (next && next !== item.summary) onSave(item.topic, next); }} />
            <button type="button" className={iconButton} aria-label={open === item.topic ? 'Hide notes' : 'Notes'} title="Notes"
              onClick={() => setOpen(open === item.topic ? '' : item.topic)}>
              <ChevronDown className={cn('size-3.5 transition-transform', open === item.topic && 'rotate-180')} />
            </button>
            <button type="button" className={iconButton} aria-label={`Forget ${item.topic}`} title="Forget" onClick={() => onForget(item.topic)}>
              <Trash2 className="size-3.5" />
            </button>
          </div>
          {open === item.topic && (
            <textarea aria-label={`Notes for ${item.topic}`} defaultValue={item.detail} rows={4} maxLength={8000}
              placeholder="Longer notes, read only when a task needs them."
              className="mt-2 w-full resize-y rounded-lg border border-white/10 bg-black/20 px-2.5 py-2 text-xs leading-relaxed text-text outline-none placeholder:text-faint focus:border-accent"
              onBlur={event => { if (event.target.value.trim() !== item.detail) onSave(item.topic, item.summary, event.target.value.trim()); }} />
          )}
        </div>
      ))}
      <div className="flex items-center gap-2 py-3">
        <input aria-label="Add to memory" placeholder="Add something to remember…" value={adding} maxLength={200}
          onChange={event => setAdding(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') add(); }}
          className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-[13px] text-text outline-none placeholder:text-faint focus:bg-white/[0.05]" />
        <button type="button" className={iconButton} aria-label="Add" title="Add" disabled={!adding.trim()} onClick={add}>
          <Plus className="size-3.5" />
        </button>
      </div>
    </>
  );
}

/** Monochrome stacked bars: one shade of white per group, the biggest group brightest. */

export function MemorySection({ project: memoryProject, fail }: { project?: WorkspaceProject; fail: Fail }) {
  const [memory, setMemory] = useState<MemoryLists>();
  useEffect(() => {
    if (isNative) void request<MemoryLists>('memory:list', { projectId: memoryProject?.id }).then(setMemory, () => {});
  }, [memoryProject?.id]);
  async function changeMemory(action: 'memory:save' | 'memory:forget', scope: 'global' | 'project', topic: string, summary?: string, detail?: string) {
    try { setMemory(await request<MemoryLists>(action, { scope, topic, summary, detail, projectId: memoryProject?.id })); }
    catch (reason) { fail(reason, 'Memory could not be changed.'); }
  }
  return (<>
      {!isNative ? <p className="text-xs text-mutedtext">Available in the desktop app.</p> : memory && (<>
        <p className="px-1 text-xs leading-relaxed text-mutedtext">
          Facts the assistant keeps across chats: you, your clients, your business and decisions. One line per topic goes into every chat; longer notes and past chats are looked up only when needed. Tell it "remember…" or "forget…" in any chat.
        </p>
        <Card title="About you and your work">
          <MemoryList items={memory.global} empty="Nothing yet. It fills in as you work."
            onSave={(topic, summary, detail) => void changeMemory('memory:save', 'global', topic, summary, detail)}
            onForget={topic => void changeMemory('memory:forget', 'global', topic)} />
        </Card>
        {memoryProject && memoryProject.id !== 'chats' && (
          <Card title={`Only in ${memoryProject.name}`}>
            <MemoryList items={memory.project} empty="Nothing for this project yet."
              onSave={(topic, summary, detail) => void changeMemory('memory:save', 'project', topic, summary, detail)}
              onForget={topic => void changeMemory('memory:forget', 'project', topic)} />
          </Card>
        )}
      </>)}
    </>);
}
