import { loadPictures, savePictures } from './pictures.mjs';
import { modelAccess } from './connectors.mjs';
import { scanDocuments, changedDocuments } from './task-artifacts.mjs';
import { mkdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AcpSession, readChanges } from './acp.mjs';

import { forgetMemory, listMemory, memoryDir, saveMemory } from './memory.mjs';
import { atomic, dataRoot, defaultWorkspacePath, overview, registerProject, updateProjectSettings, ownedThreads, rememberThread, saveThreadPrefs, tasteFiles, readTaste, saveTaste, renameProject, relinkProject, removeProject, renameThread, deleteThread, setThreadArchived, markThreadGone } from './work-projects.mjs';
import { readThreadHistory } from './command-code.mjs';
import { saveProfile, syncProfileFromCommandCode } from './profile.mjs';
import { createTasteLearner } from './work-taste.mjs';
import { createSuggester } from './suggest.mjs';
import { createSideQuestions } from './side-question.mjs';
import { logTask } from './usage-log.mjs';

const LIMIT_NAMES = { five_hour: '5-hour', daily: 'daily', weekly: 'weekly' };
/** Command Code's usage-limit error, in plain words with the local reset time. */
export function usageLimitMessage({ window, resetsAt } = {}) {
  const name = LIMIT_NAMES[window] ? `your ${LIMIT_NAMES[window]} usage limit` : 'your usage limit';
  const reset = resetsAt ? new Date(resetsAt) : null;
  if (!reset || Number.isNaN(reset.getTime())) return `You've reached ${name}.`;
  const time = reset.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sameDay = reset.toDateString() === new Date().toDateString();
  const when = sameDay ? time : `${reset.toLocaleDateString([], { weekday: 'long' })} at ${time}`;
  return `You've reached ${name}. It resets ${sameDay ? 'at ' : 'on '}${when}.`;
}

