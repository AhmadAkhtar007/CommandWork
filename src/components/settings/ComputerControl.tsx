import { Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { connectorInfo } from '@/lib/connector-catalog';
import { isNative, request } from '@/lib/bridge';
import { cn } from '@/lib/utils';
import { Card, Row, Toggle } from './parts';
import { iconButton, type Fail } from './helpers';

/** What the assistant may use, apps it must never touch, and what is always allowed. */
type ControlSettings = { browser: boolean; desktop: boolean; blockedApps: string[] };

// "Always allow" is saved per app (app:files, app:programs, app:<connector>) or per tool (mcp__<server>__<tool>).
// Tools are listed under the app they belong to, in plain words, and revoked together.
const OWN_TOOLS: Record<string, string> = { commandwork_desktop: 'Desktop apps', commandwork_browser: 'Browser' };
function approvalName(key: string) {
  if (key === 'app:files') return 'Files';
  if (key === 'app:programs') return 'Programs';
  if (key.startsWith('app:')) return connectorInfo(key.slice(4)).label;
  const server = /^mcp__(.+?)__/.exec(key)?.[1];
  return server ? OWN_TOOLS[server] ?? connectorInfo(server).label : key;
}
function groupApprovals(keys: string[]) {
  const groups = new Map<string, string[]>();
  for (const key of keys) groups.set(approvalName(key), [...(groups.get(approvalName(key)) ?? []), key]);
  return [...groups].map(([name, members]) => ({ name, keys: members }));
}

export function ComputerControlSection({ fail }: { fail: Fail }) {
  const [approvals, setApprovals] = useState<string[]>();
  const [control, setControl] = useState<ControlSettings>();
  const [newBlocked, setNewBlocked] = useState('');
  useEffect(() => {
    if (!isNative) return;
    void request<string[]>('approvals:list').then(setApprovals, () => setApprovals([]));
    void request<ControlSettings>('settings:get').then(setControl, () => {});
  }, []);
  async function saveControl(patch: Partial<ControlSettings>) {
    try { setControl(await request<ControlSettings>('settings:set', patch)); }
    catch (reason) { fail(reason, 'This setting could not be saved.'); }
  }
  async function revoke(keys: string[]) {
    try { for (const key of keys) setApprovals(await request<string[]>('approvals:revoke', { key })); }
    catch (reason) { fail(reason, 'Could not revoke this approval.'); }
  }

  return (<>
      {!isNative ? <p className="text-xs text-mutedtext">Available in the desktop app.</p> : control && (<>
        <Card title="What the assistant may use">
          <Row label="Browser" description={control.browser ? 'Can open and work in web pages inside CommandWork.' : 'Off: research uses search and page reading only.'}>
            <Toggle label="Browser" checked={control.browser} onChange={next => void saveControl({ browser: next })} />
          </Row>
          <Row label="Desktop apps" description={control.desktop ? 'Can open your apps and folders and work in them, in the background where the app allows.' : 'Off: the assistant cannot see or touch your apps.'}>
            <Toggle label="Desktop apps" checked={control.desktop} onChange={next => void saveControl({ desktop: next })} />
          </Row>
        </Card>
        {control.desktop && (
          <Card title="Apps it must never touch">
            {control.blockedApps.map(name => (
              <div key={name} className="flex items-center justify-between gap-3 border-b border-border py-2.5">
                <span className="min-w-0 truncate text-xs text-text">{name}</span>
                <button type="button" aria-label={`Allow ${name} again`} title="Remove" className={iconButton}
                  onClick={() => void saveControl({ blockedApps: control.blockedApps.filter(item => item !== name) })}>
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            <form className="flex items-center gap-2 py-3" onSubmit={event => {
              event.preventDefault();
              if (!newBlocked.trim()) return;
              void saveControl({ blockedApps: [...control.blockedApps, newBlocked.trim()] });
              setNewBlocked('');
            }}>
              <input value={newBlocked} onChange={event => setNewBlocked(event.target.value)} placeholder="App name, e.g. Outlook" aria-label="App to block"
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/20 px-2.5 py-1.5 text-xs text-text outline-none placeholder:text-faint focus:border-accent" />
              <button type="submit" aria-label="Block app" title="Block" disabled={!newBlocked.trim()} className={cn(iconButton, 'border border-white/15 disabled:opacity-40')}>
                <Plus className="size-3.5" />
              </button>
            </form>
          </Card>
        )}
      </>)}
      <Card title="Always allowed">
        {!approvals?.length ? (
          <p className="py-4 text-xs text-faint">{approvals ? "Nothing yet. When you choose Always allow on a request, it's listed here." : isNative ? 'Loading…' : 'Available in the desktop app.'}</p>
        ) : groupApprovals(approvals).map(({ name, keys }) => (
          <div key={name} className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-b-0">
            <span className="min-w-0 truncate text-xs text-text">{name}</span>
            <button type="button" aria-label={`Revoke ${name}`} title="Revoke" className={iconButton} onClick={() => void revoke(keys)}>
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </Card>
    </>);
}
