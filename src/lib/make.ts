import { FileSpreadsheet, FileText, FileType2, Presentation } from 'lucide-react';

export type MakeKind = 'Document' | 'Slides' | 'Spreadsheet' | 'PDF';

/** Each type wears the colour people already know it by: Word blue, PowerPoint orange, Excel green, PDF red. */
export const KINDS: { kind: MakeKind; icon: typeof FileText; color: string; ask: string; prompt: string }[] = [
  { kind: 'Document', icon: FileText, color: 'text-[#4b8bf5]', ask: 'a Word document (.docx)', prompt: 'Write a Word document about ' },
  { kind: 'Slides', icon: Presentation, color: 'text-[#f0773a]', ask: 'a PowerPoint deck (.pptx)', prompt: 'Make a PowerPoint deck about ' },
  { kind: 'Spreadsheet', icon: FileSpreadsheet, color: 'text-[#2fb36b]', ask: 'an Excel spreadsheet (.xlsx)', prompt: 'Build an Excel spreadsheet that ' },
  { kind: 'PDF', icon: FileType2, color: 'text-[#ef4d4d]', ask: 'a PDF report', prompt: 'Write a PDF report on ' },
];

/** The line added to the prompt, so the agent knows exactly what to deliver. */
export const makeInstruction = (kind: MakeKind | '') => {
  const entry = KINDS.find(item => item.kind === kind);
  return entry ? `\n\nOutput: ${entry.ask}` : '';
};

