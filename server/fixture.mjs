#!/usr/bin/env node
// Deterministic ACP agent used to verify CommandWork without spending model credits.
// Speaks the same JSON-RPC over stdio that `cmd acp` does.

import { createInterface } from 'node:readline';

const sessions = new Map();
let nextSession = 1;
let nextPermission = 1000;

const MODELS = [
  { value: 'fixture/fast', name: 'Fixture Fast', description: 'Deterministic test model' },
  { value: 'fixture/deep', name: 'Fixture Deep', description: 'Slower deterministic test model' },
];

const MODES = [
  { id: 'default', name: 'Standard', description: 'Ask before running tools that change anything.' },
  { id: 'plan', name: 'Plan', description: 'Research and plan only — no edits or commands.' },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const write = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');


function sendUpdate(sessionId, update) {
  write({ method: 'session/update', params: { sessionId, update } });
}

function configOptions(session) {
  return [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: session.model,
      options: MODELS,
    },
    {
      id: 'effort',
      name: 'Effort',
      description: 'Reasoning effort for the current model',
      category: 'thought_level',
      type: 'select',
      currentValue: session.effort,
      options: [
        { value: 'default', name: 'Default' },
        { value: 'low', name: 'Low' },
        { value: 'high', name: 'High' },
      ],
    },
  ];
}

function newSession(cwd) {
  const sessionId = 'fixture-' + process.pid + '-' + nextSession++;
  const session = {
    sessionId,
    cwd,
    title: undefined,
    updatedAt: new Date().toISOString(),
    model: MODELS[0].value,
    effort: 'default',
    modeId: 'default',
    history: [],
  };
  sessions.set(sessionId, session);
  return session;
}

const pending = new Map();

function askPermission(sessionId, request) {
  const id = nextPermission++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    // Marked risky the way Command Code marks them, so Copilot shows the prompt.
    write({ id, method: 'session/request_permission', params: { sessionId, _meta: { risk: { kind: 'outside-workspace' } }, ...request } });
  });
}

