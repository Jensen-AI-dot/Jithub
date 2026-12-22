# Jithub 桌面版签名与公证

所有正式构建都从审查过的源码和锁文件开始。Windows 只在本机打包。macOS 只上传工作流产物。这两条流程都不会发布 Release、移动标签或替换线上文件。

## Windows x64

使用 Windows SDK 的 [SignTool](https://learn.microsoft.com/zh-cn/windows/win32/seccrypto/signtool)、NSIS 3.13、Python 3.11 以上版本及 Pillow。将工具加入当前进程的 PATH，并准备好项目依赖和 Cargo 离线缓存。

使用公开受信任的 Authenticode 代码签名证书。硬件令牌或云签名客户端必须把证书映射到当前用户的个人证书库，并允许 SignTool 通过指纹调用私钥。只在供应商的本机界面确认签名。不要在脚本、仓库或聊天中填写 PIN、私钥或动态码。

在仓库根目录运行。先确认要使用的发布者，再输入其证书指纹。指纹用于选证，文件摘要及 RFC 3161 时间戳都用 SHA-256。

```powershell
Get-Command signtool.exe, makensis.exe
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
    Select-Object Subject, Thumbprint, HasPrivateKey, NotAfter
$thumb = Read-Host '输入已核对的证书指纹'
$notes = Read-Host '本版更新说明'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$out = Join-Path $PWD "release\signed-$version-windows-x64"
npm run package -- --target x86_64-pc-windows-gnu
if ($LASTEXITCODE) { throw 'Build failed' }
python -B tools/installer.py --sign-thumbprint $thumb --notes $notes --out $out
if ($LASTEXITCODE) { throw 'Packaging failed' }
Get-Content -LiteralPath "$out\SHA256SUMS.txt"
```

若已有核验过的同版本编译产物，可跳过编译，在打包命令中加 `--bin-dir` 指向包含 `Jithub.exe` 和 `WebView2Loader.dll` 的目录。每次使用全新输出目录。省略 `--sign-thumbprint` 会保留原有未签名打包行为。

- 脚本验证微软 DLL，签名暂存的主程序，生成便携 ZIP，并从 ZIP 重新提取和验签两份二进制文件。ZIP 本身使用 SHA-256 校验。
- [NSIS 的卸载器回调](https://nsis.sourceforge.io/Docs/Chapter5.html#uninstfinalize)在嵌入前签验卸载器，编译后签验 Setup。每次 SignTool 验证均要求 `/pa /all /tw /v` 返回 0，并检查签名者和时间戳。保留签名日志，核对证书链指向公开受信任的根。
- 最后对 ZIP 和 Setup 生成清单。交付前将最终文件复制到干净的 Windows 环境，重新解压验签并比对清单。无需在正在使用的电脑上安装或卸载。

## macOS 双架构

1. 由有效 Apple Developer Program 团队的账户持有人创建 [Developer ID Application 证书](https://developer.apple.com/cn/help/account/certificates/create-developer-id-certificates/)。从持有私钥的钥匙串导出带密码的 .p12。准备具备公证权限的 [App Store Connect 团队 API 密钥](https://developer.apple.com/cn/help/app-store-connect/get-started/app-store-connect-api/)。团队密钥权限可能覆盖全部 App，请按最小权限配置。
2. 在仓库 Settings → Environments 中配置 [受保护的环境](https://docs.github.com/zh/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) `macos-signing`，限制仅允许 `main` 分支使用。检查待运行提交及工作流，再由持有人通过安全界面设置下列环境项。Base64 内容与私钥一样敏感，禁止提交或打印。

| 位置 | 名称 | 内容 |
| --- | --- | --- |
| Variable | `APPLE_TEAM_ID` | Apple 开发团队 ID |
| Secret | `APPLE_CERTIFICATE_BASE64` | 含签名私钥的加密 .p12 的单行 Base64 |
| Secret | `APPLE_CERTIFICATE_PASSWORD` | .p12 导出口令 |
| Secret | `APPLE_API_KEY_BASE64` | 团队 API 密钥 .p8 的单行 Base64 |
| Secret | `APPLE_API_KEY_ID` | 密钥 ID |
| Secret | `APPLE_API_ISSUER_ID` | Issuer ID |

3. 在包含本流程的 `main` 上手动运行 **Build Jithub for macOS**，勾选 **Sign and notarize both architectures with Developer ID**。默认不勾选，只做临时签名构建。选择公证后，`-input` 是中间产物，仅用于下一步签名。
4. 两个架构分别在全新的 macOS 运行器上校验构建输入，使用临时钥匙串签名 App 和 DMG。按 [Apple 打包指引](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution)只提交最外层 DMG。检查每个任务的提交 ID、`Accepted`、公证日志与时间戳。脚本把票据装订到 DMG，重新挂载并检查实际 App，另对可写副本装订和验证内层票据。该副本仅用于验证。
5. 只取 `Jithub-macos-arm64-notarized` 和 `Jithub-macos-x64-notarized`。两者都应包含 DMG、`.notary.json` 和 `.sha256`。检查日志中 DMG 和 App 的 Gatekeeper 来源均为 `Notarized Developer ID`，在解压目录运行 `shasum -a 256 -c *.dmg.sha256`。若公证失败，凭提交 ID 在授权环境查询 [notarytool 日志](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)，不要分发中间文件。
