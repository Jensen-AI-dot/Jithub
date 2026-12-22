use crate::{
    platform,
    release::{approved, Asset},
    store::{lock, Result, Transfer},
};
use crate::{Services, Shared};
use reqwest::Client;
use sha2::{Digest, Sha256, Sha512};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tokio::{
    fs,
    io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt},
    sync::{oneshot, Semaphore},
};

#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    #[default]
    Github,
    Mirror,
}

enum Stop {
    Pause,
    Cancel,
}

pub struct Queue {
    pub default_directory: PathBuf,
    slots: Semaphore,
    tasks: Mutex<HashMap<i64, oneshot::Sender<Stop>>>,
}
impl Queue {
    pub fn new(directory: PathBuf) -> Self {
        Self {
            default_directory: directory,
            slots: Semaphore::new(2),
            tasks: Mutex::new(HashMap::new()),
        }
    }
}

impl Services {
    pub fn download_directory(&self) -> Result<PathBuf> {
        lock(&self.db)?.download_directory(&self.queue.default_directory)
    }

    pub async fn set_download_directory(&self, directory: &Path) -> Result<String> {
        let path = directory.to_str().ok_or("下载路径包含无法识别的字符")?;
        if !directory.is_absolute() {
            return Err("请选择有效的文件夹".into());
        }
        let reset = directory == self.queue.default_directory;
        if reset {
            fs::create_dir_all(directory)
                .await
                .map_err(|_| "无法创建默认下载目录")?;
        }
        // Check the same hard-link and Windows zone requirements as a real download.
        let probe =
            tempfile::tempdir_in(directory).map_err(|_| "无法写入该文件夹，请选择其他位置")?;
        let part = probe.path().join("test.part");
        fs::write(&part, [])
            .await
            .map_err(|_| "无法写入该文件夹，请选择其他位置")?;
        finish(probe.path(), &part, "test.zip").await?;
        lock(&self.db)?.set_download_directory((!reset).then_some(path))?;
        Ok(path.to_owned())
    }
}

fn verify(asset: &Asset, done: u64, hash: &str, sha512: Option<&str>) -> Result<()> {
    if asset.size != done {
        return Err("文件不完整，请重新下载".into());
    }
    if let Some(digest) = &asset.digest {
        let expected = match sha512 {
            Some(value) => format!("sha512:{value}"),
            None => format!("sha256:{hash}"),
        };
        if !digest.eq_ignore_ascii_case(&expected) {
            return Err("文件校验值与发布记录不一致，已丢弃临时文件".into());
        }
    }
    Ok(())
}

fn publish(app: &Services, t: &Transfer) {
    (app.notify)(t);
}
async fn stream(
    client: &Client,
    asset: &Asset,
    part: &mut fs::File,
    t: &mut Transfer,
    notify: impl Fn(&Transfer),
) -> Result<()> {
    let response = if t.repo == crate::update::ID && cfg!(target_os = "macos") {
        crate::update::github_response(asset).await?
    } else if t.repo == crate::update::ID {
        if !asset.url.is_empty() {
            if let Ok(response) = crate::update::github_response(asset).await {
                match save_response(response, asset, part, t, &notify).await {
                    Ok(()) => return Ok(()),
                    Err(StreamError::Local(e)) => return Err(e.into()),
                    Err(StreamError::Remote(_)) => {}
                }
            }
            // LFS is addressed by the exact digest and size approved on GitHub.
            // Never append bytes from a different attempt or retry a disk error.
            part.rewind().await.map_err(|_| "无法重置下载文件")?;
            part.set_len(0).await.map_err(|_| "无法重置下载文件")?;
            t.done = 0;
            t.message = "GitHub 下载未完成，正在从魔搭重新下载".into();
            notify(t);
        }
        crate::update::modelscope_response(asset).await?
    } else {
        let request = || {
            client
                .get(&asset.url)
                .header(reqwest::header::ACCEPT_ENCODING, "identity")
        };
        let net_error = "无法连接下载源，请检查网络后重试";
        if t.done > 0 {
            let response = request()
                .header(reqwest::header::RANGE, format!("bytes={}-", t.done))
                .send()
                .await
                .map_err(|_| net_error)?;
            if response.status() == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
                request().send().await.map_err(|_| net_error)?
            } else {
                response
            }
        } else {
            request().send().await.map_err(|_| net_error)?
        }
    };
    save_response(response, asset, part, t, &notify)
        .await
        .map_err(|e| match e {
            StreamError::Local(message) => message.into(),
            StreamError::Remote(message) => message,
        })
}

