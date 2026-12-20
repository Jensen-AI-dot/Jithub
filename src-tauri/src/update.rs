//! Prefer a stable GitHub release. ModelScope provides the fallback manifest and LFS objects.
use crate::{
    download,
    release::Asset,
    store::{lock, Result, Transfer},
    Services, Shared,
};
#[cfg(windows)]
use git2::{AutotagOption, FetchOptions, RemoteCallbacks, RemoteRedirect, Repository};
use reqwest::{header::HeaderValue, Client, Response};
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;
use time::{format_description::well_known::Rfc3339, OffsetDateTime};
use url::Url;

pub(crate) const ID: &str = "@jithub";
const REPO: &str = "https://modelscope.cn/studios/Jensen1994/Jithub.git";
const BRANCH: &str = "refs/heads/updates";
#[cfg(windows)]
// The 0.2.0 reader requires latest.json to name a ZIP. Keep its schema separate.
const INSTALLER_MANIFEST: &str = "latest-installer.json";
const INVALID: &str = "魔搭更新清单无效，请稍后重新检查";
#[cfg(windows)]
const NETWORK: &str = "无法读取魔搭更新仓库，请检查网络后重试";
const PACKAGE: &str = "无法读取魔搭安装包，请重新检查更新";
const VERSION: &str = env!("CARGO_PKG_VERSION");

mod github;
pub(crate) use github::response as github_response;
mod installer;
pub use installer::install_update;
pub(crate) use installer::Installer;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Manifest {
    version: String,
    target: String,
    file: String,
    size: u64,
    sha256: String,
    published_at: String,
    notes: String,
}
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    GitHub,
    ModelScope,
}

#[derive(Serialize)]
pub struct Check {
    pub source: Source,
    pub available: bool,
    pub release: Manifest,
}

fn installer_name(version: &str, target: &str) -> Result<String> {
    match target {
        "windows-x64" => Ok(format!("Jithub-{version}-windows-x64-Setup.exe")),
        "macos-arm64" | "macos-x64" => Ok(format!("Jithub-{version}-{target}.dmg")),
        _ => Err(INVALID.into()),
    }
}

impl Manifest {
    #[cfg(any(windows, test))]
    fn parse(bytes: &[u8]) -> Result<Self> {
        if bytes.len() > 16384 {
            return Err(INVALID.into());
        }
        let item: Self = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
        item.validate("windows-x64")
    }
    fn validate(self, target: &str) -> Result<Self> {
        let item = self;
        let version = Version::parse(&item.version).map_err(|_| INVALID)?;
        if !version.pre.is_empty()
            || !version.build.is_empty()
            || item.target != target
            || item.file != installer_name(&version.to_string(), target)?
            || !(1024..=256 * 1024 * 1024).contains(&item.size)
            || item.sha256.len() != 64
            || !item
                .sha256
                .bytes()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
            || OffsetDateTime::parse(&item.published_at, &Rfc3339).is_err()
            || item.notes.len() > 8192
        {
            return Err(INVALID.into());
        }
        Ok(item)
    }
    fn check(self, current: &str, source: Source) -> Result<Check> {
        let available = Version::parse(&self.version).map_err(|_| INVALID)?
            > Version::parse(current).map_err(|_| INVALID)?;
        Ok(Check {
            source,
            available,
            release: self,
        })
    }
    #[cfg(any(windows, test))]
    fn matches_pointer(&self, data: &[u8]) -> bool {
        let expected = format!(
            "version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize {}\n",
            self.sha256, self.size
        );
        data == expected.as_bytes()
    }
}

#[cfg(windows)]
fn from_tree(repo: &Repository, tree: &git2::Tree<'_>) -> Result<Manifest> {
    let blob = |name: &str| {
        let entry = tree
            .get_name(name)
            .filter(|e| e.filemode() == 0o100644)
            .ok_or(INVALID)?;
        repo.find_blob(entry.id()).map_err(|_| INVALID)
    };
    let release = Manifest::parse(blob(INSTALLER_MANIFEST)?.content())?;
    if !release.matches_pointer(blob(&release.file)?.content()) {
        return Err(INVALID.into());
    }
    Ok(release)
}

