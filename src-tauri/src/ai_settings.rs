use crate::store::Result;
use serde::{Deserialize, Serialize};
use windows_sys::Win32::{Foundation::ERROR_NOT_FOUND, Security::Credentials::*};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    provider: String,
    model: String,
    endpoint: String,
    api_key: String,
}

const TARGET: &str = "app.jithub.desktop/assistant";

fn read(name: &str) -> Result<Option<Settings>> {
    let target: Vec<_> = name.encode_utf16().chain([0]).collect();
    let mut ptr = std::ptr::null_mut();
    if unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut ptr) } == 0 {
        return if std::io::Error::last_os_error().raw_os_error() == Some(ERROR_NOT_FOUND as i32) {
            Ok(None)
        } else {
            Err("无法读取 Windows 凭据，请检查凭据管理器".into())
        };
    }
    // CredReadW owns the blob until CredFree. Deserialize into owned strings first.
    let settings = unsafe {
        let cred = &*ptr;
        let data = if cred.CredentialBlobSize == 0 {
            &[][..]
        } else {
            std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize)
        };
        let result = serde_json::from_slice(data);
        CredFree(ptr.cast());
        result
    };
    settings.map(Some).map_err(|_| "模型配置损坏，请重新保存".into())
}

fn write(name: &str, settings: Settings) -> Result<()> {
    let mut target: Vec<_> = name.encode_utf16().chain([0]).collect();
    if settings.provider == "offline" {
        if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0
            && std::io::Error::last_os_error().raw_os_error() != Some(ERROR_NOT_FOUND as i32)
        {
            return Err("无法清除 Windows 凭据".into());
        }
        return Ok(());
    }
    let mut data = serde_json::to_vec(&settings).map_err(|_| "无法保存模型配置")?;
    if data.len() > CRED_MAX_CREDENTIAL_BLOB_SIZE as usize {
        return Err("配置过长，请检查接口地址和密钥".into());
    }
    let cred = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: target.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        CredentialBlob: data.as_mut_ptr(),
        CredentialBlobSize: data.len() as u32,
        ..Default::default()
    };
    if unsafe { CredWriteW(&cred, 0) } == 0 {
        return Err("无法保存到 Windows 凭据管理器".into());
    }
    Ok(())
}

pub fn load() -> Result<Option<Settings>> {
    read(TARGET)
}

pub fn save(settings: Settings) -> Result<()> {
    write(TARGET, settings)
}

#[test]
fn remember_and_forget() {
    let name = format!("{TARGET}-test-{}", std::process::id());
    let config = |provider: &str| Settings {
        provider: provider.into(),
        model: "test-model".into(),
        endpoint: String::new(),
        api_key: "dummy-secret".into(),
    };
    write(&name, config("siliconflow")).unwrap();
    let saved = read(&name).unwrap().unwrap();
    write(&name, config("offline")).unwrap();
    assert_eq!(saved.api_key, "dummy-secret");
    assert_eq!(saved.provider, "siliconflow");
    assert_eq!(saved.model, "test-model");
    assert!(read(&name).unwrap().is_none());
    write(&name, config("offline")).unwrap();
}
