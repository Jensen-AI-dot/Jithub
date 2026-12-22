#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
use jithub::{
    ai, charts, download as downloads, monthly, platform, project, release as releases,
    repository, setup_lists, software,
    store::{lock, Catalog, Result, Transfer},
    translation, update, Services, Shared, Startup,
};
use std::collections::BTreeMap;
use tauri::{Emitter, Manager, State};

#[tauri::command]
fn startup(app: State<'_, Shared>) -> Result<Startup> {
    app.startup()
}
#[cfg(windows)]
#[tauri::command]
fn load_ai_settings() -> Result<Option<jithub::ai_settings::Settings>> {
    jithub::ai_settings::load()
}
#[cfg(windows)]
#[tauri::command]
fn save_ai_settings(settings: jithub::ai_settings::Settings) -> Result<()> {
    jithub::ai_settings::save(settings)
}
#[tauri::command]
async fn ask_ai(request: ai::Request) -> Result<String> {
    ai::ask(request).await
}
#[tauri::command]
async fn check_update(app: State<'_, Shared>) -> Result<update::Check> {
    update::check_desktop(&app).await
}
#[tauri::command]
async fn install_update(id: i64, app: State<'_, Shared>, handle: tauri::AppHandle) -> Result<()> {
    let _guard = app.software.try_lock().map_err(|_| "请等待软件操作完成")?;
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
async fn refresh_monthly(app: State<'_, Shared>) -> Result<monthly::Monthly> {
    monthly::refresh(&app).await
}
#[tauri::command]
async fn monthly_document(
    number: u32,
    repo: Option<String>,
    app: State<'_, Shared>,
) -> Result<project::Readme> {
    monthly::document(&app, number, repo.as_deref()).await
}
#[tauri::command]
async fn monthly_info(number: u32, repo: String, app: State<'_, Shared>) -> Result<monthly::Info> {
    monthly::info(&app, number, &repo).await
}
#[tauri::command]
async fn monthly_icons(
    repos: Vec<String>,
    app: State<'_, Shared>,
) -> Result<BTreeMap<String, String>> {
    monthly::monthly_icons(&app, repos).await
}
#[tauri::command]
fn open_monthly(number: u32, repo: Option<String>, app: State<'_, Shared>) -> Result<()> {
    let url = monthly::Monthly::cached(&*lock(&app.db)?).github_url(number, repo.as_deref())?;
    platform::open_github(&url)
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
async fn translate_readme(
    repo: String,
    revision: String,
    ranges: Vec<[usize; 2]>,
    app: State<'_, Shared>,
) -> Result<translation::Translations> {
    translation::translate(&app, &repo, &revision, &ranges).await
}
#[tauri::command]
async fn translate_notes(
    repo: String,
    revision: String,
    ranges: Vec<[usize; 2]>,
    app: State<'_, Shared>,
) -> Result<translation::Translations> {
    translation::translate_notes(&app, &repo, &revision, &ranges).await
}
#[tauri::command]
async fn release(repo: String, app: State<'_, Shared>) -> Result<releases::Details> {
    releases::details(&app, repo).await
}
#[tauri::command]
fn download(
    repo: String,
    name: String,
    source: Option<downloads::Source>,
    app: State<'_, Shared>,
) -> Result<Transfer> {
    downloads::start(app.inner().clone(), repo, name, source.unwrap_or_default())
}
#[tauri::command]
fn remove_transfer(id: i64, app: State<'_, Shared>) -> Result<()> {
    downloads::remove(id, &app)
}
#[tauri::command]
fn pause(id: i64, app: State<'_, Shared>) -> Result<()> {
    downloads::pause(id, &app)
}
#[tauri::command]
async fn resume_download(
    id: i64,
    source: Option<downloads::Source>,
    app: State<'_, Shared>,
) -> Result<Transfer> {
    downloads::resume(app.inner().clone(), id, source).await
}
#[tauri::command]
fn cancel(id: i64, app: State<'_, Shared>) -> Result<()> {
    downloads::cancel(id, &app)
}
#[tauri::command]
async fn change_download_directory(
    reset: bool,
    window: tauri::WebviewWindow,
    app: State<'_, Shared>,
) -> Result<Option<String>> {
    let directory = if reset {
        app.queue.default_directory.clone()
    } else {
        let current = app.download_directory()?;
        let mut dialog = rfd::AsyncFileDialog::new()
            .set_parent(&window)
            .set_title("选择下载文件夹");
        if current.is_dir() {
            dialog = dialog.set_directory(current);
        }
        let Some(folder) = dialog.pick_folder().await else {
            return Ok(None);
        };
        folder.path().to_owned()
    };
    app.set_download_directory(&directory).await.map(Some)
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
fn get_setup_lists(app: State<'_, Shared>) -> Result<Vec<setup_lists::SetupList>> {
    setup_lists::load(&lock(&app.db)?.db, None)
}
#[tauri::command]
fn save_setup_list(
    id: Option<i64>,
    name: String,
    repos: Vec<String>,
    app: State<'_, Shared>,
) -> Result<setup_lists::SetupList> {
    setup_lists::save(&lock(&app.db)?.db, id, &name, repos)
}
#[tauri::command]
fn delete_setup_list(id: i64, app: State<'_, Shared>) -> Result<()> {
    setup_lists::delete(&lock(&app.db)?.db, id)
}
#[tauri::command]
fn export_setup_list(id: i64, app: State<'_, Shared>) -> Result<String> {
    let list = setup_lists::load(&lock(&app.db)?.db, Some(id))?
        .pop()
        .ok_or("清单已不存在")?;
    setup_lists::export(&list, &app.download_directory()?)
}
#[tauri::command]
async fn installed(app: State<'_, Shared>) -> Result<software::Inventory> {
    let app = app.inner().clone();
    tauri::async_runtime::spawn_blocking(move || software::inventory(app))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn manage(
    repo: String,
    operation: software::Operation,
    version: Option<String>,
    app: State<'_, Shared>,
) -> Result<()> {
    software::manage(app.inner().clone(), repo, operation, version).await
}
#[tauri::command]
fn github(repo: String, releases: bool) -> Result<()> {
    platform::open_github(&repository::github_url(&repo, releases)?)
}
#[tauri::command]
async fn public_icon(repo: String, cached: bool, app: State<'_, Shared>) -> Result<Option<String>> {
    monthly::public_icon(&app, repo, cached).await
}
#[tauri::command]
async fn public_repository(repo: String, app: State<'_, Shared>) -> Result<repository::Metadata> {
    repository::metadata(&app, &repo).await
}
#[tauri::command]
async fn public_readme(repo: String, app: State<'_, Shared>) -> Result<repository::Document> {
    repository::readme(&app, &repo).await
}
#[tauri::command]
async fn public_release(repo: String, app: State<'_, Shared>) -> Result<Option<repository::Published>> {
    repository::latest(&app, &repo).await
}

#[tauri::command]
async fn find_repositories(query: String, app: State<'_, Shared>) -> Result<Vec<jithub::repository_search::Repository>> {
    jithub::repository_search::search(&app.client, &query).await
}
#[tauri::command]
fn search_github(query: String) -> Result<()> {
    platform::open_github(github_search_url(&query)?.as_str())
}

fn github_search_url(query: &str) -> Result<url::Url> {
    let text = query.trim();
    if text.is_empty() || text.chars().count() > 180 {
        return Err("请输入 1 到 180 个字符".into());
    }
    url::Url::parse_with_params(
        "https://github.com/search",
        &[("type", "repositories"), ("q", text)],
    )
    .map_err(|_| "无法生成搜索地址".into())
}

fn main() {
    let builder = tauri::Builder::default();
    // Only one queue owns the on-disk transfer state at a time.
    #[cfg(any(windows, target_os = "macos"))]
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
            ask_ai,
            #[cfg(windows)]
            load_ai_settings,
            #[cfg(windows)]
            save_ai_settings,
            check_update,
            download_update,
            install_update,
            sync_catalog,
            refresh_monthly,
            monthly_document,
            monthly_info,
            monthly_icons,
            open_monthly,
            refresh_charts,
            favorite,
            get_setup_lists,
            save_setup_list,
            delete_setup_list,
            export_setup_list,
            installed,
            manage,
            github,
            search_github,
            find_repositories,
            public_icon,
            public_repository,
            public_readme,
            public_release,
            release,
            readme,
            translate_readme,
            translate_notes,
            download,
            remove_transfer,
            pause,
            resume_download,
            cancel,
            change_download_directory,
            reveal
        ])
        .run(tauri::generate_context!())
        .expect("Jithub failed to start");
}

#[cfg(test)]
mod tests {
    use super::github_search_url;

    #[test]
    fn github_search_preserves_the_repository_query() {
        assert_eq!(
            github_search_url(" fast-anything ").unwrap().as_str(),
            "https://github.com/search?type=repositories&q=fast-anything"
        );
        let query = "中文 C++ & C#";
        let url = github_search_url(query).unwrap();
        let mut params = url.query_pairs();
        assert_eq!(params.next().unwrap().1, "repositories");
        assert_eq!(params.next().unwrap().1, query);
        assert!(params.next().is_none());
        assert!(url.fragment().is_none());
    }
}
