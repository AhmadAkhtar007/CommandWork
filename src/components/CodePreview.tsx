import { ownsShortcut } from '@/lib/shortcuts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Search, WrapText, X } from 'lucide-react';

const EXT_TO_LANG: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  mjs: 'javascript',
  cjs: 'javascript',
  py: 'python',
  rs: 'rust',
  go: 'go',
  rb: 'ruby',
  cs: 'csharp',
  java: 'java',
  cpp: 'cpp',
  c: 'c',
  h: 'c',
  hpp: 'cpp',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  psm1: 'powershell',
  psd1: 'powershell',
  cmd: 'bat',
  bat: 'bat',
  tex: 'latex',
  sty: 'latex',
  cls: 'latex',
  json: 'json',
  jsonc: 'jsonc',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  md: 'markdown',
  mdx: 'mdx',
  html: 'html',
  htm: 'html',
  svg: 'xml',
  xml: 'xml',
  css: 'css',
  scss: 'scss',
  sql: 'sql',
  dockerfile: 'dockerfile',
  ini: 'ini',
};

const LABELS: Record<string, string> = {
  bat: 'Batch',
  latex: 'LaTeX',
  powershell: 'PowerShell',
  tsx: 'TSX',
  jsx: 'JSX',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  python: 'Python',
  json: 'JSON',
  yaml: 'YAML',
  markdown: 'Markdown',
};

type TokenSpan = { content: string; color?: string };

let shikiLoader: Promise<typeof import('shiki/bundle/web')> | null = null;
function loadShiki() {
  if (!shikiLoader) {
    shikiLoader = import('shiki/bundle/web');
  }
  return shikiLoader;
}

function renderLineWithSearch(
  tokens: TokenSpan[],
  query: string,
  isActiveLine: boolean,
): React.ReactNode {
  const q = query.trim().toLowerCase();
  if (!q) {
    return tokens.map((tok, i) => (
      <span key={i} style={tok.color ? { color: tok.color } : undefined}>
        {tok.content}
      </span>
    ));
  }

  return tokens.map((tok, i) => {
    const lower = tok.content.toLowerCase();
    if (!lower.includes(q)) {
      return (
        <span key={i} style={tok.color ? { color: tok.color } : undefined}>
          {tok.content}
        </span>
      );
    }

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let idx = lower.indexOf(q, cursor);
    let key = 0;
    while (idx !== -1) {
      if (idx > cursor) {
        parts.push(
          <span key={`t-${key++}`} style={tok.color ? { color: tok.color } : undefined}>
            {tok.content.slice(cursor, idx)}
          </span>,
        );
      }
      parts.push(
        <mark
          key={`m-${key++}`}
          className={`rounded-[2px] px-0.5 text-text ${
            isActiveLine ? 'bg-amber-400/45 ring-1 ring-amber-300/80' : 'bg-amber-400/25'
          }`}
        >
          {tok.content.slice(idx, idx + q.length)}
        </mark>,
      );
      cursor = idx + q.length;
      idx = lower.indexOf(q, cursor);
    }
    if (cursor < tok.content.length) {
      parts.push(
        <span key={`t-${key++}`} style={tok.color ? { color: tok.color } : undefined}>
          {tok.content.slice(cursor)}
        </span>,
      );
    }
    return <span key={i}>{parts}</span>;
  });
}

