<p align="center">
  <img src="./docs/assets/scaledive-banner.png" alt="scaledive 让 Codex 按需调用 Skydive 操作桌面" width="100%">
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="#快速开始">快速开始</a> · <a href="#回执长什么样">回执格式</a> · <a href="#开源协议">协议</a>
</p>

<h1 align="center">同样的额度，能让 Skydive 多干 100 倍的活吗？</h1>

<p align="center">
  <strong>Codex 动脑，Skydive 动手。</strong><br>
  按需操作桌面，凭一张回执接着干。
</p>

<p align="center"><sub>100 倍是设计目标，实际能省多少额度还没有测量。</sub></p>

<p align="center">
  <img src="./docs/assets/word-zh.gif" alt="Codex 派单，Skydive 打开微软 Word、制作并保存文档，最后把回执写回原对话。" width="100%"><br>
  <sub><a href="./docs/assets/word-zh.gif?raw=true">▶ 打开 Word 演示 GIF · 11 秒</a> · <a href="./docs/assets/word-zh.png">查看静态图</a></sub>
</p>

**一次 Word 实测，从提交到收到回执用了 26 秒。** Skydive 回报已保存 `.docx` 文件。上图用示例内容加速演示这次流程，Codex 没有另行打开文档验收。

## 额度省在哪

假设你要写一份简报。拟提纲、写初稿、讨论修改，Codex 在对话里就能完成。等到需要打开 Word、排版和保存时，才轮到 Skydive 操作桌面。

有了 **scaledive**，除了原生 Computer Use，你还可以在 Codex 里直接调用 Skydive 操作 Windows。插件把任务交给 Skydive，然后等一份很小的文本回执。这样，写稿和讨论期间就不需要让 Skydive 一直盯着屏幕。

<p align="center">
  <img src="./docs/assets/workflow-zh.gif" alt="示意时间轴。Codex 写稿，Skydive 在 Word 里保存，Codex 收到回执后接着处理。" width="100%"><br>
  <sub><a href="./docs/assets/workflow-zh.gif?raw=true">▶ 打开流程 GIF · 7.5 秒</a> · <a href="./docs/assets/workflow-zh.png">查看静态图</a></sub>
</p>

图中展示的是任务分工。插件不会自动关闭正在运行的 Skydive 会话，执行桌面任务仍可能共享屏幕、消耗额度。

## 快速开始

准备好 **Windows x64**、Git、PowerShell、Node.js 22.13+ 和 .NET Framework 4.x 编译器。需要安装带有 Codex CLI 的 `OpenAI.Codex` Windows 应用包，并先打开一次 Skydive 完成设置。

```powershell
git clone https://github.com/WAMAWAMA/scaledive.git
cd scaledive
.\install.ps1
```

[安装脚本](./install.ps1)会在本机编译助手、注册本地插件市场，并校验安装文件。请保留克隆下来的目录。升级前先从托盘退出旧助手。

**启用插件后，打开一个新的 Codex 对话试试。** 保持桌面解锁，输入这句话。

> 用 scaledive 调用 Skydive，打开 Windows 计算器，算一下 37 × 19，把结果告诉我。

看看回执里有没有 **703**。如果普通权限无法输入，可以在 Codex 里明确授权使用 `mode=session`，核对 Windows 弹出的 `Dispatch.exe` 授权提示。助手常驻后，同一次登录期间可以跨任务复用。右键托盘图标即可结束授权。

> [!WARNING]
> 授权前请检查[常驻助手源代码](./Dispatch.cs)，共享屏幕前请收起敏感窗口。原始回执会保存在本地，请勿在指令或回执中写入密码、验证码和其他隐私信息。

## 回执长什么样

默认的 `file` 模式保留你的原话，只在末尾追加一句写日志的要求。Skydive 把 `SD-<编号>.txt` 写到当前对话的临时目录。计算器任务的回执可以短到只有两行。

```text
OK|打开计算器并计算 37 × 19|703
END
```

遇到阻碍时，首行改为 `STOP|已经做了什么|卡在哪里`，末行仍写 `END`。首行和末行之间可以分行记录每次耗时或补充说明。[回执读取器](./plugins/scaledive/file-return.mjs)仅检查本次任务指定的文件，连续两次读到稳定内容后才接收，上限 2,048 字节。它不会去翻你的业务文件夹猜测任务有没有完成。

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

---

<p align="center"><img src="./plugins/scaledive/assets/scaledive.png" alt="" width="34"><br><strong>scaledive</strong> · Windows x64 · 本地 MCP 插件 · v0.6.4 · <a href="./LICENSE">0BSD</a></p>
