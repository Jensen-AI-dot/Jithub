use crate::store::Result;
use std::collections::BTreeMap;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

// Never execute package commands supplied by a repository or by the webview.
pub const PACKAGES: &[(&str, &str)] = &[
    ("microsoft/PowerToys", "Microsoft.PowerToys"),
    ("microsoft/terminal", "Microsoft.WindowsTerminal"),
    ("PowerShell/PowerShell", "Microsoft.PowerShell"),
    ("Genymobile/scrcpy", "Genymobile.scrcpy"),
    ("pbatard/rufus", "Rufus.Rufus"),
    ("Flow-Launcher/Flow.Launcher", "Flow-Launcher.Flow-Launcher"),
    ("Devolutions/UniGetUI", "Devolutions.UniGetUI"),
    ("WinMerge/winmerge", "WinMerge.WinMerge"),
    ("FreeCAD/FreeCAD", "FreeCAD.FreeCAD"),
    ("AutoHotkey/AutoHotkey", "AutoHotkey.AutoHotkey"),
    ("ramensoftware/windhawk", "RamenSoftware.Windhawk"),
    ("xanderfrangos/twinkle-tray", "xanderfrangos.twinkletray"),
    ("dail8859/NotepadNext", "dail8859.NotepadNext"),
    ("PrismLauncher/PrismLauncher", "PrismLauncher.PrismLauncher"),
    ("electerm/electerm", "electerm.electerm"),
    ("amir1376/ab-download-manager", "amir1376.ABDownloadManager"),
    ("eythaann/Seelen-UI", "Seelen.SeelenUI"),
    ("brave/brave-browser", "Brave.Brave"),
    ("alacritty/alacritty", "Alacritty.Alacritty"),
    ("gitify-app/gitify", "Gitify.Gitify"),
    ("mg-chao/snow-shot", "mg-chao.snow-shot"),
    ("PBH-BTN/PeerBanHelper", "PBH-BTN.PeerBanHelper"),
];

pub fn architecture() -> &'static str {
    match std::env::var("PROCESSOR_ARCHITEW6432")
        .or_else(|_| std::env::var("PROCESSOR_ARCHITECTURE"))
        .unwrap_or_default()
        .to_uppercase()
        .as_str()
    {
        "ARM64" => "ARM64",
        "X86" => "x86",
        _ => {
            if cfg!(target_arch = "aarch64") {
                "ARM64"
            } else {
                "x64"
            }
        }
    }
}
fn winget() -> Option<PathBuf> {
    let path =
        PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Microsoft/WindowsApps/winget.exe");
    path.symlink_metadata().ok().map(|_| path)
}

pub fn packages() -> BTreeMap<&'static str, &'static str> {
    if winget().is_some() {
        PACKAGES.iter().copied().collect()
    } else {
        BTreeMap::new()
    }
}

pub fn uninstall_entry(_: &str) -> Result<()> {
    Command::new("explorer.exe")
        .arg("ms-settings:appsfeatures")
        .spawn()
        .map(|_| ())
        .map_err(|_| "无法打开系统设置，请前往设置中的“已安装的应用”".into())
}

pub fn managed(repo: &str) -> bool {
    PACKAGES.iter().any(|p| p.0 == repo) && winget().is_some()
}

fn install_args(repo: &str, upgrade: bool) -> Result<[&'static str; 8]> {
    let id = PACKAGES
        .iter()
        .find(|p| p.0 == repo)
        .ok_or("此应用暂不支持 WinGet")?
        .1;
    Ok([
        if upgrade { "upgrade" } else { "install" },
        "--id",
        id,
        "--exact",
        "--source",
        "winget",
        "--interactive",
        "--disable-interactivity",
    ])
}