enum StreamError {
    Local(&'static str),
    Remote(String),
}

async fn save_response(
    mut response: reqwest::Response,
    asset: &Asset,
    part: &mut fs::File,
    t: &mut Transfer,
    notify: &impl Fn(&Transfer),
) -> std::result::Result<(), StreamError> {
    use StreamError::{Local, Remote};
    if !response.status().is_success() {
        return Err(Remote(format!(
            "下载失败（HTTP {}）",
            response.status().as_u16()
        )));
    }
    let partial = response.status() == reqwest::StatusCode::PARTIAL_CONTENT;
    let expected_len = if partial {
        asset.size - t.done
    } else {
        asset.size
    };
    if response.content_length().is_some_and(|n| n != expected_len) {
        return Err(Remote("下载源返回的文件大小与发行记录不符".into()));
    }
    let mut hash = Sha256::new();
    let mut extra = asset
        .digest
        .as_deref()
        .filter(|s| s.starts_with("sha512:"))
        .map(|_| Sha512::new());
    if partial {
        let range = format!("bytes {}-{}/{}", t.done, asset.size - 1, asset.size);
        if t.done == 0
            || asset.digest.is_none()
            || response
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                != Some(&range)
        {
            return Err(Remote("下载源返回的续传范围不符，未拼接文件".into()));
        }
        part.rewind().await.map_err(|_| Local("无法读取临时文件"))?;
        let mut buf = vec![0; 128 * 1024];
        let mut remaining = t.done;
        while remaining > 0 {
            let n = remaining.min(buf.len() as u64) as usize;
            part.read_exact(&mut buf[..n])
                .await
                .map_err(|_| Local("无法读取已下载部分"))?;
            hash.update(&buf[..n]);
            if let Some(h) = extra.as_mut() {
                h.update(&buf[..n]);
            }
            remaining -= n as u64;
        }
    } else if response.status() == reqwest::StatusCode::OK {
        if t.done > 0 {
            part.rewind().await.map_err(|_| Local("无法重置下载文件"))?;
            part.set_len(0)
                .await
                .map_err(|_| Local("无法重置下载文件"))?;
            t.done = 0;
            t.message = "服务器不支持续传，已从头下载".into();
            notify(t);
        }
    } else {
        return Err(Remote("下载源没有返回完整文件".into()));
    }
    let mut last = Instant::now();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| Remote("网络连接中断，请重试".into()))?
    {
        if t.done + chunk.len() as u64 > asset.size {
            return Err(Remote("下载文件超出预期大小".into()));
        }
        part.write_all(&chunk)
            .await
            .map_err(|_| Local("无法写入文件，请检查剩余空间"))?;
        hash.update(&chunk);
        if let Some(h) = extra.as_mut() {
            h.update(&chunk)
        }
        t.done += chunk.len() as u64;
        if last.elapsed() > Duration::from_millis(160) {
            notify(t);
            last = Instant::now();
        }
    }
    part.flush()
        .await
        .map_err(|_| Local("无法写入文件，请检查剩余空间"))?;
    part.sync_all()
        .await
        .map_err(|_| Local("无法保存下载文件"))?;
    if part
        .metadata()
        .await
        .map_err(|_| Local("无法检查下载文件"))?
        .len()
        != t.done
    {
        return Err(Local("本地文件大小异常，请重新下载"));
    }
    let checksum = format!("{:x}", hash.finalize());
    let sha512 = extra.map(|h| format!("{:x}", h.finalize()));
    verify(asset, t.done, &checksum, sha512.as_deref()).map_err(Remote)?;
    t.digest = checksum;
    Ok(())
}