export function createController({ emit, launch, mcpServers = [], beforePrompt, sharesWorkspace, takeWarmSession } = {}) {
  let agent;
  let project;
  const learner = createTasteLearner({ launch, emit });
  const suggest = createSuggester({ launch });
  const side = createSideQuestions({ launch });
  let taskWrites = null;
  let connecting = false;
  let turning = false;
  let switchingSession = false;
  let closed = false;

  function publish() {
    emit?.({ kind: 'state', data: agent ? agent.state() : null });
  }

  async function dispatch(action, body = {}) {
    if (closed) throw new Error('The CommandWork window is closed.');

    if (action === 'get-workspace-overview') {
      return overview();
    }

    if (action === 'suggest') return suggest(body);
    if (action === 'side:ask') return side.ask(body, emit);
    if (action === 'side:cancel') return side.cancel(body.id);
    if (action === 'side:close') return side.close(body.id);
    if (action === 'taste:undo') return learner.undo(body.id);
    if (action === 'taste:review' || action === 'taste:editDocument') {
      if (!agent || turning || connecting || switchingSession) throw new Error('Wait for the current operation to finish.');
      if (action === 'taste:editDocument') {
        if (body.cwd !== agent.cwd) throw new Error('The active folder changed.');
        return learner.edit(project, agent.cwd, body.file, body.before, body.after);
      }
      return learner.review(project, agent.cwd, body.file);
    }
    if (action.startsWith('memory:')) {
      // Settings shows global memory and the open project's; projectId picks the project, as Taste does.
      const projectId = body.projectId ?? project?.id;
      const dir = memoryDir(body.scope, projectId);
      if (action === 'memory:save') await saveMemory(dir, body);
      else if (action === 'memory:forget') await forgetMemory(dir, body.topic);
      else if (action !== 'memory:list') throw new Error('Unknown memory action.');
      return { global: await listMemory(memoryDir('global')), project: await listMemory(memoryDir('project', projectId)) };
    }
    if (action === 'taste:read' || action === 'taste:save') {
      const target = body.projectId === undefined ? project : (await overview()).projects.find(item => item.id === body.projectId);
      if (body.projectId !== undefined && !target) throw new Error('This project is unavailable.');
      return action === 'taste:read' ? readTaste(target) : saveTaste(target, body.scope, body.content, body.expected);
    }
    if (action === 'project:createFolder') {
      const { parent, name, folders, instructions, memoryScope, memoryShared } = body;
      const trimmed = typeof name === 'string' ? name.trim() : '';
      // Control characters are invalid in Windows file names, so matching them is intended.
      // oxlint-disable-next-line no-control-regex
      if (!trimmed || trimmed.length > 100 || /[<>:"/\\|?*\u0000-\u001f]|[. ]$/.test(trimmed)
        || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(trimmed)) throw new Error('Enter a valid project name.');
      const resolvedFolders = [];
      if (Array.isArray(folders)) {
        for (const dir of folders) {
          if (typeof dir !== 'string' || !dir.trim()) continue;
          const resolved = await realpath(dir.trim());
          if (!(await stat(resolved)).isDirectory()) throw new Error('Every selected folder must be a directory.');
          if (!resolvedFolders.includes(resolved)) resolvedFolders.push(resolved);
        }
      }
      let primary = resolvedFolders[0];
      if (!primary) {
        const baseParent = typeof parent === 'string' && parent.trim()
          ? (path.isAbsolute(parent) ? await realpath(parent) : (() => { throw new Error('Choose a valid folder.'); })())
          : path.join(dataRoot, 'projects');
        await mkdir(baseParent, { recursive: true });
        primary = path.join(baseParent, trimmed);
        await mkdir(primary, { recursive: true });
        resolvedFolders.unshift(primary);
      }
      const created = await registerProject(primary, false, { name: trimmed, folders: resolvedFolders, memoryScope, memoryShared });
      if (typeof instructions === 'string' && instructions.trim()) {
        await atomic(path.join(primary, 'AGENTS.md'), instructions.slice(0, 48000));
      }
      return { path: primary, project: created };
    }
    if (action === 'project:updateSettings') {
      const updated = await updateProjectSettings(body.id, body);
      if (typeof body.instructions === 'string') {
        await atomic(path.join(updated.path, 'AGENTS.md'), body.instructions.slice(0, 48000));
      }
      return { project: updated };
    }
    if (action === 'project:saveInstructions') {
      const { projectPath, content } = body;
      if (typeof projectPath !== 'string' || typeof content !== 'string' || content.length > 48000) {
        throw new Error('Invalid project instructions.');
      }
      const root = await realpath(projectPath);
      const { projects } = await overview();
      if (!projects.some(item => path.relative(item.path, root) === '')) {
        throw new Error('This project is unavailable.');
      }
      await atomic(path.join(root, 'AGENTS.md'), content);
      return { text: content };
    }
    if (action === 'thread:setArchived') {
      const { projectPath, sessionId, archived } = body;
      if (typeof projectPath !== 'string' || typeof sessionId !== 'string' || typeof archived !== 'boolean') {
        throw new Error('Choose a valid conversation.');
      }
      await setThreadArchived(projectPath, sessionId, archived);
      return { threads: (await overview()).threads };
    }
    if (action === 'project:rename') return renameProject(body.id, body.name);
    if (action === 'project:remove') return removeProject(body.id);
    if (action === 'thread:rename') return renameThread(body.projectPath, body.sessionId, body.title);
    if (action === 'thread:delete') return deleteThread(body.projectPath, body.sessionId);
    if (action === 'thread:prefs') return saveThreadPrefs(body.projectPath, body.sessionId, body);
    if (action === 'pictures:save') return savePictures(body.sessionId, body.key, body.pictures);
    if (action === 'pictures:load') return loadPictures(body.sessionId);
    if (action === 'models:access') return modelAccess();
    if (action === 'thread:history') return readThreadHistory(body.sessionId);
    if (action === 'project:relink') return relinkProject(body.id, body.path);
    if (action === 'profile:save') return { user: await saveProfile(body) };
    if (action === 'profile:sync') return { user: await syncProfileFromCommandCode() };

    if (action === 'connect' || action === 'reconnectThread') {
      if (connecting || turning || switchingSession) throw new Error('Wait for the current operation before switching projects.');
      connecting = true;
      let connection;
      try {
        let targetCwd = typeof body.cwd === 'string' && body.cwd.trim() ? body.cwd.trim() : null;
        if (!targetCwd) {
          targetCwd = defaultWorkspacePath;
          await mkdir(targetCwd, { recursive: true });
        }
        const cwd = await realpath(targetCwd).catch(() => { throw new Error('Project folder not found. It may have been moved or deleted.'); });
        if (!(await stat(cwd)).isDirectory()) throw new Error('The project path must be a directory.');
        if (closed) throw new Error('The CommandWork window is closed.');
        const nextProject = await registerProject(cwd, cwd === await realpath(defaultWorkspacePath).catch(() => null));
        const reconnecting = action === 'reconnectThread';
        const sessionId = reconnecting ? body.sessionId : undefined;
        if (reconnecting && !(await ownedThreads(nextProject)).some(item => item.id === sessionId && item.projectPath === cwd)) {
          throw new Error('This conversation is outside the current CommandWork project.');
        }
        const replay = [];
        const workspaceKind = nextProject.id === 'chats' ? 'chats' : 'project';
        const extraDirs = (nextProject.folders ?? []).slice(1);
        const taste = tasteFiles(nextProject);
        connection = (!extraDirs.length ? takeWarmSession?.(cwd, workspaceKind) : null)
          ?? new AcpSession(cwd, launch, mcpServers, workspaceKind, taste, extraDirs);
        connection.on('update', (data) => {
          if (agent !== connection) {
            if (reconnecting) replay.push(data);
            return;
          }
          if(taskWrites && (data.kind === 'edit' || /^(Write|Edit):/i.test(data.title || ''))) {
            const input=data.rawInput || {};
            for(const candidate of [input.file_path,input.path,input.filePath,...(data.locations || []).map(location=>location.path)]) {
              if(typeof candidate==='string')taskWrites.add(path.relative(cwd,path.resolve(cwd,candidate)).replaceAll('\\','/'));
            }
          }
          emit?.({ kind: 'update', data });
          // Persist agent-generated titles as soon as they arrive; renamed chats are kept by rememberThread.
          if (data.sessionUpdate === 'session_info_update' && typeof data.title === 'string' && project) {
            rememberThread(project, connection.sessionId, data.title, connection.cwd).then(publish, () => {});
          }
        });
        connection.on('permission', (data) => { if (agent === connection) emit?.({ kind: 'permission', data }); });
        connection.on('permissionSettled', (id) => { if (agent === connection) emit?.({ kind: 'permissionSettled', data: { id } }); });
        const state = await connection.connect(sessionId, body.resume === true);
        if (closed) throw new Error('The CommandWork window is closed.');
        agent?.close();
        project = nextProject;
        agent = connection;
        for (const data of replay) emit?.({ kind: 'update', data });
        if (!body.skipLegacy && project.id === 'chats' && !(await ownedThreads(project)).length) {
          const legacy = await connection.listSessions().catch(() => ({ sessions: [] }));
          for (const item of legacy.sessions) { if (item.sessionId !== state.sessionId) await rememberThread(project, item.sessionId, item.title); }
        }
        publish();
        return state;
      } catch (error) {
        connection?.close();
        // ACP -32002 = resource not found: the session was deleted on the Command Code side.
        if (action === 'reconnectThread' && (error?.code === -32002 || /unknown session|session not found/i.test(error?.message ?? ''))) {
          await markThreadGone(body.cwd, body.sessionId).catch(() => {});
          throw new Error('This chat no longer exists in Command Code, so it was removed from the list.');
        }
        throw error;
      } finally {
        connecting = false;
      }
    }

    if (action === 'get-demo-path') {
      const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'demo', 'demo-repo');
      return { path: demoPath };
    }

    if (action === 'disconnect') {
      if (connecting || turning || switchingSession) throw new Error('Wait for the current operation before disconnecting.');
      agent?.close();
      agent = undefined;
      project = undefined;
      publish();
      return {};
    }

    if (action === 'referenceThread') {
      if (typeof body.cwd !== 'string' || !path.isAbsolute(body.cwd)
        || typeof body.sessionId !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(body.sessionId)) {
        throw new Error('Choose a valid conversation.');
      }
      const cwd = await realpath(body.cwd).catch(() => { throw new Error('Project folder not found. It may have been moved or deleted.'); });
      const reader = new AcpSession(cwd, launch);
      const excerpts = [];
      try {
        await reader.connect();
        reader.on('update', update => {
          const role = update.sessionUpdate === 'user_message_chunk' ? 'User'
            : update.sessionUpdate === 'agent_message_chunk' ? 'Assistant' : null;
          const text = update.content?.text;
          if (!role || typeof text !== 'string' || !text) return;
          const previous = excerpts.at(-1);
          if (previous?.role === role) previous.text = (previous.text + text).slice(0, 3000);
          else {
            excerpts.push({ role, text: text.slice(0, 3000) });
            if (excerpts.length > 12) excerpts.shift();
          }
        });
        await reader.loadSession(body.sessionId);
        return excerpts;
      } finally {
        reader.close();
      }
    }

    if (action === 'state') return agent ? agent.state() : null;
    if (action === 'changes') return agent ? agent.changes() : { status: '', diff: '' };
    if (action === 'sessions') {
      if (!agent) return { sessions: [] };
      const known = await ownedThreads(project);
      const live = await agent.listSessions().catch(() => ({ sessions: [] }));
      return { sessions: known.filter(item => item.projectPath === agent.cwd).map(item => ({
        sessionId: item.id, cwd: item.projectPath,
        title: item.customTitle ? item.title : live.sessions.find(session => session.sessionId === item.id)?.title || item.title,
        updatedAt: new Date(item.updatedAt).toISOString(),
      })) };
    }

    if (!agent || connecting || switchingSession) throw new Error('Connect a project first.');

    switch (action) {
      case 'prompt': {
        if (turning) throw new Error('A task is already running.');
        turning = true;
        const taskStarted = Date.now();
        const taskCwd = agent.cwd;
        let turnResult;
        try {
          await rememberThread(project, agent.sessionId, String(body.text).split('\n')[0].slice(0, 72), agent.cwd, { provisional: true });
          await beforePrompt?.(body.text);
          taskWrites = new Set();
          const before = await scanDocuments(taskCwd);
          emit?.({ kind: 'artifacts', data: [] });
          emit?.({ kind: 'state', data: { ...agent.state(), running: true } });
          try {
            const result = await agent.prompt(body.text, body.images);
            turnResult = result;
            if (result?.stopReason === 'end_turn') {
              const sid = agent.sessionId;
              const sessionCwd = agent.cwd;
              const live = await agent.listSessions().catch(() => ({ sessions: [] }));
              const liveTitle = live.sessions.find(item => item.sessionId === sid)?.title;
              if (liveTitle && !/^(untitled session|new chat)$/i.test(liveTitle.trim())) {
                await rememberThread(project, sid, liveTitle, sessionCwd);
              } else {
                const currentAgent = agent;
                const retry = async (delayMs, remaining) => {
                  await new Promise(r => setTimeout(r, delayMs));
                  if (agent !== currentAgent || !agent) return;
                  const later = await currentAgent.listSessions().catch(() => ({ sessions: [] }));
                  const resolved = later.sessions.find(item => item.sessionId === sid)?.title;
                  if (resolved && !/^(untitled session|new chat)$/i.test(resolved.trim())) {
                    await rememberThread(project, sid, resolved, sessionCwd);
                    publish();
                  } else if (remaining > 0) {
                    void retry(5000, remaining - 1);
                  }
                };
                void retry(1500, 1);
              }
              learner.observe(project, body.text);
            }
            return result;
          } catch (error) {
            if (error?.usageLimit) return { failure: { message: usageLimitMessage(error.usageLimit), recovery: 'continue' } };
            const message = error instanceof Error ? error.message : String(error);
            const hint = message + ' ' + (error?.detail ?? '');
            const status = error?.status ?? error?.code;
            let recovery = 'continue';
            if (status === 401 || error?.code === -32000 && /auth/i.test(hint) || /unauthenticated|not authenticated|sign in|log in|invalid api key/i.test(hint)) recovery = 'sign-in';
            else if (status === 429 || /rate.limit|quota exceeded|model (?:is )?(?:unavailable|not found|not supported)|provider unavailable|context length/i.test(hint)) recovery = 'model';
            else if (/disconnect|broken pipe|timed out|connection (?:closed|reset|refused)|not connected|econnreset/i.test(hint)) recovery = 'reconnect';
            return { failure: { message, code: error?.code, recovery } };
          } finally {
            const changed = changedDocuments(before, await scanDocuments(taskCwd), taskWrites);
            const outputs = sharesWorkspace?.()
              ? changed.filter(file => taskWrites.has(file.path.replaceAll(String.fromCharCode(92), '/')))
              : changed;
            await learner.capture(project, taskCwd, outputs).catch(() => {});
            emit?.({ kind: 'artifacts', data: outputs, elapsedMs: Date.now() - taskStarted });
            const usage = turnResult?._meta?.usage;
            const modelOption = agent?.state()?.configOptions?.find(option => option.category === 'model' || option.id === 'model');
            void logTask({
              model: modelOption?.options?.find(option => option.value === modelOption.currentValue)?.name ?? modelOption?.currentValue,
              project: project?.id === 'chats' ? 'Chats' : project?.name,
              tokens: (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0),
              ms: Date.now() - taskStarted, files: outputs.length, ok: turnResult?.stopReason === 'end_turn',
            });
          }
        } finally {
          taskWrites = null;
          turning = false;
          publish();
        }
      }
      case 'cancel':
        agent.cancel();
        return {};
      case 'permission':
        agent.respond(body.id, body.optionId);
        return {};
      case 'cancelPermission':
        agent.cancelPermission(body.id);
        return {};
      case 'sessions': {
        const known = await ownedThreads(project);
        const live = await agent.listSessions().catch(() => ({ sessions: [] }));
        return { sessions: known.filter(item => item.projectPath === agent.cwd).map(item => ({
          sessionId: item.id, cwd: item.projectPath,
          title: item.customTitle ? item.title : live.sessions.find(session => session.sessionId === item.id)?.title || item.title,
          updatedAt: new Date(item.updatedAt).toISOString(),
        })) };
      }
      case 'project:importThreads': {
        if (turning) throw new Error('Wait for the current turn.');
        const live = await agent.listSessions();
        for (const item of live.sessions) await rememberThread(project, item.sessionId, item.title);
        return { count: live.sessions.length };
      }
      case 'newSession':
      case 'loadSession':
        if (turning) throw new Error('Finish or cancel the task before switching threads.');
        if (action === 'loadSession' && !(await ownedThreads(project)).some(item => item.id === body.sessionId && item.projectPath === agent.cwd)) {
          throw new Error('This conversation is outside the current CommandWork project.');
        }
        switchingSession = true;
        try {
          const state = await (action === 'newSession' ? agent.createSession() : agent.loadSession(body.sessionId));
          publish();
          return state;
        } finally {
          switchingSession = false;
        }
      case 'setConfig':
        return agent.setConfig(body.configId, body.value);
      case 'setMode':
        return agent.setMode(body.modeId);
      case 'state':
        return agent.state();
      case 'changes':
        return readChanges(agent.cwd);
      default:
        throw new Error('Unknown Action.');
    }
  }

  return {
    dispatch,
    close() {
      closed = true;
      agent?.close();
      agent = undefined;
    },
  };
}
