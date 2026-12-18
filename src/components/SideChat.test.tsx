import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { setState } from '@/state/store';

vi.mock('@/lib/bridge');
const { request } = await import('@/lib/__mocks__/bridge');
const { SideChat } = await import('./SideChat');

afterEach(cleanup);

it('a side question carries the chat beside it and an added picture, and shows the picture in the message', async () => {
  setState({ phase: 'connected', items: [{ id: '1', kind: 'user', text: 'Open TensorFlow Playground' }, { id: '2', kind: 'assistant', text: 'Opened it with tanh.' }] });
  render(<SideChat />);
  const picture = new File(['png'], 'shot.png', { type: 'image/png' });
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [picture] } });
  await screen.findByAltText('Picture 1');
  fireEvent.change(screen.getByRole('textbox', { name: 'Side question' }), { target: { value: 'what is this?' } });
  fireEvent.click(screen.getByTitle('Send'));
  await waitFor(() => expect(request).toHaveBeenCalledWith('side:ask', expect.objectContaining({
    question: 'what is this?',
    context: 'User: Open TensorFlow Playground\n\nAssistant: Opened it with tanh.',
    images: [{ data: expect.any(String), mimeType: 'image/png' }],
  })));
  expect(screen.getAllByAltText('Picture 1')).toHaveLength(1);
});