pub fn install(repo: &str, upgrade: bool) -> Result<()> {
    let args = install_args(repo, upgrade)?;
    let mut cmd = Command::new(winget().ok_or("找不到 WinGet，请先更新 Windows 应用安装程序")?);
    cmd.args(args);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let output = cmd
        .output()
        .map_err(|_| "无法启动 WinGet，请检查应用安装程序")?;
    if output.status.success() {
        Ok(())
    } else {
        let code = output.status.code().unwrap_or_default() as u32;
        let text = String::from_utf8_lossy(&output.stdout);
        let detail = text
            .lines()
            .rev()
            .find(|s| s.trim().chars().count() > 5 && s.len() <= 240)
            .unwrap_or("")
            .trim();
        Err(format!("WinGet 未完成操作（{code:#X}）。{detail}"))
    }
}

#[cfg(not(windows))]
pub(crate) fn launch_update(_: &Path) -> Result<()> {
    Err("仅支持在 Windows 上安装更新".into())
}

// Let Windows handle the normal security prompt. Do not close Jithub until the
// installer has checked its destination and opened a handle to this process.
#[cfg(windows)]
pub(crate) fn launch_update(path: &Path) -> Result<()> {
    use std::os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    };
    use windows_sys::Win32::{
        Foundation::{
            GetLastError, ERROR_ALREADY_EXISTS, ERROR_CANCELLED, WAIT_OBJECT_0, WAIT_TIMEOUT,
        },
        System::{
            Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
            Threading::{CreateEventW, WaitForMultipleObjects},
        },
        UI::{
            Shell::{
                ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    };
    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            // Created only after successful CoInitializeEx on this thread.
            unsafe { CoUninitialize() };
        }
    }
    const ERROR: &str = "无法启动安装程序，请重试或手动安装";
    let pid = std::process::id();
    let name: Vec<_> = format!("Local\\JithubUpdateReady-{pid}\0")
        .encode_utf16()
        .collect();
    let args: Vec<_> = format!("/S /JITHUBUPDATE={pid}\0").encode_utf16().collect();
    let file: Vec<_> = path.as_os_str().encode_wide().chain([0]).collect();
    // All strings are NUL-terminated and live through ShellExecuteExW. The two
    // successful calls transfer ownership of real kernel handles to us.
    unsafe {
        if CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) < 0 {
            return Err(ERROR.into());
        }
        let _apartment = Apartment;
        let event = CreateEventW(std::ptr::null(), 1, 0, name.as_ptr());
        let existed = GetLastError() == ERROR_ALREADY_EXISTS;
        if event.is_null() {
            return Err(ERROR.into());
        }
        let ready = OwnedHandle::from_raw_handle(event);
        if existed {
            return Err("已有安装程序在等待，请稍后重试".into());
        }
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
            lpFile: file.as_ptr(),
            lpParameters: args.as_ptr(),
            nShow: SW_SHOWNORMAL,
            ..Default::default()
        };
        if ShellExecuteExW(&mut info) == 0 {
            return Err(if GetLastError() == ERROR_CANCELLED {
                "已取消安装"
            } else {
                ERROR
            }
            .into());
        }
        if info.hProcess.is_null() {
            return Err(ERROR.into());
        }
        let child = OwnedHandle::from_raw_handle(info.hProcess);
        let handles = [child.as_raw_handle(), ready.as_raw_handle()];
        match WaitForMultipleObjects(2, handles.as_ptr(), 0, 60_000) {
            n if n == WAIT_OBJECT_0 + 1 => Ok(()),
            WAIT_OBJECT_0 => Err("安装程序已退出，请检查安装位置和可用空间后重试".into()),
            WAIT_TIMEOUT => Err("等待安装程序超时，请稍后重试".into()),
            _ => Err(ERROR.into()),
        }
    }
}