// Never take a local path or remote URL from a resume command.
fn partial_path(q: &Queue, t: &Transfer) -> Result<PathBuf> {
    if t.token.len() != 32 || !t.token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("缺少续传记录，请重新选择文件".into());
    }
    Ok(t.directory(&q.default_directory)
        .join(format!(".jithub-{}.part", t.token)))
}

fn saved_bytes(q: &Queue, t: &Transfer) -> u64 {
    if t.expected.is_none() {
        return 0;
    }
    partial_path(q, t)
        .ok()
        .and_then(|p| p.symlink_metadata().ok())
        .filter(|m| m.is_file() && m.len() < t.size)
        .map_or(0, |m| m.len())
}

pub(crate) fn recover(store: &crate::store::Storage, q: &Queue) -> Result<()> {
    for mut t in store.history()? {
        if t.attempt > 0 && matches!(t.status.as_str(), "paused" | "failed") {
            let done = saved_bytes(q, &t);
            if done != t.done {
                t.done = done;
                store.update(&t, None)?;
            }
        }
    }
    Ok(())
}

// Reopen only an ordinary, unshared file. Never truncate a link to a different file.
fn open_partial(path: &Path, resume: bool) -> Result<fs::File> {
    let mut opts = std::fs::OpenOptions::new();
    opts.read(true).write(true);
    if resume && path.try_exists().map_err(|_| "无法检查临时文件")? {
        if !path.symlink_metadata().is_ok_and(|m| m.is_file()) {
            return Err("临时文件类型异常".into());
        }
    } else {
        opts.create_new(true);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::{
            FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ,
        };
        opts.share_mode(FILE_SHARE_READ)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    }
    let file = opts
        .open(path)
        .map_err(|_| "无法打开临时文件，请检查下载目录")?;
    let meta = file.metadata().map_err(|_| "无法读取临时文件属性")?;
    if !meta.is_file() {
        return Err("临时文件类型异常".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::{
            GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
        };
        let mut info = BY_HANDLE_FILE_INFORMATION::default();
        // SAFETY: file owns the open handle, and info is writable for this call.
        if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0
            || info.nNumberOfLinks != 1
            || info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
        {
            return Err("临时文件链接异常，请取消后重新下载".into());
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if meta.nlink() != 1 {
            return Err("临时文件链接异常，请取消后重新下载".into());
        }
    }
    Ok(fs::File::from_std(file))
}

fn stopped(
    t: &mut Transfer,
    signal: std::result::Result<Stop, oneshot::error::RecvError>,
) -> String {
    if matches!(signal, Ok(Stop::Pause)) {
        t.status = "paused".into();
        if t.expected.is_none() {
            "无发布校验值，继续时将从头下载".into()
        } else {
            String::new()
        }
    } else {
        t.status = "cancelled".into();
        "已取消".into()
    }
}

async fn run(
    app: &Services,
    t: &mut Transfer,
    asset: Asset,
    mut stop: oneshot::Receiver<Stop>,
) -> Result<PathBuf> {
    let q = &app.queue;
    let _permit = tokio::select! {
        signal=&mut stop=>return Err(stopped(t,signal)),
        p=q.slots.acquire()=>p.map_err(|_|"队列已关闭")?,
    };
    let directory = t.directory(&q.default_directory).to_owned();
    fs::create_dir_all(&directory)
        .await
        .map_err(|_| "无法创建下载目录")?;
    let part = if t.attempt > 0 {
        partial_path(q, t)?
    } else {
        directory.join(format!(
            ".jithub-{}-{}-{}.part",
            std::process::id(),
            t.id,
            t.created
        ))
    };
    let mut file = open_partial(&part, t.attempt > 1)?;
    let len = file
        .metadata()
        .await
        .map_err(|_| "无法读取临时文件属性")?
        .len();
    if len > 0 && (len >= asset.size || asset.digest.is_none()) {
        file.set_len(0).await.map_err(|_| "无法重置下载文件")?;
        t.done = 0;
    } else {
        t.done = len;
    }
    t.status = "downloading".into();
    lock(&app.db)?.update(t, None)?;
    publish(app, t);
    let result = tokio::select! {
        signal=&mut stop=>Err(stopped(t,signal)),
        x=stream(&app.client,&asset,&mut file,t,|progress|publish(app,progress))=>x,
    };
    // A cancelled asynchronous write may have reached disk before the event counter advanced.
    let _ = file.flush().await;
    drop(file);
    let outcome = match result {
        Ok(()) => finish(&directory, &part, &asset.name).await,
        Err(e) => Err(e),
    };
    if outcome.is_ok() || t.attempt == 0 || saved_bytes(q, t) == 0 {
        let _ = fs::remove_file(&part).await;
    }
    if outcome.is_ok() {
        t.message = if asset
            .digest
            .as_deref()
            .is_some_and(|s| s.starts_with("sha512:"))
        {
            "SHA-512 校验通过"
        } else if asset.digest.is_some() {
            "SHA-256 校验通过"
        } else {
            "GitHub 未提供校验值"
        }
        .into();
    }
    outcome
}

// Never replace a file the user already owns. Linking publishes only a fully written file.
async fn finish(directory: &Path, part: &Path, name: &str) -> Result<PathBuf> {
    // Keep Windows' Internet Zone warning on each new file, including installers.
    #[cfg(windows)]
    {
        let mut zone = part.as_os_str().to_os_string();
        zone.push(":Zone.Identifier");
        fs::write(zone, b"[ZoneTransfer]\r\nZoneId=3\r\n")
            .await
            .map_err(|_| "无法标记网络文件，请确认下载目录支持 NTFS 文件流")?;
    }
    let (base, ext) = name.rsplit_once('.').ok_or("文件名无效")?;
    for i in 0..1000 {
        let path = directory.join(if i == 0 {
            name.to_owned()
        } else {
            format!("{base} ({i}).{ext}")
        });
        match fs::hard_link(part, &path).await {
            Ok(_) => return Ok(path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return Err("无法保存，请确认下载文件夹支持硬链接并且有写入权限".into()),
        }
    }
    Err("同名文件过多".into())
}

fn select_source(asset: &mut Asset, mirror: bool) -> Result<()> {
    if mirror {
        asset.url = asset.mirror_url().ok_or("缺少有效的校验值，无法使用镜像")?;
    }
    Ok(())
}

pub fn start(app: Shared, repo: String, name: String, source: Source) -> Result<Transfer> {
    let store = lock(&app.db)?;
    let rel = approved(&app.releases, &repo)?;
    let mut asset = rel
        .assets
        .into_iter()
        .find(|a| a.name == name)
        .ok_or("此文件不在已确认的发布列表中")?;
    let mirror = matches!(source, Source::Mirror);
    select_source(&mut asset, mirror)?;
    let t = {
        let tx = store
            .db
            .unchecked_transaction()
            .map_err(|e| e.to_string())?;
        let mut t = store.add_download(&repo, &asset.name, asset.size, asset.digest.as_deref())?;
        store.pin(&mut t, rel.tag, asset.digest.clone(), mirror)?;
        tx.commit().map_err(|e| e.to_string())?;
        t
    };
    drop(store);
    schedule(app, t, asset)
}

pub async fn resume(app: Shared, id: i64, source: Option<Source>) -> Result<Transfer> {
    let mut t = lock(&app.db)?.transfer(id)?;
    if t.repo == crate::update::ID
        || t.attempt == 0
        || !matches!(t.status.as_str(), "paused" | "failed" | "cancelled")
    {
        return Err("此任务无法继续，请重新选择文件".into());
    }
    let external = lock(&app.db)?.require_external(&t.repo).is_ok();
    if external {
        let fresh = lock(&app.releases)?
            .get(&t.repo)
            .is_some_and(|(at, _)| at.elapsed() < Duration::from_secs(300));
        if !fresh {
            crate::repository::latest(&app, &t.repo)
                .await?
                .ok_or("未找到原任务的正式发行版")?;
        }
    } else {
        crate::release::release(t.repo.clone(), &app.client, &app.db, &app.releases).await?;
    }
    let mirror = source.map_or(t.mirror, |s| matches!(s, Source::Mirror));
    let asset = {
        let store = lock(&app.db)?;
        let rel = approved(&app.releases, &t.repo)?;
        let mut asset = rel
            .assets
            .into_iter()
            .find(|a| {
                rel.tag == t.tag && a.name == t.name && a.size == t.size && a.digest == t.expected
            })
            .ok_or(if t.status == "paused" {
                "版本、文件或校验值已变化，请取消暂停的任务后到详情页重新选择"
            } else {
                "版本、文件或校验值已变化，请到详情页重新选择"
            })?;
        select_source(&mut asset, mirror)?;
        store.requeue(&mut t, mirror)?;
        asset
    };
    schedule(app, t, asset)
}

// The self-updater retains its own manifest approval and source fallback.
pub(crate) fn enqueue(app: Shared, repo: String, asset: Asset) -> Result<Transfer> {
    let t = lock(&app.db)?.add(&repo, &asset.name, asset.size)?;
    schedule(app, t, asset)
}

fn schedule(app: Shared, mut t: Transfer, asset: Asset) -> Result<Transfer> {
    let (tx, rx) = oneshot::channel();
    lock(&app.queue.tasks)?.insert(t.id, tx);
    let queued = t.clone();
    tauri::async_runtime::spawn(async move {
        let result = run(&app, &mut t, asset, rx).await;
        let path = match result {
            Ok(path) => {
                t.status = "complete".into();
                if let Some(name) = path.file_name() {
                    t.name = name.to_string_lossy().into_owned();
                }
                Some(path.to_string_lossy().into_owned())
            }
            Err(e) => {
                if !matches!(t.status.as_str(), "paused" | "cancelled") {
                    t.status = "failed".into();
                }
                if t.status == "cancelled" {
                    discard(&app.queue, &t);
                }
                t.done = saved_bytes(&app.queue, &t);
                t.digest.clear();
                t.message = e;
                None
            }
        };
        if let Ok(mut tasks) = lock(&app.queue.tasks) {
            tasks.remove(&t.id);
        }
        if let Err(e) = lock(&app.db).and_then(|s| s.update(&t, path.as_deref())) {
            t.message = format!("记录保存失败，{e}")
        }
        publish(&app, &t);
    });
    Ok(queued)
}

fn discard(q: &Queue, t: &Transfer) {
    if let Ok(path) = partial_path(q, t) {
        let _ = std::fs::remove_file(path);
    }
}

pub fn remove(id: i64, app: &Services) -> Result<()> {
    let store = lock(&app.db)?;
    let t = store.transfer(id)?;
    store.remove_transfer(id)?;
    if t.status == "failed" {
        discard(&app.queue, &t);
    }
    Ok(())
}

pub fn pause(id: i64, app: &Services) -> Result<()> {
    let t = lock(&app.db)?.transfer(id)?;
    if t.attempt == 0 || t.repo == crate::update::ID {
        return Err("此任务不支持暂停".into());
    }
    let tx = lock(&app.queue.tasks)?
        .remove(&id)
        .ok_or("下载任务已结束")?;
    tx.send(Stop::Pause).map_err(|_| "下载任务已结束".into())
}

pub fn cancel(id: i64, app: &Services) -> Result<()> {
    if let Some(tx) = lock(&app.queue.tasks)?.remove(&id) {
        let _ = tx.send(Stop::Cancel);
        return Ok(());
    }
    let store = lock(&app.db)?;
    let mut t = store.transfer(id)?;
    if t.status == "paused" {
        t.status = "cancelled".into();
        t.message = "已取消".into();
        t.done = 0;
        store.update(&t, None)?;
        discard(&app.queue, &t);
        drop(store);
        publish(app, &t);
    }
    Ok(())
}
pub fn reveal(id: Option<i64>, db: &crate::store::Store, q: &Queue) -> Result<()> {
    if let Some(id) = id {
        let store = lock(db)?;
        let task = store.transfer(id)?;
        let path = PathBuf::from(
            store
                .db
                .query_row(
                    "SELECT path FROM transfers WHERE id=?1 AND status='complete'",
                    [id],
                    |r| r.get::<_, String>(0),
                )
                .map_err(|_| "未找到下载记录")?,
        );
        drop(store);
        if !path.is_absolute() || path.parent() != Some(task.directory(&q.default_directory)) {
            return Err("下载目录已变更".into());
        }
        platform::reveal(&path, true)
    } else {
        let directory = lock(db)?.download_directory(&q.default_directory)?;
        std::fs::create_dir_all(&directory).map_err(|_| "无法创建下载目录")?;
        platform::reveal(&directory, false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wrong_size_and_hash_fail() {
        let a = Asset {
            name: "a.zip".into(),
            url: String::new(),
            size: 9,
            digest: Some("sha256:abc".into()),
        };
        assert!(verify(&a, 9, "abc", None).is_ok());
        assert!(verify(&a, 9, "def", None).is_err());
        assert!(verify(&a, 3, "abc", None).is_err());
        let b = Asset {
            digest: Some("sha512:123".into()),
            ..a
        };
        assert!(verify(&b, 9, "abc", Some("123")).is_ok());
        assert!(verify(&b, 9, "abc", Some("abc")).is_err());
    }
    #[test]
    fn mirror_cannot_bypass_release_approval() {
        let dir = tempfile::tempdir().unwrap();
        let app = Services::open(":memory:".into(), dir.path().into(), |_| {}).unwrap();
        let id = "RamonUnch/AltSnap";
        let name = "test-win.zip";
        let request = || start(app.clone(), id.into(), name.into(), Source::Mirror);
        assert!(request().is_err());
        let mut rel = crate::release::Release {
            tag: "v1".into(),
            notes: String::new(),
            published: String::new(),
            held: false,
            fallback: false,
            status: "unknown".into(),
            assets: vec![Asset {
                name: name.into(),
                size: 10,
                digest: None,
                url: format!("https://github.com/{id}/releases/download/v1/{name}"),
            }],
        };
        let cache = |rel: &crate::release::Release, at| {
            lock(&app.releases)
                .unwrap()
                .insert(id.into(), (at, rel.clone()));
        };
        cache(&rel, Instant::now());
        assert!(request().is_err());
        rel.assets[0].digest = Some(format!("sha256:{}", "a".repeat(64)));
        rel.held = true;
        cache(&rel, Instant::now());
        assert!(request().is_err());
        rel.held = false;
        cache(&rel, Instant::now() - Duration::from_secs(901));
        assert!(request().is_err());
        cache(&rel, Instant::now());
        assert!(start(app.clone(), id.into(), "other.exe".into(), Source::Mirror).is_err());
        assert!(lock(&app.db).unwrap().history().unwrap().is_empty());
    }

    #[tokio::test]
    #[ignore = "downloads two public Windows packages into an isolated temporary directory"]
    async fn live_packages() {
        check_packages([
            ("RamonUnch/AltSnap", Source::Github),
            ("pbatard/rufus", Source::Github),
        ])
        .await;
    }

    #[tokio::test]
    #[ignore = "checks a public Windows download through the third-party mirror"]
    async fn live_mirror() {
        check_packages([("RamonUnch/AltSnap", Source::Mirror)]).await;
    }

    async fn check_packages<const N: usize>(packages: [(&str, Source); N]) {
        let dir = tempfile::tempdir().unwrap();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let app = Services::open(":memory:".into(), dir.path().into(), move |t| {
            if matches!(t.status.as_str(), "complete" | "failed" | "cancelled") {
                let _ = tx.send(t.clone());
            }
        })
        .unwrap();
        async fn completed(rx: &mut tokio::sync::mpsc::UnboundedReceiver<Transfer>) -> Transfer {
            tokio::time::timeout(Duration::from_secs(80), rx.recv())
                .await
                .unwrap()
                .unwrap()
        }
        for (id, source) in packages {
            let info = crate::release::release(id.into(), &app.client, &app.db, &app.releases)
                .await
                .unwrap();
            assert!(!info.held);
            let file = info
                .assets
                .iter()
                .find(|a| a.size < 10 * 1024 * 1024 && a.digest.is_some())
                .expect("small verified package");
            if id == "RamonUnch/AltSnap" {
                let job = start(app.clone(), id.into(), file.name.clone(), Source::Github).unwrap();
                cancel(job.id, &app).unwrap();
                let cancelled = completed(&mut rx).await;
                assert_eq!(cancelled.status, "cancelled");
                assert!(dir.path().read_dir().unwrap().next().is_none());
            }
            if matches!(source, Source::Mirror) {
                // Identical bytes with a mismatched release digest must never reach the target file.
                let mut invalid = info.clone();
                invalid
                    .assets
                    .iter_mut()
                    .find(|a| a.name == file.name)
                    .unwrap()
                    .digest = Some(format!("sha256:{}", "0".repeat(64)));
                lock(&app.releases)
                    .unwrap()
                    .insert(id.into(), (Instant::now(), invalid));
                start(app.clone(), id.into(), file.name.clone(), Source::Mirror).unwrap();
                let failed = completed(&mut rx).await;
                assert_eq!(failed.status, "failed");
                assert!(failed.message.contains("校验值"), "{}", failed.message);
                assert!(dir.path().read_dir().unwrap().next().is_none());
                lock(&app.releases)
                    .unwrap()
                    .insert(id.into(), (Instant::now(), info.clone()));
            }
            start(app.clone(), id.into(), file.name.clone(), source).unwrap();
            let saved = completed(&mut rx).await;
            assert_eq!(saved.status, "complete", "{}", saved.message);
            let data = std::fs::read(dir.path().join(&saved.name)).unwrap();
            assert_eq!(data.len() as u64, file.size);
            assert_eq!(format!("{:x}", Sha256::digest(&data)), saved.digest);
            println!(
                "{id} {} {} {} {}",
                info.status, saved.name, saved.size, saved.message
            );
        }
    }
    #[tokio::test]
    async fn preserve_existing_file() {
        let dir = std::env::temp_dir().join(format!(
            "jithub-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).await.unwrap();
        let part = dir.join("part");
        let old = dir.join("test.zip");
        fs::write(&old, b"one").await.unwrap();
        fs::write(&part, b"two").await.unwrap();
        let path = finish(&dir, &part, "test.zip").await.unwrap();
        assert_eq!(fs::read(&old).await.unwrap(), b"one");
        assert_eq!(fs::read(&path).await.unwrap(), b"two");
        #[cfg(windows)]
        assert_eq!(
            fs::read(format!("{}:Zone.Identifier", path.display()))
                .await
                .unwrap(),
            b"[ZoneTransfer]\r\nZoneId=3\r\n"
        );
        for p in [old, part, path] {
            fs::remove_file(p).await.unwrap();
        }
        fs::remove_dir(dir).await.unwrap();
    }
}

#[cfg(test)]
#[path = "download_tests.rs"]
mod resume_tests;
