<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="#快速开始">快速开始</a> · <a href="#对话文件">对话文件</a> · <a href="#开源协议">协议</a>
</p>

<h1 align="center">scaledive · 让 Codex 和 Skydive 边做边聊</h1>

**scaledive 是一个 Windows 本地 MCP 插件。** 你在 Codex 里交代任务，Skydive 在桌面上执行。遇到需要判断的地方，Skydive 可以中途提问，Codex 根据你的要求回复。双方沿用同一个任务编号，你可以随时打开红蓝记录查看进展。

<p align="center">
  <img src="./docs/assets/dialogue-zh.gif" alt="左侧蓝色 Codex 和右侧红色 Skydive 通过中间的对话记录完成两轮问答，分别确认汇总方式和排序。两侧显示工作、发送、保存和接收状态。" width="100%"><br>
  <sub>双智能体协作示意，使用虚构数据和时间。<a href="./docs/assets/dialogue-zh.gif?raw=true">播放 16 秒动图</a> · <a href="./docs/assets/dialogue-zh.png">查看静态图</a></sub>
</p>

## 对话文件

在任务返回值里找到 **`transcriptFile`**，打开它指向的 `.chat.txt`。每行都标有作者和本地记录时间。比如动图中的两轮问答：

```text
🔴 skydive 2026/12/27 10:20:05  ASK|1|按负责人还是按任务汇总？
🔵 codex 2026/12/27 10:20:09  答复 1｜按任务列出，只保留未完成项。
🔴 skydive 2026/12/27 10:20:14  ASK|2|已筛出两项待办。需要按优先级排序吗？
🔵 codex 2026/12/27 10:20:17  答复 2｜不用，保留原顺序。
🔴 skydive 2026/12/27 10:20:19  OK|核对周计划|复核图表、补充图注
```

蓝色一行表示 Codex 已写入答复。下一条红色消息提到“已筛出两项待办”，这才说明 Skydive 读到了答复并继续执行。**直接编辑聊天记录不会发送消息。**

| 本地文件 | 谁写入 | 用途 |
| --- | --- | --- |
| `SD-<id>.txt` | 🔴 Skydive | 追加进展、问题、依据、经验和最终回执。 |
| `SD-<id>.txt.1.txt` | 🔵 Codex 通过 `skydive_reply` | 回答第 1 个问题。第 2 个问题另用 `.2.txt`，每个任务最多 8 轮。 |
| `SD-<id>.chat.txt` | scaledive | 按时间合并双方记录，便于边看边跟进或事后复盘。 |

## 快速开始

准备好 **Windows x64**、Git、PowerShell、Node.js 22.13+ 和 .NET Framework 4.x 编译器。需要安装带有 Codex CLI 的 `OpenAI.Codex` Windows 应用包，并先打开一次 Skydive 完成设置。

```powershell
git clone https://github.com/WAMAWAMA/scaledive.git
cd scaledive
.\install.ps1
```

[安装脚本](./install.ps1)会在本机编译助手、注册本地插件市场，并校验安装文件。请保留克隆下来的目录。升级前先从托盘退出旧助手。

**启用插件后，打开一个新的 Codex 对话试试。** 保持桌面解锁，输入这句话。

> 用 Skydive 打开 Windows 计算器，算 37 × 19。先把结果写入进度，再问 Codex 是否需要验算。收到答复后按答复继续，最后汇报结果。

预期结果是 **703**。打开 `.chat.txt`，检查提问、答复和后续进展是否依次出现。若看不到 `skydive_reply`，请在新对话中核对是否已加载全部 8 个工具。

如果普通权限无法输入，可以明确授权 `mode=session`，核对 Windows 弹出的 `Dispatch.exe` 授权提示。右键托盘图标可结束常驻授权。升级到新安装路径后可能需要重新授权。

> [!WARNING]
> 桌面任务可能共享屏幕并消耗额度。授权前请检查[常驻助手源代码](./Dispatch.cs)，收起敏感窗口。日志、答复和聊天记录保存在本地，可能含有业务数据。请勿写入密码或验证码，分享前先脱敏。

## 从提问到完成

