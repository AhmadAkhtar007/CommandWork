import { useMemo, useState } from 'react';
import { Layers, Plug, Plus, RefreshCw, Search } from 'lucide-react';
import { ErrorCard } from './ErrorCard';
import { ConnectorsTab } from './connectors/ConnectorsTab';
import { SkillsTab } from './connectors/SkillsTab';
import type { PageStatus } from './connectors/status';

type PageMode = 'connectors' | 'skills';

/** The Connectors & Skills page: the toolbar, search and status shared by its two tabs. */
export function Connectors() {
  const [mode, setMode] = useState<PageMode>('connectors');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('Loading connectors');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [custom, setCustom] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const status = useMemo<PageStatus>(() => ({ busy, setBusy, setError, setNotice }), [busy]);
  function switchTo(next: PageMode) {
    setMode(next); setCustom(false); setQuery(''); setError(''); setNotice(''); setRefresh(0);
    setBusy(next === 'connectors' ? 'Loading connectors' : 'Loading skills');
  }

  const search = (
    <div className="relative mt-4 sm:hidden">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-mutedtext" aria-hidden="true" />
      <input
        aria-label={mode === 'connectors' ? 'Search connectors' : 'Search skills'}
        placeholder={mode === 'connectors' ? 'Search connectors' : 'Search skills'}
        value={query}
        onChange={e => setQuery(e.target.value)}
        className="w-full rounded-full border border-white/[0.1] bg-white/[0.03] py-1.5 pl-8 pr-3 text-xs text-text outline-none placeholder:text-faint focus:border-accent/70"
      />
    </div>
  );
  const banners = (<>
    {busy && <p role="status" className="mt-4 text-xs text-mutedtext">{busy}…</p>}
    {notice && <p role="status" className="mt-4 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-mutedtext">{notice}</p>}
    {error && <ErrorCard message={error} onDismiss={() => setError('')} />}
  </>);
  const tabProps = { query, custom, setCustom, refresh, status, search, banners };

  return (
    <section className="cw-scroll flex h-full flex-col overflow-y-auto bg-canvas text-text">
      {/* Top Toolbar */}
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-6 pt-5 pb-2">
        <div className="flex items-center gap-3">

          <div className="inline-flex rounded-full border border-white/[0.08] bg-white/[0.03] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => switchTo('connectors')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors ${
                mode === 'connectors' ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text'
              }`}
            >
              <Plug className="size-3" />
              <span>Connectors</span>
            </button>
            <button
              type="button"
              onClick={() => switchTo('skills')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors ${
                mode === 'skills' ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text'
              }`}
            >
              <Layers className="size-3" />
              <span>Skills</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-mutedtext" aria-hidden="true" />
            <input
              aria-label={mode === 'connectors' ? 'Search connectors' : 'Search skills'}
              placeholder={mode === 'connectors' ? 'Search connectors' : 'Search skills'}
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-52 rounded-full border border-white/[0.1] bg-white/[0.03] py-1.5 pl-8 pr-3 text-xs text-text outline-none transition-colors placeholder:text-faint focus:border-accent/70"
            />
          </div>

          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => { setBusy(mode === 'connectors' ? 'Refreshing connectors' : 'Refreshing skills'); setRefresh(count => count + 1); }}
            title={mode === 'connectors' ? 'Refresh connectors' : 'Refresh skills'}
            aria-label={mode === 'connectors' ? 'Refresh connectors' : 'Refresh skills'}
            className="rounded-full border border-white/[0.1] p-1.5 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text disabled:opacity-40"
          >
            <RefreshCw className={`size-3.5 ${busy.startsWith('Refreshing') ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => setCustom(v => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-text px-3.5 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Plus className="size-3.5" />
            <span>{custom ? 'Cancel' : mode === 'connectors' ? 'Add integration' : 'Add Skill'}</span>
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-4xl px-6 pt-4 pb-12">
        {mode === 'connectors'
          ? <ConnectorsTab {...tabProps} setQuery={setQuery} />
          : <SkillsTab {...tabProps} />}
      </div>
    </section>
  );
}