#[cfg(windows)]
pub fn open_github(url: &str) -> Result<()> {
    use windows_sys::{
        core::w,
        Win32::UI::{
            Shell::{ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SHELLEXECUTEINFOW},
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    };
    if !url.starts_with("https://github.com/") || url.contains('\0') {
        return Err("无效的 GitHub 地址".into());
    }
    // Give the complete URL to the default HTTPS handler. Explorer is for local paths.
    let target: Vec<_> = url.encode_utf16().chain([0]).collect();
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_FLAG_NO_UI,
        lpVerb: w!("open"),
        lpFile: target.as_ptr(),
        nShow: SW_SHOWNORMAL,
        ..Default::default()
    };
    // The synchronous Tauri command runs on the WebView STA. Both strings live through the call.
    if unsafe { ShellExecuteExW(&mut info) } == 0 {
        return Err("无法打开 GitHub，请检查系统默认浏览器".into());
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_github(_: &str) -> Result<()> {
    Err("仅支持在 Windows 上打开 GitHub".into())
}

pub fn reveal(path: &Path, select: bool) -> Result<()> {
    if !path.exists() {
        return Err("未找到文件，可能已被移动".into());
    }
    let mut cmd = Command::new("explorer.exe");
    if select {
        cmd.arg("/select,");
    }
    cmd.arg(path)
        .spawn()
        .map_err(|_| "无法打开文件资源管理器")?;
    Ok(())
}

#[cfg(windows)]
fn entries() -> Vec<(String, String)> {
    use winreg::{enums::*, RegKey};
    let mut entries = vec![];
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            let Ok(key) = RegKey::predef(root).open_subkey_with_flags(
                r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
                KEY_READ | view,
            ) else {
                continue;
            };
            for sub in key.enum_keys().flatten() {
                let Ok(s) = key.open_subkey_with_flags(sub, KEY_READ | view) else {
                    continue;
                };
                if s.get_value::<u32, _>("SystemComponent").unwrap_or(0) == 1 {
                    continue;
                }
                if let Ok(name) = s.get_value::<String, _>("DisplayName") {
                    let version = s
                        .get_value::<String, _>("DisplayVersion")
                        .unwrap_or_default();
                    entries.push((name, version));
                }
            }
        }
    }
    entries
}
#[cfg(not(windows))]
fn entries() -> Vec<(String, String)> {
    vec![]
}

fn normalize(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_alphanumeric() || *c == '+')
        .flat_map(char::to_lowercase)
        .collect()
}
fn matches(name: &str, candidate: &str) -> bool {
    let mut display = name.trim().to_lowercase();
    for suffix in [
        " (x64)",
        " (x86)",
        " (user)",
        " (machine)",
        " (64-bit)",
        " (32-bit)",
        " (64 bit)",
        " (32 bit)",
        " (64bit)",
        " (32bit)",
        " (arm64)",
        " (x64 setup)",
        " (current user)",
        " (preview)",
        " x64",
        " x86",
        " arm64",
    ] {
        if suffix.starts_with(" (") {
            display = display.replace(suffix, "");
        } else if let Some(name) = display.strip_suffix(suffix) {
            display = name.to_owned();
        }
    }
    let display = display.trim();
    if display.ends_with("...") {
        return false;
    }
    let normalized = normalize(display);
    let candidate = normalize(candidate);
    if candidate.chars().count() < 3 {
        return false;
    }
    if normalized == candidate {
        return true;
    }
    if let Some((head, tail)) = display.rsplit_once(' ') {
        let version = tail.trim_start_matches('v');
        return version.contains('.')
            && version
                .split('.')
                .all(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()))
            && normalize(head.trim_end_matches(" version")) == candidate;
    }
    false
}

pub fn inventory(repos: Vec<String>) -> BTreeMap<String, String> {
    identify(repos, &entries())
}

