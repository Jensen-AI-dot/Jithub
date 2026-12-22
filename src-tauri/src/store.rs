use crate::{Platform, PLATFORM};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub type Result<T> = std::result::Result<T, String>;
pub const SEED: &str = include_str!("../../data/catalog.json");
pub const PRACTICAL: &str = include_str!("../../data/practical.json");
pub const ADDITIONS: &str = include_str!("../../data/windows.json");

// Only this bundled index can add projects. A monthly refresh cannot grant access.
fn projects() -> &'static BTreeMap<String, Vec<String>> {
    static PROJECTS: std::sync::LazyLock<BTreeMap<String, Vec<String>>> =
        std::sync::LazyLock::new(|| {
            serde_json::from_str(include_str!("../../data/projects.json")).expect("project index")
        });
    &PROJECTS
}

pub(crate) fn is_project(repo: &str) -> bool {
    projects().contains_key(repo)
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub generated_at: String,
    pub apps: Vec<Value>,
    #[serde(skip_deserializing)]
    pub platforms: BTreeMap<String, Vec<Platform>>,
}

pub fn valid_repo(id: &str) -> bool {
    let Some((owner, name)) = id.split_once('/') else {
        return false;
    };
    [owner, name].iter().all(|s| {
        !s.is_empty()
            && s.len() <= 120
            && !s.starts_with('.')
            && s.bytes()
                .all(|ch| ch.is_ascii_alphanumeric() || b"-_.".contains(&ch))
    })
}

fn valid_timestamp(value: &str) -> bool {
    // Only fixed-width UTC values sort chronologically as text.
    value.len() == 24
        && value.ends_with('Z')
        && value.as_bytes()[10] == b'T'
        && time::OffsetDateTime::parse(value, &time::format_description::well_known::Rfc3339)
            .is_ok()
}

pub fn parse(data: &str) -> Result<Catalog> {
    parse_for(data, PLATFORM)
}

pub(crate) fn parse_for(data: &str, platform: Platform) -> Result<Catalog> {
    let mut catalog: Catalog = serde_json::from_str(data).map_err(|_| "目录格式无效")?;
    let mut seen = HashMap::new();
    catalog.apps.retain(|a| {
        let Some(id) = a["fullName"].as_str() else {
            return false;
        };
        let Some((owner, name)) = id.split_once('/') else {
            return false;
        };
        let valid = valid_repo(id)
            && a["owner"] == owner
            && a["name"] == name
            && a["stars"].is_u64()
            && a["license"].is_string()
            && a["description"].is_string()
            && a["pushedAt"].is_string()
            && ["language", "icon", "version"]
                .iter()
                .all(|&key| a[key].is_null() || a[key].is_string())
            && (a["screenshots"].is_null()
                || a["screenshots"]
                    .as_array()
                    .is_some_and(|images| images.iter().all(Value::is_string)))
            && a["topics"]
                .as_array()
                .is_some_and(|ts| ts.iter().all(Value::is_string));
        if !valid {
            return false;
        }
        // Record compatibility before filtering, but only keep local apps for require().
        let mut keep = false;
        for (os, key) in [(Platform::Windows, "windows"), (Platform::Macos, "macos")] {
            let file = &a["downloads"][key];
            if file["file"] == true
                && file["size"].is_u64()
                && file["name"].is_string()
                && file["url"].as_str().is_some_and(|url| {
                    url.starts_with(&format!("https://github.com/{id}/releases/download/"))
                })
            {
                let (_, supported) = seen
                    .entry(id.to_ascii_lowercase())
                    .or_insert_with(|| (id.to_owned(), Vec::new()));
                if !supported.contains(&os) {
                    supported.push(os);
                    keep |= os == platform;
                }
            }
        }
        keep
    });
    if catalog.apps.is_empty() || !valid_timestamp(&catalog.generated_at) {
        return Err("未找到适用于当前系统的有效目录".into());
    }
    catalog.platforms = seen.into_values().collect();
    Ok(catalog)
}

