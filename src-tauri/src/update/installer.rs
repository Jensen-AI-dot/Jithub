use super::{Check, Manifest, ID};
use crate::{
    store::{lock, Result, Storage},
    Shared,
};
use sha2::{Digest, Sha256};
use std::{
    fs::{File, OpenOptions},
    path::{Path, PathBuf},
};

const MISSING: &str = "找不到对应的 Jithub 安装包，请重新下载";
const INVALID: &str = "安装包校验失败，请重新下载";

// Only a manifest read by Rust from the update channel can authorize an installer.
#[derive(Default)]
pub(crate) struct Installer {
    available: Option<Manifest>,
    launching: bool,
}

impl Installer {
    pub(super) fn remember(&mut self, check: &Check) -> Result<()> {
        self.ensure_idle()?;
        self.available = check.available.then(|| check.release.clone());
        Ok(())
    }

    pub(crate) fn ensure_idle(&self) -> Result<()> {
        if self.launching {
            return Err("正在安装 Jithub 更新，请稍候".into());
        }
        Ok(())
    }
}

// A repeated download may have a numeric suffix assigned by download::finish.
fn matches_name(path: &Path, expected: &str) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    if name == expected {
        return true;
    }
    let Some((stem, ext @ ("exe" | "dmg"))) = expected.rsplit_once('.') else {
        return false;
    };
    name.strip_prefix(stem)
        .and_then(|tail| tail.strip_prefix(" ("))
        .and_then(|tail| tail.strip_suffix(&format!(").{ext}")))
        .and_then(|n| n.parse::<u16>().ok())
        .is_some_and(|n| (1..1000).contains(&n) && name == format!("{stem} ({n}).{ext}"))
}

fn prepare(db: &mut Storage, directory: &Path, id: i64) -> Result<(PathBuf, Manifest)> {
    db.installer.ensure_idle()?;
    let release = db
        .installer
        .available
        .as_ref()
        .ok_or("请先检查 Jithub 更新")?;
    let busy: bool = db
        .db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM transfers WHERE status IN ('queued','downloading'))",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if busy {
        return Err("请等待其他下载完成，或先在下载中心取消任务".into());
    }
    let path: String = db
        .db
        .query_row(
            "SELECT path FROM transfers WHERE id=?1 AND repo=?2 AND status='complete'
         AND done=size AND size=?3 AND digest=?4 AND path IS NOT NULL",
            rusqlite::params![id, ID, release.size, release.sha256],
            |row| row.get(0),
        )
        .map_err(|_| MISSING)?;
    let path = PathBuf::from(path);
    if !path.is_absolute()
        || path.parent() != Some(db.transfer(id)?.directory(directory))
        || !matches_name(&path, &release.file)
    {
        return Err(MISSING.into());
    }
    db.installer.launching = true;
    Ok((path, release.clone()))
}

fn verified_file(path: &Path, release: &Manifest) -> Result<File> {
    let mut opts = OpenOptions::new();
    opts.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::{
            FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ,
        };
        // Deny writes and renames from the start of validation until the installer is running.
        opts.share_mode(FILE_SHARE_READ)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    }
    #[cfg(target_os = "macos")]
    if path.symlink_metadata().map_err(|_| MISSING)?.is_symlink() {
        return Err(INVALID.into());
    }
    let mut file = opts.open(path).map_err(|_| MISSING)?;
    let metadata = file.metadata().map_err(|_| MISSING)?;
    if !metadata.is_file() || metadata.len() != release.size {
        return Err(INVALID.into());
    }
    let mut hash = Sha256::new();
    let size = std::io::copy(&mut file, &mut hash).map_err(|_| INVALID)?;
    if size != release.size || format!("{:x}", hash.finalize()) != release.sha256 {
        return Err(INVALID.into());
    }
    Ok(file)
}

