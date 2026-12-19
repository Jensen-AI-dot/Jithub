# Jithub

**像逛应用商店一样逛 GitHub。**

看中一款开源软件，打开发布页却不知道该下载哪个文件？Jithub 把中文介绍、应用截图和适合你电脑的安装包放在同一页。即使不熟悉 GitHub，也能在 Windows 桌面上找到、了解和下载开源应用。

## 下载 Jithub

[查看最新正式版](https://github.com/Jensen-AI-dot/Jithub/releases/latest) · [查看更新日志](CHANGELOG.md)

**v0.2.3 安装包已同步至 GitHub 和魔搭社区。** 使用 v0.2.1 或 v0.2.2 的用户可以在应用内下载更新。想继续免安装使用，请选择便携版 ZIP。

**[v0.2.3 发布说明与 SHA-256 校验值](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.3)** · Windows x64 · 需要 Microsoft Edge WebView2 运行时

| 版本 | 大小 | 使用方式 |
| --- | ---: | --- |
| [下载安装版（推荐）](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.2.3/Jithub-0.2.3-windows-x64-Setup.exe) | 8.3 MB | 下载后运行安装程序，适合日常使用。 |
| [下载便携版 ZIP](https://github.com/Jensen-AI-dot/Jithub/releases/download/v0.2.3/Jithub-0.2.3-windows-x64.zip) | 10.3 MB | 完整解压到新文件夹，保留同目录的 `WebView2Loader.dll`，双击 `Jithub.exe`。 |

当前版本尚未进行代码签名。下载后可对照发布页核对文件的 SHA-256。

## 界面与功能

### 发现值得一试的软件

想把视频设成动态壁纸？在「发现」里点开 Lively Wallpaper，就能了解它的用法。还没想好要装什么，可以浏览精选应用、热门排行和近期活跃的项目。

![Jithub 深色首页，展示 Lively Wallpaper、精选应用和热门排行](docs/screenshots/01-Discover.png)

### 按分类浏览 404 款 Windows 应用

Jithub 内置了 404 款应用，涵盖效率办公、开发工具、影音播放、系统工具等类别。想在手机和电脑之间传文件，可以在「网络传输」里找到 LocalSend。知道软件名时，按 `Ctrl + K` 直接搜索应用、分类或 GitHub 仓库。

热门排行按 GitHub 星标数排序，应用在前台时每 5 分钟尝试刷新一次。遇到想试的软件，点一下爱心，稍后就能在「我的收藏」里找到它。

![Jithub 浅色应用分类页，展示分类筛选、排序和应用列表](docs/screenshots/02-Applications.png)

### 看懂项目，选对安装包

以远程桌面工具 RustDesk 为例，右侧可以阅读中文介绍、查看截图和更新日志。左侧会根据电脑架构筛选可用的 Windows 文件。需要其他版本时，也可以直接打开项目的全部发行版。

![RustDesk 详情页，左侧为 Windows x64 安装包，右侧为项目说明和截图](docs/screenshots/03-RustDesk.png)

- **下载中心** 支持查看进度、取消任务、重试和定位文件。项目提供校验值时，Jithub 会在下载后核对文件。v0.2.3 起，已完成、失败和已取消的任务都能单独「删除记录」，磁盘上的文件会保留。
- **软件库** 帮你查看已识别的本机应用。部分应用可以通过 WinGet 安装或更新。
- **本地记录** 收藏和下载历史保存在本机用户目录。

## 更新 Jithub

**从 v0.2.1 或 v0.2.2 升级**　在「设置 → Jithub 更新」中点击「检查更新」，从魔搭社区下载安装包。校验通过后点击「显示文件」，退出 Jithub，再运行安装程序并选择原安装位置。

**使用 v0.2.0 或下载失败时**　请从 [GitHub Releases](https://github.com/Jensen-AI-dot/Jithub/releases/tag/v0.2.3) 下载 v0.2.3，退出 Jithub 后安装。想继续免安装使用，请下载便携版 ZIP。

**从 v0.2.3 开始**　启动时优先从 GitHub Releases 检查正式版，也可在「设置 → Jithub 更新」中手动检查。GitHub 不可用时会尝试[魔搭社区](https://www.modelscope.cn/studios/Jensen1994/Jithub)。如果下载中断，备用来源必须提供大小和 SHA-256 都一致的安装包。

下次有新版本时，在设置中下载更新。校验通过后，可在设置或下载中心点击「安装并重启」。Jithub 会再次核对文件，等安装程序准备好再退出，安装完成后自动打开。只重启 Jithub，收藏、下载记录和本地文件都会保留。第三方软件的下载记录不会出现此按钮。

**便携版用户**　点击「安装并重启」会切换到 Windows x64 安装版，原便携版文件夹会保留。想继续免安装使用，请从 GitHub Releases 下载新版便携 ZIP，完整解压到新文件夹后启动。

## 技术与开源许可

Jithub 使用 **Rust 和 Tauri 2** 构建桌面客户端，界面使用 **React 和 TypeScript**，本地数据使用 **SQLite** 存储。

应用目录来自 [GetFoss](https://github.com/Setups-Works/getfoss) 和 [Scoop](https://scoop.sh/)。Jithub 源码采用 [MIT 许可证](LICENSE)，所展示的第三方软件、图标和截图归各自权利人所有。
