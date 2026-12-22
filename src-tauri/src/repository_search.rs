use crate::{release, store::Result};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
pub struct Repository {
    full_name: String,
    description: Option<String>,
    language: Option<String>,
    stargazers_count: u64,
    topics: Vec<String>,
    pushed_at: Option<String>,
    archived: bool,
}

#[derive(Deserialize)]
struct Page {
    items: Vec<Repository>,
}

fn search_url(query: &str) -> Result<url::Url> {
    let text = query.trim();
    if text.is_empty() || text.chars().count() > 256 || text.contains(char::is_control) {
        return Err("请用 1 到 256 个字符描述搜索关键词".into());
    }
    url::Url::parse_with_params(
        "https://api.github.com/search/repositories",
        &[("q", text), ("per_page", "8")],
    )
    .map_err(|_| "无法生成 GitHub 搜索地址".into())
}

pub async fn search(client: &reqwest::Client, query: &str) -> Result<Vec<Repository>> {
    let response = client
        .get(search_url(query)?)
        .timeout(std::time::Duration::from_secs(18))
        .send()
        .await
        .map_err(|_| "无法连接 GitHub，请检查网络后重试")?;
    match response.status().as_u16() {
        200 => {
            let body = release::limited(response).await?;
            serde_json::from_str::<Page>(&body)
                .map(|page| page.items)
                .map_err(|_| "无法解析 GitHub 搜索结果".into())
        }
        403 | 429 => Err("GitHub 搜索受限，请稍后重试".into()),
        422 => Err("GitHub 无法识别搜索条件，请简化关键词".into()),
        status => Err(format!("GitHub 搜索暂不可用（HTTP {status}）")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn query_stays_in_one_parameter() {
        let q = "C++ 录屏 &sort=stars #test";
        let url = search_url(q).unwrap();
        assert_eq!(url.host_str(), Some("api.github.com"));
        assert_eq!(url.query_pairs().count(), 2);
        assert_eq!(url.query_pairs().next().unwrap().1, q);
        assert!(search_url(" ").is_err());
        assert!(search_url(&"a".repeat(257)).is_err());
    }

    #[tokio::test]
    #[ignore = "requires GitHub network access"]
    async fn live_repository_search() {
        let rows = search(&release::client().unwrap(), "rust-lang/rust in:name").await.unwrap();
        assert!(rows.iter().any(|row| row.full_name == "rust-lang/rust"));
    }
}
