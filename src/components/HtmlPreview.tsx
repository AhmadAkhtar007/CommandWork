import { Code2, Eye } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { CodePreview } from './CodePreview';
import { sealHtml } from '@/lib/seal-html';

/** An HTML file shown as the page it makes, with a switch to its code. */
export function HtmlPreview({ name, content }: { name: string; content: string }) {
  const [mode, setMode] = useState<'preview' | 'code'>('preview');
  const button = (value: typeof mode, label: string, Icon: typeof Eye) => (
    <button type="button" role="radio" aria-checked={mode === value} aria-label={label} title={label} onClick={() => setMode(value)}
      className={cn('rounded p-1.5 transition-colors', mode === value ? 'bg-white/[0.1] text-text' : 'text-mutedtext hover:text-text')}>
      <Icon className="size-3.5" />
    </button>
  );
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div role="radiogroup" aria-label="Show as" className="absolute right-3 top-3 z-10 flex gap-0.5 rounded-md border border-border bg-card p-0.5 shadow-lg shadow-black/40">
        {button('preview', 'Preview', Eye)}
        {button('code', 'Code', Code2)}
      </div>
      {mode === 'preview'
        ? <iframe title={`Preview of ${name}`} sandbox="allow-scripts" srcDoc={sealHtml(content)} className="min-h-0 flex-1 border-0 bg-white" />
        : <CodePreview name={name} content={content} />}
    </div>
  );
}
