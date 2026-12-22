pub mod ai;
pub mod repository;
pub mod repository_search;
#[cfg(windows)]
pub mod ai_settings;
pub mod charts;
pub mod download;
#[cfg(any(target_os = "macos", test))]
pub mod macos;
pub mod monthly;
pub mod project;
pub mod release;
pub mod setup_lists;
pub mod software;
pub mod store;
pub mod translation;
pub mod update;
#[cfg(not(target_os = "macos"))]
pub mod windows;
#[cfg(target_os = "macos")]
pub use macos as platform;
#[cfg(not(target_os = "macos"))]
pub use windows as platform;

use reqwest::Client;
use serde::Serialize;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use store::{lock, Catalog, Result, Storage, Store, Transfer};

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Platform {
    Windows,
    Macos,
}

pub const PLATFORM: Platform = if cfg!(target_os = "macos") {
    Platform::Macos
} else {
    Platform::Windows
};

#[derive(Serialize)]
pub struct Machine {
    pub platform: Platform,
    pub arch: &'static str,
    pub packages: std::collections::BTreeMap<&'static str, &'static str>,
    pub directory: String,
    #[serde(rename = "defaultDirectory")]
    pub default_directory: String,
}

// Both frontends use these services. Each process has its own transfer journal.
pub struct Services {
    pub db: Store,
    pub client: Client,
    pub releases: release::Releases,
    pub queue: download::Queue,
    pub software: tokio::sync::Mutex<()>,
    chart_sync: tokio::sync::Mutex<()>,
    monthly_sync: tokio::sync::Mutex<()>,
    translator: tokio::sync::Mutex<Client>,
    notify: Box<dyn Fn(&Transfer) + Send + Sync>,
}
pub type Shared = Arc<Services>;
#[derive(Serialize)]
pub struct Startup {
    pub catalog: Catalog,
    pub charts: charts::Charts,
    pub monthly: monthly::Monthly,
    pub saved: Vec<String>,
    pub history: Vec<Transfer>,
    pub machine: Machine,
}
impl Services {
    pub fn open(
        database: PathBuf,
        directory: PathBuf,
        notify: impl Fn(&Transfer) + Send + Sync + 'static,
    ) -> Result<Shared> {
        let connection = rusqlite::Connection::open(database).map_err(|e| e.to_string())?;
        let store = Storage::new(connection)?;
        let queue = download::Queue::new(directory);
        download::recover(&store, &queue)?;
        Ok(Arc::new(Self {
            db: Mutex::new(store),
            client: release::client().map_err(|e| e.to_string())?,
            releases: release::Releases::default(),
            queue,
            software: tokio::sync::Mutex::new(()),
            chart_sync: tokio::sync::Mutex::new(()),
            monthly_sync: tokio::sync::Mutex::new(()),
            translator: tokio::sync::Mutex::new(translation::client().map_err(|e| e.to_string())?),
            notify: Box::new(notify),
        }))
    }
    pub fn startup(&self) -> Result<Startup> {
        let s = lock(&self.db)?;
        Ok(Startup {
            catalog: s.catalog.clone(),
            charts: charts::Charts::cached(&s),
            monthly: monthly::Monthly::cached(&s),
            saved: s.saved()?,
            history: s.history()?,
            machine: Machine {
                platform: PLATFORM,
                arch: platform::architecture(),
                packages: platform::packages(),
                directory: s
                    .download_directory(&self.queue.default_directory)?
                    .display()
                    .to_string(),
                default_directory: self.queue.default_directory.display().to_string(),
            },
        })
    }
    pub async fn sync_catalog(&self) -> Result<Catalog> {
        let data = release::get(&self.client, release::SOURCE).await?;
        let mut store = lock(&self.db)?;
        let catalog = store.save_catalog(&data)?;
        lock(&self.releases)?.clear();
        Ok(catalog)
    }
}
