#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    collections::BTreeSet,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::{ipc::Response, AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

mod battery;
mod media;
mod online_pdf;
#[cfg(windows)]
mod switch_guard;

const DOCUMENT_EXTENSIONS: [&str; 4] = ["pdf", "epub", "md", "markdown"];
const MAX_DOCUMENT_BYTES: u64 = 256 * 1024 * 1024;
const MAX_BACKUP_BYTES: u64 = 64 * 1024 * 1024;
const UPDATE_ENDPOINT: &str = "https://api.github.com/repos/M0-kii/OpenStudy/releases/latest";
static ACCESS_LOCK: Mutex<()> = Mutex::new(());
static GRANTS_RESET: AtomicBool = AtomicBool::new(false);

#[derive(serde::Serialize)]
struct Selection {
    name: String,
    path: PathBuf,
}

#[derive(serde::Serialize)]
struct UpdateInfo {
    current: String,
    latest: String,
    url: String,
}

fn read_grants(file: &Path) -> Result<BTreeSet<PathBuf>, String> {
    match fs::read(file) {
        Ok(bytes) => match serde_json::from_slice(&bytes) {
            Ok(grants) => Ok(grants),
            Err(_) => {
                GRANTS_RESET.store(true, Ordering::Relaxed);
                Ok(BTreeSet::new())
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(BTreeSet::new()),
        Err(error) => Err(error.to_string()),
    }
}

fn grant_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("selected-documents.json"))
        .map_err(|error| error.to_string())
}

fn write_grants(file: &Path, grants: &BTreeSet<PathBuf>) -> Result<(), String> {
    let directory = file.parent().ok_or("The app data folder is unavailable.")?;
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    let temporary =
        tempfile::NamedTempFile::new_in(directory).map_err(|error| error.to_string())?;
    serde_json::to_writer(temporary.as_file(), &grants).map_err(|error| error.to_string())?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| error.to_string())?;
    temporary.persist(file).map_err(|error| error.to_string())?;
    Ok(())
}

fn register_selection(file: &Path, path: PathBuf) -> Result<(), String> {
    let _guard = ACCESS_LOCK.lock().map_err(|error| error.to_string())?;
    let mut grants = read_grants(file)?;
    if !grants.insert(path) {
        return Ok(());
    }
    write_grants(file, &grants)?;
    GRANTS_RESET.store(false, Ordering::Relaxed);
    Ok(())
}

fn remove_grant(file: &Path, path: &Path) -> Result<(), String> {
    let _guard = ACCESS_LOCK.lock().map_err(|error| error.to_string())?;
    let mut grants = read_grants(file)?;
    if grants.remove(path) {
        write_grants(file, &grants)?;
    }
    Ok(())
}

#[tauri::command]
fn forget_document(app: AppHandle, path: PathBuf) -> Result<(), String> {
    remove_grant(&grant_file(&app)?, &path)
}

fn canonical_document(path: &Path) -> Result<PathBuf, String> {
    let path = path
        .canonicalize()
        .map_err(|_| "This file is unavailable. Choose it again to reconnect it.")?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    if !DOCUMENT_EXTENSIONS
        .iter()
        .any(|supported| extension.eq_ignore_ascii_case(supported))
    {
        return Err("Choose a PDF, EPUB, or Markdown file.".into());
    }
    Ok(path)
}

#[tauri::command]
async fn pick_document(window: WebviewWindow, app: AppHandle) -> Result<Option<Selection>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = app
            .dialog()
            .file()
            .add_filter("PDF, EPUB, and Markdown", &DOCUMENT_EXTENSIONS);
        let Some(selection) = dialog.set_parent(&window).blocking_pick_file() else {
            return Ok(None);
        };
        let original = selection.into_path().map_err(|error| error.to_string())?;
        let path = canonical_document(&original)?;
        let name = original
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .ok_or("The selected file has no name.")?;
        register_selection(&grant_file(&app)?, path.clone())?;
        Ok(Some(Selection { name, path }))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn read_document(app: AppHandle, path: PathBuf) -> Result<Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = canonical_document(&path)?;
        if !read_grants(&grant_file(&app)?)?.contains(&path) {
            return Err(if GRANTS_RESET.load(Ordering::Relaxed) {
                "File access was reset after damaged data. Choose this file again."
            } else {
                "Choose this file to give OpenStudy access."
            }
            .into());
        }

        let file = File::open(path).map_err(|_| "This document could not be opened.")?;
        let metadata = file.metadata().map_err(|error| error.to_string())?;
        if !metadata.is_file() {
            return Err("Choose a regular PDF, EPUB, or Markdown file.".into());
        }
        if metadata.len() > MAX_DOCUMENT_BYTES {
            return Err("Choose a document smaller than 256 MB.".into());
        }
        let mut bytes = Vec::with_capacity(metadata.len() as usize);
        file.take(MAX_DOCUMENT_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "This document could not be read.")?;
        if bytes.len() as u64 > MAX_DOCUMENT_BYTES {
            return Err("Choose a document smaller than 256 MB.".into());
        }
        Ok(Response::new(bytes))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn open_notification_settings() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    return tauri_plugin_opener::open_url("ms-settings:notifications", None::<&str>)
        .map_err(|error| error.to_string());

    #[cfg(not(target_os = "windows"))]
    Err("Open your desktop's notification settings.".into())
}

