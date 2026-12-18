import { CornerDownLeft, ImagePlus, LoaderCircle, RotateCcw, Square, X } from 'lucide-react';
import { isPicture, pictureUrl, readPictures, type Picture } from '@/lib/pictures';
import { useEffect, useRef, useState } from 'react';
import { onEvent, request } from '@/lib/bridge';
import type { EventMessage } from '@/lib/types';
import { chatContext } from '@/lib/chat-context';
import { cn } from '@/lib/utils';
import { getState, useAppState } from '@/state/store';
import { Markdown } from './Markdown';
import { Button } from './ui/button';
import { ErrorCard } from './ErrorCard';

type SideMessage = { id: string; role: 'user' | 'assistant'; text: string; images?: Picture[] };

export function SideChat() {
  const { phase } = useAppState();
  const [messages, setMessages] = useState<SideMessage[]>([]);
  const [input, setInput] = useState('');
  const [images, setImages] = useState<Picture[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const sideId = useRef(crypto.randomUUID());
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = onEvent((event: EventMessage) => {
      if (event.kind !== 'side' || event.data.id !== sideId.current) return;
      const chunk = event.data.text;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant') return [...prev.slice(0, -1), { ...last, text: last.text + chunk }];
        return [...prev, { id: crypto.randomUUID(), role: 'assistant', text: chunk }];
      });
    });
    // Closing the tab ends the side question: nothing of it is kept.
    return () => { unsubscribe(); void request('side:close', { id: sideId.current }).catch(() => {}); };
  }, []);

  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
    }
  }, [messages]);

  async function submit() {
    const text = input.trim();
    if (!text || sending || phase !== 'connected') return;
    const pictures = images;
    setInput('');
    setImages([]);
    setError('');
    setSending(true);
    const first = messages.length === 0;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'user', text, images: pictures }]);
    try {
      await request('side:ask', { id: sideId.current, question: text, images: pictures, ...(first ? { context: chatContext(getState().items) } : {}) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSending(false);
    }
  }

  function addPictures(files: File[]) {
    const pictures = files.filter(isPicture);
    if (!pictures.length) return false;
    void readPictures(pictures, images.length).then(added => setImages(prev => [...prev, ...added]), reason => setError(reason instanceof Error ? reason.message : String(reason)));
    return true;
  }

  function reset() {
    void request('side:close', { id: sideId.current }).catch(() => {});
    sideId.current = crypto.randomUUID();
    setMessages([]);
    setImages([]);
    setError('');
    setSending(false);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
        <span className="text-xs font-medium text-mutedtext">Side question</span>
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-faint hover:text-text" onClick={reset} disabled={sending}>
            <RotateCcw className="size-3" /> Clear
          </Button>
        )}
      </div>

      <div ref={scrollerRef} className="cw-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs leading-relaxed text-faint">
            Ask a quick side question without interrupting your main thread.
          </p>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={cn(msg.role === 'user' ? 'flex justify-end' : '')}>
              {msg.role === 'user' ? (
                <div className="flex max-w-[85%] flex-col items-end gap-1.5">
                {msg.images && msg.images.length > 0 && <div className="flex flex-wrap justify-end gap-1.5">
                  {msg.images.map((image, index) => <img key={index} src={pictureUrl(image)} alt={`Picture ${index + 1}`} className="size-16 rounded-lg border border-border object-cover" />)}
                </div>}
                <div className="w-fit whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl border border-white/[0.08] bg-[#1a1a1e] px-3 py-1.5 text-xs leading-relaxed text-text">
                  {msg.text}
                </div>
                </div>
              ) : (
                <Markdown workspaceLinks sourcePills text={msg.text} className="text-[13px] leading-relaxed" />
              )}
            </div>
          ))
        )}
        {sending && (
          <div className="flex items-center gap-1.5 text-[11.5px] text-faint">
            <LoaderCircle className="size-3 animate-spin text-accent" />
            <span>Thinking…</span>
          </div>
        )}
        {error && <ErrorCard message={error} onDismiss={() => setError('')} />}
      </div>

      <div className="border-t border-white/[0.06] p-2.5">
        <div className="relative rounded-xl border border-white/15 bg-raised">
          {images.length > 0 && <div className="flex flex-wrap gap-1.5 px-2 pt-2">
            {images.map((image, index) => (
              <div key={index} className="group/pic relative">
                <img src={pictureUrl(image)} alt={`Picture ${index + 1}`} className="size-12 rounded-lg border border-border object-cover" />
                <button type="button" aria-label="Remove picture" title="Remove" onClick={() => setImages(images.filter((_, i) => i !== index))}
                  className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full border border-border bg-raised text-mutedtext hover:text-text group-hover/pic:flex">
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>}
          <textarea
            onPaste={(e) => { if (addPictures(Array.from(e.clipboardData.files))) e.preventDefault(); }}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder="Ask a side question…"
            aria-label="Side question"
            className="block max-h-28 min-h-[38px] w-full resize-none bg-transparent py-2 pl-3 pr-16 text-xs leading-relaxed text-text outline-none placeholder:text-faint"
          />
          <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden
            onChange={(e) => { addPictures(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1">
            <button type="button" onClick={() => picker.current?.click()} disabled={sending} aria-label="Add a picture" title="Add a picture"
              className="flex size-6 items-center justify-center rounded-md text-mutedtext hover:bg-white/[0.06] hover:text-text disabled:pointer-events-none disabled:text-faint">
              <ImagePlus className="size-3.5" />
            </button>
            {sending ? (
              <button
                type="button"
                onClick={() => void request('side:cancel', { id: sideId.current })}
                className="flex size-6 items-center justify-center rounded-md bg-red-500/10 text-red-400 hover:bg-red-500/20"
                title="Stop"
              >
                <Square className="size-2.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void submit()}
                disabled={!input.trim() || phase !== 'connected'}
                className="flex size-6 items-center justify-center rounded-md bg-accent text-[#0a0a0a] hover:bg-white disabled:pointer-events-none disabled:bg-white/[0.06] disabled:text-faint"
                title="Send"
              >
                <CornerDownLeft className="size-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
