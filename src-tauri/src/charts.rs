//! Keep mutable GitHub data separate from the trusted local download catalog.
use crate::{
    release::limited,
    store::{lock, Result, Storage},
    Shared,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, time::Duration};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    stars: u64,
    pushed_at: String,
    at: i64,
}
#[derive(Clone, Default, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Charts {
    entries: HashMap<String, Stats>,
    checked: i64,
    next: i64,
    warning: String,
}
impl Charts {
    pub fn cached(store: &Storage) -> Self {
        store
            .db
            .query_row("SELECT payload FROM cache WHERE id=2", [], |r| {
                r.get::<_, String>(0)
            })
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }
    fn save(&self, store: &Storage) -> Result<()> {
        let payload = serde_json::to_string(self).map_err(|e| e.to_string())?;
        store
            .db
            .execute(
                "INSERT OR REPLACE INTO cache(id,payload) VALUES(2,?1)",
                [payload],
            )
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    fn update(&mut self, items: &[Value], requested: &[String], now: i64) {
        for item in items {
            let (Some(name), Some(stars), Some(date)) = (
                item["full_name"].as_str(),
                item["stargazers_count"].as_u64(),
                item["pushed_at"].as_str(),
            ) else {
                continue;
            };
            let key = name.to_ascii_lowercase();
            if !requested.contains(&key) || OffsetDateTime::parse(date, &Rfc3339).is_err() {
                continue;
            }
            self.entries.insert(
                key,
                Stats {
                    stars,
                    pushed_at: date.to_owned(),
                    at: now,
                },
            );
        }
    }
}
fn clock() -> i64 {
    OffsetDateTime::now_utc().unix_timestamp()
}
fn reset_at(headers: &reqwest::header::HeaderMap, now: i64) -> i64 {
    let seconds = |k: &str| {
        headers
            .get(k)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<i64>().ok())
    };
    seconds("x-ratelimit-reset")
        .unwrap_or(0)
        .max(now.saturating_add(seconds("retry-after").unwrap_or(0)))
        .max(now + 65)
}

pub async fn refresh(app: &Shared, manual: bool) -> Result<Charts> {
    let _guard = app.chart_sync.lock().await;
    let (mut charts, mut repos) = {
        let s = lock(&app.db)?;
        let mut rows = s
            .catalog
            .apps
            .iter()
            .map(|a| {
                (
                    a["fullName"].as_str().unwrap().to_ascii_lowercase(),
                    a["stars"].as_u64().unwrap(),
                )
            })
            .collect::<Vec<_>>();
        rows.sort_by_key(|a| std::cmp::Reverse(a.1));
        (
            Charts::cached(&s),
            rows.into_iter().map(|a| a.0).collect::<Vec<_>>(),
        )
    };
    let now = clock();
    if now < charts.next || (!manual && now < charts.checked + 300) {
        return Ok(charts);
    }
    charts.entries.retain(|k, _| repos.contains(k));
    // At most nine searches per refresh, below GitHub's anonymous search limit.
    // Promote older entries after partial responses so tail entries are not starved.
    if !charts.entries.is_empty() {
        repos.sort_by_key(|k| charts.entries.get(k).map_or(0, |s| s.at));
    }
    charts.warning.clear();
    let mut next = now + 65;
    for (index, batch) in repos.chunks(45).take(9).enumerate() {
        let mut q = batch
            .iter()
            .map(|id| format!("repo:{id}"))
            .collect::<Vec<_>>()
            .join(" ");
        q.push_str(" fork:true");
        let Ok(r) = app
            .client
            .get("https://api.github.com/search/repositories")
            .query(&[("q", q.as_str()), ("per_page", "100"), ("sort", "stars")])
            .timeout(Duration::from_secs(15))
            .send()
            .await
        else {
            charts.warning = "网络未连接，保留上次数据".into();
            break;
        };
        let exhausted = r
            .headers()
            .get("x-ratelimit-remaining")
            .is_some_and(|v| v == "0");
        if exhausted || matches!(r.status().as_u16(), 403 | 429) {
            next = reset_at(r.headers(), clock());
        }
        if !r.status().is_success() {
            charts.warning = match r.status().as_u16() {
                403 | 429 => "GitHub 暂时限流，稍后自动重试".into(),
                n => format!("GitHub 暂时不可用（HTTP {n}）"),
            };
            break;
        }
        let value = limited(r)
            .await
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok());
        let Some(items) = value.as_ref().and_then(|v| v["items"].as_array()) else {
            charts.warning = "无法读取星标数据".into();
            break;
        };
        charts.update(items, batch, now);
        if exhausted && (index + 1) * 45 < repos.len() {
            charts.warning = "GitHub 暂时限流，稍后自动重试".into();
            break;
        }
    }
    charts.checked = now;
    charts.next = next.max(clock() + 1);
    if !charts.entries.values().any(|s| s.at == now) && charts.warning.is_empty() {
        charts.warning = "暂未取得新的星标数据".into()
    }
    charts.save(&*lock(&app.db)?)?;
    Ok(charts)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;
    use serde_json::json;
    #[test]
    fn known_projects_only_and_persistent_partial_results() {
        let mut store = Storage::new(Connection::open_in_memory().unwrap()).unwrap();
        let mut charts = Charts::default();
        let row = |id: &str, n: u64| json!({"full_name":id,"stargazers_count":n,"pushed_at":"2026-01-04T19:00:00Z","downloads":{"unsafe":true}});
        charts.update(
            &[row("a/b", 7), row("Unknown/Repo", 8), row("A/C", 4)],
            &["a/b".into(), "a/c".into()],
            100,
        );
        charts.update(&[row("A/B", 5)], &["a/b".into()], 200);
        assert_eq!(charts.entries.len(), 2);
        assert_eq!(charts.entries["a/c"].at, 100);
        charts.save(&store).unwrap();
        store.save_catalog(crate::store::SEED).unwrap();
        let old = Charts::cached(&store);
        assert_eq!(old.entries["a/b"].stars, 5);
        assert_eq!(old.entries["a/c"].stars, 4);
    }
    #[test]
    fn rate_headers_take_precedence() {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert("retry-after", "120".parse().unwrap());
        assert_eq!(reset_at(&headers, 1000), 1120);
        headers.insert("x-ratelimit-reset", "1300".parse().unwrap());
        assert_eq!(reset_at(&headers, 1000), 1300);
    }
    #[tokio::test]
    #[ignore = "uses the public GitHub search quota"]
    async fn live_chart() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let c = refresh(&app, true).await.unwrap();
        println!("Updated {} projects. {}", c.entries.len(), c.warning);
        assert!(!c.entries.is_empty());
        assert_eq!(refresh(&app, false).await.unwrap().checked, c.checked);
    }
}
