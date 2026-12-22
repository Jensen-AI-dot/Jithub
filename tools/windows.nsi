Unicode true
RequestExecutionLevel user
ManifestDPIAware true
ManifestSupportedOS all
SetCompressor /SOLID lzma
SetCompressorDictSize 32
SetDatablockOptimize on
CRCCheck force
!include "MUI2.nsh"
!include "x64.nsh"
!include "WordFunc.nsh"
!include "FileFunc.nsh"

Var UpdatePid
Var NewExe
Var Updating

!define APPREG "Software\Microsoft\Windows\CurrentVersion\Uninstall\app.jithub.desktop"
!define WEBVIEW "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
Name "Jithub"
Caption "安装 Jithub ${VERSION}"
UninstallCaption "卸载 Jithub"
OutFile "${OUTPUT}"
!ifdef THUMBPRINT
  !uninstfinalize 'powershell.exe -NoProfile -NonInteractive -File "${SIGN_SCRIPT}" -Thumbprint "${THUMBPRINT}" -Path "${PAYLOAD}\Uninstall.exe" -NsisSource "%1"' = 0
!endif
InstallDir "$LOCALAPPDATA\Programs\Jithub"
InstallDirRegKey HKCU "${APPREG}" "InstallLocation"
BrandingText "Jithub ${VERSION}   ·   Windows x64"
SetFont "Microsoft YaHei UI" 9
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "Jithub"
VIAddVersionKey /LANG=2052 "FileDescription" "Jithub 安装程序 (Windows x64)"
VIAddVersionKey /LANG=2052 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "Jithub · MIT License"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${ART}"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${ART}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装 Jithub ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "浏览 GitHub 开源软件，查看项目介绍和热门排行，管理下载进度。$\r$\n$\r$\nJithub 将安装到当前用户的账户。你可以选择安装位置和是否创建桌面快捷方式。$\r$\n$\r$\n如果已打开 Jithub，请先退出再继续。"
!insertmacro MUI_PAGE_WELCOME
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_COMPONENTSPAGE_TEXT_TOP "从「开始」菜单可以打开 Jithub。你也可以在桌面创建快捷方式。"
!insertmacro MUI_PAGE_COMPONENTS
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE ValidateFolder
!define MUI_DIRECTORYPAGE_TEXT_TOP "请选择一个空文件夹。重新安装时，请使用原来的安装位置。"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Jithub 已安装"
!define MUI_FINISHPAGE_TEXT "从「开始」菜单即可打开 Jithub。以后可在 Windows 设置的「应用」中卸载。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Jithub.exe"
!define MUI_FINISHPAGE_RUN_TEXT "打开 Jithub"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "将移除 Jithub 程序和安装时创建的快捷方式。收藏、下载记录和已下载的文件都会保留。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Jithub 已卸载"
!define MUI_FINISHPAGE_TEXT "收藏、下载记录和已下载的文件已保留。"
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro StopWithMessage message
  MessageBox MB_OK|MB_ICONEXCLAMATION "${message}" /SD IDOK
  SetErrorLevel 2
  Abort
!macroend

Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    !insertmacro StopWithMessage "请在 64 位 Windows 上安装 Jithub。"
  ${EndIf}
  ; Microsoft documents the machine-wide WebView2 key in the 32-bit view.
  SetRegView 32
  ReadRegStr $0 HKLM "${WEBVIEW}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "${WEBVIEW}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONINFORMATION "Jithub 需要 Microsoft Edge WebView2 运行时。是否打开微软官方下载页？安装运行时后，请重新打开安装程序。" /SD IDNO IDNO +2
    ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/#download-section"
    SetErrorLevel 3
    Abort
  ${EndIf}
  SetRegView 64
  ReadRegStr $0 HKCU "${APPREG}" "DisplayVersion"
  ${If} $0 != ""
    ${VersionCompare} "$0" "${VERSION}" $1
    ${If} $1 == 1
      !insertmacro StopWithMessage "已安装更新版本的 Jithub，请保留当前版本。"
    ${EndIf}
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/JITHUBUPDATE=" $UpdatePid
  ${If} ${Errors}
    StrCpy $UpdatePid ""
    ClearErrors
    Return
  ${EndIf}
  IntFmt $0 "%u" $UpdatePid
  ${If} $0 S!= $UpdatePid
  ${OrIf} $0 == 0
  ${OrIfNot} ${Silent}
    !insertmacro StopWithMessage "更新参数无效，请从 Jithub 重新安装更新。"
  ${EndIf}
  ReadRegStr $0 HKCU "${APPREG}" "InstallLocation"
  ${If} $0 != ""
    StrCpy $INSTDIR $0
  ${Else}
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Jithub"
  ${EndIf}
