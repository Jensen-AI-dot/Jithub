# 更新日志

## [v0.3.5](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.3.5) · 2026-12-20

- **开源替代**　搜索“Notion 的开源替代品”或“迅雷替代”，就能按用途、中文支持、上手难度和迁移限制对比应用。首批覆盖 13 个场景、25 个常用软件名称和 18 款开源应用，各平台仅显示目录中已有的项目。
- **软件库**　检查已识别应用的版本，勾选并确认后逐项更新。支持忽略指定版本、恢复提醒、搜索操作历史和前往系统卸载。未适配包管理器的项目仍可手动下载。
- **下载中心**　显示速度和预计剩余时间。支持暂停、继续和失败重试。续传时核对文件与版本，无法安全续传时重新下载。
- **搜索与发现**　支持拼音、首字母和常用别名，补齐内置应用的中文简介。首页增加推荐，详情页补充使用说明、截图和安装信息。
- **Mac 启动修复**　移除对构建机 Homebrew OpenSSL 动态库的依赖，处理 v0.2.5 在部分 Mac 上打开即退出的问题。受影响的用户请直接下载与芯片匹配的新版 DMG。

**Mac 安装与升级**　需要 macOS 13.3 或更高版本。M 系列芯片选 arm64，Intel 处理器选 x64。退出 Jithub，打开 DMG，将应用拖到“应用程序”并替换旧版。此版本使用临时签名，未经 Apple 公证。

**Windows 升级**　需要 Microsoft Edge WebView2。v0.2.3 及以上版本可在「设置 → Jithub 更新」中下载并校验安装包，再点击「安装并重启」。早期版本请退出后运行 EXE。继续使用便携版请将 ZIP 完整解压到新文件夹，保留同目录的 WebView2Loader.dll。Windows 版未做代码签名。

[与 v0.2.5 对比](https://github.com/Jensen-AI-dot/Jithub/compare/v0.2.5...v0.3.5) · [Mac 启动问题 #1](https://github.com/Jensen-AI-dot/Jithub/issues/1)

## [v0.2.5](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.5) · 2026-12-19

- **新增 Mac 版**　提供 Apple Silicon 和 Intel 两种 DMG。内置 225 个提供 Mac 下载的项目，按芯片筛选安装包。支持 ⌘ K 搜索、在访达中定位下载文件，以及通过 Homebrew Cask 安装部分应用。
- **README 中文翻译**　优先显示作者提供的中文说明。点击「翻译成中文」后，待翻译的正文会分批发送给哔哩哔哩。译文保存在本机，支持暂停、继续和切回原文。
- **HelloGitHub 每月精选**　内置第 105 至 128 期，共 969 个项目。可按期号、分类和关键词浏览，离线也能查看图标和中文简介。
- **镜像下载**　有校验值的应用安装包可选择第三方镜像 gh-proxy.com。Jithub 会核对文件大小和 SHA-256 或 SHA-512，也可复制镜像链接后自行校验。

**Mac 首次安装**　打开 DMG，把 Jithub 拖入“应用程序”。本版使用临时签名，未经过 Apple 公证。如果首次启动提示无法验证开发者，请先核对下载来源和 SHA-256。确认可信后，可按 [Apple 的说明](https://support.apple.com/zh-cn/102445) 前往“系统设置 → 隐私与安全性”，选择“仍要打开”。若提示文件损坏或含有恶意软件，请停止安装。

**Windows 升级**　v0.2.3 及以上版本可在「设置 → Jithub 更新」中下载安装包，校验通过后点击「安装并重启」。更早版本可直接下载 EXE，退出 Jithub 后安装。想继续使用便携版，请将 ZIP 完整解压到新文件夹，保留同目录下的 `WebView2Loader.dll`。

[与 v0.2.4 对比](https://github.com/Jensen-AI-dot/Jithub/compare/v0.2.4...v0.2.5)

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
