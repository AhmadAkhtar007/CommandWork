export type Phase = 'idle' | 'connecting' | 'connected';

export interface SessionInfo {
  sessionId: string;
  cwd: string;
  title?: string;
  updatedAt?: string;
}

export interface ModeInfo {
  id: string;
  name: string;
  description?: string;
}

export interface ModeState {
  currentModeId: string;
  availableModes: ModeInfo[];
}

interface ConfigOptionValue {
  value: string;
  name: string;
  description?: string;
}

export interface ConfigOption {
  id: string;
  name: string;
  description?: string;
  category?: string;
  type: string;
  currentValue: string | boolean;
  options?: ConfigOptionValue[];
}

export interface PermissionOption {
  optionId: string;
  name: string;
  kind?: string;
}

export interface PermissionRequest {
  id: number;
  title: string;
  toolCall?: {
    toolCallId?: string;
    title?: string;
    kind?: string;
    content?: unknown;
  } | null;
  options: PermissionOption[];
  /** The app this request belongs to; one approval covers all it does. */
  app?: { key: string; name: string; type: 'connector' | 'files' | 'programs' | 'other' | 'access' } | null;
  /** Why Command Code thinks it is risky, e.g. destructive-command or outside-workspace. */
  risk?: string;
  /** Copilot's up-front access card: what the agent asked for before starting. */
  kind?: 'access';
  access?: { apps: string[]; folders: string[] };
}

export interface PlanEntry {
  content: string;
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'in_progress' | 'completed';
}

export interface ToolItem {
  id: string;
  kind: 'tool';
  toolCallId: string;
  title: string;
  toolKind?: string;
  status: string;
  detail?: string;
  output?: string;
  startedAt?: number;
  finishedAt?: number;
}

export type Item =
  | { id: string; kind: 'outputs'; files: TaskArtifact[] }
  | { id: string; kind: 'user'; text: string; references?: ConversationReference[]; images?: string[] }
  | { id: string; kind: 'assistant'; text: string; usage?: TurnUsage }
  | { id: string; kind: 'thought'; text: string }
  | { id: string; kind: 'notice'; text: string; level: 'info' | 'error' }
  | { id: string; kind: 'failure'; text: string; elapsedSeconds: number; changes?: string; recovery?: 'sign-in' | 'model' | 'reconnect' | 'continue'; code?: number }
  | ToolItem;

export interface WorkspaceProject {
  id?: string;
  name: string;
  path: string;
  folders?: string[];
  memoryScope?: 'default' | 'project-only';
  memoryShared?: boolean;
  registeredAt?: number;
  missing?: boolean;
}

export interface WorkspaceThread {
  id: string;
  title: string;
  projectPath: string;
  updatedAt?: number;
  archived?: boolean;
  customTitle?: boolean;
  model?: string;
  effort?: string;
  mode?: string;
}

export interface WorkspaceUser {
  name: string;
  login?: string;
  plan?: string;
  avatar?: string | null;
}

export interface WorkspaceOverview {
  defaultWorkspacePath?: string;
  user: WorkspaceUser;
  projects: WorkspaceProject[];
  threads: WorkspaceThread[];
}

export interface Changes {
  status: string;
  diff: string;
  staged: string;
  unstaged: string;
}

/** A slash command the agent offers over ACP. */
export interface SlashCommand { name: string; description?: string; input?: { hint?: string } | null }

export interface SessionState {
  sessionId: string;
  cwd: string;
  running: boolean;
  modes?: ModeState;
  commands?: SlashCommand[];
  configOptions?: ConfigOption[];
  supports?: { list: boolean; resume: boolean; close: boolean; load: boolean };
  agent?: { name: string; version: string };
  pending?: PermissionRequest[];
}

export interface TaskArtifact { path: string; title: string; }

export interface ConversationExcerpt { role: string; text: string }
export interface ConversationReference { id: string; title: string; excerpts: ConversationExcerpt[] }
export interface QueuedFollowUp { text: string; files: string[]; staged?: string[]; references: ConversationReference[]; automatic: boolean; images?: { data: string; mimeType: string }[] }

export interface AppState {
  configuredModel?: string;
  contextUsage?: { used: number; size: number };
  learnedTaste?: { id: string; scope: string; project: string; rule: string };
  queues: Record<string, QueuedFollowUp>;
  references: Record<string, ConversationReference[]>;
  bootReady: boolean;
  workspaceOpen: boolean;
  /** A web link clicked in the chat, waiting for the panel browser to open it. */
  pendingUrl?: string;
  /** The page the assistant started working on, for the panel to show when it opens for that reason. */
  showBrowserTab?: string;
  /** Pasted content clicked in the chat, waiting for the panel to show it. */
  pastedText?: string;
  defaultCwd: string | null;
  artifacts: TaskArtifact[];
  selectedArtifact: string | null;
  taskElapsedMs: number | null;
  phase: Phase;
  newDraft?: 'project' | 'general';
  openingChat?: { id: string; title: string };
  failedChat?: { id: string; title: string; projectPath?: string };
  cwd: string | null;
  error: string | null;
  sessionId: string | null;
  sessions: SessionInfo[];
  sessionsLoaded: boolean;
  items: Item[];
  plan: PlanEntry[];
  commands?: SlashCommand[];
  permissions: PermissionRequest[];
  configOptions: ConfigOption[];
  modes: ModeState | null;
  running: boolean;
  changes: Changes | null;
  changesOpen: boolean;
  sidebarOpen: boolean;
  supports: SessionState['supports'] | null;
  agent: SessionState['agent'] | null;
  overview: WorkspaceOverview | null;
  /** A chat you just deleted, hidden while its Undo toast shows; its files go once the toast does. */
  deletedChat?: { projectPath: string; id: string };
}

export interface SessionUpdate {
  sessionUpdate: string;
  content?: { type: string; text?: string };
  messageId?: string;
  toolCallId?: string;
  title?: string;
  kind?: string;
  status?: string;
  toolKind?: string;
  entries?: PlanEntry[];
  configOptions?: ConfigOption[];
  currentModeId?: string;
  availableCommands?: SlashCommand[];
  rawOutput?: unknown;
  [key: string]: unknown;
}

export type EventMessage = { chatId?: string } & (
  | { kind: "tasteLearned"; data: { id: string; scope: string; project: string; rule: string } }
  | { kind: 'artifacts'; data: TaskArtifact[]; elapsedMs?: number }
  | { kind: 'update'; data: SessionUpdate }
  | { kind: 'permission'; data: PermissionRequest }
  | { kind: 'permissionSettled'; data: { id: number } }
  | { kind: 'state'; data: SessionState | null }
  | { kind: 'side'; data: { id: string; text: string } });

/** Tokens one reply used, from Command Code's prompt result. */
export type TurnUsage = { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number };
