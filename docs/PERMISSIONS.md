# What CommandWork can do, and when it asks

Two modes. **Autopilot** is Command Code's `bypass` mode: nothing asks, nothing is refused. **Copilot** (the default) is Command Code's `default` mode, but CommandWork shows a card only for the four risky cases in section 3. Everything else runs.

## 1. Agent actions (Command Code's tools)

| Action | Tools | Copilot asks? |
|---|---|---|
| Read files and folders | `read_file`, `read_multiple_files`, `read_directory`, search | Never, even outside the chat folder |
| Create or change files | `write_file`, `edit_file` | Only if outside the chat folder, or it overwrites or deletes |
| Run programs and shell commands | `shell_command`, `run_command`, `monitor_command`, `kill_shell` | Only if outside the chat folder, or it deletes or overwrites |
| Search and read the web | `web_search`, `web_fetch` | Never |
| Plan and to-dos | `todo_write` | Never |
| Helper agents | `agent`, `subagent_*`, `agent_output` | Each of their own actions is checked as above |
| Skills | `activate_skill` | Never |
| Scheduled jobs | `cron_*` | As for running a program |
| Change its own permission settings | any | Always |

## 2. CommandWork's own tools (never ask, in either mode)

| Action | Tools | Your control |
|---|---|---|
| Built-in browser: open pages, click, type, read, screenshot | Playwright (`browser_*`) | Runs in its own panel, apart from your Chrome |
| Control Windows apps: list windows, screenshot, read the UI, click, type, focus, launch, open | `desktop_windows`, `desktop_snapshot`, `desktop_read_ui`, `desktop_action`, `desktop_control`, `desktop_focus`, `desktop_launch`, `desktop_open` | Apps you block in Settings › Computer control can't be seen or touched; the Pause control stops it |
| Memory: save, read and forget facts about you | `memory_save`, `memory_read`, `memory_forget` | Settings |
| Search your past chats | `chats_search` | — |
| Ask up front for this task's outside folders and apps (one-line card in Copilot) | `request_access` | Allow or Don't allow; lasts for that chat |
| Save a page as PDF (prints an HTML file in a hidden window) | `save_pdf` | In Copilot: only in this chat's folder or ones you allowed, and never over a file the chat didn't make |
| Connectors (Notion, Google, etc.) | `mcp__<connector>__*` | Only the connectors you add; Copilot asks only if one is marked risky |

## 3. The only cards Copilot shows

1. Something that **deletes or overwrites** (`destructive-command`).
2. Changing files or running programs **outside the chat's folder** (`outside-workspace`).
3. Anything matching a rule you set to **ask first** (`ask-rule`).
4. The agent **changing its own permission settings** (`permission-config`).

**Up front, in one line.** Before a task that needs folders outside the chat or connector apps, the agent asks once with `request_access`: "Use Gmail and your Downloads folder for this task?" Allow covers cards 2 and 3 for those for the rest of the chat. Cards 1 and 4 still ask every time. Tasks that stay in the chat's folder get no card. In Autopilot it is allowed at once.

"Always allow" covers a whole app (Files, Programs, or one connector) and can be revoked in Settings › Computer control.

## 4. What the app itself uses on your PC

| What | Why | When |
|---|---|---|
| Microphone | Dictation, through Windows speech recognition | While dictation is on (mic button) |
| Your files in the chat folder (default: Chats) | Where chats work and save results | Always |
| Opening links in your default browser | Links you click | When you click |
| Notifications | Done, needs approval, failed | Each can be turned off in Settings |
| Sign-in keys for connectors | Calling the services you connect | Saved by Command Code in its own settings on your PC |
| Command Code account | Models, credits, usage | Always (it's the agent) |
| Bundled OfficeCLI (`officecli.exe`) | Making Word, Excel and PowerPoint files; runs as an agent command, offline, updates off | When the agent makes or edits those files |
| Document skills in `~/.commandcode/skills` | Teach the agent to make each file type | Copied in at every app start |

The app window itself is sandboxed: pages it shows can't reach your PC directly, and the research browser refuses every site permission request (camera, location, etc.).
