const ERROR_RULES: Array<{ test: RegExp; message: string }> = [
  {
    test: /\boauth\b|connector.*(unauthori[sz]ed|\b401\b|expired|token)/i,
    message: 'A connected service needs to be reconnected before it can be used.',
  },
  {
    test: /unauthenticated|not authenticated|unauthorized|\b401\b|invalid api key|\bsign(ed)? in\b|\blog(ged)? in\b|\bauth(entication)? (required|failed|expired)\b/i,
    message: 'Your Command Code account needs to be signed in before continuing.',
  },
  {
    test: /\b429\b|rate.?limit|too many requests|quota|out of credits|insufficient (credits?|balance|funds)|billing/i,
    message: 'Usage or rate limit reached. Wait a moment or switch models.',
  },
  {
    test: /model (?:is )?(?:unavailable|not found|not supported)|provider unavailable|context length|max tokens|prompt is too long/i,
    message: 'This model could not complete the request. Try switching models or starting a new chat.',
  },
  {
    test: /project folder not found/i,
    message: 'Project folder not found. It may have been moved or deleted. Relink or remove it from the sidebar.',
  },
  {
    test: /command code is not installed|install command code|spawn command-code enoent|command-code.*not found/i,
    message: 'Command Code could not be found on this device. Check your installation and try again.',
  },
  {
    test: /enoent|no such file or directory/i,
    message: 'A file or folder could not be found. It may have been moved or deleted.',
  },
  {
    test: /\benospc\b|no space left|disk (is )?full|insufficient disk space/i,
    message: 'The disk is full. Free up some space and try again.',
  },
  {
    test: /eperm|eacces|ebusy|operation not permitted|permission denied|access is denied/i,
    message: 'CommandWork does not have permission to access a required file or folder.',
  },
  {
    test: /econnrefused|econnreset|enotfound|etimedout|timed out|timeout|broken pipe|disconnect|connection (?:closed|reset|refused)|not connected|fetch failed|network/i,
    message: 'Connection to Command Code was interrupted. Reconnect to try again.',
  },
  {
    test: /unsupported acp|json-rpc|-3260[0-3]|-32700|-32000|method not found|invalid params/i,
    message: 'Command Code hit an unexpected communication issue. Try again or start a new chat.',
  },
  {
    test: /playwright|target closed|err_name_not_resolved|err_connection_refused|navigation failed/i,
    message: 'The built-in browser could not load that page. Check the address and try again.',
  },
  {
    test: /uiautomation|window not found|desktop-use|desktop control/i,
    message: 'Desktop control could not reach that window. Make sure it is open and try again.',
  },
  {
    test: /\babort(ed)?\b|\bcancel(led|ed)?\b/i,
    message: 'Task stopped.',
  },
];

export function friendlyError(error: unknown): string {
  // Electron wraps every main-process error as "Error invoking remote method 'x': Error: ...".
  const raw = (error instanceof Error ? error.message : String(error ?? ''))
    .replace(/^Error invoking remote method '[^']*':\s*(?:Error:\s*)?/, '')
    .trim();
  if (!raw) return 'Something went wrong. Please try again.';

  for (const rule of ERROR_RULES) {
    if (rule.test.test(raw)) return rule.message;
  }

  const cleaned = raw
    .replace(/^(?:Error|TypeError|RangeError|ACP|IPC|RPC):\s*/i, '')
    .replace(/\s*\(code\s*-?\d+\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || /spawn\s+\S+|stack|at\s+\S+\s+\(/i.test(cleaned)) {
    return 'Something went wrong. Please try again.';
  }

  return cleaned.length > 160 ? `${cleaned.slice(0, 157).trimEnd()}…` : cleaned;
}
