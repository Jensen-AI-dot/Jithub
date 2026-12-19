#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use jithub::{
    charts, download as downloads, project, release as releases,
    store::{lock, Catalog, Result, Transfer},
    update, windows, Services, Shared, Startup,
};
use std::collections::BTreeMap;
use tauri::{Emitter, Manager, State};

#[tauri::command]
fn startup(app: State<'_, Shared>) -> Result<Startup> {
    app.startup()
}
#[tauri::command]
async fn check_update(app: State<'_, Shared>) -> Result<update::Check> {
    update::check_desktop(&app).await
}
#[tauri::command]
async fn install_update(id: i64, app: State<'_, Shared>, handle: tauri::AppHandle) -> Result<()> {
    update::install_update(app.inner().clone(), id).await?;
    handle.exit(0);
    Ok(())
}
#[tauri::command]
async fn download_update(sha256: String, app: State<'_, Shared>) -> Result<Transfer> {
    update::download_update(app.inner().clone(), sha256).await
}
#[tauri::command]
async fn sync_catalog(app: State<'_, Shared>) -> Result<Catalog> {
    app.sync_catalog().await
}
#[tauri::command]
async fn refresh_charts(manual: bool, app: State<'_, Shared>) -> Result<charts::Charts> {
    charts::refresh(&app, manual).await
}
#[tauri::command]
async fn readme(repo: String, app: State<'_, Shared>) -> Result<project::Readme> {
    project::readme(&app, &repo).await
}
#[tauri::command]
async fn release(repo: String, app: State<'_, Shared>) -> Result<releases::Release> {
    releases::release(repo, &app.client, &app.db, &app.releases).await
}
#[tauri::command]
fn download(repo: String, name: String, app: State<'_, Shared>) -> Result<Transfer> {
    downloads::start(app.inner().clone(), repo, name)
}
#[tauri::command]
fn remove_transfer(id: i64, app: State<'_, Shared>) -> Result<()> {
    lock(&app.db)?.remove_transfer(id)
}
#[tauri::command]
fn cancel(id: i64, app: State<'_, Shared>) -> Result<()> {
    downloads::cancel(id, &app.queue)
}
#[tauri::command]
fn reveal(id: Option<i64>, app: State<'_, Shared>) -> Result<()> {
    downloads::reveal(id, &app.db, &app.queue)
}
#[tauri::command]
fn favorite(repo: String, saved: bool, app: State<'_, Shared>) -> Result<Vec<String>> {
    lock(&app.db)?.favorite(&repo, saved)
}
#[tauri::command]
async fn installed(app: State<'_, Shared>) -> Result<BTreeMap<String, String>> {
    let repos = lock(&app.db)?
        .catalog
        .apps
        .iter()
        .filter_map(|a| a["fullName"].as_str().map(String::from))
        .collect();
    tauri::async_runtime::spawn_blocking(move || windows::inventory(repos))
        .await
        .map_err(|e| e.to_string())
}
#[tauri::command]
async fn install(repo: String, upgrade: bool, app: State<'_, Shared>) -> Result<()> {
    lock(&app.db)?.require(&repo)?;
    releases::approved(&app.releases, &repo)?;
    tauri::async_runtime::spawn_blocking(move || windows::install(&repo, upgrade))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
fn github(repo: String, releases: bool, app: State<'_, Shared>) -> Result<()> {
    if repo != "Setups-Works/getfoss" {
        lock(&app.db)?.require(&repo)?;
    }
    let url = format!(
        "https://github.com/{repo}{}",
        if releases { "/releases" } else { "" }
    );
    open_github(&url)
}

#[tauri::command]
fn search_github(query: String) -> Result<()> {
    let text = query.trim();
    if text.is_empty() || text.chars().count() > 180 {
        return Err("请输入 1 到 180 个字符".into());
    }
    let url = url::Url::parse_with_params(
        "https://github.com/search",
        &[("type", "repositories"), ("q", text)],
    )
    .map_err(|_| "无法生成搜索地址")?;
    open_github(url.as_str())
}

fn open_github(url: &str) -> Result<()> {
    std::process::Command::new("explorer.exe")
        .arg(url)
        .spawn()
        .map_err(|_| "无法打开默认浏览器")?;
    Ok(())
}

fn main() {
    let builder = tauri::Builder::default();
    // Only one queue owns the on-disk transfer state at a time.
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));
    builder
        .setup(|app| {
            let base = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&base)?;
            let handle = app.handle().clone();
            let services = Services::open(
                base.join("library.db"),
                app.path().download_dir()?.join("Jithub"),
                move |t| {
                    let _ = handle.emit("transfer", t);
                },
            )
            .map_err(std::io::Error::other)?;
            app.manage(services);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            startup,
            check_update,
            download_update,
            install_update,
            sync_catalog,
            refresh_charts,
            favorite,
            installed,
            install,
            github,
            search_github,
            release,
            readme,
            download,
            remove_transfer,
            cancel,
            reveal
        ])
        .run(tauri::generate_context!())
        .expect("Jithub failed to start");
}
