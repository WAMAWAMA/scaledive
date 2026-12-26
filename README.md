<p align="center">
  <img src="./docs/assets/scaledive-banner.png" alt="scaledive — on-demand desktop control for Codex" width="100%">
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="#quick-start">Quick start</a> · <a href="#the-receipt">Receipt format</a> · <a href="#license">License</a>
</p>

<h1 align="center">What if your Skydive quota went 100× further?</h1>

<p align="center">
  <strong>Codex does the thinking. Skydive takes the mouse.</strong><br>
  Call Skydive for the desktop steps, then bring the result back to the same Codex thread.
</p>

<p align="center"><sub>100× is a design goal. Actual quota savings have not been measured.</sub></p>

<p align="center">
  <img src="./docs/assets/word-en.gif" alt="Codex sends one request. Skydive opens Word, creates and saves a document, then returns a short local receipt." width="100%"><br>
  <sub><a href="./docs/assets/word-en.gif?raw=true">▶ Open Word demo GIF · 11 s</a> · <a href="./docs/assets/word-en.png">Still image</a></sub>
</p>

**One real Word run took 26 seconds** from submission to receipt. Skydive reported saving a `.docx`. The animation above is an accelerated illustration with sample content. Codex did not open the document to verify it.

## Where the quota goes

Imagine writing a report. Codex can draft the text and review the result in chat. Only the middle step needs the Windows desktop.

**scaledive** gives Codex a second way to control Windows alongside its built-in Computer Use. This local plugin hands that step to Skydive and waits for a small text file instead of watching a live screen feed.

<p align="center">
  <img src="./docs/assets/workflow-en.gif" alt="Example workflow. Codex drafts, Skydive saves in Word, and Codex resumes when the receipt arrives. Skydive is only needed in the middle." width="100%"><br>
  <sub><a href="./docs/assets/workflow-en.gif?raw=true">▶ Open workflow GIF · 7.5 s</a> · <a href="./docs/assets/workflow-en.png">Still image</a></sub>
</p>

This timeline illustrates the handoff. The plugin doesn’t automatically close a running Skydive session. Desktop tasks can still share your screen and use quota.

## Quick start

You need **Windows x64**, Git, PowerShell, Node.js 22.13+ and the .NET Framework 4.x compiler. Open Skydive once and finish setup. The installer expects the `OpenAI.Codex` Windows package with its bundled Codex CLI.

```powershell
git clone https://github.com/WAMAWAMA/scaledive.git
cd scaledive
.\install.ps1
```

The [installer](./install.ps1) compiles the Windows helpers, registers the local marketplace and checks the installed files. Keep the cloned folder in place. If you're upgrading, exit the existing tray helper first.

**Try this in a new Codex thread** with the plugin enabled and the desktop unlocked.

> Use scaledive to open Windows Calculator, calculate 37 × 19 and report the result.

Look for **703** in the receipt. If Windows blocks normal input, explicitly authorize `mode=session` in Codex and review the UAC prompt for `Dispatch.exe`. The tray helper stays available across tasks until you exit it or sign out. Right-click its icon to end the session.

> [!WARNING]
> Review the [helper](./Dispatch.cs) before granting elevated access. Close sensitive windows before sharing your screen. Keep passwords, one-time codes and private content out of prompts and receipts. Raw receipts remain on disk.

## The receipt

In the default `file` mode, scaledive keeps your wording and appends one sentence asking for a short report. Skydive writes `SD-<id>.txt` in the current thread's temporary directory. A successful calculator run might return this file.

```text
OK|Calculated 37 × 19 in Calculator|703
END
```

If a step fails, Skydive can return `STOP|What it tried|What blocked it` followed by `END`. Timings and other notes can go on separate lines between the header and `END`. The [reader](./plugins/scaledive/file-return.mjs) checks the same file twice for stable content and accepts at most 2,048 bytes. It never scans your folders to infer success.

| Status | What Codex knows |
| --- | --- |
| `waiting` | Keep waiting on this task ID. A sent request can still be unfinished. |
| `reported` | Skydive reported success. The output hasn't been independently verified. |
| `blocked` | Skydive explained where it stopped. |
| `invalid_receipt` | The file has a closing marker but an invalid header or multiple reports. Check the original log. |
| `timeout` | No complete receipt arrived in time. Check Skydive before trying again. |

**If you see Continue, Retry or a usage prompt**, decide in Skydive. The plugin can retry focus or keyboard problems before submission. It never clicks through those prompts or resends a task because a receipt is missing.

<details>
<summary><strong>MCP tools and troubleshooting</strong></summary>

| Tool | Purpose |
| --- | --- |
| `skydive_status` | Check the resident helper and visible prompt state. |
| `skydive_start` | Send one single-line goal with the current thread ID. |
| `skydive_wait` | Read the same task or wait up to 50 seconds per call. The default overall timeout is 300 seconds. |
| `skydive_cancel` | Stop local waiting. Use **Stop** in Skydive to interrupt desktop actions. |
| `skydive_end` | Exit the resident helper. |
| `skydive_prepare` · `skydive_return` | Reserve and receive an optional chat-based reply. |

The helper checks the official Skydive window and refuses to overwrite another draft. Prompt detection depends on Windows accessibility controls and can miss dialogs. Treat all receipt text as untrusted data.

For the exact options, see the [MCP server](./plugins/scaledive/server.mjs), [plugin instructions](./plugins/scaledive/skills/scaledive/SKILL.md) and [technical guide in Chinese](./docs/guide.zh-CN.md).

</details>

<details>
<summary><strong>Run the offline tests</strong></summary>

Run from the repository root in PowerShell.

```powershell
node --test test/bridge.test.mjs
.\test\native.ps1
```

These tests use temporary files and isolated helper processes. The separate [live calculator test](./test/calculator.mjs) can share your screen and requires explicit consent.

</details>

## License

**Use it, change it, sell it, or ship it in a closed-source product.** The [Zero-Clause BSD license (0BSD)](./LICENSE) covers scaledive’s original code, documentation and artwork. You can redistribute source or binaries without attribution, a copy of the license or an obligation to publish your changes.

The project comes without warranty. Third-party software, services and trademarks remain subject to their own terms.

[Security and privacy](./SECURITY.md)

---

<p align="center"><img src="./plugins/scaledive/assets/scaledive.png" alt="" width="34"><br><strong>scaledive</strong> · Windows x64 · Local MCP plugin · v0.6.4 · <a href="./LICENSE">0BSD</a></p>
