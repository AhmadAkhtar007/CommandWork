# CommandWork

**A desktop workspace for knowledge workers, built on [Command Code](https://commandcode.ai).**

CommandWork turns Command Code's agent into a colleague for everyday work. It researches in a built-in browser you can watch, writes Word, Excel, PowerPoint and PDF files, builds dashboards and websites, works in the apps on your Windows desktop, and remembers your clients and preferences across chats. You choose how much freedom it gets: new chats start in Copilot, which checks with you before risky actions, and Autopilot never asks. Every file it makes lands in a panel where you can preview it.

<p align="center">
  <a href="docs/media/trailer.mp4"><img src="docs/media/demo.webp" width="100%" alt="CommandWork trailer: one request typed into the message box, a permission card, research in the built-in browser, then a Word file, an Excel sheet, slides, a PDF, a dashboard and a website"></a>
</p>

<p align="center"><sub>The real interface of version 1.1.0, playing a script. The chats, clients, web pages and files in these pictures are sample content.<br><a href="docs/media/trailer.mp4">Watch the trailer in full HD, with music</a></sub></p>

Command Code does the thinking. Models, the agent loop, chat history and credits all come from your installed Command Code, over the [Agent Client Protocol](https://agentclientprotocol.com) (ACP). Everything around it is CommandWork: about 20,000 lines of TypeScript, JavaScript and C# that give the agent a workspace, real hands on your PC, memory, and the guardrails that make it safe to use for real work.

## What you can do with it

**Work in parallel, without waiting**

<p align="center"><img src="docs/media/parallel.webp" width="100%" alt="Five chats running at once in the sidebar, with a side question open next to the current chat"></p>

- Run several chats at once. Each gets its own Command Code session, so a long research task never blocks a quick question.
- Switch between chats instantly. Each chat keeps its own state, drafts and browser tabs.
- Ask a side question about the chat you're in, with pictures, without interrupting it. Side questions are never saved.
- Group chats into projects with their own folder, files, memory and preferences.

**Watch it work, and step in**

<p align="center"><img src="docs/media/watch.webp" width="100%" alt="A live plan next to the built-in browser, with the browser handed over to you and a Resume agent button"></p>

- A built-in browser in the side panel. The agent browses in its own tab while you watch, and you can take over or hand it back at any point.
- Control of your Windows desktop apps. The agent reads and operates apps in the background, so you can keep using your PC.
- A live plan checklist on multi-step work, and a readable list of every step it took.

**Get finished work back**

<p align="center"><img src="docs/media/files.webp" width="100%" alt="Previews of a Word document, an Excel sheet, PowerPoint slides, a PDF, a dashboard and a website in the files panel"></p>

- One click to ask for a Document, Slides, a Spreadsheet, a PDF, a Dashboard or a Website. The tools to make them ship with the app, so you don't need Office or Python.
- Dashboards and websites come as one HTML file that works offline and is easy to share.
- A files panel that previews PDFs, Word, Excel and PowerPoint, images, Markdown and HTML, and lets you edit text files in place.
- Answers written for people: tables when comparing, diagrams for processes, sources cited by their original link.
- Dictate instead of typing, with Windows speech recognition.

**It learns you**

<p align="center"><img src="docs/media/learns.webp" width="100%" alt="A corrected email with the preference it taught, next to the Memory list in Settings"></p>

- Memory: it saves lasting facts about you, your clients and your decisions, and searches past chats when you say "like last time".
- Taste: it learns your writing preferences from your corrections, per project or everywhere.
- Suggested next message, one Tab away (optional, since it costs a little usage).

**You stay in control**

<p align="center"><img src="docs/media/control.webp" width="100%" alt="An approval card for deleting files, and the switch between Copilot and Autopilot"></p>

- Two modes. **Copilot**, the default, asks before anything risky: deleting or overwriting, working outside the chat's folder, or changing its own permissions. **Autopilot** never asks. Switch in the message box, or set the default in Settings.
- In Copilot, the agent can ask once, in one line, for the folders and apps a task needs. Approvals can be remembered per app.
- Everything the agent can do, and when it asks, is listed in [docs/PERMISSIONS.md](docs/PERMISSIONS.md).
- Block apps the agent must never touch, and turn browser or desktop control off entirely.
- Connectors and skills: add your own tools, and manage Command Code's skills from Settings.
- Usage charts by model and project, kept only on your PC.

## Install

**Requirements**
- Windows 10 or 11.
- [Command Code](https://commandcode.ai) 1.74 or newer, signed in once: `npm install -g command-code` then `cmd login`.

**Installer:** download `CommandWork-Setup-<version>.exe` from the [Releases](../../releases) page and run it. It installs for your user only, without an admin prompt.

The installer is not code-signed yet, so Windows SmartScreen will say it "protected your PC". Choose **More info**, then **Run anyway**. Every release is built by GitHub Actions from the tagged source, including the two small Windows helpers. One program is not built from source here: [OfficeCLI](https://github.com/iOfficeAI/OfficeCLI), which makes the Office files. The build downloads its official release and stops if the file doesn't match a fixed checksum.

**From source:** see [CONTRIBUTING.md](CONTRIBUTING.md).

## How it works

```mermaid
flowchart LR
  UI["CommandWork window<br/>(React)"] <-->|IPC| Main["Electron main process"]
  Main <-->|"ACP over stdio<br/>one session per chat"| CC["Command Code CLI<br/>+ CommandWork policy mod"]
  CC <--> Tools["CommandWork tools (MCP)<br/>browser · desktop · memory · files"]
  Tools <-->|"per-chat token"| Broker["Local broker"]
  Broker <--> Browser["Built-in browser"]
  Broker <--> Desktop["Windows desktop helper"]
```

- **One Command Code session per chat, plus a warm spare.** Chats run in parallel, and a new chat starts from an already-running session instead of a cold start. Every event is tagged with its chat, and the window keeps a ready copy of each chat, so switching is instant.
- **A policy mod, through Command Code's supported ModApi.** It sets the agent's instructions, the tools it may use, and refusals for anything outside CommandWork's workspace.
- **The browser and desktop are tools the agent calls over MCP,** routed through a local broker that only lets a chat reach its own tabs and windows.
- **The desktop helper** is a small C# program that works window by window through Windows' accessibility system. It never captures the whole screen, stops the moment a window loses focus, and refuses CommandWork itself and apps running as administrator.

The full design, with the decisions and their tradeoffs, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Limits

- Windows only, for now. Desktop control and dictation are Windows helpers. The rest of the app is cross-platform.
- The installer isn't code-signed and doesn't update itself yet.
- Each open chat runs its own Command Code process, about 210 MB of memory each. Command Code also starts every connector registered at its user level for each session, so add heavy ones per project instead (`cmd mcp add --scope local`).

## Credits

Created and directed by **Ahmad Akhtar**. Built with AI: **Claude** (primary), **Gemini** (secondary) and **Codex** (original base).

- [Command Code](https://commandcode.ai) is the agent CommandWork runs on. CommandWork is an independent project, not affiliated with Command Code.
- The Windows desktop-control and dictation helpers, and the browser tab bookkeeping, are adapted from [OpenWork](https://github.com/different-ai/openwork) by Different AI, under the MIT license. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Word, Excel and PowerPoint files are made with [OfficeCLI](https://github.com/iOfficeAI/OfficeCLI) and its skills. The dashboard and website skills are adapted from Anthropic's [build-dashboard](https://github.com/anthropics/knowledge-work-plugins) and [frontend-design](https://github.com/anthropics/skills). All are under the Apache License 2.0. Dashboard charts use [Chart.js](https://www.chartjs.org) (MIT).
- Browser actions use Microsoft's [Playwright MCP](https://github.com/microsoft/playwright-mcp).

## License

[MIT](LICENSE) © 2026 Ahmad Akhtar
