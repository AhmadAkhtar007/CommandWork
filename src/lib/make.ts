import { FileSpreadsheet, FileText, FileType2, Globe, LayoutDashboard, Presentation } from 'lucide-react';

export type MakeKind = 'Document' | 'Slides' | 'Spreadsheet' | 'PDF' | 'Dashboard' | 'Website';

/**
 * Each type wears the colour people already know it by: Word blue, PowerPoint orange, Excel green, PDF red.
 * Row 2 is for things built as pages: Dashboard violet, Website cyan.
 * skill names the bundled skill (server/office/skills) that makes the file.
 */
export const KINDS: { kind: MakeKind; icon: typeof FileText; color: string; ask: string; skill: string; prompt: string; row?: 2 }[] = [
  { kind: 'Document', icon: FileText, color: 'text-[#4b8bf5]', ask: 'a Word document (.docx)', skill: 'officecli-docx', prompt: 'Write a Word document about ' },
  { kind: 'Slides', icon: Presentation, color: 'text-[#f0773a]', ask: 'a PowerPoint deck (.pptx)', skill: 'officecli-pptx', prompt: 'Make a PowerPoint deck about ' },
  { kind: 'Spreadsheet', icon: FileSpreadsheet, color: 'text-[#2fb36b]', ask: 'an Excel spreadsheet (.xlsx)', skill: 'officecli-xlsx', prompt: 'Build an Excel spreadsheet that ' },
  { kind: 'PDF', icon: FileType2, color: 'text-[#ef4d4d]', ask: 'a PDF report', skill: 'commandwork-pdf', prompt: 'Write a PDF report on ' },
  { kind: 'Dashboard', icon: LayoutDashboard, color: 'text-[#a07cf5]', ask: 'an interactive dashboard as one self-contained HTML file', skill: 'commandwork-dashboard', prompt: 'Build a dashboard that shows ', row: 2 },
  { kind: 'Website', icon: Globe, color: 'text-[#22b8d6]', ask: 'a website as one self-contained HTML file', skill: 'commandwork-website', prompt: 'Build a website for ', row: 2 },
];

/** The line added to the prompt, so the agent knows exactly what to deliver and which bundled skill makes it. */
export const makeInstruction = (kind: MakeKind | '') => {
  const entry = KINDS.find(item => item.kind === kind);
  if (!entry) return '';
  return `\n\nOutput: ${entry.ask}. Use the ${entry.skill} skill. When it is done, just say the file is ready, by name; don't describe tools or commands.`;
};

/** The prompt as the user wrote it, without the line a Make pill added (older chats have it without a skill). */
export const withoutMakeInstruction = (text: string) => {
  for (const { kind, ask } of KINDS) {
    for (const line of [makeInstruction(kind), `\n\nOutput: ${ask}`]) {
      if (text.endsWith(line)) return text.slice(0, -line.length);
    }
  }
  return text;
};
