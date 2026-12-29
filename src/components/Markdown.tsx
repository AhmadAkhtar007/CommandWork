import { Check, Code2, Copy, Eye, Globe } from 'lucide-react';
import { memo, useEffect, useId, useMemo, useState } from 'react';
import type * as React from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { isNative } from '@/lib/bridge';
import { setState } from '@/state/store';
import { cn } from '@/lib/utils';
import { splitSources, type Source } from '@/lib/sources';

let mermaidLoader: Promise<typeof import('mermaid').default> | null = null;
let shikiLoader: Promise<typeof import('shiki/bundle/web')> | null = null;

function loadShiki() {
  if (!shikiLoader) {
    shikiLoader = import('shiki/bundle/web');
  }
  return shikiLoader;
}

function loadMermaid() {
  if (!mermaidLoader) {
    mermaidLoader = import('mermaid').then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        fontFamily: 'Geist Variable, ui-sans-serif, system-ui, sans-serif',
        themeVariables: {
          background: '#0b0b0b',
          primaryColor: '#161618',
          primaryTextColor: '#ebebeb',
          primaryBorderColor: '#2b2b30',
          lineColor: '#6f6f74',
          secondaryColor: '#121214',
          tertiaryColor: '#1a1526',
          textColor: '#ebebeb',
          mainBkg: '#161618',
          nodeBorder: '#2b2b30',
          clusterBkg: '#0f0f11',
          clusterBorder: '#2b2b30',
          edgeLabelBackground: '#0b0b0b',
        },
      });
      return mermaid;
    });
  }
  return mermaidLoader;
}

