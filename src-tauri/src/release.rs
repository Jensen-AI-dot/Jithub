use crate::{
    platform::architecture,
    store::{lock, Result, Store},
    Platform, PLATFORM,
};
use reqwest::{Client, Response};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

pub const SOURCE: &str =
    "https://raw.githubusercontent.com/Setups-Works/getfoss/main/apps/web/data/catalog.json";
const NET_ERROR: &str = "连接失败，请检查网络后重试";
pub type Releases = Mutex<HashMap<String, (Instant, Release)>>;
pub(crate) const MIRROR: &str = "https://gh-proxy.com/";

pub(crate) fn valid_digest(digest: &str) -> bool {
    let Some((algo, hash)) = digest.split_once(':') else {
        return false;
    };
    matches!((algo, hash.len()), ("sha256", 64) | ("sha512", 128))
        && hash.bytes().all(|b| b.is_ascii_hexdigit())
}

#[derive(Clone, Debug, Deserialize)]
pub struct Asset {
    pub name: String,
    pub size: u64,
    #[serde(default)]
    pub digest: Option<String>,
    #[serde(rename = "browser_download_url")]
    pub url: String,
}

impl Asset {
    // Only ranked release assets reach the UI and the approved download list.
    pub(crate) fn mirror_url(&self) -> Option<String> {
        (self.url.starts_with("https://github.com/")
            && self.digest.as_deref().is_some_and(valid_digest))
        .then(|| format!("{MIRROR}{}", self.url))
    }
}

// Derive the copyable URL on output. Neither GitHub nor the UI can choose a mirror host.
impl Serialize for Asset {
    fn serialize<S: serde::Serializer>(
        &self,
        serializer: S,
    ) -> std::result::Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut file = serializer.serialize_struct("Asset", 4)?;
        file.serialize_field("name", &self.name)?;
        file.serialize_field("size", &self.size)?;
        file.serialize_field("digest", &self.digest)?;
        file.serialize_field("mirror", &self.mirror_url())?;
        file.end()
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct Release {
    pub tag: String,
    pub notes: String,
    pub published: String,
    pub assets: Vec<Asset>,
    pub held: bool,
    pub fallback: bool,
    pub status: String,
}

pub fn client() -> reqwest::Result<Client> {
    Client::builder()
        .user_agent(concat!("Jithub/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() >= 6
                || a.url().scheme() != "https"
                || !matches!(
                    a.url().host_str(),
                    Some(
                        "github.com"
                            | "api.github.com"
                            | "release-assets.githubusercontent.com"
                            | "objects.githubusercontent.com"
                            | "raw.githubusercontent.com"
                            | "getfoss.space"
                            | "www.getfoss.space"
                    )
                )
            {
                a.error("下载重定向不受信任")
            } else {
                a.follow()
            }
        }))
        .build()
}

pub(crate) async fn limited(mut r: Response) -> Result<String> {
    let mut data = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(|_| NET_ERROR)? {
        if data.len() + chunk.len() > 10 * 1024 * 1024 {
            return Err("响应过大".into());
        }
        data.extend_from_slice(&chunk);
    }
    String::from_utf8(data).map_err(|_| "响应编码无效".into())
}
pub async fn get(client: &Client, url: &str) -> Result<String> {
    let r = client
        .get(url)
        .timeout(Duration::from_secs(25))
        .send()
        .await
        .map_err(|_| NET_ERROR)?;
    match r.status().as_u16() {
        200 => limited(r).await,
        403 | 429 => Err("接口访问受限，请稍后重试".into()),
        404 => Err("未找到公开的正式版本".into()),
        s => Err(format!("服务暂不可用（HTTP {s}）")),
    }
}

