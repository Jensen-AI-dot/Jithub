//! HelloGitHub is a reading list. Its entries cannot authorize downloads or installs.
use crate::{
    project,
    release::get,
    store::{lock, valid_repo, Result, Storage},
    Shared,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashSet, sync::LazyLock};

mod icons;
pub use icons::{monthly_icons, public_icon};

const SOURCE: &str = "https://raw.githubusercontent.com/521xueweihan/HelloGitHub/master";
const SNAPSHOT: &str = include_str!("../../data/hellogithub.json");
// Fixed lower bound. New issues extend the collection without evicting earlier ones.
static BUNDLED: LazyLock<Vec<Issue>> =
    LazyLock::new(|| serde_json::from_str(SNAPSHOT).expect("bundled HelloGitHub issues"));

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
struct Project {
    repo: String,
    category: String,
    summary: String,
}
#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
struct Issue {
    number: u32,
    projects: Vec<Project>,
}
#[derive(Deserialize, Serialize)]
pub struct Monthly {
    checked: i64,
    issues: Vec<Issue>,
}

impl Monthly {
    pub fn cached(store: &Storage) -> Self {
        store
            .db
            .query_row("SELECT payload FROM cache WHERE id=3", [], |row| {
                row.get::<_, String>(0)
            })
            .ok()
            .and_then(|s| serde_json::from_str::<Self>(&s).ok())
            .filter(Self::complete)
            .unwrap_or_else(|| Self {
                checked: 0,
                issues: BUNDLED.clone(),
            })
    }

    fn complete(&self) -> bool {
        self.issues.len() >= BUNDLED.len()
            && self
                .issues
                .windows(2)
                .all(|p| p[0].number.checked_sub(1) == Some(p[1].number))
            && self
                .issues
                .iter()
                .rev()
                .zip(BUNDLED.iter().rev())
                .all(|(issue, bundled)| {
                    issue.number == bundled.number && issue.projects.len() >= bundled.projects.len()
                })
            && self.issues.iter().all(Issue::valid)
    }

    fn updated(self, mut issues: Vec<Issue>) -> Result<Self> {
        let current = &self.issues[0];
        let newest = issues.first().ok_or("未找到月刊")?;
        let replace = newest.number == current.number;
        if replace && newest.projects.len() < current.projects.len() {
            return Err("本期项目列表不完整，已保留本地内容".into());
        }
        issues.extend(self.issues.into_iter().skip(usize::from(replace)));
        let next = Self {
            checked: time::OffsetDateTime::now_utc().unix_timestamp(),
            issues,
        };
        if !next.complete() {
            return Err("月刊不完整，已保留本地内容".into());
        }
        Ok(next)
    }