#[cfg(windows)]
fn fetch(repo: &Repository, branch: &str) -> std::result::Result<git2::Oid, git2::Error> {
    let mut remote = repo.remote_anonymous(REPO)?;
    if remote.url()? != REPO {
        return Err(git2::Error::from_str("Unexpected remote"));
    }
    let mut callbacks = RemoteCallbacks::new();
    callbacks.transfer_progress(|p| p.received_bytes() <= 1024 * 1024 && p.total_objects() < 4096);
    let mut options = FetchOptions::new();
    options
        .depth(1)
        .remote_callbacks(callbacks)
        .follow_redirects(RemoteRedirect::None)
        .download_tags(AutotagOption::None)
        .update_fetchhead(false);
    remote.fetch(
        &[format!("{branch}:refs/remotes/origin/channel")],
        Some(&mut options),
        None,
    )?;
    repo.refname_to_id("refs/remotes/origin/channel")
}
#[cfg(windows)]
fn read_latest() -> Result<Manifest> {
    let dir = tempfile::tempdir().map_err(|_| "无法建立临时目录")?;
    let repo = Repository::init_bare(dir.path()).map_err(|_| "无法初始化更新检查")?;
    let id = fetch(&repo, BRANCH).map_err(|_| NETWORK)?;
    let tree = repo
        .find_commit(id)
        .and_then(|c| c.tree())
        .map_err(|_| INVALID)?;
    from_tree(&repo, &tree)
}

pub async fn check() -> Result<Check> {
    if cfg!(target_os = "macos") {
        // ModelScope's installer manifest is Windows-only.
        return github::latest().await?.check(VERSION, Source::GitHub);
    }
    #[cfg(windows)]
    if cfg!(target_arch = "x86_64") {
        return check_windows().await;
    }
    Err("此更新渠道只提供 Windows x64 安装版".into())
}

#[cfg(windows)]
async fn check_windows() -> Result<Check> {
    static READING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let guard = READING.try_lock().map_err(|_| "正在检查更新，请稍后重试")?;
    if let Ok(release) = github::latest().await {
        return release.check(VERSION, Source::GitHub);
    }
    let task = tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        read_latest()?.check(VERSION, Source::ModelScope)
    });
    tokio::time::timeout(Duration::from_secs(25), task)
        .await
        .map_err(|_| "检查更新超时，请稍后重试")?
        .map_err(|_| NETWORK)?
        .map_err(|e| format!("GitHub 暂不可用，{e}"))
}

// A changed branch cannot silently substitute a different download after the user clicks.
fn approved(check: Check, expected: &str) -> Result<Asset> {
    let m = check.release;
    if !check.available || m.sha256 != expected {
        return Err("版本信息已变化，请重新检查更新".into());
    }
    Ok(Asset {
        url: match check.source {
            Source::GitHub => github::url(&m.version, &m.file),
            Source::ModelScope => String::new(),
        },
        name: m.file,
        size: m.size,
        digest: Some(format!("sha256:{}", m.sha256)),
    })
}
pub async fn check_desktop(app: &Services) -> Result<Check> {
    let current = check().await?;
    lock(&app.db)?.installer.remember(&current)?;
    Ok(current)
}

pub async fn download_update(app: Shared, sha256: String) -> Result<Transfer> {
    let asset = approved(check_desktop(&app).await?, &sha256)?;
    download::enqueue(app, ID.into(), asset)
}

fn trusted(url: &Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url
            .host_str()
            .is_some_and(|host| host == "modelscope.cn" || host.ends_with(".modelscope.cn"))
}
fn action(batch: &Value, oid: &str, size: u64) -> Result<(Url, Option<HeaderValue>)> {
    let file = &batch["objects"][0];
    if file["oid"] != oid || file["size"] != size || !file["error"].is_null() {
        return Err(PACKAGE.into());
    }
    let download = &file["actions"]["download"];
    let url = Url::parse(download["href"].as_str().ok_or(PACKAGE)?)
        .ok()
        .filter(trusted)
        .ok_or(PACKAGE)?;
    // ModelScope issues a temporary per-object authorization even for a public repository.
    // Never cache it, forward arbitrary headers, or attach it to other destinations.
    let auth = match download["header"]
        .as_object()
        .and_then(|h| {
            h.iter()
                .find(|(k, _)| k.eq_ignore_ascii_case("authorization"))
        })
        .map_or(&Value::Null, |(_, value)| value)
    {
        Value::Null => None,
        Value::String(value) if url.host_str() == Some("lfs.modelscope.cn") => {
            let mut header = HeaderValue::from_str(value).map_err(|_| PACKAGE)?;
            header.set_sensitive(true);
            Some(header)
        }
        _ => return Err(PACKAGE.into()),
    };
    Ok((url, auth))
}