fn rank(a: &Asset, repo: &str, arch: &str, known_windows: bool, platform: Platform) -> Option<u8> {
    let n = a.name.to_ascii_lowercase();
    if a.size == 0
        || a.size > 16 * 1024 * 1024 * 1024
        || n.len() > 165
        || n.starts_with('.')
        || !n
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.+() ".contains(&b))
    {
        return None;
    }
    let stem = n.split('.').next()?.trim_end();
    if matches!(stem, "con" | "prn" | "aux" | "nul")
        || ((stem.starts_with("lpt") || stem.starts_with("com"))
            && stem.len() == 4
            && stem.ends_with(|c: char| c.is_ascii_digit()))
    {
        return None;
    }
    let prefix = format!("https://github.com/{repo}/releases/download/");
    if !a.url.get(..prefix.len())?.eq_ignore_ascii_case(&prefix) {
        return None;
    }
    let tail = &a.url[prefix.len()..];
    let (tag, file) = tail.split_once('/')?;
    if tag.is_empty()
        || tag == "."
        || tag == ".."
        || tag.contains(['?', '#', '\\'])
        || tag.to_lowercase().contains("%2e")
        || file
            .replace("%2B", "+")
            .replace("%2b", "+")
            .replace("%20", " ")
            .replace("%28", "(")
            .replace("%29", ")")
            != a.name
    {
        return None;
    }
    let has = |terms: &[&str]| terms.iter().any(|x| n.contains(x));
    if has(&[
        "linux",
        "android",
        "freebsd",
        "symbols",
        "-debug",
        "pdb.",
        "checksums",
        "-source",
        "-src.",
        "uninstall",
        "preinstallkit",
        ".blockmap",
        ".nupkg",
        ".sig.",
    ]) {
        return None;
    }
    let ext = n.rsplit('.').next()?;
    if platform == Platform::Macos {
        return mac_rank(&n, ext, arch);
    }
    if has(&["darwin", "macos", "mac-", "-mac.", "osx"]) {
        return None;
    }
    let base = match ext {
        "msi" => 6,
        "exe" => {
            if has(&["setup", "install"]) {
                7
            } else {
                4
            }
        }
        "msix" | "msixbundle" | "appx" | "appxbundle" => 5,
        "zip" if known_windows || has(&["win", "portable"]) => 1,
        _ => return None,
    };
    let arm = has(&[
        "arm64", "arm-64", "arm_64", "aarch64", "armv7", ".arm.", "-arm-",
    ]);
    let x64 = has(&[
        "x64",
        "x86_64",
        "x86-64",
        "amd64",
        "win64",
        "windows-64",
        "x86.64",
    ]);
    let x86 = !x64 && has(&["win32", "i686", "i386", "x86", "-386"]);
    if (arm && arch != "ARM64") || (x64 && arch == "x86") {
        return None;
    }
    let native = matches!(
        (arch, arm, x64, x86),
        ("ARM64", true, _, _) | ("x64", _, true, _) | ("x86", _, _, true)
    );
    Some(
        base + if native {
            20
        } else if !arm && !x64 && !x86 {
            10
        } else {
            0
        },
    )
}

fn mac_rank(name: &str, ext: &str, arch: &str) -> Option<u8> {
    // Match whole tokens: "darwin" contains "win" and "Maccy" contains "mac".
    let token = |choices: &[&str]| {
        name.split(|c: char| !c.is_ascii_alphanumeric())
            .any(|part| choices.contains(&part))
    };
    if token(&[
        "windows", "win", "win32", "win64", "ios", "ipad", "armv7", "i386", "i686", "dsym",
        "debug", "source", "symbols",
    ]) {
        return None;
    }
    let base = match ext {
        "dmg" => 3,
        "pkg" => 2,
        "zip"
            if token(&["mac", "osx", "darwin"])
                || name.contains("macos")
                || name.ends_with(".app.zip") =>
        {
            1
        }
        _ => return None,
    };
    let arm = token(&[
        "arm64",
        "aarch64",
        "arm",
        "silicon",
        "applesilicon",
        "arm64e",
    ]);
    let intel = token(&["x64", "amd64", "intel", "x8664"])
        || ["x86_64", "x86-64", "x86.64", "macos-64"]
            .iter()
            .any(|s| name.contains(s));
    if token(&["x86"]) && !intel {
        return None;
    }
    let bonus = if token(&["universal", "universal2"]) || (arm && intel) {
        10
    } else if arm || intel {
        if (arm && arch != "ARM64") || (intel && arch != "x64") {
            return None;
        }
        20
    } else {
        0
    };
    Some(base + bonus)
}

