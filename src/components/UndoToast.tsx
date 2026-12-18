import { Undo2 } from 'lucide-react';
import { undoDelete } from '@/state/chat-delete';
import { useAppState } from '@/state/store';

/** "Chat deleted", with Undo, at the foot of the sidebar while a deleted chat's files are still kept. */
export function UndoToast() {
  const { deletedChat } = useAppState();
  if (!deletedChat) return null;
  return (
    <div role="status" className="absolute inset-x-2 bottom-full mb-2 flex items-center justify-between rounded-lg border border-border bg-card py-1 pl-3 pr-1 text-xs text-mutedtext shadow-lg shadow-black/40">
      <span>Chat deleted</span>
      <button type="button" aria-label="Undo" title="Undo" onClick={undoDelete}
        className="rounded p-1.5 text-mutedtext hover:bg-white/10 hover:text-text">
        <Undo2 className="size-3.5" />
      </button>
    </div>
  );
}
