use super::*;
use crate::release::Release;
use std::{
    io::{Read, Write},
    net::TcpListener,
};

const REPO: &str = "rustdesk/rustdesk";

#[tokio::test]
async fn public_installers_are_pinned_and_resume_only_while_matching() {
    let dir = tempfile::tempdir().unwrap();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let app = Services::open(":memory:".into(), dir.path().into(), move |t| {
        tx.send(t.clone()).unwrap();
    })
    .unwrap();
    let _slots = app.queue.slots.acquire_many(2).await.unwrap();
    let repo = "outside/demo";
    let mut asset = sample();
    asset.name = "demo-setup.exe".into();
    asset.url = format!(
        "https://github.com/{repo}/releases/download/v1/{}",
        asset.name
    );
    let begin = |name: &str| start(app.clone(), repo.into(), name.into(), Source::Github);
    assert!(begin(&asset.name).is_err());
    let cache = |tag: &str, held: bool| {
        lock(&app.releases).unwrap().insert(
            repo.into(),
            (
                Instant::now(),
                Release {
                    tag: tag.into(),
                    notes: String::new(),
                    published: String::new(),
                    assets: vec![asset.clone()],
                    held,
                    fallback: false,
                    status: "unlisted".into(),
                },
            ),
        );
    };
    cache("v1", true);
    assert!(begin(&asset.name).is_err());
    cache("v1", false);
    assert!(begin("other-setup.exe").is_err());
    let task = begin(&asset.name).unwrap();
    assert_eq!(task.expected, asset.digest);
    assert!(begin(&asset.name).is_err());
    assert!(lock(&app.db).unwrap().favorite(repo, true).is_err());
    pause(task.id, &app).unwrap();
    assert_eq!(rx.recv().await.unwrap().status, "paused");
    cache("v2", false);
    assert!(resume(app.clone(), task.id, None).await.is_err());
    cache("v1", false);
    assert_eq!(resume(app.clone(), task.id, None).await.unwrap().attempt, 2);
    cancel(task.id, &app).unwrap();
    assert_eq!(rx.recv().await.unwrap().status, "cancelled");
}

#[cfg(windows)]
#[tokio::test]
#[ignore = "downloads a public Windows release into an isolated temporary folder, never runs it"]
async fn live_public_installer_download() {
    let dir = tempfile::tempdir().unwrap();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let app = Services::open(":memory:".into(), dir.path().into(), move |t| {
        let _ = tx.send(t.clone());
    })
    .unwrap();
    let repo = "Jensen-AI-dot/Jithub";
    assert!(lock(&app.db).unwrap().require_directory(repo).is_err());
    let version = crate::repository::latest(&app, repo)
        .await
        .unwrap()
        .unwrap();
    let payload = serde_json::to_value(version).unwrap();
    let name = payload["assets"][0]["name"]
        .as_str()
        .expect("matching installer");
    assert!(name.ends_with("-Setup.exe"));
    let task = start(app.clone(), repo.into(), name.into(), Source::Github).unwrap();
    while let Ok(Some(event)) = tokio::time::timeout(Duration::from_secs(60), rx.recv()).await {
        if event.status == "downloading" {
            continue;
        }
        assert_eq!(event.status, "complete", "{}", event.message);
        let file = fs::read(dir.path().join(name)).await.unwrap();
        assert_eq!(file.len() as u64, task.size);
        assert_eq!(
            task.expected.unwrap(),
            format!("sha256:{:x}", Sha256::digest(file))
        );
        println!("{} {} {}", name, event.size, event.message);
        return;
    }
    panic!("download did not complete")
}

fn sample() -> Asset {
    Asset {
        name: "sample.zip".into(),
        url: format!("https://github.com/{REPO}/releases/download/v1/sample.zip"),
        size: 9,
        digest: Some(format!("sha256:{:x}", Sha256::digest(b"123456789"))),
    }
}

fn approve(app: &Services, tag: &str, asset: Asset, held: bool) {
    lock(&app.releases).unwrap().insert(
        REPO.into(),
        (
            Instant::now(),
            Release {
                tag: tag.into(),
                notes: String::new(),
                published: String::new(),
                assets: vec![asset],
                held,
                fallback: false,
                status: "unknown".into(),
            },
        ),
    );
}

