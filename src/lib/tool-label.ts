import { browserOperationLabels } from './browser-status';

interface SemanticActionInfo {
  category: 'deliverable' | 'research' | 'data' | 'system' | 'browser' | 'communication';
  categoryLabel: string;
  icon: string;
  headline: string;
  intent: string;
  technicalDetails?: string;
  deliverablePath?: string;
}

export function extractDeliverablePath(title: string): string | null {
  const docMatch = title.match(/^(?:Write|Edit|Create|Read):\s*([^\r\n]+\.(docx|xlsx|pptx|pdf|csv|md|html))/i);
  if (docMatch) {
    return docMatch[1].trim();
  }
  return null;
}

export function parseSemanticAction(title: string, _rawContent?: unknown): SemanticActionInfo {
  const deliverablePath = extractDeliverablePath(title) || undefined;

  // Making documents: name the work, not the bundled tools behind it.
  if (/save_pdf/i.test(title)) {
    return { category: 'data', categoryLabel: 'Document', icon: '📄', headline: 'Saving the PDF', intent: 'Turning the page into a PDF.', technicalDetails: title, deliverablePath };
  }
  if (/\bofficecli\b|inline-charts\.mjs/i.test(title)) {
    return { category: 'data', categoryLabel: 'Document', icon: '📄', headline: 'Working on the file', intent: 'Building and checking the document.', technicalDetails: title, deliverablePath };
  }
  if (/activate_skill|load_skill/i.test(title)) {
    return { category: 'research', categoryLabel: 'Document', icon: '📄', headline: 'Getting ready', intent: 'Reading how to make this kind of file.', technicalDetails: title };
  }

  // Desktop automation
  if (/desktop_windows/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Desktop',
      icon: '🖥️',
      headline: 'List open application windows',
      intent: 'Checking which desktop windows are currently open.',
      technicalDetails: title,
    };
  }
  if (/desktop_focus/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Desktop',
      icon: '🖥️',
      headline: 'Focus an application window',
      intent: 'Restoring and bringing the target application window to the front.',
      technicalDetails: title,
    };
  }
  if (/desktop_launch/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Desktop',
      icon: '🖥️',
      headline: 'Launch an application',
      intent: 'Opening the requested Windows application.',
      technicalDetails: title,
    };
  }
  if (/desktop_read_ui/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Desktop',
      icon: '🖥️',
      headline: 'Read application text and controls',
      intent: 'Inspecting the target window via Windows UI Automation.',
      technicalDetails: title,
    };
  }
  if (/desktop_snapshot/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Desktop',
      icon: '🖥️',
      headline: 'Capture an application window',
      intent: 'Taking a screenshot of the target window to read its contents.',
      technicalDetails: title,
    };
  }
  if (/desktop_action/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Desktop',
      icon: '🖥️',
      headline: 'Interact with an application window',
      intent: 'Sending a click, scroll, or keystroke to the target window.',
      technicalDetails: title,
    };
  }

  // Browser automation
  const op = title.match(/browser_(navigate_back|navigate|snapshot|evaluate|take_screenshot|click|type|fill_form|press_key|scroll|wait_for)/)?.[1];
  if (op) {
    const label = browserOperationLabels[({
      snapshot: 'observe', evaluate: 'observe', take_screenshot: 'observe',
      type: 'fill', fill_form: 'fill', press_key: 'key',
      navigate_back: 'navigate', wait_for: 'observe'
    } as Record<string, string>)[op] || op] || 'Web research';
    return {
      category: 'browser',
      categoryLabel: 'Web Automation',
      icon: '🌐',
      headline: label,
      intent: 'Interacting with online content to research facts and live references.',
      technicalDetails: title,
    };
  }

  // Web search and fetch
  if (/web_search|search_engine|brave_search|google_search/i.test(title)) {
    return {
      category: 'research',
      categoryLabel: 'Online Research',
      icon: '🔍',
      headline: 'Searching the web for information',
      intent: 'Locating authoritative sources and data points for your task.',
      technicalDetails: title,
    };
  }

  if (/web_fetch|fetch_page|scrape/i.test(title)) {
    return {
      category: 'research',
      categoryLabel: 'Source Extraction',
      icon: '📖',
      headline: 'Reading research source',
      intent: 'Extracting key facts and data points from an online document.',
      technicalDetails: title,
    };
  }

  // Office & Deliverable creation
  const docMatch = title.match(/^(?:Write|Edit|Create):\s*(.+\.(docx|xlsx|pptx|pdf|csv|md|html))/i);
  if (docMatch) {
    const filename = docMatch[1].split(/[\\/]/).pop() || docMatch[1];
    const ext = docMatch[2].toLowerCase();
    const kind = ext === 'docx' ? 'Word Document' : ext === 'xlsx' ? 'Excel Spreadsheet' : ext === 'pptx' ? 'Slide Deck' : ext === 'pdf' ? 'PDF Deliverable' : ext === 'csv' ? 'Data Table' : 'Executive Brief';
    return {
      category: 'deliverable',
      categoryLabel: 'Deliverable Synthesis',
      icon: '📄',
      headline: `Drafting ${kind}: ${filename}`,
      intent: `Generating your ${kind} with structured content and executive formatting.`,
      technicalDetails: title,
      deliverablePath: docMatch[1].trim(),
    };
  }

  // Page fetch: name the site, not the whole URL.
  const fetched = /^Fetch:\s*(\S+)/i.exec(title);
  if (fetched) {
    let site = fetched[1];
    try { site = new URL(site).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
    return {
      category: 'research',
      categoryLabel: 'Research',
      icon: '🌐',
      headline: `Reading ${site}`,
      intent: '',
      technicalDetails: title,
    };
  }

  // General write/edit
  if (/^(Write|Edit):/i.test(title)) {
    // The engine may cut long titles with "..."; show one clean ellipsis.
    const filename = (title.replace(/^(Write|Edit):\s*/i, '').split(/[\\/]/).pop() || 'document').replace(/\.*(?:\.{3}|…)$/, '…');
    return {
      category: 'deliverable',
      categoryLabel: 'Document Update',
      icon: '📝',
      headline: `Saving ${filename}`,
      intent: '',
      technicalDetails: title,
      deliverablePath: title.replace(/^(Write|Edit):\s*/i, '').trim(),
    };
  }

  // Read documents
  if (/^Read:/i.test(title)) {
    const filename = title.replace(/^Read:\s*/i, '').split(/[\\/]/).pop() || 'document';
    return {
      category: 'research',
      categoryLabel: 'Document Review',
      icon: '📂',
      headline: `Reviewing ${filename}`,
      intent: 'Extracting context and background from project materials.',
      technicalDetails: title,
    };
  }

  // Shell / script executions - contextual classification
  if (/python|python3/i.test(title)) {
    return {
      category: 'data',
      categoryLabel: 'Data Analysis',
      icon: '📊',
      headline: 'Running analytical calculation script',
      intent: 'Processing figures and data points for the deliverable.',
      technicalDetails: title,
    };
  }

  if (/curl|wget|download/i.test(title)) {
    return {
      category: 'research',
      categoryLabel: 'Asset Acquisition',
      icon: '📥',
      headline: 'Downloading research assets',
      intent: 'Retrieving reference documents or data files.',
      technicalDetails: title,
    };
  }

  if (/git\s+(status|diff|log|add|commit|branch|checkout)/i.test(title)) {
    return {
      category: 'system',
      categoryLabel: 'Version Checkpoint',
      icon: '🔖',
      headline: 'Saving project milestone checkpoint',
      intent: 'Tracking deliverable progress and history.',
      technicalDetails: title,
    };
  }

  if (/\b(ls|dir|find|Get-ChildItem)\b/i.test(title)) {
    return {
      category: 'research',
      categoryLabel: 'Workspace Inspection',
      icon: '📁',
      headline: 'Surveying project folder',
      intent: 'Cataloging workspace materials and available files.',
      technicalDetails: title,
    };
  }

  if (/bash|execute_command|run_command|shell|terminal|powershell/i.test(title)) {
    return {
      category: 'data',
      categoryLabel: 'Task Automation',
      icon: '⚡',
      headline: 'Running a command',
      intent: 'Running a command in this chat\'s folder.',
      technicalDetails: title,
    };
  }

  // Fallback
  // mcp__<server>__<tool>: keep only the tool, and drop a repeat of the server's subject ("browser browser find").
  const clean = title.replace(/^mcp__(?:[a-z]+_)*?([a-z]+)__(?:\1_)?/i, '').replaceAll('_', ' ');
  return {
    category: 'system',
    categoryLabel: 'Project Action',
    icon: '✨',
    headline: clean.charAt(0).toUpperCase() + clean.slice(1),
    intent: '',
    technicalDetails: title,
    deliverablePath,
  };
}

