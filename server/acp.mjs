import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { appFor, grantCovers, isApproved, isHarmless, isInside, normalizeAccess, rememberApproval } from './approvals.mjs';
import { memoryDir } from './memory.mjs';
import { commandCodeLaunch } from './command-code.mjs';
import { withOffice } from './office/index.mjs';

const execute = promisify(execFile);
/** Open chats, so CommandWork's own tools can reach the chat that called them. */
const live = new Set();
export const findSession = (cwd, sessionId) => [...live].find(session => session.cwd === cwd && session.sessionId === sessionId);

export class AcpSession extends EventEmitter {
  #child;
  #pending = new Map();
  #permissions = new Map();
  /** Apps allowed "for this chat": later requests from them are answered without asking. */
  #chatApps = new Set();
  /** What the user allowed up front for this chat (request_access): apps and folders outside the chat's folder. */
  #grant = { apps: [], folders: [] };
  /** Waiting request_access calls, by their card id (negative, so they never clash with Command Code's ids). */
  #access = new Map();
  #nextAccess = -1;
  /** Files CommandWork's own tools wrote for this chat, which they may write again. */
  #made = new Set();
  #nextId = 1;
  #running = false;
  #sessionId;
  #modes;
  /** Slash commands the agent offers; kept so a chat opened later still has them. */
  #commands = [];
  #configOptions = [];
  #capabilities = {};
  #initPromise = null;

  constructor(cwd, launch, mcpServers = [], workspaceKind = 'project', taste = {}, extraDirs = []) {
    super();
    this.mcpServers = mcpServers;
    this.cwd = cwd;
    this.workspaceKind = workspaceKind;
    this.taste = taste;
    this.launch = launch;
    this.extraDirs = Array.isArray(extraDirs) ? extraDirs.filter(d => typeof d === 'string' && d.trim()) : [];
    live.add(this);
  }

  /**
   * Copilot's one-line access card: the agent names the apps and outside folders a task will need, the user
   * allows or declines once, and allowed ones stop asking for the rest of the chat. Autopilot allows at once.
   */
  requestAccess(input) {
    const access = normalizeAccess(input, this.cwd);
    const granted = () => {
      this.#grant = { apps: [...new Set([...this.#grant.apps, ...access.apps])], folders: [...new Set([...this.#grant.folders, ...access.folders])] };
      return { granted: true };
    };
    if (!access.apps.length && !access.folders.length) return Promise.resolve({ granted: true });
    if (this.#autopilot) return Promise.resolve(granted());
    const id = this.#nextAccess--;
    const request = {
      id, key: null, kind: 'access', access, title: 'Access for this task',
      app: { key: 'access', name: 'CommandWork', type: 'access' },
      options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: "Don't allow", kind: 'reject_once' }],
    };
    this.#permissions.set(id, request);
    const answer = new Promise(resolve => this.#access.set(id, allowed => resolve(allowed ? granted() : { granted: false })));
    this.emit('permission', request);
    return answer;
  }

  get #autopilot() {
    return ['bypass', 'bypassPermissions'].includes(this.#modes?.currentModeId);
  }

