import { ChevronRight, FileText, FolderOpen, MessageSquare, Pencil, Plus, Settings, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isNative, request } from '@/lib/bridge';
import { chatTitle, errorMessage } from '@/lib/utils';
import { useAppState } from '@/state/store';
import { Composer } from './Composer';
import { ProjectModal } from './ProjectModal';
import { Button } from './ui/button';
import { Markdown } from './Markdown';

export type Project = { name: string; path: string };
type FileEntry = { name: string; directory: boolean; path: string };

async function readProjectData(projectPath: string): Promise<{ files: FileEntry[]; instructions: { text?: string; error?: string } }> {
  const files = await window.commandwork!.files({ action: 'list', projectPath }) as FileEntry[];
  const file = files.find(entry => !entry.directory && entry.name === 'AGENTS.md');
  if (!file) return { files, instructions: {} };
  const content = await window.commandwork!.files({ action: 'read', projectPath, file: file.name }) as { type: string; content: string };
  return { files, instructions: content.type === 'markdown' ? { text: content.content } : { error: content.content } };
}

export function ProjectOverview({ project, openChat, browseFiles }: {
  project: Project;
  startChat: () => void;
  openChat: (id: string, title: string) => void;
  browseFiles: () => void;
}) {
  const { overview, phase } = useAppState();
  const [instructions, setInstructions] = useState<{ text?: string; error?: string }>();
  const [editingInstructions, setEditingInstructions] = useState(false);
  const [draftInstructions, setDraftInstructions] = useState('');
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const fullProject = overview?.projects.find(item => item.path === project.path);

  const threads = (overview?.threads ?? []).filter(thread =>
    !thread.archived && thread.projectPath.replace(/\\/g, '/').toLowerCase() === project.path.replace(/\\/g, '/').toLowerCase());

  async function loadProjectData() {
    const data = await readProjectData(project.path);
    setFiles(data.files);
    return data.instructions;
  }

  useEffect(() => {
    if (!isNative) return;
    let active = true;
    void readProjectData(project.path).then(data => {
      if (active) { setFiles(data.files); setInstructions(data.instructions); }
    }).catch(error => {
      if (active) setInstructions({ error: errorMessage(error) });
    });
    return () => { active = false; };
  }, [project.path]);

  async function saveInstructions() {
    setSavingInstructions(true);
    setSaveError('');
    try {
      const res = await request<{ text: string }>('project:saveInstructions', {
        projectPath: project.path,
        content: draftInstructions,
      });
      setInstructions(res.text.trim() ? { text: res.text } : {});
      setEditingInstructions(false);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSavingInstructions(false);
    }
  }

  async function uploadFiles() {
    if (!isNative || uploading) return;
    setUploading(true);
    setUploadError('');
    try {
      await window.commandwork!.files({ action: 'upload', projectPath: project.path });
      const entries = await window.commandwork!.files({ action: 'list', projectPath: project.path }) as FileEntry[];
      setFiles(entries);
    } catch (error) {
      setUploadError(errorMessage(error));
    } finally {
      setUploading(false);
    }
  }

  const visibleFiles = files.filter(entry => entry.name !== 'AGENTS.md');

  return (
    <main className="@container min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-4xl px-6 py-10 sm:px-10">
        <header className="mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <FolderOpen className="size-6 shrink-0 text-mutedtext" aria-hidden="true" />
              <h1 className="break-words text-2xl font-semibold tracking-tight text-text">{fullProject?.name ?? project.name}</h1>
            </div>
            <p className="mt-1.5 break-all text-xs text-faint">
              {project.path}
              {fullProject?.folders && fullProject.folders.length > 1 && ` · +${fullProject.folders.length - 1} more`}
            </p>
          </div>
          {fullProject?.id && (
            <Button variant="ghost" size="sm" className="shrink-0 text-xs text-mutedtext hover:text-text" onClick={() => setSettingsOpen(true)}>
              <Settings className="size-3.5" /> Project settings
            </Button>
          )}
        </header>
        {settingsOpen && fullProject && (
          <ProjectModal
            mode="settings"
            project={fullProject}
            close={() => { setSettingsOpen(false); void loadProjectData().then(setInstructions).catch(() => {}); }}
          />
        )}

        <div className="-mx-6 mb-8">
          <Composer />
        </div>

        <div className="grid gap-6 @min-[680px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section aria-labelledby="project-chats">
            <h2 id="project-chats" className="mb-2.5 text-xs font-medium uppercase tracking-wider text-faint">Chats</h2>
            <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-surface/40">
              {threads.length === 0 && <p className="px-4 py-4 text-sm text-mutedtext">No chats yet. Start typing above.</p>}
              {threads.map(thread => {
                const title = chatTitle(thread);
                return <button key={thread.id} type="button" onClick={() => openChat(thread.id, title)} disabled={phase !== 'connected' && phase !== 'connecting'}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-white/[0.04] disabled:opacity-50">
                  <MessageSquare className="size-4 shrink-0 text-mutedtext" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{title}</span>
                  <ChevronRight className="size-4 shrink-0 text-mutedtext" aria-hidden="true" />
                </button>;
              })}
            </div>
          </section>

          <div className="space-y-4">
            <section className="rounded-xl border border-white/[0.08] bg-surface/40 p-4" aria-labelledby="project-instructions">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="project-instructions" className="flex items-center gap-2 text-sm font-medium text-text">
                  <FileText className="size-4 text-mutedtext" aria-hidden="true" /> Project instructions
                </h2>
                {isNative && !editingInstructions && (
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-mutedtext hover:text-text"
                    onClick={() => { setDraftInstructions(instructions?.text ?? ''); setSaveError(''); setEditingInstructions(true); }}>
                    {instructions?.text ? <><Pencil className="size-3" /> Edit</> : <><Plus className="size-3" /> Add</>}
                  </Button>
                )}
              </div>

              {editingInstructions ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    autoFocus
                    rows={5}
                    value={draftInstructions}
                    onChange={event => setDraftInstructions(event.target.value)}
                    placeholder="Add instructions, context, or rules for this project (saved to AGENTS.md)..."
                    className="w-full resize-y rounded-lg border border-white/15 bg-black/30 p-2.5 text-xs leading-relaxed text-text outline-none focus:border-accent"
                  />
                  {saveError && <p role="alert" className="text-xs text-danger">{saveError}</p>}
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setEditingInstructions(false)} disabled={savingInstructions}>Cancel</Button>
                    <Button size="sm" onClick={() => void saveInstructions()} disabled={savingInstructions}>
                      {savingInstructions ? 'Saving…' : 'Save'}
                    </Button>
                  </div>
                </div>
              ) : instructions?.text ? (
                <details className="mt-3 text-sm" open>
                  <summary className="cursor-pointer text-xs text-mutedtext">AGENTS.md</summary>
                  <Markdown text={instructions.text} className="mt-2 break-words text-[13px]" />
                </details>
              ) : (
                <p className="mt-2.5 text-xs text-mutedtext">
                  {!isNative ? 'Open CommandWork desktop to manage local instructions.' :
                    instructions?.error ?? (instructions ? 'No instructions yet. Click Add to set rules for this project.' : 'Loading instructions…')}
                </p>
              )}
            </section>

            {isNative && (
              <section className="rounded-xl border border-white/[0.08] bg-surface/40 p-4" aria-labelledby="project-files">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="project-files" className="flex items-center gap-2 text-sm font-medium text-text">
                    <FolderOpen className="size-4 text-mutedtext" aria-hidden="true" /> Project files
                  </h2>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-mutedtext hover:text-text"
                      onClick={() => void uploadFiles()} disabled={uploading}>
                      <Upload className="size-3" /> {uploading ? 'Uploading…' : 'Upload'}
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-mutedtext hover:text-text" onClick={browseFiles}>
                      Browse
                    </Button>
                  </div>
                </div>
                {uploadError && <p role="alert" className="mt-2 text-xs text-danger">{uploadError}</p>}
                {visibleFiles.length === 0 ? (
                  <p className="mt-2.5 text-xs text-mutedtext">No files yet. Upload documents or start a chat above.</p>
                ) : (
                  <ul className="mt-2.5 space-y-1 text-xs text-mutedtext">
                    {visibleFiles.slice(0, 6).map(entry => (
                      <li key={entry.path} className="truncate">{entry.directory ? `${entry.name}/` : entry.name}</li>
                    ))}
                    {visibleFiles.length > 6 && (
                      <li className="text-faint">+{visibleFiles.length - 6} more</li>
                    )}
                  </ul>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
