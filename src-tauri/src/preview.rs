//! Local Vite child only. Newline-delimited JSON travels over inherited pipes.
use jithub::{
    download, project, release, repository,
    store::{lock, Result},
    Services, Shared,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case", deny_unknown_fields)]
enum Command {
    Startup {},
    FindRepositories { query: String },
    PublicIcon { repo: String, cached: bool },
    PublicRepository { repo: String },
    PublicReadme { repo: String },
    PublicRelease { repo: String },
    SyncCatalog {},
    RefreshMonthly {},
    MonthlyDocument {
        number: u32,
        repo: Option<String>,
    },
    MonthlyInfo {
        number: u32,
        repo: String,
    },
    MonthlyIcons {
        repos: Vec<String>,
    },
    CheckUpdate {},
    RefreshCharts {
        manual: bool,
    },
    Readme {
        repo: String,
    },
    TranslateReadme {
        repo: String,
        revision: String,
        ranges: Vec<[usize; 2]>,
    },
    TranslateNotes {
        repo: String,
        revision: String,
        ranges: Vec<[usize; 2]>,
    },
    Release {
        repo: String,
    },
    Download {
        repo: String,
        name: String,
        #[serde(default)]
        source: download::Source,
    },
    RemoveTransfer {
        id: i64,
    },
    Pause {
        id: i64,
    },
    ResumeDownload {
        id: i64,
        source: Option<download::Source>,
    },
    Cancel {
        id: i64,
    },
    Reveal {
        id: Option<i64>,
    },
    History {},
}
async fn dispatch(app: Shared, cmd: Command) -> Result<Value> {
    Ok(match cmd {
        Command::Startup {} => {
            let mut state = app.startup()?;
            state.machine.packages.clear();
            json!(state)
        }
        Command::RefreshCharts { manual } => json!(jithub::charts::refresh(&app, manual).await?),
        Command::FindRepositories { query } => {
            json!(jithub::repository_search::search(&app.client, &query).await?)
        }
        Command::PublicIcon { repo, cached } => {
            json!(jithub::monthly::public_icon(&app, repo, cached).await?)
        }
        Command::PublicRepository { repo } => json!(repository::metadata(&app, &repo).await?),
        Command::PublicReadme { repo } => json!(repository::readme(&app, &repo).await?),
        Command::PublicRelease { repo } => json!(repository::latest(&app, &repo).await?),
        Command::CheckUpdate {} => json!(jithub::update::check().await?),
        Command::SyncCatalog {} => json!(app.sync_catalog().await?),
        Command::RefreshMonthly {} => json!(jithub::monthly::refresh(&app).await?),
        Command::MonthlyDocument { number, repo } => {
            json!(jithub::monthly::document(&app, number, repo.as_deref()).await?)
        }
        Command::MonthlyInfo { number, repo } => {
            json!(jithub::monthly::info(&app, number, &repo).await?)
        }
        Command::MonthlyIcons { repos } => {
            json!(jithub::monthly::monthly_icons(&app, repos).await?)
        }
        Command::Readme { repo } => json!(project::readme(&app, &repo).await?),
        Command::TranslateReadme {
            repo,
            revision,
            ranges,
        } => {
            json!(jithub::translation::translate(&app, &repo, &revision, &ranges).await?)
        }
        Command::TranslateNotes {
            repo,
            revision,
            ranges,
        } => json!(jithub::translation::translate_notes(&app, &repo, &revision, &ranges).await?),
        Command::Release { repo } => json!(release::details(&app, repo).await?),
        Command::Download { repo, name, source } => {
            json!(download::start(app, repo, name, source)?)
        }
        Command::RemoveTransfer { id } => {
            download::remove(id, &app)?;
            Value::Null
        }
        Command::Pause { id } => {
            download::pause(id, &app)?;
            Value::Null
        }
        Command::ResumeDownload { id, source } => json!(download::resume(app, id, source).await?),
        Command::Cancel { id } => {
            download::cancel(id, &app)?;
            Value::Null
        }
        Command::Reveal { id } => {
            download::reveal(id, &app.db, &app.queue)?;
            Value::Null
        }
        Command::History {} => json!(lock(&app.db)?.history()?),
    })
}
fn write(message: Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{message}");
    let _ = out.flush();
}
fn main() -> Result<()> {
    let base = dirs::data_local_dir()
        .ok_or("无法定位数据目录")?
        .join("app.jithub.desktop");
    std::fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    let dir = dirs::download_dir()
        .ok_or("无法定位下载目录")?
        .join("Jithub");
    let app = Services::open(base.join("preview.db"), dir, |t| {
        write(json!({"transfer":t}))
    })?;
    for line in io::stdin()
        .lock()
        .lines()
        .map_while(std::result::Result::ok)
    {
        let Ok((seq, request)) = serde_json::from_str::<(u64, Value)>(&line) else {
            continue;
        };
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let result = match serde_json::from_value::<Command>(request) {
                Ok(cmd) => dispatch(app, cmd).await,
                Err(_) => Err("无效的预览命令".into()),
            };
            write(match result {
                Ok(data) => json!({"seq":seq,"data":data}),
                Err(error) => json!({"seq":seq,"error":error}),
            });
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preview_cannot_install_or_supply_urls_or_paths() {
        for args in [
            json!({"cmd":"manage","repo":"microsoft/PowerToys","operation":"upgrade"}),
            json!({"cmd":"manage","repo":"iina/iina","operation":"uninstall"}),
            json!({"cmd":"install","repo":"microsoft/PowerToys"}),
            json!({"cmd":"ask_ai","request":{}}),
            json!({"cmd":"install_update","id":1}),
            json!({"cmd":"download_update","sha256":"hash"}),
            json!({"cmd":"check_update","url":"https://other"}),
            json!({"cmd":"public_repository","repo":"a/b","url":"https://other"}),
            json!({"cmd":"public_icon","repo":"a/b","cached":false,"url":"https://other"}),
            json!({"cmd":"public_readme","repo":"a/b","path":"../README.md"}),
            json!({"cmd":"public_release","repo":"a/b","asset":"installer.exe"}),
            json!({"cmd":"download","repo":"a/b","name":"a.exe","url":"https://other"}),
            json!({"cmd":"download","repo":"a/b","name":"a.exe","source":"https://other"}),
            json!({"cmd":"download","repo":"a/b","name":"a.exe","source":"mirror","mirror":"https://other"}),
            json!({"cmd":"refresh_monthly","repo":"a/b"}),
            json!({"cmd":"monthly_document","number":128,"url":"https://other"}),
            json!({"cmd":"monthly_document","number":128,"repo":"a/b","path":"../README.md"}),
            json!({"cmd":"monthly_info","number":128,"repo":"a/b","url":"https://other"}),
            json!({"cmd":"monthly_icons","repos":["a/b"],"url":"https://other"}),
            json!({"cmd":"translate_readme","repo":"a/b","revision":"v","ranges":[[0,5]],"text":"custom text"}),
            json!({"cmd":"translate_readme","repo":"a/b","revision":"v","ranges":[],"url":"https://other"}),
            json!({"cmd":"translate_notes","repo":"a/b","revision":"v","ranges":[[0,5]],"text":"custom text"}),
            json!({"cmd":"resume_download","id":1,"url":"https://other"}),
            json!({"cmd":"resume_download","id":1,"source":"https://other"}),
            json!({"cmd":"pause","id":1,"path":"C:/"}),
            json!({"cmd":"reveal","path":"C:/"}),
        ] {
            assert!(serde_json::from_value::<Command>(args).is_err());
        }
    }
}