pub async fn install_update(app: Shared, id: i64) -> Result<()> {
    let (path, release) = prepare(&mut *lock(&app.db)?, &app.queue.default_directory, id)?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _file = verified_file(&path, &release)?;
        crate::platform::launch_update(&path)
    })
    .await
    .unwrap_or_else(|_| Err("无法启动安装程序，请重试".into()));
    if result.is_err() {
        lock(&app.db)?.installer.launching = false;
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::update::Source;

    #[test]
    fn renamed_disk_images_keep_their_extension() {
        let expected = "Jithub-1.2.3-macos-x64.dmg";
        assert!(matches_name(
            Path::new("Jithub-1.2.3-macos-x64 (1).dmg"),
            expected
        ));
        assert!(!matches_name(
            Path::new("Jithub-1.2.3-macos-x64 (1).exe"),
            expected
        ));
        assert!(!matches_name(
            Path::new("Jithub-1.2.3-macos-x64 (0).dmg"),
            expected
        ));
    }

    #[tokio::test]
    async fn only_verified_current_update_can_launch_and_failed_checks_allow_retry() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let app = crate::Services::open(":memory:".into(), root.into(), |_| {}).unwrap();
        let data = [3u8; 1024];
        let m = Manifest {
            version: "1.0.0".into(),
            file: "Jithub-1.0.0-windows-x64-Setup.exe".into(),
            target: "windows-x64".into(),
            size: data.len() as u64,
            sha256: format!("{:x}", Sha256::digest(data)),
            published_at: "2026-12-19T00:00:00Z".into(),
            notes: String::new(),
        }
        .validate("windows-x64")
        .unwrap();
        let name = m.file.replace(".exe", " (2).exe");
        let custom = root.join("custom");
        std::fs::create_dir(&custom).unwrap();
        app.set_download_directory(&custom).await.unwrap();
        let path = custom.join(&name);
        let id = {
            let mut db = lock(&app.db).unwrap();
            let mut task = db.add(ID, &name, m.size).unwrap();
            db.set_download_directory(None).unwrap();
            task.done = m.size;
            task.status = "complete".into();
            task.digest = m.sha256.clone();
            let id = task.id;
            db.update(&task, path.to_str()).unwrap();
            assert!(prepare(&mut db, root, id).is_err());
            db.installer
                .remember(&m.clone().check("1.0.0", Source::GitHub).unwrap())
                .unwrap();
            assert!(prepare(&mut db, root, id).is_err());
            db.installer
                .remember(&m.clone().check("0.2.3", Source::GitHub).unwrap())
                .unwrap();
            for other in [
                root.join(&name),
                custom.join("other.exe"),
                custom.join("sub").join(&name),
                custom.join(m.file.replace(".exe", " (0).exe")),
            ] {
                db.update(&task, other.to_str()).unwrap();
                assert!(prepare(&mut db, root, id).is_err());
            }
            db.update(&task, path.to_str()).unwrap();
            db.db
                .execute("UPDATE transfers SET repo='test/app'", [])
                .unwrap();
            assert!(prepare(&mut db, root, id).is_err());
            db.db.execute("UPDATE transfers SET repo=?1", [ID]).unwrap();
            for status in ["cancelled", "failed", "downloading"] {
                task.status = status.into();
                db.update(&task, path.to_str()).unwrap();
                assert!(prepare(&mut db, root, id).is_err());
            }
            task.status = "complete".into();
            db.update(&task, path.to_str()).unwrap();
            let mut queued = db.add(ID, &m.file, m.size).unwrap();
            assert!(prepare(&mut db, root, id).is_err());
            queued.status = "cancelled".into();
            db.update(&queued, None).unwrap();
            id
        };
        assert_eq!(install_update(app.clone(), id).await.unwrap_err(), MISSING);
        std::fs::write(&path, [4u8; 1024]).unwrap();
        assert_eq!(install_update(app.clone(), id).await.unwrap_err(), INVALID);
        std::fs::write(&path, data).unwrap();
        let mut db = lock(&app.db).unwrap();
        let (approved, release) = prepare(&mut db, root, id).unwrap();
        assert_eq!(approved, path);
        let _file = verified_file(&path, &release).unwrap();
        assert!(prepare(&mut db, root, id).is_err());
        assert!(db.add(ID, &name, m.size).is_err());
        assert!(db.remove_transfer(id).is_err());
        #[cfg(windows)]
        assert!(std::fs::write(&path, data).is_err());
    }
}
