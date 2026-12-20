# Jithub

**像逛应用商店一样逛 GitHub。**

看中一款开源软件，打开发布页却不知道该下载哪个文件？Jithub 把中文介绍、应用截图和适合你电脑的安装包放在同一页。即使不熟悉 GitHub，也能在 Windows 和 Mac 上找到、了解和下载开源应用。

## 下载 Jithub

[查看最新正式版](https://github.com/Jensen-AI-dot/Jithub/releases/latest) · [查看更新日志](CHANGELOG.md)

**v0.3.5 新增开源替代。** 输入常用软件名即可对比可选项目。软件库支持勾选更新，下载中心支持暂停与续传。若旧版在 Mac 上打开即退出，请直接下载下方与芯片匹配的新版 DMG。

Mac 需要 macOS 13.3 或更高版本。可在苹果菜单的“关于本机”中查看芯片或处理器。Windows 需要 Microsoft Edge WebView2 运行时。

| 适用平台 | GitHub 直连 | 第三方镜像 | 大小 | 如何选择 |
| --- | --- | --- | ---: | --- |
| Mac · Apple Silicon | [下载 DMG](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-macos-arm64.dmg) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-macos-arm64.dmg) | 10.4 MB | 适用于 M 系列芯片 |
| Mac · Intel | [下载 DMG](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-macos-x64.dmg) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-macos-x64.dmg) | 10.8 MB | 适用于 Intel 处理器 |
| Windows x64 · 安装版 | [下载 EXE](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-windows-x64-Setup.exe) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-windows-x64-Setup.exe) | 11.8 MB | 首次安装或升级已有安装版 |
| Windows x64 · 便携版 | [下载 ZIP](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-windows-x64.zip) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.3.5/Jithub-0.3.5-windows-x64.zip) | 14.4 MB | 完整解压到新文件夹，双击 `Jithub.exe` 启动 |

