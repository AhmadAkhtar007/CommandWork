import type { ModeInfo, ModeState } from './types';

const COPILOT: ModeInfo = {
  id: 'default',
  name: 'Copilot',
  description: 'Asks before risky actions.',
};

// Command Code's `dont-ask` refuses anything not pre-approved; `bypass` is the mode that really never asks.
const AUTOPILOT: ModeInfo = {
  id: 'bypass',
  name: 'Autopilot',
  description: 'Full access. Never asks.',
};

/** New chats, and chats with no saved mode, start in Copilot: the agent reads web pages and controls the PC. */
export const DEFAULT_MODE = COPILOT.id;

const MODE_ALIASES: Record<string, string> = {
  'dont-ask': 'bypass',
  dontAsk: 'bypass',
  'auto-accept': 'bypass',
  acceptEdits: 'bypass',
  bypassPermissions: 'bypass',
};

export function normalizeModeId(modeId?: string): string {
  if (!modeId) return 'default';
  return MODE_ALIASES[modeId] ?? modeId;
}

export function curatedModes(modes?: ModeState): { current: ModeInfo; options: ModeInfo[] } {
  const raw = modes?.availableModes ?? [];
  const hasAutopilot = raw.some((m) => m.id === 'bypass' || m.id === 'bypassPermissions');
  const autopilotId = raw.find((m) => m.id === 'bypass' || m.id === 'bypassPermissions')?.id ?? AUTOPILOT.id;
  const options: ModeInfo[] = hasAutopilot || raw.length === 0
    ? [COPILOT, { ...AUTOPILOT, id: autopilotId }]
    : [COPILOT, { ...AUTOPILOT, id: raw.find((m) => m.id !== 'default')?.id ?? AUTOPILOT.id }];

  const currentId = normalizeModeId(modes?.currentModeId);
  const current = options.find((m) => normalizeModeId(m.id) === currentId) ?? COPILOT;
  return { current, options };
}
