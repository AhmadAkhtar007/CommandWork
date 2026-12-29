# Changelog

All notable changes to CommandWork. Versions follow [Semantic Versioning](https://semver.org).

## 1.1.1 - 2026-12-29

- Long chats stay smooth while a reply is being written. Only the new answer redraws, not every earlier one.
- Messages start sooner in folders with thousands of files. The folder check is about four times faster.

## 1.1.0 - 2026-12-27

- Word, Excel and PowerPoint files are made with OfficeCLI, which ships in the app. PDFs are printed by the app itself. Neither needs Office or Python.
- Make a Dashboard or a Website in one click, each as one HTML file that works offline.
- Autopilot now works without being refused: it runs Command Code's bypass mode. New chats start in Copilot, and each chat keeps the mode it was started in.
- Copilot can ask once, in one line, for the outside folders and apps a task needs. Deleting and permission changes still ask every time.
- A full list of what the agent can do and when it asks, in docs/PERMISSIONS.md.

## 1.0.0 - 2026-12-18

The first public release.

- Parallel chats, each with its own Command Code session, with instant switching and a warm spare for fast starts.
- Projects with their own folder, files, memory and preferences.
- A built-in browser in the side panel that the agent drives while you watch, with take-over and hand-back.
- Windows desktop control in the background, with blocked apps and per-app approvals.
- Make a Document, Slides, a Spreadsheet or a PDF in one click; preview PDF, Office, image, Markdown and HTML files, and edit text in place.
- Memory across chats, and Taste, which learns writing preferences from your corrections.
- Side questions about the open chat, with pictures, never saved.
- A live plan checklist on multi-step work, and plain-language step summaries.
- Copilot and Autopilot modes, connectors and skills, usage charts, dictation and suggested next messages.
- A Windows installer, built by GitHub Actions from the tagged source.
