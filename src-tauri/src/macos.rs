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
    ("abue-ammar/tinycast", "tinycast"),
    ("alejandrobujan/tendedero", "tendedero"),
    ("Automattic/harper", "harper-desktop"),
    ("ciromattia/kcc", "kindle-comic-converter"),
    ("Ebullioscopic/Atoll", "atoll"),
    ("farion1231/cc-switch", "cc-switch"),
    ("fastrepl/anarlog", "anarlog"),
    ("getagentseal/codeburn", "codeburn-app"),
    ("getpaseo/paseo", "paseo"),
    ("google-deepmind/mujoco", "mujoco"),
    ("heyman/heynote", "heynote"),
    ("JerryZLiu/Dayflow", "dayflow"),
    ("jsattler/BetterCapture", "bettercapture"),
    ("kovidgoyal/kitty", "kitty"),
    ("langflow-ai/langflow", "langflow"),
    ("libfuse/sshfs", "sshfs-mac"),
    ("liriliri/aya", "aya"),
    ("loft-sh/devpod", "devpod"),
    ("lollipopkit/flutter_server_box", "server-box"),
    ("LunarBar-app/LunarBar", "lunarbar"),
    ("macvim-dev/macvim", "macvim-app"),
    ("manaflow-ai/cmux", "cmux"),
    ("Marginal/QuickLookVideo", "quicklook-video"),
    ("MarkEdit-app/MarkEdit", "markedit"),
    ("moeru-ai/airi", "airi"),
    ("mountain-loop/yaak", "yaak"),
    ("nexu-io/open-design", "open-design"),
    ("openclaw/openclaw", "openclaw"),
    ("opengeos/GeoLibre", "geolibre"),
    ("openrocket/openrocket", "openrocket"),
    ("peetzweg/opendisplay", "opendisplay"),
    ("PixiEditor/PixiEditor", "pixieditor"),
    ("refactoringhq/tolaria", "tolaria"),
    ("rsyncOSX/RsyncUI", "rsyncui"),
    ("Sidenai/sidex", "sidex"),
    ("sk-ruban/notchi", "notchi"),
    ("t8y2/dbx", "dbx"),
    ("t8y2/motty", "motty"),
    ("tinyhumansai/openhuman", "openhuman"),
    ("tldev/dorso", "dorso"),
    ("trymirai/uzu", "mirai"),
    ("xingkongliang/skills-manager", "skills-manager"),
    ("zenangst/KeyboardCowboy", "keyboard-cowboy"),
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

pub fn managed(repo: &str) -> bool {
    let Some(prefix) = brew().and_then(Path::parent).and_then(Path::parent) else {
        return false;
    };
    CASKS.iter().any(|(id, cask)| {
        *id == repo
            && prefix
                .join("Caskroom")
                .join(cask)
                .join(".metadata")
                .is_dir()
    })
}

fn install_args(repo: &str, upgrade: bool) -> Result<[&'static str; 3]> {
    let (_, cask) = CASKS
        .iter()
        .find(|(id, _)| *id == repo)
        .ok_or("此应用暂不支持 Homebrew")?;
    Ok([if upgrade { "upgrade" } else { "install" }, "--cask", cask])
}

pub fn install(repo: &str, upgrade: bool) -> Result<()> {
    let args = install_args(repo, upgrade)?;
    if upgrade && !managed(repo) {
        return Err("未找到 Homebrew Cask 安装记录，请手动下载新版".into());
    }
    let output = Command::new(brew().ok_or("未找到 Homebrew")?)
        .args(args)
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

fn bundles(repos: Vec<String>, directories: &[PathBuf]) -> BTreeMap<String, (String, PathBuf)> {
    let mut names = BTreeMap::new();
    for repo in &repos {
        let name = match repo.as_str() {
            "clash-verge-rev/clash-verge-rev" => "Clash Verge",
            "moonlight-stream/moonlight-qt" => "Moonlight",
            "wavetermdev/waveterm" => "Wave",
            "webtorrent/webtorrent-desktop" => "WebTorrent",
            _ => repo.split_once('/').map_or("", |(_, name)| name),
        };
        if repo == "siyuan-note/siyuan" {
            names.insert("思源笔记".into(), repo);
        }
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
            let version = ["CFBundleShortVersionString", "CFBundleVersion"]
                .iter()
                .filter_map(|key| fields.get(*key)?.as_string())
                .map(str::trim)
                .find(|s| !s.is_empty())
                .unwrap_or_default();
            found.insert((*repo).clone(), (version.to_owned(), path));
        }
    }
    found
}

fn directories() -> Vec<PathBuf> {
    let mut directories = vec![PathBuf::from("/Applications")];
    if let Some(home) = dirs::home_dir() {
        directories.push(home.join("Applications"));
    }
    directories
}

fn scan(repos: Vec<String>, directories: &[PathBuf]) -> BTreeMap<String, String> {
    bundles(repos, directories)
        .into_iter()
        .map(|(repo, (version, _))| (repo, version))
        .collect()
}

pub fn inventory(repos: Vec<String>) -> BTreeMap<String, String> {
    scan(repos, &directories())
}

pub fn uninstall_entry(repo: &str) -> Result<()> {
    let (_, path) = bundles(vec![repo.to_owned()], &directories())
        .remove(repo)
        .ok_or("未找到应用，请重新检查")?;
    reveal(&path, true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alternate_bundle_name_and_empty_short_version() {
        let dir = tempfile::tempdir().unwrap();
        let contents = dir.path().join("思源笔记.app/Contents");
        fs::create_dir_all(&contents).unwrap();
        let mut info = plist::Dictionary::new();
        info.insert("CFBundleShortVersionString".into(), "  ".into());
        info.insert("CFBundleVersion".into(), "3.1.0".into());
        plist::Value::Dictionary(info)
            .to_file_binary(contents.join("Info.plist"))
            .unwrap();
        let repo = "siyuan-note/siyuan".to_owned();
        assert_eq!(
            scan(vec![repo.clone()], &[dir.path().into()]),
            BTreeMap::from([(repo, "3.1.0".into())])
        );
    }

    #[test]
    fn known_casks_and_app_bundles_only() {
        let apps = crate::store::parse_for(crate::store::SEED, crate::Platform::Macos)
            .unwrap()
            .apps;
        for (repo, _) in CASKS {
            assert!(apps.iter().any(|a| a["fullName"] == *repo) || crate::store::is_project(repo));
        }
        assert_eq!(
            install_args("iina/iina", true).unwrap(),
            ["upgrade", "--cask", "iina"]
        );
        assert!(install_args("--greedy", true).is_err());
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