// Only bundled data can assign Scoop manifests or GitHub selection metadata.
fn merged(mut catalog: Catalog, platform: Platform) -> Result<Catalog> {
    let mut index = HashMap::new();
    for (i, a) in catalog.apps.iter_mut().enumerate() {
        if let Some(fields) = a.as_object_mut() {
            for field in [
                "manifest",
                "title",
                "summary",
                "localCategory",
                "projectIssue",
                "github",
                "community",
                "reference",
                "practical",
                "access",
            ] {
                fields.remove(field);
            }
        }
        index.insert(a["fullName"].as_str().unwrap().to_ascii_lowercase(), i);
    }
    let names: HashMap<_, _> = catalog
        .platforms
        .keys()
        .map(|id| (id.to_ascii_lowercase(), id.clone()))
        .collect();
    for mut app in parse_for(ADDITIONS, Platform::Windows)?.apps {
        let repo = app["fullName"].as_str().unwrap();
        let id = repo.to_ascii_lowercase();
        let name = names.get(&id).cloned().unwrap_or_else(|| repo.to_owned());
        let supported = catalog.platforms.entry(name).or_default();
        if !supported.contains(&Platform::Windows) {
            supported.insert(0, Platform::Windows);
        }
        if platform == Platform::Macos {
            continue;
        }
        app["localCategory"] = app["categories"][0].clone();
        if let Some(&i) = index.get(&id) {
            for field in ["title", "summary", "localCategory"] {
                catalog.apps[i][field] = app[field].clone();
            }
        } else {
            catalog.apps.push(app);
        }
    }
    let picks: Vec<Value> =
        serde_json::from_str(include_str!("../../data/github.json")).map_err(|e| e.to_string())?;
    let practical: Vec<Value> = serde_json::from_str(PRACTICAL).map_err(|e| e.to_string())?;
    for app in picks.into_iter().chain(practical) {
        let repo = app["fullName"].as_str().ok_or("缺少 GitHub 仓库名")?;
        let id = repo.to_ascii_lowercase();
        let name = names.get(&id).cloned().unwrap_or_else(|| repo.to_owned());
        let supported = catalog.platforms.entry(name).or_default();
        // Guides have no installer on either platform. Never infer support from stars.
        for (os, key) in [(Platform::Windows, "windows"), (Platform::Macos, "macos")] {
            if app["downloads"][key]["file"] == true && !supported.contains(&os) {
                supported.push(os);
            }
        }
        if let Some(&i) = index.get(&id) {
            if app["practical"].is_string() {
                // Keep the upstream safety policy and package when it joins GetFoss.
                for field in ["title", "summary", "localCategory"] {
                    catalog.apps[i][field] = app[field].clone();
                }
                continue;
            }
            for field in [
                "title",
                "summary",
                "localCategory",
                "github",
                "community",
                "reference",
            ] {
                catalog.apps[i][field] = app[field].clone();
            }
            if catalog.apps[i]["downloads"].is_null() {
                catalog.apps[i]["access"] = app["access"].clone();
            }
        } else if app["access"].is_string() || supported.contains(&platform) {
            catalog.apps.push(app);
        }
    }
    Ok(catalog)
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    pub id: i64,
    pub repo: String,
    pub name: String,
    pub size: u64,
    pub done: u64,
    pub status: String,
    pub message: String,
    pub created: i64,
    pub digest: String,
    pub tag: String,
    pub expected: Option<String>,
    pub mirror: bool,
    pub attempt: u32,
    #[serde(skip)]
    pub(crate) token: String,
    #[serde(skip)]
    directory: Option<PathBuf>,
}

impl Transfer {
    pub(crate) fn directory<'a>(&'a self, default: &'a Path) -> &'a Path {
        self.directory.as_deref().unwrap_or(default)
    }
}

pub struct Storage {
    pub db: Connection,
    pub catalog: Catalog,
    // Session-only approval, protected by the same mutex as transfer creation.
    pub(crate) installer: crate::update::Installer,
}

