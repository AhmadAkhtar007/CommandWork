# CommandWork architecture

This document explains how CommandWork is built and why. It's written for engineers who want to understand the design, change it, or judge it.

## The split: Command Code thinks, CommandWork works

CommandWork never calls a model. Command Code owns the agent: models, the reasoning loop, its built-in tools and skills, chat history, permissions and billing. CommandWork owns everything a knowledge worker touches: the workspace, the browser and desktop the agent works in, memory, preferences, files, and the rules that keep it safe.

The two meet in exactly two supported places:

1. **ACP over stdio.** CommandWork starts `command-code acp` and speaks the [Agent Client Protocol](https://agentclientprotocol.com): sessions, prompts, streamed updates, tool calls, permission requests, plans.
2. **A ModApi policy mod** (`server/research-policy.ts`), loaded with `--mod`. It runs inside Command Code and shapes each turn.

Every other place CommandWork touches Command Code (finding the CLI, its config files, its account API) lives in one file, `server/command-code.mjs`, so a change in Command Code means one file to update.

```mermaid
flowchart TB
  subgraph Window["CommandWork window (React 19, renderer)"]
    Store["Store: one ready copy per chat"]
    Views["Transcript · Composer · Side panel · Settings"]
  end
  subgraph Main["Electron main process (Node)"]
    Router["Chat router"]
    Ctl["Controller per chat"]
    Spare["Warm spare session"]
    Broker["Local broker (per-chat tokens)"]
    Browser["Research browser"]
    Files["Workspace files"]
  end
  subgraph CC["Command Code CLI, one per chat"]
    Agent["Agent loop"]
    Mod["CommandWork policy mod"]
  end
  MCP["CommandWork MCP tools<br/>browser · desktop · memory"]
  Helper["desktop-use.exe (C#)"]

  Views <--> Store
  Store <-->|"IPC, events tagged by chat"| Router
  Router --> Ctl
  Router --> Spare
  Ctl <-->|"ACP / JSON-RPC over stdio"| Agent
  Mod -.-> Agent
  Agent <--> MCP
  MCP <-->|"HTTP on loopback, chat token"| Broker
  Broker --> Browser
  Broker --> Helper
  Views <--> Files
```

## Code map

Every file opens with a comment saying what it's for. This map says where to look.

**`src/`: the window (React 19, Tailwind 4)**

| Folder | What's there |
|---|---|
| `src/state/` | The store and every action. `store.ts` keeps a ready copy of each chat; `chat-events.ts` turns ACP updates into chat state; `chat-lifecycle.ts` starts, opens and removes chats and projects; `send-message.ts` and `sending.ts` send messages; `chat-delete.ts` deletes with undo. |
| `src/components/` | The screens: `Transcript`, `Composer`, `Sidebar`, `Workspace` (the side panel), `SideChat`, `Settings`, `ApprovalBar`, and the file previews (`PdfPreview`, `OfficePreview`, `HtmlPreview`, `MarkdownPreview`, `CodePreview`). |
| `src/components/workspace/` | The side panel's parts: the tab strip, browser view, files view and start screen, and the hooks behind them. |
| `src/components/settings/` | One file per Settings section. |
| `src/components/connectors/` | The Connectors and Skills tabs. |
| `src/components/ui/` | Shared controls built to the brand, such as the custom `Select`, popover and tooltip. |
| `src/lib/` | Pure helpers: the bridge to the main process (`bridge.ts`), drafts, tool labels and step summaries (`tool-label.ts`, `turn-flow.ts`), pictures, HTML sealing, types. Most have a test beside them. |

**`server/`: the main process (Node, Electron)**

| File or folder | What's there |
|---|---|
| `electron-main.mjs`, `preload.cjs` | The window, and the narrow bridge the page may call |
| `chat-router.mjs`, `controller.mjs` | One controller per chat, the warm spare, and every action the window can ask for |
| `acp.mjs` | The ACP client: starts Command Code, speaks JSON-RPC, tracks sessions, permissions and plans |
| `command-code.mjs` | Everything else about Command Code: finding the CLI, its files, its account API |
| `research-policy.ts` | The ModApi policy mod loaded into Command Code |
| `research-browser.mjs`, `browser-tabs.mjs`, `browser-mcp.mjs` | The built-in browser, each chat's tabs, and the agent's browser tools |
| `broker.mjs` | The loopback broker that keeps each chat's tools to its own tabs and windows |
| `desktop-use/` | Desktop control: the MCP tools, the driver, and the C# helper ([README](../server/desktop-use/README.md)) |
| `dictation/` | Dictation: the C# helper and its driver ([README](../server/dictation/README.md)) |
| `memory.mjs`, `memory-mcp.mjs` | Memory and the agent's memory tools |
| `work-taste.mjs` | Learning writing preferences |
| `suggest.mjs`, `side-question.mjs` | The tool-less helper sessions |
| `workspace-files.mjs`, `office-preview.mjs`, `pictures.mjs` | Files in the panel, Office previews, saved pictures |
| `approvals.mjs`, `app-settings.mjs` | "Always allow" choices, blocked apps, browser and desktop switches |
| `work-projects.mjs`, `profile.mjs`, `usage-log.mjs`, `connectors.mjs` | Projects and chats on disk, your profile, the usage log, connectors and skills |
| `fixture.mjs` | A scripted fake Command Code for tests, so no credits are spent |
| `dev.mjs`, `host.mjs` | Development only: runs the interface with hot reload |

## Parallel chats

**One Command Code process per chat.** `server/chat-router.mjs` keeps a map of chats. Each has its own controller (`server/controller.mjs`) and its own ACP session (`server/acp.mjs`). Chats never queue behind each other.

**Events carry their chat.** Every update a session emits is tagged with its chat id before it reaches the window. Switching chats doesn't stop or restart anything; it only changes which chat the window shows.

**The window keeps a ready copy of every chat.** In `src/state/store.ts`, updates for a chat that isn't on screen are applied to that chat's saved copy (`inChat`), and switching shows the copy at once (`chatView`). No reload, no round trip to Command Code.

**A warm spare hides cold starts.** Starting the CLI takes a few seconds, so the router always keeps one idle session ready (`warmStandby`). A new chat takes the spare (`takeWarmSession`), and a new spare starts behind it.

**Chats sharing a folder know it.** When two turns run in the same folder at once, both are marked as overlapping, so neither claims the other's new files as its own output.

**Cost, measured.** One session is about 210 MB of private memory: the CLI and Node. Command Code also starts every connector registered at its user level for each session, which is where most real-world memory goes. CommandWork can add connectors to a session but can't remove the user's own, so the README tells users to register heavy coding connectors per project instead.

## Naming the chat, never asking "what's current?"

The bugs that cost the most in this project shared one cause: code asking a global "which chat is current?" at the wrong moment. The rule now is that every action names the chat it acts on.

- **Sending** goes through `sendMessage(key, message)` (`src/state/send-message.ts`). The composer only holds the draft; `sendMessage` shows the message, starts the chat if it's new, moves attachments into that chat's folder, and sends it to that chat even if you open another while it starts.
- **Drafts follow their chat.** A new chat is keyed as a draft until Command Code gives it an id. At that moment, whatever you typed, queued or quoted meanwhile moves to the new key (`carryDraft` in `src/state/chat-lifecycle.ts`).
- **Files** are read from the folder the request names. The server accepts a folder only if it's the chats folder, a project, or a known chat's folder (`chatFolder` in `server/workspace-files.mjs`).

## The policy mod

`server/research-policy.ts` uses Command Code's ModApi hooks:

- **`onTurnStart`** narrows the active tools to the ones CommandWork supports: web search and fetch, files, the shell, its own browser, desktop and memory tools, and the user's connectors. Helper sessions get no tools at all.
- **`appendSystemPrompt`** gives the agent its instructions (under 600 words, enforced by a test), plus the user's saved memory index and learned preferences.
- **`beforeToolCall`** refuses anything outside the supported set with a message the agent can act on, and holds back screenshots unless the user asked for one.

The shell is allowed on purpose: Command Code's bundled PDF, Word, Excel and PowerPoint skills need it. The instructions keep shell work inside the chat's folder and forbid system changes and unasked installs.

## Browser

The browser is a set of Electron `WebContentsView`s drawn over the side panel (`server/research-browser.mjs`). Each tab belongs to the chat that opened it (`server/browser-tabs.mjs`), and a chat only ever sees its own tabs.

The agent drives it through Microsoft's Playwright MCP (`server/browser-mcp.mjs`) over Chrome DevTools Protocol, so browser actions aren't reimplemented. You can watch, take control, and hand control back. Only `http` and `https` pages may load, so a page can never read local files.

When the agent starts on a page, the panel opens itself and shows that page, even if a fast reply has already finished.

## Desktop control

The desktop tools (`server/desktop-use/`) talk to a small C# helper, `desktop-use.exe`, one JSON line at a time over stdin and stdout. The helper uses Windows UI Automation to read a window's controls and operate them in the background, so the user keeps their mouse.

Its safety design:
- It works on one chosen window, captures only that window, and stops input the moment the window loses focus, moves or closes, or Windows locks.
- It refuses CommandWork's own windows, apps running with higher privileges, and apps the user blocked in Settings.
- It opens no network listener, never reads the clipboard, and exits when CommandWork closes.

The helper and its driver are adapted from OpenWork (MIT) and credited in `THIRD_PARTY_NOTICES.md`.

## The broker: chats can't reach each other

The browser and desktop MCP servers run as separate processes started by Command Code. They call back into CommandWork through a local broker (`server/broker.mjs`) on the loopback interface. Each chat's tools get their own token, so a chat can only reach its own browser tabs and desktop session.

## Approvals

In Copilot mode, Command Code asks before risky actions, and CommandWork shows the request as a card with the tool and what it affects. "Always allow" choices are kept app-wide and grouped by app (`server/approvals.mjs`), so one choice covers everything a connector or app does, and Settings can revoke it as one item. Autopilot mode never asks.

## Memory and Taste

**Memory** (`server/memory.mjs`) is a folder per scope: global, or one project. `MEMORY.md` holds one line per topic and goes into every chat's instructions; each topic's detail lives in its own file and is read only when a task needs it. Past chats are searched on demand, never preloaded. The agent reaches all of it through a small MCP server (`server/memory-mcp.mjs`).

**Taste** (`server/work-taste.mjs`) learns writing preferences from corrections like "less formal" or "from now on…". A short, tool-less helper session turns the evidence into one rule, and the user can undo or edit it.

## Helper sessions

Three small jobs run on short-lived, tool-less Command Code sessions in their own folder, so they never appear as chats:
- **Next-message suggestions** (`server/suggest.mjs`), where a newer suggestion always wins over a slower, older one.
- **Side questions** (`server/side-question.mjs`), which get the open chat as background, accept pictures, and are closed and forgotten when the side panel closes.
- **Taste learning**, described above.

## Files and previews

Files the agent makes show in the side panel's files view. PDFs render with pdf.js; Word, Excel and PowerPoint are read with `fflate` and rendered as structured previews; Markdown and text can be edited in place.

HTML files open in a sandboxed frame with a strict Content Security Policy: their own scripts and inline styles run, but they can't reach the network, other files, or the app (`src/lib/seal-html.ts`).

## Design

- **Monochrome and lean.** White is the accent. Indigo marks only "on" states, amber only warnings, red only errors.
- **Icons stand alone** with tooltips and accessible labels, never with text beside them.
- **Every control is custom-built** to the brand. There are no native dropdowns.
- **Errors appear where they happened:** in the chat, the panel or the setting, not as a global toast.
- **Plain words.** No raw ids or tool names on screen. Tool steps are summarised in a line like "Searched the web twice, read 2 pages".

## Data

Everything is local. CommandWork's data lives in `%APPDATA%\CommandWork`: projects, the chats folder, approvals, memory, preferences and the usage log. Chat history itself belongs to Command Code. Deleting a chat offers five seconds to undo before it's removed for good.

## Testing

- **Unit and component tests** (Vitest, Testing Library) cover state, sending, drafts, the transcript, the side panel, settings and connectors.
- **Server tests** (`node --test`) cover the ACP client against a scripted fixture agent (`server/fixture.mjs`, no credits spent), the browser panel, the broker, approvals, memory, suggestions and side questions.
- **Bugs get a failing test first.** Most tests are named after something a user would notice, often a bug that was reported once.
- Tests that drive the real desktop live in `*.live.mjs` and run only on request, since they take over the screen.

## Release

`.github/workflows/release.yml` runs on every version tag: lint, build (which compiles both C# helpers from source with the .NET compiler that ships with Windows), the full test suite, then electron-builder packages a per-user NSIS installer and attaches it to the GitHub release. No prebuilt binaries are kept in the repository.

The app ships as plain files rather than an `asar` archive, because the agent's MCP tools run as separate Node processes and Command Code loads the policy mod from disk; neither can read inside an archive. Only the four packages the server needs at runtime ship; the interface is bundled by Vite.
