/**
 * Whether a viewer should take a keyboard shortcut such as Ctrl+F.
 * It does when focus is inside it, or when nothing has focus and it is on screen;
 * never while the user is typing somewhere else, such as the chat composer.
 */
export function ownsShortcut(root: HTMLElement | null): boolean {
  if (!root?.isConnected) return false;
  const active = document.activeElement;
  if (active && active !== document.body) return root.contains(active);
  return root.getClientRects().length > 0;
}