export function CodePreview({ content, name, embedded = false }: { content: string; name: string; embedded?: boolean }) {
  // Embedded (raw Markdown) reads like the document: wrapped, with no toolbar of its own.
  const [wrap, setWrap] = useState(embedded);
  const [findOpen, setFindOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [highlighted, setHighlighted] = useState<{ lines: string[]; language?: string; tokens: TokenSpan[][] } | null>(null);
  const [containerWidth, setContainerWidth] = useState(720);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const isCompact = containerWidth < 460;

  const extension = name.includes('.') ? name.split('.').pop()!.toLowerCase() : name.toLowerCase();
  const language = EXT_TO_LANG[extension] ?? extension;
  const languageLabel = LABELS[language] ?? (language ? language.toUpperCase() : 'Plain text');

  const { rawLines, truncated } = useMemo(() => {
    const rows = content.split(/\r\n|\n|\r/);
    const sliced = rows.slice(0, 4000);
    return { rawLines: sliced, truncated: rows.length > sliced.length };
  }, [content]);
  // Tokens from an earlier file are never shown for this one.
  const shikiLines = highlighted?.lines === rawLines && highlighted.language === language ? highlighted.tokens : null;

  // Measure container width for responsive Find bar & toolbar
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Syntax highlight with Shiki (falls back to plain text on huge files or unsupported langs)
  useEffect(() => {
    let cancelled = false;
    if (!language || content.length > 250_000) return;

    const joined = rawLines.join('\n');
    void loadShiki()
      .then(({ codeToTokens }) =>
        codeToTokens(joined, {
          lang: language as Parameters<typeof codeToTokens>[1]['lang'],
          theme: 'github-dark-default',
        }),
      )
      .then(result => {
        if (!cancelled) {
          setHighlighted({
            lines: rawLines,
            language,
            tokens: result.tokens.map(line =>
              line.map(tok => ({ content: tok.content, color: tok.color })),
            ),
          });
        }
      })
      .catch(() => {
        if (!cancelled) setHighlighted(null);
      });

    return () => {
      cancelled = true;
    };
  }, [rawLines, language, content.length]);

  // Ctrl+F shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!ownsShortcut(rootRef.current)) return;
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
  }, [findOpen]);

  const matchingLineNumbers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: number[] = [];
    for (let i = 0; i < rawLines.length; i++) {
      if (rawLines[i].toLowerCase().includes(q)) hits.push(i + 1);
    }
    return hits;
  }, [rawLines, searchQuery]);

  const activeLineNumber =
    matchingLineNumbers.length > 0
      ? matchingLineNumbers[activeMatchIdx % matchingLineNumbers.length]
      : null;

  useEffect(() => {
    if (activeLineNumber == null) return;
    lineRefs.current
      .get(activeLineNumber)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }, [activeLineNumber]);

  const stepMatch = useCallback(
    (dir: 1 | -1) => {
      if (matchingLineNumbers.length === 0) return;
      setActiveMatchIdx(prev => (prev + dir + matchingLineNumbers.length) % matchingLineNumbers.length);
    },
    [matchingLineNumbers.length],
  );

  return (
    <section
      ref={rootRef}
      aria-label="Read-only source preview"
      className="relative flex h-full min-h-[320px] flex-col overflow-hidden bg-surface text-text"
    >
      {/* Slim Sub-Toolbar */}
      {!embedded && <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-surface px-3">
        <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-mutedtext">
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-text">
            {languageLabel}
          </span>
          <span className="truncate tabular-nums text-faint">
            {rawLines.length.toLocaleString()} line{rawLines.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setFindOpen(v => !v);
              requestAnimationFrame(() => findInputRef.current?.focus());
            }}
            title="Find in file (Ctrl+F)"
            className={`flex size-7 items-center justify-center rounded-md border transition-colors ${
              findOpen
                ? 'border-white/15 bg-white/10 text-text'
                : 'border-transparent text-mutedtext hover:bg-white/[0.06] hover:text-text'
            }`}
          >
            <Search className="size-3.5" />
          </button>

          <button
            type="button"
            aria-pressed={wrap}
            onClick={() => setWrap(value => !value)}
            title="Toggle word wrap"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
              wrap
                ? 'border-white/15 bg-white/10 text-text'
                : 'border-transparent text-mutedtext hover:bg-white/[0.06] hover:text-text'
            }`}
          >
            <WrapText className="size-3.5" />
            {!isCompact && <span>Wrap</span>}
          </button>
        </div>
      </div>}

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
            type="text"
            value={searchQuery}
            onChange={e => {
              setSearchQuery(e.target.value);
              setActiveMatchIdx(0);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') stepMatch(e.shiftKey ? -1 : 1);
            }}
            placeholder="Find in file..."
            className={`${isCompact ? 'min-w-0 flex-1' : 'w-44'} bg-transparent text-xs text-text placeholder:text-faint focus:outline-none`}
          />
          {searchQuery.trim() && (
            <span className="text-[11px] text-mutedtext tabular-nums">
              {matchingLineNumbers.length > 0
                ? `${(activeMatchIdx % matchingLineNumbers.length) + 1}/${matchingLineNumbers.length}`
                : '0/0'}
            </span>
          )}
          <button
            type="button"
            onClick={() => stepMatch(-1)}
            disabled={matchingLineNumbers.length === 0}
            className="rounded p-0.5 text-mutedtext hover:bg-white/10 hover:text-text disabled:opacity-30"
          >
            <ChevronUp className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => stepMatch(1)}
            disabled={matchingLineNumbers.length === 0}
            className="rounded p-0.5 text-mutedtext hover:bg-white/10 hover:text-text disabled:opacity-30"
          >
            <ChevronDown className="size-3.5" />
          </button>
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

      {/* Scrollable Code Body */}
      <div className="cw-scroll min-h-0 flex-1 overflow-auto bg-canvas py-3 font-mono text-[12px] leading-[1.6]">
        {rawLines.map((lineText, index) => {
          const lineNumber = index + 1;
          const isActiveLine = activeLineNumber === lineNumber;
          const tokens: TokenSpan[] = shikiLines?.[index] ?? [{ content: lineText }];

          return (
            <div
              key={lineNumber}
              ref={el => {
                if (el) lineRefs.current.set(lineNumber, el);
                else lineRefs.current.delete(lineNumber);
              }}
              className={`grid grid-cols-[3.25rem_minmax(0,1fr)] pr-4 ${
                isActiveLine ? 'bg-accent/10' : 'hover:bg-white/[0.025]'
              }`}
            >
              <span
                aria-hidden="true"
                className="select-none pr-3 text-right tabular-nums text-faint"
              >
                {lineNumber}
              </span>
              <code className={wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'}>
                {lineText ? renderLineWithSearch(tokens, searchQuery, isActiveLine) : ' '}
              </code>
            </div>
          );
        })}

        {truncated && (
          <p className="px-4 pt-3 text-xs text-faint">Showing the first 4,000 lines.</p>
        )}
      </div>
    </section>
  );
}