**Mac 首次安装**　打开 DMG，把 Jithub 拖入“应用程序”。本版使用临时签名，未经过 Apple 公证。如果首次启动提示无法验证开发者，请先核对下载来源和 SHA-256。确认可信后，可按 [Apple 的说明](https://support.apple.com/zh-cn/102445) 前往“系统设置 → 隐私与安全性”，选择“仍要打开”。若提示文件损坏或含有恶意软件，请停止安装。

Windows 版未做代码签名。使用第三方镜像 gh-proxy.com 下载时也请对照 [GitHub 发布页](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.3.5) 核对 SHA-256。

## 界面与功能

### 发现值得一试的软件

在 Mac 上想找视频播放器？可以在「发现」里点开 IINA。想把视频设成 Windows 动态壁纸？试试 Lively Wallpaper。还没想好要装什么，可以浏览精选应用、热门排行和近期活跃的项目。

![Jithub 深色首页，展示 Lively Wallpaper、精选应用和热门排行](docs/screenshots/01-Discover.png)

### 按分类浏览应用

Windows 版内置 404 个项目，Mac 版内置 225 个项目，涵盖效率办公、开发工具、影音播放、系统工具等类别。在 Windows 按 `Ctrl + K`，在 Mac 按 `⌘ K`，就能搜索应用、分类或 GitHub 仓库。

热门排行按 GitHub 星标数排序，应用在前台时每 5 分钟尝试刷新一次。遇到想试的软件，点一下爱心，稍后就能在「我的收藏」里找到它。

![Jithub 浅色应用分类页，展示分类筛选、排序和应用列表](docs/screenshots/02-Applications.png)

### 看懂项目，选对安装包

以远程桌面工具 RustDesk 为例，右侧可以阅读中文介绍、查看截图和更新日志。左侧会根据系统和处理器筛选下载文件。需要其他版本时，也可以直接打开项目的全部发行版。

![RustDesk 详情页，左侧为 Windows x64 安装包，右侧为项目说明和截图](docs/screenshots/03-RustDesk.png)

- **下载中心** 显示速度和预计剩余时间，支持暂停、继续、取消、重试和定位文件。项目提供校验值时，Jithub 会在下载后核对文件。v0.2.3 起，已完成、失败和已取消的任务都能单独「删除记录」，磁盘上的文件会保留。
- **软件库** 支持搜索已识别的本机应用、检查版本、勾选并确认更新、忽略指定版本和查看操作历史。部分应用支持在 Windows 使用 WinGet、在 Mac 使用 Homebrew Cask 安装或更新。
- **本地记录** 收藏和下载历史保存在本机用户目录。

## 开源替代与更多功能

在「开源替代」中搜索 Notion、迅雷、WPS 等名称，或按笔记、下载、录屏等场景浏览。每款应用都列出适合的用途、上手难度、中文支持和迁移限制。首批覆盖 13 个场景，按当前系统目录显示候选。

- **macOS 客户端**　Windows 和 Mac 共用界面、搜索、收藏、月刊、翻译和下载队列。Mac 内置目录含 225 个提供 macOS 文件的项目，按 `⌘ K` 搜索。详情页按处理器筛选 DMG、PKG 和标明 Mac 平台的 ZIP，优先显示原生版本，其次是通用版本。文件名未标明架构时，请核对作者说明。点击「显示文件」可在访达中定位。
- **Mac 软件库**　按应用名称匹配 `/Applications` 和 `~/Applications` 下的应用，读取版本号。安装了默认路径的 Homebrew 后，IINA、Maccy、Stats、MonitorControl 和 UTM 可在确认后通过 Homebrew Cask 安装。由 Homebrew 管理的应用可通过它升级。

- **README 中文翻译**　在应用详情的「项目介绍」中，优先显示作者提供的中文说明。外文 README 可点「翻译成中文」，无需密钥。只有主动翻译时，Jithub 才会将待翻译的正文分批发送给哔哩哔哩的 [Index-Translate-35B-A3B](https://github.com/bilibili/Index-Translate)。图片、代码示例和排版保留原样。译文缓存在本机，可随时切回原文。长文暂停或中断后可继续翻译，原文更新后需重新翻译。

- **HelloGitHub 每月精选**　在「发现」预览最新一期，进入「每月精选」按期号或分类浏览，也可以搜索仓库名和中文简介。内置第 105 至 128 期共 24 期，969 个项目的图标和简介都能离线查看。应用在前台时每天检查更新，也可手动刷新。新刊会自动追加，图标和简介缓存在本机，已收录的往期会保留。点击当前系统目录中的应用可查看详情，其他项目会打开 GitHub 仓库。月刊项目单独展示，不计入应用目录数量。
- **应用镜像下载**　在详情页选好下载文件后，可使用 GitHub 直连。文件有来自 GitHub 或匹配的 Scoop 清单的 SHA-256 或 SHA-512 校验值时，还可选择「镜像下载」或「复制镜像链接」。只有选择镜像下载时，Jithub 才向 gh-proxy.com 请求文件，并在保存前核对大小和校验值。用其他工具下载时，请展开详情页的校验值自行核对。Jithub 自身的更新渠道保持不变。

## 更新 Mac 版 Jithub

在「设置 → Jithub 更新」里检查 GitHub 正式版。下载校验后点击「打开 DMG 并退出」，再把新版拖入“应用程序”替换旧版。

## 从源码构建 macOS 版

在装有 Xcode 命令行工具、Rust stable 和 Node.js 24 的 Mac 上，从项目根目录运行。当前最低系统版本设为 macOS 13.3。

```sh
npm ci
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml --features preview
npm run package:mac
```

构建结果在 `src-tauri/target/release/bundle/` 下的 `macos/` 和 `dmg/`。开发调试可运行 `npm run desktop`。Windows 继续使用 `npm run package` 和原有的便携版、安装版打包工具。

也可在 GitHub Actions 手动运行 [Build Jithub for macOS](.github/workflows/macos.yml)。它会在 Apple Silicon 和 Intel 环境分别测试、打包、检查架构、签名、动态库路径和启动状态，并保留 DMG 和 SHA-256 校验文件。工作流不会创建正式发行版。默认使用临时签名，未做 Apple 公证。

发布时标签使用 `v<版本>`，附件分别命名为 `Jithub-<版本>-macos-arm64.dmg` 和 `Jithub-<版本>-macos-x64.dmg`，并需有 GitHub 提供的 SHA-256。

## 更新 Windows 版 Jithub

**使用 v0.2.3 及以上版本**　在「设置 → Jithub 更新」中点击「检查更新」并下载安装包。校验通过后，可在设置或下载中心点击「安装并重启」。安装完成后会自动打开 Jithub，保留收藏、下载记录和本地文件。

Windows 版优先从 GitHub Releases 检查正式版，GitHub 不可用时会尝试[魔搭社区](https://www.modelscope.cn/studios/Jensen1994/Jithub)。不同渠道的版本可能不同，请以 [GitHub 最新正式版](https://github.com/Jensen-AI-dot/Jithub/releases/latest) 为准。

**使用 v0.2.2 及更早版本或下载失败时**　请从 [GitHub Releases](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.3.5) 下载安装版 EXE，退出 Jithub 后安装。

**便携版用户**　点击「安装并重启」会切换到 Windows x64 安装版，原便携版文件夹会保留。想继续免安装使用，请从 GitHub Releases 下载新版便携 ZIP，完整解压到新文件夹后启动。

## 技术与开源许可

Jithub 使用 **Rust 和 Tauri 2** 构建桌面客户端，界面使用 **React 和 TypeScript**，本地数据使用 **SQLite** 存储。

应用目录来自 [GetFoss](https://github.com/Setups-Works/getfoss) 和 [Scoop](https://scoop.sh/)。Jithub 源码采用 [MIT 许可证](LICENSE)，所展示的第三方软件、图标和截图归各自权利人所有。

每月精选的项目来自 521xueweihan 的 [《HelloGitHub》月刊](https://github.com/521xueweihan/HelloGitHub/tree/master/content)，原文摘录沿用 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh) 许可。部分用途说明根据项目文档另行编写。项目标志与作者或组织头像归各自权利人所有。少量图标来自 [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)，遵循 [MIT 许可](data/fluent-emoji-LICENSE.txt)。可查阅[月刊图标来源](data/monthly-icons.json)，各项目代码的许可请查看对应仓库。
