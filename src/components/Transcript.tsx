import type { AppState } from '@/lib/types';
import { chatFiles } from '@/lib/chat-files';
import { currentThreadKey, reconnectThread, send } from '@/state/actions';
import { reusePrompt } from '@/lib/chat-draft';
import { pickGreeting, withName, type Greeting } from '@/lib/greeting';
import { AlertCircle, ArrowDown, Check, CheckCircle2, ChevronRight, Copy, Download, ExternalLink, File as FileIcon, FileImage, FileSpreadsheet, FileText, FolderOpen, MoreHorizontal, Pencil } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Item, TaskArtifact, TurnUsage } from '@/lib/types';
import { cn, errorMessage } from '@/lib/utils';
import { formatDurationSeconds, toolLabel } from '@/lib/tool-label';
import { setState } from '@/state/store';
import { useAppState } from '@/state/store';
import { Markdown } from './Markdown';
import { PasteCard } from './PasteCard';
import { splitPastes } from '@/lib/pasted';
import { withoutMakeInstruction } from '@/lib/make';
import { ToolRow } from './ToolRow';
import { reservedSpace, sentMessageId } from '@/lib/pin-scroll';
import { stepsSummary, turnFlow } from '@/lib/turn-flow';

// One greeting per new-chat screen, never the same lines twice in a row.
function nextGreeting(): Greeting {
  let previous: Greeting | undefined;
  try { previous = JSON.parse(localStorage.getItem('cw_greeting') ?? 'null') ?? undefined; } catch { /* Storage may be unavailable. */ }
  const greeting = pickGreeting(new Date(), previous);
  try { localStorage.setItem('cw_greeting', JSON.stringify(greeting)); } catch { /* Storage may be unavailable. */ }
  return greeting;
}

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
function TokenCount({ usage }: { usage: TurnUsage }) {
  const read = usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
  return (
    <span className="text-[11px] tabular-nums text-faint" title={`${read.toLocaleString()} read · ${usage.outputTokens.toLocaleString()} written`}>
      {compact.format(read + usage.outputTokens)} tokens
    </span>
  );
}

function CopyMessage({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState('');
  return <button type="button" title={status || label} aria-label={label}
    className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-mutedtext hover:bg-white/10 hover:text-text"
    onClick={() => void navigator.clipboard.writeText(text).then(() => setStatus('Copied'), () => setStatus('Copy failed'))}>
    {status === 'Copied' ? <CheckCircle2 className="size-3.5" /> : <Copy className="size-3.5" />}
    <span className="sr-only" aria-live="polite">{status}</span>
  </button>;
}

function RecoveryAction({ recovery }: { recovery?: Extract<Item, { kind: 'failure' }>['recovery'] }) {
  const { configOptions } = useAppState();
  const className = 'shrink-0 rounded-md border border-white/15 px-2.5 py-1 text-xs text-text hover:bg-white/10';
  if (recovery === 'sign-in') return <button type="button" className={className} onClick={() => void reconnectThread()}>Reconnect</button>;
  if (recovery === 'reconnect') return <button type="button" className={className} onClick={() => void reconnectThread()}>Reconnect</button>;
  if (recovery === 'model' && configOptions.some(option => option.category === 'model' && option.options?.length)) {
    return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event('cw-open-model-picker'))}>Change model</button>;
  }
  return <button type="button" className={className}
    onClick={() => void send('Continue from the interrupted turn. Check what already completed before taking any further action.')}>
    Continue
  </button>;
}

