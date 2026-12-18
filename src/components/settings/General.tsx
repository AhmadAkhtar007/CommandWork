import { useState } from 'react';
import { autoOpenOutputs, contentTextSize, dictationLanguage, keepAwakeWhileWorking, sendWithEnter, setAutoOpenOutputs, setContentTextSize, setDictationLanguage, setKeepAwakeWhileWorking, setSendWithEnter, setStartupChat, startupChat, type ContentTextSize, type StartupChat } from '@/lib/preferences';
import { isNative, setPowerSave } from '@/lib/bridge';
import { useAppState } from '@/state/store';
import { Card, Row, Toggle, Segmented } from './parts';
import { capitalize } from './helpers';
import { Select } from '../ui/select';

/** Startup, writing, reading and staying awake. */
const DICTATION_LANGUAGES = [
  { value: 'en-US', label: 'English (US)' }, { value: 'en-GB', label: 'English (UK)' }, { value: 'es-ES', label: 'Spanish' },
  { value: 'fr-FR', label: 'French' }, { value: 'de-DE', label: 'German' }, { value: 'ar-SA', label: 'Arabic' },
  { value: 'ur-PK', label: 'Urdu' }, { value: 'zh-CN', label: 'Chinese (Simplified)' }, { value: 'ja-JP', label: 'Japanese' },
];
export function GeneralSection() {
  const { running } = useAppState();
  const [startup, setStartup] = useState<StartupChat>(startupChat);
  const [preview, setPreview] = useState(autoOpenOutputs);
  const [enterSends, setEnterSends] = useState(sendWithEnter);
  const [keepAwake, setKeepAwake] = useState(keepAwakeWhileWorking);
  const [textSize, setTextSize] = useState<ContentTextSize>(contentTextSize);
  const [speechLang, setSpeechLang] = useState(dictationLanguage);
  return (<>
      <Card title="Startup">
        <Row label="When CommandWork opens" description={startup === 'last' ? 'Opens the chat you had open last.' : 'Opens a new chat, ready to type.'}>
          <Segmented label="When CommandWork opens" value={startup} onChange={next => { setStartupChat(next); setStartup(next); }}
            options={[{ value: 'new', label: 'New chat' }, { value: 'last', label: 'Last chat' }]} />
        </Row>
      </Card>
      <Card title="Writing">
        <Row label="Send with Enter" description={enterSends ? 'Enter sends; Shift+Enter adds a new line.' : 'Ctrl+Enter sends; Enter adds a new line.'}>
          <Toggle label="Send with Enter" checked={enterSends} onChange={next => { setSendWithEnter(next); setEnterSends(next); }} />
        </Row>
        <Row label="Dictation language" description="The language Windows listens for when you dictate.">
          <Select label="Dictation language" value={speechLang} options={DICTATION_LANGUAGES}
            onChange={language => { setDictationLanguage(language); setSpeechLang(language); }} />
        </Row>
      </Card>
      <Card title="Reading">
        <Row label="Text size" description="The size of replies in the chat.">
          <Segmented label="Text size" value={textSize} onChange={next => { setContentTextSize(next); setTextSize(next); }}
            options={(['compact', 'default', 'comfortable'] as const).map(size => ({ value: size, label: capitalize(size) }))} />
        </Row>
        <Row label="Open new files automatically" description="Show the first file a task makes in the side panel when it finishes.">
          <Toggle label="Open new files automatically" checked={preview} onChange={next => { setAutoOpenOutputs(next); setPreview(next); }} />
        </Row>
      </Card>
      {isNative && (
        <Card title="While working">
          <Row label="Keep the computer awake" description="Stop your PC from sleeping while a task runs.">
            <Toggle label="Keep the computer awake" checked={keepAwake}
              onChange={next => { setKeepAwakeWhileWorking(next); setKeepAwake(next); void setPowerSave(Boolean(running && next)); }} />
          </Row>
        </Card>
      )}
    </>);
}