fn choose(
    repo: &str,
    assets: Vec<Asset>,
    arch: &str,
    known: Option<&Asset>,
    platform: Platform,
) -> Vec<Asset> {
    let mut items = assets
        .into_iter()
        .filter_map(|mut a| {
            let verified = known.filter(|w| w.name == a.name && w.url == a.url && w.size == a.size);
            if a.digest.is_none() {
                a.digest = verified.and_then(|w| w.digest.clone())
            }
            rank(&a, repo, arch, verified.is_some(), platform).map(|s| (s, a))
        })
        .collect::<Vec<_>>();
    items.sort_by_key(|(s, a)| {
        (
            std::cmp::Reverse(*s),
            a.name.to_ascii_lowercase().contains("webview"),
            a.name.len(),
        )
    });
    items.into_iter().map(|(_, a)| a).collect()
}

fn missing_status(independent: bool) -> String {
    if independent { "unlisted" } else { "held" }.into()
}
pub(crate) async fn safety(client: &Client, repo: &str, independent: bool) -> String {
    let Ok(r) = client
        .get(format!("https://getfoss.space/api/v1/apps/{repo}"))
        .timeout(Duration::from_secs(7))
        .send()
        .await
    else {
        return "unknown".into();
    };
    if r.status().as_u16() == 404 {
        return missing_status(independent);
    }
    if !r.status().is_success() {
        return "unknown".into();
    }
    limited(r)
        .await
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v["security"]["state"].as_str().map(str::to_owned))
        .unwrap_or_else(|| "unknown".into())
}

// Only bundled entries can carry a Scoop manifest or a practical software source.
fn catalog_package(entry: &Value, arch: &str, platform: Platform) -> Option<(String, Asset)> {
    if arch == "x86" || !(entry["manifest"].is_string() || entry["practical"].is_string()) {
        return None;
    }
    let files = &entry["downloads"];
    let file = match platform {
        Platform::Windows => &files["windows"],
        Platform::Macos if arch == "x64" && files["macosIntel"].is_object() => &files["macosIntel"],
        Platform::Macos => &files["macos"],
    };
    let digest = file["digest"].as_str()?;
    if !valid_digest(digest) {
        return None;
    }
    let asset = Asset {
        name: file["name"].as_str()?.into(),
        size: file["size"].as_u64()?,
        url: file["url"].as_str()?.into(),
        digest: Some(digest.to_string()),
    };
    rank(&asset, entry["fullName"].as_str()?, arch, true, platform)?;
    Some((entry["version"].as_str()?.into(), asset))
}

#[derive(Clone, Copy, PartialEq)]
enum Origin {
    Catalog,
    Scoop,
    Practical,
    Project,
}

fn release_origin(repo: &str, apps: &[Value]) -> Result<(Origin, Option<(String, Asset)>)> {
    match apps.iter().find(|a| {
        a["fullName"]
            .as_str()
            .is_some_and(|id| id.eq_ignore_ascii_case(repo))
    }) {
        Some(entry) if entry["fullName"] != repo => Err("目录中没有该项目".into()),
        Some(entry) if entry["access"].is_string() => Err("请按项目说明获取或部署".into()),
        Some(entry) if entry["practical"].is_string() => Ok((
            Origin::Practical,
            catalog_package(entry, architecture(), PLATFORM),
        )),
        Some(entry) if entry["manifest"].is_string() => Ok((
            Origin::Scoop,
            catalog_package(entry, architecture(), PLATFORM),
        )),
        Some(_) => Ok((Origin::Catalog, None)),
        None if crate::store::is_project(repo) => Ok((Origin::Project, None)),
        None => Err("目录中没有该项目".into()),
    }
}

