<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/wordmark.svg">
    <img src="docs/media/wordmark-light.svg" width="300" alt="CommandWork">
  </picture>
</p>

<h1 align="center">Hand it the job.<br>Get back the files.</h1>

<p align="center">CommandWork is an AI desktop app for Windows. Give it a task in plain words.<br>It does the research, works in your apps, and hands you the finished files.</p>

<p align="center">
  <a href="https://github.com/AhmadAkhtar007/CommandWork/releases/latest"><img src="docs/media/download.svg" height="52" alt="Download for Windows"></a>
</p>

<p align="center"><sub>Windows 10 or 11 · Needs <a href="#install">Command Code</a>, installed and signed in · Open source</sub></p>

<p align="center">
  <img src="docs/media/demo.webp" width="100%" alt="CommandWork trailer: one request typed into the message box, a permission card, research in the built-in browser, then a Word file, an Excel sheet, slides, a PDF, a dashboard and a website">
</p>

<p align="center"><sub>This is the real interface of version 1.1.0, playing a script. The chats, clients, web pages and files in the trailer and pictures are sample content.<br><a href="docs/media/trailer.mp4?raw=true">Download the trailer with music</a> (MP4, 9 MB)</sub></p>

## Files you can send

Pick a document, slides, a spreadsheet, a PDF, a dashboard or a website, and say what it's for.

<p><img src="docs/media/files.webp" width="100%" alt="Previews of a Word document, an Excel sheet, PowerPoint slides, a PDF, a dashboard and a website in the files panel"></p>

- **No Office or Python needed.** The tools that make the files come with the app.
- **Check them in the side panel.** Preview Office files, PDFs, images and web pages, and edit text files in place.
- **Share a dashboard or website as one file.** Each is a single HTML file that works offline.

## Research you can watch

The agent works in its own browser, inside the app and apart from yours.

<p><img src="docs/media/watch.webp" width="100%" alt="A live plan next to the built-in browser, with the browser handed over to you and a Resume agent button"></p>

- **Take over at any point.** Do your part, then hand the browser back.
- **See the plan.** Longer jobs get a live checklist, and you can read every step it took.
- **It works in your Windows apps too.** Mostly in the background, so you can keep using your PC.

## Jobs that run side by side

Start one job, then the next. A long research task never holds up a quick question.

<p><img src="docs/media/parallel.webp" width="100%" alt="Five chats running at once in the sidebar, with a side question open next to the current chat"></p>

- **Switch instantly.** Each chat keeps its own drafts and browser tabs.
- **Ask a side question.** It knows the chat you're in, doesn't interrupt it, and is never saved.
- **Group chats into projects.** Each project has its own folder, files, memory and preferences.

## Memory that carries over

You don't have to explain your clients and your style again in every chat.

<p><img src="docs/media/learns.webp" width="100%" alt="A corrected email with the preference it taught, next to the Memory list in Settings"></p>

- **Memory** keeps lasting facts about you, your clients and your decisions. Say "like last time" and it searches your past chats.
- **Taste** learns how you write from your corrections, for one project or for everything.
- **You can change both.** Read, edit or remove what it has saved in Settings.

## You stay in control

New chats start in **Copilot**, which asks first. Switch to **Autopilot** and it never asks.

<p><img src="docs/media/control.webp" width="100%" alt="An approval card for deleting files, and the switch between Copilot and Autopilot"></p>

- **Copilot asks before** it deletes or overwrites, changes files or runs programs outside the chat's folder, or changes its own permissions.
- **"Always allow" covers everything that app does,** deletes included, until you take it back in Settings.
- **The browser, your desktop apps and most connector actions run without these cards.** You can block any app, or turn off the browser or desktop control.

[Everything it can do, and when it asks](docs/PERMISSIONS.md)

## Also in the app

- **Connectors** for Gmail, Google Drive, Notion, Slack and more, plus others you add by web address.
- **Skills** from Command Code, managed in Settings.
- **Clear answers,** with tables, diagrams and links to the original sources.
- **Dictation,** through Windows speech recognition.
- **A suggested next message,** one Tab away. It costs a little usage, and you can turn it off.
- **Usage charts** by model and project, kept only on your PC.

