import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { dictationLanguage } from '@/lib/preferences';

const errors: Record<string, string> = {
  'service-not-allowed': 'Turn on Online speech recognition in Windows Speech settings.',
  'not-allowed': 'Allow microphone access for desktop apps in Windows.',
  'audio-capture': 'Check that your microphone is connected and working.',
  'language-not-supported': 'Choose a supported speech language in Windows settings.',
  network: 'Windows speech recognition could not connect.',
  unavailable: 'Dictation stopped unexpectedly. You can also use Windows + H.',
};

export function DictationButton({ apply, disabled }: { apply: (text: string) => void; disabled: boolean }) {
  const [available, setAvailable] = useState(false);
  const [status, setStatus] = useState<'idle' | 'starting' | 'listening' | 'stopping'>('idle');
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');
  const latest = useRef('');
  const active = useRef(false);
  const failed = useRef(false);
  const applyLatest = useRef(apply);
  useEffect(() => {
    applyLatest.current = apply;
  }, [apply]);

  useEffect(() => {
    const bridge = window.commandwork;
    if (!bridge) return;
    let disposed = false;
    void bridge.dictation('available').then(value => { if (!disposed) setAvailable(value === true); }, () => {});
    const off = bridge.onDictation(event => {
      if (!active.current) return;
      if (event.type === 'ready') setStatus(previous => previous === 'stopping' ? previous : 'listening');
      if (event.type === 'result') {
        latest.current = event.segments.join(' ').trim();
        setPartial(latest.current);
      }
      if (event.type === 'error') {
        failed.current = true;
        setError(errors[event.code] ?? errors.unavailable);
      }
      if (event.type === 'end') {
        active.current = false;
        setStatus('idle');
        setPartial('');
        if (latest.current && !failed.current) applyLatest.current(latest.current);
      }
    });
    return () => {
      disposed = true;
      off();
      if (active.current) void bridge.dictation('stop').catch(() => {});
    };
  }, []);

  if (!available) return null;
  async function toggle() {
    if (active.current) {
      setStatus('stopping');
      await window.commandwork!.dictation('stop').catch(() => setError(errors.unavailable));
      return;
    }
    latest.current = '';
    failed.current = false;
    setError('');
    active.current = true;
    setStatus('starting');
    try {
      await window.commandwork!.dictation('start', dictationLanguage());
    } catch {
      active.current = false;
      setStatus('idle');
      setError(errors.unavailable);
    }
  }

  const label = status === 'idle' ? 'Dictate with Windows online speech recognition' : 'Stop dictation';
  return <div className="relative">
    <button type="button" aria-label={label} title={label}
      className="rounded p-1.5 text-mutedtext hover:bg-white/10 disabled:opacity-50"
      disabled={(disabled && status === 'idle') || status === 'stopping'} onClick={() => void toggle()}>
      {status === 'idle' ? <Mic className="size-4" /> : <Square className="size-4 text-danger" />}
    </button>
    {(error || status !== 'idle') && <div role="status" className="absolute bottom-full z-20 mb-2 w-64 rounded-lg border border-border bg-background p-2 shadow-lg">
      {error || partial || (status === 'starting' ? 'Starting Windows dictation…' : status === 'stopping' ? 'Finishing dictation…' : 'Listening…')}
    </div>}
  </div>;
}