// These projects have no curated package. Admit only installers for the local CPU.
fn project_installer(name: &str, arch: &str, platform: Platform) -> bool {
    if name.len() > 165 {
        return false;
    }
    let name = name
        .to_ascii_lowercase()
        .replace("x86_64", "x64")
        .replace("x86-64", "x64")
        .replace("x86.64", "x64")
        .replace("x8664", "x64")
        .replace("arm-64", "arm64")
        .replace("arm_64", "arm64");
    let Some((stem, ext)) = name.rsplit_once('.') else {
        return false;
    };
    let has = |parts: &[&str]| parts.iter().any(|part| name.contains(part));
    let token = |parts: &[&str]| {
        stem.split(|c: char| !c.is_ascii_alphanumeric())
            .any(|s| parts.contains(&s))
    };
    if has(&[
        "source", "debug", "symbol", "checksum", "firmware", "riscv", "armv", "arm32", "ppc",
        "mips", "sdk", "library", "armhf", "ia64", "s390", "powerpc", "portable", "updater",
    ]) || token(&[
        "src", "pdb", "dsym", "fw", "lib", "libs", "dll", "devel", "headers", "static", "sha256",
        "sha512", "md5", "ios", "ipad", "tar", "zip", "7z", "rar", "dmg", "exe", "msi", "pkg",
        "cli",
    ]) || (arch != "ARM64"
        && (has(&["arm64", "aarch64"])
            || token(&["arm", "silicon", "applesilicon", "m1", "m2", "m3", "m4"])))
        || (arch != "x64"
            && (has(&["x64", "amd64", "win64", "win-64", "windows-64", "windows64"])
                || token(&["intel", "64bit"])))
        || (arch != "x86"
            && (has(&["win32", "win-32", "x86", "ia32", "windows-32", "windows32"])
                || token(&["386", "i386", "i586", "i686", "32bit", "x32"])))
    {
        return false;
    }
    match platform {
        Platform::Windows => {
            let installer = match ext {
                "exe" => has(&["setup", "install"]) || token(&["online", "offline", "nsis"]),
                "msi" | "msix" | "msixbundle" | "appx" | "appxbundle" => true,
                _ => false,
            };
            installer && !token(&["mac", "macos", "osx", "darwin"])
        }
        Platform::Macos => matches!(ext, "dmg" | "pkg") && !has(&["windows", "win32", "win64"]),
    }
}

pub(crate) fn project_assets(
    repo: &str,
    tag: &str,
    release: &Value,
    arch: &str,
    platform: Platform,
) -> Result<Vec<Asset>> {
    if release["draft"] != false
        || release["prerelease"] != false
        || tag.is_empty()
        || tag.starts_with('.')
        || tag.contains("..")
        || !tag
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_+.".contains(&b))
    {
        return Err("未找到公开的正式版本".into());
    }
    // rank checks the repo ignoring case. Release tags are case-sensitive.
    let prefix = format!("https://github.com/{repo}/releases/download/");
    let tag_path = format!("{tag}/");
    let files = release["assets"]
        .as_array()
        .ok_or("发布文件格式无效")?
        .iter()
        .filter(|file| file["state"] == "uploaded")
        .filter_map(|file| serde_json::from_value::<Asset>(file.clone()).ok())
        .filter(|a| {
            a.url
                .get(prefix.len()..)
                .is_some_and(|s| s.starts_with(&tag_path))
                && a.digest.as_deref().is_some_and(valid_digest)
                && project_installer(&a.name, arch, platform)
        })
        .collect();
    Ok(choose(repo, files, arch, None, platform))
}

