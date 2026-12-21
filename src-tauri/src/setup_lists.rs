use crate::store::{valid_repo, Result};
use rusqlite::{params, Connection, Error, ErrorCode};
use serde::Serialize;
use std::{
    collections::HashSet,
    io::{ErrorKind, Write},
    path::Path,
};

#[derive(Serialize, Debug, PartialEq)]
pub struct SetupList {
    id: i64,
    name: String,
    repos: Vec<String>,
}

// Membership is independent of favorites. Unknown repositories survive a round trip.
fn ensure_table(db: &Connection) -> Result<()> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS setup_lists(
            id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
            name_key TEXT NOT NULL UNIQUE, repos TEXT NOT NULL);",
    )
    .map_err(|e| e.to_string())
}

pub fn load(db: &Connection, id: Option<i64>) -> Result<Vec<SetupList>> {
    ensure_table(db)?;
    let mut stmt = db
        .prepare("SELECT id,name,repos FROM setup_lists WHERE ?1 IS NULL OR id=?1 ORDER BY id")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, String>(2)?)))
        .map_err(|e| e.to_string())?;
    rows.map(|row| {
        let (id, name, json) = row.map_err(|e| e.to_string())?;
        Ok(SetupList {
            id,
            name,
            repos: serde_json::from_str(&json).map_err(|_| "无法读取清单内容")?,
        })
    })
    .collect()
}

