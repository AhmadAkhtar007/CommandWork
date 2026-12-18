import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const executable = fileURLToPath(new URL('./dictation.exe', import.meta.url));
const available = () => process.platform === 'win32' && existsSync(executable);
let recording;

export function dictation(sender, action, language) {
  if (action === 'available') return available();
  if (action === 'stop') {
    if (recording?.sender === sender) recording.stop();
    return;
  }
  if (action !== 'start' || !available()) throw new Error('Windows dictation is unavailable. Use Windows + H in the composer.');
  if (recording) throw new Error('Dictation is already running.');
  const tag = typeof language === 'string' && /^[a-z0-9-]{2,35}$/i.test(language) ? language : 'en-US';
  const child = spawn(executable, ['--locale', tag], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  const emit = (event) => { if (!sender.isDestroyed()) sender.send('commandwork:dictation-event', event); };
  const cancel = () => child.kill();
  let timer;
  let ended = false;
  const finish = (code) => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    sender.removeListener('destroyed', cancel);
    lines.close();
    recording = undefined;
    if (code) emit({ type: 'error', code });
    emit({ type: 'end' });
  };
  recording = { sender, stop() {
    child.stdin.write('stop\n');
    clearTimeout(timer);
    timer = setTimeout(cancel, 3000);
  } };
  timer = setTimeout(cancel, 10_000);
  sender.once('destroyed', cancel);
  child.stdin.on('error', () => {});
  child.once('error', () => finish('unavailable'));
  child.once('close', () => finish('unavailable'));
  lines.on('line', line => {
    try {
      const event = JSON.parse(line);
      if (event.type === 'ready') { clearTimeout(timer); timer = setTimeout(cancel, 10 * 60_000); }
      if (event.type === 'end') { finish(); return; }
      emit(event);
    } catch { /* Ignore malformed helper output. */ }
  });
}
