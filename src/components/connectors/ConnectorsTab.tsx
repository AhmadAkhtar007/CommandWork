import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MoreHorizontal, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { CATEGORIES, catalog, GOOGLE_SETUP, type Category } from '@/lib/connector-catalog';
import { request } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';
import { useAppState } from '@/state/store';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Logo } from './Logo';
import type { PageStatus } from './status';

type Connector = { name: string; transport?: 'http' | 'stdio'; signIn?: 'valid' | 'expired' | 'missing' | 'unknown' };
type ConnectorFilter = 'all' | 'installed';

const signInLabels: Record<NonNullable<Connector['signIn']>, string> = {
  valid: 'Connected',
  expired: 'Sign-in expired',
  missing: 'Needs sign-in',
  unknown: 'Status unknown',
};

/** Connectors: the catalog by group, what is installed, Google's one-time setup and adding an unlisted one. */
export function ConnectorsTab({ query, setQuery, custom, setCustom, refresh, status, search, banners }: {
  query: string; setQuery: (query: string) => void; custom: boolean; setCustom: (open: boolean) => void;
  refresh: number; status: PageStatus; search: ReactNode; banners: ReactNode;
}) {
  const { items: transcript, sessionId, newDraft } = useAppState();
  const { busy, setBusy, setError, setNotice } = status;
  const [items, setItems] = useState<Connector[]>([]);
  const [filter, setFilter] = useState<ConnectorFilter>('all');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [customKind, setCustomKind] = useState<'web' | 'local'>('web');
  const [headers, setHeaders] = useState('');
  const [command, setCommand] = useState('');
  const [env, setEnv] = useState('');
  const [googleReady, setGoogleReady] = useState<boolean>();
  const [googleOpen, setGoogleOpen] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');

  useEffect(() => {
    let current = true;
    void request<{ saved: boolean }>('connectors:googleKey').then(result => { if (current) setGoogleReady(result.saved); }, () => {});
    void request<Connector[]>('connectors:list')
      .then(list => { if (current) setItems(list); })
      .catch(reason => { if (current) setError(errorMessage(reason)); })
      .finally(() => { if (current) setBusy(''); });
    return () => { current = false; };
  }, [setBusy, setError]);
  // The page's refresh button.
  useEffect(() => {
    if (!refresh) return;
    void request<Connector[]>('connectors:list').then(setItems, reason => setError(errorMessage(reason))).finally(() => setBusy(''));
  }, [refresh]); // oxlint-disable-line react-hooks/exhaustive-deps -- keyed on the button press alone.

  async function saveGoogleKey() {
    setError('');
    setBusy('Saving Google key');
    try {
      await request('connectors:saveGoogleKey', { clientId, clientSecret });
      setGoogleReady(true);
      setGoogleOpen(false);
      setClientId(''); setClientSecret('');
      setNotice('Google is set up. Add any Google product below; each asks you to sign in once.');
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(''); }
  }

  async function changeConnector(action: 'add' | 'auth' | 'remove', targetName: string, targetUrl?: string, extra: Record<string, string> = {}) {
    setError('');
    setNotice('');
    setBusy(action === 'auth' ? 'Waiting for sign-in' : action === 'remove' ? 'Removing connector' : 'Adding connector');
    try {
      setItems(await request<Connector[]>('connectors:' + action, { name: targetName, url: targetUrl, ...extra }));
      setCustom(false);
      setName(''); setUrl(''); setHeaders(''); setCommand(''); setEnv('');
      setNotice(action === 'remove'
        ? 'Connector removed. Reopen CommandWork to apply changes to active sessions.'
        : 'Setup finished. Reopen CommandWork to load changes into its sessions.');
    } catch (reason) {
      setError(errorMessage(reason));
      try { setItems(await request<Connector[]>('connectors:list')); } catch { /* Keep last known list. */ }
    } finally {
      setBusy('');
    }
  }

  const allRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mapped = [
      ...catalog.map(entry => ({
        ...entry,
        installed: items.find(item => item.name.toLowerCase() === entry.name),
      })),
      ...items
        .filter(item => !catalog.some(entry => entry.name === item.name.toLowerCase()))
        .map(item => ({
          name: item.name,
          label: item.name,
          description: item.transport === 'stdio' ? 'A program on this PC' : 'Added by you',
          category: 'Added by you' as Category | 'Added by you',
          url: '',
          domain: undefined as string | undefined,
          note: undefined as string | undefined,
          installed: item,
        })),
    ];
    return mapped.filter(row => {
      if (filter === 'installed' && !row.installed) return false;
      if (!q) return true;
      return (row.label + ' ' + row.description + ' ' + row.category).toLowerCase().includes(q);
    });
  }, [items, filter, query]);

  const installedCount = items.length;

  const groupedSections = useMemo(() => {
    if (filter === 'installed') {
      return allRows.length ? [{ title: 'Installed', rows: allRows }] : [];
    }
    return [...CATEGORIES, 'Added by you' as const]
      .map(cat => ({ title: cat, rows: allRows.filter(r => r.category === cat) }))
      .filter(section => section.rows.length > 0);
  }, [allRows, filter]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-text">Connectors</h1>
          <p className="mt-1 text-sm text-mutedtext">Connect external apps and tools to your workspace.</p>
        </div>
          <div className="inline-flex rounded-full border border-white/[0.08] bg-white/[0.03] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${
                filter === 'all' ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('installed')}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${
                filter === 'installed' ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text'
              }`}
            >
              Installed{installedCount > 0 ? ` (${installedCount})` : ''}
            </button>
          </div>
      </div>

      {search}

      {custom && (
        <form
          className="mt-5 space-y-3 rounded-xl border border-white/[0.08] bg-surface p-4"
          onSubmit={e => {
            e.preventDefault();
            void changeConnector('add', name.trim(), customKind === 'web' ? url.trim() : undefined,
              customKind === 'web' ? { headers } : { command, env });
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-text">Add a connector that isn't listed</p>
            <div role="radiogroup" aria-label="Kind of connector" className="inline-flex rounded-full border border-white/[0.08] bg-white/[0.03] p-0.5 text-xs">
              {([['web', 'Web address'], ['local', 'Program on this PC']] as const).map(([kind, label]) => (
                <button key={kind} type="button" role="radio" aria-checked={customKind === kind} onClick={() => setCustomKind(kind)}
                  className={`rounded-full px-3 py-1 font-medium transition-colors ${customKind === kind ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-mutedtext">
              Name
              <input required placeholder="e.g. zendesk" value={name} onChange={e => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 text-xs text-text outline-none focus:border-accent" />
            </label>
            {customKind === 'web' ? (
              <label className="block text-xs text-mutedtext">
                Address
                <input type="url" required placeholder="https://mcp.example.com/mcp" value={url} onChange={e => setUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 text-xs text-text outline-none focus:border-accent" />
              </label>
            ) : (
              <label className="block text-xs text-mutedtext">
                Command
                <input required placeholder="npx -y @example/mcp-server" value={command} onChange={e => setCommand(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 text-xs text-text outline-none focus:border-accent" />
              </label>
            )}
          </div>
          <label className="block text-xs text-mutedtext">
            {customKind === 'web' ? 'Headers, if the service gives you a key (optional)' : 'Settings, if the program needs a key (optional)'}
            <textarea rows={2} value={customKind === 'web' ? headers : env} onChange={e => (customKind === 'web' ? setHeaders : setEnv)(e.target.value)}
              placeholder={customKind === 'web' ? 'Authorization: Bearer your-key' : 'API_KEY=your-key'}
              className="mt-1 w-full resize-none rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 font-mono text-xs text-text outline-none focus:border-accent" />
          </label>
          <p className="text-[11px] text-faint">
            {customKind === 'web' ? 'Most services sign you in through their own page; leave headers empty unless they gave you a key.' : 'Runs on your PC with your permissions. Only add programs you trust.'}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCustom(false)}
              className="rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-mutedtext hover:bg-white/[0.05] hover:text-text">Cancel</button>
            <button type="submit" disabled={Boolean(busy)}
              className="rounded-lg bg-text px-3.5 py-1.5 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-40">Add connector</button>
          </div>
        </form>
      )}

      {banners}

      {googleReady === false && (googleOpen || (filter === 'all' && !query.trim())) && (
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-text">Set up Google once</h2>
              <p className="mt-1 text-xs leading-relaxed text-mutedtext">
                Google asks each person to create their own sign-in key. It takes about two minutes, and then every Google product below connects with one click.
              </p>
            </div>
            {!googleOpen && (
              <button type="button" onClick={() => setGoogleOpen(true)} className="rounded-full bg-text px-3.5 py-1.5 text-xs font-medium text-canvas hover:opacity-90">Start</button>
            )}
          </div>
          {googleOpen && (
            <form className="mt-4 space-y-3" onSubmit={event => { event.preventDefault(); void saveGoogleKey(); }}>
              <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-mutedtext">
                <li><a href={GOOGLE_SETUP} target="_blank" rel="noreferrer" className="text-text underline underline-offset-2">Open Google's quick setup</a> and sign in with the Google account you work in.</li>
                <li>Follow its steps. It creates a private project and a sign-in key that only you use.</li>
                <li>Copy the client ID and client secret it shows, and paste them here.</li>
              </ol>
              <div className="grid gap-2 sm:grid-cols-2">
                <input required aria-label="Client ID" placeholder="Client ID (…apps.googleusercontent.com)" value={clientId} onChange={event => setClientId(event.target.value)}
                  className="rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 text-xs text-text outline-none placeholder:text-faint focus:border-accent" />
                <input required type="password" aria-label="Client secret" placeholder="Client secret" value={clientSecret} onChange={event => setClientSecret(event.target.value)}
                  className="rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 text-xs text-text outline-none placeholder:text-faint focus:border-accent" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setGoogleOpen(false)} className="rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-mutedtext hover:text-text">Cancel</button>
                <button type="submit" disabled={Boolean(busy)} className="rounded-lg bg-text px-3.5 py-1.5 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-40">Save</button>
              </div>
              <p className="text-[11px] text-faint">Kept only on this PC. Google may show an "unverified app" screen when you sign in; that's your own project, so continue.</p>
            </form>
          )}
        </div>
      )}

        <>
          <div className="mt-7 space-y-8">
            {groupedSections.map(section => (
              <section key={section.title}>
                <h2 className="mb-3 text-sm font-medium text-mutedtext">{section.title}</h2>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-x-6 md:gap-y-2.5">
                  {section.rows.map(item => {
                    const needsGoogle = item.category === 'Google Workspace' && !googleReady;
                    const namespace = 'mcp__' + item.name.toLowerCase() + '__';
                    const used = sessionId && !newDraft && transcript.some(
                      entry => entry.kind === 'tool' && entry.status === 'completed' && entry.title.toLowerCase().startsWith(namespace),
                    );
                    const signIn = item.installed?.signIn ?? 'unknown';

                    return (
                      <div
                        key={item.name}
                        className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-white/[0.04]"
                      >
                        <Logo domain={item.domain} label={item.label} />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-[13.5px] font-medium text-text">{item.label}</p>
                            {item.installed && (
                              <span className={`shrink-0 text-[10.5px] ${signIn === 'valid' ? 'text-emerald-400' : 'text-amber-300'}`}>
                                {signInLabels[signIn]}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-mutedtext">
                            {used ? 'Active in current chat' : item.note && !item.installed ? `${item.description} ${item.note}` : item.description}
                          </p>
                        </div>

                        {!item.installed ? (
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            aria-label={`Add ${item.label}`}
                            title={`Add ${item.label}`}
                            onClick={() => { if (needsGoogle) { setGoogleOpen(true); setFilter('all'); setQuery(''); } else void changeConnector('add', item.name, item.url); }}
                            className="rounded-md p-1.5 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text disabled:opacity-40"
                          >
                            <Plus className="size-4" />
                          </button>
                        ) : (
                          <div className="flex shrink-0 items-center gap-1">
                            {signIn !== 'valid' && (
                              <button
                                type="button"
                                disabled={Boolean(busy)}
                                onClick={() => void changeConnector('auth', item.installed!.name, item.url)}
                                className="rounded-full border border-white/[0.12] px-2.5 py-1 text-[11.5px] font-medium text-text transition-colors hover:bg-white/[0.08] disabled:opacity-40"
                              >
                                Sign in
                              </button>
                            )}
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={`Actions for ${item.label}`}
                                  className="rounded-md p-1.5 text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text"
                                >
                                  <MoreHorizontal className="size-4" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent align="end" className="w-40 p-1">
                                {item.installed.transport !== 'stdio' && (
                                  <button
                                    type="button"
                                    disabled={Boolean(busy)}
                                    onClick={() => void changeConnector('auth', item.installed!.name, item.url)}
                                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-mutedtext hover:bg-white/[0.06] hover:text-text"
                                  >
                                    <RefreshCw className="size-3.5" />
                                    <span>Re-authenticate</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={Boolean(busy)}
                                  onClick={() => void changeConnector('remove', item.installed!.name)}
                                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-danger hover:bg-white/[0.06]"
                                >
                                  <Trash2 className="size-3.5" />
                                  <span>Remove</span>
                                </button>
                              </PopoverContent>
                            </Popover>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          {!allRows.length && (
            <p className="mt-10 text-center text-sm text-mutedtext">
              {filter === 'installed' ? 'No connectors installed yet.' : 'No matching connectors.'}
            </p>
          )}
        </>
    </>
  );
}
