import { useEffect, useRef, useState } from 'react';
import { isNative, type BrowserState } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';

/**
 * The research browser as the panel sees it: the main process's tab state, the address bar, and the page's
 * place on screen. The live page is a native layer drawn above the app, so it is swapped for a still image
 * while a menu or dialog covers it.
 */
export function useBrowserPanel({ showing, obscured, projectPath, thread, running, setError }: {
  showing: boolean; obscured: boolean; projectPath?: string; thread: string; running: boolean; setError: (message: string) => void;
}) {
  const [browserState, setBrowserState] = useState<BrowserState>();
  const [address, setAddress] = useState('');
  const [addressFocused, setAddressFocused] = useState(false);
  const [hasPage, setHasPage] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [snapshot, setSnapshot] = useState('');
  const [busy, setBusy] = useState(false);
  const pageHidden = obscured || menuOpen || !hasPage;
  const addressInput = useRef<HTMLInputElement | null>(null);
  const guest = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isNative || projectPath) return;
    const updateBrowser = (state: BrowserState) => {
      setBrowserState(state);
      setBusy(state.loading);
      setHasPage(Boolean(state.url && state.url !== 'about:blank'));
      if (document.activeElement !== addressInput.current) setAddress(state.url === 'about:blank' ? '' : state.url);
    };
    const unsubscribe = window.commandwork!.onBrowser(updateBrowser);
    void window.commandwork!.browser({ action: 'state' }).then(value => updateBrowser(value as BrowserState)).catch(e => setError(errorMessage(e)));
    const view = pageHidden ? null : guest.current;
    const update = () => {
      const r = view?.getBoundingClientRect();
      void window.commandwork!.browser({
        action: 'bounds',
        bounds: r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : { x: 0, y: 0, width: 0, height: 0 }
      });
    };
    const observer = new ResizeObserver(update);
    if (view) observer.observe(view);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      unsubscribe();
      window.removeEventListener('resize', update);
      void window.commandwork!.browser({ action: 'bounds', bounds: { x: 0, y: 0, width: 0, height: 0 } });
    };
  // showing: the page's place is re-measured when the browser tab comes and goes.
  }, [showing, pageHidden, projectPath, thread, running, setError]);

  // Pushed updates can be missed while a chat is starting; while the agent works, re-read the tab list.
  useEffect(() => {
    if (!isNative || projectPath || !running) return;
    const id = window.setInterval(() => {
      void window.commandwork!.browser({ action: 'state' }).then(value => {
        const state = value as BrowserState;
        setBrowserState(state);
        setHasPage(Boolean(state.url && state.url !== 'about:blank'));
      }).catch(() => {});
    }, 1500);
    return () => window.clearInterval(id);
  }, [projectPath, running]);

  async function toggleBrowserMenu(open: boolean) {
    if (open && hasPage) {
      const image = await window.commandwork!.browser({ action: 'snapshot' }).catch(() => '');
      setSnapshot(typeof image === 'string' ? image : '');
    }
    if (!open) setSnapshot('');
    setMenuOpen(open);
  }

  function navigateUrl(rawInput: string) {
    try {
      const raw = rawInput.trim();
      if (!raw) return;
      let target = raw;
      if (!/^https?:\/\//i.test(raw)) {
        if (raw.includes('.') && !raw.includes(' ')) {
          target = 'https://' + raw;
        } else {
          target = 'https://duckduckgo.com/?q=' + encodeURIComponent(raw);
        }
      }
      const next = new URL(target);
      if (!['https:', 'http:'].includes(next.protocol)) throw Error();
      setError('');
      setHasPage(true);
      setAddress(next.href);
      void window.commandwork?.browser({ action: 'navigate', url: next.href }).catch(e => setError(errorMessage(e)));
    } catch {
      setError('Enter a valid website address.');
    }
  }

  return {
    browserState, address, setAddress, addressFocused, setAddressFocused, hasPage, menuOpen, snapshot, busy, pageHidden,
    addressInput, guest, toggleBrowserMenu, navigateUrl,
  };
}

export type BrowserPanel = ReturnType<typeof useBrowserPanel>;
