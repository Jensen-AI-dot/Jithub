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
    time::Duration,
};
use tokio::task::JoinSet;

const RAW: &str = "https://raw.githubusercontent.com";
const MAX_BATCH: usize = 8;

// Only use project-owned paths. Avoid dependency trees, sponsors, example apps and UI glyphs.
fn icon_rank(repo: &str, path: &str) -> Option<u16> {
    if path.len() > 240
        || !path.split('/').all(|s| {
            !s.is_empty()
                && !matches!(s, "." | "..")
                && s.bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"-_.@".contains(&c))
        })
    {
        return None;
    }
    let lower = path.to_ascii_lowercase();
    let file = lower.rsplit('/').next()?;
    let (stem, ext) = file.rsplit_once('.')?;
    let format = match ext {
        "png" | "webp" => 4,
        "svg" => 3,
        "ico" => 2,
        "jpg" | "jpeg" => 1,
        _ => return None,
    };
    if [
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
        "avatar",
        "profile",
        "node_modules",
        "third_party",
        "third-party",
        "vendor/",
        "fixtures/",
        "examples/",
        "templates/",
        "__tests__/",
        "social-preview",
        "wordmark",
        "header",
        "splash",
        "lockup",
    ]
    .iter()
    .any(|token| lower.contains(token))
    {
        return None;
    }
    let project = repo.split_once('/')?.1.to_ascii_lowercase();
    let parts: Vec<_> = stem.split(['-', '_', '.', '@']).collect();
    let primary = parts[0];
    let score = if stem.starts_with("favicon") {
        30
    } else if stem.starts_with("apple-touch-icon")
        || stem.starts_with("android-chrome")
        || stem.starts_with("ic_launcher")
        || lower.contains(".appiconset/")
    {
        60
    } else if matches!(
        primary,
        "logo" | "icon" | "appicon" | "app" | "mark" | "brand"
    ) || stem == project
        || stem.starts_with(&format!("{project}-logo"))
        || stem.starts_with(&format!("{project}-icon"))
        || matches!(stem, "logo192" | "logo512" | "appicon1024")
        || (stem.starts_with("square") && stem.contains("logo"))
    {
        if !parts.iter().skip(1).all(|s| {
            matches!(
                *s,
                "icon"
                    | "app"
                    | "logo"
                    | "mark"
                    | "color"
                    | "dark"
                    | "light"
                    | "round"
                    | "mac"
                    | "win"
                    | "scale"
                    | "maskable"
                    | "any"
                    | ""
            ) || s.bytes().all(|b| b.is_ascii_digit() || b == b'x')
        }) && !stem.starts_with(&project)
        {
            return None;
        }
        80
    } else {
        return None;
    };
    let size = if ["512", "256", "192", "128", "1024"]
        .iter()
        .any(|s| stem.contains(s))
    {
        7
    } else if parts
        .iter()
        .any(|s| matches!(*s, "16" | "32" | "16x16" | "32x32"))
    {
        0
    } else {
        5
    };
    let brand = if lower.contains("brand/") || lower.contains("src-tauri/icons/") {
        6
    } else {
        0
    };
    Some(
        score
            + size
            + format
            + brand
            + if stem.contains("dark") || stem.contains("light") {
                0
            } else {
                2
            },
    )
}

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
            icon_rank(repo, path).map(|_| path)
        })
        .next()
}