fn identify(repos: Vec<String>, local: &[(String, String)]) -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    for repo in repos {
        let alias = match repo.as_str() {
            "microsoft/PowerToys" => "Microsoft PowerToys",
            "microsoft/terminal" => "Windows Terminal",
            "notepad-plus-plus/notepad-plus-plus" => "Notepad++",
            "telegramdesktop/tdesktop" => "Telegram Desktop",
            "moonlight-stream/moonlight-qt" => "Moonlight",
            "wavetermdev/waveterm" => "Wave Terminal",
            "lively-community/lively" => "Lively Wallpaper",
            "brave/brave-browser" => "Brave",
            "AutoDarkMode/Windows-Auto-Night-Mode" => "Auto Dark Mode",
            "siyuan-note/siyuan" => "思源笔记",
            "PowerShell/PowerShell" => "PowerShell 7-x64",
            "clash-verge-rev/clash-verge-rev" => "Clash Verge",
            "nvm-windows/nvm" => "NVM for Windows",
            "pear-devs/pear-desktop" => "Pear Desktop",
            _ => "",
        };
        let name = repo.split_once('/').map(|v| v.1).unwrap_or("");
        let mut versions = local
            .iter()
            .filter(|(display, _)| {
                (repo != "microsoft/terminal" && matches(display, name))
                    || (!alias.is_empty() && matches(display, alias))
            })
            .map(|(_, v)| v.trim());
        if let Some(first) = versions.next() {
            // Two different installations cannot be targeted by version with --id alone.
            let mut version = first;
            for next in versions.filter(|s| !s.is_empty()) {
                if !version.is_empty() && next != version {
                    version = "";
                    break;
                }
                version = next;
            }
            found.insert(repo, version.to_owned());
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn package_links_match_catalog() {
        let entries = crate::store::parse(crate::store::SEED).unwrap().apps;
        for (repo, _) in PACKAGES {
            assert!(
                entries.iter().any(|x| x["fullName"] == *repo) || crate::store::is_project(repo),
                "{repo}"
            );
        }
    }
    #[test]
    fn installed_versions_and_aliases() {
        assert!(matches("PowerToys (User) (x64) 0.95.1", "PowerToys"));
        assert!(matches("WinMerge 2.16.4 (64 bit)", "WinMerge"));
        assert!(!matches("PowerToys Extension (64 bit)", "PowerToys"));
        assert!(!matches("Flow Launcher ...", "Flow.Launcher"));
    }

    #[test]
    fn known_windows_ids_and_ambiguous_records() {
        let ids = [
            "microsoft/terminal",
            "notepad-plus-plus/notepad-plus-plus",
            "microsoft/PowerToys",
            "telegramdesktop/tdesktop",
        ];
        let installed = identify(
            ids.map(str::to_owned).to_vec(),
            &[
                ("Notepad".into(), "5.3".into()),
                ("Terminal".into(), "4.0".into()),
                ("PowerToys".into(), "0.90".into()),
                ("Microsoft PowerToys".into(), "0.91".into()),
                ("Telegram Desktop".into(), "".into()),
                ("Telegram Desktop".into(), " 3.1 ".into()),
            ],
        );
        assert_eq!(
            installed,
            BTreeMap::from([
                (ids[2].into(), String::new()),
                (ids[3].into(), "3.1".into())
            ])
        );
        assert!(matches("Notepad++ (64-bit)", "Notepad++"));
        assert_eq!(
            install_args(ids[2], true).unwrap(),
            [
                "upgrade",
                "--id",
                "Microsoft.PowerToys",
                "--exact",
                "--source",
                "winget",
                "--interactive",
                "--disable-interactivity"
            ]
        );
        assert!(install_args("--all", true).is_err());
    }

    #[test]
    fn no_prefix_confusion() {
        assert!(matches("PowerToys (Preview) x64", "PowerToys"));
        assert!(matches("Flow Launcher 1.12.4", "Flow.Launcher"));
        assert!(!matches("RustDesk Helper", "Rustdesk"));
        assert!(!matches("Microsoft Terminal SDK", "terminal"));
        assert!(!matches("Go", "go"));
        assert!(install("bad/command", false).is_err());
    }
}