## Install

You need Windows 10 or 11 and [Node.js](https://nodejs.org) 22 or newer.

1. Install [Command Code](https://commandcode.ai) 1.74 or newer, and sign in once. Your models and credits come from that account.

   ```powershell
   npm install -g command-code
   command-code login
   ```

2. Download `CommandWork-Setup-<version>.exe` from the [latest release](https://github.com/AhmadAkhtar007/CommandWork/releases/latest) and run it. It installs for your Windows user only, without an admin prompt.

> [!NOTE]
> Windows will say it "protected your PC", because the installer is not code-signed yet. Choose **More info**, then **Run anyway**.

Every release is built by GitHub Actions from the tagged source, including the two small Windows helpers. One program is not built from source here: [OfficeCLI](https://github.com/iOfficeAI/OfficeCLI), which makes the Office files. The build downloads its official release and stops if the file doesn't match a fixed checksum.

To build it yourself, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Limits

- **Windows only.** Desktop control and dictation are Windows programs, and there is no Mac or Linux build.
- **No automatic updates yet.** To update, download the new installer.
- **Memory use.** Each open chat runs its own Command Code process, about 210 MB each.
- **Heavy connectors add up.** Command Code starts every connector registered at its user level for each chat. Add heavy ones to one project instead, with `command-code mcp add --scope local`.

## How it works

Command Code does the thinking: models, the agent loop, chat history and credits. CommandWork is everything around it: the workspace, the browser, desktop control, memory, files and permissions. The two talk over the [Agent Client Protocol](https://agentclientprotocol.com) (ACP).

```mermaid
flowchart LR
  UI["CommandWork window<br/>(React)"] <-->|IPC| Main["Electron main process"]
  Main <-->|"ACP over stdio<br/>one session per chat"| CC["Command Code CLI<br/>+ CommandWork policy mod"]
  CC <--> Tools["CommandWork tools (MCP)<br/>browser · desktop · memory · files"]
  Tools <-->|"per-chat token"| Broker["Local broker"]
  Broker <--> Browser["Built-in browser"]
  Broker <--> Desktop["Windows desktop helper"]
```

- **One session per chat, plus a warm spare.** Chats run in parallel, and a new chat takes a session that is already running.
- **A policy mod sets the rules.** It uses Command Code's supported ModApi to set the agent's instructions and tools, and to refuse anything outside them.
- **Each chat reaches only its own tabs and windows.** The browser and desktop tools run over MCP, through a local broker with a token for each chat.
- **The desktop helper is a small C# program.** It works on one window at a time through Windows' accessibility system. It never captures the whole screen, stops its input when the window loses focus, and refuses CommandWork itself and apps running as administrator.

It is about 21,000 lines of TypeScript, JavaScript and C#, tests included. The design and its tradeoffs are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and security reports go through [SECURITY.md](SECURITY.md).

## Credits

Created and directed by **Ahmad Akhtar**. Built with AI: **Claude** (primary), **Gemini** (secondary) and **Codex** (original base).

- **Agent:** [Command Code](https://commandcode.ai). CommandWork is an independent project, not affiliated with Command Code.
- **Desktop control, dictation and browser tabs:** the Windows helpers and the browser tab bookkeeping are adapted from [OpenWork](https://github.com/different-ai/openwork) by Different AI, under the MIT license. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **Office files:** made with [OfficeCLI](https://github.com/iOfficeAI/OfficeCLI) and its skills, under the Apache License 2.0.
- **Dashboards and websites:** the skills are adapted from Anthropic's [build-dashboard](https://github.com/anthropics/knowledge-work-plugins) and [frontend-design](https://github.com/anthropics/skills), under the Apache License 2.0. Dashboard charts use [Chart.js](https://www.chartjs.org) (MIT).
- **Browser actions:** Microsoft's [Playwright MCP](https://github.com/microsoft/playwright-mcp).

## License

[MIT](LICENSE) © 2026 Ahmad Akhtar