pub fn save(
    db: &Connection,
    id: Option<i64>,
    name: &str,
    mut repos: Vec<String>,
) -> Result<SetupList> {
    let name = name.trim();
    let has_control = name.chars().any(|c| {
        c.is_control() || matches!(c, '\u{061c}' | '\u{200e}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
    });
    if !(1..=40).contains(&name.chars().count()) || has_control {
        return Err("清单名称须为 1 到 40 个字符，不能包含控制字符".into());
    }
    if repos.len() > 5000 || !repos.iter().all(|repo| valid_repo(repo)) {
        return Err("清单最多包含 5000 项，且项目标识必须有效".into());
    }
    let mut seen = HashSet::new();
    repos.retain(|repo| seen.insert(repo.to_ascii_lowercase()));
    let json = serde_json::to_string(&repos).map_err(|e| e.to_string())?;
    ensure_table(db)?;
    let sql = if id.is_some() {
        "UPDATE setup_lists SET name=?2,name_key=?3,repos=?4 WHERE id=?1 RETURNING id"
    } else {
        "INSERT INTO setup_lists(id,name,name_key,repos) VALUES(?1,?2,?3,?4) RETURNING id"
    };
    let id = db
        .query_row(sql, params![id, name, name.to_lowercase(), json], |row| {
            row.get(0)
        })
        .map_err(|err| match err {
            Error::QueryReturnedNoRows => "清单已不存在".to_string(),
            Error::SqliteFailure(e, _) if e.code == ErrorCode::ConstraintViolation => {
                "已有同名清单，请换个名称".to_string()
            }
            _ => err.to_string(),
        })?;
    Ok(SetupList {
        id,
        name: name.into(),
        repos,
    })
}

pub fn delete(db: &Connection, id: i64) -> Result<()> {
    ensure_table(db)?;
    if db
        .execute("DELETE FROM setup_lists WHERE id=?1", [id])
        .map_err(|e| e.to_string())?
        == 0
    {
        return Err("清单已不存在".into());
    }
    Ok(())
}

pub fn export(list: &SetupList, directory: &Path) -> Result<String> {
    let name = list
        .name
        .replace(|c: char| !c.is_alphanumeric() && !"-_ ".contains(c), "_");
    let data = serde_json::json!({
        "format": "jithub-setup", "version": 1, "name": list.name, "repos": list.repos,
    });
    std::fs::create_dir_all(directory).map_err(|_| "无法创建下载目录")?;
    let mut temp = tempfile::NamedTempFile::new_in(directory).map_err(|_| "无法写入下载目录")?;
    let bytes = serde_json::to_vec_pretty(&data).map_err(|e| e.to_string())?;
    temp.write_all(&bytes).map_err(|_| "无法写入清单文件")?;
    for n in 0..1000 {
        let suffix = if n == 0 {
            String::new()
        } else {
            format!(" ({n})")
        };
        let path = directory.join(format!("Jithub-{name}{suffix}.json"));
        match temp.persist_noclobber(&path) {
            Ok(_) => return Ok(path.display().to_string()),
            Err(e) if e.error.kind() == ErrorKind::AlreadyExists => temp = e.file,
            Err(_) => return Err("无法保存清单，请检查下载目录".into()),
        }
    }
    Err("下载目录中的同名文件过多".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Storage;

    #[test]
    fn lists_survive_reopening_without_changing_old_favorites() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("library.db");
        let old = Storage::new(Connection::open(&path).unwrap()).unwrap();
        let repo = "rustdesk/rustdesk";
        old.favorite(repo, true).unwrap();
        drop(old);
        let db = Connection::open(&path).unwrap();
        assert!(load(&db, None).unwrap().is_empty());
        let a = save(&db, None, "办公", vec![repo.into()]).unwrap();
        let b = save(&db, None, "家用", vec![repo.into()]).unwrap();
        let a = save(&db, Some(a.id), "  新电脑  ", vec![]).unwrap();
        assert_eq!(a.name, "新电脑");
        assert!(a.repos.is_empty());
        drop(db);
        let reopened = Storage::new(Connection::open(&path).unwrap()).unwrap();
        delete(&reopened.db, b.id).unwrap();
        assert_eq!(load(&reopened.db, None).unwrap(), [a]);
        assert_eq!(reopened.saved().unwrap(), [repo]);
        assert!(reopened.history().unwrap().is_empty());
    }

    #[test]
    fn collisions_and_stale_ids_never_replace_another_list() {
        let db = Connection::open_in_memory().unwrap();
        let a = save(&db, None, "Office", vec!["old/app".into()]).unwrap();
        let b = save(&db, None, "旅行", vec![]).unwrap();
        assert!(save(&db, None, " OFFICE ", vec![]).is_err());
        assert!(save(&db, Some(b.id), "office", vec![]).is_err());
        delete(&db, b.id).unwrap();
        let c = save(&db, None, "旅行", vec!["new/app".into()]).unwrap();
        assert!(save(&db, Some(b.id), "个人", vec![]).is_err());
        assert!(delete(&db, b.id).is_err());
        assert_eq!(load(&db, None).unwrap(), [a, c]);
    }

    #[test]
    fn invalid_edits_leave_the_previous_record_intact() {
        let db = Connection::open_in_memory().unwrap();
        let list = save(&db, None, "日常", vec!["unknown/item".into()]).unwrap();
        let id = Some(list.id);
        for name in ["  ", "x\0y", "a\u{202e}b", &"好".repeat(41)] {
            assert!(save(&db, id, name, vec![]).is_err());
        }
        for repo in ["../path", "https://example.org/file", "a/.git", "a/b/c"] {
            assert!(save(&db, id, "日常", vec![repo.into()]).is_err());
        }
        assert!(save(&db, id, "日常", vec!["a/b".into(); 5001]).is_err());
        assert_eq!(load(&db, id).unwrap(), [list]);
    }

    #[test]
    fn export_is_data_only_and_never_overwrites_files() {
        let db = Connection::open_in_memory().unwrap();
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("Jithub");
        let name = r"../..\a:工作.exe";
        let repos = vec![
            "Test/Unknown".into(),
            "iina/iina".into(),
            "test/UNKNOWN".into(),
        ];
        let list = save(&db, None, name, repos).unwrap();
        let list = load(&db, Some(list.id)).unwrap().pop().unwrap();
        let first = export(&list, &folder).unwrap();
        std::fs::write(&first, b"keep").unwrap();
        let second = export(&list, &folder).unwrap();
        assert_eq!(std::fs::read(first).unwrap(), b"keep");
        let path = Path::new(&second);
        assert_eq!(path.parent().unwrap(), folder);
        assert_eq!(path.extension().unwrap(), "json");
        let data: serde_json::Value =
            serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
        assert_eq!(
            data,
            serde_json::json!({
                "format": "jithub-setup", "version": 1, "name": name, "repos": ["Test/Unknown", "iina/iina"]
            })
        );
    }
}
