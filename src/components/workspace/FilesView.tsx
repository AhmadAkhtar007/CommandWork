import { ArrowLeft, Check, Copy, ExternalLink, FileCode, Folder, Pencil, Save, Sparkles } from 'lucide-react';
import { chatFiles } from '@/lib/chat-files';
import { Suspense, lazy, useState } from 'react';
import { isNative, pickFolder } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';
import { connect } from '@/state/actions';
import { useAppState } from '@/state/store';
import { CodePreview } from '../CodePreview';
import { HtmlPreview } from '../HtmlPreview';
import { ImagePreview } from '../ImagePreview';
import { MarkdownPreview } from '../MarkdownPreview';
import { getFileCategory } from './panel-layout';
import { PASTED, type WorkspaceFiles } from './useWorkspaceFiles';

// Heavy previews load on first use, so startup stays light.
const OfficePreview = lazy(() => import('../OfficePreview').then(m => ({ default: m.OfficePreview })));
const PdfPreview = lazy(() => import('../PdfPreview').then(m => ({ default: m.PdfPreview })));

/** The Files tab: deliverables and the folder tree, or the open file with its preview and inline editor. */
export function FilesView({ files, setError }: { files: WorkspaceFiles; setError: (message: string) => void }) {
  const { running } = useAppState();
  const [copied, setCopied] = useState(false);
  const {
    projectPath, folder, setFolder, preview, setPreview, selected, selectedPath, editing, setEditing, editContent, setEditContent,
    saving, selectionText, setSelectionText, visibleEntries, deliverables, treeEntries, isEditablePreview, dirty,
    inspect, closeFile, saveInlineEdit, openNativeFile, refineSelection,
  } = files;
  const selectedCategory = selected ? getFileCategory(selected) : null;
  const SelectedIcon = selectedCategory?.icon ?? FileCode;

  // Back, icon and name of the open file; shared by the files header and the Markdown preview's single row.
  const fileTitle = (
    <div className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        onClick={() => {
          if (dirty && !window.confirm('Discard unsaved changes?')) return;
          closeFile();
        }}
        className="rounded p-1 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
        title="Back to files"
        aria-label="Back to files"
      >
        <ArrowLeft className="size-3.5" />
      </button>
      <SelectedIcon className="size-3.5 shrink-0 text-mutedtext" />
      <span className="truncate text-[12.5px] font-medium text-text" title={selectedPath}>
        {selected}{dirty ? ' *' : ''}
      </span>
    </div>
  );

  return (
  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    {selectedPath ? (
      <>
        {/* Single Slim Artifact Preview Header (rendered Markdown draws its own single row) */}
        {!(preview?.type === 'markdown' && !editing) && <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-3">
          {fileTitle}
          <div className="flex shrink-0 items-center gap-1">
            {selectionText && !editing && (
              <button
                type="button"
                onClick={refineSelection}
                className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/15 px-2 py-1 text-[11.5px] font-medium text-accent transition-colors hover:bg-accent/25"
                title="Attach selection to chat for refinement"
              >
                <Sparkles className="size-3" />
                <span>Refine</span>
              </button>
            )}
            {isEditablePreview && !editing && (
              <button
                type="button"
                onClick={() => {
                  setEditContent(preview!.content);
                  setSelectionText('');
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11.5px] text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
                title="Edit file inline"
                aria-label="Edit file inline"
              >
                <Pencil className="size-3" />
                <span>Edit</span>
              </button>
            )}
            {editing && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (dirty && !window.confirm('Discard unsaved changes?')) return;
                    setEditing(false);
                  }}
                  className="rounded px-2 py-1 text-[11.5px] text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || !dirty}
                  onClick={() => void saveInlineEdit()}
                  className="inline-flex items-center gap-1 rounded bg-accent px-2 py-1 text-[11.5px] font-medium text-[#0a0a0a] transition-colors hover:bg-white disabled:opacity-40"
                  title="Save (Ctrl+S)"
                >
                  <Save className="size-3" />
                  <span>{saving ? 'Saving…' : 'Save'}</span>
                </button>
              </>
            )}
            {preview && typeof preview.content === 'string' && (preview.type === 'markdown' || preview.type === 'text' || preview.type === 'code') && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(preview.content);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="rounded p-1.5 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
                title="Copy contents"
                aria-label="Copy contents"
              >
                {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
              </button>
            )}
            {selectedPath !== PASTED && <button
              type="button"
              onClick={() => openNativeFile(selectedPath)}
              className="rounded p-1.5 text-mutedtext transition-colors hover:bg-white/[0.06] hover:text-text"
              title="Open in default app"
              aria-label="Open in default app"
            >
              <ExternalLink className="size-3.5" />
            </button>}
          </div>
        </div>}

        {/* Preview Body */}
        <div
          className={
            editing || preview?.type === 'office'
              ? 'cw-scroll min-h-0 flex-1 overflow-auto p-3 sm:p-4'
              : 'min-h-0 flex-1 overflow-hidden p-0'
          }
          onMouseUp={() => {
            if (editing) return;
            const text = window.getSelection()?.toString().trim() ?? '';
            setSelectionText(text.length >= 3 ? text.slice(0, 4000) : '');
          }}
          onKeyUp={() => {
            if (editing) return;
            const text = window.getSelection()?.toString().trim() ?? '';
            setSelectionText(text.length >= 3 ? text.slice(0, 4000) : '');
          }}
        >
          {editing ? (
            <textarea
              value={editContent}
              onChange={e => setEditContent(e.target.value)}
              onKeyDown={e => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  void saveInlineEdit();
                }
              }}
              aria-label="File editor"
              spellCheck={false}
              className="cw-scroll h-full min-h-[420px] w-full resize-none rounded-lg border border-white/[0.1] bg-black/30 p-3 font-mono text-[12.5px] leading-relaxed text-text outline-none focus:border-accent/60"
            />
          ) : preview?.type === 'office' ? (
            <Suspense fallback={null}><OfficePreview
              data={JSON.parse(preview.content)}
              filePath={selectedPath}
              onOpenNative={() => openNativeFile(selectedPath)}
            /></Suspense>
          ) : preview?.type === 'application/pdf' ? (
            <Suspense fallback={null}><PdfPreview src={preview.content} fileName={selected} embedded className="h-full" /></Suspense>
          ) : preview?.type.startsWith('image/') ? (
            <ImagePreview src={preview.content} alt={selected} />
          ) : preview?.type === 'markdown' ? (
            <MarkdownPreview content={preview.content} name={selected} title={fileTitle}
              onSave={async text => {
                await chatFiles({ action: 'write', file: selectedPath, content: text, projectPath });
                setPreview(prev => (prev ? { ...prev, content: text } : prev));
              }}
              onDownload={() => { void chatFiles({ action: 'download', file: selectedPath, projectPath }).catch(e => setError(errorMessage(e))); }}
              actions={[
                { label: 'Open in default app', onSelect: () => openNativeFile(selectedPath) },
              ]} />
          ) : preview && /\.html?$/i.test(selected) ? (
            <HtmlPreview name={selected} content={preview.content} />
          ) : preview ? (
            <CodePreview name={selected} content={preview.content} />
          ) : (
            <p className="py-8 text-center text-xs text-faint">Loading preview…</p>
          )}
        </div>
      </>
    ) : (
      <>
        {/* Explorer Sub-bar */}
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-3 text-xs">
          <div className="flex min-w-0 items-center gap-1.5">
            {folder && (
              <button
                type="button"
                className="rounded p-1 text-mutedtext hover:bg-white/[0.06] hover:text-text"
                aria-label="Parent folder"
                onClick={() => setFolder(folder.replace(/[\\/]?[^\\/]+$/, ''))}
              >
                <ArrowLeft className="size-3.5" />
              </button>
            )}
            <span className="truncate font-mono text-[11.5px] text-mutedtext">{folder || 'Workspace root'}</span>
          </div>
          {isNative && !folder && !projectPath && (
            <button
              type="button"
              disabled={running}
              className="shrink-0 text-[11.5px] text-mutedtext hover:text-text disabled:opacity-50"
              onClick={async () => {
                const next = await pickFolder?.();
                if (next) await connect(next);
              }}
            >
              Change folder
            </button>
          )}
        </div>

        {/* Unified Deliverables + File Tree List */}
        <div className="cw-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {!folder && deliverables.length > 0 && (
            <div className="mb-3">
              <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wider text-faint">
                Deliverables
              </p>
              <div className="space-y-0.5">
                {deliverables.map(item => {
                  const category = getFileCategory(item.name);
                  const Icon = category.icon;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => void inspect(item)}
                      className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center rounded bg-white/[0.05] text-mutedtext">
                        <Icon className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-text">{item.name}</span>
                      <span className="shrink-0 text-[11px] text-faint">{category.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {treeEntries.length > 0 && (
            <div>
              {!folder && deliverables.length > 0 && (
                <p className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wider text-faint">
                  Files
                </p>
              )}
              <div className="space-y-0.5">
                {treeEntries.map(e => (
                  <button
                    key={e.path}
                    type="button"
                    onClick={() => void inspect(e)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors hover:bg-white/[0.05]"
                  >
                    {e.directory ? (
                      <Folder className="size-3.5 shrink-0 text-mutedtext" />
                    ) : (
                      <FileCode className="size-3.5 shrink-0 text-faint" />
                    )}
                    <span className="truncate text-text">{e.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {visibleEntries.length === 0 && (
            <div className="px-4 py-10 text-center">
              <p className="text-[12.5px] text-mutedtext">No files in this workspace yet.</p>
              <p className="mt-1 text-[11.5px] text-faint">
                Files and generated deliverables will appear here.
              </p>
            </div>
          )}
        </div>
      </>
    )}
  </div>
  );
}
