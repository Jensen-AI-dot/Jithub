use crate::store::Result;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    process::Command,
};

// Only these repository IDs may invoke Homebrew. Ignore install commands from the catalog.
const CASKS: &[(&str, &str)] = &[
    ("iina/iina", "iina"),
    ("p0deje/Maccy", "maccy"),
    ("exelban/stats", "stats"),
    ("MonitorControl/MonitorControl", "monitorcontrol"),
    ("utmapp/UTM", "utm"),
];

pub fn architecture() -> &'static str {
    static ARCH: std::sync::OnceLock<&str> = std::sync::OnceLock::new();
    ARCH.get_or_init(|| {
        // An Intel build can also run under Rosetta on Apple Silicon.
        if cfg!(target_arch = "aarch64")
            || Command::new("/usr/sbin/sysctl")
                .args(["-n", "hw.optional.arm64"])
                .output()
                .is_ok_and(|o| o.status.success() && o.stdout.starts_with(b"1"))
        {
            "ARM64"
        } else {
            "x64"
        }
    })
}

fn brew() -> Option<&'static Path> {
    let path = if architecture() == "ARM64" {
        "/opt/homebrew/bin/brew"
    } else {
        "/usr/local/bin/brew"
    };
    Path::new(path).is_file().then_some(Path::new(path))
}

pub fn packages() -> BTreeMap<&'static str, &'static str> {
    if brew().is_some() {
        CASKS.iter().copied().collect()
    } else {
        BTreeMap::new()
    }
}

pub fn install(repo: &str, upgrade: bool) -> Result<()> {
    let (_, cask) = CASKS
        .iter()
        .find(|(id, _)| *id == repo)
        .ok_or("此应用暂不支持 Homebrew")?;
    let output = Command::new(brew().ok_or("未找到 Homebrew")?)
        .args([if upgrade { "upgrade" } else { "install" }, "--cask", cask])
        .output()
        .map_err(|_| "无法启动 Homebrew")?;
    if !output.status.success() {
        return Err(
            "Homebrew 未完成操作，请检查网络及安装权限。手动安装的应用请下载新版更新。".into(),
        );
    }
    Ok(())
}

pub fn open_github(url: &str) -> Result<()> {
    if !url.starts_with("https://github.com/") || url.contains('\0') {
        return Err("无效的 GitHub 地址".into());
    }
    if Command::new("/usr/bin/open")
        .arg(url)
        .status()
        .is_ok_and(|s| s.success())
    {
        Ok(())
    } else {
        Err("无法打开 GitHub，请检查系统默认浏览器".into())
    }
}

pub fn reveal(path: &Path, select: bool) -> Result<()> {
    if !path.is_absolute() || !path.exists() {
        return Err("未找到文件，可能已被移动".into());
    }
    let mut command = Command::new("/usr/bin/open");
    if select {
        command.arg("-R");
    }
    if command.arg(path).status().is_ok_and(|s| s.success()) {
        Ok(())
    } else {
        Err("无法在访达中显示文件".into())
    }
}

pub(crate) fn launch_update(path: &Path) -> Result<()> {
    if path.extension().is_some_and(|ext| ext == "dmg")
        && Command::new("/usr/bin/open")
            .arg(path)
            .status()
            .is_ok_and(|s| s.success())
    {
        Ok(())
    } else {
        Err("无法打开更新磁盘映像，请在访达中查看".into())
    }
}

fn normalize(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn scan(repos: Vec<String>, directories: &[PathBuf]) -> BTreeMap<String, String> {
    let mut names = BTreeMap::new();
    for repo in &repos {
        let name = match repo.as_str() {
            "clash-verge-rev/clash-verge-rev" => "Clash Verge",
            "moonlight-stream/moonlight-qt" => "Moonlight",
            "wavetermdev/waveterm" => "Wave",
            "webtorrent/webtorrent-desktop" => "WebTorrent",
            _ => repo.split_once('/').map_or("", |(_, name)| name),
        };
        let key = normalize(name);
        if key.chars().count() >= 3 {
            names.insert(key, repo);
        }
    }
    let mut found = BTreeMap::new();
    for dir in directories {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.extension().is_some_and(|ext| ext == "app") {
                continue;
            }
            let Some(repo) = path
                .file_stem()
                .and_then(|name| names.get(&normalize(&name.to_string_lossy())))
            else {
                continue;
            };
            let Ok(info) = plist::Value::from_file(path.join("Contents/Info.plist")) else {
                continue;
            };
            let Some(fields) = info.as_dictionary() else {
                continue;
            };
            let version = fields
                .get("CFBundleShortVersionString")
                .or_else(|| fields.get("CFBundleVersion"))
                .and_then(plist::Value::as_string)
                .unwrap_or_default();
            found.insert((*repo).clone(), version.to_owned());
        }
    }
    found
}

pub fn inventory(repos: Vec<String>) -> BTreeMap<String, String> {
    let mut directories = vec![PathBuf::from("/Applications")];
    if let Some(home) = dirs::home_dir() {
        directories.push(home.join("Applications"));
    }
    scan(repos, &directories)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_casks_and_app_bundles_only() {
        let apps = crate::store::parse_for(crate::store::SEED, crate::Platform::Macos)
            .unwrap()
            .apps;
        for (repo, _) in CASKS {
            assert!(apps.iter().any(|a| a["fullName"] == *repo));
        }
        assert!(install("bad/command", false).is_err());
        assert!(launch_update(Path::new("fake.exe")).is_err());
        assert!(open_github("https://github.com.evil.test/").is_err());
        let dir = tempfile::tempdir().unwrap();
        for name in ["IINA.app", "Maccy Helper.app", "MonitorControl.zip"] {
            let contents = dir.path().join(name).join("Contents");
            fs::create_dir_all(&contents).unwrap();
            let mut info = plist::Dictionary::new();
            info.insert("CFBundleShortVersionString".into(), "1.2.3".into());
            plist::Value::Dictionary(info)
                .to_file_binary(contents.join("Info.plist"))
                .unwrap();
        }
        let repos = CASKS.iter().map(|(repo, _)| repo.to_string()).collect();
        assert_eq!(
            scan(repos, &[dir.path().into()]),
            BTreeMap::from([("iina/iina".into(), "1.2.3".into())])
        );
    }
}