// Standard Git LFS batch API. Only resolve a short-lived transfer URL once a queue slot is free.
pub(crate) async fn modelscope_response(asset: &Asset) -> Result<Response> {
    const LFS: &str = "application/vnd.git-lfs+json";
    let client = Client::builder()
        .https_only(true)
        .user_agent(concat!("Jithub/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() < 5 && trusted(a.url()) {
                a.follow()
            } else {
                a.error(PACKAGE)
            }
        }))
        .build()
        .map_err(|_| PACKAGE)?;
    let oid = asset
        .digest
        .as_deref()
        .and_then(|s| s.strip_prefix("sha256:"))
        .ok_or(INVALID)?;
    let response = fetch_object(&client, oid, asset.size, LFS).await?;
    if matches!(response.status().as_u16(), 401 | 403) {
        // Request a fresh per-object grant once. Never retry with the rejected token.
        return fetch_object(&client, oid, asset.size, LFS).await;
    }
    Ok(response)
}

async fn fetch_object(client: &Client, oid: &str, size: u64, media: &str) -> Result<Response> {
    let batch = client
        .post(format!("{REPO}/info/lfs/objects/batch"))
        .header("Accept", media)
        .header("Content-Type", media)
        .json(
            &json!({"operation":"download", "transfers":["basic"], "ref":{"name":BRANCH},
                     "objects":[{"oid":oid, "size":size}]}),
        )
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .and_then(Response::error_for_status)
        .map_err(|_| PACKAGE)?;
    let body = crate::release::limited(batch).await?;
    let data: Value = serde_json::from_str(&body).map_err(|_| PACKAGE)?;
    let (url, auth) = action(&data, oid, size)?;
    let mut request = client.get(url);
    if let Some(auth) = auth {
        request = request.header(reqwest::header::AUTHORIZATION, auth);
    }
    request.send().await.map_err(|_| PACKAGE.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Value {
        json!({"version":"0.2.0", "target":"windows-x64", "size":4096, "sha256":"1".repeat(64),
            "file":"Jithub-0.2.0-windows-x64-Setup.exe", "notes":"测试", "publishedAt":"2026-12-18T00:00:00Z"})
    }
    fn parse(v: &Value) -> Result<Manifest> {
        Manifest::parse(v.to_string().as_bytes())
    }
    #[test]
    fn stable_newer_exact_package_only() {
        let check = |s| {
            parse(&fixture())
                .unwrap()
                .check(s, Source::ModelScope)
                .unwrap()
        };
        let digest = "1".repeat(64);
        assert!(approved(check("0.1.0"), &digest).is_ok());
        assert!(approved(check("0.1.0"), "changed").is_err());
        assert!(approved(check("0.2.0"), &digest).is_err());
        assert!(approved(check("0.10.0"), &digest).is_err());
        assert!(!check("0.1.0").release.matches_pointer(b"bad pointer"));
        for (k, v) in [
            ("version", json!("0.3.0-beta")),
            ("target", json!("windows-arm64")),
            ("file", json!("../run.exe")),
            ("file", json!("Jithub-0.2.0-windows-x64.zip")),
            ("file", json!("Jithub-0.3.0-windows-x64-Setup.exe")),
            ("sha256", json!("x".repeat(64))),
            ("size", json!(0)),
            ("size", json!(300000000)),
            ("url", json!("https://example.org/")),
            ("publishedAt", json!("invalid")),
        ] {
            let mut bad = fixture();
            bad[k] = v;
            assert!(parse(&bad).is_err());
        }
    }
    #[cfg(windows)]
    #[test]
    fn manifest_and_lfs_pointer_must_belong_to_the_same_tree() {
        let dir = tempfile::tempdir().unwrap();
        let repo = Repository::init_bare(dir.path()).unwrap();
        let manifest = fixture();
        let file = manifest["file"].as_str().unwrap();
        let json = repo.blob(manifest.to_string().as_bytes()).unwrap();
        let pointer = format!(
            "version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize 4096\n",
            "1".repeat(64)
        );
        let mut tree = repo.treebuilder(None).unwrap();
        tree.insert(INSTALLER_MANIFEST, json, 0o100644).unwrap();
        let read = |tree: &git2::TreeBuilder<'_>| {
            from_tree(&repo, &repo.find_tree(tree.write().unwrap()).unwrap())
        };
        assert!(read(&tree).is_err());
        for (content, mode, valid) in [
            (pointer.clone(), 0o100644, true),
            (pointer.replace("4096", "4097"), 0o100644, false),
            (pointer.replace("1111", "aaaa"), 0o100644, false),
            (pointer, 0o120000, false),
        ] {
            tree.insert(file, repo.blob(content.as_bytes()).unwrap(), mode)
                .unwrap();
            assert_eq!(read(&tree).is_ok(), valid);
        }
    }
    #[test]
    fn lfs_is_pinned_to_the_object_and_service() {
        let mut v = json!({"objects":[{"oid":"abc", "size":1024, "actions":{"download":{"href":"https://modelscope.cn/path"}}}]});
        assert!(action(&v, "abc", 1024).is_ok());
        assert!(action(&v, "other", 1024).is_err());
        assert!(action(&v, "abc", 1025).is_err());
        let mut issued = v.clone();
        issued["objects"][0]["actions"]["download"]["header"] = json!({"Authorization":"test"});
        assert!(action(&issued, "abc", 1024).is_err());
        issued["objects"][0]["actions"]["download"]["href"] =
            json!("https://lfs.modelscope.cn/file");
        let (_, auth) = action(&issued, "abc", 1024).unwrap();
        assert!(auth.unwrap().is_sensitive());
        issued["objects"][0]["actions"]["download"]["header"] = json!({"authorization":"test"});
        assert!(action(&issued, "abc", 1024)
            .unwrap()
            .1
            .unwrap()
            .is_sensitive());
        for url in [
            "https://notmodelscope.cn/",
            "http://modelscope.cn/",
            "file:///C:/",
            "https://modelscope.cn@localhost/",
            "https://modelscope.cn:444/",
        ] {
            v["objects"][0]["actions"]["download"]["href"] = json!(url);
            assert!(action(&v, "abc", 1024).is_err());
        }
    }
    #[cfg(windows)]
    #[tokio::test]
    #[ignore = "verifies the latest public update over Git and LFS after publication"]
    async fn live_update() {
        let m = read_latest().unwrap();
        let current = m.clone().check(VERSION, Source::ModelScope).unwrap();
        assert!(!current.available);
        assert_eq!(
            current.release.version,
            std::env::var("JITHUB_EXPECTED_VERSION").unwrap_or_else(|_| VERSION.into())
        );
        let sha = m.sha256.clone();
        let asset = approved(m.check("0.1.0", Source::ModelScope).unwrap(), &sha).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let app = crate::Services::open(":memory:".into(), dir.path().into(), move |t| {
            if matches!(t.status.as_str(), "complete" | "failed") {
                let _ = tx.send(t.clone());
            }
        })
        .unwrap();
        download::enqueue(app, ID.into(), asset).unwrap();
        let file = tokio::time::timeout(Duration::from_secs(120), rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(file.status, "complete", "{}", file.message);
        assert_eq!(file.digest, sha);
        assert_eq!(file.size, current.release.size);
        assert_eq!(file.name, current.release.file);
        assert!(std::fs::read(dir.path().join(&file.name))
            .unwrap()
            .starts_with(b"MZ"));
        println!(
            "{} up to date. Simulated 0.1.0 downloaded {} {} SHA-256 {}",
            VERSION, file.name, file.size, file.digest
        );
    }
    #[tokio::test]
    #[ignore = "checks the public GitHub API and the actual release asset, without fallback"]
    async fn live_github_update() {
        use sha2::{Digest, Sha256};
        let m = github::latest().await.unwrap();
        println!("GitHub {} {} {} {}", m.version, m.file, m.size, m.sha256);
        let sha = m.sha256.clone();
        let asset = approved(m.check("0.1.0", Source::GitHub).unwrap(), &sha).unwrap();
        let mut r = github_response(&asset).await.unwrap();
        assert_eq!(r.status(), 200);
        let mut hash = Sha256::new();
        let mut size = 0;
        while let Some(chunk) = r.chunk().await.unwrap() {
            size += chunk.len() as u64;
            assert!(size <= asset.size);
            hash.update(chunk);
        }
        assert_eq!(size, asset.size);
        assert_eq!(format!("{:x}", hash.finalize()), sha);
    }
    #[cfg(windows)]
    #[test]
    #[ignore = "reads the public Studio Git repository"]
    fn live_repository() {
        let dir = tempfile::tempdir().unwrap();
        let repo = Repository::init_bare(dir.path()).unwrap();
        let oid = fetch(&repo, "refs/heads/master").unwrap();
        let tree = repo.find_commit(oid).unwrap().tree().unwrap();
        assert!(tree.get_name("LICENSE").is_some());
        println!("Anonymous Git read {oid}");
    }
}
