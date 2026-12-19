//! Only projects missing from the shipped icon sets need network requests.
use super::Monthly;
use crate::{
    store::{lock, valid_repo, Result},
    Shared,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{imageops::FilterType, ImageFormat, ImageReader, Limits};
use reqwest::Client;
use rusqlite::OptionalExtension;
use std::{
    collections::{BTreeMap, HashSet},
    io::Cursor,
    sync::LazyLock,
    time::Duration,
};
use tokio::task::JoinSet;

const RAW: &str = "https://raw.githubusercontent.com";
const MAX_BATCH: usize = 8;

// Accept a named bitmap from this repository only. Never use an arbitrary README URL.
fn logo_path<'a>(repo: &str, readme: &'a str) -> Option<&'a str> {
    let raw_prefix = format!("{RAW}/{repo}/");
    let github_prefix = format!("https://github.com/{repo}/");
    readme
        .split(['(', '"', '\''])
        .skip(1)
        .filter_map(|token| {
            let src = token.split([')', '?', '#', ' ', '\n', '\r']).next()?;
            let path = if let Some(rest) = src.strip_prefix(&raw_prefix) {
                rest.split_once('/')?.1
            } else if let Some(rest) = src.strip_prefix(&github_prefix) {
                rest.strip_prefix("blob/")
                    .or_else(|| rest.strip_prefix("raw/"))?
                    .split_once('/')?
                    .1
            } else {
                src.strip_prefix("./")
                    .or_else(|| src.strip_prefix('/'))
                    .unwrap_or(src)
            };
            if path.len() > 200 {
                return None;
            }
            let lower = path.to_ascii_lowercase();
            let (stem, ext) = lower.rsplit('/').next()?.rsplit_once('.')?;
            (matches!(ext, "png" | "webp" | "jpg" | "jpeg")
                && stem
                    .split(['-', '_', '.'])
                    .any(|s| matches!(s, "logo" | "icon" | "appicon" | "favicon"))
                && ![
                    "sponsor",
                    "badge",
                    "banner",
                    "screenshot",
                    "partner",
                    "paypal",
                    "donate",
                    "donation",
                    "buymeacoffee",
                    "architecture",
                    "boilerplate",
                ]
                .iter()
                .any(|s| lower.contains(s))
                && path.split('/').all(|s| {
                    !s.is_empty()
                        && s != "."
                        && s != ".."
                        && s.bytes()
                            .all(|c| c.is_ascii_alphanumeric() || b"-_.".contains(&c))
                }))
            .then_some(path)
        })
        .next()
}

async fn fetch(client: &Client, url: &str, limit: usize, prefix: bool) -> Option<Vec<u8>> {
    let mut response = client
        .get(url)
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() || response.url().as_str() != url {
        return None;
    }
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if data.len() + chunk.len() > limit {
            if !prefix {
                return None;
            }
            data.extend_from_slice(&chunk[..limit - data.len()]);
            break;
        }
        data.extend_from_slice(&chunk);
    }
    Some(data)
}

// Store a small, decoded and re-encoded raster, never the original external payload.
fn thumbnail(bytes: &[u8]) -> Option<Vec<u8>> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(2048);
    limits.max_image_height = Some(2048);
    limits.max_alloc = Some(32 << 20);
    reader.limits(limits);
    let image = reader.decode().ok()?;
    let (w, h) = (image.width(), image.height());
    if w.min(h) < 32 || w.max(h) * 2 > w.min(h) * 3 {
        return None;
    }
    let icon = image.resize(96, 96, FilterType::Triangle).into_rgba8();
    let first = icon.get_pixel(0, 0);
    if !icon.pixels().any(|p| p != first && p[3].max(first[3]) > 16) {
        return None;
    }
    let mut output = Cursor::new(Vec::new());
    icon.write_to(&mut output, ImageFormat::WebP).ok()?;
    Some(output.into_inner())
}

// Looking up an organization by login on the avatar CDN can return GitHub's generic
// placeholder with HTTP 200. Resolve the public profile picture to its numeric owner ID.
fn avatar_url(location: &str) -> Option<String> {
    let id = location
        .strip_prefix("https://avatars.githubusercontent.com/u/")?
        .split('?')
        .next()?;
    if id.is_empty() || !id.bytes().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some(format!(
        "https://avatars.githubusercontent.com/u/{id}?s=96&v=4"
    ))
}