async fn fetch(client: &Client, url: &str, limit: usize, prefix: bool) -> Option<Vec<u8>> {
    // Leave API quota for opening repositories and their releases.
    use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
    static RETRY_AT: AtomicU64 = AtomicU64::new(0);
    let tree = url.starts_with("https://api.github.com/");
    let now = std::time::UNIX_EPOCH.elapsed().ok()?.as_secs();
    if tree && now < RETRY_AT.load(Relaxed) {
        return None;
    }
    let mut response = client
        .get(url)
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if tree {
        let number = |key: &str| {
            response
                .headers()
                .get(key)?
                .to_str()
                .ok()?
                .parse::<u64>()
                .ok()
        };
        if matches!(response.status().as_u16(), 403 | 429)
            || number("x-ratelimit-remaining").is_some_and(|left| left <= 10)
        {
            RETRY_AT.store(number("x-ratelimit-reset").unwrap_or(now + 60), Relaxed);
        }
    }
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

// Only render self-contained vector artwork. Never resolve embedded images or files.
fn svg_icon(bytes: &[u8]) -> Option<image::RgbaImage> {
    use resvg::{tiny_skia, usvg};
    if bytes.len() > 256 * 1024 {
        return None;
    }
    let xml = std::str::from_utf8(bytes).ok()?;
    if xml.contains("<!ENTITY")
        || xml.contains("<filter")
        || xml.contains("<script")
        || xml.contains("<image")
        || xml.contains("<foreignObject")
    {
        return None;
    }
    let options = usvg::Options {
        image_href_resolver: usvg::ImageHrefResolver {
            resolve_data: Box::new(|_, _, _| None),
            resolve_string: Box::new(|_, _| None),
        },
        ..Default::default()
    };
    let tree = usvg::Tree::from_str(xml, &options).ok()?;
    let size = tree.size();
    let (w, h) = (size.width(), size.height());
    if w.max(h) > w.min(h) * 1.5 {
        return None;
    }
    let scale = 96. / w.max(h);
    let mut pixmap = tiny_skia::Pixmap::new(96, 96)?;
    let transform = tiny_skia::Transform::from_scale(scale, scale)
        .post_translate((96. - w * scale) / 2., (96. - h * scale) / 2.);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
    Some(image::RgbaImage::from_fn(96, 96, |x, y| {
        let p = pixmap.pixels()[(y * 96 + x) as usize].demultiply();
        image::Rgba([p.red(), p.green(), p.blue(), p.alpha()])
    }))
}

// Store a small raster thumbnail, never the original external payload.
fn thumbnail(bytes: &[u8]) -> Option<Vec<u8>> {
    let icon = if bytes.iter().copied().find(|c| !c.is_ascii_whitespace()) == Some(b'<') {
        svg_icon(bytes)?
    } else {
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
        if w.min(h) < 16 || w.max(h) * 2 > w.min(h) * 3 {
            return None;
        }
        image.resize(96, 96, FilterType::Triangle).into_rgba8()
    };
    let first = icon.get_pixel(0, 0);
    if !icon.pixels().any(|p| p != first && p[3].max(first[3]) > 16) {
        return None;
    }
    let mut output = Cursor::new(Vec::new());
    icon.write_to(&mut output, ImageFormat::WebP).ok()?;
    Some(output.into_inner())
}

#[derive(serde::Deserialize)]
struct Tree {
    tree: Vec<Entry>,
    truncated: bool,
}

#[derive(serde::Deserialize)]
struct Entry {
    path: String,
    mode: String,
    size: Option<u64>,
}

fn candidates(repo: &str, tree: Tree) -> Vec<String> {
    let mut files: Vec<_> = tree
        .tree
        .into_iter()
        .filter_map(|entry| {
            if !matches!(entry.mode.as_str(), "100644" | "100755")
                || !matches!(entry.size, Some(1..=2_097_152))
            {
                return None;
            }
            Some((
                std::cmp::Reverse(icon_rank(repo, &entry.path)?),
                entry.path.len(),
                entry.path,
            ))
        })
        .collect();
    files.sort_unstable();
    files.into_iter().map(|(_, _, p)| p).collect()
}

async fn from_path(client: &Client, root: &str, path: &str) -> Option<Vec<u8>> {
    let bytes = fetch(client, &format!("{root}/{path}"), 2 << 20, false).await?;
    tokio::task::spawn_blocking(move || thumbnail(&bytes))
        .await
        .ok()?
}

// An empty result is cacheable only if a complete tree had no matching files.
async fn download(client: &Client, repo: &str) -> Option<Vec<u8>> {
    static SLOTS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(4);
    let _slot = SLOTS.acquire().await.ok()?;
    let root = format!("{RAW}/{repo}/HEAD");
    if let Some(bytes) = fetch(client, &format!("{root}/README.md"), 16384, true).await {
        if let Some(path) = logo_path(repo, &String::from_utf8_lossy(&bytes)) {
            if let Some(icon) = from_path(client, &root, path).await {
                return Some(icon);
            }
        }
    }
    let url = format!("https://api.github.com/repos/{repo}/git/trees/HEAD?recursive=1");
    let tree = fetch(client, &url, 5 << 20, false)
        .await
        .and_then(|data| serde_json::from_slice::<Tree>(&data).ok());
    if let Some(tree) = tree {
        let complete = !tree.truncated;
        let paths = candidates(repo, tree);
        if complete && paths.is_empty() {
            return Some(Vec::new());
        }
        for path in paths.iter().take(4) {
            if let Some(icon) = from_path(client, &root, path).await {
                return Some(icon);
            }
        }
        if complete || !paths.is_empty() {
            return None;
        }
    }
    // Large or rate-limited trees can still have icons on the raw content host.
    tokio::time::timeout(Duration::from_secs(10), async {
        for path in [
            "src-tauri/icons/icon.png",
            "docs/brand/mark-512.png",
            "logo.png",
            "public/favicon.ico",
            "favicon.ico",
            "client/public/favicon.ico",
        ] {
            if let Some(icon) = from_path(client, &root, path).await {
                return Some(icon);
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
}

pub async fn monthly_icons(app: &Shared, repos: Vec<String>) -> Result<BTreeMap<String, String>> {
    if repos.len() > MAX_BATCH || !repos.iter().all(|repo| valid_repo(repo)) {
        return Err("月刊图标请求无效".into());
    }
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
    }
    load_icons(app, repos, false).await
}

pub async fn public_icon(app: &Shared, repo: String, cached: bool) -> Result<Option<String>> {
    crate::repository::validate(&repo)?;
    let mut icons = load_icons(app, vec![repo.clone()], cached).await?;
    Ok(icons.remove(&repo))
}

async fn load_icons(
    app: &Shared,
    repos: Vec<String>,
    cached_only: bool,
) -> Result<BTreeMap<String, String>> {
    let mut icons = BTreeMap::new();
    let mut pending = JoinSet::new();
    {
        let store = lock(&app.db)?;
        for repo in repos.into_iter().collect::<HashSet<_>>() {
            let cached: Option<Vec<u8>> = store
                .db
                .query_row(
                    "SELECT webp FROM project_icons WHERE repo=?1 AND (length(webp)>0 OR checked>unixepoch()-86400)",
                    [&repo],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if let Some(bytes) = cached {
                if !bytes.is_empty() {
                    icons.insert(repo, STANDARD.encode(bytes));
                }
            } else if !cached_only {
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
                    "INSERT OR REPLACE INTO project_icons(repo,webp) VALUES(?1,?2)",
                    (&repo, &bytes),
                )
                .map_err(|e| e.to_string())?;
            if !bytes.is_empty() {
                icons.insert(repo, STANDARD.encode(bytes));
            }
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
            "icons/avatar-logo.png",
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
    fn prefers_project_marks_and_app_icons_over_favicons_and_skips_user_images() {
        let repo = "owner/cinetic";
        let mut files = [
            "docs/brand/avatar.png",
            "docs/brand/mark-512.png",
            "src/assets/icons/user.svg",
            "public/favicon.ico",
            "client/public/logo192.png",
            "app/AppIcon.appiconset/icon-256.png",
            "src-tauri/icons/icon.png",
            "assets/vendor/logo.png",
            "public/logos/apple.svg",
            "../icon.png",
            "docs/brand/mark-16.png",
            "user-icon.png",
            "a/avatars/logo.png",
            "docs/brand/mark-512-dark.png",
        ]
        .into_iter()
        .map(|path| Entry {
            path: path.into(),
            mode: "100644".into(),
            size: Some(1024),
        })
        .collect::<Vec<_>>();
        files.push(Entry {
            path: "icon.png".into(),
            mode: "120000".into(),
            size: Some(12),
        });
        files.push(Entry {
            path: "too-big/logo.png".into(),
            mode: "100644".into(),
            size: Some(3 << 20),
        });
        let paths = candidates(
            repo,
            Tree {
                tree: files,
                truncated: false,
            },
        );
        assert_eq!(paths.len(), 7, "{paths:?}");
        assert_eq!(paths.first().unwrap(), "docs/brand/mark-512.png");
        assert_eq!(paths.last().unwrap(), "public/favicon.ico");
        assert_eq!(
            logo_path(repo, "![logo](./assets/logo.svg)"),
            Some("assets/logo.svg")
        );
    }

    #[test]
    fn small_favicons_and_self_contained_svg_are_rasterized() {
        let mut icon = image::RgbaImage::new(16, 16);
        icon.put_pixel(4, 4, image::Rgba([0, 50, 155, 255]));
        let mut ico = Cursor::new(Vec::new());
        icon.write_to(&mut ico, ImageFormat::Ico).unwrap();
        let svg=br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="blue"/></svg>"#;
        for bytes in [ico.get_ref().as_slice(), svg.as_slice()] {
            let webp = thumbnail(bytes).unwrap();
            assert_eq!(&webp[8..12], b"WEBP");
        }
        assert!(thumbnail(
            br#"<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///a.png"/></svg>"#
        )
        .is_none());
    }

    #[test]
    fn thumbnails_reject_empty_or_oversized_images_and_banners() {
        assert!(thumbnail(b"<svg></svg>").is_none());
        for (w, h) in [(64, 64), (8, 8), (300, 80), (2050, 2050)] {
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
    async fn upgrading_discards_legacy_avatars_but_keeps_new_thumbnails_and_favorites() {
        let db = rusqlite::Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE monthly_icons(repo TEXT PRIMARY KEY,webp BLOB);
            INSERT INTO monthly_icons VALUES('a/b',x'01');",
        )
        .unwrap();
        let store = crate::store::Storage::new(db).unwrap();
        assert!(!store.db.table_exists(None, "monthly_icons").unwrap());
        store
            .db
            .execute_batch(
                "INSERT INTO saved(repo) VALUES('a/b');
            INSERT INTO project_icons(repo,webp) VALUES('a/b',x'02')",
            )
            .unwrap();
        let store = crate::store::Storage::new(store.db).unwrap();
        assert_eq!(
            store
                .db
                .query_row(
                    "SELECT webp FROM project_icons WHERE repo='a/b'",
                    [],
                    |row| row.get::<_, Vec<u8>>(0)
                )
                .unwrap(),
            vec![2]
        );
        assert_eq!(
            store
                .db
                .query_row("SELECT count(*) FROM saved", [], |row| row.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }

    #[tokio::test]
    async fn monthly_icon_batches_require_monthly_projects() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repo = "MoFeng2223/BrimDeck";
        let bytes = include_bytes!("../../../public/monthly-icons/MoFeng2223__BrimDeck.webp");
        lock(&app.db)
            .unwrap()
            .db
            .execute(
                "INSERT INTO project_icons(repo,webp) VALUES(?1, ?2)",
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
    async fn public_icon_cache_is_case_insensitive_and_accepts_only_repository_names() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        assert!(public_icon(&app, "a/b".into(), true)
            .await
            .unwrap()
            .is_none());
        for bad in ["a/../b", "https://example.org", "a/b?size=90", "a/%2e"] {
            assert!(public_icon(&app, bad.into(), false).await.is_err());
        }
        let bytes = include_bytes!("../../../public/monthly-icons/MoFeng2223__BrimDeck.webp");
        lock(&app.db)
            .unwrap()
            .db
            .execute(
                "INSERT INTO project_icons(repo,webp) VALUES('A/B', ?1)",
                [bytes.as_slice()],
            )
            .unwrap();
        assert_eq!(
            public_icon(&app, "a/b".into(), true).await.unwrap(),
            Some(STANDARD.encode(bytes))
        );
    }

    #[tokio::test]
    #[ignore = "loads real icons from the repository tree and checks the offline cache"]
    async fn live_project_icons() {
        let app = crate::Services::open(":memory:".into(), std::env::temp_dir(), |_| {}).unwrap();
        let repo = "Leonxlnx/cinetic";
        let found = public_icon(&app, repo.into(), false)
            .await
            .unwrap()
            .unwrap();
        let logo = from_path(
            &app.client,
            &format!("{RAW}/{repo}/HEAD"),
            "docs/brand/mark-512.png",
        )
        .await
        .unwrap();
        assert_eq!(found, STANDARD.encode(logo));
        assert_eq!(
            public_icon(&app, repo.to_lowercase(), true).await.unwrap(),
            Some(found)
        );
    }
}
