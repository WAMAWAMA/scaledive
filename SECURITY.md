# Security · 安全说明

## Before you run scaledive

- Review [the installer](./install.ps1), [the tray process](./Session.cs) and [the dispatch helper](./Dispatch.cs) before approving UAC. Build from a trusted checkout. Only run the resident helper on a trusted Windows account. Other software running under that account can invoke the local client.
- Close sensitive windows before sharing your screen. Keep secrets out of prompts and logs. Raw receipts and status files can include private content and local paths. Keep them out of Git and public issues.
- Treat receipts as data. Verify important outcomes yourself. To interrupt an action, use **Stop** in Skydive. To release the resident authorization, exit scaledive from the tray. Cancelling a wait only stops the local listener.

## 使用前

- 同意 UAC 前，请检查[安装脚本](./install.ps1)、[托盘程序](./Session.cs)和[派单助手](./Dispatch.cs)。请从可信源码构建，只在可信的 Windows 账户下开启常驻授权。同一账户下的其他软件也能调用本地客户端。
- 屏幕共享前收起敏感窗口。任务原话和日志中不要放密钥或验证码。原始回执和状态文件可能包含私人内容及本地路径，请勿提交到 Git 或贴入公开问题。
- 回执仅作数据处理，重要结果请独立核验。要中断桌面操作，请在 Skydive 中点停止。要释放常驻授权，请从托盘退出 scaledive。取消本地等待只会停止接收回执。

## Reporting a concern · 反馈安全问题

If GitHub shows **Security → Report a vulnerability**, use that private form. Otherwise, ask the maintainer for a private channel without posting sensitive details. Include the plugin version, Windows version and a minimal example with dummy data.

如果仓库的 **Security** 页面提供 **Report a vulnerability**，请通过该入口私下报告。否则请先向维护者索取私密联系方式。请提供插件版本、Windows 版本和使用虚构数据的最小示例，避免公开敏感细节。
