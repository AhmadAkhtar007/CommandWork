import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Select } from './select';

const options = [{ value: '', label: 'Same as last chat' }, { value: 'fast', label: 'Fast' }, { value: 'deep', label: 'Deep' }];
function Harness() {
  const [value, setValue] = useState('');
  return <><Select label="Effort" value={value} options={options} onChange={setValue} /><output>{value || 'none'}</output></>;
}

describe('the app dropdown', () => {
  afterEach(cleanup);

  it('shows the current choice, opens a branded list, and picks by click', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Effort' });
    expect(trigger.textContent).toBe('Same as last chat');
    fireEvent.click(trigger);
    expect(screen.getByRole('option', { name: 'Same as last chat' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('option', { name: 'Deep' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByText('deep')).toBeInTheDocument();
  });

  it('works from the keyboard', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Effort' }));
    const list = screen.getByRole('listbox');
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(screen.getByText('fast')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Effort' }).textContent).toBe('Fast');
  });

  it('a disabled dropdown does not open', () => {
    render(<Select label="Effort" value="" options={options} onChange={() => {}} disabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Effort' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