FunctionEnd

; Pin the old process before notifying it. Never force-close an application.
Function WaitForJithub
  StrCpy $0 $UpdatePid
  System::Call 'kernel32::OpenProcess(i 0x100000, i 0, i r0) p.r1'
  ${If} $1 == 0
    !insertmacro StopWithMessage "无法连接正在运行的 Jithub。"
  ${EndIf}
  System::Call 'kernel32::OpenEventW(i 2, i 0, w "Local\JithubUpdateReady-$UpdatePid") p.r2'
  StrCpy $3 0
  ${If} $2 != 0
    System::Call 'kernel32::SetEvent(p r2) i.r3'
    System::Call 'kernel32::CloseHandle(p r2)'
  ${EndIf}
  ${If} $3 == 0
    System::Call 'kernel32::CloseHandle(p r1)'
    !insertmacro StopWithMessage "未收到 Jithub 的更新请求。"
  ${EndIf}
  System::Call 'kernel32::WaitForSingleObject(p r1, i 30000) i.r3'
  System::Call 'kernel32::CloseHandle(p r1)'
  ${If} $3 != 0
    !insertmacro StopWithMessage "Jithub 尚未退出，请重试。"
  ${EndIf}
  StrCpy $Updating 1
FunctionEnd

Function .onInstFailed
  ${If} $UpdatePid != ""
  ${AndIf} $NewExe != ""
    Delete "$NewExe"
  ${EndIf}
  ${If} $Updating == 1
    MessageBox MB_OK|MB_ICONEXCLAMATION "Jithub 更新未完成。请检查磁盘空间和安装目录后，手动运行已下载的安装程序。"
  ${EndIf}
FunctionEnd

Function ValidateFolder
  ReadRegStr $0 HKCU "${APPREG}" "InstallLocation"
  ${If} $0 != ""
    ${If} $0 != $INSTDIR
      !insertmacro StopWithMessage "Jithub 已安装在 $0。请使用原安装位置，或先卸载再更换目录。"
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\Uninstall.exe"
      Return
    ${EndIf}
  ${EndIf}
  FindFirst $0 $1 "$INSTDIR\*"
  ${DoWhile} $1 != ""
    ${If} $1 != "."
    ${AndIf} $1 != ".."
      FindClose $0
      !insertmacro StopWithMessage "此文件夹已有其他文件。请为 Jithub 选择一个空文件夹。"
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
  ClearErrors
FunctionEnd

!macro CheckClosed
  ${If} ${FileExists} "$INSTDIR\Jithub.exe"
    ClearErrors
    FileOpen $0 "$INSTDIR\Jithub.exe" a
    ${If} ${Errors}
      !insertmacro StopWithMessage "无法更改 Jithub 程序文件。请退出 Jithub，并确认安装目录可写后重试。"
    ${EndIf}
    FileClose $0
  ${EndIf}
!macroend