async fn resolve(
    client: &Client,
    repo: &str,
    origin: Origin,
    known: Option<(String, Asset)>,
) -> Result<Release> {
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let (github, status) = tokio::join!(
        get(client, &url),
        safety(client, repo, origin != Origin::Catalog)
    );
    if status == "held" {
        return Ok(Release {
            tag: String::new(),
            notes: String::new(),
            published: String::new(),
            assets: vec![],
            held: true,
            fallback: false,
            status,
        });
    }
    let result = parse_release(repo, github, known.as_ref().map(|p| &p.1), &status, origin);
    if result.as_ref().is_ok_and(|rel| !rel.assets.is_empty()) {
        return result;
    }
    if let Some((tag, file)) = known {
        return Ok(Release {
            tag,
            notes: String::new(),
            published: String::new(),
            assets: vec![file],
            held: false,
            fallback: true,
            status,
        });
    }
    result
}
fn parse_release(
    repo: &str,
    github: Result<String>,
    known: Option<&Asset>,
    status: &str,
    origin: Origin,
) -> Result<Release> {
    let v: Value = serde_json::from_str(&github?).map_err(|_| "无法读取 GitHub 发布信息")?;
    let tag = v["tag_name"].as_str().ok_or("未找到版本号")?.to_string();
    let assets = if let Some(file) = known.filter(|file| {
        origin == Origin::Practical
            && v["assets"]
                .as_array()
                .is_some_and(|assets| assets.iter().any(|a| a["browser_download_url"] == file.url))
    }) {
        // Prefer the reviewed package over portable builds and unrelated tools.
        vec![file.clone()]
    } else if matches!(origin, Origin::Project | Origin::Practical) {
        project_assets(repo, &tag, &v, architecture(), PLATFORM)?
    } else {
        let list: Vec<Asset> =
            serde_json::from_value(v["assets"].clone()).map_err(|_| "发布文件格式无效")?;
        choose(repo, list, architecture(), known, PLATFORM)
    };
    Ok(Release {
        tag,
        notes: v["body"]
            .as_str()
            .unwrap_or("")
            .chars()
            .take(12000)
            .collect(),
        published: v["published_at"].as_str().unwrap_or("").to_owned(),
        assets,
        held: false,
        status: status.to_owned(),
        fallback: false,
    })
}

pub async fn release(
    repo: String,
    client: &Client,
    db: &Store,
    cache: &Releases,
) -> Result<Release> {
    let (origin, known) = {
        let store = lock(db)?;
        let source = release_origin(&repo, &store.catalog.apps)?;
        if let Some((ts, rel)) = lock(cache)?.get(&repo) {
            if ts.elapsed() < Duration::from_secs(300) {
                return Ok(rel.clone());
            }
        }
        source
    };
    let info = resolve(client, &repo, origin, known).await?;
    // A sync can move a bundled project under GetFoss review while the request is in flight.
    let store = lock(db)?;
    if release_origin(&repo, &store.catalog.apps)?.0 != origin {
        return Err("应用目录已更新，请重新打开详情".into());
    }
    lock(cache)?.insert(repo, (Instant::now(), info.clone()));
    Ok(info)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    #[serde(flatten)]
    release: Release,
    notes_revision: String,
    notes_translations: crate::translation::Translations,
}

pub async fn details(app: &crate::Services, repo: String) -> Result<Details> {
    use crate::translation::{cached, notes_key, notes_revision};
    let release = release(repo.clone(), &app.client, &app.db, &app.releases).await?;
    let rev = notes_revision(&release);
    let notes_translations = cached(&*lock(&app.db)?, &notes_key(&repo), &rev);
    Ok(Details {
        release,
        notes_revision: rev,
        notes_translations,
    })
}