async fn avatar(client: &Client, owner: &str) -> Option<Vec<u8>> {
    // Inspect the single image redirect without changing the download client's allowlist.
    static PROFILE: LazyLock<reqwest::Result<Client>> = LazyLock::new(|| {
        Client::builder()
            .https_only(true)
            .user_agent(concat!("Jithub/", env!("CARGO_PKG_VERSION")))
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(6))
            .build()
    });
    let response = PROFILE
        .as_ref()
        .ok()?
        .get(format!("https://github.com/{owner}.png?size=96"))
        .send()
        .await
        .ok()?;
    if !response.status().is_redirection() {
        return None;
    }
    let location = response
        .headers()
        .get(reqwest::header::LOCATION)?
        .to_str()
        .ok()?;
    thumbnail(&fetch(client, &avatar_url(location)?, 128 << 10, false).await?)
}

async fn download(client: &Client, repo: &str) -> Option<Vec<u8>> {
    let (owner, _) = repo.split_once('/')?;
    let root = format!("{RAW}/{repo}/HEAD");
    if let Some(bytes) = fetch(client, &format!("{root}/README.md"), 8192, true).await {
        if let Some(path) = logo_path(repo, &String::from_utf8_lossy(&bytes)) {
            if let Some(icon) = fetch(client, &format!("{root}/{path}"), 2 << 20, false)
                .await
                .and_then(|data| thumbnail(&data))
            {
                return Some(icon);
            }
        }
    }
    avatar(client, owner).await
}

