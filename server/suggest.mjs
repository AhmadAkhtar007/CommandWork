// One likely next message for the composer placeholder, written by a short-lived, tool-less agent.
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { AcpSession } from './acp.mjs';
import { dataRoot } from './work-projects.mjs';

/** Cleans a model answer into one short, single-line suggestion, or '' when unusable. */
export function cleanSuggestion(answer) {
  const line = String(answer ?? '').trim().split('\n')[0].trim().replace(/^["'“]+|["'”]+$/g, '').trim();
  if (!line || line.length > 90 || /^(none|n\/a)$/i.test(line)) return '';
  return line;
}

export function createSuggester({ launch, Session = AcpSession }) {
  let latest = 0;
  return async function suggest({ user, reply }) {
    if (typeof user !== 'string' || typeof reply !== 'string' || !reply.trim()) return { text: '' };
    const ticket = ++latest;
    const folder = path.join(dataRoot, 'suggester');
    await mkdir(folder, { recursive: true });
    const agent = new Session(folder, launch, [], 'chats', { helper: 'suggest' });
    let answer = '';
    try {
      await agent.connect();
      agent.on('update', update => {
        if (update.sessionUpdate === 'agent_message_chunk') answer += update.content?.text ?? '';
      });
      await agent.prompt(JSON.stringify({ user: user.slice(-2000), reply: reply.slice(-4000) }));
      // A newer turn finished meanwhile: its suggestion wins.
      return { text: ticket === latest ? cleanSuggestion(answer) : '' };
    } finally { agent.close(); }
  };
}
