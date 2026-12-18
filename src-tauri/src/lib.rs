pub mod charts;
pub mod download;
pub mod project;
pub mod release;
pub mod store;
pub mod update;
pub mod windows;

use reqwest::Client;
use serde::Serialize;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use store::{lock, Catalog, Result, Storage, Store, Transfer};

// Both frontends use these services. Each process has its own transfer journal.
pub struct Services {
    pub db: Store,
    pub client: Client,
    pub releases: release::Releases,
    pub queue: download::Queue,
    chart_sync: tokio::sync::Mutex<()>,
    notify: Box<dyn Fn(&Transfer) + Send + Sync>,
}
pub type Shared = Arc<Services>;
#[derive(Serialize)]
pub struct Startup {
    pub catalog: Catalog,
    pub charts: charts::Charts,
    pub saved: Vec<String>,
    pub history: Vec<Transfer>,
    pub machine: windows::Machine,
}
impl Services {
    pub fn open(
        database: PathBuf,
        directory: PathBuf,
        notify: impl Fn(&Transfer) + Send + Sync + 'static,
    ) -> Result<Shared> {
        let connection = rusqlite::Connection::open(database).map_err(|e| e.to_string())?;
        Ok(Arc::new(Self {
            db: Mutex::new(Storage::new(connection)?),
            client: release::client().map_err(|e| e.to_string())?,
            releases: release::Releases::default(),
            queue: download::Queue::new(directory),
            chart_sync: tokio::sync::Mutex::new(()),
            notify: Box::new(notify),
        }))
    }
    pub fn startup(&self) -> Result<Startup> {
        let s = lock(&self.db)?;
        Ok(Startup {
            catalog: s.catalog.clone(),
            charts: charts::Charts::cached(&s),
            saved: s.saved()?,
            history: s.history()?,
            machine: windows::machine(&self.queue.directory),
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