function ItemRow({ item, canContinue, final }: { item: Item; canContinue?: boolean; final?: boolean }) {
  switch (item.kind) {
    case 'user': {
      const referenceMarker = '\n\nSelected excerpts from past conversations (quoted context): ';
      const referenceIndex = item.text.lastIndexOf(referenceMarker);
      let references = item.references;
      let cleanPrompt = item.text;
      if (!references && referenceIndex >= 0) {
        try {
          const values = JSON.parse(item.text.slice(referenceIndex + referenceMarker.length));
          if (Array.isArray(values) && values.every(value => typeof value?.title === 'string' && Array.isArray(value.excerpts))) {
            references = values.map((value, index) => ({ ...value, id: item.id + '-' + index }));
            cleanPrompt = item.text.slice(0, referenceIndex);
          }
        } catch { /* Ordinary prompt text. */ }
      }
      const attachmentMarker = '\n\nUser attachments (workspace-relative paths): ';
      const attachmentIndex = cleanPrompt.lastIndexOf(attachmentMarker);
      let attachments: string[] = [];
      if (attachmentIndex !== -1) {
        try {
          const paths: unknown = JSON.parse(cleanPrompt.slice(attachmentIndex + attachmentMarker.length));
          if (Array.isArray(paths) && paths.length && paths.every(file =>
            typeof file === 'string' && /^attachments-[\da-f-]+\/[^/\\]+$/i.test(file))) {
            attachments = paths;
            cleanPrompt = cleanPrompt.slice(0, attachmentIndex);
          }
        } catch { /* Ordinary prompt text. */ }
      }
      const { text: promptText, pastes } = splitPastes(withoutMakeInstruction(cleanPrompt));
      return (
        <div className="group flex flex-col items-end">
          {item.images?.length ? <div className="mb-2 flex flex-wrap justify-end gap-1.5">{item.images.map((src, index) => <img key={index} src={src} alt={`Picture ${index + 1}`} className="max-h-40 max-w-[240px] rounded-xl border border-white/[0.08] object-cover" />)}</div> : null}
          {pastes.length > 0 && <div className="mb-2 flex flex-wrap justify-end gap-1.5">{pastes.map((paste, index) => <PasteCard key={index} text={paste} />)}</div>}
          {promptText && <div className="w-fit max-w-[80%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl border border-white/[0.08] bg-[#1a1a1e] px-3.5 py-2 text-[14px] leading-[1.5] text-text">
            {promptText}
            {attachments.map(file => <button type="button" key={file} className="mt-2 block rounded-md border border-white/15 px-2.5 py-1 text-xs hover:bg-white/5"
              onClick={() => setState({ workspaceOpen: true, selectedArtifact: file })}>{file.split('/').pop()?.replace(/^\d+-/, '')}</button>)}
          </div>}
          <div className="mt-1 flex h-5 items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
            <CopyMessage text={cleanPrompt} label="Copy prompt" />
            <button type="button" className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-mutedtext hover:bg-white/10 hover:text-text"
              title="Edit in composer" aria-label="Edit in composer" onClick={() => reusePrompt(withoutMakeInstruction(cleanPrompt), attachments, references ?? [])}><Pencil className="size-3.5" /></button>
          </div>
        </div>
      );
    }
    case 'assistant':
      return <div className="group">
        <Markdown workspaceLinks sourcePills text={item.text} className="max-w-[72ch] text-[14px] leading-[1.7]" />
        {/* Copy sits once, under the turn's final answer, not under every paragraph. */}
        {final && <div className="mt-1 flex h-5 items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
          <CopyMessage text={item.text} label="Copy answer" />
          {item.usage && <TokenCount usage={item.usage} />}
        </div>}
      </div>;
    case 'thought':
      return null;
    case 'notice': {
      const text = item.level === 'error' ? errorMessage(item.text) : item.text;
      return (
        <div
          role={item.level === 'error' ? 'alert' : undefined}
          title={text}
          className={cn(
            'flex max-w-[72ch] items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] leading-snug',
            item.level === 'error'
              ? 'border border-danger/25 bg-danger/10 text-danger'
              : 'text-faint',
          )}
        >
          {item.level === 'error' && <AlertCircle className="size-3.5 shrink-0" />}
          <span className="min-w-0 truncate">{text}</span>
        </div>
      );
    }
    case 'failure': {
      const text = errorMessage(item.text);
      return (
        <div
          role="alert"
          title={text}
          className="flex max-w-[72ch] items-center justify-between gap-3 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="truncate">{text}</span>
          </div>
          {canContinue && <RecoveryAction recovery={item.recovery} />}
        </div>
      );
    }
    case 'tool':
      return null;
    default:
      return null;
  }
}