function MermaidBlock({ code }: { code: string }) {
  const rawId = useId();
  const renderId = 'cw-mermaid-' + rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const [svg, setSvg] = useState<string>('');
  const [failed, setFailed] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadMermaid()
      .then(async (mermaid) => {
        const { svg: rendered } = await mermaid.render(renderId, code.trim());
        if (!cancelled) {
          setFailed(false);
          setSvg(rendered);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSvg('');
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [code, renderId]);

  async function copy() {
    // Only confirm when the clipboard write actually worked.
    if (!(await navigator.clipboard.writeText(code).then(() => true, () => false))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (failed && !svg) {
    return <CodeBlock language="mermaid" code={code} />;
  }

  return (
    <div className="my-3 overflow-hidden rounded-md border border-border bg-[#0d0d0f]">
      <div className="flex h-7 items-center justify-between border-b border-border bg-surface/60 px-2.5">
        <span className="font-mono text-[10.5px] uppercase tracking-wide text-faint">mermaid</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSource((prev) => !prev)}
            className="flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] text-faint transition-colors hover:bg-white/5 hover:text-text"
            aria-label={showSource ? 'Show diagram' : 'Show source'}
          >
            {showSource ? <Eye className="size-3" /> : <Code2 className="size-3" />}
            <span>{showSource ? 'Diagram' : 'Source'}</span>
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            className="flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] text-faint transition-colors hover:bg-white/5 hover:text-text"
            aria-label={copied ? 'Copied' : 'Copy diagram source'}
          >
            {copied ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      {showSource || !svg ? (
        <pre className="cw-scroll overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed text-text">
          <code>{code}</code>
        </pre>
      ) : (
        <div
          className="cw-scroll flex justify-center overflow-x-auto bg-[#0b0b0b] p-4 [&_svg]:max-w-full [&_svg]:h-auto"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
    </div>
  );
}

function toText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(toText).join('');
  const props = (node as React.ReactElement<{ children?: React.ReactNode }>).props;
  return toText(props?.children);
}

function fromPre(children: React.ReactNode) {
  const node = (Array.isArray(children) ? children[0] : children) as
    | React.ReactElement<{ className?: string; children?: React.ReactNode }>
    | undefined;
  const className = node?.props?.className ?? '';
  const match = /language-([\w+-]+)/.exec(className);
  return { language: match?.[1] ?? '', code: toText(node?.props?.children ?? children) };
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const [html, setHtml] = useState('');
  const trimmed = code.replace(/\n$/, '');

  useEffect(() => {
    let cancelled = false;
    if (!language) return;
    void loadShiki()
      .then(({ codeToHtml }) =>
        codeToHtml(trimmed, {
          lang: language.toLowerCase(),
          theme: 'github-dark-default',
        }),
      )
      .then((rendered) => {
        if (!cancelled) setHtml(rendered);
      })
      .catch(() => {
        if (!cancelled) setHtml('');
      });
    return () => {
      cancelled = true;
    };
  }, [language, trimmed]);

  async function copy() {
    // Only confirm when the clipboard write actually worked.
    if (!(await navigator.clipboard.writeText(code).then(() => true, () => false))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="my-3 overflow-hidden rounded-md border border-border bg-[#0d0d0f]">
      <div className="flex h-7 items-center justify-between border-b border-border bg-surface/60 px-2.5">
        <span className="font-mono text-[10.5px] uppercase tracking-wide text-faint">{language}</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] text-faint transition-colors hover:bg-white/5 hover:text-text"
          aria-label={copied ? 'Copied' : 'Copy code'}
        >
          {copied ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      {language && html ? (
        <div
          className="cw-scroll overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed [&_pre]:!m-0 [&_pre]:!border-0 [&_pre]:!bg-transparent [&_pre]:!p-0"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <pre className="cw-scroll overflow-x-auto p-3 font-mono text-[11.5px] leading-relaxed text-text">
          <code>{trimmed}</code>
        </pre>
      )}
    </div>
  );
}

function fileTarget(href: string) {
  try {
    const value = decodeURIComponent(href);
    if (/^(?:sandbox:|file:)/i.test(value)) {
      return value.replace(/^(?:sandbox:|file:\/\/)/i, '').replace(/^\/([a-z]:)/i, '$1');
    }
    if (/^[a-z]:[\\/]/i.test(value)) return value;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return null;
    return value.replace(/#L\d+(?:-L\d+)?$/, '');
  } catch {
    return null;
  }
}

function siteName(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

function openSource(event: React.MouseEvent, url: string) {
  if (!isNative || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  setState({ workspaceOpen: true, pendingUrl: url });
}

function SourcePills({ sources }: { sources: Source[] }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? sources : sources.slice(0, 4);
  // Two pills reading "news.crunchbase.com" say nothing; repeated sites show their article titles instead.
  const hosts = sources.map(source => siteName(source.url));
  const label = (source: Source) => hosts.filter(host => host === siteName(source.url)).length > 1 ? source.title : siteName(source.url);
  return (
    <div className="not-prose mt-3 flex flex-wrap items-center gap-1.5" aria-label="Sources">
      {shown.map(source => (
        <a key={source.url} href={source.url} target="_blank" rel="noreferrer" title={source.title}
          onClick={event => openSource(event, source.url)}
          className="cw-pill inline-flex h-6 max-w-56 items-center gap-1.5 rounded-full border border-border px-2.5 text-[11.5px] transition-colors hover:border-border-strong">
          <Globe className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{label(source)}</span>
        </a>
      ))}
      {!expanded && sources.length > 4 && (
        <button type="button" onClick={() => setExpanded(true)}
          className="inline-flex h-6 items-center rounded-full border border-border px-2.5 text-[11.5px] text-faint transition-colors hover:text-text">
          +{sources.length - 4}
        </button>
      )}
    </div>
  );
}

// Memoised so a streaming reply re-formats only itself, not every earlier answer in the chat.
export const Markdown = memo(function Markdown({ text, className, workspaceLinks = false, sourcePills = false }: { text: string; className?: string; workspaceLinks?: boolean; sourcePills?: boolean }) {
  const { body, sources } = sourcePills ? splitSources(text) : { body: text, sources: [] };
  // Kept stable: new functions here would make React rebuild every code block, diagram and link on each update.
  const components = useMemo<Components>(() => ({
    a({ children, href }) {
      const target = workspaceLinks && isNative && href ? fileTarget(href) : null;
      return target
        ? <button type="button" className="inline underline decoration-dotted underline-offset-4"
          onClick={() => setState({ workspaceOpen: true, selectedArtifact: target })}>{children}</button>
        : <a href={href ? defaultUrlTransform(href) : undefined} target="_blank" rel="noreferrer"
          onClick={event => {
            // Web links open in the panel's browser; Ctrl/Cmd-click still goes to the system browser.
            if (!isNative || !href || !/^https?:\/\//i.test(href) || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            setState({ workspaceOpen: true, pendingUrl: href });
          }}>{children}</a>;
    },
    pre({ children }) {
      const { language, code } = fromPre(children);
      if (language.toLowerCase() === 'mermaid') return <MermaidBlock code={code} />;
      return <CodeBlock language={language} code={code} />;
    },
    code({ children }) {
      return <code>{children}</code>;
    },
  }), [workspaceLinks]);
  return (
    <div className={cn('cw-md', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url, key) => workspaceLinks && key === 'href' && fileTarget(url) ? url : defaultUrlTransform(url)}
        components={components}
      >
        {body}
      </ReactMarkdown>
      {sources.length > 0 && <SourcePills sources={sources} />}
    </div>
  );
});
