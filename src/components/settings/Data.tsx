import { Archive, ArchiveRestore, FolderOpen, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clearLocalCache } from '@/lib/preferences';
import { isNative, request } from '@/lib/bridge';
import type { WorkspaceThread } from '@/lib/types';
import { basename, chatTitle, cn } from '@/lib/utils';
import { openWorkspaceThread, refreshOverview } from '@/state/actions';
import { setState, useAppState } from '@/state/store';
import { Card, Row } from './parts';
import { actionClass, iconButton, type Fail } from './helpers';
import type { WorkspaceProject } from '@/lib/types';

/** Chats folder, archived chats and the local cache. */
export function DataSection({ project: memoryProject, fail, close }: { project?: WorkspaceProject; fail: Fail; close: () => void }) {
  const { overview, cwd, sessionId, running } = useAppState();
  const [info, setInfo] = useState<{ version: string; chatsFolder: string }>();
  const [restoringId, setRestoringId] = useState('');
  const [cacheMessage, setCacheMessage] = useState('');
  useEffect(() => { if (isNative) void request<{ version: string; chatsFolder: string }>('app:info').then(setInfo, () => {}); }, []);
  const threads = overview?.threads ?? [];
  const archivedThreads = threads.filter(thread => Boolean(thread.archived)).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  async function restoreThread(thread: WorkspaceThread) {
    setRestoringId(thread.id);
    try {
      const { threads: next } = await request<{ threads: WorkspaceThread[] }>('thread:setArchived', {
        projectPath: thread.projectPath, sessionId: thread.id, archived: false,
      });
      setState(current => current.overview ? { overview: { ...current.overview, threads: next } } : {});
    } catch (reason) {
      fail(reason, 'Could not restore conversation.');
    } finally {
      setRestoringId('');
    }
  }

  return (<>
      {isNative && info && (
        <Card title="Files">
          {memoryProject && memoryProject.id !== 'chats' && sessionId && cwd === memoryProject.path && (
            <Row label="Import chats from this folder" description={`Adds Command Code chats already in ${memoryProject.name}'s folder to the sidebar.`}>
              <button type="button" className={actionClass} disabled={running}
                onClick={() => void request<{ count: number }>('project:importThreads').then(async () => { await refreshOverview(); }, reason => fail(reason, 'Could not import chats.'))}>Import</button>
            </Row>
          )}
          <Row label="Chats folder" description={info.chatsFolder}>
            <button type="button" aria-label="Open folder" title="Open folder" className={cn(iconButton, 'border border-white/15')}
              onClick={() => void request('app:openChatsFolder').catch(reason => fail(reason, 'Could not open the folder.'))}>
              <FolderOpen className="size-3.5" />
            </button>
          </Row>
        </Card>
      )}
      <Card title={`Archived chats${archivedThreads.length ? ` · ${archivedThreads.length}` : ''}`}>
        {archivedThreads.length === 0 ? (
          <div className="py-8 text-center">
            <Archive className="mx-auto mb-2 size-5 text-faint" aria-hidden="true" />
            <p className="text-xs text-faint">Chats you archive from the sidebar appear here.</p>
          </div>
        ) : archivedThreads.map(thread => {
          const title = chatTitle(thread);
          const projectName = overview?.projects.find(item => item.path === thread.projectPath)?.name ?? basename(thread.projectPath);
          const busy = restoringId === thread.id;
          return (
            <div key={`${thread.projectPath}:${thread.id}`} className="flex items-center justify-between gap-3 border-b border-border py-3 last:border-b-0">
              <button type="button" disabled={busy} className="min-w-0 flex-1 text-left" onClick={() => { close(); void openWorkspaceThread(thread.projectPath, thread.id, title); }}>
                <p className="truncate text-sm text-text hover:underline">{title}</p>
                <p className="mt-0.5 truncate text-xs text-mutedtext">{projectName}</p>
              </button>
              <button type="button" aria-label={`Restore ${title}`} title="Restore" disabled={busy} className={iconButton} onClick={() => void restoreThread(thread)}>
                <ArchiveRestore className="size-3.5" />
              </button>
            </div>
          );
        })}
      </Card>
      <Card title="Storage">
        <Row label="Clear local cache" description="Removes unsent drafts and saved transcript snapshots. Chats, projects and files stay.">
          <button type="button" aria-label="Clear local cache" title="Clear cache" className={cn(iconButton, 'border border-white/15')}
            onClick={() => { const count = clearLocalCache(); setCacheMessage(count ? `Cleared ${count} cached item${count === 1 ? '' : 's'}.` : 'Nothing to clear.'); }}>
            <Trash2 className="size-3.5" />
          </button>
        </Row>
        {cacheMessage && <p role="status" className="pb-3 text-xs text-mutedtext">{cacheMessage}</p>}
      </Card>
    </>);
}
