# Contributing to CommandWork

## Setup

You need Windows 10 or 11, [Node.js](https://nodejs.org) 24, [pnpm](https://pnpm.io) and [Command Code](https://commandcode.ai) 1.74 or newer, signed in once with `cmd login`.

```powershell
pnpm install
pnpm build
pnpm dev:desktop
```

`pnpm build` also compiles the two Windows helpers (`desktop-use.exe` and `dictation.exe`) from their C# source, using the .NET compiler that ships with Windows. The first build also downloads OfficeCLI (about 34 MB) and checks it against the checksum in `server/office/build.mjs`. Nothing else needs installing.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev:desktop` | The app in Electron, with the interface hot-reloading |
| `pnpm dev` | The interface in a browser at http://localhost:5173, without desktop features |
| `pnpm start` | The built app in Electron |
| `pnpm build` | Helpers, typecheck and interface build |
| `pnpm test` | All unit, component and server tests |
| `pnpm lint` | oxlint |
| `pnpm test:desktop` | Tests that drive the real Windows desktop. They take over your screen, so run them only when you mean to. |
| `pnpm dist:win` | Builds the Windows installer into `release/` |

## Working without spending credits

`server/fixture.mjs` is a scripted ACP agent that speaks the same protocol as `cmd acp`. It plays a plan, a question, an edit approval and a replayable chat. Point the app at it:

```powershell
$env:COMMANDWORK_COMMAND_CODE_ENTRY = "$PWD\server\fixture.mjs"
pnpm dev:desktop
```

## Before you open a pull request

- **A bug starts with a failing test.** Reproduce it, fix the cause rather than the symptom, then look for the same mistake elsewhere.
- **Run the tests that cover your change, plus `pnpm exec tsc -b`, `pnpm lint` and `pnpm build`.** CI runs everything.
- **Name what you act on.** Actions take the chat, folder or project they're for. Never read a global "current chat" to decide.
- **Keep to the design.** Monochrome, icons with tooltips and no text beside them, custom controls (no native `<select>`), errors shown where they happen, plain words on screen.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit.

## Releasing

Update `version` in `package.json`, then push a tag like `v1.1.0`. The release workflow tests, builds and publishes the installer.