#[tokio::test]
async fn download_directory_persists_and_rejects_invalid_choices() {
    let root = tempfile::tempdir().unwrap();
    let db = root.path().join("test.db");
    let default = root.path().join("Jithub");
    let custom = root.path().join("安装 包");
    std::fs::create_dir(&custom).unwrap();
    let open = || Services::open(db.clone(), default.clone(), |_| {}).unwrap();
    let app = open();
    assert_eq!(app.download_directory().unwrap(), default);
    app.set_download_directory(&custom).await.unwrap();
    assert!(std::fs::read_dir(&custom).unwrap().next().is_none());
    assert!(app.set_download_directory(&db).await.is_err());
    assert!(app
        .set_download_directory(Path::new("relative"))
        .await
        .is_err());
    drop(app);
    let app = open();
    assert_eq!(
        app.startup().unwrap().machine.directory,
        custom.to_str().unwrap()
    );
    let t = lock(&app.db).unwrap().add(REPO, "a.zip", 5).unwrap();
    app.set_download_directory(&default).await.unwrap();
    drop(app);
    let app = open();
    assert_eq!(app.download_directory().unwrap(), default);
    let store = lock(&app.db).unwrap();
    assert_eq!(store.transfer(t.id).unwrap().directory(&default), custom);
    assert_eq!(
        store.add(REPO, "b.zip", 5).unwrap().directory(&default),
        default
    );
}

#[tokio::test]
async fn queued_pause_restart_pinned_switch_and_cancel() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("test.db");
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let app = Services::open(db.clone(), dir.path().into(), move |t| {
        tx.send(t.clone()).unwrap();
    })
    .unwrap();
    let slots = app.queue.slots.acquire_many(2).await.unwrap();
    let file = sample();
    approve(&app, "v1", file.clone(), false);
    let job = start(app.clone(), REPO.into(), file.name.clone(), Source::Github).unwrap();
    pause(job.id, &app).unwrap();
    let mut t = tokio::time::timeout(Duration::from_secs(3), rx.recv())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(t.status, "paused");
    assert!(start(app.clone(), REPO.into(), file.name.clone(), Source::Github).is_err());
    assert!(lock(&app.db).unwrap().remove_transfer(t.id).is_err());
    let path = partial_path(&app.queue, &t).unwrap();
    fs::write(&path, b"1234").await.unwrap();
    t.status = "downloading".into();
    lock(&app.db).unwrap().update(&t, None).unwrap();
    // Simulate the v0.5.0 schema with an interrupted download in the default folder.
    lock(&app.db)
        .unwrap()
        .db
        .execute_batch("ALTER TABLE transfers DROP COLUMN directory; DROP TABLE settings;")
        .unwrap();
    drop(slots);
    drop(app);

    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let app = Services::open(db, dir.path().into(), move |t| {
        tx.send(t.clone()).unwrap();
    })
    .unwrap();
    let _slots = app.queue.slots.acquire_many(2).await.unwrap();
    let other = dir.path().join("other");
    std::fs::create_dir(&other).unwrap();
    app.set_download_directory(&other).await.unwrap();
    let old = app.startup().unwrap().history.pop().unwrap();
    assert_eq!((&*old.status, old.done), ("paused", 4));
    for (tag, other, held) in [
        ("v2", file.clone(), false),
        (
            "v1",
            Asset {
                size: 10,
                ..file.clone()
            },
            false,
        ),
        (
            "v1",
            Asset {
                digest: None,
                ..file.clone()
            },
            false,
        ),
        (
            "v1",
            Asset {
                name: "other.zip".into(),
                ..file.clone()
            },
            false,
        ),
        (
            "v1",
            Asset {
                digest: Some(format!("sha256:{}", "0".repeat(64))),
                ..file.clone()
            },
            false,
        ),
        ("v1", file.clone(), true),
    ] {
        approve(&app, tag, other, held);
        assert!(resume(app.clone(), t.id, None).await.is_err());
        assert_eq!(fs::read(&path).await.unwrap(), b"1234");
    }
    approve(&app, "v1", file, false);
    let next = resume(app.clone(), t.id, Some(Source::Mirror))
        .await
        .unwrap();
    assert_eq!(
        (next.id, next.done, next.attempt, next.mirror),
        (t.id, 4, 2, true)
    );
    assert!(resume(app.clone(), t.id, None).await.is_err());
    cancel(t.id, &app).unwrap();
    let end = tokio::time::timeout(Duration::from_secs(3), rx.recv())
        .await
        .unwrap()
        .unwrap();
    assert_eq!(end.status, "cancelled");
    assert!(!path.exists());
    assert_eq!(app.startup().unwrap().history.len(), 1);
}