async function runTurn(session, text) {
  const sessionId = session.sessionId;
  session.history.push({ role: 'user', text });
  session.updatedAt = new Date().toISOString();

  sendUpdate(sessionId, {
    sessionUpdate: 'plan',
    entries: [
      { content: 'Inspect the project layout', priority: 'high', status: 'in_progress' },
      { content: 'Apply the greeting edit', priority: 'high', status: 'pending' },
      { content: 'Explain what changed', priority: 'medium', status: 'pending' },
    ],
  });
  await sleep(60);

  sendUpdate(sessionId, {
    sessionUpdate: 'tool_call',
    toolCallId: 'call-read-1',
    title: 'Read src/app.ts',
    kind: 'read',
    status: 'in_progress',
    content: [],
  });
  await sleep(80);
  sendUpdate(sessionId, {
    sessionUpdate: 'tool_call_update',
    toolCallId: 'call-read-1',
    status: 'completed',
    content: [{ type: 'content', content: { type: 'text', text: 'export const app = 1;' } }],
  });
  await sleep(40);

  sendUpdate(sessionId, {
    sessionUpdate: 'agent_message_chunk',
    messageId: 'msg-1',
    content: { type: 'text', text: 'I found the app module. Two files could take the change.' },
  });
  await sleep(40);

  const choice = await askPermission(sessionId, {
    toolCall: {
      toolCallId: 'call-question-1',
      title: 'Which file should I edit?',
      kind: 'other',
      status: 'pending',
      content: [{ type: 'content', content: { type: 'text', text: 'Both files export a greeting target.' } }],
    },
    options: [
      { optionId: 'src/app.ts', name: 'src/app.ts', kind: 'allow_once' },
      { optionId: 'src/index.ts', name: 'src/index.ts', kind: 'allow_once' },
    ],
  });

  const target = choice?.outcome?.outcome === 'selected' ? choice.outcome.optionId : 'src/app.ts';

  sendUpdate(sessionId, {
    sessionUpdate: 'plan',
    entries: [
      { content: 'Inspect the project layout', priority: 'high', status: 'completed' },
      { content: 'Apply the greeting edit to ' + target, priority: 'high', status: 'in_progress' },
      { content: 'Explain what changed', priority: 'medium', status: 'pending' },
    ],
  });
  await sleep(40);

  const approval = await askPermission(sessionId, {
    toolCall: {
      toolCallId: 'call-edit-1',
      title: 'Edit ' + target,
      kind: 'edit',
      status: 'pending',
      content: [
        {
          type: 'diff',
          path: target,
          oldText: 'export const app = 1;',
          newText: 'export const app = 1;\nexport const greeting = "hello";',
        },
      ],
    },
    options: [
      { optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' },
      { optionId: 'allow-always', name: 'Always allow edits', kind: 'allow_always' },
      { optionId: 'reject-once', name: 'Reject', kind: 'reject_once' },
    ],
  });

  const rejected =
    approval?.outcome?.outcome !== 'selected' || approval.outcome.optionId === 'reject-once';

  sendUpdate(sessionId, {
    sessionUpdate: 'tool_call',
    toolCallId: 'call-edit-1',
    title: 'Edit ' + target,
    kind: 'edit',
    status: rejected ? 'failed' : 'completed',
    content: [],
  });
  await sleep(40);

  const answer = rejected
    ? 'Understood — I left the file untouched.'
    : 'Done. I added a `greeting` export to ' + target + ' and left the rest alone.';

  sendUpdate(sessionId, {
    sessionUpdate: 'agent_message_chunk',
    messageId: 'msg-2',
    content: { type: 'text', text: answer },
  });
  sendUpdate(sessionId, {
    sessionUpdate: 'plan',
    entries: [
      { content: 'Inspect the project layout', priority: 'high', status: 'completed' },
      { content: 'Apply the greeting edit to ' + target, priority: 'high', status: rejected ? 'pending' : 'completed' },
      { content: 'Explain what changed', priority: 'medium', status: 'completed' },
    ],
  });

  session.history.push({ role: 'assistant', text: answer });
  if (text.includes('#late-title')) {
    // Mimic Command Code generating the title after the turn ends, past the controller's retry window.
    setTimeout(() => {
      session.title = 'Late generated title';
      sendUpdate(session.sessionId, { sessionUpdate: 'session_info_update', title: session.title });
    }, 200);
  } else {
    session.title = session.title ?? text.slice(0, 48);
  }
  session.updatedAt = new Date().toISOString();

  return { stopReason: rejected ? 'refusal' : 'end_turn' };
}

async function handle(message) {
  const { method, params } = message;

  if (method === 'initialize') {
    return {
      protocolVersion: 1,
      agentCapabilities: {
        loadSession: true,
        promptCapabilities: { image: false, audio: false, embeddedContext: true },
        sessionCapabilities: { list: {}, resume: {}, close: {} },
      },
      authMethods: [
        { id: 'fixture', name: 'Fixture login', description: 'No authentication required.' },
      ],
      agentInfo: { name: 'CommandWork Fixture', version: '0.1.0' },
    };
  }

  if (method === 'session/new') {
    const session = newSession(params?.cwd ?? '.');
    return {
      sessionId: session.sessionId,
      modes: { currentModeId: session.modeId, availableModes: MODES },
      configOptions: configOptions(session),
    };
  }

  if (method === 'session/list') {
    const cwd = params?.cwd;
    const list = [...sessions.values()]
      .filter((session) => !cwd || session.cwd === cwd)
      .map((session) => ({
        sessionId: session.sessionId,
        cwd: session.cwd,
        title: session.title ?? 'Untitled session',
        updatedAt: session.updatedAt,
      }));
    return { sessions: list };
  }

  if (method === 'session/load' || method === 'session/resume') {
    const session = sessions.get(params?.sessionId);
    if (!session) throw { code: -32002, message: 'Unknown session' };
    if (method === 'session/load') {
      for (const entry of session.history) {
        sendUpdate(session.sessionId, {
          sessionUpdate: entry.role === 'user' ? 'user_message_chunk' : 'agent_message_chunk',
          content: { type: 'text', text: entry.text },
        });
        await sleep(10);
      }
    }
    return {
      modes: { currentModeId: session.modeId, availableModes: MODES },
      configOptions: configOptions(session),
    };
  }

  if (method === 'session/prompt') {
    const session = sessions.get(params?.sessionId);
    if (!session) throw { code: -32002, message: 'Unknown session' };
    const text = (params?.prompt ?? [])
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n');
    return runTurn(session, text);
  }

  if (method === 'session/set_config_option') {
    const session = sessions.get(params?.sessionId);
    if (!session) throw { code: -32002, message: 'Unknown session' };
    if (params.configId === 'model') session.model = params.value;
    if (params.configId === 'effort') session.effort = params.value;
    return { configOptions: configOptions(session) };
  }

  if (method === 'session/set_mode') {
    const session = sessions.get(params?.sessionId);
    if (!session) throw { code: -32002, message: 'Unknown session' };
    session.modeId = params.modeId;
    return { modes: { currentModeId: session.modeId, availableModes: MODES } };
  }

  if (method === 'session/close') return {};

  throw { code: -32601, message: 'Unsupported method: ' + method };
}

createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }

  if (message.method === undefined && message.id !== undefined) {
    const resolve = pending.get(message.id);
    if (resolve) {
      pending.delete(message.id);
      resolve(message.result ?? message.error ?? {});
    }
    return;
  }

  if (message.id === undefined) return;

  try {
    const result = await handle(message);
    write({ id: message.id, result: result ?? {} });
  } catch (error) {
    write({ id: message.id, error: { code: error?.code ?? -32603, message: error?.message ?? 'Fixture error' } });
  }
});
