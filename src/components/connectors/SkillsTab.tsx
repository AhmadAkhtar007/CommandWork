import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, Layers, MoreHorizontal, Trash2 } from 'lucide-react';
import { request } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import type { PageStatus } from './status';

type SkillEntry = { name: string; description: string; scope: 'global' | 'bundled' };
type SkillFilter = 'all' | 'global' | 'bundled';

/** Skills: what Command Code has installed, installing one from GitHub, and removing your own. */
export function SkillsTab({ query, custom, setCustom, refresh, status, search, banners }: {
  query: string; custom: boolean; setCustom: (open: boolean) => void;
  refresh: number; status: PageStatus; search: ReactNode; banners: ReactNode;
}) {
  const { busy, setBusy, setError, setNotice } = status;
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [skillsLoaded, setSkillsLoaded] = useState(false);
  const [skillFilter, setSkillFilter] = useState<SkillFilter>('all');
  const [skillRepo, setSkillRepo] = useState('');


  // Loaded when the tab first opens, and again on the page's refresh button.
  useEffect(() => {
    void request<SkillEntry[]>('skills:list')
      .then(list => { setSkills(list); setSkillsLoaded(true); }, reason => setError(errorMessage(reason)))
      .finally(() => setBusy(''));
  }, [refresh]); // oxlint-disable-line react-hooks/exhaustive-deps -- keyed on the button press alone.

  async function changeSkill(action: 'add' | 'remove', payload: { repo?: string; name?: string }) {
    setError('');
    setNotice('');
    setBusy(action === 'add' ? 'Installing skill' : 'Removing skill');
    try {
      setSkills(await request<SkillEntry[]>('skills:' + action, payload));
      setCustom(false);
      setSkillRepo('');
      setNotice(action === 'add' ? 'Skill installed.' : 'Skill removed.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy('');
    }
  }

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter(skill => {
      if (skillFilter !== 'all' && skill.scope !== skillFilter) return false;
      if (!q) return true;
      return (skill.name + ' ' + skill.description).toLowerCase().includes(q);
    });
  }, [skills, skillFilter, query]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-text">Skills</h1>
          <p className="mt-1 text-sm text-mutedtext">Reusable task-specific instructions installed in Command Code.</p>
        </div>
          <div className="inline-flex rounded-full border border-white/[0.08] bg-white/[0.03] p-0.5 text-xs">
            {(['all', 'global', 'bundled'] as const).map(scope => (
              <button
                key={scope}
                type="button"
                onClick={() => setSkillFilter(scope)}
                className={`rounded-full px-3 py-1 font-medium capitalize transition-colors ${
                  skillFilter === scope ? 'bg-white/[0.12] text-text' : 'text-mutedtext hover:text-text'
                }`}
              >
                {scope === 'all' ? `All (${skills.length})` : scope}
              </button>
            ))}
          </div>
      </div>

      {search}

      {custom && (
        <form
          className="mt-5 rounded-xl border border-white/[0.08] bg-surface p-4"
          onSubmit={e => { e.preventDefault(); void changeSkill('add', { repo: skillRepo.trim() }); }}
        >
          <p className="text-xs font-medium text-text">Install skill from GitHub</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              required
              placeholder="owner/repo or https://github.com/owner/repo"
              value={skillRepo}
              onChange={e => setSkillRepo(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-canvas px-3 py-2 text-xs text-text outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={Boolean(busy)}
              className="rounded-lg bg-text px-3.5 py-2 text-xs font-medium text-canvas hover:opacity-90 disabled:opacity-40"
            >
              Install
            </button>
          </div>
        </form>
      )}

      {banners}

      {(
        <div className="mt-7">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-x-6 md:gap-y-2.5">
            {filteredSkills.map(skill => (
              <div
                key={`${skill.scope}:${skill.name}`}
                className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-white/[0.04]"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                  <Layers className="size-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[13.5px] font-medium text-text">{skill.name}</p>
                    <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] capitalize text-faint">
                      {skill.scope}
                    </span>
                  </div>
                  <p className="truncate text-xs text-mutedtext">{skill.description}</p>
                </div>
                {skill.scope === 'global' ? (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Actions for ${skill.name}`}
                        className="rounded-md p-1.5 text-mutedtext opacity-0 transition-opacity hover:bg-white/[0.08] hover:text-text group-hover:opacity-100 group-focus-within:opacity-100"
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-36 p-1">
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => void changeSkill('remove', { name: skill.name })}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-danger hover:bg-white/[0.06]"
                      >
                        <Trash2 className="size-3.5" />
                        <span>Remove</span>
                      </button>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <Check className="size-4 shrink-0 text-faint" aria-hidden="true" />
                )}
              </div>
            ))}
          </div>

          {skillsLoaded && !filteredSkills.length && (
            <p className="mt-10 text-center text-sm text-mutedtext">No matching skills.</p>
          )}
        </div>
      )}
    </>
  );
}
