import { useEffect, useState } from 'react';
import { isNative, request } from '@/lib/bridge';
import { useAppState } from '@/state/store';
import { Card, Row } from './parts';

/** Versions and keyboard shortcuts. */
export function AboutSection() {
  const { agent } = useAppState();
  const [info, setInfo] = useState<{ version: string }>();
  useEffect(() => { if (isNative) void request<{ version: string }>('app:info').then(setInfo, () => {}); }, []);
  return (<>
      <Card>
        <Row label="CommandWork" description="This app.">
          <span className="text-xs tabular-nums text-mutedtext">{info ? `v${info.version}` : '—'}</span>
        </Row>
        <Row label="Command Code" description="The agent CommandWork runs on, with your account's models, credits and permissions.">
          <span className="text-xs tabular-nums text-mutedtext">{agent ? `v${agent.version}` : 'Not connected'}</span>
        </Row>
      </Card>
      <Card title="Keyboard shortcuts">
        {[['Find chats', 'Ctrl + K'], ['Show or hide the sidebar', 'Ctrl + B'], ['New line in a message', 'Shift + Enter'],
          ['Use the suggested message', 'Tab'], ['Close search or settings', 'Esc']].map(([label, keys]) => (
          <div key={label} className="flex items-center justify-between border-b border-border py-3 last:border-b-0">
            <span className="text-[13px] text-text">{label}</span>
            <kbd className="rounded-md border border-white/15 bg-white/[0.03] px-2 py-0.5 text-xs text-mutedtext">{keys}</kbd>
          </div>
        ))}
      </Card>
    </>);
}
