# Jithub

**像逛应用商店一样逛 GitHub。**

看中一款开源软件，打开发布页却不知道该下载哪个文件？Jithub 把中文介绍、应用截图和适合你电脑的安装包放在同一页。即使不熟悉 GitHub，也能在 Windows、Mac 和安卓手机上找到、了解和下载开源应用。

## 下载 Jithub

[最新正式版](https://github.com/Jensen-AI-dot/Jithub/releases/latest) · [让 Agent 帮你安装](#让-agent-帮你安装) · [命令行安装](#命令行安装) · [如何更新](#如何更新) · [更新日志](CHANGELOG.md)

**桌面版 v0.6.0**　顶部搜索框自动搜索 GitHub 公开仓库，本地结果优先。点击项目可查看独立详情页、翻译 README 和发行说明，匹配到适合本机的安装包后，可直接加入下载中心。

**[Android v0.1.0 Beta 1](https://github.com/Jensen-AI-dot/Jithub/releases/tag/android-v0.1.0-beta.1)**　适用于 Android 8.0 及以上的 ARM64 手机。可离线浏览 826 款应用，按用途搜索并选择下载来源。查看[安卓构建与测试说明](mobile/README.md)。

**Windows x64**　日常使用选安装版，想先试用选便携版。两者都需要 Microsoft Edge WebView2 运行时。

**macOS 13.3 及以上**　打开苹果菜单 →「关于本机」。看到 M 系列芯片就选 Apple Silicon，看到 Intel 处理器就选 Intel。

| 适用平台 | GitHub 直连 | 第三方镜像 | 大小 | 如何选择 |
| --- | --- | --- | ---: | --- |
| Mac · Apple Silicon | [下载 DMG](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-macos-arm64.dmg) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-macos-arm64.dmg) | 12.7 MB | 适用于 M 系列芯片 |
| Mac · Intel | [下载 DMG](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-macos-x64.dmg) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-macos-x64.dmg) | 13.2 MB | 适用于 Intel 处理器 |
| Windows x64 · 安装版 | [下载 EXE](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-windows-x64-Setup.exe) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-windows-x64-Setup.exe) | 14.0 MB | 首次安装或升级已有安装版 |
| Windows x64 · 便携版 | [下载 ZIP](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-windows-x64.zip) | [镜像下载](https://gh-proxy.com/https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0/Jithub-0.6.0-windows-x64.zip) | 16.9 MB | 完整解压到新文件夹，双击 `Jithub.exe` 启动 |
| Android · Beta 1 | [下载 APK](https://github.com/Jensen-AI-dot/Jithub/releases/download/android-v0.1.0-beta.1/Jithub-0.1.0-beta.1-android-arm64.apk) | — | 20.8 MB | Android 8.0 及以上 · ARM64 |

**Mac 首次安装**　打开 DMG，把 Jithub 拖入“应用程序”。本版使用临时签名，未经过 Apple 公证。如果首次启动提示无法验证开发者，请先核对下载来源和 SHA-256。确认可信后，可按 [Apple 的说明](https://support.apple.com/zh-cn/102445) 前往“系统设置 → 隐私与安全性”，选择“仍要打开”。若提示文件损坏或含有恶意软件，请停止安装。

Windows 版未做代码签名。使用第三方镜像 gh-proxy.com 下载时也请对照 [GitHub 发布页](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.6.0) 核对 SHA-256。

### 让 Agent 帮你安装

把下面整段复制给能操作这台电脑的 Codex、Claude Code 等 Agent。确认版本、下载来源和安装位置后，再让它继续。

```text
请帮我安装 Jithub。先检查本机系统、芯片和已有版本。
从 https://api.github.com/repos/Jensen-AI-dot/Jithub/releases/latest 查询最新正式版。
Windows x64 需要 WebView2，选文件名以 windows-x64-Setup.exe 结尾的安装包。
macOS 13.3 及以上，Apple Silicon 选 macos-arm64.dmg，Intel 选 macos-x64.dmg。
如果已安装相同或更高版本，请停止，不要降级。环境不符或附件匹配不唯一也请停止。
先说明版本、下载地址、安装位置和签名情况，等我确认后再下载官方附件。
用该附件的 digest 核对 SHA-256，缺失或不符就停止。
校验通过后，Windows 打开安装向导，Mac 将 Jithub.app 复制到“应用程序”。
遇到系统安全提示或需要替换旧版时先问我，不要绕过保护或删除数据。
最后核实安装版本和位置，告诉我是否还需要手动操作。
```

### 命令行安装

下面的命令从 GitHub 下载 **v0.6.0**，核对 SHA-256 后打开安装向导或 DMG。若已安装更新版本，请保留现有版本。

<details>
<summary><strong>Windows x64 · PowerShell</strong>　打开安装向导</summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $base = 'https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0'
    $name = 'Jithub-0.6.0-windows-x64-Setup.exe'
    $sha = 'ab2a341eb0f412c339316ed99d31d794186065ffeeda80c120a0e3f1fe0a4986'
    $dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid()))
    $file = Join-Path $dir.FullName $name
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$name" -OutFile $file
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $sha) {
        throw 'SHA-256 校验失败，已停止安装。'
    }
    Start-Process -FilePath $file
}
```

如果想免安装，请下载表格中的 ZIP，完整解压后再打开 `Jithub.exe`。

</details>

<details>
<summary><strong>macOS · 终端</strong>　自动识别 Apple Silicon 或 Intel</summary>

```sh
(
    set -e
    base=https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.6.0
    if [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then
        name=Jithub-0.6.0-macos-arm64.dmg
        sha=067e6ff8be1ad0698a3033de596e1eb8813c20c8774327c2b7a4e57cce7f5dfa
    elif [ "$(uname -m)" = x86_64 ]; then
        name=Jithub-0.6.0-macos-x64.dmg
        sha=e7ad808ada809d9c14fca2089c656598b694837a184c2a09f783a37257ab3a08
    else
        echo '无法识别芯片，请在“关于本机”中确认。' >&2
        exit 1
    fi
    dir=$(mktemp -d)
    cd "$dir"
    curl -fL "$base/$name" -o "$name"
    printf '%s  %s\n' "$sha" "$name" | shasum -a 256 -c -
    open "$name"
)
```

打开 DMG 后，把 Jithub 拖入“应用程序”。

</details>

### 如何更新

在「设置 → Jithub 更新」检查新版本。下载并校验后，[Windows 安装版](#更新-windows-版-jithub) 选「安装并重启」，[Mac 版](#更新-mac-版-jithub) 选「打开 DMG 并退出」，再替换“应用程序”中的旧版。

**想继续使用 Windows 便携版？** 下载新版 ZIP，解压到新文件夹即可。点击「安装并重启」会切换为安装版。

## 界面与功能

### 发现值得一试的软件

在 Mac 上想找视频播放器？可以在「发现」里点开 IINA。想把视频设成 Windows 动态壁纸？试试 Lively Wallpaper。还没想好要装什么，可以浏览精选应用、热门排行和近期活跃的项目。

![Jithub 深色首页，展示 Lively Wallpaper、精选应用和热门排行](docs/screenshots/01-Discover.png)

### 按分类浏览应用

Windows 版内置 1,678 个项目，Mac 版内置 1,498 个项目，涵盖效率办公、开发工具、影音播放、系统工具等类别。在 Windows 按 `Ctrl + K`，在 Mac 按 `⌘ K`，就能搜索应用、分类或 GitHub 仓库。

顶部搜索框会即时显示本地结果，输入停顿后自动将关键词发给 GitHub 搜索公开仓库，不调用 AI。相同仓库只显示一次，优先使用本地条目。断网时仍能搜索本地目录。粘贴 GitHub 链接或输入 `作者/仓库名` 后按回车，可直接打开详情页。

热门排行按 GitHub 星标数排序，应用在前台时每 5 分钟尝试刷新一次。遇到想试的软件，点一下爱心，稍后就能在「我的收藏」里找到它。

![Jithub 浅色应用分类页，展示分类筛选、排序和应用列表](docs/screenshots/02-Applications.png)

### 看懂项目，选对安装包

以远程桌面工具 RustDesk 为例，右侧可以阅读中文介绍、查看截图和更新日志。左侧会根据系统和处理器筛选下载文件。需要其他版本时，也可以直接打开项目的全部发行版。

![RustDesk 详情页，左侧为 Windows x64 安装包，右侧为项目说明和截图](docs/screenshots/03-RustDesk.png)

- **下载中心** 显示速度和预计剩余时间，支持暂停、继续、取消、重试和定位文件。项目提供校验值时，Jithub 会在下载后核对文件。v0.2.3 起，已完成、失败和已取消的任务都能单独「删除记录」，磁盘上的文件会保留。
- **软件库** 支持搜索已识别的本机应用、检查版本、勾选并确认更新、忽略指定版本和查看操作历史。部分应用支持在 Windows 使用 WinGet、在 Mac 使用 Homebrew Cask 安装或更新。
- **本地记录** 收藏和下载历史保存在本机用户目录。

### 换电脑时带上装机清单

在「我的收藏」里新建“办公”“剪辑”等清单，从收藏或应用目录添加项目。导出 JSON 后，在另一台电脑选择「导入清单」。确认前可以查看重复项、目录外项目和目标平台支持情况。导入不会替你下载安装软件，也不会覆盖已有清单。

### 让 AI 助手找软件、读项目

输入关键词点击「搜索 GitHub」，可直接在应用内查看公开仓库。也能选择「查找本地目录」离线搜索。还可以在项目详情查看 README 解读和更新摘要。

在「模型设置」中可选本机 Ollama 或在线服务。点击「联网搜索并推荐」后，助手可将中文需求提炼成搜索词，向 GitHub 搜索公开仓库，再让模型从前 8 个候选中推荐最多 3 个。需求和候选简介会提交给所选模型，最多调用两次。服务商可能按用量收费，Windows 版由每位用户自行输入密钥并保存，当前配置保存在该用户的 Windows 凭据管理器中。选择「不使用模型」并保存可清除配置和密钥。macOS 版的设置仅本次启动有效。

## 开源替代与更多功能

在「开源替代」中搜索 Notion、迅雷、WPS 等名称，或按笔记、下载、录屏等场景浏览。每款应用都列出适合的用途、上手难度、中文支持和迁移限制。首批覆盖 13 个场景，按当前系统目录显示候选。

- **macOS 客户端**　Windows 和 Mac 共用界面、搜索、收藏、月刊、翻译和下载队列。在 Mac 上按 `⌘ K` 搜索。详情页按处理器筛选 DMG、PKG 和标明 Mac 平台的 ZIP，优先显示原生版本，其次是通用版本。文件名未标明架构时，请核对作者说明。点击「显示文件」可在访达中定位。
- **Mac 软件库**　按应用名称匹配 `/Applications` 和 `~/Applications` 下的应用，读取版本号。安装了默认路径的 Homebrew 后，IINA、Maccy、Stats、MonitorControl 和 UTM 可在确认后通过 Homebrew Cask 安装。由 Homebrew 管理的应用可通过它升级。

- **README 中文翻译**　在应用详情的「项目介绍」中，优先显示作者提供的中文说明。外文 README 可点「翻译成中文」，无需密钥。只有主动翻译时，Jithub 才会将待翻译的正文分批发送给哔哩哔哩的 [Index-Translate-35B-A3B](https://github.com/bilibili/Index-Translate)。图片、代码示例和排版保留原样。译文缓存在本机，可随时切回原文。长文暂停或中断后可继续翻译，原文更新后需重新翻译。

- **HelloGitHub 每月精选**　在「发现」预览最新一期，进入「每月精选」按期号或分类浏览，也可以搜索仓库名和中文简介。内置第 105 至 128 期共 24 期，969 个项目的简介都能离线查看。图标按需从项目仓库获取，找不到时显示首字母。应用在前台时每天检查更新，也可手动刷新。新刊会自动追加，图标和简介缓存在本机，已收录的往期会保留。点击项目或「阅读原文」可在应用内查看详情或月刊正文。内置月刊中另外 914 个项目现已加入应用目录，可按名称、用途和分类查找。只有找到匹配当前系统和处理器的正式版安装包后，才会提供对应下载入口。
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

**使用 v0.2.2 及更早版本或下载失败时**　请从 [GitHub Releases](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.6.0) 下载安装版 EXE，退出 Jithub 后安装。

**便携版用户**　点击「安装并重启」会切换到 Windows x64 安装版，原便携版文件夹会保留。想继续免安装使用，请从 GitHub Releases 下载新版便携 ZIP，完整解压到新文件夹后启动。

## 技术与开源许可

Jithub 使用 **Rust 和 Tauri 2** 构建桌面客户端，界面使用 **React 和 TypeScript**，本地数据使用 **SQLite** 存储。

桌面目录整合了 [GetFoss](https://github.com/Setups-Works/getfoss)、[Scoop](https://scoop.sh/) 和 GitHub 项目。安卓目录来自 GitHub、[F-Droid](https://f-droid.org/) 和 [IzzyOnDroid](https://apt.izzysoft.de/fdroid/)。Jithub 源码采用 [MIT 许可证](LICENSE)，所展示的第三方软件、图标和截图归各自权利人所有。

每月精选的项目来自 521xueweihan 的 [《HelloGitHub》月刊](https://github.com/521xueweihan/HelloGitHub/tree/master/content)，原文摘录沿用 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh) 许可。部分用途说明根据项目文档另行编写。项目标志与作者或组织头像归各自权利人所有。少量图标来自 [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)，遵循 [MIT 许可](data/fluent-emoji-LICENSE.txt)。可查阅[月刊图标来源](data/monthly-icons.json)，各项目代码的许可请查看对应仓库。