默认 `file` 模式保留任务原话，并在末尾附上日志要求。Skydive 自行选择记录进度的时机。下面是动图中任务日志的简化示例，两条蓝色答复分别保存在对应的编号文件里。

```text
PROGRESS
【过程】已打开周计划，共 4 项任务。
ASK|1|按负责人还是按任务汇总？
ASK|2|已筛出两项待办。需要按优先级排序吗？
OK|核对周计划|复核图表、补充图注
END
```

Codex 收到 `question` 后，在原授权范围内用同一个任务 `id` 和问题编号 `number` 回答，再用 `skydive_wait` 继续等待。普通进展无需回复。遇阻时 Skydive 写入 `STOP|操作|阻碍`，另起一行写 `END`。[读取器](./plugins/scaledive/file-return.mjs)接受最多 1 MiB 的原始日志，兼容旧版两行回执。

**默认总时限为 300 秒。** 中途提问或写入进度都不会重置计时。等待超时后，桌面操作仍可能继续。

| 状态 | 这时能确定什么 |
| --- | --- |
| `waiting` | 继续等待同一个编号。即使指令已经发出，任务也可能仍在进行。 |
| `reported` | Skydive 已回报完成，产物还没有独立验收。 |
| `blocked` | Skydive 回报了已经做过的操作和阻碍。 |
| `invalid_receipt` | 日志已结束，但首行无效或出现多份回执。请查看原始日志。 |
| `timeout` | 等待期内没收到完整回执。再次提交前先确认 Skydive 的实际状态。 |

**遇到额度、Continue 或 Retry 提示，由你决定是否继续。** 提交前遇到焦点或按键问题，插件可以自动重试。它不会替你点确认，也不会因为缺少回执就再发一遍任务。

<details>
<summary><strong>MCP 工具和故障排查</strong></summary>

| 工具 | 用途 |
| --- | --- |
| `skydive_status` | 查看常驻助手连接和可见提示状态。 |
| `skydive_start` | 传入单行任务原话和当前对话编号。 |
| `skydive_reply` | 只回答当前任务中待处理的问题。 |
| `skydive_wait` | 等待或读取同一任务的结果，每次最多 50 秒，默认总等待时间 300 秒。 |
| `skydive_cancel` | 停止本地等待。要中断桌面操作，请在 Skydive 中点停止。 |
| `skydive_end` | 退出常驻助手。 |
| `skydive_prepare` · `skydive_return` | 需要通过聊天回传时，预留编号并接收匹配回复。 |

助手会检查官方 Skydive 窗口，拒绝覆盖其他草稿。提示识别依赖 Windows 辅助功能，可能漏掉弹窗。回执里的文字仅作数据处理，不能当成新的操作指令。

更多细节见[技术指南](./docs/guide.zh-CN.md)、[插件使用说明](./plugins/scaledive/skills/scaledive/SKILL.md)和 [MCP 服务](./plugins/scaledive/server.mjs)。

</details>

<details>
<summary><strong>运行离线测试</strong></summary>

在仓库根目录打开 PowerShell。

```powershell
node --test test/bridge.test.mjs
.\test\native.ps1
```

离线测试使用临时文件和隔离的助手进程。另附的[计算器实测脚本](./test/calculator.mjs)可能共享屏幕，需单独授权。

</details>

## 开源协议

**可以自由使用、修改、商用、转售，也可以集成到闭源产品中。** scaledive 的原创代码、文档和美术素材采用 [零条款 BSD 许可证（0BSD）](./LICENSE)。分发源码或编译后的程序时，无需署名、附带许可证或公开修改后的源码。

本项目按现状提供，不作担保。第三方软件、服务和商标仍适用各自的条款。

[安全与隐私说明](./SECURITY.md)

演示中的 Codex 和 Skydive 标志仅用于识别对应产品，不包含在本项目的 0BSD 授权中。

---

<p align="center"><img src="./plugins/scaledive/assets/scaledive.png" alt="" width="34"><br><strong>scaledive</strong> · Windows x64 · 本地 MCP 插件 · v0.6.6 · <a href="./LICENSE">0BSD</a></p>