export function toolLabel(title: string) {
  const semantic = parseSemanticAction(title);
  return semantic.headline;
}

const PAST_TENSE_PREFIXES: [RegExp, string][] = [
  [/^Updating\b/, 'Updated'],
  [/^Reviewing\b/, 'Reviewed'],
  [/^Drafting\b/, 'Drafted'],
  [/^Searching\b/, 'Searched'],
  [/^Reading\b/, 'Read'],
  [/^Running\b/, 'Ran'],
  [/^Downloading\b/, 'Downloaded'],
  [/^Saving\b/, 'Saved'],
  [/^Surveying\b/, 'Surveyed'],
  [/^Executing\b/, 'Executed'],
  [/^Creating\b/, 'Created'],
  [/^Writing\b/, 'Wrote'],
  [/^Editing\b/, 'Edited'],
];

export function stepLabel(title: string, status: string): string {
  const headline = toolLabel(title);
  if (status !== 'completed') return headline;
  for (const [pattern, replacement] of PAST_TENSE_PREFIXES) {
    if (pattern.test(headline)) return headline.replace(pattern, replacement);
  }
  return headline;
}

export function formatDurationSeconds(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

export function translatePlanStep(content: string): string {
  if (!content) return '';
  const trimmed = content.trim();

  // Document creations
  const docMatch = trimmed.match(/^(?:Write|Edit|Create|Draft)\s*(?:file)?:\s*(.+\.(docx|xlsx|pptx|pdf|csv|md|html))/i);
  if (docMatch) {
    const filename = docMatch[1].split(/[\\/]/).pop() || docMatch[1];
    const ext = docMatch[2].toLowerCase();
    const kind = ext === 'docx' ? 'Word Document' : ext === 'xlsx' ? 'Spreadsheet' : ext === 'pptx' ? 'Slide Deck' : ext === 'pdf' ? 'PDF Deliverable' : ext === 'csv' ? 'Data Table' : 'Executive Brief';
    return `Draft ${kind}: ${filename}`;
  }

  // Common developer jargon in plan steps -> knowledge worker terms
  if (/^git\b/i.test(trimmed) || /commit|branch|worktree/i.test(trimmed)) {
    return 'Save milestone version checkpoint';
  }
  if (/^npm\s+(install|ci|run)\b|^pnpm\b|^pip\s+install/i.test(trimmed)) {
    return 'Prepare project tools and dependencies';
  }
  if (/test|pytest|vitest|jest|validate/i.test(trimmed)) {
    return 'Verify deliverable quality and formatting';
  }
  if (/^python\b/i.test(trimmed)) {
    return 'Run analytical data calculations';
  }
  if (/search|scrape|fetch|browse/i.test(trimmed)) {
    return 'Research online sources and references';
  }

  return trimmed;
}