Section "Jithub 和开始菜单快捷方式" Main
  SectionIn RO
  Call ValidateFolder
  SetErrorLevel 0
  SetOutPath "$INSTDIR"
  ${If} $UpdatePid != ""
    ; Fully extract the new executable before asking the old one to exit.
    ClearErrors
    GetTempFileName $NewExe "$INSTDIR"
    ${If} ${Errors}
      !insertmacro StopWithMessage "无法在安装目录中写入更新文件。"
    ${EndIf}
  ${Else}
    !insertmacro CheckClosed
    StrCpy $NewExe "$INSTDIR\Jithub.exe"
  ${EndIf}
  File "/oname=$NewExe" "${PAYLOAD}\Jithub.exe"
  ${If} $UpdatePid != ""
    Call WaitForJithub
    !insertmacro CheckClosed
    System::Call 'kernel32::MoveFileExW(w "$NewExe", w "$INSTDIR\Jithub.exe", i 9) i.r0'
    ${If} $0 == 0
      !insertmacro StopWithMessage "无法替换 Jithub 程序文件。"
    ${EndIf}
    StrCpy $NewExe ""
  ${EndIf}
  File "${PAYLOAD}\WebView2Loader.dll"
  File "${PAYLOAD}\LICENSE"
  File "${PAYLOAD}\THIRD-PARTY-NOTICES.txt"
  File "${PAYLOAD}\使用说明.txt"
  ClearErrors
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${APPREG}" "DisplayName" "Jithub"
  WriteRegStr HKCU "${APPREG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${APPREG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPREG}" "DisplayIcon" '$\"$INSTDIR\Jithub.exe$\",0'
  WriteRegStr HKCU "${APPREG}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegStr HKCU "${APPREG}" "QuietUninstallString" '$\"$INSTDIR\Uninstall.exe$\" /S'
  WriteRegDWORD HKCU "${APPREG}" "NoModify" 1
  WriteRegDWORD HKCU "${APPREG}" "NoRepair" 1
  SectionGetSize ${Main} $0
  WriteRegDWORD HKCU "${APPREG}" "EstimatedSize" $0
  ${If} ${Errors}
    !insertmacro StopWithMessage "未能注册卸载程序。请检查当前用户是否可以写入此位置。"
  ${EndIf}
  ${IfNot} ${FileExists} "$SMPROGRAMS\Jithub.lnk"
    CreateShortcut "$SMPROGRAMS\Jithub.lnk" "$INSTDIR\Jithub.exe"
    ${IfNot} ${Errors}
      WriteRegDWORD HKCU "${APPREG}" "StartShortcut" 1
    ${EndIf}
  ${EndIf}
SectionEnd

Section "创建桌面快捷方式"
  ${If} $UpdatePid == ""
  ${AndIfNot} ${FileExists} "$DESKTOP\Jithub.lnk"
    ClearErrors
    CreateShortcut "$DESKTOP\Jithub.lnk" "$INSTDIR\Jithub.exe"
    ${IfNot} ${Errors}
      WriteRegDWORD HKCU "${APPREG}" "DesktopShortcut" 1
    ${EndIf}
  ${EndIf}
SectionEnd

Function .onInstSuccess
  ${If} $Updating == 1
    ClearErrors
    Exec '"$INSTDIR\Jithub.exe"'
    ${If} ${Errors}
      MessageBox MB_OK|MB_ICONINFORMATION "更新已完成，请从开始菜单打开 Jithub。"
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  ReadRegStr $0 HKCU "${APPREG}" "InstallLocation"
  ${If} $0 != $INSTDIR
    !insertmacro StopWithMessage "请从 Windows 设置的「应用」中卸载已注册的 Jithub。"
  ${EndIf}
FunctionEnd

Section "Uninstall"
  !insertmacro CheckClosed
  ClearErrors
  Delete "$INSTDIR\Jithub.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.txt"
  Delete "$INSTDIR\使用说明.txt"
  ${If} ${Errors}
    !insertmacro StopWithMessage "部分程序文件仍被占用。请关闭 Jithub 后重试。"
  ${EndIf}
  ReadRegDWORD $0 HKCU "${APPREG}" "DesktopShortcut"
  ${If} $0 == 1
    Delete "$DESKTOP\Jithub.lnk"
  ${EndIf}
  ReadRegDWORD $0 HKCU "${APPREG}" "StartShortcut"
  ${If} $0 == 1
    Delete "$SMPROGRAMS\Jithub.lnk"
  ${EndIf}
  DeleteRegKey HKCU "${APPREG}"
  Delete "$INSTDIR\Uninstall.exe"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
SectionEnd
