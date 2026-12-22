# Jithub Android 0.1.0 Beta 1

面向 Android 8.0 及以上版本的 ARM64 手机。界面用 React 和 TypeScript 编写，由 Tauri 2 加载。Rust 将应用请求转交给 Kotlin 插件。移动工程共用仓库根目录的前端依赖和 TypeScript 配置，桌面工程无需修改。

## 构建

使用 Node.js 24、Rust 稳定版、JDK 21、Android SDK 37 和 NDK 28.2.13676358。配置 JAVA_HOME、ANDROID_HOME 和 NDK_HOME，准备 Android 构建工具与平台工具。首次运行需要联网拉取依赖。在包含 package-lock.json 的根目录运行以下命令。

```sh
npm ci
cd mobile
npm test
npm run build
rustup target add aarch64-linux-android
npm run tauri -- android init --ci --skip-targets-install
npm run tauri -- icon src-tauri/icons/icon.png --output src-tauri/icons
npm run apk
```

后续在 mobile 下运行 `npm run apk` 即可。产物在 `src-tauri/gen/android/app/build/outputs/apk/universal/debug/`。目录名称中的 universal 来自 Gradle，实际只构建 arm64-v8a。构建脚本会将 android 下的活动、插件和权限写入生成工程，并同步本地目录。请在 android 下维护源码，避免直接改动生成文件。

`npm run dev` 仅查看浏览器界面，浏览器中的「获取」会打开原始 APK 链接。设备存储、下载校验和系统安装需要在安卓版测试。模拟器可安装 x86_64 Rust 目标，运行 `node android/prepare.mjs` 后用 `npm run tauri -- android build --ci --apk -t x86_64 --debug` 构建测试包。目录中的第三方安装包仍面向 ARM64 手机。

## 目录与数据

- src/catalog.json 内置应用条目、包名、下载地址及 SHA-256。catalog.txt 是精选清单。离线浏览和构建无需重新生成目录。
- 如需刷新快照，在 mobile 下运行 `node catalog.mjs <输入目录>`。该目录需要 F-Droid 和 IzzyOnDroid 的 index-v2.json，分别命名为 fd.json 和 izzy.json。另需 GitHub 最新发布 API 的响应，按精选清单中有仓库名的条目 ID 命名为 JSON 文件，localsend 使用 local.json。先核实索引和来源再替换内置数据。生成后运行测试。
- LocalSend、Readest 和 RustDesk 可在启动时按天或手动查询 GitHub 发布版本。其他来源随内置目录更新。应用图标和截图来自对应项目的 F-Droid 元数据，Readest 图标来自 Jithub 桌面资源。商标、图标和截图权利归各自项目所有，原项目和协议见目录条目。公开分发前需逐项核对授权。
- 查找助手使用本地关键词、拼音与用途匹配，解读使用预写说明。收藏、历史和偏好保存在本机 WebView 存储中。下载任务、同步结果使用应用私有 SQLite 数据库。
- 下载使用 HTTPS。F-Droid 主站连接失败时尝试官方索引中的 Kumi 镜像。下载后和安装前都验证包名及 SHA-256。校验表示文件与记录一致，不能证明第三方软件安全。安装仍由 Android 系统确认。请保留来源一致性，应用签名不一致时系统会阻止覆盖安装。
- 下载在应用进程中执行。进程退出后可从下载管理手动继续，服务器不支持断点续传时从头下载。已安装识别受系统包可见性限制，主要覆盖精选目录。排行榜为编辑推荐。
## Beta 安装与签名

GitHub 上的 Beta APK 使用独立发布证书。本地运行 `npm run apk` 使用调试证书，两者不能覆盖安装。卸载会清除本机收藏、偏好和应用私有数据。

`npm run apk:release` 会在 `src-tauri/gen/android/app/build/outputs/apk/universal/release/` 生成 ARM64 发布包。使用 Android SDK 的 zipalign 检查对齐，再用 apksigner 签名和验证。发布密钥和口令不随源码分发。后续覆盖升级需要沿用原发布密钥并提高 versionCode。
