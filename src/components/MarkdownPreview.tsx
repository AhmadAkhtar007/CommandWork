import { ownsShortcut } from '@/lib/shortcuts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Code2, Copy, Download, Eye, ListTree, Search, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { CodePreview } from './CodePreview';
import { ErrorCard } from './ErrorCard';
import { Markdown } from './Markdown';

interface TocHeading {
  id: string;
  text: string;
  level: number;
}

type PreviewAction = { label: string; onSelect: () => void };

export function MarkdownPreview({ content, name, title, actions = [], onDownload, onSave }: { content: string; name: string; title?: ReactNode; actions?: PreviewAction[]; onDownload?: () => void; onSave?: (text: string) => Promise<void> }) {
  // Raw is the editor: type straight into the source, Ctrl+S or Save writes it back.
  const [draft, setDraft] = useState(content);
  const [draftSource, setDraftSource] = useState(content);
  if (draftSource !== content) { setDraftSource(content); setDraft(content); }
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dirty = draft !== content;
  async function save() {
    if (!onSave || !dirty || saving) return;
    setSaving(true); setSaveError('');
    try { await onSave(draft); } catch (error) { setSaveError(error instanceof Error ? error.message : String(error)); } finally { setSaving(false); }
  }
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rawMode, setRawMode] = useState(false);
  const [tocOpen, setTocOpen] = useState(true);
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');
  const [containerWidth, setContainerWidth] = useState(720);

  const [findOpen, setFindOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const articleRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const prevCompactRef = useRef<boolean | null>(null);

  const isCompact = containerWidth < 460;

  const wordCount = useMemo(() => {
    const trimmed = content.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [content]);

  // Track container width & auto-collapse TOC on narrow panels
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      setContainerWidth(w);
      // The outline opens by itself only when the document still keeps a full reading width beside it.
      const compact = w < 960;
      if (prevCompactRef.current !== compact) {
        prevCompactRef.current = compact;
        setTocOpen(!compact);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Extract headings from rendered Markdown DOM & assign stable IDs
  useEffect(() => {
    if (rawMode) return;
    const article = articleRef.current;
    if (!article) return;

    const nodes = Array.from(article.querySelectorAll('h1, h2, h3'));
    const next: TocHeading[] = nodes.map((node, index) => {
      const id = `cw-md-h-${index}`;
      node.setAttribute('id', id);
      const level = Number(node.tagName.slice(1));
      return { id, text: (node.textContent ?? '').trim(), level };
    }).filter(h => h.text.length > 0);

    setHeadings(next);
    if (next.length > 0) setActiveHeadingId(next[0].id);
  }, [content, rawMode]);

  // Highlight active heading while scrolling
  useEffect(() => {
    if (rawMode || headings.length === 0) return;
    const root = scrollRef.current;
    const article = articleRef.current;
    if (!root || !article) return;

    const observer = new IntersectionObserver(
      entries => {
        const visible = entries.find(e => e.isIntersecting);
        if (visible?.target.id) {
          setActiveHeadingId(visible.target.id);
        }
      },
      { root, rootMargin: '-10% 0px -75% 0px', threshold: 0 },
    );

    for (const h of headings) {
      const el = article.querySelector(`#${CSS.escape(h.id)}`);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [headings, rawMode]);

  // Ctrl+F shortcut when in rendered mode
  useEffect(() => {
    if (rawMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // In Raw view the embedded code viewer owns its own find.
      if (rawMode || !ownsShortcut(rootRef.current)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        requestAnimationFrame(() => findInputRef.current?.focus());
      } else if (e.key === 'Escape' && findOpen) {
        setFindOpen(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rawMode, findOpen]);

  // Highlight matching blocks in rendered Markdown
  const [matchCount, setMatchCount] = useState(0);
  useEffect(() => {
    if (rawMode) return;
    const q = searchQuery.trim().toLowerCase();
    const article = articleRef.current;
    if (!article) return;
    const blocks = Array.from(article.querySelectorAll('p, li, h1, h2, h3, h4, td, th, blockquote'));
    let hits = 0;
    for (const block of blocks) {
      const el = block as HTMLElement;
      if (q && (el.textContent ?? '').toLowerCase().includes(q)) {
        el.style.backgroundColor = 'rgba(250, 204, 21, 0.14)';
        el.style.borderRadius = '4px';
        hits++;
        if (hits === 1) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else {
        el.style.backgroundColor = '';
        el.style.borderRadius = '';
      }
    }
    setMatchCount(hits);
  }, [searchQuery, rawMode]);

  const viewButton = (raw: boolean, label: string, Icon: typeof Eye) => (
    <button type="button" onClick={() => setRawMode(raw)} aria-pressed={rawMode === raw} title={label} aria-label={label}
      className={`flex size-6 items-center justify-center rounded-[5px] transition-colors ${
        rawMode === raw ? 'bg-white/[0.1] text-text' : 'text-faint hover:text-text'
      }`}>
      <Icon className="size-3.5" />
    </button>
  );
  const menuItems: PreviewAction[] = [
    ...actions,
    ...(!rawMode && headings.length > 0 ? [{ label: tocOpen ? 'Hide outline' : 'Show outline', onSelect: () => setTocOpen(v => !v) }] : []),
    ...(!rawMode ? [{ label: 'Find in document', onSelect: () => setFindOpen(true) }] : []),
  ];
  // One quiet row, icons only: file on the left; Preview/Raw switch and a Copy split-button on the right.
  const header = (
    <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] px-3">
      <div className="flex min-w-0 items-center gap-3">
        {title}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {dirty && (
          <>
            <button type="button" onClick={() => setDraft(content)} disabled={saving}
              className="h-7 rounded-md px-2 text-xs text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text disabled:opacity-50">Discard</button>
            <button type="button" onClick={() => void save()} disabled={saving} title="Save (Ctrl+S)"
              className="h-7 rounded-md bg-text px-2.5 text-xs font-medium text-[#0A0A0A] transition-colors hover:bg-white/85 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          </>
        )}
        <div role="group" aria-label="View" className="flex items-center gap-0.5 rounded-md bg-white/[0.04] p-0.5">
          {viewButton(false, 'Preview', Eye)}
          {viewButton(true, "Raw (click to edit)", Code2)}
        </div>
        {onDownload && (
          <button type="button" onClick={onDownload} title="Save to Downloads" aria-label="Save to Downloads"
            className="flex size-7 items-center justify-center rounded-md text-text transition-colors hover:bg-white/[0.06]">
            <Download className="size-3.5" />
          </button>
        )}
        <div className="flex items-center rounded-md border border-border">
          <button
            type="button"
            onClick={() => { void navigator.clipboard.writeText(draft).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}
            title={copied ? 'Copied' : 'Copy'} aria-label={copied ? 'Copied' : 'Copy'}
            className="flex size-7 items-center justify-center rounded-l-md text-text transition-colors hover:bg-white/[0.06]"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          </button>
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button type="button" aria-label="More options" title="More options"
                className="flex h-7 items-center rounded-r-md border-l border-border px-1.5 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text">
                <ChevronDown className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-48 p-1">
              {menuItems.map(item => (
                <button key={item.label} type="button" onClick={() => { setMenuOpen(false); item.onSelect(); }}
                  className="block w-full rounded px-2 py-1.5 text-left text-xs text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text">
                  {item.label}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </div>
  );

  if (rawMode) {
    return (
      <div className="relative flex h-full flex-col overflow-hidden">
        {header}
        <div className="min-h-0 flex-1">
          {onSave ? (
            <textarea
              value={draft}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); } }}
              spellCheck={false}
              aria-label={`Edit ${name}`}
              className="cw-scroll size-full resize-none bg-canvas px-6 py-5 font-mono text-[12.5px] leading-[1.75] text-text focus:outline-none"
            />
          ) : (
            <CodePreview content={content} name={name} embedded />
          )}
        </div>
        {saveError && <ErrorCard float="inset-x-0 top-12 px-3" message={saveError} onDismiss={() => setSaveError('')} />}
      </div>
    );
  }

  return (
    <section ref={rootRef} className="relative flex h-full min-h-[320px] flex-col overflow-hidden bg-surface text-text">
      {header}

      {/* Floating Find Bar */}
      {findOpen && (
        <div
          className={`absolute top-11 z-30 flex items-center gap-1.5 rounded-xl border border-white/15 bg-raised/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-xl ${
            isCompact ? 'inset-x-2.5' : 'right-4'
          }`}
        >
          <Search className="size-3.5 shrink-0 text-mutedtext" />
          <input
            ref={findInputRef}
            autoFocus
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Find in document..."
            className={`${isCompact ? 'min-w-0 flex-1' : 'w-44'} bg-transparent text-xs text-text placeholder:text-faint focus:outline-none`}
          />
          {searchQuery.trim() && (
            <span className="text-[11px] text-mutedtext tabular-nums">
              {matchCount} match{matchCount === 1 ? '' : 'es'}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setFindOpen(false);
              setSearchQuery('');
            }}
            className="rounded p-0.5 text-mutedtext hover:bg-white/10 hover:text-text"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Viewport with Floating Slide-Over TOC */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {headings.length > 0 && (
          <aside
            aria-label="Document outline"
            aria-hidden={!tocOpen}
            className={`absolute inset-y-3 start-3 z-20 flex flex-col rounded-2xl border border-white/[0.1] bg-raised/92 shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all duration-200 ease-out ${
              isCompact ? 'w-[168px]' : 'w-[192px]'
            } ${
              tocOpen
                ? 'pointer-events-auto translate-x-0 opacity-100'
                : 'pointer-events-none -translate-x-[calc(100%+16px)] opacity-0'
            }`}
          >
            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="text-xs font-medium text-text">Outline</span>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                className="rounded-md p-1 text-mutedtext hover:bg-white/10 hover:text-text"
                title="Collapse outline"
              >
                <ListTree className="size-3.5" />
              </button>
            </div>
            <div className="cw-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2.5">
              {headings.map(h => {
                const active = activeHeadingId === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      articleRef.current
                        ?.querySelector(`#${CSS.escape(h.id)}`)
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      setActiveHeadingId(h.id);
                    }}
                    style={{ paddingLeft: `${8 + (h.level - 1) * 10}px` }}
                    className={`block w-full truncate rounded-lg py-1 pr-2 text-left text-[11.5px] transition-colors ${
                      active
                        ? 'bg-white/[0.11] font-medium text-text'
                        : 'text-mutedtext hover:bg-white/[0.06] hover:text-text'
                    }`}
                    title={h.text}
                  >
                    {h.text}
                  </button>
                );
              })}
            </div>
          </aside>
        )}


        {/* On wider panels the open outline pushes the text aside instead of covering it. */}
        <div ref={scrollRef} className={`cw-scroll min-h-0 flex-1 overflow-auto bg-canvas px-5 py-6 transition-[padding] duration-200 ${
          tocOpen && headings.length > 0 && !isCompact ? 'ps-[216px]' : ''
        }`}>
          <article
            ref={articleRef}
            className="mx-auto max-w-[68ch] space-y-4 rounded-xl bg-white/[0.025] px-7 py-6 text-[13.5px] leading-[1.7] text-text"
          >
            <Markdown text={content} />
            <p className="!mt-10 border-t border-white/[0.06] pt-3 text-[11px] text-faint tabular-nums">
              {wordCount.toLocaleString()} word{wordCount === 1 ? '' : 's'}
              {headings.length > 0 ? ` · ${headings.length} section${headings.length === 1 ? '' : 's'}` : ''}
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