    fn save(&self, store: &Storage) -> Result<()> {
        let payload = serde_json::to_string(self).map_err(|e| e.to_string())?;
        store
            .db
            .execute(
                "INSERT OR REPLACE INTO cache(id,payload) VALUES(3,?1)",
                [payload],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn github_url(&self, number: u32, repo: Option<&str>) -> Result<String> {
        let issue = self
            .issues
            .iter()
            .find(|issue| issue.number == number)
            .ok_or("请重新选择月刊期号")?;
        match repo {
            None => Ok(format!("https://github.com/521xueweihan/HelloGitHub/blob/master/content/HelloGitHub{number}.md")),
            Some(id) if valid_repo(id) && issue.projects.iter().any(|p| p.repo == id) => Ok(format!("https://github.com/{id}")),
            _ => Err("本期未收录该仓库".into()),
        }
    }
}

impl Issue {
    fn valid(&self) -> bool {
        let mut seen = HashSet::new();
        (1..=200).contains(&self.projects.len())
            && self.projects.iter().all(|p| {
                valid_repo(&p.repo)
                    && seen.insert(p.repo.to_ascii_lowercase())
                    && !p.category.trim().is_empty()
                    && p.summary
                        .chars()
                        .any(|c| ('\u{3400}'..='\u{9fff}').contains(&c))
            })
    }
}

// Only the last known issue and newer entries are needed from the online index.
fn latest_numbers(index: &str, current: u32) -> Result<Vec<u32>> {
    let mut numbers: Vec<u32> = index
        .split("/content/HelloGitHub")
        .skip(1)
        .filter_map(|s| s.split_once(".md)")?.0.parse().ok())
        .filter(|&n| n >= current)
        .collect();
    numbers.sort_unstable_by(|a, b| b.cmp(a));
    numbers.dedup();
    if numbers.last() != Some(&current) || !numbers.windows(2).all(|p| p[0] - p[1] == 1) {
        return Err("HelloGitHub 期号列表不完整".into());
    }
    Ok(numbers)
}

fn parse_issue(number: u32, text: &str) -> Result<Issue> {
    if !text
        .trim_start()
        .starts_with(&format!("# 《HelloGitHub》第 {number} 期"))
    {
        return Err("HelloGitHub 期号不匹配".into());
    }
    // A truncated issue can still contain many valid links. Require the closing section.
    let (body, _) = text
        .split_once("\n## 声明")
        .ok_or("HelloGitHub 月刊不完整")?;
    let mut projects = Vec::new();
    let mut seen = HashSet::new();
    let mut category = "其它";
    for line in body.lines().map(str::trim) {
        if line == "## 赞助" {
            break;
        }
        if let Some(heading) = line.strip_prefix("### ") {
            category = heading.trim().trim_end_matches(" 项目");
            continue;
        }
        // Ignore sponsor links, examples, images and links inside the article body.
        let Some((ordinal, link)) = line.split_once("、[") else {
            continue;
        };
        if ordinal.parse::<u32>().is_err() {
            continue;
        }
        let Some((_, target)) = link.split_once("](") else {
            continue;
        };
        let Some((url, description)) = target.split_once(')') else {
            continue;
        };
        let url = url
            .strip_prefix("https://hellogithub.com/periodical/statistics/click?target=")
            .unwrap_or(url);
        let Some(repo) = url.strip_prefix("https://github.com/") else {
            continue;
        };
        let repo = repo.trim_end_matches('/');
        if !valid_repo(repo) || !seen.insert(repo.to_ascii_lowercase()) {
            continue;
        }
        let description = description.trim_start_matches(['：', ':']).trim();
        let summary = description.split_inclusive('。').next().unwrap_or("");
        projects.push(Project {
            repo: repo.to_owned(),
            category: category.chars().take(40).collect(),
            summary: summary.chars().take(160).collect(),
        });
    }
    let issue = Issue { number, projects };
    if !issue.valid() {
        return Err("HelloGitHub 项目或简介不完整".into());
    }
    Ok(issue)
}

#[derive(Default, Serialize)]
pub struct Info {
    stars: Option<u64>,
    license: String,
    topics: Vec<String>,
    tag: String,
    notes: String,
    published: String,
}

fn extract_info(repo: &Value, release: &Value) -> Info {
    let mut info = Info {
        stars: repo["stargazers_count"].as_u64(),
        license: repo["license"]["spdx_id"]
            .as_str()
            .filter(|s| *s != "NOASSERTION")
            .unwrap_or_default()
            .to_owned(),
        topics: repo["topics"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect(),
        ..Info::default()
    };
    if release["draft"] != true && release["prerelease"] != true {
        info.tag = release["tag_name"].as_str().unwrap_or_default().to_owned();
        info.notes = release["body"]
            .as_str()
            .unwrap_or_default()
            .chars()
            .take(12000)
            .collect();
        info.published = release["published_at"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
    }
    info
}

pub async fn info(app: &Shared, number: u32, repo: &str) -> Result<Info> {
    Monthly::cached(&*lock(&app.db)?).github_url(number, Some(repo))?;
    let url = format!("https://api.github.com/repos/{repo}");
    let parse = |response: Result<String>| {
        response
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or(Value::Null)
    };
    // Catalog details already obtain the release through the package checks.
    if crate::store::is_project(repo) {
        let meta = get(&app.client, &url).await;
        return Ok(extract_info(&parse(meta), &Value::Null));
    }
    let latest = format!("{url}/releases/latest");
    let (meta, release) = tokio::join!(get(&app.client, &url), get(&app.client, &latest));
    Ok(extract_info(&parse(meta), &parse(release)))
}

pub async fn document(app: &Shared, number: u32, repo: Option<&str>) -> Result<project::Readme> {
    Monthly::cached(&*lock(&app.db)?).github_url(number, repo)?;
    if let Some(repo) = repo {
        return project::cached_document(app, repo, project::fetch(app, repo)).await;
    }
    // '@' is never valid in a repository identifier.
    project::cached_document(app, &format!("@monthly/{number}"), async {
        let path = format!("content/HelloGitHub{number}.md");
        let text = get(&app.client, &format!("{SOURCE}/{path}")).await?;
        parse_issue(number, &text)?;
        Ok((text, path))
    })
    .await
}

pub async fn refresh(app: &Shared) -> Result<Monthly> {
    let _guard = app.monthly_sync.lock().await;
    let current = Monthly::cached(&*lock(&app.db)?);
    let index = get(&app.client, &format!("{SOURCE}/README.md")).await?;
    let latest = current.issues[0].number;
    let mut numbers = latest_numbers(&index, latest)?;
    // Recheck corrections when still on the same issue. Only fetch missing issues otherwise.
    if numbers.len() > 1 {
        numbers.pop();
    }
    let mut issues = Vec::new();
    let mut documents = Vec::new();
    for number in numbers {
        let path = format!("content/HelloGitHub{number}.md");
        let text = get(&app.client, &format!("{SOURCE}/{path}")).await?;
        issues.push(parse_issue(number, &text)?);
        documents.push((number, text, path));
    }
    let feed = current.updated(issues)?;
    for (number, text, path) in documents {
        project::save_document(app, &format!("@monthly/{number}"), text, path)?;
    }
    feed.save(&*lock(&app.db)?)?;
    Ok(feed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[tokio::test]
    async fn monthly_info_rejects_foreign_projects_and_urls_before_fetching() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        assert!(info(&app, 0, "da-luce/astroterm").await.is_err());
        assert!(info(&app, 127, "da-luce/astroterm").await.is_err());
        assert!(info(&app, 128, "https://example.org").await.is_err());
    }

    #[test]
    fn monthly_info_keeps_only_public_fields_and_tolerates_missing_data() {
        use serde_json::json;
        let repo = json!({"stargazers_count": 21, "license": {"spdx_id":"MIT"},
            "topics":["rust", null], "html_url":"https://example.org"});
        let release = json!({"tag_name":"v1", "published_at":"2026-01-01T00:00:00Z",
            "body":"说明", "assets":[{"url":"https://example.org/file"}]});
        let data = serde_json::to_value(extract_info(&repo, &release)).unwrap();
        assert_eq!(
            data,
            json!({"stars":21, "license":"MIT", "topics":["rust"],
            "tag":"v1", "published":"2026-01-01T00:00:00Z", "notes":"说明"})
        );
        let partial = extract_info(&repo, &json!({"prerelease":true, "tag_name":"beta"}));
        assert_eq!(partial.stars, Some(21));
        assert!(partial.tag.is_empty());
        let long = extract_info(
            &Value::Null,
            &json!({"tag_name":"v2", "body":"界".repeat(12001)}),
        );
        assert_eq!(long.stars, None);
        assert_eq!(long.notes.chars().count(), 12000);
    }

    #[tokio::test]
    async fn monthly_document_checks_membership_before_reading_cached_text() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repo = "da-luce/astroterm";
        lock(&app.db)
            .unwrap()
            .db
            .execute(
                "INSERT INTO readmes(repo, body, path, clipped, stamp) VALUES
             ('@monthly/128','月刊原文','content/HelloGitHub128.md',0,unixepoch()),
             (?1,'项目说明','README.md',1,unixepoch())",
                [repo],
            )
            .unwrap();
        let issue = serde_json::to_value(document(&app, 128, None).await.unwrap()).unwrap();
        assert_eq!(issue["text"], "月刊原文");
        assert_eq!(issue["stale"], false);
        let readme = serde_json::to_value(document(&app, 128, Some(repo)).await.unwrap()).unwrap();
        assert_eq!(readme["text"], "项目说明");
        assert_eq!(readme["truncated"], true);
        assert!(document(&app, 0, None).await.is_err());
        assert!(document(&app, 127, Some(repo)).await.is_err());
        assert!(document(&app, 128, Some("https://example.org"))
            .await
            .is_err());
        assert!(crate::project::readme(&app, repo).await.is_err());
        assert!(lock(&app.db).unwrap().require(repo).is_err());
    }

    #[tokio::test]
    #[ignore = "reads one public HelloGitHub issue and a featured repository README"]
    async fn live_monthly_document() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        for (repo, marker) in [
            (None, "第 128 期"),
            (Some("da-luce/astroterm"), "astroterm"),
        ] {
            let doc = serde_json::to_value(document(&app, 128, repo).await.unwrap()).unwrap();
            let text = doc["text"].as_str().unwrap();
            assert!(text.to_lowercase().contains(marker));
            assert_eq!(doc["stale"], false);
            println!("{}: {} chars", doc["path"], text.chars().count());
        }
    }

    #[test]
    fn only_numbered_repository_links_are_accepted() {
        let text = "# 《HelloGitHub》第 130 期\n### C# 项目\n1、[one](https://hellogithub.com/periodical/statistics/click?target=https://github.com/A/B)：简介。更多。\n2、[two](https://github.com/c/d)：另一个项目。\n3、[duplicate](https://github.com/a/b)\n4、[bad](https://github.com.evil/x/y)\n5、[bad](https://github.com/x/../y)\n## 赞助\n6、[sponsor](https://github.com/x/y)\n## 声明";
        let issue = parse_issue(130, text).unwrap();
        assert_eq!(issue.projects.len(), 2);
        assert_eq!(issue.projects[0].category, "C#");
        assert_eq!(issue.projects[0].summary, "简介。");
        assert_eq!(issue.projects[1].repo, "c/d");
        assert!(parse_issue(129, text).is_err());
        assert!(parse_issue(130, text.split_once("## 赞助").unwrap().0).is_err());
        assert!(parse_issue(130, "# 《HelloGitHub》第 130 期").is_err());
        assert!(parse_issue(130, &text.replace("另一个项目。", "")).is_err());
        assert!(parse_issue(130, &text.replace("另一个项目。", "No description")).is_err());
    }

    #[test]
    fn index_is_numeric_ordered_and_complete() {
        let index = (103..=131)
            .map(|n| format!("[第 {n} 期](/content/HelloGitHub{n}.md)"))
            .collect::<String>();
        assert_eq!(
            latest_numbers(&index, 105).unwrap(),
            (105..=131).rev().collect::<Vec<_>>()
        );
        assert_eq!(latest_numbers(&index, 128).unwrap(), [131, 130, 129, 128]);
        assert_eq!(latest_numbers(&index, 131).unwrap(), [131]);
        assert!(latest_numbers(&index.replace("Hub129.", "Hub128."), 128).is_err());
        assert!(latest_numbers(&index, 132).is_err());
    }

    #[test]
    fn cache_and_links_are_separate_from_installable_apps() {
        let store = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let mut feed = Monthly::cached(&store);
        assert_eq!(feed.issues.len(), 24);
        assert_eq!(feed.issues.last().unwrap().number, 105);
        assert!(feed.issues.iter().all(Issue::valid));
        let top = feed.issues[0].number;
        assert!(feed
            .github_url(top, None)
            .unwrap()
            .ends_with(&format!("/HelloGitHub{top}.md")));
        assert!(feed.github_url(top, Some("unlisted/entry")).is_err());
        assert!(feed.github_url(top, Some("https://example.org")).is_err());
        let repo = &feed.issues[0]
            .projects
            .iter()
            .find(|p| store.require(&p.repo).is_err())
            .unwrap()
            .repo;
        assert_eq!(
            feed.github_url(top, Some(repo)).unwrap(),
            format!("https://github.com/{repo}")
        );
        feed.checked = 123;
        feed.save(&store).unwrap();
        assert_eq!(Monthly::cached(&store).checked, 123);
        store
            .db
            .execute("UPDATE cache SET payload='{}' WHERE id=3", [])
            .unwrap();
        assert_eq!(Monthly::cached(&store).checked, 0);
    }

    #[test]
    fn previous_short_cache_is_upgraded_and_new_issues_stay_offline() {
        let store = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let mut feed = Monthly {
            checked: 10,
            issues: BUNDLED[..6].to_vec(),
        };
        feed.save(&store).unwrap();
        feed = Monthly::cached(&store);
        assert_eq!(feed.issues, *BUNDLED);
        assert_eq!(feed.checked, 0);
        let next = parse_issue(129, "# 《HelloGitHub》第 129 期\n### Rust 项目\n1、[test](https://github.com/example/app)：新刊简介。正文。\n## 声明").unwrap();
        feed = feed.updated(vec![next]).unwrap();
        assert!(feed.checked > 0);
        assert_eq!(&feed.issues[1..], BUNDLED.as_slice());
        feed.save(&store).unwrap();
        assert_eq!(Monthly::cached(&store).issues, feed.issues);
        assert_eq!(feed.issues[0].projects[0].summary, "新刊简介。");
        feed.issues[1].number = 126;
        feed.save(&store).unwrap();
        assert_eq!(Monthly::cached(&store).issues, *BUNDLED);
    }

    #[test]
    fn multiple_new_issues_and_corrections_keep_all_previous_projects_offline() {
        let store = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let issue = |number| Issue {
            number,
            projects: BUNDLED[0].projects[..2].to_vec(),
        };
        let feed = Monthly::cached(&store)
            .updated(vec![issue(130), issue(129)])
            .unwrap();
        assert_eq!(&feed.issues[2..], BUNDLED.as_slice());
        feed.save(&store).unwrap();
        let mut correction = issue(130);
        correction.projects[0].summary = "更新后的简介。".into();
        let corrected = Monthly::cached(&store)
            .updated(vec![correction.clone()])
            .unwrap();
        assert_eq!(corrected.issues[0], correction);
        assert_eq!(corrected.issues[1..], feed.issues[1..]);
        correction.projects.pop();
        assert!(Monthly::cached(&store).updated(vec![correction]).is_err());
        assert!(Monthly::cached(&store).updated(vec![issue(132)]).is_err());
        assert_eq!(Monthly::cached(&store).issues, feed.issues);
        let mut damaged = Monthly::cached(&store);
        damaged.issues.last_mut().unwrap().projects.pop();
        damaged.save(&store).unwrap();
        assert_eq!(Monthly::cached(&store).issues, *BUNDLED);
    }

    #[tokio::test]
    #[ignore = "compares the 24 shipped issues with their official sources"]
    async fn live_monthly_snapshot() {
        let client = crate::release::client().unwrap();
        for issue in BUNDLED.iter() {
            let number = issue.number;
            let text = get(&client, &format!("{SOURCE}/content/HelloGitHub{number}.md"))
                .await
                .unwrap();
            assert_eq!(&parse_issue(number, &text).unwrap(), issue);
        }
    }

    #[tokio::test]
    #[ignore = "reads the public HelloGitHub index and current issue"]
    async fn live_monthly() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let next = refresh(&app).await.unwrap();
        let top = &next.issues[0];
        let body: String = lock(&app.db)
            .unwrap()
            .db
            .query_row(
                "SELECT body FROM readmes WHERE repo=?1",
                [format!("@monthly/{}", top.number)],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(&parse_issue(top.number, &body).unwrap(), top);
        println!(
            "HelloGitHub {}: {} projects",
            top.number,
            top.projects.len()
        );
        assert_eq!(next.issues, app.startup().unwrap().monthly.issues);
    }
}