#[tokio::test]
async fn range_handling_and_full_file_verification() {
    let dir = tempfile::tempdir().unwrap();
    let app = Services::open(":memory:".into(), dir.path().into(), |_| {}).unwrap();
    let job = lock(&app.db).unwrap().add(REPO, "sample.zip", 9).unwrap();
    let client = Client::builder().no_proxy().build().unwrap();
    for (status, range, body, ok) in [
        (206, "bytes 4-8/9", "56789", true),
        (200, "", "123456789", true),
        (200, "", "wrong", false),
        (206, "bytes 2-6/9", "56789", false),
        (206, "bytes 4-8/10", "56789", false),
        (206, "", "56789", false),
        (206, "bytes 4-8/9", "abcde", false),
        (206, "bytes 4-8/9", "5678", false),
        (206, "bytes 4-8/9", "567890", false),
    ] {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut a = sample();
        a.url = format!("http://{}/asset", server.local_addr().unwrap());
        if status == 200 {
            a.digest = Some(format!("sha512:{:x}", Sha512::digest(b"123456789")));
        }
        let listener = std::thread::spawn(move || {
            let (mut s, request) = accept(&server);
            let header = if range.is_empty() {
                String::new()
            } else {
                format!("Content-Range: {range}\r\n")
            };
            write!(s,"HTTP/1.1 {status} OK\r\n{header}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
            request
        });
        let mut part = fs::File::from_std(tempfile::tempfile_in(dir.path()).unwrap());
        part.write_all(b"1234").await.unwrap();
        let mut t = job.clone();
        t.done = 4;
        let result = stream(&client, &a, &mut part, &mut t, |_| {}).await;
        assert!(listener.join().unwrap().contains("range: bytes=4-"));
        assert_eq!(result.is_ok(), ok, "{status} {range} {body} {result:?}");
        if status == 200 && !ok {
            assert_eq!(part.metadata().await.unwrap().len(), 4);
            assert_eq!(t.done, 4);
        }
        if ok {
            assert_eq!(t.digest, format!("{:x}", Sha256::digest(b"123456789")));
            assert_eq!(part.metadata().await.unwrap().len(), 9);
        }
    }
}
fn accept(server: &TcpListener) -> (std::net::TcpStream, String) {
    let (mut s, _) = server.accept().unwrap();
    let mut data = [0; 4096];
    let mut used = 0;
    while !data[..used].ends_with(b"\r\n\r\n") {
        let n = s.read(&mut data[used..]).unwrap();
        assert!(n > 0);
        used += n;
    }

    (
        s,
        String::from_utf8_lossy(&data[..used]).to_ascii_lowercase(),
    )
}

#[tokio::test]
async fn interrupted_download_resumes_to_a_verified_non_overwriting_file() {
    for should_pause in [true, false] {
        let dir = tempfile::tempdir().unwrap();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let mut app = Services::open(":memory:".into(), dir.path().into(), move |t| {
            tx.send(t.clone()).unwrap();
        })
        .unwrap();
        std::sync::Arc::get_mut(&mut app).unwrap().client =
            Client::builder().no_proxy().build().unwrap();
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let mut file = sample();
        file.url = format!("http://{}/asset", server.local_addr().unwrap());
        approve(&app, "v1", file.clone(), false);
        let (release, wait) = std::sync::mpsc::channel();
        let worker = std::thread::spawn(move || {
            let (mut conn, req) = accept(&server);
            assert!(!req.contains("range:"));
            conn.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 9\r\nConnection: close\r\n\r\n")
                .unwrap();
            std::thread::sleep(Duration::from_millis(300));
            conn.write_all(b"1234").unwrap();
            if should_pause {
                wait.recv_timeout(Duration::from_secs(5)).unwrap();
            }
            drop(conn);
            let (mut conn, req) = accept(&server);
            assert!(req.contains("range: bytes=4-"));
            conn.write_all(b"HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 4-8/9\r\nContent-Length: 5\r\nConnection: close\r\n\r\n56789").unwrap();
        });
        let location = dir.path().join("新下载");
        std::fs::create_dir(&location).unwrap();
        app.set_download_directory(&location).await.unwrap();
        fs::write(location.join(&file.name), b"existing")
            .await
            .unwrap();
        let task = start(app.clone(), REPO.into(), file.name.clone(), Source::Github).unwrap();
        assert!(serde_json::to_value(&task).unwrap().get("token").is_none());
        let part = partial_path(&app.queue, &task).unwrap();
        app.set_download_directory(dir.path()).await.unwrap();
        let saved = loop {
            let event = tokio::time::timeout(Duration::from_secs(5), rx.recv())
                .await
                .unwrap()
                .unwrap();
            if event.status != "downloading" {
                break event;
            }
            if should_pause && event.done == 4 {
                pause(task.id, &app).unwrap();
            }
        };
        assert_eq!(saved.status, if should_pause { "paused" } else { "failed" });
        if should_pause {
            release.send(()).unwrap();
        }
        assert_eq!(saved.done, 4);
        assert_eq!(fs::read(&part).await.unwrap(), b"1234");
        let next = resume(app.clone(), task.id, None).await.unwrap();
        assert_eq!(next.attempt, 2);
        let final_task = loop {
            let event = tokio::time::timeout(Duration::from_secs(5), rx.recv())
                .await
                .unwrap()
                .unwrap();
            if event.status != "downloading" {
                break event;
            }
        };
        worker.join().unwrap();
        assert_eq!(final_task.status, "complete", "{}", final_task.message);
        assert_eq!(final_task.name, "sample (1).zip");
        assert!(!part.exists());
        remove(task.id, &app).unwrap();
        assert!(app.startup().unwrap().history.is_empty());
        assert_eq!(
            fs::read(location.join(final_task.name)).await.unwrap(),
            b"123456789"
        );
        assert_eq!(
            fs::read(location.join(file.name)).await.unwrap(),
            b"existing"
        );
    }
}

#[test]
fn partial_files_cannot_overwrite_hard_links() {
    let dir = tempfile::tempdir().unwrap();
    let original = dir.path().join("original");
    std::fs::write(&original, b"mine").unwrap();
    let link = dir.path().join("link.part");
    std::fs::hard_link(&original, &link).unwrap();
    assert!(open_partial(&link, true).is_err());
    assert_eq!(std::fs::read(original).unwrap(), b"mine");
}
#[tokio::test]
async fn rejected_range_gets_one_clean_full_request() {
    let server = TcpListener::bind("127.0.0.1:0").unwrap();
    let mut file = sample();
    file.url = format!("http://{}/asset", server.local_addr().unwrap());
    let worker = std::thread::spawn(move || {
        let (mut conn, req) = accept(&server);
        assert!(req.contains("range: bytes=4-"));
        conn.write_all(
            b"HTTP/1.1 416 Range Not Satisfiable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        )
        .unwrap();
        drop(conn);
        let (mut conn, req) = accept(&server);
        assert!(!req.contains("range:"));
        conn.write_all(
            b"HTTP/1.1 200 OK\r\nContent-Length: 9\r\nConnection: close\r\n\r\n123456789",
        )
        .unwrap();
    });
    let dir = tempfile::tempdir().unwrap();
    let app = Services::open(":memory:".into(), dir.path().into(), |_| {}).unwrap();
    let mut t = lock(&app.db).unwrap().add(REPO, "sample.zip", 9).unwrap();
    let mut part = fs::File::from_std(tempfile::tempfile_in(dir.path()).unwrap());
    part.write_all(b"abcd").await.unwrap();
    t.done = 4;
    let client = Client::builder().no_proxy().build().unwrap();
    stream(&client, &file, &mut part, &mut t, |_| {})
        .await
        .unwrap();
    worker.join().unwrap();
    part.rewind().await.unwrap();
    let mut data = vec![];
    part.read_to_end(&mut data).await.unwrap();
    assert_eq!(data, b"123456789");
}

#[tokio::test]
async fn unverified_and_legacy_jobs_cannot_use_a_mirror_or_append() {
    let dir = tempfile::tempdir().unwrap();
    let app = Services::open(":memory:".into(), dir.path().into(), |_| {}).unwrap();
    let mut file = sample();
    file.digest = None;
    approve(&app, "v1", file, false);
    let mut job = lock(&app.db).unwrap().add(REPO, "sample.zip", 9).unwrap();
    job.status = "failed".into();
    lock(&app.db).unwrap().update(&job, None).unwrap();
    assert!(resume(app.clone(), job.id, None).await.is_err());
    lock(&app.db)
        .unwrap()
        .pin(&mut job, "v1".into(), None, false)
        .unwrap();
    let path = partial_path(&app.queue, &job).unwrap();
    fs::write(&path, b"1234").await.unwrap();
    assert_eq!(saved_bytes(&app.queue, &job), 0);
    assert!(resume(app.clone(), job.id, Some(Source::Mirror))
        .await
        .is_err());
    remove(job.id, &app).unwrap();
    assert!(!path.exists());
}