fn backup_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("openstudy-backup.json"))
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn write_backup(app: AppHandle, json: String) -> Result<(), String> {
    if json.len() as u64 > MAX_BACKUP_BYTES {
        return Err("The backup is too large.".into());
    }
    let file = backup_file(&app)?;
    let directory = file.parent().ok_or("The app data folder is unavailable.")?;
    fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    let temporary =
        tempfile::NamedTempFile::new_in(directory).map_err(|error| error.to_string())?;
    fs::write(temporary.path(), json.as_bytes()).map_err(|error| error.to_string())?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| error.to_string())?;
    temporary.persist(file).map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
fn read_backup(app: AppHandle) -> Result<Option<String>, String> {
    match fs::read_to_string(backup_file(&app)?) {
        Ok(json) => Ok(Some(json)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
fn open_release_page(url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/M0-kii/OpenStudy/") {
        return Err("Unsupported update link.".into());
    }
    #[cfg(target_os = "windows")]
    let opened = Command::new("cmd")
        .args(["/C", "start", "", url.as_str()])
        .spawn();
    #[cfg(target_os = "macos")]
    let opened = Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "linux")]
    let opened = Command::new("xdg-open").arg(&url).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    let opened: std::io::Result<std::process::Child> = Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "Opening links is unsupported on this platform.",
    ));
    opened.map(|_| ()).map_err(|error| error.to_string())
}

fn version_parts(value: &str) -> Option<Vec<u64>> {
    value
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V')
        .split('.')
        .map(|part| part.parse::<u64>().ok())
        .collect()
}

fn is_newer(latest: &str, current: &str) -> bool {
    let (Some(latest), Some(current)) = (version_parts(latest), version_parts(current)) else {
        return false;
    };
    for index in 0..latest.len().max(current.len()) {
        let a = latest.get(index).copied().unwrap_or(0);
        let b = current.get(index).copied().unwrap_or(0);
        if a != b {
            return a > b;
        }
    }
    false
}

#[tauri::command]
async fn check_update() -> Result<Option<UpdateInfo>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(UPDATE_ENDPOINT)
        .header(reqwest::header::USER_AGENT, "OpenStudy")
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "GitHub returned HTTP {}.",
            response.status().as_u16()
        ));
    }
    let body = response.text().await.map_err(|error| error.to_string())?;
    let payload: serde_json::Value =
        serde_json::from_str(&body).map_err(|error| error.to_string())?;
    let tag = payload.get("tag_name").and_then(|value| value.as_str());
    let page = payload.get("html_url").and_then(|value| value.as_str());
    let (Some(tag), Some(page)) = (tag, page) else {
        return Ok(None);
    };
    let current = env!("CARGO_PKG_VERSION");
    if !is_newer(tag, current) {
        return Ok(None);
    }
    Ok(Some(UpdateInfo {
        current: current.into(),
        latest: tag.trim_start_matches('v').trim_start_matches('V').into(),
        url: page.into(),
    }))
}

