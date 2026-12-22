use crate::{
    release::limited,
    store::{lock, Result},
    translation::{self, Translations},
    Services,
};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;

#[derive(Serialize)]
pub struct Readme {
    text: String,
    path: String,
    stale: bool,
    truncated: bool,
    revision: String,
    translations: Translations,
}

// Only relative Markdown paths in this same repository can select a translation.
fn chinese_link(body: &str) -> Option<&str> {
    body.split(['(', '\'', '"'])
        .skip(1)
        .filter_map(|s| s.split([')', '\'', '"', ' ', '\n']).next())
        .map(|s| {
            s.strip_prefix("./")
                .or_else(|| s.strip_prefix('/'))
                .unwrap_or(s)
        })
        .find(|s| {
            let name = s
                .rsplit('/')
                .next()
                .unwrap_or_default()
                .to_ascii_lowercase()
                .replace('_', "-");
            s.len() < 160
                && s.split('/').all(|c| {
                    !c.is_empty()
                        && !c.starts_with('.')
                        && c.bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
                })
                && matches!(
                    name.as_str(),
                    "readme.zh.md"
                        | "readme-zh.md"
                        | "readme.zh-cn.md"
                        | "readme-zh-cn.md"
                        | "readme.cn.md"
                        | "readme-cn.md"
                        | "readme.zh-hans.md"
                )
        })
}
pub(crate) async fn fetch(app: &Services, repo: &str) -> Result<(String, String)> {
    let base = format!("https://raw.githubusercontent.com/{repo}/HEAD");
    let mut path = String::from("README.md");
    let mut r = app
        .client
        .get(format!("{base}/{path}"))
        .timeout(std::time::Duration::from_secs(12))
        .send()
        .await
        .map_err(|_| "暂时无法连接 GitHub")?;
    if r.status() == 404 {
        r = app
            .client
            .get(format!("https://api.github.com/repos/{repo}/readme"))
            .header("Accept", "application/vnd.github.raw+json")
            .timeout(std::time::Duration::from_secs(12))
            .send()
            .await
            .map_err(|_| "暂时无法连接 GitHub")?;
    }
    if r.status() == 404 {
        return Err("未找到可公开阅读的 README".into());
    }
    if !r.status().is_success() {
        return Err(format!(
            "暂时无法读取项目说明（HTTP {}）",
            r.status().as_u16()
        ));
    }
    let mut text = limited(r).await?;
    if let Some(link) = chinese_link(&text) {
        if let Ok(local) = crate::release::get(&app.client, &format!("{base}/{link}")).await {
            if !local.trim().is_empty() {
                path = link.into();
                text = local;
            }
        }
    }
    if text.trim().is_empty() {
        return Err("项目说明为空".into());
    }
    Ok((text, path))
}

pub async fn readme(app: &Services, repo: &str) -> Result<Readme> {
    lock(&app.db)?.require(repo)?;
    cached_document(app, repo, fetch(app, repo)).await
}

// Callers validate the repository or issue before accessing the cache.
pub(crate) async fn cached_document(
    app: &Services,
    repo: &str,
    request: impl std::future::Future<Output = Result<(String, String)>>,
) -> Result<Readme> {
    let cached = {
        let s = lock(&app.db)?;
        s.db.query_row(
            "SELECT body,path,clipped,unixepoch()-stamp>21600 FROM readmes WHERE repo=?1",
            [repo],
            |r| {
                let text: String = r.get(0)?;
                let path: String = r.get(1)?;
                let revision = translation::revision(&text, &path);
                Ok(Readme {
                    translations: translation::cached(&s, repo, &revision),
                    revision,
                    text,
                    path,
                    truncated: r.get(2)?,
                    stale: r.get(3)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())?
    };
    if let Some(doc) = cached.as_ref() {
        if !doc.stale {
            return Ok(cached.unwrap());
        }
    }
    let (text, path) = match request.await {
        Ok(pair) => pair,
        Err(e) => return cached.ok_or(e),
    };
    save_document(app, repo, text, path)
}

pub(crate) fn save_document(
    app: &Services,
    repo: &str,
    text: String,
    path: String,
) -> Result<Readme> {
    let truncated = text.chars().nth(64000).is_some();
    let text: String = text.chars().take(64000).collect();
    let s = lock(&app.db)?;
    s.db.execute("INSERT OR REPLACE INTO readmes(repo,body,path,clipped,stamp) VALUES(?1,?2,?3,?4,unixepoch())",params![repo,text,path,truncated]).map_err(|e|e.to_string())?;
    let revision = translation::revision(&text, &path);
    Ok(Readme {
        translations: translation::cached(&s, repo, &revision),
        revision,
        text,
        path,
        stale: false,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_local_readme_translations() {
        assert_eq!(
            chinese_link("[中文](/support/readme/README_ZH.md)"),
            Some("support/readme/README_ZH.md")
        );
        assert_eq!(
            chinese_link("<a href=\"./README.zh-CN.md\">"),
            Some("README.zh-CN.md")
        );
        for url in [
            "../README.zh.md",
            "https://other.org/README_ZH.md",
            "//example.org/README_ZH.md",
            "./..%2f/README_ZH.md",
            "README.md",
        ] {
            assert!(chinese_link(&format!("[中文]({url})")).is_none());
        }
    }
}
