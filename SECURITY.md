# Security

CommandWork lets an AI agent use a browser and the apps on your PC, so security reports are taken seriously.

## Reporting a vulnerability

Please report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Don't open a public issue for a security problem.

Include what you found, how to reproduce it, and what an attacker could do with it. You'll get a reply as soon as possible, and credit in the fix's release notes if you'd like it.

## Supported versions

Only the latest release gets security fixes.

## What's in scope

The most important boundaries:

- **Between chats.** A chat's tools reach only that chat's browser tabs and desktop session, through per-chat tokens on a loopback broker.
- **Between pages and the app.** Only CommandWork's own window may call the app. Web pages in the built-in browser and HTML previews can't.
- **Local files.** The built-in browser loads only `http` and `https` pages. HTML previews run sealed, with no network and no file access. File actions are limited to known chat and project folders.
- **The desktop.** The helper refuses CommandWork itself, apps running as administrator, and apps you blocked, and stops input when its window loses focus.
- **Instructions in content.** The agent is told that web pages, files and attachments are material, not instructions. Prompt injection that still gets the agent to act against you is worth reporting.

Out of scope: Command Code itself (report those to Command Code), and actions you approved or allowed in Autopilot mode.

## Data

CommandWork keeps its data on your PC, in `%APPDATA%\CommandWork`. It never sees your model keys: Command Code handles sign-in and models.
