# 更新日志

## [v0.2.4](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.4) · 2026-12-19

- **在 GitHub 搜索**　修复了点击搜索按钮时误打开本地文件夹的问题。现在会在默认浏览器中按当前关键词搜索 GitHub 仓库。搜索 `C++` 或 `C#` 时，加号和井号也会保留。
- **打开项目链接**　应用详情中的仓库链接、「全部发行版」和设置中的 GetFoss 链接也会使用默认浏览器打开。如果打开失败，Jithub 会提示你检查系统默认浏览器。

**从 v0.2.3 升级**　在「设置 → Jithub 更新」中下载安装包，校验通过后点击「安装并重启」。使用 v0.2.1 或 v0.2.2 时，下载完成后请先退出 Jithub，再运行安装程序。

**继续使用便携版**　请[下载 v0.2.4 便携版 ZIP](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.2.4/Jithub-0.2.4-windows-x64.zip)，完整解压到新文件夹。点击「安装并重启」会切换到安装版。

[与 v0.2.3 对比](https://github.com/Jensen-AI-dot/Jithub/compare/v0.2.3...v0.2.4)

## [v0.2.3](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.3) · 2026-12-19

- **安装并重启**　从 v0.2.3 起，后续更新包下载并校验通过后，可在「设置 → Jithub 更新」或「下载中心」点击「安装并重启」。安装前会再次核对 SHA-256。安装完成后只重启 Jithub，保留收藏和下载记录。
- **优先从 GitHub 更新**　客户端优先从 GitHub Releases 获取正式版、更新说明和安装包。连接失败时会尝试魔搭社区。切换下载来源时会重新下载，并核对文件大小和 SHA-256。
- **清理下载记录**　已完成、失败和已取消的任务都可以逐条删除记录。磁盘上的文件会保留，排队中和下载中的任务仍可取消。
- **右键菜单**　在应用内点击鼠标右键时，不再弹出浏览器的刷新、另存为和打印菜单。

**从旧版升级**　v0.2.3 安装包已同步至 GitHub 和魔搭社区。使用 v0.2.1 或 v0.2.2 时，可在「设置 → Jithub 更新」中检查更新并下载安装包。校验通过后点击「显示文件」，退出 Jithub，再运行安装程序并选择原安装位置。使用 v0.2.0 或下载失败时，请从 [GitHub Releases](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.3) 下载。

**继续使用便携版**　请将新版 ZIP 完整解压到新文件夹。以后点击「安装并重启」会切换到安装版，原便携版文件夹会保留。

[与 v0.2.2 对比](https://github.com/Jensen-AI-dot/Jithub/compare/v0.2.2...v0.2.3)

## [v0.2.2](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.2) · 2026-12-19

### 下载中心可以单独删除失败记录

在「下载中心」找到标记为「下载失败」的任务，点击「删除记录」即可清理。这个操作只移除选中的历史记录，不会删除磁盘文件，也不会影响其他下载任务。

### 应用内更新遇到授权失效时自动重试

从魔搭社区下载安装包时，如果文件服务器返回 HTTP 401 或 403，Jithub 会重新获取临时授权并自动重试一次。本版也修复了授权请求头大小写不同导致的下载问题。

### 发布流程调整

打包脚本现在将安装版更新清单与便携版清单分开存放。安装版用于应用内更新，便携版继续通过 GitHub Releases 提供。

**旧版升级提示**　自动重试从 v0.2.2 开始生效。如果旧版更新时遇到 HTTP 403，请退出 Jithub，手动下载并运行新版安装程序。继续使用便携版的用户请将新版 ZIP 完整解压到新文件夹。

[与 v0.2.1 对比](https://github.com/Jensen-AI-dot/Jithub/compare/v0.2.1...v0.2.2) · [v0.2.1 发布说明](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.1)
