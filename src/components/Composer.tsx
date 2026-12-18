import { SlidersHorizontal } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { ArrowUp, CornerDownLeft, Pencil, Plus, Square, X } from 'lucide-react';
import { MakePills } from './MakePicker';
import { makeInstruction, type MakeKind } from '@/lib/make';
import { useEffect, useRef, useState } from 'react';
import { isNative, request } from '@/lib/bridge';
import { sendWithEnter, suggestNext } from '@/lib/preferences';
import { PasteCard } from './PasteCard';
import { isLongPaste, withPastes } from '@/lib/pasted';
import { isPicture, readPictures } from '@/lib/pictures';
import { applyPromptReuse, emptyDraft, readDraft, writeDraft, type Draft, type PendingDraftReplace } from '@/lib/chat-draft';
import { curatedModes } from '@/lib/modes';
import { basename, errorMessage } from '@/lib/utils';
import { ApprovalBar } from './ApprovalBar';
import { cancel, currentThreadKey, sendFollowUp, sendMessage, setFollowUp } from '@/state/actions';
import { setState, useAppState } from '@/state/store';
import { PermissionPicker } from './ComposerControls';
import { DictationButton } from './DictationButton';
import { UsagePanel } from './UsagePanel';
import { ModelPicker } from './ModelPicker';

const EXAMPLES = [
  'Turn these notes into a Word brief…',
  'Compare these two PDFs and list what changed…',
  'Research a topic and write a one-page summary…',
  'Build a spreadsheet that tracks…',
  'Make a short deck from this report…',
];

