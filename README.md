<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="#quick-start">Quick start</a> · <a href="#conversation-files">Conversation files</a> · <a href="#license">License</a>
</p>

<h1 align="center">scaledive · Codex and Skydive can talk mid-task</h1>

**scaledive is a local MCP plugin for Windows.** Give Codex a task and Skydive works on the desktop. When Skydive needs a decision, it can ask Codex, read the answer and continue under the same task ID. Follow both sides in a live text transcript.

<p align="center">
  <img src="./docs/assets/dialogue-en.gif" alt="Blue Codex and red Skydive exchange two questions and answers about grouping and sorting a weekly plan. The transcript fills in between them as each agent sends, saves and reads messages." width="100%"><br>
  <sub>Illustration with sample data and fictional timing. <a href="./docs/assets/dialogue-en.gif?raw=true">Play the 16-second GIF</a> · <a href="./docs/assets/dialogue-en.png">Still image</a></sub>
</p>

## Conversation files

Open the `.chat.txt` file linked by **`transcriptFile`** in the task response. Each line shows the author and the local time when the plugin recorded the message. Here is a sample exchange.

```text
🔴 skydive 2026/12/27 10:20:05  ASK|1|Group by owner or by task?
🔵 codex 2026/12/27 10:20:09  答复 1｜By task. Include only open items.
🔴 skydive 2026/12/27 10:20:14  ASK|2|Two open items. Sort by priority?
🔵 codex 2026/12/27 10:20:17  答复 2｜Keep the original order.
🔴 skydive 2026/12/27 10:20:19  OK|Reviewed plan|Review charts, add captions
```

The blue line confirms that Codex wrote reply 1 (`答复 1`). The follow-up question about sorting the two open items shows that Skydive acted on the reply. **Editing the transcript won't send a message.**

| Local file | Writer | Purpose |
| --- | --- | --- |
| `SD-<id>.txt` | 🔴 Skydive | Append progress, questions, evidence, lessons and the final report. |
| `SD-<id>.txt.1.txt` | 🔵 Codex via `skydive_reply` | Answer question 1. Question 2 gets its own `.2.txt` file, up to 8 rounds per task. |
| `SD-<id>.chat.txt` | scaledive | Combine both sides in chronological order for live reading and later review. |

## Quick start

You need **Windows x64**, Git, PowerShell, Node.js 22.13+ and the .NET Framework 4.x compiler. Open Skydive once and finish setup. The installer expects the `OpenAI.Codex` Windows package with its bundled Codex CLI.

```powershell
git clone https://github.com/WAMAWAMA/scaledive.git
cd scaledive
.\install.ps1
```

The [installer](./install.ps1) compiles the Windows helpers, registers the local marketplace and checks the installed files. Keep the cloned folder in place. If you're upgrading, exit the existing tray helper first.

**Try this in a new Codex thread** with the plugin enabled and the desktop unlocked.

> Use Skydive to calculate 37 × 19 in Windows Calculator. Log the result, then ask Codex whether to double-check it. Read the answer, follow it and report the result.

Expect **703**. Look for the question, reply and follow-up in `.chat.txt`. If `skydive_reply` is missing, check that a fresh thread lists all eight tools.

If Windows blocks normal input, explicitly authorize `mode=session` and review the UAC prompt for `Dispatch.exe`. Right-click the tray icon to end the session. An upgrade to a new installation path may require fresh authorization.

> [!WARNING]
> Desktop tasks can share your screen and consume quota. Review the [helper](./Dispatch.cs) before granting elevated access. Close sensitive windows. Logs, answers and transcripts stay on disk and may contain private data. Keep credentials and one-time codes out of them and redact files before sharing.

## From question to completion

The default `file` mode keeps your wording and appends logging instructions. Skydive chooses when to record progress. Here is a simplified task log from the animation. Each blue reply has its own numbered file.

```text
PROGRESS
I found four tasks in the weekly plan.
ASK|1|Group by owner or by task?
ASK|2|Two open items. Sort by priority?
OK|Reviewed plan|Review charts, add captions
END
```

When a `question` arrives, Codex can answer within the user's authorization using the same task `id` and question `number`, then continue with `skydive_wait`. Ordinary progress needs no reply. A blocked run ends with `STOP|Action|Obstacle` followed by `END` on a new line. The [reader](./plugins/scaledive/file-return.mjs) accepts task logs up to 1 MiB and supports legacy two-line receipts.

**The default deadline is 300 seconds from task start.** Questions and progress updates do not reset it. Desktop activity can continue after a timeout.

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
| `skydive_reply` | Write one answer to a pending question within the current task. |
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

The Codex and Skydive logos identify their respective products and are excluded from this project’s 0BSD license.

---

<p align="center"><img src="./plugins/scaledive/assets/scaledive.png" alt="" width="34"><br><strong>scaledive</strong> · Windows x64 · Local MCP plugin · v0.6.6 · <a href="./LICENSE">0BSD</a></p>