impl Storage {
    pub fn new(db: Connection) -> Result<Self> {
        db.execute_batch("PRAGMA busy_timeout=3000;
          PRAGMA foreign_keys=ON;
          CREATE TABLE IF NOT EXISTS saved(repo TEXT PRIMARY KEY, added INTEGER NOT NULL DEFAULT (unixepoch()));
          CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS cache(id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
          -- Old thumbnails can contain owner avatars and have no provenance.
          CREATE TABLE IF NOT EXISTS project_icons(repo TEXT PRIMARY KEY COLLATE NOCASE, webp BLOB NOT NULL, checked INTEGER NOT NULL DEFAULT (unixepoch()));
          DROP TABLE IF EXISTS monthly_icons;
          CREATE TABLE IF NOT EXISTS readmes(repo TEXT PRIMARY KEY,body TEXT NOT NULL,path TEXT NOT NULL,clipped INTEGER NOT NULL,stamp INTEGER NOT NULL);
          CREATE TABLE IF NOT EXISTS readme_zh(repo TEXT PRIMARY KEY,revision TEXT NOT NULL,translations TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS software_history(
            id INTEGER PRIMARY KEY, repo TEXT NOT NULL, operation TEXT NOT NULL, version TEXT NOT NULL,
            error TEXT NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch()));
          CREATE TABLE IF NOT EXISTS transfers(id INTEGER PRIMARY KEY AUTOINCREMENT, repo TEXT NOT NULL, name TEXT NOT NULL,
            size INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, message TEXT NOT NULL DEFAULT '',
            created INTEGER NOT NULL DEFAULT (unixepoch()), digest TEXT NOT NULL DEFAULT '', path TEXT);
          CREATE TABLE IF NOT EXISTS transfer_files(
            id INTEGER PRIMARY KEY REFERENCES transfers(id) ON DELETE CASCADE,
            tag TEXT NOT NULL, expected TEXT, mirror INTEGER NOT NULL, attempt INTEGER NOT NULL,
            token TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))));
          UPDATE transfers SET status='paused',message='上次下载已中断'
            WHERE status IN ('queued','downloading') AND id IN (SELECT id FROM transfer_files);
          UPDATE transfers SET status='failed',message='上次下载已中断，请重试' WHERE status IN ('queued','downloading');")
            .map_err(|e|e.to_string())?;
        // Older transfers always used the system Downloads/Jithub folder.
        if !db
            .column_exists(None, "transfers", "directory")
            .map_err(|e| e.to_string())?
        {
            db.execute("ALTER TABLE transfers ADD COLUMN directory TEXT", [])
                .map_err(|e| e.to_string())?;
        }
        let seed = parse(SEED)?;
        let stored = db
            .query_row("SELECT payload FROM cache WHERE id=1", [], |row| {
                row.get::<_, String>(0)
            })
            .ok();
        let catalog = stored
            .and_then(|s| parse(&s).ok())
            .filter(|c| c.generated_at >= seed.generated_at)
            .unwrap_or(seed);
        Ok(Self {
            db,
            catalog: merged(catalog, PLATFORM)?,
            installer: Default::default(),
        })
    }

    pub fn save_catalog(&mut self, data: &str) -> Result<Catalog> {
        let next = merged(parse(data)?, PLATFORM)?;
        if next.generated_at < self.catalog.generated_at {
            return Err("远端目录时间较早，已保留本地版本".into());
        }
        self.db
            .execute(
                "INSERT OR REPLACE INTO cache(id,payload) VALUES(1,?1)",
                [data],
            )
            .map_err(|e| e.to_string())?;
        self.catalog = next.clone();
        Ok(next)
    }

    pub fn require(&self, repo: &str) -> Result<()> {
        if !valid_repo(repo) || !self.catalog.apps.iter().any(|a| a["fullName"] == repo) {
            return Err("目录中没有该项目".into());
        }
        Ok(())
    }

    pub fn require_directory(&self, repo: &str) -> Result<()> {
        if is_project(repo) {
            return Ok(());
        }
        self.require(repo)
    }

    pub(crate) fn require_external(&self, repo: &str) -> Result<()> {
        crate::repository::validate(repo)?;
        if self.catalog.apps.iter().any(|a| {
            a["fullName"]
                .as_str()
                .is_some_and(|id| id.eq_ignore_ascii_case(repo))
        }) || projects().keys().any(|id| id.eq_ignore_ascii_case(repo))
        {
            return Err("该项目已收录，请从应用目录打开详情".into());
        }
        Ok(())
    }

    pub fn saved(&self) -> Result<Vec<String>> {
        let mut stmt = self
            .db
            .prepare("SELECT repo FROM saved ORDER BY added DESC, rowid DESC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<rusqlite::Result<_>>()
            .map_err(|e| e.to_string())
    }
    pub fn favorite(&self, repo: &str, value: bool) -> Result<Vec<String>> {
        if value {
            self.require_directory(repo)?;
        }
        let sql = if value {
            "INSERT OR IGNORE INTO saved(repo) VALUES(?1)"
        } else {
            "DELETE FROM saved WHERE repo=?1"
        };
        self.db.execute(sql, [repo]).map_err(|e| e.to_string())?;
        self.saved()
    }
    pub fn remove_transfer(&self, id: i64) -> Result<()> {
        self.installer.ensure_idle()?;
        let removed = self
            .db
            .execute(
                "DELETE FROM transfers WHERE id=?1 AND status IN ('complete','failed','cancelled')",
                [id],
            )
            .map_err(|e| e.to_string())?;
        if removed == 0 {
            return Err("记录不存在或下载尚未结束".into());
        }
        Ok(())
    }
    pub(crate) fn download_directory(&self, default: &Path) -> Result<PathBuf> {
        let custom: Option<String> = self
            .db
            .query_row(
                "SELECT (SELECT value FROM settings WHERE key='download_directory')",
                [],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(custom
            .map(PathBuf::from)
            .unwrap_or_else(|| default.to_owned()))
    }

    pub(crate) fn set_download_directory(&self, directory: Option<&str>) -> Result<()> {
        if let Some(path) = directory {
            self.db.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES('download_directory',?1)",
                [path],
            )
        } else {
            self.db
                .execute("DELETE FROM settings WHERE key='download_directory'", [])
        }
        .map_err(|_| "无法保存下载位置")?;
        Ok(())
    }

    const TRANSFERS: &'static str = "SELECT id,repo,name,size,done,status,message,created,digest,
                 coalesce(tag,''),expected,coalesce(mirror,0),coalesce(attempt,0),coalesce(token,''),directory
                 FROM transfers LEFT JOIN transfer_files USING(id)";
    fn read_transfer(r: &rusqlite::Row<'_>) -> rusqlite::Result<Transfer> {
        Ok(Transfer {
            id: r.get(0)?,
            repo: r.get(1)?,
            name: r.get(2)?,
            size: r.get(3)?,
            done: r.get(4)?,
            status: r.get(5)?,
            message: r.get(6)?,
            created: r.get(7)?,
            digest: r.get(8)?,
            tag: r.get(9)?,
            expected: r.get(10)?,
            mirror: r.get(11)?,
            attempt: r.get(12)?,
            token: r.get(13)?,
            directory: r.get::<_, Option<String>>(14)?.map(PathBuf::from),
        })
    }
    pub fn history(&self) -> Result<Vec<Transfer>> {
        let sql = format!("{} ORDER BY id DESC", Self::TRANSFERS);
        let mut stmt = self.db.prepare(&sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], Self::read_transfer)
            .map_err(|e| e.to_string())?;
        rows.collect::<rusqlite::Result<_>>()
            .map_err(|e| e.to_string())
    }
    pub fn add(&self, repo: &str, name: &str, size: u64) -> Result<Transfer> {
        self.add_download(repo, name, size, None)
    }

    fn require_download(&self, repo: &str, digest: Option<&str>) -> Result<()> {
        if digest.is_some_and(crate::release::valid_digest) && self.require_external(repo).is_ok() {
            return Ok(());
        }
        self.require_directory(repo)
    }

    pub(crate) fn add_download(
        &self,
        repo: &str,
        name: &str,
        size: u64,
        digest: Option<&str>,
    ) -> Result<Transfer> {
        self.installer.ensure_idle()?;
        if repo != crate::update::ID {
            self.require_download(repo, digest)?;
        }
        if self.db.query_row("SELECT EXISTS(SELECT 1 FROM transfers WHERE repo=?1 COLLATE NOCASE AND status IN ('downloading','queued','paused'))", [repo],|r|r.get::<_,bool>(0)).map_err(|e|e.to_string())? { return Err("已在下载队列中".into()); }
        self.db
            .execute(
                "INSERT INTO transfers(repo,name,size,status,directory)
                 VALUES(?1,?2,?3,'queued',(SELECT value FROM settings WHERE key='download_directory'))",
                params![repo, name, size],
            )
            .map_err(|e| e.to_string())?;
        self.transfer(self.db.last_insert_rowid())
    }
    pub fn transfer(&self, id: i64) -> Result<Transfer> {
        let sql = format!("{} WHERE id=?1", Self::TRANSFERS);
        self.db
            .query_row(&sql, [id], Self::read_transfer)
            .map_err(|_| "未找到下载记录".into())
    }

    pub fn pin(
        &self,
        task: &mut Transfer,
        tag: String,
        expected: Option<String>,
        mirror: bool,
    ) -> Result<()> {
        task.token = self.db.query_row(
            "INSERT INTO transfer_files(id,tag,expected,mirror,attempt) VALUES(?1,?2,?3,?4,1) RETURNING token",
            params![task.id,tag,expected,mirror], |row| row.get(0)
        ).map_err(|e|e.to_string())?;
        task.tag = tag;
        task.expected = expected;
        task.mirror = mirror;
        task.attempt = 1;
        Ok(())
    }

    pub fn requeue(&self, task: &mut Transfer, mirror: bool) -> Result<()> {
        self.installer.ensure_idle()?;
        self.require_download(&task.repo, task.expected.as_deref())?;
        let tx = self.db.unchecked_transaction().map_err(|e| e.to_string())?;
        let changed = tx.execute(
            "UPDATE transfers SET status='queued',message='',digest='' WHERE id=?1 AND status=?2
             AND status IN ('paused','failed','cancelled')
             AND NOT EXISTS (SELECT 1 FROM transfers WHERE repo=?3 COLLATE NOCASE AND id!=?1 AND status IN ('downloading','queued','paused'))",
            params![task.id,task.status,task.repo]
        ).map_err(|e|e.to_string())?;
        if changed != 1 || tx.execute(
            "UPDATE transfer_files SET mirror=?2,attempt=attempt+1 WHERE id=?1 AND attempt=?3",
            params![task.id,mirror,task.attempt]
        ).map_err(|e|e.to_string())? != 1 {
            return Err("任务已变化或该项目已在下载队列中".into());
        }
        tx.commit().map_err(|e| e.to_string())?;
        task.status = "queued".into();
        task.message.clear();
        task.digest.clear();
        task.attempt += 1;
        task.mirror = mirror;
        Ok(())
    }

    pub fn update(&self, t: &Transfer, path: Option<&str>) -> Result<()> {
        self.db
            .execute(
                "UPDATE transfers SET status=?1,done=?2,message=?3,digest=?4,path=?5,name=?7 WHERE id=?6",
                params![t.status, t.done, t.message, t.digest, path, t.id, t.name],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub type Store = Mutex<Storage>;
pub fn lock<T>(m: &Mutex<T>) -> Result<std::sync::MutexGuard<'_, T>> {
    m.lock().map_err(|_| "数据暂时不可用".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bundled_projects_are_bookmarkable_without_granting_unlisted_repositories_access() {
        let db = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let id = "mg-chao/snow-shot";
        assert!(db.require(id).is_err());
        assert_eq!(db.favorite(id, true).unwrap(), vec![id]);
        assert!(db.favorite(id, false).unwrap().is_empty());
        for bad in ["mg-chao/SNOW-SHOT", "other/unknown", "mg-chao/../file"] {
            assert!(db.favorite(bad, true).is_err());
            assert!(db.require_directory(bad).is_err());
        }
    }

    #[test]
    fn paused_directory_download_can_requeue_once() {
        let db = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let mut t = db.add("mg-chao/snow-shot", "setup.exe", 10).unwrap();
        db.pin(&mut t, "v1".into(), None, false).unwrap();
        t.status = "paused".into();
        db.update(&t, None).unwrap();
        db.requeue(&mut t, false).unwrap();
        assert_eq!(db.transfer(t.id).unwrap().status, "queued");
        assert!(db.requeue(&mut t, false).is_err());
    }

    #[test]
    fn setup_compatibility_includes_both_catalogs_without_granting_access() {
        for platform in [Platform::Windows, Platform::Macos] {
            let catalog = merged(parse_for(SEED, platform).unwrap(), platform).unwrap();
            let map = serde_json::to_value(&catalog.platforms).unwrap();
            assert_eq!(map["iina/iina"], serde_json::json!(["macos"]));
            assert_eq!(map["localsend/localsend"], serde_json::json!(["windows"]));
            assert_eq!(
                map["clash-verge-rev/clash-verge-rev"],
                serde_json::json!(["windows", "macos"])
            );
            let other = if platform == Platform::Windows {
                "iina/iina"
            } else {
                "localsend/localsend"
            };
            assert!(!catalog.apps.iter().any(|a| a["fullName"] == other));
        }
    }

    #[test]
    fn windows_addition_and_macos_entry_share_one_case_insensitive_id() {
        let mut entry = parse_for(SEED, Platform::Macos).unwrap().apps.remove(0);
        entry["fullName"] = "LocalSend/LocalSend".into();
        entry["owner"] = "LocalSend".into();
        entry["name"] = "LocalSend".into();
        entry["downloads"] = serde_json::json!({"macos": {
            "file": true, "name": "a.dmg", "size": 12,
            "url": "https://github.com/LocalSend/LocalSend/releases/download/v1/a.dmg"
        }});
        let data = serde_json::json!({
            "generatedAt": "2026-12-20T00:00:00.000Z",
            "apps": [entry, entry]
        });
        let mac = merged(
            parse_for(&data.to_string(), Platform::Macos).unwrap(),
            Platform::Macos,
        )
        .unwrap();
        assert_eq!(mac.apps.iter().filter(|a| a["github"] != true).count(), 1);
        assert!(mac.platforms["LocalSend/LocalSend"] == [Platform::Windows, Platform::Macos]);
        assert!(!mac.platforms.contains_key("localsend/localsend"));
    }

    #[test]
    fn synced_compatibility_is_validated_and_rebuilt_from_the_cache() {
        let mut s = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let mut entry = s
            .catalog
            .apps
            .iter()
            .find(|a| a["fullName"] == "clash-verge-rev/clash-verge-rev")
            .unwrap()
            .clone();
        let (other, current) = if PLATFORM == Platform::Windows {
            ("macos", "windows")
        } else {
            ("windows", "macos")
        };
        entry["downloads"][other]["url"] = "https://invalid.example/file".into();
        entry["github"] = true.into();
        entry["practical"] = "fake".into();
        entry["access"] = "fake".into();
        let data = serde_json::json!({
            "generatedAt": s.catalog.generated_at,
            "apps": [entry],
            "platforms": {"fake/app": ["windows", "macos"]}
        });
        let next = s.save_catalog(&data.to_string()).unwrap();
        let map = serde_json::to_value(&next.platforms).unwrap();
        assert_eq!(
            map["clash-verge-rev/clash-verge-rev"],
            serde_json::json!([current])
        );
        assert!(map["fake/app"].is_null());
        assert!(next.apps[0]["practical"].is_null());
        assert!(next.apps[0]["github"].is_null() && next.apps[0]["access"].is_null());
        assert_eq!(
            map["jgraph/drawio-desktop"],
            serde_json::json!(["windows", "macos"])
        );
        assert_eq!(map["immich-app/immich"], serde_json::json!([]));
        assert!(map["iina/iina"].is_null());
        let restored = Storage::new(s.db).unwrap();
        assert!(restored.catalog.platforms == next.platforms);
        assert!(restored.require("fake/app").is_err());
    }

    fn practical_count(platform: Platform) -> usize {
        let key = if platform == Platform::Macos {
            "macos"
        } else {
            "windows"
        };
        serde_json::from_str::<Vec<Value>>(PRACTICAL)
            .unwrap()
            .iter()
            .filter(|a| a["downloads"][key]["file"] == true)
            .count()
    }

    #[test]
    fn mac_catalog_excludes_scoop_and_untrusted_package_metadata() {
        let mut seed = parse_for(SEED, Platform::Macos).unwrap();
        seed.apps[0]["manifest"] = "fake".into();
        let mac = merged(seed, Platform::Macos).unwrap();
        assert_eq!(mac.apps.len(), 225 + 100 + practical_count(Platform::Macos));
        assert!(mac.apps.iter().all(|app| app["manifest"].is_null()
            && (app["access"].is_string() || app["downloads"]["macos"]["file"] == true)));
        assert!(mac.apps.iter().any(|app| app["fullName"] == "iina/iina"));
        assert!(parse_for(ADDITIONS, Platform::Macos).is_err());
        let mut db = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let expected = if PLATFORM == Platform::Macos {
            225
        } else {
            404
        } + 100
            + practical_count(PLATFORM);
        assert_eq!(db.catalog.apps.len(), expected);
        assert_eq!(db.save_catalog(SEED).unwrap().apps.len(), expected);
    }
    #[cfg(not(target_os = "macos"))]
    #[test]
    fn curated_directory_and_rollback() {
        let mut s = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        assert_eq!(parse(SEED).unwrap().apps.len(), 253);
        let total = 253 + parse(ADDITIONS).unwrap().apps.len() + 100 + practical_count(PLATFORM);
        assert_eq!(s.catalog.apps.len(), total);
        assert!(s.require("localsend/localsend").is_ok());
        assert_eq!(s.save_catalog(SEED).unwrap().apps.len(), total);
        let again = merged(s.catalog.clone(), PLATFORM).unwrap();
        assert_eq!(again.apps.len(), total);
        let mut newer = parse(SEED).unwrap();
        let mut entry = parse(ADDITIONS).unwrap().apps.remove(0);
        entry["fullName"] = Value::String(entry["fullName"].as_str().unwrap().to_ascii_uppercase());
        newer.apps.push(entry);
        let merged = merged(newer, PLATFORM).unwrap();
        assert_eq!(merged.apps.len(), total);
        assert!(merged.apps[253]["manifest"].is_null());
        assert!(s
            .save_catalog(r#"{"apps":[],"generatedAt":"2026-01-01"}"#)
            .is_err());
        assert!(s.require("microsoft/PowerToys").is_ok());
        assert!(s.require("microsoft/../evil").is_err());
        assert!(s.require("not/an-entry").is_err());
    }
    #[test]
    fn bad_metadata_never_reaches_the_ui() {
        let mut catalog = parse(SEED).unwrap();
        catalog.apps.truncate(1);
        for field in ["screenshots", "language", "icon", "version"] {
            let mut invalid = catalog.clone();
            invalid.apps[0][field] = serde_json::json!({"broken": true});
            assert!(parse(&serde_json::to_string(&invalid).unwrap()).is_err());
        }
        assert!(!valid_timestamp("2026-02-29T00:00:00.000Z"));
        assert!(!valid_timestamp("9999-12-31T99:99:99.999Z"));
        assert!(valid_timestamp("2024-02-29T00:00:00.000Z"));
    }
    #[test]
    fn only_finished_records_can_be_removed_and_files_are_kept() {
        let s = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("example.exe");
        std::fs::write(&file, b"saved").unwrap();
        for status in ["complete", "cancelled", "failed"] {
            let mut t = s.add(crate::update::ID, "example.exe", 5).unwrap();
            assert!(s.remove_transfer(t.id).is_err());
            t.status = "downloading".into();
            s.update(&t, None).unwrap();
            assert!(s.remove_transfer(t.id).is_err());
            t.status = status.into();
            s.update(&t, file.to_str()).unwrap();
            s.remove_transfer(t.id).unwrap();
            assert!(s.history().unwrap().is_empty());
            assert_eq!(std::fs::read(&file).unwrap(), b"saved");
        }
    }
    #[test]
    fn persistent_library_and_interrupted_transfer() {
        let s = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let id = "rustdesk/rustdesk";
        s.favorite(id, true).unwrap();
        s.favorite(id, true).unwrap();
        let job = s.add(id, "a.zip", 81).unwrap();
        assert!(s.remove_transfer(job.id).is_err());
        assert!(s.add(id, "a.zip", 81).is_err());
        let s = Storage::new(s.db).unwrap();
        assert_eq!(s.history().unwrap()[0].status, "failed");
        let other = s.add(id, "b.zip", 81).unwrap();
        s.remove_transfer(job.id).unwrap();
        assert_eq!(s.history().unwrap().len(), 1);
        assert_eq!(s.history().unwrap()[0].id, other.id);
        assert_eq!(s.saved().unwrap(), [id]);
        assert!(s.favorite(id, false).unwrap().is_empty());
    }
}
