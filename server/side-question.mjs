// Side questions: a short-lived, tool-less agent that answers about the chat it sits beside. Nothing is saved.
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { AcpSession } from './acp.mjs';
import { dataRoot } from './work-projects.mjs';

// Shared by every chat's controller, so a side question keeps going when the selected chat changes.
const open = new Map();

export function createSideQuestions({ launch, Session = AcpSession }) {
  return {
    /** Streams the answer as `side` events; the first question carries the chat as background. */
    async ask({ id, context, question, images }, emit) {
      if (typeof id !== 'string' || typeof question !== 'string' || !question.trim()) throw new Error('Type a question first.');
      let side = open.get(id);
      if (!side) {
        const folder = path.join(dataRoot, 'side-questions');
        await mkdir(folder, { recursive: true });
        side = { agent: new Session(folder, launch, [], 'chats', { helper: 'side' }), first: true };
        open.set(id, side);
        await side.agent.connect();
        side.agent.on('update', update => {
          const text = update.sessionUpdate === 'agent_message_chunk' ? update.content?.text : '';
          if (text) side.emit?.({ kind: 'side', data: { id, text } });
        });
      }
      side.emit = emit;
      const message = side.first ? { chat: String(context ?? '').slice(-20000), question } : { question };
      side.first = false;
      await side.agent.prompt(JSON.stringify(message), images);
      return {};
    },
    cancel(id) { open.get(id)?.agent.cancel(); return {}; },
    close(id) { open.get(id)?.agent.close(); open.delete(id); return {}; },
  };
}
