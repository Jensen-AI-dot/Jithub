use super::{Asset, Client, Manifest, Response, Result};
use serde::Deserialize;
use std::time::Duration;

const LATEST: &str = "https://api.github.com/repos/Jensen-AI-dot/Jithub/releases/latest";
const INVALID: &str = "GitHub 正式版信息无效";
const NETWORK: &str = "无法读取 GitHub 正式版";

#[derive(Deserialize)]
struct Release {
    draft: bool,
    prerelease: bool,
    tag_name: String,
    published_at: String,
    body: Option<String>,
    assets: Vec<Asset>,
}

pub(super) fn url(version: &str, file: &str) -> String {
    format!("https://github.com/Jensen-AI-dot/Jithub/releases/download/v{version}/{file}")
}

// Release descriptions are rendered as plain text. Skip artifact tables and checksum blocks.
fn notes(body: &str) -> String {
    let mut text = String::new();
    let mut fenced = false;
    for line in body.lines().map(str::trim) {
        if line.starts_with("```") {
            fenced = !fenced;
            continue;
        }
        if fenced || line.is_empty() || line.starts_with('|') || line == "---" {
            continue;
        }
        if line.starts_with('#') {
            let title = line.trim_start_matches('#').trim();
            if title.contains("校验") || title.contains("SHA") || title.starts_with("下载") {
                break;
            }
            continue;
        }
        if line
            .split_whitespace()
            .any(|word| word.len() == 64 && word.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            continue;
        }
        let clean = line.replace("**", "").replace('`', "");
        let clean = clean
            .strip_prefix("- ")
            .or_else(|| clean.strip_prefix("* "))
            .map_or_else(|| clean.clone(), |item| format!("• {item}"));
        if text.len() + clean.len() + 1 > 8192 {
            break;
        }
        text.push_str(&clean);
        text.push('\n');
    }
    text.trim_end().to_owned()
}

fn parse(body: &str, target: &str) -> Result<Manifest> {
    let release: Release = serde_json::from_str(body).map_err(|_| INVALID)?;
    if release.draft || release.prerelease {
        return Err(INVALID.into());
    }
    let version = release.tag_name.strip_prefix('v').ok_or(INVALID)?;
    let name = super::installer_name(version, target).map_err(|_| INVALID)?;
    let mut installers = release.assets.iter().filter(|a| a.name == name);
    let asset = installers.next().ok_or(if target.starts_with("macos-") {
        "GitHub 最新正式版暂未提供适用于这台 Mac 的安装包"
    } else {
        INVALID
    })?;
    if installers.next().is_some() || asset.url != url(version, &name) {
        return Err(INVALID.into());
    }
    let sha256 = asset
        .digest
        .as_deref()
        .and_then(|s| s.strip_prefix("sha256:"))
        .ok_or(INVALID)?;
    Manifest {
        version: version.into(),
        target: target.into(),
        file: name,
        size: asset.size,
        sha256: sha256.into(),
        published_at: release.published_at,
        notes: notes(release.body.as_deref().unwrap_or_default()),
    }
    .validate(target)
    .map_err(|_| INVALID.into())
}

fn client() -> Result<Client> {
    Client::builder()
        .user_agent(concat!("Jithub/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .connect_timeout(Duration::from_secs(6))
        .read_timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::custom(|a| {
            let dest = a.url();
            // Metadata must come directly from our fixed repository. Only release
            // downloads can redirect, and only to the GitHub asset CDN.
            if a.previous().len() <= 4
                && a.previous()
                    .first()
                    .is_some_and(|u| u.host_str() == Some("github.com"))
                && dest.scheme() == "https"
                && dest.port().is_none()
                && dest.username().is_empty()
                && dest.password().is_none()
                && matches!(
                    dest.host_str(),
                    Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")
                )
            {
                a.follow()
            } else {
                a.error(INVALID)
            }
        }))
        .build()
        .map_err(|_| NETWORK.into())
}

pub(super) async fn latest() -> Result<Manifest> {
    let response = client()?
        .get(LATEST)
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|_| NETWORK)?;
    if response.status() != 200 {
        return Err(format!("{NETWORK}（HTTP {}）", response.status().as_u16()));
    }
    let target = if cfg!(target_os = "macos") {
        if crate::platform::architecture() == "ARM64" {
            "macos-arm64"
        } else {
            "macos-x64"
        }
    } else {
        "windows-x64"
    };
    parse(&crate::release::limited(response).await?, target)
}

pub(crate) async fn response(asset: &Asset) -> Result<Response> {
    client()?
        .get(&asset.url)
        .send()
        .await
        .map_err(|_| NETWORK.into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn mac_updates_require_the_right_architecture_and_checksum() {
        let file = "Jithub-1.2.3-macos-arm64.dmg";
        let mut release = json!({"tag_name":"v1.2.3", "draft":false, "prerelease":false,
            "published_at":"2026-12-19T01:00:00Z",
            "assets":[{"name":file,"size":2048,"digest":format!("sha256:{}", "a".repeat(64)),"browser_download_url":url("1.2.3",file)}]});
        assert_eq!(
            parse(&release.to_string(), "macos-arm64").unwrap().file,
            file
        );
        assert!(parse(&release.to_string(), "macos-x64").is_err());
        assert!(parse(&release.to_string(), "windows-x64").is_err());
        release["assets"][0]["digest"] = json!(null);
        assert!(parse(&release.to_string(), "macos-arm64").is_err());
    }

    #[test]
    fn requires_the_stable_tag_exact_installer_and_github_digest() {
        let file = "Jithub-1.2.3-windows-x64-Setup.exe";
        let data = json!({"tag_name":"v1.2.3", "draft":false, "prerelease":false,
            "published_at":"2026-12-19T01:00:00Z", "body":"## 更新内容\n- **更新** `Jithub`\n## SHA-256\n...",
            "assets":[{"name":file,"size":1024,"digest":format!("sha256:{}", "a".repeat(64)),"browser_download_url":url("1.2.3",file)}]});
        let m = parse(&data.to_string(), "windows-x64").unwrap();
        assert_eq!(m.notes, "• 更新 Jithub");
        assert_eq!(m.sha256, "a".repeat(64));
        for (path, value) in [
            ("/draft", json!(true)),
            ("/prerelease", json!(true)),
            ("/tag_name", json!("v1.2.4")),
            ("/assets/0/name", json!("portable.zip")),
            (
                "/assets/0/browser_download_url",
                json!(url("1.2.3", file).replace("Jensen-AI-dot", "other")),
            ),
            ("/assets/0/digest", json!(null)),
            ("/assets/0/digest", json!("sha256:abc")),
            ("/assets/0/size", json!(0)),
        ] {
            let mut bad = data.clone();
            *bad.pointer_mut(path).unwrap() = value;
            assert!(parse(&bad.to_string(), "windows-x64").is_err(), "{path}");
        }
    }
}
