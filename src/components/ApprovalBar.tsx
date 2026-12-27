import { useState } from 'react';
import { FolderOpen, ShieldCheck, SquareTerminal } from 'lucide-react';
import type { PermissionRequest } from '@/lib/types';
import { cn } from '@/lib/utils';
import { respondPermission } from '@/state/actions';
import { useAppState } from '@/state/store';
import { connectorInfo } from '@/lib/connector-catalog';
import { Logo } from './connectors/Logo';

/** One plain sentence on what the app wants, without tool names or paths. */
function sentence(request: PermissionRequest, label: string) {
  const type = request.app?.type;
  if (request.risk === 'destructive-command') return 'Wants to run something that deletes or overwrites.';
  if (request.risk === 'outside-workspace') return type === 'programs' ? "Wants to run something outside this chat's folder." : "Wants to change files outside this chat's folder.";
  if (request.risk === 'permission-config') return 'Wants to change its own permission settings.';
  if (request.risk === 'ask-rule') return 'Wants to do something you asked to approve first.';
  if (type === 'files') return 'Wants to change your files.';
  if (type === 'programs') return 'Wants to run a program on your PC.';
  return `Wants to use ${label}.`;
}

/** "Gmail, Excel and your Downloads folder": plain names, joined the way people say them. */
function accessList(access: { apps: string[]; folders: string[] }) {
  const names = [
    ...access.apps.map(app => connectorInfo(app).label),
    ...access.folders.map(folder => `your ${folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || folder} folder`),
  ];
  return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0] ?? '';
}

/** The pending approval, shown above the message box. One answer covers everything that app does. */
export function ApprovalBar() {
  const { permissions, newDraft } = useAppState();
  const [answering, setAnswering] = useState<number>();
  const request = newDraft ? undefined : permissions[0];
  if (!request) return null;
  const app = request.app;
  const info = app?.type === 'connector' ? connectorInfo(app.name) : { label: app?.name ?? 'CommandWork', domain: undefined };
  const Icon = app?.type === 'files' ? FolderOpen : app?.type === 'programs' ? SquareTerminal : ShieldCheck;
  const busy = answering === request.id;
  const answer = (choice: 'chat' | 'always' | 'reject') => {
    setAnswering(request.id);
    void respondPermission(request.id, choice);
  };
  const pill = 'h-8 rounded-full px-4 text-xs font-medium transition-colors disabled:opacity-40';

  if (request.kind === 'access' && request.access) return (
    <div role="alertdialog" aria-label="Access for this task"
      className="cw-fade mb-2 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-border-strong bg-card px-4 py-3 shadow-lg shadow-black/40">
      <p className="min-w-0 flex-1 truncate text-[13px] text-text">Use {accessList(request.access)} for this task?</p>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" disabled={busy} onClick={() => answer('reject')}
          className={cn(pill, 'bg-white/[0.08] text-text hover:bg-white/[0.14]')}>Don't allow</button>
        <button type="button" disabled={busy} onClick={() => answer('chat')}
          className={cn(pill, 'bg-text text-canvas hover:opacity-90')}>Allow</button>
      </div>
    </div>
  );

  return (
    <div role="alertdialog" aria-label={`${info.label} needs your approval`}
      className="cw-fade mb-2 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-border-strong bg-card px-4 py-3 shadow-lg shadow-black/40">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {app?.type === 'connector'
          ? <Logo domain={info.domain} label={info.label} />
          : <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.06] ring-1 ring-white/[0.06]"><Icon className="size-4 text-mutedtext" aria-hidden="true" /></div>}
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-text">
            {info.label}
            {permissions.length > 1 && <span className="ml-2 text-[11px] font-normal tabular-nums text-faint">1 of {permissions.length}</span>}
          </p>
          <p className="truncate text-xs text-mutedtext">{sentence(request, info.label)}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" disabled={busy} onClick={() => answer('chat')}
          className={cn(pill, 'bg-white/[0.08] text-text hover:bg-white/[0.14]')}>Allow for this chat</button>
        <button type="button" disabled={busy} onClick={() => answer('always')}
          className={cn(pill, 'bg-text text-canvas hover:opacity-90')}>Always allow</button>
        <button type="button" disabled={busy} onClick={() => answer('reject')}
          className={cn(pill, 'border border-danger/60 text-danger hover:bg-danger/10')}>Reject</button>
      </div>
    </div>
  );
}
