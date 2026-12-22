use serde_json::Value;
use tauri::{plugin::PluginHandle, Manager, Wry};

#[tauri::command]
async fn android(
    payload: Value,
    plugin: tauri::State<'_, PluginHandle<Wry>>,
) -> Result<Value, String> {
    plugin
        .run_mobile_plugin_async("request", payload)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::mobile_entry_point]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri::plugin::Builder::<Wry>::new("store")
            .setup(|app, api| {
                app.manage(api.register_android_plugin("app.jithub.mobile", "StorePlugin")?);
                Ok(())
            })
            .build())
        .invoke_handler(tauri::generate_handler![android])
        .run(tauri::generate_context!())
        .expect("failed to launch Jithub");
}
