import { describe, expect, it } from 'vitest';
import { makeInstruction, withoutMakeInstruction } from './make';
import { stepLabel } from './tool-label';

describe('make instructions', () => {
  it('points each file type at its bundled skill', () => {
    expect(makeInstruction('Document')).toContain('officecli-docx skill');
    expect(makeInstruction('Slides')).toContain('officecli-pptx skill');
    expect(makeInstruction('Spreadsheet')).toContain('officecli-xlsx skill');
    expect(makeInstruction('PDF')).toContain('commandwork-pdf skill');
    expect(makeInstruction('Dashboard')).toContain('commandwork-dashboard skill');
    expect(makeInstruction('Website')).toContain('commandwork-website skill');
  });

  it('shows the prompt without the added line', () => {
    expect(withoutMakeInstruction('A deck on Q3' + makeInstruction('Slides'))).toBe('A deck on Q3');
    expect(withoutMakeInstruction('Site\n\nOutput: a website as one self-contained HTML file')).toBe('Site');
    expect(withoutMakeInstruction('Just a question')).toBe('Just a question');
  });

  it('names document steps in plain words', () => {
    expect(stepLabel('officecli add deck.pptx /slide[1]', 'in_progress')).toBe('Working on the file');
    expect(stepLabel('mcp__commandwork_files__save_pdf', 'completed')).toBe('Saved the PDF');
  });
});