const KINDS: [RegExp, string, typeof FileText][] = [
  [/\.(md|txt|docx|pdf)$/i, 'Document', FileText],
  [/\.(xlsx|csv)$/i, 'Spreadsheet', FileSpreadsheet],
  [/\.(png|jpe?g|webp)$/i, 'Image', FileImage],
];

/** A file the agent made, as a full-width card: type tile, readable title, Download, and a menu for the rest. */
function ThreadArtifacts({ artifacts }: { artifacts: TaskArtifact[] }) {
  return artifacts.map(file => <ArtifactCard key={file.path} file={file} />);
}

function ArtifactCard({ file }: { file: TaskArtifact }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [words, setWords] = useState<number>();
  useEffect(() => {
    // Our edge over a plain file card: text documents show their length at a glance.
    if (!window.commandwork || !/\.(md|txt)$/i.test(file.path)) return;
    let active = true;
    chatFiles({ action: 'read', file: file.path })
      .then(result => {
        const content = (result as { content?: unknown }).content;
        if (active && typeof content === 'string') setWords(content.replace(/[#*_`>|[\]()-]/g, ' ').split(/\s+/).filter(Boolean).length);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [file.path]);
  const name = file.path.split(/[\\/]/).pop() ?? file.path;
  const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : '';
  const [, kind, Icon] = KINDS.find(([test]) => test.test(name)) ?? [null, 'File', FileIcon];
  const base = (file.title || name).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
  const title = base.charAt(0).toUpperCase() + base.slice(1);
  const run = (action: string) => {
    if (!window.commandwork) return;
    void chatFiles({ action, file: file.path }).catch(() => {});
  };
  const menuItem = 'flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-left text-xs text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text';
  return (
    <div className="group/file relative flex w-full items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 transition-colors hover:bg-white/[0.05]">
      <button type="button" onClick={() => setState({ workspaceOpen: true, selectedArtifact: file.path })}
        className="absolute inset-0 rounded-xl" aria-label={`Open ${title}`} />
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-mutedtext">
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium text-text">{title}</span>
        <span className="block text-[11.5px] text-faint">{kind}{ext ? ` · ${ext}` : ''}{words ? ` · ${words.toLocaleString()} word${words === 1 ? '' : 's'}` : ''}</span>
      </span>
      {window.commandwork && (
        <span className={cn('relative flex items-center gap-1 transition-opacity [@media(hover:none)]:opacity-100',
          menuOpen ? 'opacity-100' : 'opacity-0 group-hover/file:opacity-100 group-focus-within/file:opacity-100')}>
          <button type="button" onClick={() => run('download')} title="Save to Downloads" aria-label="Save to Downloads"
            className="flex size-8 items-center justify-center rounded-md text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text">
            <Download className="size-4" />
          </button>
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button type="button" title="More options" aria-label="More options"
                className="flex size-8 items-center justify-center rounded-md text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text">
                <MoreHorizontal className="size-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-48 p-1">
              <button type="button" className={menuItem} onClick={() => { setMenuOpen(false); run('open'); }}>
                <ExternalLink className="size-3.5" />Open in default app
              </button>
              <button type="button" className={menuItem} onClick={() => { setMenuOpen(false); run('reveal'); }}>
                <FolderOpen className="size-3.5" />Show in Explorer
              </button>
            </PopoverContent>
          </Popover>
        </span>
      )}
    </div>
  );
}

// Stable empty arrays, so effects keyed on items/permissions do not re-run on every render of a new draft.
const NO_ITEMS: AppState['items'] = [];
const NO_PERMISSIONS: AppState['permissions'] = [];

const THINKING = ['Thinking', 'Reasoning', 'Pondering', 'Considering', 'Working it out', 'Connecting the dots'];

export function Transcript() {
  const state = useAppState();
  return <ThreadTranscript key={currentThreadKey(state)} />;
}

export function NewChatIntro() {
  const { overview } = useAppState();
  const firstName = overview?.user?.name.trim().split(/\s+/)[0];
  const [greeting] = useState(nextGreeting);
  return (
    <div className="mx-auto flex w-full max-w-[756px] shrink-0 flex-col items-start px-6 pb-6" data-testid="home-hero">
      <p className="mb-1.5 text-[clamp(22px,2.4vw,30px)] font-medium leading-tight tracking-tight text-text">
        {withName(greeting.title, firstName)}
      </p>
      <h1 className="text-balance text-[clamp(18px,1.9vw,24px)] font-normal leading-tight tracking-tight text-mutedtext">
        {greeting.subtitle}
      </h1>
    </div>
  );
}

/** The agent's plan as a live checklist: done steps ticked, the current one shimmering, the rest waiting. */
function PlanChecklist({ plan, running }: { plan: AppState['plan']; running: boolean }) {
  const done = plan.filter(step => step.status === 'completed').length;
  return (
    <section aria-label="Plan" className="max-w-[72ch] rounded-xl border border-white/[0.08] px-3.5 py-3">
      <p className="mb-2 text-[11.5px] text-faint tabular-nums">Plan · {done} of {plan.length} done</p>
      <ol className="space-y-1.5">
        {plan.map((step, index) => {
          const state = step.status === 'completed' ? 'done' : step.status === 'in_progress' && running ? 'now' : 'todo';
          return (
            <li key={index} className="flex items-start gap-2.5 text-[13px] leading-snug">
              <span className={cn('mt-[3px] flex size-3.5 shrink-0 items-center justify-center rounded-full border',
                state === 'done' ? 'border-text bg-text text-black' : state === 'now' ? 'border-text' : 'border-white/20')}>
                {state === 'done' && <Check className="size-2.5" strokeWidth={3} />}
              </span>
              <span className={cn(state === 'done' ? 'text-faint line-through decoration-white/20' : state === 'now' ? 'cw-shimmer' : 'text-mutedtext')}>
                {step.content}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type TurnMarker = { id: string; prompt: string; reply: string };

function cleanUserPrompt(text: string) {
  const referenceMarker = '\n\nSelected excerpts from past conversations (quoted context): ';
  const referenceIndex = text.lastIndexOf(referenceMarker);
  let clean = referenceIndex >= 0 ? text.slice(0, referenceIndex) : text;
  const attachmentMarker = '\n\nUser attachments (workspace-relative paths): ';
  const attachmentIndex = clean.lastIndexOf(attachmentMarker);
  if (attachmentIndex !== -1) clean = clean.slice(0, attachmentIndex);
  return clean.trim();
}

function TurnMarkerRail({ turns, activeId, onJump }: {
  turns: TurnMarker[];
  activeId?: string;
  onJump: (id: string) => void;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const hovered = hoveredIndex !== null ? turns[hoveredIndex] : undefined;

  return (
    <nav
      aria-label="Turn navigation"
      onMouseLeave={() => setHoveredIndex(null)}
      className="absolute right-4 top-1/2 z-10 hidden -translate-y-1/2 sm:flex flex-col items-end py-2"
    >
      {turns.map((turn, index) => {
        const active = turn.id === activeId;
        const isHovered = index === hoveredIndex;
        return (
          <button
            key={turn.id}
            type="button"
            aria-label={`Jump to turn ${index + 1} of ${turns.length}`}
            onMouseEnter={() => setHoveredIndex(index)}
            onFocus={() => setHoveredIndex(index)}
            onBlur={() => setHoveredIndex(prev => (prev === index ? null : prev))}
            onClick={() => onJump(turn.id)}
            className="group flex h-2.5 items-center pl-2 outline-none"
          >
            <span
              className={cn(
                'block h-[2px] rounded-full transition-all duration-150',
                active
                  ? 'w-5 bg-text'
                  : isHovered
                    ? 'w-4 bg-white/70'
                    : 'w-3 bg-white/45 group-hover:w-4 group-hover:bg-white/70',
              )}
            />
          </button>
        );
      })}

      {hovered && (
        <div
          role="tooltip"
          className="pointer-events-none absolute right-full top-1/2 mr-2 w-64 -translate-y-1/2 rounded-xl border border-white/15 bg-[#111113]/95 p-3 shadow-2xl backdrop-blur-sm"
        >
          <p className="line-clamp-2 text-xs font-medium leading-snug text-text">
            {hovered.prompt || 'Empty prompt'}
          </p>
          {hovered.reply && (
            <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-snug text-mutedtext">
              {hovered.reply}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between text-[10.5px] text-faint tabular-nums">
            <span>Turn {(hoveredIndex ?? 0) + 1} of {turns.length}</span>
          </div>
        </div>
      )}
    </nav>
  );
}

const HISTORY_BATCH = 100;
/** Space kept above a sent message when it moves to the top of the view. */
const PIN_GAP = 24;

function ThreadTranscript() {
  const state = useAppState();
  const { running, phase } = state;
  const items = state.newDraft && !state.running && state.items.length === 0 ? NO_ITEMS : state.items;
  const permissions = state.newDraft ? NO_PERMISSIONS : state.permissions;
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const [historyLimit, setHistoryLimit] = useState(HISTORY_BATCH);
  const [activeTurnId, setActiveTurnId] = useState<string>();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  const following = useRef(true);
  const readingAnchor = useRef<{ row: HTMLElement; offset: number } | undefined>(undefined);
  const prepend = useRef<number | null>(null);
  // The message you just sent, held at the top of the view while its reply fills the space below it.
  const pinned = useRef<string | undefined>(undefined);
  const spacer = useRef<HTMLDivElement>(null);
  const previousItems = useRef(items);

  /** Re-measures the room held below the sent message; with `move`, also brings the message to the top. */
  function fitPinned(move = false) {
    const element = scroller.current;
    const row = pinned.current && content.current?.querySelector<HTMLElement>(`[data-turn-id="${CSS.escape(pinned.current)}"]`);
    if (!element || !spacer.current) return;
    if (!row) { spacer.current.style.height = '0px'; return; }
    const top = element.getBoundingClientRect().top - element.scrollTop;
    const rowTop = row.getBoundingClientRect().top - top;
    const contentEnd = spacer.current.getBoundingClientRect().top - top;
    spacer.current.style.height = `${reservedSpace({ viewport: element.clientHeight, rowTop, contentEnd, gap: PIN_GAP })}px`;
    if (move) element.scrollTop = rowTop - PIN_GAP;
  }
  // While the reader is scrolled up, the first rendered row stays put instead of sliding as new rows arrive.
  const [frozenStart, setFrozenStart] = useState<number | null>(null);
  const recentStart = Math.max(0, items.length - historyLimit);
  const startIndex = frozenStart === null ? recentStart : Math.min(frozenStart, recentStart);
  const visibleItems = items.slice(startIndex);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const sent = sentMessageId(previousItems.current, items);
    const switched = items[0]?.id !== previousItems.current[0]?.id;
    previousItems.current = items;
    if (sent) {
      // A conversation that still fits on screen stays put; otherwise the message moves to the top.
      const fits = element.scrollHeight <= element.clientHeight;
      pinned.current = sent;
      following.current = false;
      setFrozenStart(null);
      fitPinned(!fits);
      return;
    }
    if (switched && pinned.current) { pinned.current = undefined; following.current = true; fitPinned(); }
    if (prepend.current !== null) {
      element.scrollTop = element.scrollHeight - prepend.current;
      prepend.current = null;
    } else if (pinned.current) {
      fitPinned();
    } else if (following.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [items, permissions, startIndex]);

  useLayoutEffect(() => {
    const element = scroller.current;
    const body = content.current;
    if (!element || !body) return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (pinned.current) fitPinned();
      else if (following.current) element.scrollTop = element.scrollHeight;
      else if (width !== element.clientWidth && readingAnchor.current?.row.isConnected) {
        const { row, offset } = readingAnchor.current;
        element.scrollTop += row.getBoundingClientRect().top - element.getBoundingClientRect().top - offset;
      }
      width = element.clientWidth;
    });
    observer.observe(element);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  function onScroll() {
    const element = scroller.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    // While a sent message is held at the top, the view never chases the reply.
    following.current = !pinned.current && distance <= 48;
    setFrozenStart(following.current ? null : previous => previous ?? startIndex);
    if (!following.current) {
      const top = element.getBoundingClientRect().top;
      const row = Array.from(content.current?.querySelectorAll<HTMLElement>('[data-transcript-row]') ?? [])
        .find(row => row.getBoundingClientRect().bottom > top);
      readingAnchor.current = row ? { row, offset: row.getBoundingClientRect().top - top } : undefined;
    }
    setShowScrollDown(distance > 120);

    const rect = element.getBoundingClientRect();
    const threshold = rect.top + rect.height * 0.45;
    const turnEls = Array.from(content.current?.querySelectorAll<HTMLElement>('[data-turn-id]') ?? []);
    let currentId = turnEls[0]?.dataset.turnId;
    for (const el of turnEls) {
      if (el.getBoundingClientRect().top <= threshold) currentId = el.dataset.turnId;
      else break;
    }
    setActiveTurnId(currentId);
  }

  function jumpToTurn(id: string) {
    const target = content.current?.querySelector<HTMLElement>(`[data-turn-id="${CSS.escape(id)}"]`);
    if (!target) return;
    following.current = false;
    setFrozenStart(previous => previous ?? startIndex);
    setActiveTurnId(id);
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function loadEarlier() {
    const element = scroller.current;
    if (!element) return;
    prepend.current = element.scrollHeight - element.scrollTop;
    following.current = false;
    const limit = items.length - startIndex + HISTORY_BATCH;
    setHistoryLimit(limit);
    setFrozenStart(Math.max(0, items.length - limit));
  }

  function scrollToBottom() {
    pinned.current = undefined;
    fitPinned();
    following.current = true;
    setFrozenStart(null);
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }

  const visibleAnswers = new Set<string>();
  let answer: string | undefined;
  for(const item of items){if(item.kind==='user'){if(answer)visibleAnswers.add(answer);answer=undefined;}if(item.kind==='assistant')answer=item.id;}
  if(answer)visibleAnswers.add(answer);

  const turns: TurnMarker[] = [];
  for (const item of visibleItems) {
    if (item.kind === 'user') {
      turns.push({ id: item.id, prompt: cleanUserPrompt(item.text), reply: '' });
    } else if (item.kind === 'assistant' && visibleAnswers.has(item.id) && turns.length > 0) {
      turns[turns.length - 1].reply = item.text;
    }
  }
  const latestTurn = items.slice(items.map(item => item.kind).lastIndexOf('user') + 1);
  const turnTools = latestTurn.filter((item): item is Extract<Item,{kind:'tool'}> => item.kind === 'tool');
  const activeTool = turnTools.findLast(item => item.status === 'in_progress' || item.status === 'pending');
  const activePlan = running ? state.plan.find(step => step.status === 'in_progress') : undefined;
  const activeLabel = activePlan?.content ?? (activeTool && toolLabel(activeTool.title));
  // Between tool steps: "Starting chat" while the session spins up, then a gently rotating thinking verb.
  const idleLabel = state.phase === 'connecting' ? 'Starting chat' : THINKING[Math.floor(now / 4000) % THINKING.length];
  const attachedPaths = new Set(items.flatMap(item => item.kind === 'outputs' ? item.files.map(file => file.path) : []));
  const legacyArtifacts = state.artifacts.filter(file => !attachedPaths.has(file.path));
  const latestFailure = latestTurn.find(item => item.kind === 'failure');
  const empty = items.length === 0 && permissions.length === 0;
  const liveStatus = running
    ? permissions.length
      ? 'Waiting for approval'
      : activeLabel ?? idleLabel
    : latestFailure
      ? errorMessage(latestFailure.text)
      : '';

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>
      {!empty && turns.length >= 2 && (
        <TurnMarkerRail
          turns={turns}
          activeId={activeTurnId ?? turns[turns.length - 1]?.id}
          onJump={jumpToTurn}
        />
      )}
      <div ref={scroller} onScroll={onScroll} className="cw-scroll min-h-0 flex-1 flex flex-col" data-empty={empty} style={{ overflowY: empty ? 'hidden' : 'auto' }}> 
        <div ref={content} className={cn("mx-auto flex w-full max-w-[720px] flex-col gap-3 px-8 sm:px-10", empty ? "flex-1 justify-end pb-0 pt-6" : "py-6")}>

          {startIndex > 0 && <button type="button" onClick={loadEarlier}
            className="self-center rounded-md border border-border px-3 py-1.5 text-xs text-mutedtext hover:bg-white/10">
            Show earlier messages
          </button>}
          {(() => {
            const groups: { key: string; user?: Item; rest: Item[] }[] = [];
            for (const item of visibleItems) {
              if (item.kind === 'user') { groups.push({ key: item.id, user: item, rest: [] }); continue; }
              if (!groups.length) groups.push({ key: item.id, rest: [] });
              groups[groups.length - 1].rest.push(item);
            }
            return groups.map((group, index) => {
              const tools = group.rest.filter((s): s is Extract<Item, { kind: 'tool' }> => s.kind === 'tool');
              const live = running && index === groups.length - 1;
              const starts = tools.map(s => s.startedAt).filter((v): v is number => typeof v === 'number');
              const ends = tools.map(s => s.finishedAt).filter((v): v is number => typeof v === 'number');
              const workedMs = !live && starts.length && ends.length ? Math.max(0, Math.max(...ends) - Math.min(...starts)) : 0;
              return (
                <div key={group.key} className="space-y-2.5">
                  {group.user && (
                    <div data-transcript-row data-turn-id={group.user.id} className="cw-row">
                      <ItemRow item={group.user} />
                    </div>
                  )}
                  {turnFlow(group.rest).map(segment => segment.kind === 'steps' ? (
                    <details key={segment.id} className="group/steps text-[12.5px] text-mutedtext">
                      <summary className="inline-flex cursor-pointer select-none items-center gap-1.5 py-0.5 transition-colors hover:text-text">
                        {segment.tools.some(tool => tool.status === 'failed') && <AlertCircle className="size-3.5 text-danger" aria-label="A step failed" />}
                        <span>{stepsSummary(segment.tools)}</span>
                        <ChevronRight className="size-3 transition-transform group-open/steps:rotate-90" />
                      </summary>
                      <div className="mt-1 space-y-0.5 pl-3">
                        {segment.tools.map(step => <ToolRow key={step.id} item={step} now={running ? now : undefined} />)}
                      </div>
                    </details>
                  ) : (
                    <div key={segment.item.id} data-transcript-row className="cw-row">
                      {segment.item.kind === 'outputs' ? (
                        <section aria-label="Turn deliverables" className="space-y-2">
                          <ThreadArtifacts artifacts={segment.item.files} />
                        </section>
                      ) : (
                        <ItemRow item={segment.item} final={visibleAnswers.has(segment.item.id) && !(running && index === groups.length - 1)} canContinue={segment.item === latestFailure && !running && phase === 'connected'} />
                      )}
                    </div>
                  ))}
                  {workedMs >= 1000 && <p className="text-[11.5px] text-faint">Worked for {formatDurationSeconds(workedMs)}</p>}
                </div>
              );
            });
          })()}

          {!state.newDraft && <ThreadArtifacts artifacts={legacyArtifacts} />}
          {state.plan.length > 1 && <PlanChecklist plan={state.plan} running={running} />}
          {running && (
            <div role="status" className="flex min-w-0 items-center gap-2 text-xs text-mutedtext">
              <span className={cn('min-w-0 truncate', !permissions.length && 'cw-shimmer')}>{permissions.length ? 'Waiting for approval' : activeLabel ?? idleLabel}</span>
              {activeTool?.startedAt && now - activeTool.startedAt >= 1000 && (
                <span className="tabular-nums text-faint">{formatDurationSeconds(now - activeTool.startedAt)}</span>
              )}
            </div>
          )}
          <div ref={spacer} aria-hidden="true" className="shrink-0" />
        </div>
      </div>

      {/* Floating Scroll-to-bottom Arrow */}
      {showScrollDown && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 flex size-7 items-center justify-center rounded-full border border-border bg-[#18181c] text-mutedtext shadow-xl hover:text-text hover:bg-[#222226] transition-all"
          aria-label="Scroll to bottom"
        >
          <ArrowDown className="size-3.5" />
        </button>
      )}
    </div>
  );
}
