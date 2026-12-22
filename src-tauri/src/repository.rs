//! Public GitHub pages share the verified download queue without joining the catalog.
use crate::{
    platform, project, release,
    repository_search::Repository,
    store::{lock, Result},
    Services, PLATFORM,
};
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Deserialize, Serialize)]
pub struct Metadata {
    #[serde(flatten)]
    repository: Repository,
    forks_count: u64,
    license: Option<License>,
}

#[derive(Deserialize, Serialize)]
struct License {
    spdx_id: Option<String>,
}

#[derive(Serialize)]
pub struct Published {
    tag_name: String,
    published_at: String,
    assets: Vec<release::Asset>,
    held: bool,
    document: Option<Document>,
}

#[derive(Serialize)]
pub struct Document {
    #[serde(rename = "translationKey")]
    key: String,
    #[serde(flatten)]
    content: project::Readme,
}

// Never reuse catalog keys, monthly issues, or approved installation release notes.
const README: &str = "public:";
const RELEASE: &str = "public-release:";

pub(crate) fn is_document_key(key: &str) -> bool {
    key.strip_prefix(README)
        .or_else(|| key.strip_prefix(RELEASE))
        .is_some_and(|repo| validate(repo).is_ok())
}

pub(crate) fn validate(repo: &str) -> Result<()> {
    let Some((owner, name)) = repo.split_once('/') else {
        return Err("请输入 GitHub 仓库地址或 作者/仓库名".into());
    };
    let valid = |b: u8| b.is_ascii_alphanumeric() || b"-_".contains(&b);
    if !(1..=120).contains(&owner.len())
        || !owner.bytes().all(valid)
        || !(1..=120).contains(&name.len())
        || matches!(name, "." | "..")
        || !name.bytes().all(|b| valid(b) || b == b'.')
    {
        return Err("GitHub 仓库地址无效".into());
    }
    Ok(())
}

pub fn github_url(repo: &str, releases: bool) -> Result<String> {
    validate(repo)?;
    let suffix = if releases { "/releases" } else { "" };
    Ok(format!("https://github.com/{repo}{suffix}"))
}

async fn get(app: &Services, repo: &str, suffix: &str) -> Result<Option<String>> {
    validate(repo)?;
    let response = app
        .client
        .get(format!("https://api.github.com/repos/{repo}{suffix}"))
        .timeout(Duration::from_secs(18))
        .send()
        .await
        .map_err(|_| "无法连接 GitHub，请检查网络后重试")?;
    match response.status().as_u16() {
        200 => release::limited(response).await.map(Some),
        404 => Ok(None),
        403 | 429 => Err("GitHub 访问受限，请稍后重试".into()),
        status => Err(format!("GitHub 暂不可用（HTTP {status}）")),
    }
}

pub async fn metadata(app: &Services, repo: &str) -> Result<Metadata> {
    let body = get(app, repo, "")
        .await?
        .ok_or("未找到公开仓库，请检查地址或仓库是否已设为私有")?;
    serde_json::from_str(&body).map_err(|_| "无法解析 GitHub 项目信息".into())
}

pub async fn latest(app: &Services, repo: &str) -> Result<Option<Published>> {
    lock(&app.db)?.require_external(repo)?;
    let Some(body) = get(app, repo, "/releases/latest").await? else {
        lock(&app.releases)?.remove(repo);
        return Ok(None);
    };
    let raw: serde_json::Value = serde_json::from_str(&body).map_err(|_| "无法解析发行说明")?;
    let tag = raw["tag_name"].as_str().ok_or("未找到版本号")?;
    let published = raw["published_at"].as_str().unwrap_or_default();
    // A nonstandard tag can still have readable release notes.
    let mut assets = release::project_assets(repo, tag, &raw, platform::architecture(), PLATFORM)
        .unwrap_or_default();
    let status = if assets.is_empty() {
        "unlisted".into()
    } else {
        release::safety(&app.client, repo, true).await
    };
    let held = status == "held";
    if held {
        assets.clear();
    }
    let document = if let Some(notes) = raw["body"].as_str().filter(|s| !s.trim().is_empty()) {
        let key = format!("{RELEASE}{repo}");
        let content = project::save_document(app, &key, notes.into(), "CHANGELOG.md".into())?;
        Some(Document { key, content })
    } else {
        None
    };
    let store = lock(&app.db)?;
    store.require_external(repo)?;
    let mut cache = lock(&app.releases)?;
    cache.remove(repo);
    if !assets.is_empty() {
        let approved = release::Release {
            tag: tag.into(),
            published: published.into(),
            assets: assets.clone(),
            notes: String::new(),
            held,
            fallback: false,
            status,
        };
        cache.insert(repo.into(), (Instant::now(), approved));
    }
    Ok(Some(Published {
        tag_name: tag.into(),
        published_at: published.into(),
        assets,
        held,
        document,
    }))
}

pub async fn readme(app: &Services, repo: &str) -> Result<Document> {
    validate(repo)?;
    let key = format!("{README}{repo}");
    let content = project::cached_document(app, &key, project::fetch(app, repo)).await?;
    Ok(Document { key, content })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_two_literal_path_segments_can_select_a_repository() {
        assert_eq!(
            github_url("octo-org/.github", true).unwrap(),
            "https://github.com/octo-org/.github/releases"
        );
        for repo in [
            "",
            "a/",
            "/b",
            "../b",
            "a/..",
            "a/.",
            "a/b/c",
            "a/b?x",
            "a/b#x",
            "a/%2f",
            "a/b\\c",
            "https://example.org/a/b",
            "a/中文",
        ] {
            assert!(github_url(repo, false).is_err(), "{repo}");
        }
    }

    #[tokio::test]
    async fn public_reading_does_not_grant_catalog_or_download_access() {
        let app = Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repo = "outside/demo";
        let key = format!("{README}{repo}");
        project::save_document(&app, &key, "Hello".into(), "README.md".into()).unwrap();
        let doc = serde_json::to_value(readme(&app, repo).await.unwrap()).unwrap();
        assert_eq!(doc["text"], "Hello");
        assert_eq!(doc["translationKey"], key);
        assert!(readme(&app, "@monthly/128").await.is_err());
        assert!(metadata(&app, "a/../b").await.is_err());
        assert!(latest(&app, "a/b?x").await.is_err());
        let known = lock(&app.db).unwrap().catalog.apps[0]["fullName"]
            .as_str()
            .unwrap()
            .to_ascii_uppercase();
        assert!(latest(&app, &known).await.is_err());
        assert!(latest(&app, "MG-CHAO/snow-shot").await.is_err());
        assert!(lock(&app.db)
            .unwrap()
            .add(repo, "arbitrary.exe", 12)
            .is_err());
        assert!(lock(&app.db).unwrap().require_directory(repo).is_err());
        assert!(lock(&app.db).unwrap().favorite(repo, true).is_err());
        assert!(project::readme(&app, repo).await.is_err());
        assert!(release::details(&app, repo.into()).await.is_err());
        assert!(release::approved(&app.releases, repo).is_err());
    }

    #[tokio::test]
    #[ignore = "requires GitHub network access"]
    async fn live_public_project() {
        let app = Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repo = "rust-lang/regex";
        assert!(metadata(&app, repo).await.unwrap().forks_count > 0);
        readme(&app, repo).await.unwrap();
        assert!(latest(&app, repo).await.unwrap().is_some());
    }
}