#[tauri::command]
fn set_study_fullscreen(
    window: WebviewWindow,
    fullscreen: bool,
    block_app_switching: Option<bool>,
) -> Result<(), String> {
    #[cfg(not(windows))]
    let _ = block_app_switching;
    #[cfg(windows)]
    let block_app_switching = block_app_switching.unwrap_or(false);
    #[cfg(windows)]
    if !fullscreen || !block_app_switching {
        switch_guard::disable();
    }
    window
        .set_fullscreen(fullscreen)
        .map_err(|error| error.to_string())?;
    #[cfg(windows)]
    if fullscreen && block_app_switching {
        let hwnd = window
            .hwnd()
            .map_err(|error| format!("Could not block app switching: {error}"))?;
        switch_guard::enable(hwnd.0);
    }
    Ok(())
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.setup(|app| {
        if let Some(window) = app.get_webview_window("main") {
            window.with_webview(|webview| {
                #[cfg(windows)]
                unsafe {
                    if let Ok(settings) = webview
                        .controller()
                        .CoreWebView2()
                        .and_then(|view| view.Settings())
                    {
                        let _ = settings.SetAreDefaultContextMenusEnabled(false);
                    }
                }
                #[cfg(target_os = "linux")]
                {
                    use webkit2gtk::WebViewExt;
                    webview.inner().connect_context_menu(|_, _, _, _| true);
                }
            })?;
        }
        Ok(())
    });
    #[cfg(windows)]
    let builder = builder.on_window_event(|window, event| {
        if window.label() == "main"
            && matches!(
                event,
                tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
            )
        {
            switch_guard::disable();
        }
    });
    builder
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            pick_document,
            read_document,
            forget_document,
            online_pdf::prepare_online_pdf,
            online_pdf::read_online_pdf,
            online_pdf::cancel_online_pdf,
            open_notification_settings,
            battery::get_battery_status,
            media::media_control,
            set_study_fullscreen,
            write_backup,
            read_backup,
            open_release_page,
            check_update
        ])
        .run(tauri::generate_context!())
        .expect("failed to start OpenStudy");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grants_survive_later_selections_and_reject_other_paths() {
        let directory = tempfile::tempdir().unwrap();
        let registry = directory.path().join("grants.json");
        let first = directory.path().join("First PDF.pdf");
        let second = directory.path().join("Second Book.EPUB");
        let other = directory.path().join("Other.pdf");
        register_selection(&registry, first.clone()).unwrap();
        register_selection(&registry, second.clone()).unwrap();
        register_selection(&registry, first.clone()).unwrap();
        let grants = read_grants(&registry).unwrap();
        assert_eq!(grants, BTreeSet::from([first, second]));
        assert!(!grants.contains(&other));
    }

    #[test]
    fn accepts_markdown_extensions_without_widening_the_file_scope() {
        let directory = tempfile::tempdir().unwrap();
        for name in ["Notes.md", "More.MARKDOWN", "Book.EPUB", "Paper.pdf"] {
            let path = directory.path().join(name);
            fs::write(&path, "test").unwrap();
            assert!(canonical_document(&path).is_ok());
        }
        let unsupported = directory.path().join("Unrelated.txt");
        fs::write(&unsupported, "test").unwrap();
        assert!(canonical_document(&unsupported).is_err());
    }

    #[test]
    fn a_damaged_grant_file_starts_empty_and_is_repaired() {
        let directory = tempfile::tempdir().unwrap();
        let registry = directory.path().join("grants.json");
        fs::write(&registry, "{not json").unwrap();
        assert!(read_grants(&registry).unwrap().is_empty());
        let path = directory.path().join("Paper.pdf");
        register_selection(&registry, path.clone()).unwrap();
        assert!(read_grants(&registry).unwrap().contains(&path));
    }

    #[test]
    fn forgetting_a_document_revokes_only_its_grant() {
        let directory = tempfile::tempdir().unwrap();
        let registry = directory.path().join("grants.json");
        let first = directory.path().join("First.pdf");
        let second = directory.path().join("Second.pdf");
        register_selection(&registry, first.clone()).unwrap();
        register_selection(&registry, second.clone()).unwrap();
        remove_grant(&registry, &first).unwrap();
        let grants = read_grants(&registry).unwrap();
        assert!(!grants.contains(&first));
        assert!(grants.contains(&second));
    }

    #[test]
    fn update_versions_compare_numerically() {
        assert!(is_newer("v0.2.0", "0.1.6"));
        assert!(is_newer("0.1.10", "0.1.9"));
        assert!(is_newer("1.0", "0.9.9"));
        assert!(!is_newer("v0.1.6", "0.1.6"));
        assert!(!is_newer("0.1.5", "0.1.6"));
        assert!(!is_newer("nightly", "0.1.6"));
    }
}
