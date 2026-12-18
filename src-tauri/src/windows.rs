use crate::store::Result;
use serde::Serialize;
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

#[derive(Serialize)]
pub struct Machine {
    pub arch: &'static str,
    pub packages: BTreeMap<&'static str, &'static str>,
    pub directory: String,
}
pub fn machine(directory: &Path) -> Machine {
    Machine {
        arch: architecture(),
        packages: if winget().is_some() {
            PACKAGES.iter().copied().collect()
        } else {
            BTreeMap::new()
        },
        directory: directory.display().to_string(),
    }
}

pub fn install(repo: &str, upgrade: bool) -> Result<()> {
    let id = PACKAGES
        .iter()
        .find(|p| p.0 == repo)
        .ok_or("此应用暂不支持 WinGet")?
        .1;
    let mut cmd = Command::new(winget().ok_or("找不到 WinGet，请先更新 Windows 应用安装程序")?);
    cmd.args([
        if upgrade { "upgrade" } else { "install" },
        "--id",
        id,
        "--exact",
        "--source",
        "winget",
        "--interactive",
        "--disable-interactivity",
    ]);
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

pub fn explorer(path: &Path, select: bool) -> Result<()> {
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
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}
fn matches(name: &str, candidate: &str) -> bool {
    let mut display = name.to_lowercase();
    for suffix in [
        " (x64)",
        " (x86)",
        " (user)",
        " (machine)",
        " (64-bit)",
        " (32-bit)",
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
    let normalized = normalize(&display);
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
            && version.chars().all(|c| c.is_ascii_digit() || c == '.')
            && normalize(head.trim_end_matches(" version")) == candidate;
    }
    false
}

pub fn inventory(repos: Vec<String>) -> BTreeMap<String, String> {
    let local = entries();
    let mut found = BTreeMap::new();
    for repo in repos {
        let alias = match repo.as_str() {
            "microsoft/PowerToys" => "Microsoft PowerToys",
            "microsoft/terminal" => "Windows Terminal",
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
        if let Some((_, version)) = local.iter().find(|(display, _)| {
            matches(display, name) || (!alias.is_empty() && matches(display, alias))
        }) {
            found.insert(repo, version.clone());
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
            assert!(entries.iter().any(|x| x["fullName"] == *repo), "{repo}");
        }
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
