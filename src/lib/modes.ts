import type { ModeInfo, ModeState } from './types';

const COPILOT: ModeInfo = {
  id: 'default',
  name: 'Copilot',
  description: 'Asks before risky actions.',
};

const AUTOPILOT: ModeInfo = {
  id: 'dont-ask',
  name: 'Autopilot',
  description: 'Full access. Never asks.',
};

const MODE_ALIASES: Record<string, string> = {
  dontAsk: 'dont-ask',
  'auto-accept': 'dont-ask',
  acceptEdits: 'dont-ask',
  bypass: 'dont-ask',
  bypassPermissions: 'dont-ask',
};

function normalizeModeId(modeId?: string): string {
  if (!modeId) return 'default';
  return MODE_ALIASES[modeId] ?? modeId;
}

export function curatedModes(modes?: ModeState): { current: ModeInfo; options: ModeInfo[] } {
  const raw = modes?.availableModes ?? [];
  const hasAutopilot = raw.some((m) => m.id === 'dont-ask' || m.id === 'dontAsk');
  const autopilotId = raw.find((m) => m.id === 'dont-ask' || m.id === 'dontAsk')?.id ?? AUTOPILOT.id;
  const options: ModeInfo[] = hasAutopilot || raw.length === 0
    ? [COPILOT, { ...AUTOPILOT, id: autopilotId }]
    : [COPILOT, { ...AUTOPILOT, id: raw.find((m) => m.id !== 'default')?.id ?? AUTOPILOT.id }];

  const currentId = normalizeModeId(modes?.currentModeId);
  const current = options.find((m) => normalizeModeId(m.id) === currentId) ?? COPILOT;
  return { current, options };
}
