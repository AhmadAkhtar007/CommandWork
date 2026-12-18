/** Model, mode and panel settings for the chat on screen. */
import { request } from '@/lib/bridge';
import type { SessionState } from '@/lib/types';
import { errorMessage } from '@/lib/utils';
import { getState, setState } from './store';
import { pushNotice, applySessionState } from './chat-events';
import { refreshChanges } from './chat-lifecycle';

export async function changeConfig(configId: string, value: string | boolean) {
  if (!getState().sessionId) {
    setState(current => ({
      ...(configId === 'model' && typeof value === 'string' ? { configuredModel: value } : {}),
      configOptions: current.configOptions.map(option =>
        option.id === configId ? { ...option, currentValue: value } : option,
      ),
    }));
    return;
  }
  try {
    const state = await request<SessionState>('setConfig', { configId, value });
    applySessionState(state);
    if ((configId === 'model' || configId === 'effort') && typeof value === 'string') {
      void request('thread:prefs', { projectPath: state.cwd, sessionId: state.sessionId, [configId]: value }).catch(() => {});
    }
  } catch (error) {
    pushNotice(errorMessage(error), 'error');
  }
}

export async function changeMode(modeId: string) {
  if (!getState().sessionId) {
    setState(current => ({
      modes: current.modes ? { ...current.modes, currentModeId: modeId } : current.modes,
    }));
    return;
  }
  try {
    const state = await request<SessionState>('setMode', { modeId });
    applySessionState(state);
    const { cwd, sessionId } = getState();
    void request('thread:prefs', { projectPath: cwd, sessionId, mode: modeId }).catch(() => {});
  } catch (error) {
    pushNotice(errorMessage(error), 'error');
  }
}

export async function toggleChanges(open?: boolean) {
  const next = open ?? !getState().changesOpen;
  setState({ changesOpen: next });
  if (next) await refreshChanges();
}

export function toggleSidebar(open?: boolean) {
  setState({ sidebarOpen: open ?? !getState().sidebarOpen });
}