pub fn approved(cache: &Releases, repo: &str) -> Result<Release> {
    lock(cache)?
        .get(repo)
        .filter(|(ts, r)| ts.elapsed() < Duration::from_secs(900) && !r.held)
        .map(|(_, r)| r.clone())
        .ok_or("请重新打开软件详情，确认最新版本后再试".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn github_picks_separate_guides_from_ranked_desktop_installers() {
        let apps: Vec<Value> =
            serde_json::from_str(include_str!("../../data/github.json")).unwrap();
        for entry in &apps {
            let repo = entry["fullName"].as_str().unwrap();
            if entry["access"].is_string() {
                assert!(release_origin(repo, &apps).is_err());
                continue;
            }
            assert!(release_origin(repo, &apps).unwrap().0 == Origin::Catalog);
            for (os, key, arch) in [
                (Platform::Windows, "windows", "x64"),
                (Platform::Macos, "macos", "ARM64"),
            ] {
                let mut file = entry["downloads"][key].clone();
                file["browser_download_url"] = file["url"].clone();
                let asset: Asset = serde_json::from_value(file).unwrap();
                assert!(
                    rank(&asset, repo, arch, false, os).is_some(),
                    "{repo} {key}"
                );
                assert!(asset.mirror_url().is_some());
            }
        }
    }

    #[test]
    fn practical_installers_match_their_platform_and_have_verified_digests() {
        let apps: Vec<Value> = serde_json::from_str(crate::store::PRACTICAL).unwrap();
        for entry in &apps {
            let repo = entry["fullName"].as_str().unwrap();
            assert!(release_origin(repo, &apps).unwrap().0 == Origin::Practical);
            for (key, platform, arch) in [
                ("windows", Platform::Windows, "x64"),
                ("macos", Platform::Macos, "ARM64"),
                ("macosIntel", Platform::Macos, "x64"),
            ] {
                let file = &entry["downloads"][key];
                if file.is_null() {
                    continue;
                }
                let (_, asset) = catalog_package(entry, arch, platform)
                    .unwrap_or_else(|| panic!("{repo} {key}"));
                assert_eq!(file["url"], asset.url);
                assert!(asset.mirror_url().is_some());
            }
        }
    }

    #[test]
    fn only_bundled_projects_can_supplement_the_active_catalog() {
        let repo = "mg-chao/snow-shot";
        let (origin, known) = release_origin(repo, &[]).unwrap();
        assert!(origin == Origin::Project && known.is_none());
        assert!(release_origin("mg-chao/SNOW-SHOT", &[]).is_err());
        assert!(release_origin("new/monthly-project", &[]).is_err());
        let apps = [json!({"fullName":repo})];
        assert!(release_origin(repo, &apps).unwrap().0 == Origin::Catalog);
        let apps = [json!({"fullName":repo,"manifest":"x"})];
        assert!(release_origin(repo, &apps).unwrap().0 == Origin::Scoop);
    }

    fn project_file(name: &str) -> Value {
        json!({"name":name,"size":6500,"state":"uploaded",
            "digest":format!("sha256:{}", "a".repeat(64)),
            "browser_download_url":format!("https://github.com/a/b/releases/download/v1/{name}")})
    }

    #[test]
    fn project_installers_must_match_system_and_architecture() {
        let files = [
            "snow-shot-windows-x64-online.exe",
            "snow-shot-windows-arm64-offline.exe",
            "snow-shot-macos-x86_64.dmg",
            "snow-shot-macos-arm64.dmg",
            "app-universal2.pkg",
            "setup-i686.exe",
            "app.msi",
            "app-windows-x64.zip",
            "app-mac.zip",
            "sources.exe",
            "app_debug.msi",
            "app-firmware-setup.exe",
            "sdk.dmg",
            "app-checksums.exe",
            "app-src.pkg",
            "app-win64.pkg",
            "app-lib-x64.msi",
            "app-linux-x64.exe",
            "app-armv7.exe",
            "app-riscv64.pkg",
            "app-windows.zip.exe",
            "app-armhf.exe",
            "tool-windows-x64.exe",
            "tool-installer-portable.exe",
            "tool-updater.exe",
            "tool-uninstaller.exe",
            "tool-installer-cli.exe",
            "exe",
        ];
        let release = json!({"draft":false,"prerelease":false,"assets":files.map(project_file)});
        let names = |arch, platform| {
            project_assets("a/b", "v1", &release, arch, platform)
                .unwrap()
                .into_iter()
                .map(|a| a.name)
                .collect::<Vec<_>>()
        };
        assert_eq!(names("x64", Platform::Windows), [files[0], files[6]]);
        assert_eq!(names("ARM64", Platform::Windows), [files[1], files[6]]);
        assert_eq!(names("x86", Platform::Windows), [files[5], files[6]]);
        assert_eq!(names("x64", Platform::Macos), [files[2], files[4]]);
        assert_eq!(names("ARM64", Platform::Macos), [files[3], files[4]]);
    }

    #[test]
    fn project_releases_require_a_matching_tag_and_complete_uploaded_assets() {
        let file = project_file("App-setup.exe");
        let mut release = json!({"draft":false,"prerelease":false,"assets":[file]});
        let select = |tag: &str, r: &Value| project_assets("a/b", tag, r, "x64", Platform::Windows);
        assert_eq!(select("v1", &release).unwrap().len(), 1);
        assert_eq!(
            project_assets("A/B", "v1", &release, "x64", Platform::Windows)
                .unwrap()
                .len(),
            1
        );
        assert!(select("V1", &release).unwrap().is_empty());
        assert!(select("v2", &release).unwrap().is_empty());
        for tag in ["", " ", "..", "v1/extra", "v1%2f"] {
            assert!(select(tag, &release).is_err());
        }
        for field in ["draft", "prerelease"] {
            let mut invalid = release.clone();
            invalid[field] = json!(true);
            assert!(select("v1", &invalid).is_err());
            invalid[field] = Value::Null;
            assert!(select("v1", &invalid).is_err());
        }
        for (field, value) in [
            ("state", json!("open")),
            ("size", json!(0)),
            ("size", json!(1u64 << 35)),
            ("digest", Value::Null),
            ("digest", json!("sha256:abcd")),
            (
                "browser_download_url",
                json!("https://github.com/a/c/releases/download/v1/App-setup.exe"),
            ),
            ("name", json!("Other.exe")),
        ] {
            let mut invalid = release.clone();
            invalid["assets"][0][field] = value;
            assert!(select("v1", &invalid).unwrap().is_empty(), "{field}");
        }
        release["assets"][0]["digest"] = json!(format!("sha512:{}", "e".repeat(128)));
        assert_eq!(select("v1", &release).unwrap().len(), 1);
    }

    fn asset(name: &str) -> Asset {
        Asset {
            name: name.to_string(),
            size: 6500,
            digest: None,
            url: format!("https://github.com/a/b/releases/download/v1/{name}"),
        }
    }
    #[test]
    fn prefer_native_and_drop_other_platforms() {
        let names = [
            "file-darwin.zip",
            "app-win-x64.zip",
            "app-win32.exe",
            "app-arm64.exe",
            "app_x64-setup.exe",
            "app.msi",
            "app-macos.zip",
            "debug.pdb.zip",
            "windows-x64-debug.zip",
        ];
        let list = names.map(asset).to_vec();
        let win = choose("a/b", list.clone(), "x64", None, Platform::Windows);
        assert_eq!(win[0].name, "app_x64-setup.exe");
        assert_eq!(win.len(), 4);
        assert_eq!(
            choose("a/b", list, "ARM64", None, Platform::Windows)[0].name,
            "app-arm64.exe"
        );
        assert!(rank(
            &asset("harmonymusic.exe"),
            "a/b",
            "x64",
            false,
            Platform::Windows
        )
        .is_some());
    }
    #[test]
    fn mac_prefers_native_then_universal_and_rejects_foreign_packages() {
        let files = [
            "App.dmg",
            "App-universal2.dmg",
            "App_x86_64.dmg",
            "App-aarch64.pkg",
            "App-macos-intel.zip",
            "App-darwin-arm64.zip",
            "App.app.zip",
            "App-win.zip",
            "App-win-arm64.exe",
            "App.msi",
            "App.zip",
            "App-linux-arm64.zip",
            "App-mac-debug.zip",
            "App-macos.dSYM.zip",
            "App-macos-arm64.zip.sig",
            "App-macos-x86.pkg",
            "../App.dmg",
        ];
        let mac = |arch| {
            choose(
                "a/b",
                files.map(asset).to_vec(),
                arch,
                None,
                Platform::Macos,
            )
            .into_iter()
            .map(|a| a.name)
            .collect::<Vec<_>>()
        };
        assert_eq!(
            mac("ARM64"),
            [
                "App-aarch64.pkg",
                "App-darwin-arm64.zip",
                "App-universal2.dmg",
                "App.dmg",
                "App.app.zip"
            ]
        );
        assert_eq!(
            mac("x64"),
            [
                "App_x86_64.dmg",
                "App-macos-intel.zip",
                "App-universal2.dmg",
                "App.dmg",
                "App.app.zip"
            ]
        );
        assert!(rank(
            &asset("App.dmg"),
            "wrong/repo",
            "ARM64",
            false,
            Platform::Macos
        )
        .is_none());
    }

    #[test]
    fn scoop_packages_are_validated_and_do_not_relax_other_repos() {
        assert_eq!(missing_status(false), "held");
        assert_eq!(missing_status(true), "unlisted");
        for entry in crate::store::parse_for(crate::store::ADDITIONS, Platform::Windows)
            .unwrap()
            .apps
        {
            assert!(
                catalog_package(&entry, "x64", Platform::Windows).is_some(),
                "{}",
                entry["fullName"]
            );
            assert!(catalog_package(&entry, "x86", Platform::Windows).is_none());
        }
        let app = asset("QuickLook-4.6.0.zip");
        assert!(choose("a/b", vec![app.clone()], "x64", None, Platform::Windows).is_empty());
        assert_eq!(
            choose(
                "A/b",
                vec![app.clone()],
                "x64",
                Some(&app),
                Platform::Windows
            )
            .len(),
            1
        );
        assert!(choose(
            "a/b",
            vec![asset("other.zip")],
            "x64",
            Some(&app),
            Platform::Windows
        )
        .is_empty());
        assert!(rank(&asset("x-linux.zip"), "a/b", "x64", true, Platform::Windows).is_none());
    }
    #[test]
    fn mirror_requires_an_approved_url_and_a_full_checksum() {
        let mut a = asset(if PLATFORM == Platform::Macos {
            "Example.dmg"
        } else {
            "Example-win.exe"
        });
        assert!(a.mirror_url().is_none());
        for bad in [
            "sha256:abc".into(),
            format!("sha256:{}", "g".repeat(64)),
            format!("md5:{}", "a".repeat(64)),
            format!("sha512:{}", "a".repeat(64)),
        ] {
            a.digest = Some(bad);
            assert!(a.mirror_url().is_none());
        }
        for digest in [
            format!("sha256:{}", "F".repeat(64)),
            format!("sha512:{}", "d".repeat(128)),
        ] {
            let response = serde_json::json!({"tag_name":"v1", "assets":[{
                "name":a.name, "size":a.size, "browser_download_url":a.url,
                "digest":digest, "mirror":"https://example.com/forged"
            }]});
            let rel = parse_release(
                "a/b",
                Ok(response.to_string()),
                None,
                "unknown",
                Origin::Catalog,
            )
            .unwrap();
            let file = &serde_json::to_value(&rel).unwrap()["assets"][0];
            assert_eq!(file["mirror"], format!("https://gh-proxy.com/{}", a.url));
            assert!(file.get("browser_download_url").is_none());
            assert!(parse_release(
                "other/repo",
                Ok(response.to_string()),
                None,
                "unknown",
                Origin::Catalog
            )
            .unwrap()
            .assets
            .is_empty());
        }
    }

    #[test]
    fn unsafe_files_never_pass() {
        for n in [
            "CON.exe",
            "cmd.exe.bat",
            "../x.exe",
            "x:evil.exe",
            "x.msi ",
            "\\evil.exe",
            "app.win32.zip.exe.ps1",
        ] {
            assert_eq!(
                rank(&asset(n), "a/b", "x64", false, Platform::Windows),
                None
            );
        }
        assert_eq!(
            rank(&asset("a.exe"), "m/other", "x64", false, Platform::Windows),
            None
        );
        let mut a = asset("legit.exe");
        a.url = "https://github.com/a/b/releases/download/%2e%2e/legit.exe".into();
        assert!(rank(&a, "a/b", "x64", false, Platform::Windows).is_none());
    }
}
