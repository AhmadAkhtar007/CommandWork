import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MakePills } from './MakePicker';
import { makeInstruction } from '@/lib/make';

describe('make pills', () => {
  afterEach(cleanup);
  it('files sit on the first row, Dashboard and Website on the second', () => {
    render(<MakePills value="" onChange={() => {}} />);
    const [files, pages] = Array.from(screen.getByRole('group', { name: 'Make' }).children) as HTMLElement[];
    expect(within(files).getAllByRole('button').map(b => b.textContent)).toEqual(['Document', 'Slides', 'Spreadsheet', 'PDF']);
    expect(within(pages).getAllByRole('button').map(b => b.textContent)).toEqual(['Dashboard', 'Website']);
  });

  it('choosing Website asks for an HTML site', () => {
    const onChange = vi.fn();
    render(<MakePills value="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Website' }));
    expect(onChange).toHaveBeenCalledWith('Website');
    expect(makeInstruction('Website')).toContain('website as one self-contained HTML file');
    expect(makeInstruction('Dashboard')).toContain('dashboard as one self-contained HTML file');
  });
});
