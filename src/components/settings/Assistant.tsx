import { useEffect, useState } from 'react';
import { newChatDefaults, setNewChatDefaults, setSuggestNext, suggestNext, type NewChatDefaults } from '@/lib/preferences';
import { curatedModes, DEFAULT_MODE, normalizeModeId } from '@/lib/modes';
import { isNative, request } from '@/lib/bridge';
import { useAppState } from '@/state/store';
import { Card, Row, Toggle } from './parts';
import { capitalize } from './helpers';
import { Select } from '../ui/select';

/** What new chats start with, and suggestions. */
type ModelAccess = { models: Record<string, { efforts: string[]; lockedPlan?: string; hidden?: true }> };

const SAME = { value: '', label: 'Same as last chat' };

export function AssistantSection() {
  const { configOptions, modes } = useAppState();
  const [defaults, setDefaults] = useState<NewChatDefaults>(newChatDefaults);
  const [suggest, setSuggest] = useState(suggestNext);
  const [access, setAccess] = useState<ModelAccess | null>(null);
  useEffect(() => { if (isNative) void request<ModelAccess>('models:access').then(setAccess, () => {}); }, []);
  const modelOption = configOptions.find(option => option.category === 'model');
  const effortOption = configOptions.find(option => option.category === 'thought_level');
  const modelChoices = (modelOption?.options ?? []).filter(option => !access?.models[option.value]?.hidden && !access?.models[option.value]?.lockedPlan);
  const effortChoices = defaults.model && access?.models[defaults.model]
    ? access.models[defaults.model].efforts
    : (effortOption?.options ?? []).map(option => String(option.value));
  const modeChoices = curatedModes(modes ?? undefined).options;

  function saveDefaults(next: NewChatDefaults) {
    const cleaned = Object.fromEntries(Object.entries(next).filter(([, value]) => value)) as NewChatDefaults;
    setNewChatDefaults(cleaned);
    setDefaults(cleaned);
  }
  return (<>
      <Card title="New chats start with">
        <Row label="Default model" description="Only models your plan includes are listed.">
          <Select label="Default model" value={defaults.model ?? ''}
            options={[SAME, ...modelChoices.map(option => ({ value: option.value, label: option.name }))]}
            onChange={model => saveDefaults({ ...defaults, model, effort: undefined })} />
        </Row>
        <Row label="Default effort" description="How long the model thinks before answering. Higher is slower and more thorough.">
          <Select label="Default effort" value={defaults.effort ?? ''} disabled={!effortChoices.length}
            options={[SAME, ...effortChoices.map(level => ({ value: level, label: capitalize(level) }))]}
            onChange={effort => saveDefaults({ ...defaults, effort })} />
        </Row>
        <Row label="Default mode" description={modeChoices.map(mode => `${mode.name}: ${mode.description}`).join(' ')}>
          <Select label="Default mode" value={normalizeModeId(defaults.mode ?? DEFAULT_MODE)}
            options={modeChoices.map(mode => ({ value: mode.id, label: mode.name }))}
            onChange={mode => saveDefaults({ ...defaults, mode })} />
        </Row>
      </Card>
      <Card title="Behaviour">
        <Row label="Suggest your next message" description="Saves typing, costs usage. After every reply, the assistant makes one extra short request to guess your next message, and it counts toward your plan's limits. Press Tab to use a suggestion. Turn off to save usage.">
          <Toggle label="Suggest your next message" checked={suggest} onChange={next => { setSuggestNext(next); setSuggest(next); }} />
        </Row>
      </Card>
    </>);
}
