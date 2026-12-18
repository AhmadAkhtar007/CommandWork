import { useEffect, useState } from 'react';
import { isNative, request } from '@/lib/bridge';
import { Segmented } from './parts';
import { actionClass, type Fail } from './helpers';
import type { WorkspaceProject } from '@/lib/types';

/** How the assistant writes for you, everywhere or in one project. */
function TasteEditor({ project, onError }: { project?: { id: string; name: string }; onError: (reason: unknown) => void }) {
  const [profiles, setProfiles] = useState<{ global: string; project: string | null }>();
  const [scope, setScope] = useState<'global' | 'project'>('global');
  const [draft, setDraft] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    void request<{ global: string; project: string | null }>('taste:read', { projectId: project?.id })
      .then(value => { setProfiles(value); setDraft(value.global); }, onError);
  // Reloads only when the project changes; onError is a fresh function each render.
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!profiles) return null;
  const current = (scope === 'global' ? profiles.global : profiles.project) ?? '';
  async function save() {
    try {
      const next = await request<{ global: string; project: string | null }>('taste:save', { projectId: project?.id, scope, content: draft, expected: current });
      setProfiles(next);
      setSaved(true);
    } catch (reason) { onError(reason); }
  }
  return (
    <>
      <p className="px-1 text-xs leading-relaxed text-mutedtext">
        How you like work done: tone, formatting, how documents are laid out. CommandWork learns this from your corrections and edits, and you can change it here. One rule per line.
      </p>
      {project && (
        <Segmented label="Taste scope" value={scope} options={[{ value: 'global', label: 'Everywhere' }, { value: 'project', label: `Only in ${project.name}` }]}
          onChange={next => { setScope(next); setDraft((next === 'global' ? profiles.global : profiles.project) ?? ''); setSaved(false); }} />
      )}
      <textarea aria-label={scope === 'global' ? 'Taste everywhere' : 'Project taste'} value={draft} rows={12} maxLength={24000}
        placeholder={'- When writing emails, keep them under 120 words\n- When making slides, one idea per slide'}
        onChange={event => { setDraft(event.target.value); setSaved(false); }}
        className="w-full resize-y rounded-xl border border-border bg-card px-4 py-3 font-mono text-xs leading-relaxed text-text outline-none placeholder:text-faint focus:border-accent" />
      <div className="flex items-center justify-end gap-3">
        {saved && <span role="status" className="text-xs text-mutedtext">Saved</span>}
        <button type="button" className={actionClass} disabled={draft === current} onClick={() => void save()}>Save</button>
      </div>
    </>
  );
}

/** What the assistant remembers in one scope. Each line can be reworded or forgotten. */

export function TasteSection({ project, fail }: { project?: WorkspaceProject; fail: Fail }) {
  return (
      !isNative ? <p className="text-xs text-mutedtext">Available in the desktop app.</p>
        : <TasteEditor key={project?.id ?? 'none'} project={project?.id && project.id !== 'chats' ? { id: project.id, name: project.name } : undefined} onError={reason => fail(reason, 'Taste could not be saved.')} />
    );
}