export function Composer({ compact = false }: { compact?: boolean } = {}) {
  const state = useAppState();
  const { running, cwd, phase, newDraft } = state;
  // Before the first message: where the chat runs and what it makes can still be chosen.
  const fresh = Boolean(newDraft) && state.items.length === 0;
  const key = currentThreadKey(state);
  const pending = state.queues[key];
  const references = state.references[key] ?? [];
  const setReferences = (value: typeof references) => setState(current => ({ references: { ...current.references, [key]: value } }));
  const [entry, setEntry] = useState(() => ({ key, draft: readDraft(key) }));
  const draft = entry.key === key ? entry.draft : readDraft(key);
  const { text, files, staged } = draft;
  const pastes = draft.pastes ?? [];
  const images = draft.images ?? [];
  const setText = (value: string) => writeDraft(key, { ...draft, text: value });
  const make = (draft.make ?? '') as MakeKind | '';
  const setMake = (value: MakeKind | '') => writeDraft(key, { ...readDraft(key), make: value || undefined });
  const [focused, setFocused] = useState(false);
  // Typing "/" lists the agent's own commands (sent over ACP); pick one with Enter or Tab.
  const slash = /^\/(\S*)$/.exec(text)?.[1];
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashClosed, setSlashClosed] = useState('');
  const slashMatches = slash === undefined || slashClosed === text ? [] : (state.commands ?? [])
    .filter(command => command.name.toLowerCase().startsWith(slash.toLowerCase())).slice(0, 8);
  const slashActive = slashMatches[Math.min(slashIndex, slashMatches.length - 1)];
  // The empty box teaches by example: a different concrete request every few seconds.
  const [exampleIndex, setExampleIndex] = useState(0);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    // Hold still while the box is focused, so Tab takes the whole example the user is reading.
    if (text || focused || state.items.length) return;
    const next = () => setExampleIndex(index => (index + 1) % EXAMPLES.length);
    let timer: ReturnType<typeof setTimeout>;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      timer = setTimeout(next, 4000);
      return () => clearTimeout(timer);
    }
    // Typewriter: type in at a natural, slightly uneven pace, hold to be read, delete faster, move on.
    const full = EXAMPLES[exampleIndex];
    let length = 0;
    let deleting = false;
    const step = () => {
      length += deleting ? -1 : 1;
      setTyped(full.slice(0, length));
      if (!deleting && length < full.length) timer = setTimeout(step, 30 + Math.random() * 25);
      else if (!deleting) { deleting = true; timer = setTimeout(step, 2500); }
      else if (length > 0) timer = setTimeout(step, 15);
      else timer = setTimeout(next, 400);
    };
    timer = setTimeout(step, 30);
    return () => clearTimeout(timer);
  }, [text, focused, exampleIndex, state.items.length]);
  // Inside a chat the box suggests the likely next message, written by the model after each reply.
  const lastReply = running ? undefined : [...state.items].reverse().find(item => item.kind === 'assistant' || item.kind === 'user');
  const [suggestion, setSuggestion] = useState({ id: '', text: '' });
  // Only a reply that finished while this chat was open earns a suggestion; reopening history costs nothing.
  const ranHere = useRef('');
  useEffect(() => { if (running) ranHere.current = key; }, [running, key]);
  useEffect(() => {
    if (!isNative || !suggestNext() || ranHere.current !== key || lastReply?.kind !== 'assistant' || !lastReply.text.trim()) return;
    const id = lastReply.id;
    const user = [...state.items].reverse().find(item => item.kind === 'user');
    let live = true;
    request<{ text: string }>('suggest', { user: user?.kind === 'user' ? user.text : '', reply: lastReply.text })
      .then(result => { if (live && result.text) setSuggestion({ id, text: result.text }); })
      .catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastReply?.id]);
  const suggested = lastReply?.kind === 'assistant' && suggestion.id === lastReply.id ? suggestion.text : '';
  const inChat = state.items.length > 0;
  const setFiles = (update: (current: string[]) => string[]) => {
    const latest = readDraft(key);
    writeDraft(key, { ...latest, files: update(latest.files) });
  };

  useEffect(() => {
    function receive(event: Event) {
      const update = (event as CustomEvent<{ key: string; draft: Draft }>).detail;
      if (update.key === key) setEntry(update);
    }
    window.addEventListener('cw-draft', receive);
    return () => window.removeEventListener('cw-draft', receive);
  }, [key]);
  const [attaching, setAttaching] = useState(false);
  const [pendingReplace, setPendingReplace] = useState<PendingDraftReplace | null>(null);
  const [attachmentError, setAttachmentError] = useState('');
  // A pending "replace your draft?" prompt belongs to one chat: drop it when the chat changes.
  const [promptKey, setPromptKey] = useState(key);
  if (promptKey !== key) {
    setPromptKey(key);
    setPendingReplace(null);
  }

  useEffect(() => {
    function confirmDraft(event: Event) {
      const detail = (event as CustomEvent<PendingDraftReplace>).detail;
      if (detail.key === key) setPendingReplace(detail);
    }
    window.addEventListener('cw-confirm-draft', confirmDraft);
    return () => window.removeEventListener('cw-confirm-draft', confirmDraft);
  }, [key]);
  const addFiles = (paths: string[]) => setFiles(current => [...new Set([...current, ...paths.filter(Boolean)])].slice(0, 10));

  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const resize = () => {
      if (!element.value) {
        element.style.height = '';
        return;
      }
      element.style.height = 'auto';
      element.style.height = Math.min(element.scrollHeight, 200) + 'px';
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);

  async function submit() {
    if ((!text.trim() && !pastes.length) || attaching || phase !== 'connected' || !cwd) return;
    if (running) {
      if (pending) return;
      setFollowUp(key, { text: withPastes(text, pastes) + makeInstruction(make), files, staged, references, automatic: true, images });
      writeDraft(key, emptyDraft);
      setReferences([]);
      return;
    }
    const savedDraft = draft;
    const savedRefs = references;
    const restore = () => { writeDraft(key, savedDraft); setReferences(savedRefs); };
    setAttaching(true);
    setAttachmentError('');
    writeDraft(key, emptyDraft);
    setReferences([]);
    try {
      if (!await sendMessage(key, { text: withPastes(text, pastes) + makeInstruction(make), files, staged, references: savedRefs, images })) restore();
    } catch (error) {
      restore();
      setAttachmentError(errorMessage(error));
    } finally {
      setAttaching(false);
    }
  }

  return (
    <div className={compact ? 'shrink-0 px-3 pb-3' : 'shrink-0 px-6 pb-4'}>
      <div className="@container mx-auto w-full max-w-[720px]">
        <ApprovalBar />
        {pendingReplace && (
          <div role="alertdialog" aria-label="Replace draft confirmation" className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-border-strong bg-card px-3 py-2 text-xs">
            <span className="min-w-0 truncate text-text">Replace your current draft with this prompt?</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button type="button" onClick={() => setPendingReplace(null)} className="rounded-md px-2.5 py-1 text-mutedtext hover:bg-white/5 hover:text-text">Cancel</button>
              <button type="button" onClick={() => { applyPromptReuse(pendingReplace); setPendingReplace(null); }} className="rounded-md border border-white/15 bg-white/[0.08] px-2.5 py-1 font-medium text-text hover:bg-white/15">Replace</button>
            </div>
          </div>
        )}
        {pending && (
          // One slim row, like the approval box's quieter sibling: what is queued, then send now, edit and remove.
          <div className="cw-fade mb-2 flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card py-1.5 pl-4 pr-1.5 text-[13px]">
            <span className="shrink-0 font-medium text-text">{pending.automatic ? '1 queued' : 'On hold'}</span>
            <span className="min-w-0 flex-1 truncate text-mutedtext">{pending.text}</span>
            <div className="flex shrink-0 items-center">
              {!running && (
                <button type="button" aria-label="Send now" title="Send now" onClick={() => void sendFollowUp(key)}
                  className="grid size-7 place-items-center rounded-full text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text">
                  <CornerDownLeft className="size-3.5" />
                </button>
              )}
              <button type="button" aria-label="Edit" title="Edit" disabled={Boolean(text || files.length || staged.length || references.length)}
                onClick={() => { writeDraft(key, { text: pending.text, files: pending.files, staged: pending.staged ?? [] }); setReferences(pending.references); setFollowUp(key); }}
                className="grid size-7 place-items-center rounded-full text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text disabled:opacity-30">
                <Pencil className="size-3.5" />
              </button>
              <button type="button" aria-label="Remove" title="Remove" onClick={() => setFollowUp(key)}
                className="grid size-7 place-items-center rounded-full text-mutedtext transition-colors hover:bg-white/[0.08] hover:text-text">
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        )}
        {slashMatches.length > 0 && (
          <div role="listbox" aria-label="Commands" className="mb-1.5 overflow-hidden rounded-xl border border-white/[0.1] bg-card p-1 shadow-xl">
            {slashMatches.map(command => (
              <button key={command.name} type="button" role="option" aria-selected={command === slashActive}
                onMouseDown={event => event.preventDefault()}
                onClick={() => { setText('/' + command.name + ' '); setSlashIndex(0); ref.current?.focus(); }}
                className={`flex w-full items-baseline gap-3 rounded-lg px-2.5 py-1.5 text-left ${command === slashActive ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'}`}>
                <span className="shrink-0 font-mono text-[12.5px] text-text">/{command.name}</span>
                {command.description && <span className="min-w-0 truncate text-[12px] text-faint">{command.description}</span>}
              </button>
            ))}
          </div>
        )}
        <div onDragOver={event => { if (isNative && event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
          onDrop={event => {
            if (!isNative || !event.dataTransfer.files.length) return;
            event.preventDefault();
            if (!attaching) addFiles(Array.from(event.dataTransfer.files, file => window.commandwork!.attachmentPath(file)));
          }} className="overflow-hidden rounded-2xl border border-white/[0.1] bg-card transition-colors duration-150 focus-within:border-white/[0.2]">
          {references.length > 0 && <div className="flex flex-wrap gap-1 px-2 pb-2">
            {references.map(reference => <button type="button" key={reference.id}
              aria-label={`Remove conversation ${reference.title}`}
              onClick={()=>setReferences(references.filter(item=>item.id!==reference.id))}
              className="rounded bg-white/10 px-2 py-1 text-xs">{reference.title} · {reference.excerpts.length} excerpts ×</button>)}
          </div>}
          {images.length > 0 && <div className="flex flex-wrap gap-1.5 px-2 pt-2">
            {images.map((image, index) => (
              <div key={index} className="group/pic relative">
                <img src={`data:${image.mimeType};base64,${image.data}`} alt={`Pasted picture ${index + 1}`} className="size-16 rounded-lg border border-border object-cover" />
                <button type="button" aria-label="Remove picture" title="Remove"
                  onClick={() => writeDraft(key, { ...draft, images: images.filter((_, i) => i !== index) })}
                  className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full border border-border bg-raised text-mutedtext hover:text-text group-hover/pic:flex">
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>}
          {pastes.length > 0 && <div className="flex flex-wrap gap-1.5 px-2 pt-2 pb-1">
            {pastes.map((paste, index) => <PasteCard key={index} text={paste}
              onRemove={() => writeDraft(key, { ...draft, pastes: pastes.filter((_, i) => i !== index) })} />)}
          </div>}
          {staged.length > 0 && <div className="flex flex-wrap gap-1 px-2 pb-2">
            {staged.map(file => <button type="button" key={file} title={file} disabled={attaching}
              aria-label={'Remove ' + basename(file)} onClick={() => writeDraft(key, { ...draft, staged: staged.filter(path => path !== file) })}
              className="rounded bg-white/10 px-2 py-1 text-xs">{basename(file).replace(/^\d+-/, '')} ×</button>)}
          </div>}
          {files.length > 0 && <div className="flex flex-wrap gap-1 px-2 pb-2">
            {files.map(file => <button type="button" key={file} title={file} disabled={attaching}
              aria-label={`Remove ${basename(file)}`} onClick={() => setFiles(current => current.filter(path => path !== file))}
              className="rounded bg-white/10 px-2 py-1 text-xs">{basename(file)} ×</button>)}
          </div>}
          {attachmentError && <p role="alert" className="px-2 pb-1 text-xs text-danger">{attachmentError}</p>}
          {/* Text on top; one row below with add, model controls and send. */}
          <div className="relative flex flex-wrap items-center gap-1 px-2 pb-2">
            {!text && !running && (
              <kbd aria-hidden="true" className="pointer-events-none absolute right-3 top-3.5 rounded border border-white/[0.1] px-1.5 font-sans text-[10.5px] leading-[18px] text-faint">Tab</kbd>
            )}
            {isNative && (
              <>
                <button type="button" title="Attach files" aria-label="Attach files" disabled={running || attaching}
                  className="flex size-8 items-center justify-center rounded-full text-text transition-colors duration-150 hover:bg-white/[0.06] disabled:opacity-50"
                  onClick={() => { void window.commandwork!.chooseAttachments().then(addFiles).catch(error => setAttachmentError(errorMessage(error))); }}>
                  <Plus className="size-4" />
                </button>
                <DictationButton key={key} disabled={attaching || phase !== 'connected'} apply={speech => {
                  const latest = readDraft(key);
                  writeDraft(key, { ...latest, text: latest.text.trimEnd() + (latest.text.trim() ? ' ' : '') + speech });
                  ref.current?.focus();
                }} />
              </>
            )}
            {/* Input textarea */}
            <textarea
              ref={ref}
              value={text}
              rows={1}
              spellCheck={false}
              onPaste={event => {
                const pasted = event.clipboardData.getData('text/plain');
                if (!event.clipboardData.files.length && isLongPaste(pasted)) {
                  event.preventDefault();
                  writeDraft(key, { ...draft, pastes: [...pastes, pasted] });
                  return;
                }
                // A copied screenshot has no file path: keep it as a picture for the agent to see.
                const pictures = Array.from(event.clipboardData.files).filter(file => isPicture(file) && !(isNative && window.commandwork!.attachmentPath(file)));
                if (pictures.length) {
                  event.preventDefault();
                  void readPictures(pictures, images.length).then(added => { const latest = readDraft(key); writeDraft(key, { ...latest, images: [...(latest.images ?? []), ...added] }); })
                    .catch(error => setAttachmentError(errorMessage(error)));
                  return;
                }
                if (!isNative || attaching || !event.clipboardData.files.length) return;
                const paths = Array.from(event.clipboardData.files, file => window.commandwork!.attachmentPath(file)).filter(Boolean);
                if (paths.length) {
                  event.preventDefault();
                  addFiles(paths);
                }
              }}
              onChange={(event) => setText(event.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(event) => {
                if (slashMatches.length) {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const step = event.key === 'ArrowDown' ? 1 : -1;
                    setSlashIndex(index => (Math.min(index, slashMatches.length - 1) + step + slashMatches.length) % slashMatches.length);
                    return;
                  }
                  if ((event.key === 'Enter' || event.key === 'Tab') && slashActive && !event.shiftKey) {
                    event.preventDefault();
                    setText('/' + slashActive.name + ' ');
                    setSlashIndex(0);
                    return;
                  }
                  if (event.key === 'Escape') { event.preventDefault(); setSlashClosed(text); return; }
                }
                // Tab takes the suggestion or example shown in the empty box, ready to finish.
                if (event.key === 'Tab' && !event.shiftKey && !text && !running && (!inChat || suggested)) {
                  event.preventDefault();
                  setText(inChat ? suggested : EXAMPLES[exampleIndex].replace(/…$/, ' '));
                  return;
                }
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                const enterSends = sendWithEnter();
                const shouldSend = enterSends ? !event.shiftKey : (event.metaKey || event.ctrlKey);
                if (shouldSend) {
                  event.preventDefault();
                  submit();
                }
              }}
              placeholder={running ? "Reply…" : inChat ? suggested || "Reply…" : focused || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? EXAMPLES[exampleIndex] : typed}
              aria-label="Message" aria-description={!text && !running && (!inChat || suggested) ? (inChat ? "Press Tab to use the suggestion" : "Press Tab to use the example") : undefined}
              className="cw-scroll order-first block min-h-[60px] max-h-[200px] w-full basis-full resize-none bg-transparent px-2 pb-1 pt-3 text-[14.5px] leading-[22px] text-text outline-none placeholder:text-faint"
            />

            {/* Send / Stop Action Button */}
            <div className="ml-auto flex min-w-0 items-center gap-1 text-[13px] text-faint">
            <div className="hidden min-w-0 items-center gap-1 @min-[710px]:flex">
              <PermissionPicker />
              <ModelPicker />
            </div>
            <div className="@min-[710px]:hidden">
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" aria-label={'Chat controls: ' + curatedModes(state.modes ?? undefined).current.name} title="Mode, model and effort" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-mutedtext hover:bg-white/10">
                    <SlidersHorizontal className="size-4" /> {curatedModes(state.modes ?? undefined).current.name}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="flex w-60 flex-col items-start gap-2 p-2">
                  <PermissionPicker />
                  <ModelPicker />
                </PopoverContent>
              </Popover>
            </div>
            {/* Context, plan limits and effort: expert settings, one click away. */}
            <UsagePanel />

              {running && text.trim() && !pending && <button type="button" className="rounded bg-white/10 px-2 py-1 text-xs" onClick={()=>void submit()}>Queue</button>}
              {running ? (
                <button
                  type="button"
                  onClick={() => void cancel()}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-red-400 transition-colors duration-150 hover:bg-red-500/20"
                  title="Stop generation"
                >
                  <Square className="size-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={(!text.trim() && !pastes.length) || phase !== 'connected'}
                  className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-text text-black transition-colors duration-150 hover:bg-white disabled:pointer-events-none disabled:bg-white/[0.08] disabled:text-faint"
                  title="Send message"
                >
                  <ArrowUp className="size-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Output types: on show for a new chat, or while one is chosen; out of the way mid-conversation. */}
        {fresh && <MakePills value={make} onChange={setMake} />}
      </div>
    </div>
  );
}