pub async fn monthly_icons(app: &Shared, repos: Vec<String>) -> Result<BTreeMap<String, String>> {
    if repos.len() > MAX_BATCH || !repos.iter().all(|repo| valid_repo(repo)) {
        return Err("月刊图标请求无效".into());
    }
    let mut icons = BTreeMap::new();
    let mut pending = JoinSet::new();
    {
        let store = lock(&app.db)?;
        let monthly = Monthly::cached(&store);
        let allowed: HashSet<_> = monthly
            .issues
            .iter()
            .flat_map(|i| &i.projects)
            .map(|p| &p.repo)
            .collect();
        if !repos.iter().all(|r| allowed.contains(r)) {
            return Err("月刊未收录该仓库".into());
        }
        for repo in repos.into_iter().collect::<HashSet<_>>() {
            let cached: Option<Vec<u8>> = store
                .db
                .query_row(
                    "SELECT webp FROM monthly_icons WHERE repo=?1",
                    [&repo],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if let Some(bytes) = cached {
                icons.insert(repo, STANDARD.encode(bytes));
            } else {
                let client = app.client.clone();
                pending.spawn(
                    async move { download(&client, &repo).await.map(|bytes| (repo, bytes)) },
                );
            }
        }
    }
    while let Some(result) = pending.join_next().await {
        // Individual failures do not hide the issue. Missing icons retry on the next refresh.
        if let Ok(Some((repo, bytes))) = result {
            lock(&app.db)?
                .db
                .execute(
                    "INSERT OR REPLACE INTO monthly_icons(repo,webp) VALUES(?1,?2)",
                    (&repo, &bytes),
                )
                .map_err(|e| e.to_string())?;
            icons.insert(repo, STANDARD.encode(bytes));
        }
    }
    Ok(icons)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logo_must_be_a_local_project_image() {
        let repo = "owner/App";
        for (text, path) in [
            ("![logo](./docs/logo.png?raw=true)", "docs/logo.png"),
            (
                "<img src='https://raw.githubusercontent.com/owner/App/main/icon-128.png'>",
                "icon-128.png",
            ),
            (
                "<img src=\"https://github.com/owner/App/blob/master/res/app_icon.webp\">",
                "res/app_icon.webp",
            ),
        ] {
            assert_eq!(logo_path(repo, text), Some(path));
        }
        for path in [
            "https://other.com/logo.png",
            "../icon.png",
            "//outside/logo.jpg",
            "https://raw.githubusercontent.com/owner/App2/main/logo.png",
            "sponsors/logo.png",
            "app-banner-logo.png",
            "res/PayPal_logo.png",
            "donate/icon.png",
            "donations/logo.png",
            "buymeacoffee-logo.png",
            "docs/architecture-logo.png",
            "extension-boilerplate/assets/icon.png",
            "icons/logo.svg",
            "docs/preview.webp",
            "docs/%2e%2e/icon.jpg",
        ] {
            assert!(
                logo_path(repo, &format!("![x]({path})")).is_none(),
                "{path}"
            );
        }
    }

    #[test]
    fn profile_pictures_only_use_github_numeric_avatar_ids() {
        let url = "https://avatars.githubusercontent.com/u/1728152?s=96&v=4";
        assert_eq!(avatar_url(url).as_deref(), Some(url));
        for path in [
            "https://avatars.githubusercontent.com/NVIDIA?size=96",
            "https://avatars.githubusercontent.com/u/",
            "https://avatars.githubusercontent.com/u/123/other",
            "https://avatars.githubusercontent.com.evil/u/123",
            "https://github.com/u/123",
            "http://avatars.githubusercontent.com/u/123",
        ] {
            assert_eq!(avatar_url(path), None, "{path}");
        }
    }

    #[test]
    fn thumbnails_reject_empty_or_oversized_images_and_banners() {
        assert!(thumbnail(b"<svg></svg>").is_none());
        for (w, h) in [(64, 64), (16, 16), (300, 80), (2050, 2050)] {
            let mut image = image::RgbaImage::new(w, h);
            if w != 64 {
                image.put_pixel(0, 0, image::Rgba([0, 30, 155, 255]));
            }
            let mut data = Cursor::new(Vec::new());
            image.write_to(&mut data, ImageFormat::Png).unwrap();
            assert!(thumbnail(&data.into_inner()).is_none());
        }
    }

    #[tokio::test]
    async fn only_monthly_projects_can_read_cached_icons() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repo = "MoFeng2223/BrimDeck";
        let bytes = include_bytes!("../../../public/monthly-icons/MoFeng2223__BrimDeck.webp");
        lock(&app.db)
            .unwrap()
            .db
            .execute(
                "INSERT INTO monthly_icons VALUES(?1, ?2)",
                (repo, bytes.as_slice()),
            )
            .unwrap();
        let icons = monthly_icons(&app, vec![repo.into(), repo.into()])
            .await
            .unwrap();
        assert_eq!(icons.len(), 1);
        assert_eq!(icons[repo], STANDARD.encode(bytes));
        assert!(monthly_icons(&app, vec![repo.into(); MAX_BATCH + 1])
            .await
            .is_err());
        assert!(monthly_icons(&app, vec!["not/in-catalog".into()])
            .await
            .is_err());
        assert!(monthly_icons(&app, vec!["a/../b".into()]).await.is_err());
    }

    #[tokio::test]
    #[ignore = "checks repository logos, personal and organization avatars and offline caching"]
    async fn live_monthly_icons() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repos = vec![
            "MoFeng2223/BrimDeck".to_owned(),
            "da-luce/astroterm".to_owned(),
            "NVIDIA/auto-ontology".to_owned(),
        ];
        let icons = monthly_icons(&app, repos.clone()).await.unwrap();
        assert_eq!(icons.len(), repos.len());
        for data in icons.values() {
            let image = image::load_from_memory(&STANDARD.decode(data).unwrap()).unwrap();
            assert_eq!((image.width(), image.height()), (96, 96));
        }
        let logo = fetch(
            &app.client,
            &format!("{RAW}/MoFeng2223/BrimDeck/HEAD/docs/icon.png"),
            2 << 20,
            false,
        )
        .await
        .unwrap();
        assert_eq!(icons[&repos[0]], STANDARD.encode(thumbnail(&logo).unwrap()));
        let organization = fetch(
            &app.client,
            "https://avatars.githubusercontent.com/u/1728152?s=96&v=4",
            128 << 10,
            false,
        )
        .await
        .unwrap();
        assert_eq!(
            icons[&repos[2]],
            STANDARD.encode(thumbnail(&organization).unwrap())
        );
        assert_eq!(icons, monthly_icons(&app, repos).await.unwrap());
    }
}