  /** Runs one of CommandWork's own file writes. In Copilot it stays in allowed folders and never replaces a file this chat didn't make. */
  async writeFile(file, write) {
    const target = path.resolve(file);
    const key = target.toLowerCase();
    if (!this.#autopilot) {
      if (![this.cwd, ...this.extraDirs, ...this.#grant.folders].some(folder => isInside(target, folder))) {
        throw new Error("That folder is outside this chat's folder. Call request_access for it first, or save in this chat's folder.");
      }
      if (existsSync(target) && !this.#made.has(key)) throw new Error('A file with that name is already there. Save under a new name.');
    }
    const result = await write();
    this.#made.add(key);
    return result;
  }

  #settleAccess(id, allowed) {
    this.#access.get(id)?.(allowed);
    this.#access.delete(id);
    this.#permissions.delete(id);
  }

  get sessionId() {
    return this.#sessionId;
  }

  get running() {
    return this.#running;
  }

  get capabilities() {
    return this.#capabilities;
  }

  get supports() {
    const session = this.#capabilities?.sessionCapabilities ?? {};
    return {
      list: Boolean(session.list),
      resume: Boolean(session.resume),
      close: Boolean(session.close),
      load: Boolean(this.#capabilities?.loadSession),
    };
  }

  state() {
    return {
      sessionId: this.#sessionId,
      cwd: this.cwd,
      running: this.#running,
      modes: this.#modes,
      commands: this.#commands,
      configOptions: this.#configOptions,
      supports: this.supports,
      agent: this.#agent,
      pending: [...this.#permissions.values()],
    };
  }

  #agent;

  async warmup() {
    if (this.#initPromise) return this.#initPromise;
    this.#initPromise = (async () => {
      const { command, args: baseArgs } = this.launch ?? commandCodeLaunch();
      const extraArgs = this.extraDirs.flatMap(dir => ['--add-dir', dir]);
      const acpIndex = baseArgs.lastIndexOf('acp');
      const args = extraArgs.length && acpIndex !== -1
        ? [...baseArgs.slice(0, acpIndex), ...extraArgs, ...baseArgs.slice(acpIndex)]
        : [...baseArgs, ...extraArgs];
      const child = spawn(command, args, {
        cwd: this.cwd,
        env: { ...withOffice(process.env), COMMANDCODE_SKIP_UPDATES: '1', COMMANDWORK_WORKSPACE_KIND: this.workspaceKind, COMMANDWORK_WORKSPACE_PATH: this.cwd, COMMANDWORK_GLOBAL_TASTE: this.taste.global || "", COMMANDWORK_PROJECT_TASTE: this.taste.project || "", COMMANDWORK_TASTE_LEARNER: this.taste.learner ? "1" : "", COMMANDWORK_HELPER: this.taste.helper || "",
          COMMANDWORK_GLOBAL_MEMORY: this.taste.memory?.shared ? memoryDir('global') : "",
          COMMANDWORK_PROJECT_MEMORY: (this.taste.memory && memoryDir('project', this.taste.memory.projectId)) || "" },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.#child = child;
      createInterface({ input: child.stdout, crlfDelay: Infinity })
        .on('line', (line) => this.#receive(line));
      child.stderr.on('data', data => this.emit('diagnostic', data.toString()));
      child.stdin.on('error', (error) => this.#fail(error));
      child.once('error', (error) => this.#fail(error));
      child.once('close', (code, signal) => {
        this.#fail(new Error('Command Code disconnected (' + (signal ?? code) + ').'));
      });

      const handshake = await this.#request('initialize', {
        protocolVersion: 1,
        clientCapabilities: { session: { configOptions: { boolean: {} } } },
        clientInfo: { name: 'commandwork', version: '1.1.0' },
      }, 60_000);
      if (handshake?.protocolVersion !== 1) {
        throw new Error('Command Code returned an unsupported ACP protocol version.');
      }
      this.#capabilities = handshake.agentCapabilities ?? {};
      this.#agent = handshake.agentInfo;
    })();
    try {
      await this.#initPromise;
    } catch (error) {
      this.close();
      throw error;
    }
  }

  async connect(sessionId, resume = false) {
    await this.warmup();
    try {
      return await (sessionId ? this.loadSession(sessionId, resume) : this.createSession());
    } catch (error) {
      this.close();
      throw error;
    }
  }

  /** Chat sessions get the memory tools; helper sessions (no memory info) do not. */
  #withMemory(servers) {
    const memory = this.taste.memory;
    if (!memory || !Array.isArray(servers)) return servers;
    const script = fileURLToPath(new URL('./memory-mcp.mjs', import.meta.url));
    return [...servers, { name: 'commandwork_memory', command: 'node',
      args: [process.platform === 'win32' ? '"' + script + '"' : script, memory.projectId, memory.shared ? '1' : '0'], env: [] }];
  }

  async createSession() {
    const binding = typeof this.mcpServers === 'function' ? await this.mcpServers(this.cwd) : null;
    let session;
    try {
      session = await this.#request('session/new', { cwd: this.cwd, mcpServers: this.#withMemory(binding?.servers ?? this.mcpServers) }, 120_000);
      if (typeof session?.sessionId !== 'string' || !session.sessionId) {
        throw new Error('Command Code did not provide a session ID.');
      }
      binding?.commit(session.sessionId);
    } catch (error) {
      binding?.discard();
      throw error;
    }
    this.#sessionId = session.sessionId;
    this.#adopt(session);
    return this.state();
  }

  async loadSession(sessionId, resume = false) {
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('Pick a session to open.');
    const method = resume && this.supports.resume ? 'session/resume' : 'session/load';
    if (method === 'session/load' && !this.supports.load) throw new Error('This Command Code version cannot reopen sessions.');
    const binding = typeof this.mcpServers === 'function' ? await this.mcpServers(this.cwd, sessionId) : null;
    const previousSession = this.#sessionId;
    this.#sessionId = sessionId;
    try {
      this.#adopt(await this.#request(method, {
        sessionId, cwd: this.cwd, mcpServers: this.#withMemory(binding?.servers ?? this.mcpServers),
      }, 120_000));
      binding?.commit(sessionId);
    } catch (error) {
      binding?.discard();
      this.#sessionId = previousSession;
      throw error;
    }
    return this.state();
  }

  async listSessions() {
    if (!this.supports.list) return { sessions: [] };
    const result = await this.#request('session/list', { cwd: this.cwd }, 30_000);
    return { sessions: Array.isArray(result?.sessions) ? result.sessions : [] };
  }

  async setConfig(configId, value) {
    if (typeof configId !== 'string' || !configId) throw new Error('Choose a setting to change.');
    const result = await this.#request('session/set_config_option', {
      sessionId: this.#sessionId, configId, value,
    }, 30_000);
    if (Array.isArray(result?.configOptions)) this.#configOptions = result.configOptions;
    return this.state();
  }

  async setMode(modeId) {
    const modes = this.#modes?.availableModes ?? [];
    if (!modes.some((mode) => mode.id === modeId)) throw new Error('Choose a mode this session offers.');
    const result = await this.#request('session/set_mode', { sessionId: this.#sessionId, modeId }, 30_000);
    this.#modes = result?.modes ?? { ...this.#modes, currentModeId: modeId };
    return this.state();
  }

  async prompt(value, images = []) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) throw new Error('Enter a task first.');
    // Pictures travel as ACP image blocks, so the agent sees them rather than a file path.
    const pictures = Array.isArray(images) ? images.filter(image =>
      typeof image?.data === 'string' && /^image\/(png|jpeg|webp|gif)$/.test(image?.mimeType)).slice(0, 4) : [];
    if (pictures.length && !this.#capabilities?.promptCapabilities?.image) throw new Error('This agent cannot read images.');
    if (!this.#sessionId) throw new Error('Connect to Command Code first.');
    if (this.#running) throw new Error('A turn is already running.');
    this.#running = true;
    try {
      return await this.#request('session/prompt', {
        sessionId: this.#sessionId,
        prompt: [{ type: 'text', text }, ...pictures.map(({ data, mimeType }) => ({ type: 'image', data, mimeType }))],
      });
    } finally {
      for (const id of this.#access.keys()) this.#settleAccess(id, false);
      this.#permissions.clear();
      this.#running = false;
    }
  }

  /**
   * Answers a request with "chat" (allow this app for the rest of the chat), "always" (allow this app everywhere),
   * "reject", or one of the request's own option ids. Allowing an app also answers its other waiting requests.
   */
  respond(id, choice) {
    const request = this.#permissions.get(id);
    if (!request) return false;
    if (request.kind === 'access') {
      const allowed = ['allow', 'chat', 'always'].includes(choice);
      this.#settleAccess(id, allowed);
      // Requests already waiting that the new grant covers need no card either.
      if (allowed) {
        for (const [otherId, other] of this.#permissions) {
          const allow = other.params && grantCovers(this.#grant, other.params) && other.options.find(item => item.kind === 'allow_once');
          if (!allow) continue;
          this.#send({ id: otherId, result: { outcome: { outcome: 'selected', optionId: allow.optionId } } });
          this.#permissions.delete(otherId);
          this.emit('permissionSettled', otherId);
        }
      }
      return true;
    }
    const kind = { chat: 'allow_once', always: 'allow_once', reject: 'reject_once' }[choice];
    const option = request.options.find(item => item.optionId === choice) ?? (kind && request.options.find(item => item.kind === kind))
      ?? (choice === 'always' ? request.options.find(item => item.kind === 'allow_always') : undefined);
    if (!option) throw new Error('Choose a permission option from the pending request.');
    const allowed = option.kind === 'allow_once' || option.kind === 'allow_always';
    if (allowed && request.key) {
      this.#chatApps.add(request.key);
      if (choice === 'always' || option.kind === 'allow_always') rememberApproval(request.key);
    }
    this.#send({ id, result: { outcome: { outcome: 'selected', optionId: option.optionId } } });
    this.#permissions.delete(id);
    if (allowed && request.key && (choice === 'chat' || choice === 'always')) {
      for (const [otherId, other] of this.#permissions) {
        const allow = other.key === request.key && other.options.find(item => item.kind === 'allow_once');
        if (!allow) continue;
        this.#send({ id: otherId, result: { outcome: { outcome: 'selected', optionId: allow.optionId } } });
        this.#permissions.delete(otherId);
        this.emit('permissionSettled', otherId);
      }
    }
    return true;
  }

  cancelPermission(id) {
    if (this.#permissions.has(id)) this.#cancelPermission(id);
  }

  cancel() {
    if (!this.#running) return;
    for (const id of this.#permissions.keys()) this.#cancelPermission(id);
    this.#send({ method: 'session/cancel', params: { sessionId: this.#sessionId } });
  }

  close() {
    live.delete(this);
    this.#child?.kill();
    this.#fail(new Error('Command Code connection closed.'));
  }

  #adopt(session) {
    if (session?.modes) this.#modes = session.modes;
    if (Array.isArray(session?.configOptions)) this.#configOptions = session.configOptions;
    else if (session?.models?.availableModels && !this.#configOptions.length) {
      this.#configOptions = [{
        id: 'model',
        name: 'Model',
        category: 'model',
        type: 'select',
        currentValue: session.models.currentModelId,
        options: session.models.availableModels.map((model) => ({
          value: model.modelId,
          name: model.name,
          description: model.description,
        })),
      }];
    }
  }

  #send(message) {
    if (!this.#child?.stdin.writable || this.#child.killed) throw new Error('Command Code is disconnected.');
    this.#child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  }

  #request(method, params, timeout) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = timeout && setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error('Command Code timed out during ' + method + '.'));
      }, timeout);
      this.#pending.set(id, { resolve, reject, timer });
      try {
        this.#send({ id, method, params });
      } catch (error) {
        this.#pending.delete(id);
        clearTimeout(timer);
        reject(error);
      }
    });
  }

  #receive(line) {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message?.jsonrpc !== '2.0') return;
    const { id, method, params } = message;
    if (method === 'session/update' && params?.sessionId === this.#sessionId && params.update) {
      if (params.update.sessionUpdate === 'available_commands_update' && Array.isArray(params.update.availableCommands)) {
        this.#commands = params.update.availableCommands.filter(command => typeof command?.name === 'string');
      }
      this.emit('update', params.update);
      return;
    }
    if (method === 'session/request_permission' && id != null) {
      const options = Array.isArray(params?.options) ? params.options.filter((option) =>
        typeof option?.optionId === 'string' && typeof option.name === 'string') : [];
      if (params?.sessionId !== this.#sessionId || !options.length) {
        this.#cancelPermission(id);
        return;
      }
      const app = appFor(params.toolCall);
      const key = app?.key ?? null;
      if (isApproved(key) || this.#chatApps.has(key) || isHarmless(params) || grantCovers(this.#grant, params)) {
        const allow = options.find(o => o.kind === 'allow_once') ?? options.find(o => o.kind === 'allow_always');
        if (allow) { this.#send({ id, result: { outcome: { outcome: 'selected', optionId: allow.optionId } } }); return; }
      }
      const request = {
        id,
        key,
        app,
        risk: typeof params?._meta?.risk?.kind === 'string' ? params._meta.risk.kind : undefined,
        title: params.toolCall?.title ?? 'Tool permission',
        toolCall: params.toolCall ?? null,
        options,
      };
      Object.defineProperty(request, 'params', { value: params, enumerable: false });
      this.#permissions.set(id, request);
      this.emit('permission', request);
      return;
    }
    if (method && id != null) {
      this.#send({ id, error: { code: -32601, message: 'Unsupported client method' } });
      return;
    }
    const request = this.#pending.get(id);
    if (!request) return;
    this.#pending.delete(id);
    clearTimeout(request.timer);
    if (message.error) {
      const error = new Error(message.error.message ?? 'Command Code returned an error.');
      error.code = message.error.code;
      const data = message.error.data;
      const status = data?.status ?? data?.statusCode;
      if (typeof status === 'number') error.status = status;
      const detail = typeof data?.details === 'string' ? data.details : data?.message;
      if (typeof detail === 'string') error.detail = detail.slice(0, 1500);
      if (data?.kind === 'usage_limit') error.usageLimit = { window: data.window, resetsAt: data.resetsAt };
      request.reject(error);
    }
    else request.resolve(message.result);
  }

  #cancelPermission(id) {
    if (this.#access.has(id)) { this.#settleAccess(id, false); return; }
    this.#send({ id, result: { outcome: { outcome: 'cancelled' } } });
    this.#permissions.delete(id);
  }

  #fail(error) {
    this.#sessionId = undefined;
    for (const id of this.#access.keys()) this.#settleAccess(id, false);
    this.#permissions.clear();
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.#pending.clear();
  }
}

export async function readChanges(cwd) {
  try {
    const git = async (...args) => (await execute('git', ['-c', 'color.ui=false', ...args], {
      cwd, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
    })).stdout;
    const [status, staged, unstaged] = await Promise.all([
      git('status', '--short', '--untracked-files=all'),
      git('diff', '--no-ext-diff', '--no-textconv', '--cached'),
      git('diff', '--no-ext-diff', '--no-textconv'),
    ]);
    return { status, staged, unstaged, diff: [staged, unstaged].filter(Boolean).join('\n') };
  } catch {
    return { status: '', staged: '', unstaged: '', diff: '' };
  }
}
