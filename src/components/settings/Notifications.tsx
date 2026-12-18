import { useState } from 'react';
import { notifyOn, setNotifyOn, type NotifyEvent } from '@/lib/preferences';
import { Card, Row, Toggle } from './parts';

/** Which background events notify you. */
export function NotificationsSection() {
  const [notify, setNotify] = useState(() => ({ done: notifyOn('done'), approval: notifyOn('approval'), failed: notifyOn('failed') }));
  return (
      <Card title="Notify me while CommandWork is in the background">
        {([
          ['done', 'A task finishes', 'A quiet notification with the chat name.'],
          ['approval', 'A task needs your approval', 'The task waits until you answer.'],
          ['failed', 'A task stops with an error', 'Includes what went wrong.'],
        ] as [NotifyEvent, string, string][]).map(([event, label, description]) => (
          <Row key={event} label={label} description={description}>
            <Toggle label={label} checked={notify[event]} onChange={next => { setNotifyOn(event, next); setNotify(current => ({ ...current, [event]: next })); }} />
          </Row>
        ))}
      </Card>
    );
}
