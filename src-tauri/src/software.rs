use crate::{
    platform, release,
    store::{lock, Result, Storage},
    Shared,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Operation {
    Install,
    Upgrade,
    Uninstall,
}

#[derive(Serialize)]
pub struct Activity {
    id: i64,
    repo: String,
    operation: String,
    version: String,
    error: String,
    created: i64,
}

impl Storage {
    fn record_action(
        &self,
        repo: &str,
        action: Operation,
        version: &str,
        result: &Result<()>,
    ) -> Result<()> {
        let operation = match action {
            Operation::Install => "install",
            Operation::Upgrade => "upgrade",
            Operation::Uninstall => "uninstall",
        };
        let error = result.as_ref().err().map(String::as_str).unwrap_or("");
        self.db
            .execute(
                "INSERT INTO software_history(repo,operation,version,error) VALUES(?1,?2,?3,?4)",
                [repo, operation, version, error],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn software_history(&self) -> Result<Vec<Activity>> {
        let mut stmt = self.db.prepare(
            "SELECT id,repo,operation,version,error,created FROM software_history ORDER BY id DESC LIMIT 100"
        ).map_err(|e|e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Activity {
                    id: r.get(0)?,
                    repo: r.get(1)?,
                    operation: r.get(2)?,
                    version: r.get(3)?,
                    error: r.get(4)?,
                    created: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        rows.collect::<rusqlite::Result<_>>()
            .map_err(|e| e.to_string())
    }
}

#[derive(Serialize)]
pub struct Inventory {
    versions: BTreeMap<String, String>,
    managed: Vec<String>,
    history: Vec<Activity>,
}

pub fn inventory(app: Shared) -> Result<Inventory> {
    let mut repos: Vec<_> = lock(&app.db)?
        .catalog
        .apps
        .iter()
        .filter_map(|a| a["fullName"].as_str().map(String::from))
        .collect();
    for repo in platform::packages().keys() {
        if crate::store::is_project(repo) && !repos.iter().any(|id| id.eq_ignore_ascii_case(repo)) {
            repos.push(repo.to_string());
        }
    }
    let versions = platform::inventory(repos);
    let managed = versions
        .keys()
        .filter(|repo| platform::managed(repo))
        .cloned()
        .collect();
    let history = lock(&app.db)?.software_history()?;
    Ok(Inventory {
        versions,
        managed,
        history,
    })
}

async fn execute(
    app: &Shared,
    repo: &str,
    operation: Operation,
    version: Option<&str>,
) -> Result<()> {
    if operation == Operation::Upgrade {
        if !platform::managed(repo) {
            return Err("没有匹配的包管理器记录，请手动更新".into());
        }
        let info = release::release(repo.to_owned(), &app.client, &app.db, &app.releases).await?;
        if info.held {
            return Err("来源已暂停此项目的下载".into());
        }
    }
    let app = app.clone();
    let repo = repo.to_owned();
    let expected = version.map(str::to_owned);
    tauri::async_runtime::spawn_blocking(move || {
        let local = platform::inventory(vec![repo.clone()]);
        if local.get(&repo) != expected.as_ref()
            || (operation == Operation::Install) != expected.is_none()
        {
            return Err("安装状态已变化，请重新检查".into());
        }
        if operation == Operation::Uninstall {
            return platform::uninstall_entry(&repo);
        }
        let confirmed = release::approved(&app.releases, &repo)?;
        if crate::store::is_project(&repo) && confirmed.assets.is_empty() {
            return Err("未找到适合这台电脑的安装包".into());
        }
        platform::install(&repo, operation == Operation::Upgrade)
    })
    .await
    .map_err(|e| e.to_string())?
}

pub async fn manage(
    app: Shared,
    repo: String,
    operation: Operation,
    version: Option<String>,
) -> Result<()> {
    let _guard = app
        .software
        .try_lock()
        .map_err(|_| "正在处理其他软件，请稍候")?;
    {
        let store = lock(&app.db)?;
        store.installer.ensure_idle()?;
        store.require_directory(&repo)?;
        if crate::store::is_project(&repo) && !platform::packages().contains_key(repo.as_str()) {
            return Err("此项目暂无可用的包管理器映射".into());
        }
    }
    let result = execute(&app, &repo, operation, version.as_deref()).await;
    lock(&app.db)?.record_action(&repo, operation, version.as_deref().unwrap_or(""), &result)?;
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn software_log_survives_restart_separate_from_downloads() {
        let dir = tempfile::tempdir().unwrap();
        let open =
            || Storage::new(Connection::open(dir.path().join("library.db")).unwrap()).unwrap();
        let store = open();
        store
            .record_action("a/b", Operation::Upgrade, "1.0", &Ok(()))
            .unwrap();
        store
            .record_action("a/c", Operation::Upgrade, "2.0", &Err("离线".into()))
            .unwrap();
        store
            .record_action("a/b", Operation::Uninstall, "1.0", &Ok(()))
            .unwrap();
        drop(store);
        let store = open();
        assert!(store.history().unwrap().is_empty());
        let log = store.software_history().unwrap();
        assert_eq!(log.len(), 3);
        assert_eq!(log[0].operation, "uninstall");
        assert_eq!(log[1].error, "离线");
        assert_eq!(log[2].version, "1.0");
        assert!(log[2].error.is_empty());
        assert!(store.require("@jithub").is_err());
        assert!(serde_json::from_str::<Operation>("\"upgrade --all\"").is_err());
    }
}
