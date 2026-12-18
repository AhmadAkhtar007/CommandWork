# Desktop control

Lets the agent use the apps on a Windows PC: list and open apps, read a window's controls, and click or type in it, mostly in the background so the person keeps using their PC.

| File | Role |
|---|---|
| `ComputerUse.cs` | The helper, `desktop-use.exe`. A small C# program using Windows UI Automation. |
| `windows-driver.mjs` | Starts the helper and speaks its protocol. |
| `index.mjs` | The desktop service the broker calls. Apps blocked in Settings are hidden and refused here. |
| `mcp.mjs` | The MCP tools Command Code's agent sees (`desktop_windows`, `desktop_read_ui`, `desktop_control` and others). |
| `build.mjs` | Compiles the helper. Runs as part of `pnpm build`. |

## Building

`node server/desktop-use/build.mjs` compiles `ComputerUse.cs` with the .NET Framework compiler (`csc.exe`) that ships with Windows, and rebuilds only when the source is newer than the `.exe`. Keep the source to C# 5 syntax, which is what that compiler supports. The `.exe` isn't kept in git.

## Protocol

The helper talks over stdin and stdout, one JSON object per line.

```text
desktop-use.exe --check               prints one status line, then exits
desktop-use.exe serve --host-pid N    prints {"type":"ready",...}, then answers requests in order
```

Requests: `windows`, `apps`, `focus`, `capture`, `input`, `status`, and `cancel`, which is answered at once and stops a running input. The protocol name is `commandwork.computer-use.windows/1`; the driver and the helper must agree on it.

## Safety

- Works on one window at a time. A window is identified by its handle, process id and start time, so a reused handle never points at a different app.
- Captures only the chosen window, never the whole screen.
- Stops input as soon as the window loses focus, moves or closes, Windows locks, CommandWork cancels, or the person clicks or types.
- Refuses CommandWork's own windows, apps running with higher privileges, and apps the person blocked in Settings.
- Opens no network listener, never reads the clipboard, and exits when CommandWork closes its input.
- Starts only programs listed from the Start menu, by the path the helper found, never a path or command from the agent.

## Credit

Adapted from [OpenWork](https://github.com/different-ai/openwork) by Different AI, under the MIT license. See [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [licenses/OPENWORK-LICENSE](../../licenses/OPENWORK-LICENSE).
