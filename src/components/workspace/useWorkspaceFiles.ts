import { useEffect, useMemo, useRef, useState } from 'react';
import { chatFiles } from '@/lib/chat-files';
import { isNative } from '@/lib/bridge';
import { errorMessage } from '@/lib/utils';
import { currentThreadKey } from '@/state/actions';
import { setState, useAppState } from '@/state/store';
import type { Entry } from './panel-layout';

type Preview = { type: string; content: string };
/** Stand-in path for pasted text, which has no file on disk. */
export const PASTED = 'pasted:';

/** The Files tab's state: the folder listed, the file open, its preview and inline editing. */
export function useWorkspaceFiles({ projectPath, setError }: { projectPath?: string; setError: (message: string) => void }) {
  const appState = useAppState();
  const { cwd, running, items, phase } = appState;
  const root = projectPath ?? cwd;
  const [folder, setFolder] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState('');
  const [selectedPath, setSelectedPath] = useState('');
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectionText, setSelectionText] = useState('');
  const generation = useRef(0);

  // Another project starts at its top folder with nothing selected.
  const [shownRoot, setShownRoot] = useState(root);
  if (shownRoot !== root) {
    setShownRoot(root);
    setFolder('');
    setEntries([]);
    setPreview(null);
    setSelected('');
    setSelectedPath('');
  }
  useEffect(() => {
    // Any file read still in flight belongs to the old project.
    generation.current++;
  }, [root]);

  useEffect(() => {
    let active = true;
    if (root && isNative && (projectPath || phase === 'connected')) {
      chatFiles({ action: 'list', file: folder, projectPath })
        .then(v => {
          if (active) {
            setEntries(v as Entry[]);
            setError('');
          }
        })
        .catch(e => {
          if (active) setError(errorMessage(e));
        });
    }
    return () => { active = false; };
  }, [root, folder, running, projectPath, phase, setError]);

  // General chats share one folder: list only the files this chat made, never another chat's.
  const shared = !projectPath && Boolean(cwd) && cwd === appState.defaultCwd;
  const ownFiles = useMemo(() => {
    const clean = (path: string) => path.replaceAll('\\', '/').replace(/^\.\//, '').toLowerCase();
    return [...appState.artifacts.map(file => file.path), ...items.flatMap(item => item.kind === 'outputs' ? item.files.map(file => file.path) : [])].map(clean);
  }, [appState.artifacts, items]);
  const visibleEntries = useMemo(() => !shared ? entries : entries.filter(entry => {
    const path = entry.path.replaceAll('\\', '/').toLowerCase();
    return ownFiles.some(own => path === own || path.endsWith('/' + own) || own.endsWith('/' + path));
  }), [entries, shared, ownFiles]);
  const deliverables = useMemo(
    () => visibleEntries.filter(e => !e.directory && /\.(docx|xlsx|pptx|pdf|csv|md|html|png|jpg|jpeg|webp)$/i.test(e.name)),
    [visibleEntries]
  );

  async function inspect(entry: Entry) {
    if (entry.directory) {
      setFolder(entry.path);
      return;
    }
    const id = ++generation.current;
    setSelected(entry.name);
    setSelectedPath(entry.path);
    setPreview(null);
    setEditing(false);
    setEditContent('');
    setSelectionText('');
    setError('');
    try {
      const result = await chatFiles({ action: 'read', file: entry.path, projectPath }) as Preview;
      if (id !== generation.current) return;
      setPreview(result);
      if (result.type === 'directory') setFolder(result.content);
    } catch (error) {
      if (id === generation.current) setError(errorMessage(error));
    }
  }

  /** Shows text that has no file, such as something pasted into the chat. */
  function showText(title: string, content: string) {
    generation.current++;
    setSelected(title);
    setSelectedPath(PASTED);
    setEditing(false);
    setError('');
    setPreview({ type: 'text', content });
  }

  function closeFile() {
    setSelected(''); setSelectedPath(''); setPreview(null); setEditing(false); setSelectionText('');
  }

  function openNativeFile(filePath: string) {
    if (!isNative) return;
    void chatFiles({ action: 'open', file: filePath }).catch(err => setError(errorMessage(err)));
  }

  const isEditablePreview = Boolean(
    isNative && selectedPath !== PASTED && preview && typeof preview.content === 'string' &&
    (preview.type === 'markdown' || preview.type === 'text' || preview.type === 'code')
  );
  const dirty = editing && preview !== null && editContent !== preview.content;

  async function saveInlineEdit() {
    if (!isNative || !selectedPath || !editing || saving) return;
    setSaving(true);
    setError('');
    try {
      await chatFiles({ action: 'write', file: selectedPath, content: editContent, projectPath });
      setPreview(prev => (prev ? { ...prev, content: editContent } : prev));
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function refineSelection() {
    const excerpt = selectionText.trim();
    if (!excerpt || !selectedPath) return;
    const key = currentThreadKey();
    setState(current => ({
      references: {
        ...current.references,
        [key]: [
          ...(current.references[key] ?? []),
          { id: crypto.randomUUID(), title: selected || selectedPath, excerpts: [{ role: 'file', text: excerpt }] },
        ],
      },
    }));
    setSelectionText('');
    window.getSelection()?.removeAllRanges();
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus();
  }

  const deliverablePaths = useMemo(() => new Set(deliverables.map(d => d.path)), [deliverables]);
  const treeEntries = useMemo(
    () => (folder ? visibleEntries : visibleEntries.filter(e => e.directory || !deliverablePaths.has(e.path))),
    [visibleEntries, folder, deliverablePaths]
  );

  return {
    projectPath, folder, setFolder, preview, setPreview, selected, selectedPath, editing, setEditing, editContent, setEditContent,
    saving, selectionText, setSelectionText, visibleEntries, deliverables, treeEntries, isEditablePreview, dirty,
    inspect, showText, closeFile, saveInlineEdit, openNativeFile, refineSelection,
  };
}

export type WorkspaceFiles = ReturnType<typeof useWorkspaceFiles>;
