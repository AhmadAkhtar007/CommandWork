// How the conversation scrolls when you send: your message moves to the top and the space below it is held
// for the reply, so the screen stays still while the reply arrives.

type Row = { id: string; kind: string };

/** The id of a message you just sent: one new message of yours added at the end. Loading or switching chats is not a send. */
export function sentMessageId(previous: readonly Row[], next: readonly Row[]) {
  const last = next.at(-1);
  if (last?.kind !== 'user' || next.length !== previous.length + 1) return undefined;
  return previous.every((row, index) => row.id === next[index].id) ? last.id : undefined;
}

/**
 * Blank space to keep below the conversation so the sent message can sit at the top of the view.
 * `rowTop` is where the message starts and `contentEnd` where the conversation ends, both measured from the
 * top of the scrolled content. The space shrinks as the reply grows, and is gone once the reply fills the view.
 */
export function reservedSpace({ viewport, rowTop, contentEnd, gap }: { viewport: number; rowTop: number; contentEnd: number; gap: number }) {
  return Math.max(0, Math.round(viewport - gap - (contentEnd - rowTop)));
}
