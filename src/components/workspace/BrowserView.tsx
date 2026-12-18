import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink, MoreHorizontal, Pencil, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { isNative } from '@/lib/bridge';
import { cancel } from '@/state/actions';
import { useAppState } from '@/state/store';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import type { BrowserPanel } from './useBrowserPanel';

/** Chromium's load errors in plain words. */
function pageProblem(code: string) {
  if (/NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE/.test(code)) return 'The site could not be found. Check the address.';
  if (/INTERNET_DISCONNECTED|NETWORK_CHANGED/.test(code)) return 'You seem to be offline.';
  if (/TIMED_OUT/.test(code)) return 'The site took too long to answer.';
  if (/CONNECTION_(REFUSED|RESET|CLOSED|FAILED)/.test(code)) return 'The site refused the connection.';
  if (/CERT|SSL/.test(code)) return "The site's security certificate is not valid.";
  if (/BLOCKED/.test(code)) return 'This page is blocked.';
  return 'The page failed to load.';
}

const formatDomain = (raw: string) => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return parsed.hostname.replace(/^www\./, '') + (parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '');
  } catch {
    return trimmed;
  }
};

/** A browser page: address bar, actions menu, hand-off and load-error strips, and the live page's place. */
export function BrowserView({ panel, setError }: { panel: BrowserPanel; setError: (message: string) => void }) {
  const { running, items } = useAppState();
  const [copied, setCopied] = useState(false);
  const { browserState, address, setAddress, addressFocused, setAddressFocused, hasPage, menuOpen, snapshot, busy, pageHidden, addressInput, guest, toggleBrowserMenu, navigateUrl } = panel;
  const activeBrowserTool = [...items].reverse().find(
    item => item.kind === 'tool' && item.title.includes('commandwork_browser') && ['pending', 'in_progress'].includes(item.status)
  );

  return (
  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <form
      className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-2.5"
      onSubmit={e => {
        e.preventDefault();
        addressInput.current?.blur();
        navigateUrl(address);
      }}
    >
      <div className="flex h-7 shrink-0 items-center rounded-full border border-white/[0.08] bg-white/[0.04] px-1">
        <button
          type="button"
          className="rounded-full p-1 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text disabled:pointer-events-none disabled:opacity-30"
          aria-label="Back"
          title="Back"
          disabled={!browserState?.canGoBack}
          onClick={() => window.commandwork?.browser({ action: 'back' })}
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <button
          type="button"
          className="rounded-full p-1 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text disabled:pointer-events-none disabled:opacity-30"
          aria-label="Forward"
          title="Forward"
          disabled={!browserState?.canGoForward}
          onClick={() => window.commandwork?.browser({ action: 'forward' })}
        >
          <ArrowRight className="size-3.5" />
        </button>
        <span className="mx-0.5 h-3.5 w-px bg-white/[0.08]" aria-hidden="true" />
        {busy ? (
          <button
            type="button"
            className="rounded-full p-1 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text"
            aria-label="Stop loading"
            title="Stop loading"
            onClick={() => window.commandwork?.browser({ action: 'stop' })}
          >
            <X className="size-3.5" />
          </button>
        ) : (
          <button
            type="button"
            className="rounded-full p-1 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text"
            aria-label="Reload"
            title="Reload"
            onClick={() => { setError(''); window.commandwork?.browser({ action: 'reload' }); }}
          >
            <RotateCcw className="size-3.5" />
          </button>
        )}
      </div>

      <div className="flex h-7 min-w-0 flex-1 items-center rounded-full border border-white/[0.08] bg-white/[0.04] px-3 focus-within:border-white/25 focus-within:bg-white/[0.06]">
        <input
          ref={addressInput}
          aria-label="Website address"
          className={`min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-faint ${
            addressFocused ? 'text-left text-text' : 'text-center text-text/90'
          }`}
          placeholder="Search or enter URL"
          value={addressFocused ? address : (formatDomain(address) || '')}
          onFocus={() => {
            setAddressFocused(true);
            requestAnimationFrame(() => addressInput.current?.select());
          }}
          onBlur={() => {
            setAddressFocused(false);
            setAddress(browserState?.url && browserState.url !== 'about:blank' ? browserState.url : '');
          }}
          onChange={e => setAddress(e.target.value)}
        />
      </div>

      <Popover open={menuOpen} onOpenChange={open => void toggleBrowserMenu(open)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Browser actions"
            title="Browser actions"
            className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text"
          >
            <MoreHorizontal className="size-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-48 p-1">
          <button
            type="button"
            disabled={!address}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-white/10 disabled:opacity-40"
            onClick={() => {
              void navigator.clipboard.writeText(address).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }, () => setError('Could not copy the address.'));
            }}
          >
            {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            <span>{copied ? 'Copied URL' : 'Copy URL'}</span>
          </button>
          <button
            type="button"
            disabled={!address}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-white/10 disabled:opacity-40"
            onClick={() => {
              const target = address.includes('://') ? address : `https://${address}`;
              void window.commandwork?.browser({ action: 'openExternal', url: target });
            }}
          >
            <ExternalLink className="size-3.5" />
            <span>Open in external browser</span>
          </button>
          {running && activeBrowserTool && (
            <>
              <div className="my-1 border-t border-white/[0.08]" />
              {!browserState?.handoff && (
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-accent hover:bg-accent/10"
                  onClick={() => void window.commandwork?.browser({ action: 'takeOver' })}
                >
                  <Pencil className="size-3.5" />
                  <span>Take over browser</span>
                </button>
              )}
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-danger hover:bg-danger/10"
                onClick={() => { void cancel(); void window.commandwork?.browser({ action: 'stop' }); }}
              >
                <X className="size-3.5" />
                <span>Stop agent</span>
              </button>
            </>
          )}
        </PopoverContent>
      </Popover>
    </form>

    {browserState?.handoff && (
      <div className="flex items-center justify-between gap-2 border-b border-accent/25 bg-accent/10 px-3 py-1.5 text-xs">
        <span className="min-w-0 truncate text-text">You have browser control — finish your action, then resume.</span>
        <button
          type="button"
          onClick={() => void window.commandwork?.browser({ action: 'resumeAgent' })}
          className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-[11.5px] font-medium text-[#0a0a0a] hover:bg-white"
        >
          Resume agent
        </button>
      </div>
    )}

    {browserState?.error && (
      // A page that failed to load is the page's problem, so it is reported in the browser, like a browser would.
      <div role="status" className="flex items-center justify-between gap-2 border-b border-border bg-surface px-3 py-1.5 text-xs">
        <span className="min-w-0 truncate text-mutedtext"><span className="text-text">Can't reach this page.</span> {pageProblem(browserState.error)}</span>
        <button type="button" aria-label="Try again" title="Try again" onClick={() => void window.commandwork?.browser({ action: 'reload' })}
          className="grid size-6 shrink-0 place-items-center rounded-md text-mutedtext hover:bg-white/[0.08] hover:text-text">
          <RotateCcw className="size-3.5" />
        </button>
      </div>
    )}

    <div className="relative min-h-0 flex-1">
      {pageHidden && snapshot && <img src={snapshot} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover object-left-top" />}
      {isNative ? <div ref={guest} className="h-full w-full" aria-label="Research browser" /> : <p className="p-6 text-xs text-mutedtext">Open the desktop app to browse.</p>}
      {!hasPage && !busy && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-surface px-5 text-center">
          <p className="text-[13px] font-medium text-mutedtext">Browser</p>
          <p className="max-w-xs text-[11.5px] text-faint">Enter a URL or search query above to browse side-by-side.</p>
          <button
            type="button"
            className="mt-2 rounded-md border border-white/[0.1] bg-white/[0.04] px-3 py-1 text-xs text-text hover:bg-white/[0.08]"
            onClick={() => addressInput.current?.focus()}
          >
            Enter URL
          </button>
        </div>
      )}
    </div>
  </div>
  );
}
