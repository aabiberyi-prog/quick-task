use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow};
use tauri_plugin_clipboard_manager::ClipboardExt;

const TASKS_FILE: &str = "tasks.json";
const SETTINGS_FILE: &str = "settings.json";
const SYNC_SETTINGS_FILE: &str = "sync-settings.json";
const COPY_ITEMS_FILE: &str = "copy-items.json";
const COPY_ASSETS_DIR: &str = "copy-assets";
const COPY_FILE_CLIPBOARD_DIR: &str = "copy-file-clipboard";
const SCHEMA_VERSION: u32 = 1;
const MAX_COPY_IMAGES: usize = 20;
const MAX_COPY_IMAGE_BYTES: usize = 10 * 1024 * 1024;
const MIN_WINDOW_WIDTH: u32 = 260;
const MIN_WINDOW_HEIGHT: u32 = 320;
const MINIMIZED_WINDOW_POSITION_SENTINEL: i32 = -30000;
const STARTUP_REGISTRY_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const STARTUP_REGISTRY_VALUE_NAME: &str = "Desktop Todo";
#[cfg(windows)]
const DROPFILES_HEADER_BYTES: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Task {
    id: String,
    title: String,
    done: bool,
    order: i32,
    created_at: String,
    updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    completed_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    archived_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    deleted_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskPatch {
    id: String,
    title: Option<String>,
    done: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct WindowState {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    opacity: f64,
    always_on_top: bool,
    locked: bool,
    hover_boost: bool,
    close_to_tray: bool,
    window: WindowState,
    schema_version: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SettingsPatch {
    opacity: Option<f64>,
    always_on_top: Option<bool>,
    locked: Option<bool>,
    hover_boost: Option<bool>,
    close_to_tray: Option<bool>,
    window: Option<WindowState>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SyncSettings {
    server_url: String,
    device_token: Option<String>,
    auto_clipboard_sync: bool,
    last_sync_at: Option<String>,
    #[serde(default)]
    last_change_id: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairDeviceInput {
    server_url: String,
    code: String,
    device_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct PairingCodeResponse {
    code: String,
    expires_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TasksFile {
    schema_version: u32,
    tasks: Vec<Task>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopyImage {
    id: String,
    file_name: String,
    mime_type: String,
    relative_path: String,
    size_bytes: u64,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopyItem {
    id: String,
    title: String,
    text: String,
    images: Vec<CopyImage>,
    order: i32,
    created_at: String,
    updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CopyItemSummary {
    id: String,
    title: String,
    text: String,
    images: Vec<CopyImage>,
    order: i32,
    created_at: String,
    updated_at: String,
}

impl From<CopyItem> for CopyItemSummary {
    fn from(item: CopyItem) -> Self {
        Self {
            id: item.id,
            title: item.title,
            text: item.text,
            images: item.images,
            order: item.order,
            created_at: item.created_at,
            updated_at: item.updated_at,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteCopyItem {
    id: String,
    title: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    order: i32,
    #[serde(default)]
    images: Vec<RemoteCopyImage>,
    #[serde(default)]
    created_at: Option<String>,
    #[serde(default)]
    updated_at: Option<String>,
    #[serde(default)]
    deleted_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteCopyImage {
    id: String,
    copy_item_id: String,
    file_name: String,
    mime_type: String,
    size_bytes: u64,
    #[serde(default)]
    sha256: Option<String>,
    #[serde(default)]
    #[allow(dead_code)]
    thumbnail_path: Option<String>,
    #[serde(default)]
    created_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopyImageInput {
    id: Option<String>,
    file_name: String,
    mime_type: String,
    data_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopyItemInput {
    title: String,
    text: String,
    images: Vec<CopyImageInput>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CopyItemsFile {
    schema_version: u32,
    items: Vec<CopyItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CopyPayload {
    html: String,
    text: String,
    image_data_urls: Vec<String>,
}

fn app_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let app_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&app_dir).map_err(|error| error.to_string())?;
    Ok(app_dir)
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<Option<T>, String> {
    if !path.exists() {
        return Ok(None);
    }

    let raw = fs::read_to_string(path).map_err(|error| error.to_string())?;
    let raw = raw.trim_start_matches('\u{feff}');
    serde_json::from_str(raw)
        .map(Some)
        .map_err(|error| error.to_string())
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    let temp_path = path.with_extension("tmp");
    let raw = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    fs::write(&temp_path, raw).map_err(|error| error.to_string())?;

    if path.exists() {
        fs::remove_file(path).map_err(|error| error.to_string())?;
    }

    fs::rename(temp_path, path).map_err(|error| error.to_string())
}

fn tasks_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(TASKS_FILE))
}

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(SETTINGS_FILE))
}

fn sync_settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(SYNC_SETTINGS_FILE))
}

fn copy_items_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(COPY_ITEMS_FILE))
}

fn copy_assets_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(COPY_ASSETS_DIR))
}

fn copy_file_clipboard_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(COPY_FILE_CLIPBOARD_DIR))
}

fn default_settings() -> Settings {
    Settings {
        opacity: 0.25,
        always_on_top: false,
        locked: false,
        hover_boost: true,
        close_to_tray: true,
        window: WindowState {
            x: 0,
            y: 0,
            width: 320,
            height: 480,
        },
        schema_version: SCHEMA_VERSION,
    }
}

fn default_sync_settings() -> SyncSettings {
    SyncSettings {
        server_url: String::new(),
        device_token: None,
        auto_clipboard_sync: true,
        last_sync_at: None,
        last_change_id: None,
    }
}

fn load_tasks(app: &tauri::AppHandle) -> Result<Vec<Task>, String> {
    let path = tasks_path(app)?;
    Ok(read_json::<TasksFile>(&path)?
        .map(|file| file.tasks)
        .unwrap_or_default())
}

fn save_tasks(app: &tauri::AppHandle, tasks: &[Task]) -> Result<(), String> {
    let path = tasks_path(app)?;
    write_json(
        &path,
        &TasksFile {
            schema_version: SCHEMA_VERSION,
            tasks: tasks.to_vec(),
        },
    )
}

fn load_settings(app: &tauri::AppHandle) -> Result<Settings, String> {
    let path = settings_path(app)?;
    Ok(read_json::<Settings>(&path)?.unwrap_or_else(default_settings))
}

fn save_settings(app: &tauri::AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app)?;
    write_json(&path, settings)
}

fn load_sync_settings(app: &tauri::AppHandle) -> Result<SyncSettings, String> {
    let path = sync_settings_path(app)?;
    Ok(read_json::<SyncSettings>(&path)?.unwrap_or_else(default_sync_settings))
}

fn save_sync_settings(app: &tauri::AppHandle, settings: &SyncSettings) -> Result<(), String> {
    let path = sync_settings_path(app)?;
    write_json(&path, settings)
}

fn load_copy_items(app: &tauri::AppHandle) -> Result<Vec<CopyItem>, String> {
    let path = copy_items_path(app)?;
    if let Some(file) = read_json::<CopyItemsFile>(&path)? {
        if !file.items.is_empty() {
            return Ok(file.items);
        }
    }

    let items = default_copy_items();
    save_copy_items(app, &items)?;
    Ok(items)
}

fn save_copy_items(app: &tauri::AppHandle, items: &[CopyItem]) -> Result<(), String> {
    let path = copy_items_path(app)?;
    write_json(
        &path,
        &CopyItemsFile {
            schema_version: SCHEMA_VERSION,
            items: items.to_vec(),
        },
    )
}

fn default_copy_items() -> Vec<CopyItem> {
    let now = "0".to_string();
    vec![CopyItem {
        id: "copy-template-1".to_string(),
        title: "试用模板".to_string(),
        text: "增加需求：\n每个产品一一张图册，随时能够点击复制".to_string(),
        images: Vec::new(),
        order: 0,
        created_at: now.clone(),
        updated_at: now,
        deleted_at: None,
    }]
}

fn timestamp() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

fn next_id() -> String {
    format!("task-{}", timestamp())
}

fn next_copy_item_id() -> String {
    format!("copy-{}", timestamp())
}

fn next_copy_image_id(index: usize) -> String {
    format!("image-{}-{}", timestamp(), index)
}

fn validate_title(title: &str) -> Result<String, String> {
    let title = title.trim();
    if title.is_empty() || title.chars().count() > 200 {
        return Err("title length must be 1-200".to_string());
    }
    Ok(title.to_string())
}

fn validate_copy_title(title: &str) -> Result<String, String> {
    let title = title.trim();
    if title.is_empty() || title.chars().count() > 120 {
        return Err("copy title length must be 1-120".to_string());
    }
    Ok(title.to_string())
}

fn validate_copy_image_count(count: usize) -> Result<(), String> {
    if count > MAX_COPY_IMAGES {
        return Err(format!(
            "copy item can contain at most {} images",
            MAX_COPY_IMAGES
        ));
    }
    Ok(())
}

fn validate_sync_server_url(server_url: &str) -> Result<String, String> {
    let server_url = server_url.trim();
    if server_url.is_empty() {
        return Ok(String::new());
    }

    let parsed = reqwest::Url::parse(server_url)
        .map_err(|_| "serverUrl must be empty or a valid http:// or https:// URL".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("serverUrl must be empty or start with http:// or https://".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("serverUrl must not include username or password".to_string());
    }
    if parsed.query().is_some() {
        return Err("serverUrl must not include a query string".to_string());
    }
    if parsed.fragment().is_some() {
        return Err("serverUrl must not include a fragment".to_string());
    }

    Ok(server_url.to_string())
}

fn optional_trimmed_string(
    value: &serde_json::Value,
    field: &str,
) -> Result<Option<String>, String> {
    if value.is_null() {
        return Ok(None);
    }

    let raw = value
        .as_str()
        .ok_or_else(|| format!("{} must be a string or null", field))?
        .trim()
        .to_string();

    if raw.is_empty() {
        Ok(None)
    } else {
        Ok(Some(raw))
    }
}

fn apply_sync_settings_patch(
    mut settings: SyncSettings,
    patch: &serde_json::Value,
) -> Result<SyncSettings, String> {
    let mut server_url_changed = false;

    if let Some(value) = patch.get("serverUrl") {
        let raw = value
            .as_str()
            .ok_or_else(|| "serverUrl must be a string".to_string())?;
        let server_url = validate_sync_server_url(raw)?;
        if server_url != settings.server_url {
            settings.device_token = None;
            settings.last_sync_at = None;
            settings.last_change_id = None;
            server_url_changed = true;
        }
        settings.server_url = server_url;
    }

    if !server_url_changed {
        if let Some(value) = patch.get("deviceToken") {
            settings.device_token = optional_trimmed_string(value, "deviceToken")?;
        }
    }

    if let Some(value) = patch.get("autoClipboardSync") {
        settings.auto_clipboard_sync = value
            .as_bool()
            .ok_or_else(|| "autoClipboardSync must be a boolean".to_string())?;
    }

    if !server_url_changed {
        if let Some(value) = patch.get("lastSyncAt") {
            settings.last_sync_at = optional_trimmed_string(value, "lastSyncAt")?;
        }

        if let Some(value) = patch.get("lastChangeId") {
            settings.last_change_id = if value.is_null() {
                None
            } else {
                Some(
                    value
                        .as_i64()
                        .ok_or_else(|| "lastChangeId must be a number or null".to_string())?,
                )
            };
        }
    }

    Ok(settings)
}

fn require_paired_sync_settings(settings: &SyncSettings) -> Result<(), String> {
    if validate_sync_server_url(&settings.server_url)?.is_empty() {
        return Err("serverUrl is required".to_string());
    }

    if settings
        .device_token
        .as_deref()
        .map(str::trim)
        .unwrap_or_default()
        .is_empty()
    {
        return Err("deviceToken is required; pair this device first".to_string());
    }

    Ok(())
}

fn sync_endpoint_url(settings: &SyncSettings, path: &str) -> Result<String, String> {
    let server_url = validate_sync_server_url(&settings.server_url)?;
    if server_url.is_empty() {
        return Err("serverUrl is required".to_string());
    }

    let base_url = if server_url.ends_with('/') {
        server_url
    } else {
        format!("{}/", server_url)
    };
    let base_url = reqwest::Url::parse(&base_url).map_err(|error| error.to_string())?;
    let endpoint = base_url
        .join(path.trim_start_matches('/'))
        .map_err(|error| error.to_string())?;

    Ok(endpoint.to_string())
}

fn sync_http_error(status: reqwest::StatusCode) -> String {
    match status.as_u16() {
        401 => "sync server rejected this device; pair again".to_string(),
        404 => "sync server endpoint not found".to_string(),
        410 => "sync pairing code expired or device was removed".to_string(),
        413 => "sync payload is too large".to_string(),
        415 => "sync payload type is unsupported".to_string(),
        _ => format!("sync request failed with HTTP {}", status.as_u16()),
    }
}

fn should_upload_clipboard_text(text: &str) -> bool {
    !text.trim().is_empty()
}

fn pairing_code_request_body() -> serde_json::Value {
    serde_json::json!({
        "deviceName": "Windows QuickTask",
        "platform": "windows"
    })
}

fn parse_pairing_code_response(response: serde_json::Value) -> Result<PairingCodeResponse, String> {
    let code = response
        .get("code")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|code| !code.is_empty())
        .ok_or_else(|| "sync server did not return a pairing code".to_string())?;
    let expires_at = response
        .get("expiresAt")
        .or_else(|| response.get("expires_at"))
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|expires_at| !expires_at.is_empty())
        .ok_or_else(|| "sync server did not return a pairing code expiry".to_string())?;

    Ok(PairingCodeResponse {
        code: code.to_string(),
        expires_at: expires_at.to_string(),
    })
}

async fn sync_request(
    settings: &SyncSettings,
    method: &str,
    path: &str,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let method =
        reqwest::Method::from_bytes(method.as_bytes()).map_err(|error| error.to_string())?;
    let url = sync_endpoint_url(settings, path)?;
    let client = reqwest::Client::new();
    let mut request = client
        .request(method, url)
        .header("Accept", "application/json");

    if let Some(token) = settings
        .device_token
        .as_deref()
        .map(str::trim)
        .filter(|token| !token.is_empty())
    {
        request = request.bearer_auth(token);
    }

    if let Some(body) = body {
        request = request.json(&body);
    }

    let response = request
        .send()
        .await
        .map_err(|error| format!("sync request failed: {}", error))?;
    let status = response.status();
    if !status.is_success() {
        return Err(sync_http_error(status));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("failed to read sync response: {}", error))?;
    if bytes.is_empty() {
        return Ok(serde_json::Value::Null);
    }

    serde_json::from_slice(&bytes)
        .map_err(|error| format!("failed to parse sync response: {}", error))
}

fn sync_changes_path(last_change_id: Option<i64>) -> String {
    match last_change_id {
        Some(id) => format!("/sync/changes?since={}", id),
        None => "/sync/changes".to_string(),
    }
}

fn max_change_id(response: &serde_json::Value) -> Option<i64> {
    response
        .get("changes")
        .and_then(serde_json::Value::as_array)
        .and_then(|changes| {
            changes
                .iter()
                .filter_map(|change| change.get("id").and_then(serde_json::Value::as_i64))
                .max()
        })
}

fn deleted_copy_item_ids(response: &serde_json::Value) -> HashSet<String> {
    response
        .get("changes")
        .and_then(serde_json::Value::as_array)
        .into_iter()
        .flatten()
        .filter(|change| {
            change
                .get("entityType")
                .or_else(|| change.get("entity_type"))
                .and_then(serde_json::Value::as_str)
                == Some("copy_item")
                && change.get("action").and_then(serde_json::Value::as_str) == Some("delete")
        })
        .filter_map(|change| {
            change
                .get("entityId")
                .or_else(|| change.get("entity_id"))
                .and_then(serde_json::Value::as_str)
                .map(ToString::to_string)
        })
        .collect()
}

fn parse_remote_copy_items(response: serde_json::Value) -> Result<Vec<RemoteCopyItem>, String> {
    if response.is_array() {
        return serde_json::from_value(response)
            .map_err(|error| format!("failed to parse remote copy items: {}", error));
    }

    let items = response
        .get("items")
        .cloned()
        .unwrap_or_else(|| serde_json::Value::Array(Vec::new()));
    serde_json::from_value(items)
        .map_err(|error| format!("failed to parse remote copy items: {}", error))
}

fn valid_sync_entity_id(id: &str) -> bool {
    let id = id.trim();
    !id.is_empty() && !id.contains('/') && !id.contains('?') && !id.contains('#')
}

fn copy_item_sync_path(id: &str) -> Result<String, String> {
    if !valid_sync_entity_id(id) {
        return Err("copy item id is invalid".to_string());
    }
    Ok(format!("/copy-items/{}", id))
}

fn copy_item_images_sync_path(id: &str) -> Result<String, String> {
    if !valid_sync_entity_id(id) {
        return Err("copy item id is invalid".to_string());
    }
    Ok(format!("/copy-items/{}/images", id))
}

fn days_from_civil(year: i32, month: u32, day: u32) -> Option<i64> {
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }

    let year = year - i32::from(month <= 2);
    let era = if year >= 0 { year } else { year - 399 } / 400;
    let yoe = year - era * 400;
    let month = month as i32;
    let day = day as i32;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some((era * 146097 + doe - 719468) as i64)
}

fn parse_iso_millis(value: &str) -> Option<i128> {
    if value.len() < 20 || !value.ends_with('Z') {
        return None;
    }

    let year = value.get(0..4)?.parse::<i32>().ok()?;
    let month = value.get(5..7)?.parse::<u32>().ok()?;
    let day = value.get(8..10)?.parse::<u32>().ok()?;
    let hour = value.get(11..13)?.parse::<u32>().ok()?;
    let minute = value.get(14..16)?.parse::<u32>().ok()?;
    let second = value.get(17..19)?.parse::<u32>().ok()?;
    if value.get(4..5)? != "-"
        || value.get(7..8)? != "-"
        || value.get(10..11)? != "T"
        || value.get(13..14)? != ":"
        || value.get(16..17)? != ":"
        || hour > 23
        || minute > 59
        || second > 59
    {
        return None;
    }

    let millis = if value.get(19..20)? == "." {
        let fraction = value.get(20..value.len() - 1)?;
        if fraction.is_empty() || !fraction.chars().all(|ch| ch.is_ascii_digit()) {
            return None;
        }
        let mut millis = fraction.chars().take(3).collect::<String>();
        while millis.len() < 3 {
            millis.push('0');
        }
        millis.parse::<i128>().ok()?
    } else if value.get(19..20)? == "Z" {
        0
    } else {
        return None;
    };

    let days = days_from_civil(year, month, day)? as i128;
    Some((((days * 24 + hour as i128) * 60 + minute as i128) * 60 + second as i128) * 1000 + millis)
}

fn timestamp_millis(value: &str) -> Option<i128> {
    if !value.is_empty() && value.chars().all(|ch| ch.is_ascii_digit()) {
        return value.parse::<i128>().ok();
    }
    parse_iso_millis(value)
}

fn should_push_local_copy_item(local: &CopyItem, remote: &RemoteCopyItem) -> bool {
    let Some(remote_updated_at) = remote.updated_at.as_deref() else {
        return true;
    };

    match (
        timestamp_millis(&local.updated_at),
        timestamp_millis(remote_updated_at),
    ) {
        (Some(local_time), Some(remote_time)) => local_time > remote_time,
        _ => local.updated_at.as_str() > remote_updated_at,
    }
}

fn remote_copy_item_ids(remote_items: &[RemoteCopyItem]) -> HashSet<String> {
    remote_items.iter().map(|item| item.id.clone()).collect()
}

fn should_create_remote_copy_item(
    item: &CopyItem,
    remote_ids: &HashSet<String>,
    deleted_ids: &HashSet<String>,
) -> bool {
    item.deleted_at.is_none() && !remote_ids.contains(&item.id) && !deleted_ids.contains(&item.id)
}

fn remote_copy_image_relative_path(item_id: &str, image: &RemoteCopyImage) -> String {
    let item_id = if image.copy_item_id.trim().is_empty() {
        item_id
    } else {
        &image.copy_item_id
    };

    copy_image_relative_path(item_id, &image.id, &image.mime_type).unwrap_or_else(|_| {
        format!(
            "{}/{}/{}",
            COPY_ASSETS_DIR,
            item_id,
            sanitize_file_name(&image.file_name)
        )
    })
}

fn remote_to_copy_image(
    item_id: &str,
    remote: &RemoteCopyImage,
    existing: Option<&CopyItem>,
) -> CopyImage {
    let existing_image = existing.and_then(|item| {
        item.images
            .iter()
            .find(|image| image.id == remote.id)
            .or_else(|| {
                item.images.iter().find(|image| {
                    image.file_name == remote.file_name
                        && image.mime_type.eq_ignore_ascii_case(&remote.mime_type)
                        && image.size_bytes == remote.size_bytes
                })
            })
    });

    CopyImage {
        id: remote.id.clone(),
        file_name: sanitize_file_name(&remote.file_name),
        mime_type: remote.mime_type.to_ascii_lowercase(),
        relative_path: existing_image
            .map(|image| image.relative_path.clone())
            .unwrap_or_else(|| remote_copy_image_relative_path(item_id, remote)),
        size_bytes: remote.size_bytes,
        created_at: remote
            .created_at
            .clone()
            .or_else(|| existing_image.map(|image| image.created_at.clone()))
            .unwrap_or_else(|| "0".to_string()),
    }
}

fn merge_remote_copy_images(
    remote: &RemoteCopyItem,
    existing: Option<&CopyItem>,
) -> Vec<CopyImage> {
    if remote.images.is_empty() {
        return existing.map(|item| item.images.clone()).unwrap_or_default();
    }

    remote
        .images
        .iter()
        .map(|image| remote_to_copy_image(&remote.id, image, existing))
        .collect()
}

fn remote_to_copy_item(remote: RemoteCopyItem, existing: Option<&CopyItem>) -> CopyItem {
    let images = merge_remote_copy_images(&remote, existing);

    CopyItem {
        id: remote.id,
        title: remote.title,
        text: remote.text,
        images,
        order: remote.order,
        created_at: remote
            .created_at
            .or_else(|| existing.map(|item| item.created_at.clone()))
            .unwrap_or_else(|| "0".to_string()),
        updated_at: remote
            .updated_at
            .or_else(|| existing.map(|item| item.updated_at.clone()))
            .unwrap_or_else(|| "0".to_string()),
        deleted_at: remote.deleted_at,
    }
}

fn merge_synced_copy_items(
    local_items: Vec<CopyItem>,
    remote_items: Vec<RemoteCopyItem>,
    deleted_ids: &HashSet<String>,
) -> Vec<CopyItem> {
    let mut local_by_id: HashMap<String, CopyItem> = local_items
        .into_iter()
        .map(|item| (item.id.clone(), item))
        .collect();
    let mut merged = Vec::new();

    for remote in remote_items {
        let existing = local_by_id.remove(&remote.id);
        if deleted_ids.contains(&remote.id) || remote.deleted_at.is_some() {
            continue;
        }
        merged.push(remote_to_copy_item(remote, existing.as_ref()));
    }

    for item in local_by_id.into_values() {
        if item.deleted_at.is_none() && !deleted_ids.contains(&item.id) {
            merged.push(item);
        }
    }

    merged.sort_by_key(|item| item.order);
    merged
}

async fn fetch_remote_copy_items(settings: &SyncSettings) -> Result<Vec<RemoteCopyItem>, String> {
    let response = sync_request(settings, "GET", "/copy-items", None).await?;
    parse_remote_copy_items(response)
}

async fn upload_missing_copy_images(
    app: &tauri::AppHandle,
    settings: &SyncSettings,
    item: &mut CopyItem,
    remote_images: &[RemoteCopyImage],
) -> Result<(), String> {
    if item.images.len() > MAX_COPY_IMAGES {
        return Err("maximum images per item exceeded".to_string());
    }

    let mut known_remote_images = remote_images.to_vec();
    for index in 0..item.images.len() {
        let image = item.images[index].clone();
        if !should_read_local_copy_image_for_upload(&image, &known_remote_images) {
            let remote = matching_remote_copy_image_metadata(&image, &known_remote_images)
                .cloned()
                .ok_or_else(|| "matched copy image metadata could not be found".to_string())?;
            adopt_remote_copy_image(app, &item.id, &mut item.images[index], &remote)?;
            continue;
        }

        let image_path = copy_asset_path(app, &image.relative_path)?;
        let bytes = fs::read(&image_path)
            .map_err(|error| format!("failed to read copy image {}: {}", image.id, error))?;
        if bytes.len() > MAX_COPY_IMAGE_BYTES {
            return Err("image exceeds 10MB".to_string());
        }

        if !should_upload_copy_image(&image, &bytes, &known_remote_images) {
            let remote = matching_remote_copy_image(&image, &bytes, &known_remote_images)
                .cloned()
                .ok_or_else(|| "matched copy image could not be found".to_string())?;
            adopt_remote_copy_image(app, &item.id, &mut item.images[index], &remote)?;
            continue;
        }

        let response = sync_request(
            settings,
            "POST",
            &copy_item_images_sync_path(&item.id)?,
            Some(serde_json::json!({
                "fileName": image.file_name,
                "mimeType": image.mime_type,
                "dataBase64": BASE64_STANDARD.encode(&bytes)
            })),
        )
        .await?;
        let uploaded: RemoteCopyImage = serde_json::from_value(response)
            .map_err(|error| format!("failed to parse uploaded copy image: {}", error))?;
        adopt_remote_copy_image(app, &item.id, &mut item.images[index], &uploaded)?;
        known_remote_images.push(uploaded);
    }

    Ok(())
}

async fn push_local_copy_items(
    app: &tauri::AppHandle,
    settings: &SyncSettings,
    local_items: Vec<CopyItem>,
    remote_items: &[RemoteCopyItem],
    deleted_ids: &HashSet<String>,
) -> Result<Vec<CopyItem>, String> {
    let remote_by_id: HashMap<&str, &RemoteCopyItem> = remote_items
        .iter()
        .map(|item| (item.id.as_str(), item))
        .collect();
    let remote_ids = remote_copy_item_ids(remote_items);
    let mut next_items = local_items;

    for item in &mut next_items {
        if deleted_ids.contains(&item.id) {
            continue;
        }

        if item.deleted_at.is_some() {
            if remote_by_id.contains_key(item.id.as_str()) {
                sync_request(settings, "DELETE", &copy_item_sync_path(&item.id)?, None).await?;
            }
            continue;
        }

        if let Some(remote) = remote_by_id.get(item.id.as_str()) {
            if should_push_local_copy_item(item, remote) {
                let response = sync_request(
                    settings,
                    "PATCH",
                    &copy_item_sync_path(&item.id)?,
                    Some(serde_json::json!({
                        "title": item.title,
                        "text": item.text
                    })),
                )
                .await?;
                let remote_item: RemoteCopyItem = serde_json::from_value(response)
                    .map_err(|error| format!("failed to parse updated copy item: {}", error))?;
                let remote_images = remote_item.images.clone();
                *item = remote_to_copy_item(remote_item, Some(item));
                upload_missing_copy_images(app, settings, item, &remote_images).await?;
            } else {
                upload_missing_copy_images(app, settings, item, &remote.images).await?;
            }
        } else if should_create_remote_copy_item(item, &remote_ids, deleted_ids) {
            // The current sync-service creates ids server-side, so first upload
            // stores metadata/text only and adopts the returned id locally.
            let response = sync_request(
                settings,
                "POST",
                "/copy-items",
                Some(serde_json::json!({
                    "title": item.title,
                    "text": item.text,
                    "order": item.order
                })),
            )
            .await?;
            let remote_item: RemoteCopyItem = serde_json::from_value(response)
                .map_err(|error| format!("failed to parse created copy item: {}", error))?;
            let remote_images = remote_item.images.clone();
            *item = remote_to_copy_item(remote_item, Some(item));
            upload_missing_copy_images(app, settings, item, &remote_images).await?;
        }
    }

    Ok(next_items)
}

fn should_push_copy_item_order(
    push_order: bool,
    local_items: &[CopyItem],
    remote_items: &[RemoteCopyItem],
) -> bool {
    if !push_order {
        return false;
    }

    let active_ids: Vec<String> = local_items
        .iter()
        .filter(|item| item.deleted_at.is_none())
        .map(|item| item.id.clone())
        .collect();
    if active_ids.is_empty() {
        return false;
    }

    let mut local_sorted = active_ids.clone();
    local_sorted.sort();
    let mut remote_sorted: Vec<String> = remote_items
        .iter()
        .filter(|item| item.deleted_at.is_none())
        .map(|item| item.id.clone())
        .collect();
    remote_sorted.sort();

    local_sorted == remote_sorted
}

fn apply_copy_item_order(items: &mut [CopyItem], ids: &[String]) {
    for (order, id) in ids.iter().enumerate() {
        if let Some(item) = items
            .iter_mut()
            .find(|item| item.id == *id && item.deleted_at.is_none())
        {
            item.order = order as i32;
        }
    }
}

async fn push_copy_item_order_if_needed(
    settings: &SyncSettings,
    local_items: &[CopyItem],
    push_order: bool,
) -> Result<(), String> {
    let remote_items = fetch_remote_copy_items(settings).await?;
    if should_push_copy_item_order(push_order, local_items, &remote_items) {
        let active_ids: Vec<String> = local_items
            .iter()
            .filter(|item| item.deleted_at.is_none())
            .map(|item| item.id.clone())
            .collect();
        sync_request(
            settings,
            "POST",
            "/copy-items/reorder",
            Some(serde_json::json!({ "ids": active_ids })),
        )
        .await?;
    }

    Ok(())
}

fn image_extension(mime_type: &str) -> Option<&'static str> {
    match mime_type.to_ascii_lowercase().as_str() {
        "image/png" => Some("png"),
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        _ => None,
    }
}

fn sanitize_file_name(file_name: &str) -> String {
    let base_name = Path::new(file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("image");
    let sanitized: String = base_name
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_') {
                ch
            } else {
                '_'
            }
        })
        .take(80)
        .collect();

    if sanitized.is_empty() {
        "image".to_string()
    } else {
        sanitized
    }
}

fn png_export_file_name(file_name: &str, index: usize) -> String {
    let stem = Path::new(file_name)
        .file_stem()
        .and_then(|name| name.to_str())
        .unwrap_or("image");
    let stem = sanitize_file_name(stem);

    if index == 0 {
        format!("{}.png", stem)
    } else {
        format!("{}-{}.png", stem, index + 1)
    }
}

fn decode_image_data_url(data_url: &str, mime_type: &str) -> Result<Vec<u8>, String> {
    let Some((header, encoded)) = data_url.split_once(',') else {
        return Err("image dataUrl is invalid".to_string());
    };
    let expected_header = format!("data:{};base64", mime_type);
    if !header.eq_ignore_ascii_case(&expected_header) {
        return Err("image dataUrl mime type does not match".to_string());
    }

    let decoded = BASE64_STANDARD
        .decode(encoded)
        .map_err(|error| error.to_string())?;
    if decoded.len() > MAX_COPY_IMAGE_BYTES {
        return Err("image exceeds 10MB".to_string());
    }
    Ok(decoded)
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn text_to_html(value: &str) -> String {
    escape_html(value)
        .replace("\r\n", "\n")
        .replace('\n', "<br>")
}

fn validate_window_state(window: WindowState) -> Result<WindowState, String> {
    if window.width < 260 || window.height < 320 {
        return Err("window size is below minimum".to_string());
    }
    Ok(window)
}

fn is_active_task(task: &Task) -> bool {
    task.archived_at.is_none() && task.deleted_at.is_none()
}

fn is_history_task(task: &Task) -> bool {
    task.done || task.archived_at.is_some() || task.deleted_at.is_some()
}

fn copy_image_relative_path(
    item_id: &str,
    image_id: &str,
    mime_type: &str,
) -> Result<String, String> {
    let extension =
        image_extension(mime_type).ok_or_else(|| "unsupported image type".to_string())?;
    Ok(format!(
        "{}/{}/{}.{}",
        COPY_ASSETS_DIR, item_id, image_id, extension
    ))
}

fn copy_asset_path(app: &tauri::AppHandle, relative_path: &str) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join(relative_path))
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|byte| format!("{:02x}", byte)).collect()
}

fn copy_image_metadata_matches_remote(local: &CopyImage, remote: &RemoteCopyImage) -> bool {
    remote.id == local.id
        || (remote.file_name == local.file_name
            && remote.mime_type.eq_ignore_ascii_case(&local.mime_type)
            && remote.size_bytes == local.size_bytes)
}

fn matching_remote_copy_image_metadata<'a>(
    local: &CopyImage,
    remote_images: &'a [RemoteCopyImage],
) -> Option<&'a RemoteCopyImage> {
    remote_images
        .iter()
        .find(|remote| copy_image_metadata_matches_remote(local, remote))
}

fn should_read_local_copy_image_for_upload(
    local: &CopyImage,
    remote_images: &[RemoteCopyImage],
) -> bool {
    matching_remote_copy_image_metadata(local, remote_images).is_none()
}

fn matching_remote_copy_image<'a>(
    local: &CopyImage,
    local_bytes: &[u8],
    remote_images: &'a [RemoteCopyImage],
) -> Option<&'a RemoteCopyImage> {
    let local_hash = sha256_hex(local_bytes);
    remote_images.iter().find(|remote| {
        copy_image_metadata_matches_remote(local, remote)
            || remote
                .sha256
                .as_deref()
                .map(|sha256| sha256.eq_ignore_ascii_case(&local_hash))
                .unwrap_or(false)
    })
}

fn should_upload_copy_image(
    local: &CopyImage,
    local_bytes: &[u8],
    remote_images: &[RemoteCopyImage],
) -> bool {
    matching_remote_copy_image(local, local_bytes, remote_images).is_none()
}

fn adopt_remote_copy_image(
    app: &tauri::AppHandle,
    item_id: &str,
    local: &mut CopyImage,
    remote: &RemoteCopyImage,
) -> Result<(), String> {
    let old_path = copy_asset_path(app, &local.relative_path)?;
    let next_relative_path = remote_copy_image_relative_path(item_id, remote);
    let next_path = copy_asset_path(app, &next_relative_path)?;

    if old_path != next_path && old_path.exists() {
        if let Some(parent) = next_path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        if !next_path.exists() {
            fs::rename(&old_path, &next_path).map_err(|error| error.to_string())?;
        } else {
            fs::remove_file(&old_path).map_err(|error| error.to_string())?;
        }
    }

    local.id = remote.id.clone();
    local.file_name = sanitize_file_name(&remote.file_name);
    local.mime_type = remote.mime_type.to_ascii_lowercase();
    local.relative_path = next_relative_path;
    local.size_bytes = remote.size_bytes;
    if let Some(created_at) = &remote.created_at {
        local.created_at = created_at.clone();
    }

    Ok(())
}

fn create_or_update_copy_image(
    app: &tauri::AppHandle,
    item_id: &str,
    image_input: &CopyImageInput,
    existing_item: Option<&CopyItem>,
    index: usize,
) -> Result<CopyImage, String> {
    let mime_type = image_input.mime_type.to_ascii_lowercase();
    image_extension(&mime_type).ok_or_else(|| "unsupported image type".to_string())?;

    if let Some(id) = &image_input.id {
        if image_input.data_url.is_none() {
            let image = existing_item
                .and_then(|item| item.images.iter().find(|image| image.id == *id))
                .ok_or_else(|| format!("copy image not found: {}", id))?;
            return Ok(image.clone());
        }
    }

    let data_url = image_input
        .data_url
        .as_ref()
        .ok_or_else(|| "new copy image requires dataUrl".to_string())?;
    let bytes = decode_image_data_url(data_url, &mime_type)?;
    let image_id = image_input
        .id
        .clone()
        .unwrap_or_else(|| next_copy_image_id(index));
    let relative_path = copy_image_relative_path(item_id, &image_id, &mime_type)?;
    let asset_path = copy_asset_path(app, &relative_path)?;

    if let Some(parent) = asset_path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    fs::write(&asset_path, &bytes).map_err(|error| error.to_string())?;

    Ok(CopyImage {
        id: image_id,
        file_name: sanitize_file_name(&image_input.file_name),
        mime_type,
        relative_path,
        size_bytes: bytes.len() as u64,
        created_at: timestamp(),
    })
}

fn remove_unused_copy_images(app: &tauri::AppHandle, old_item: &CopyItem, next_images: &[CopyImage]) {
    let next_ids: HashSet<&str> = next_images.iter().map(|image| image.id.as_str()).collect();
    for image in old_item
        .images
        .iter()
        .filter(|image| !next_ids.contains(image.id.as_str()))
    {
        if let Ok(path) = copy_asset_path(app, &image.relative_path) {
            let _ = fs::remove_file(path);
        }
    }
}

fn remove_copy_item_assets(app: &tauri::AppHandle, item_id: &str) {
    if let Ok(dir) = copy_assets_dir(app).map(|base| base.join(item_id)) {
        let _ = fs::remove_dir_all(dir);
    }
}

fn encode_image_as_png(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let image = image::load_from_memory(bytes).map_err(|error| error.to_string())?;
    let mut output = std::io::Cursor::new(Vec::new());
    image
        .write_to(&mut output, image::ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    Ok(output.into_inner())
}

fn export_copy_images_as_png(
    app: &tauri::AppHandle,
    item: &CopyItem,
) -> Result<Vec<PathBuf>, String> {
    if item.images.is_empty() {
        return Err("copy item has no images".to_string());
    }

    let export_dir = copy_file_clipboard_dir(app)?.join(&item.id);
    if export_dir.exists() {
        fs::remove_dir_all(&export_dir).map_err(|error| error.to_string())?;
    }
    fs::create_dir_all(&export_dir).map_err(|error| error.to_string())?;

    let mut paths = Vec::with_capacity(item.images.len());
    for (index, image) in item.images.iter().enumerate() {
        let source_path = copy_asset_path(app, &image.relative_path)?;
        let bytes = fs::read(&source_path).map_err(|error| error.to_string())?;
        let png_bytes = encode_image_as_png(&bytes)?;
        let export_path = export_dir.join(png_export_file_name(&image.file_name, index));
        fs::write(&export_path, png_bytes).map_err(|error| error.to_string())?;
        paths.push(export_path);
    }

    Ok(paths)
}

fn build_copy_payload(item: &CopyItem, image_data_urls: &[String]) -> CopyPayload {
    let mut html = String::from("<div>");
    if !item.text.trim().is_empty() {
        html.push_str("<div>");
        html.push_str(&text_to_html(&item.text));
        html.push_str("</div>");
    }
    for (image, data_url) in item.images.iter().zip(image_data_urls.iter()) {
        html.push_str("<div><img src=\"");
        html.push_str(&escape_html(data_url));
        html.push_str("\" alt=\"");
        html.push_str(&escape_html(&image.file_name));
        html.push_str("\" style=\"max-width:100%;height:auto;\"></div>");
    }
    html.push_str("</div>");

    let text = item.text.trim().to_string();

    CopyPayload {
        html,
        text,
        image_data_urls: image_data_urls.to_vec(),
    }
}

#[cfg(windows)]
fn build_dropfiles_clipboard_data(paths: &[PathBuf]) -> Result<Vec<u8>, String> {
    use std::os::windows::ffi::OsStrExt;

    if paths.is_empty() {
        return Err("no image files to copy".to_string());
    }

    let mut bytes = vec![0; DROPFILES_HEADER_BYTES];
    bytes[0..4].copy_from_slice(&(DROPFILES_HEADER_BYTES as u32).to_le_bytes());
    bytes[16..20].copy_from_slice(&1u32.to_le_bytes());

    for path in paths {
        for unit in path.as_os_str().encode_wide().chain(std::iter::once(0)) {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
    }
    bytes.extend_from_slice(&0u16.to_le_bytes());

    Ok(bytes)
}

#[cfg(windows)]
fn preferred_drop_effect_copy_data() -> [u8; 4] {
    1u32.to_le_bytes()
}

#[cfg(windows)]
fn write_file_paths_to_clipboard(paths: &[PathBuf]) -> Result<(), String> {
    use std::ffi::c_void;
    use std::ptr;

    const CF_HDROP: u32 = 15;
    const GMEM_MOVEABLE: u32 = 0x0002;
    const PREFERRED_DROP_EFFECT: &[u16] = &[
        'P' as u16, 'r' as u16, 'e' as u16, 'f' as u16, 'e' as u16, 'r' as u16, 'r' as u16,
        'e' as u16, 'd' as u16, ' ' as u16, 'D' as u16, 'r' as u16, 'o' as u16, 'p' as u16,
        'E' as u16, 'f' as u16, 'f' as u16, 'e' as u16, 'c' as u16, 't' as u16, 0,
    ];

    #[link(name = "user32")]
    extern "system" {
        fn OpenClipboard(hwnd_new_owner: *mut c_void) -> i32;
        fn CloseClipboard() -> i32;
        fn EmptyClipboard() -> i32;
        fn RegisterClipboardFormatW(format: *const u16) -> u32;
        fn SetClipboardData(format: u32, data: *mut c_void) -> *mut c_void;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GlobalAlloc(flags: u32, bytes: usize) -> *mut c_void;
        fn GlobalFree(memory: *mut c_void) -> *mut c_void;
        fn GlobalLock(memory: *mut c_void) -> *mut c_void;
        fn GlobalUnlock(memory: *mut c_void) -> i32;
    }

    struct ClipboardGuard;
    impl Drop for ClipboardGuard {
        fn drop(&mut self) {
            unsafe {
                CloseClipboard();
            }
        }
    }

    unsafe fn set_clipboard_bytes(format: u32, bytes: &[u8]) -> Result<(), String> {
        let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if memory.is_null() {
            return Err(format!(
                "GlobalAlloc failed: {}",
                std::io::Error::last_os_error()
            ));
        }

        let locked = GlobalLock(memory);
        if locked.is_null() {
            GlobalFree(memory);
            return Err(format!(
                "GlobalLock failed: {}",
                std::io::Error::last_os_error()
            ));
        }

        ptr::copy_nonoverlapping(bytes.as_ptr(), locked.cast::<u8>(), bytes.len());
        GlobalUnlock(memory);

        if SetClipboardData(format, memory).is_null() {
            GlobalFree(memory);
            return Err(format!(
                "SetClipboardData failed: {}",
                std::io::Error::last_os_error()
            ));
        }

        Ok(())
    }

    let dropfiles = build_dropfiles_clipboard_data(paths)?;
    let drop_effect = preferred_drop_effect_copy_data();

    unsafe {
        if OpenClipboard(ptr::null_mut()) == 0 {
            return Err(format!(
                "OpenClipboard failed: {}",
                std::io::Error::last_os_error()
            ));
        }
        let _guard = ClipboardGuard;

        if EmptyClipboard() == 0 {
            return Err(format!(
                "EmptyClipboard failed: {}",
                std::io::Error::last_os_error()
            ));
        }

        let drop_effect_format = RegisterClipboardFormatW(PREFERRED_DROP_EFFECT.as_ptr());
        if drop_effect_format == 0 {
            return Err(format!(
                "RegisterClipboardFormatW failed: {}",
                std::io::Error::last_os_error()
            ));
        }

        set_clipboard_bytes(CF_HDROP, &dropfiles)?;
        set_clipboard_bytes(drop_effect_format, &drop_effect)?;
    }

    Ok(())
}

#[cfg(not(windows))]
fn write_file_paths_to_clipboard(_paths: &[PathBuf]) -> Result<(), String> {
    Err("file clipboard is only supported on Windows".to_string())
}

fn apply_settings_to_window(window: &WebviewWindow, settings: &Settings) -> Result<(), String> {
    window
        .set_always_on_top(settings.always_on_top)
        .map_err(|error| error.to_string())?;
    window
        .set_resizable(!settings.locked)
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn clamp_window_state(window: &WebviewWindow, state: WindowState) -> WindowState {
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| {
            window
                .available_monitors()
                .ok()
                .and_then(|mut monitors| monitors.pop())
        });

    let Some(monitor) = monitor else {
        return state;
    };

    let position = monitor.position();
    let size = monitor.size();
    let titlebar_visible_width = 120;
    let titlebar_visible_height = 34;
    let max_x = position.x + size.width as i32 - titlebar_visible_width;
    let max_y = position.y + size.height as i32 - titlebar_visible_height;

    WindowState {
        x: state.x.clamp(position.x, max_x.max(position.x)),
        y: state.y.clamp(position.y, max_y.max(position.y)),
        width: state.width.max(MIN_WINDOW_WIDTH),
        height: state.height.max(MIN_WINDOW_HEIGHT),
    }
}

fn is_top_left_minimum_window_snapshot(state: &WindowState) -> bool {
    state.x == 0
        && state.y == 0
        && state.width <= MIN_WINDOW_WIDTH
        && state.height <= MIN_WINDOW_HEIGHT
}

fn is_invalid_window_snapshot(state: &WindowState) -> bool {
    state.x <= MINIMIZED_WINDOW_POSITION_SENTINEL
        || state.y <= MINIMIZED_WINDOW_POSITION_SENTINEL
        || state.width < MIN_WINDOW_WIDTH
        || state.height < MIN_WINDOW_HEIGHT
}

fn should_save_window_snapshot(
    current: &WindowState,
    next: &WindowState,
    is_visible: bool,
    is_minimized: bool,
) -> bool {
    if !is_visible || is_minimized {
        return false;
    }

    if is_invalid_window_snapshot(next) {
        return false;
    }

    if is_top_left_minimum_window_snapshot(next) && !is_top_left_minimum_window_snapshot(current) {
        return false;
    }

    true
}

fn save_window_snapshot(app: &tauri::AppHandle, window: &WebviewWindow) -> Result<(), String> {
    let size = window.outer_size().map_err(|error| error.to_string())?;
    let position = window.outer_position().map_err(|error| error.to_string())?;
    let mut settings = load_settings(app)?;
    let next_window = WindowState {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    };
    let is_visible = window.is_visible().unwrap_or(true);
    let is_minimized = window.is_minimized().unwrap_or(false);

    if !should_save_window_snapshot(&settings.window, &next_window, is_visible, is_minimized) {
        return Ok(());
    }

    settings.window = next_window;
    save_settings(app, &settings)
}

fn save_main_window_snapshot(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = save_window_snapshot(app, &window);
    }
}

fn startup_registry_value_name() -> &'static str {
    STARTUP_REGISTRY_VALUE_NAME
}

fn startup_registry_value_data(exe_path: &Path) -> String {
    format!("\"{}\"", exe_path.display())
}

fn startup_registry_args(exe_path: &Path) -> Vec<String> {
    vec![
        "add".to_string(),
        STARTUP_REGISTRY_KEY.to_string(),
        "/v".to_string(),
        startup_registry_value_name().to_string(),
        "/t".to_string(),
        "REG_SZ".to_string(),
        "/d".to_string(),
        startup_registry_value_data(exe_path),
        "/f".to_string(),
    ]
}

#[cfg(windows)]
fn ensure_startup_registration() -> Result<(), String> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let exe_path = std::env::current_exe().map_err(|error| error.to_string())?;
    let output = std::process::Command::new("reg")
        .args(startup_registry_args(&exe_path))
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|error| error.to_string())?;

    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(if stderr.is_empty() { stdout } else { stderr })
    }
}

#[cfg(not(windows))]
fn ensure_startup_registration() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn list_tasks(app: tauri::AppHandle) -> Result<Vec<Task>, String> {
    let mut tasks: Vec<Task> = load_tasks(&app)?
        .into_iter()
        .filter(is_active_task)
        .collect();
    tasks.sort_by_key(|task| task.order);
    Ok(tasks)
}

#[tauri::command]
fn list_history_tasks(app: tauri::AppHandle) -> Result<Vec<Task>, String> {
    let mut tasks: Vec<Task> = load_tasks(&app)?
        .into_iter()
        .filter(is_history_task)
        .collect();
    tasks.sort_by_key(|task| task.order);
    Ok(tasks)
}

#[tauri::command]
fn create_task(app: tauri::AppHandle, title: String) -> Result<Task, String> {
    let mut tasks = load_tasks(&app)?;
    let now = timestamp();
    let order = tasks
        .iter()
        .filter(|task| is_active_task(task))
        .map(|task| task.order)
        .max()
        .unwrap_or(-1)
        + 1;
    let task = Task {
        id: next_id(),
        title: validate_title(&title)?,
        done: false,
        order,
        created_at: now.clone(),
        updated_at: now,
        completed_at: None,
        archived_at: None,
        deleted_at: None,
    };

    tasks.push(task.clone());
    save_tasks(&app, &tasks)?;
    Ok(task)
}

#[tauri::command]
fn update_task(app: tauri::AppHandle, patch: TaskPatch) -> Result<Task, String> {
    let mut tasks = load_tasks(&app)?;
    let Some(index) = tasks
        .iter()
        .position(|task| task.id == patch.id && is_active_task(task))
    else {
        return Err(format!("task not found: {}", patch.id));
    };
    let now = timestamp();

    if let Some(title) = patch.title {
        tasks[index].title = validate_title(&title)?;
    }

    if let Some(done) = patch.done {
        tasks[index].done = done;
        if done && tasks[index].completed_at.is_none() {
            tasks[index].completed_at = Some(now.clone());
        }
        if !done {
            tasks[index].completed_at = None;
        }
    }

    tasks[index].updated_at = now;
    let task = tasks[index].clone();
    save_tasks(&app, &tasks)?;
    Ok(task)
}

#[tauri::command]
fn delete_task(app: tauri::AppHandle, id: String) -> Result<Task, String> {
    let mut tasks = load_tasks(&app)?;
    let Some(index) = tasks
        .iter()
        .position(|task| task.id == id && is_active_task(task))
    else {
        return Err(format!("task not found: {}", id));
    };

    let now = timestamp();
    tasks[index].deleted_at = Some(now.clone());
    tasks[index].updated_at = now;
    let task = tasks[index].clone();
    save_tasks(&app, &tasks)?;
    Ok(task)
}

#[tauri::command]
fn clear_completed_tasks(app: tauri::AppHandle) -> Result<Vec<Task>, String> {
    let mut tasks = load_tasks(&app)?;
    let now = timestamp();
    let mut changed = false;

    for task in tasks
        .iter_mut()
        .filter(|task| is_active_task(task) && task.done)
    {
        task.archived_at = Some(now.clone());
        task.updated_at = now.clone();
        changed = true;
    }

    if changed {
        save_tasks(&app, &tasks)?;
    }

    let mut active_tasks: Vec<Task> = tasks.into_iter().filter(is_active_task).collect();
    active_tasks.sort_by_key(|task| task.order);
    Ok(active_tasks)
}

#[tauri::command]
fn reorder_tasks(app: tauri::AppHandle, ids: Vec<String>) -> Result<(), String> {
    let mut tasks = load_tasks(&app)?;
    let active_ids: HashSet<String> = tasks
        .iter()
        .filter(|task| is_active_task(task))
        .map(|task| task.id.clone())
        .collect();

    if ids.len() != active_ids.len() {
        return Err("reorder ids must contain the exact current task set".to_string());
    }

    let mut seen = HashSet::new();
    for id in &ids {
        if !active_ids.contains(id) {
            return Err(format!("unknown task id: {}", id));
        }
        if !seen.insert(id.as_str()) {
            return Err(format!("duplicate task id: {}", id));
        }
    }

    for (order, id) in ids.iter().enumerate() {
        if let Some(task) = tasks.iter_mut().find(|task| task.id == *id) {
            task.order = order as i32;
        }
    }

    save_tasks(&app, &tasks)
}

#[tauri::command]
fn list_copy_items(app: tauri::AppHandle) -> Result<Vec<CopyItemSummary>, String> {
    let mut items = load_copy_items(&app)?;
    items.retain(|item| item.deleted_at.is_none());
    items.sort_by_key(|item| item.order);
    Ok(items.into_iter().map(CopyItemSummary::from).collect())
}

#[tauri::command]
fn get_copy_item(app: tauri::AppHandle, id: String) -> Result<CopyItem, String> {
    load_copy_items(&app)?
        .into_iter()
        .find(|item| item.id == id && item.deleted_at.is_none())
        .ok_or_else(|| format!("copy item not found: {}", id))
}

#[tauri::command]
fn create_copy_item(app: tauri::AppHandle, input: CopyItemInput) -> Result<CopyItem, String> {
    validate_copy_image_count(input.images.len())?;

    let mut items = load_copy_items(&app)?;
    let now = timestamp();
    let item_id = next_copy_item_id();
    let order = items.iter().map(|item| item.order).max().unwrap_or(-1) + 1;

    let mut images = Vec::with_capacity(input.images.len());
    for (index, image_input) in input.images.iter().enumerate() {
        images.push(create_or_update_copy_image(
            &app,
            &item_id,
            image_input,
            None,
            index,
        )?);
    }

    let item = CopyItem {
        id: item_id,
        title: validate_copy_title(&input.title)?,
        text: input.text.trim().to_string(),
        images,
        order,
        created_at: now.clone(),
        updated_at: now,
        deleted_at: None,
    };

    items.push(item.clone());
    save_copy_items(&app, &items)?;
    Ok(item)
}

#[tauri::command]
fn update_copy_item(
    app: tauri::AppHandle,
    id: String,
    input: CopyItemInput,
) -> Result<CopyItem, String> {
    validate_copy_image_count(input.images.len())?;

    let mut items = load_copy_items(&app)?;
    let Some(index) = items
        .iter()
        .position(|item| item.id == id && item.deleted_at.is_none())
    else {
        return Err(format!("copy item not found: {}", id));
    };

    let old_item = items[index].clone();
    let mut images = Vec::with_capacity(input.images.len());
    for (image_index, image_input) in input.images.iter().enumerate() {
        images.push(create_or_update_copy_image(
            &app,
            &old_item.id,
            image_input,
            Some(&old_item),
            image_index,
        )?);
    }
    remove_unused_copy_images(&app, &old_item, &images);

    items[index].title = validate_copy_title(&input.title)?;
    items[index].text = input.text.trim().to_string();
    items[index].images = images;
    items[index].updated_at = timestamp();

    let item = items[index].clone();
    save_copy_items(&app, &items)?;
    Ok(item)
}

#[tauri::command]
fn delete_copy_item(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let mut items = load_copy_items(&app)?;
    let Some(index) = items
        .iter()
        .position(|item| item.id == id && item.deleted_at.is_none())
    else {
        return Err(format!("copy item not found: {}", id));
    };

    let now = timestamp();
    items[index].updated_at = now.clone();
    items[index].deleted_at = Some(now);
    remove_copy_item_assets(&app, &id);
    save_copy_items(&app, &items)
}

#[tauri::command]
fn reorder_copy_items(app: tauri::AppHandle, ids: Vec<String>) -> Result<(), String> {
    let mut items = load_copy_items(&app)?;
    let active_len = items
        .iter()
        .filter(|item| item.deleted_at.is_none())
        .count();
    if ids.len() != active_len {
        return Err("reorder ids must contain the exact current copy item set".to_string());
    }

    let item_ids: HashSet<&str> = items
        .iter()
        .filter(|item| item.deleted_at.is_none())
        .map(|item| item.id.as_str())
        .collect();
    let mut seen = HashSet::new();
    for id in &ids {
        if !item_ids.contains(id.as_str()) {
            return Err(format!("unknown copy item id: {}", id));
        }
        if !seen.insert(id.as_str()) {
            return Err(format!("duplicate copy item id: {}", id));
        }
    }

    apply_copy_item_order(&mut items, &ids);

    save_copy_items(&app, &items)
}

#[tauri::command]
fn get_copy_payload(app: tauri::AppHandle, id: String) -> Result<CopyPayload, String> {
    let item = get_copy_item(app.clone(), id)?;
    let mut image_data_urls = Vec::with_capacity(item.images.len());

    for image in &item.images {
        let path = copy_asset_path(&app, &image.relative_path)?;
        let bytes = fs::read(path).map_err(|error| error.to_string())?;
        let encoded = BASE64_STANDARD.encode(bytes);
        image_data_urls.push(format!("data:{};base64,{}", image.mime_type, encoded));
    }

    Ok(build_copy_payload(&item, &image_data_urls))
}

#[tauri::command]
fn copy_image_files_to_clipboard(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let item = get_copy_item(app.clone(), id)?;
    let paths = export_copy_images_as_png(&app, &item)?;
    write_file_paths_to_clipboard(&paths)
}

#[tauri::command]
fn get_sync_settings(app: tauri::AppHandle) -> Result<SyncSettings, String> {
    load_sync_settings(&app)
}

#[tauri::command]
fn set_sync_settings(
    app: tauri::AppHandle,
    patch: serde_json::Value,
) -> Result<SyncSettings, String> {
    let settings = load_sync_settings(&app)?;
    let settings = apply_sync_settings_patch(settings, &patch)?;
    save_sync_settings(&app, &settings)?;
    Ok(settings)
}

#[tauri::command]
async fn pair_device(
    app: tauri::AppHandle,
    input: PairDeviceInput,
) -> Result<SyncSettings, String> {
    let server_url = validate_sync_server_url(&input.server_url)?;
    if server_url.is_empty() {
        return Err("serverUrl is required".to_string());
    }

    let code = input.code.trim();
    if code.is_empty() {
        return Err("pairing code is required".to_string());
    }

    let device_name = input.device_name.trim();
    if device_name.is_empty() {
        return Err("deviceName is required".to_string());
    }

    let mut settings = load_sync_settings(&app)?;
    settings.server_url = server_url;
    settings.device_token = None;
    settings.last_sync_at = None;
    settings.last_change_id = None;

    let response = sync_request(
        &settings,
        "POST",
        "/devices/pair",
        Some(serde_json::json!({
            "code": code,
            "deviceName": device_name,
            "platform": "windows"
        })),
    )
    .await?;

    let token = response
        .get("deviceToken")
        .or_else(|| response.get("device_token"))
        .or_else(|| response.get("token"))
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|token| !token.is_empty())
        .ok_or_else(|| "sync server did not return a device token".to_string())?;

    settings.device_token = Some(token.to_string());
    save_sync_settings(&app, &settings)?;
    Ok(settings)
}

#[tauri::command]
async fn create_pairing_code(app: tauri::AppHandle) -> Result<PairingCodeResponse, String> {
    let settings = load_sync_settings(&app)?;
    require_paired_sync_settings(&settings)?;

    let response = sync_request(
        &settings,
        "POST",
        "/pairing-codes",
        Some(pairing_code_request_body()),
    )
    .await?;

    parse_pairing_code_response(response)
}

#[tauri::command]
async fn list_sync_devices(app: tauri::AppHandle) -> Result<Vec<serde_json::Value>, String> {
    let settings = load_sync_settings(&app)?;
    require_paired_sync_settings(&settings)?;

    let response = sync_request(&settings, "GET", "/devices", None).await?;
    if let Some(devices) = response.as_array() {
        return Ok(devices.clone());
    }

    Ok(response
        .get("devices")
        .and_then(serde_json::Value::as_array)
        .cloned()
        .unwrap_or_default())
}

#[tauri::command]
async fn unbind_sync_device(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let settings = load_sync_settings(&app)?;
    require_paired_sync_settings(&settings)?;

    let id = id.trim();
    if id.is_empty() || id.contains('/') || id.contains('?') || id.contains('#') {
        return Err("device id is invalid".to_string());
    }

    sync_request(&settings, "DELETE", &format!("/devices/{}", id), None).await?;
    Ok(())
}

#[tauri::command]
async fn sync_now(app: tauri::AppHandle, push_copy_item_order: Option<bool>) -> Result<(), String> {
    let mut settings = load_sync_settings(&app)?;
    require_paired_sync_settings(&settings)?;

    let initial_changes = sync_request(
        &settings,
        "GET",
        &sync_changes_path(settings.last_change_id),
        None,
    )
    .await?;
    let mut deleted_ids = deleted_copy_item_ids(&initial_changes);
    let remote_items = fetch_remote_copy_items(&settings).await?;
    let local_items = load_copy_items(&app)?;
    let pushed_items =
        push_local_copy_items(&app, &settings, local_items, &remote_items, &deleted_ids).await?;
    push_copy_item_order_if_needed(
        &settings,
        &pushed_items,
        push_copy_item_order.unwrap_or(false),
    )
    .await?;

    let changes = sync_request(
        &settings,
        "GET",
        &sync_changes_path(settings.last_change_id),
        None,
    )
    .await?;
    let remote_items = fetch_remote_copy_items(&settings).await?;
    deleted_ids.extend(deleted_copy_item_ids(&changes));
    let merged_items = merge_synced_copy_items(pushed_items, remote_items, &deleted_ids);
    save_copy_items(&app, &merged_items)?;

    settings.last_change_id = max_change_id(&changes)
        .or_else(|| max_change_id(&initial_changes))
        .or(settings.last_change_id);
    settings.last_sync_at = Some(timestamp());
    save_sync_settings(&app, &settings)
}

#[tauri::command]
async fn sync_current_clipboard(app: tauri::AppHandle) -> Result<(), String> {
    let settings = load_sync_settings(&app)?;
    require_paired_sync_settings(&settings)?;

    let text = match app.clipboard().read_text() {
        Ok(text) => text,
        Err(error) => {
            let message = error.to_string();
            if message.to_ascii_lowercase().contains("not available") {
                return Ok(());
            }
            return Err(format!("failed to read clipboard text: {}", message));
        }
    };

    if !should_upload_clipboard_text(&text) {
        return Ok(());
    }

    sync_request(
        &settings,
        "PUT",
        "/clipboard/latest",
        Some(serde_json::json!({
            "kind": "text",
            "text": text
        })),
    )
    .await?;
    Ok(())
}

#[tauri::command]
fn get_settings(app: tauri::AppHandle) -> Result<Settings, String> {
    load_settings(&app)
}

#[tauri::command]
fn set_settings(
    app: tauri::AppHandle,
    window: WebviewWindow,
    patch: SettingsPatch,
) -> Result<Settings, String> {
    let old_settings = load_settings(&app)?;
    let mut next_settings = old_settings.clone();

    if let Some(opacity) = patch.opacity {
        if !(0.05..=0.85).contains(&opacity) {
            return Err("opacity must be between 0.05 and 0.85".to_string());
        }
        next_settings.opacity = opacity;
    }
    if let Some(always_on_top) = patch.always_on_top {
        next_settings.always_on_top = always_on_top;
    }
    if let Some(locked) = patch.locked {
        next_settings.locked = locked;
    }
    if let Some(hover_boost) = patch.hover_boost {
        next_settings.hover_boost = hover_boost;
    }
    if let Some(close_to_tray) = patch.close_to_tray {
        next_settings.close_to_tray = close_to_tray;
    }
    if let Some(window_state) = patch.window {
        next_settings.window = validate_window_state(window_state)?;
    }

    apply_settings_to_window(&window, &next_settings)?;
    if let Err(error) = save_settings(&app, &next_settings) {
        let _ = apply_settings_to_window(&window, &old_settings);
        return Err(error);
    }

    Ok(next_settings)
}

#[tauri::command]
fn request_close(app: tauri::AppHandle, window: WebviewWindow) -> Result<(), String> {
    let settings = load_settings(&app)?;
    save_window_snapshot(&app, &window)?;
    if settings.close_to_tray {
        window.hide().map_err(|error| error.to_string())
    } else {
        app.exit(0);
        Ok(())
    }
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) -> Result<(), String> {
    save_main_window_snapshot(&app);
    app.exit(0);
    Ok(())
}

fn build_tray_menu(app: &tauri::AppHandle) -> Result<Menu<tauri::Wry>, tauri::Error> {
    let show_item = MenuItem::with_id(app, "show", "显示", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(app, "hide", "隐藏", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    Menu::with_items(app, &[&show_item, &hide_item, &quit_item])
}

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn hide_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = save_window_snapshot(app, &window);
        let _ = window.hide();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn copy_item_for_test() -> CopyItem {
        CopyItem {
            id: "copy-1".to_string(),
            title: "Quote <A>".to_string(),
            text: "Line 1\nLine 2 & note".to_string(),
            images: vec![CopyImage {
                id: "image-1".to_string(),
                file_name: "a.png".to_string(),
                mime_type: "image/png".to_string(),
                relative_path: "copy-assets/copy-1/image-1.png".to_string(),
                size_bytes: 4,
                created_at: "now".to_string(),
            }],
            order: 0,
            created_at: "now".to_string(),
            updated_at: "now".to_string(),
            deleted_at: None,
        }
    }

    #[test]
    fn copy_payload_escapes_body_html_and_keeps_plain_text_fallback() {
        let payload = build_copy_payload(
            &copy_item_for_test(),
            &["data:image/png;base64,AAAA".to_string()],
        );

        assert!(!payload.html.contains("Quote"));
        assert!(payload.html.contains("Line 2 &amp; note"));
        assert!(payload.html.contains("data:image/png;base64,AAAA"));
        assert_eq!(payload.text, "Line 1\nLine 2 & note");
    }

    #[test]
    fn copy_payload_exposes_image_data_urls_for_native_clipboard_writes() {
        let payload = build_copy_payload(
            &copy_item_for_test(),
            &["data:image/png;base64,AAAA".to_string()],
        );
        let serialized = serde_json::to_value(&payload).unwrap();

        assert_eq!(
            serialized["imageDataUrls"],
            serde_json::json!(["data:image/png;base64,AAAA"])
        );
    }

    #[cfg(windows)]
    #[test]
    fn dropfiles_clipboard_data_contains_wide_file_paths() {
        let bytes = build_dropfiles_clipboard_data(&[
            PathBuf::from(r"C:\images\a.png"),
            PathBuf::from(r"D:\b.jpg"),
        ])
        .unwrap();

        assert_eq!(&bytes[0..4], &20u32.to_le_bytes());
        assert_eq!(&bytes[16..20], &1u32.to_le_bytes());

        let payload: Vec<u16> = bytes[20..]
            .chunks_exact(2)
            .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
            .collect();
        let expected: Vec<u16> = "C:\\images\\a.png\0D:\\b.jpg\0\0".encode_utf16().collect();
        assert_eq!(payload, expected);
    }

    #[cfg(windows)]
    #[test]
    fn preferred_drop_effect_uses_copy_action() {
        assert_eq!(preferred_drop_effect_copy_data(), 1u32.to_le_bytes());
    }

    #[test]
    fn png_export_file_names_always_use_png_extension() {
        assert_eq!(png_export_file_name("photo.jpg", 0), "photo.png");
        assert_eq!(png_export_file_name("photo.webp", 1), "photo-2.png");
        assert_eq!(png_export_file_name("产品 图.gif", 0), "____.png");
    }

    #[test]
    fn copy_payload_excludes_title_from_copied_content() {
        let mut item = copy_item_for_test();
        item.title = "Internal title".to_string();
        item.text = "Body text".to_string();

        let payload = build_copy_payload(&item, &["data:image/png;base64,AAAA".to_string()]);

        assert!(!payload.html.contains("Internal title"));
        assert!(payload.html.contains("Body text"));
        assert!(payload.html.contains("data:image/png;base64,AAAA"));
        assert_eq!(payload.text, "Body text");
    }

    #[test]
    fn unsupported_copy_image_type_is_rejected() {
        assert!(image_extension("image/png").is_some());
        assert!(image_extension("image/bmp").is_none());
    }

    #[test]
    fn read_json_accepts_utf8_bom() {
        let path = std::env::temp_dir().join(format!("copy-items-bom-{}.json", timestamp()));
        fs::write(&path, "\u{feff}{\"schemaVersion\":1,\"items\":[]}").unwrap();

        let parsed = read_json::<CopyItemsFile>(&path).unwrap().unwrap();

        let _ = fs::remove_file(path);
        assert_eq!(parsed.schema_version, 1);
        assert!(parsed.items.is_empty());
    }

    #[test]
    fn default_sync_settings_match_expected_shape() {
        let settings = default_sync_settings();
        let serialized = serde_json::to_value(&settings).unwrap();

        assert_eq!(settings.server_url, "");
        assert_eq!(settings.device_token, None);
        assert!(settings.auto_clipboard_sync);
        assert_eq!(settings.last_sync_at, None);
        assert_eq!(settings.last_change_id, None);
        assert_eq!(
            serialized,
            serde_json::json!({
                "serverUrl": "",
                "deviceToken": null,
                "autoClipboardSync": true,
                "lastSyncAt": null,
                "lastChangeId": null
            })
        );
    }

    #[test]
    fn sync_settings_deserializes_legacy_shape_without_last_change_id() {
        let settings: SyncSettings = serde_json::from_value(serde_json::json!({
            "serverUrl": "https://quicktask.example.com",
            "deviceToken": "qt_old",
            "autoClipboardSync": true,
            "lastSyncAt": "2026-05-22T01:00:00.000Z"
        }))
        .unwrap();

        assert_eq!(settings.last_change_id, None);
    }

    #[test]
    fn sync_settings_patch_trims_and_accepts_http_urls() {
        let settings = apply_sync_settings_patch(
            default_sync_settings(),
            &serde_json::json!({
                "serverUrl": " https://quicktask.example.com ",
                "autoClipboardSync": false
            }),
        )
        .unwrap();

        assert_eq!(settings.server_url, "https://quicktask.example.com");
        assert!(!settings.auto_clipboard_sync);
    }

    #[test]
    fn sync_settings_patch_rejects_non_http_urls() {
        let error = apply_sync_settings_patch(
            default_sync_settings(),
            &serde_json::json!({
                "serverUrl": "ftp://quicktask.example.com"
            }),
        )
        .unwrap_err();

        assert_eq!(
            error,
            "serverUrl must be empty or start with http:// or https://"
        );
    }

    fn paired_sync_settings_for_test() -> SyncSettings {
        SyncSettings {
            server_url: "https://quicktask.example.com".to_string(),
            device_token: Some("qt_old".to_string()),
            auto_clipboard_sync: true,
            last_sync_at: Some("123".to_string()),
            last_change_id: Some(7),
        }
    }

    #[test]
    fn sync_settings_patch_clears_token_when_server_url_changes() {
        let settings = apply_sync_settings_patch(
            paired_sync_settings_for_test(),
            &serde_json::json!({
                "serverUrl": "https://new.quicktask.example.com"
            }),
        )
        .unwrap();

        assert_eq!(settings.server_url, "https://new.quicktask.example.com");
        assert_eq!(settings.device_token, None);
        assert_eq!(settings.last_sync_at, None);
        assert_eq!(settings.last_change_id, None);
    }

    #[test]
    fn sync_settings_patch_ignores_token_fields_when_server_url_changes() {
        let settings = apply_sync_settings_patch(
            paired_sync_settings_for_test(),
            &serde_json::json!({
                "serverUrl": "https://new.quicktask.example.com",
                "deviceToken": "qt_stale",
                "lastSyncAt": "456"
            }),
        )
        .unwrap();

        assert_eq!(settings.server_url, "https://new.quicktask.example.com");
        assert_eq!(settings.device_token, None);
        assert_eq!(settings.last_sync_at, None);
        assert_eq!(settings.last_change_id, None);
    }

    #[test]
    fn sync_settings_patch_keeps_token_when_server_url_is_unchanged() {
        let settings = apply_sync_settings_patch(
            paired_sync_settings_for_test(),
            &serde_json::json!({
                "serverUrl": " https://quicktask.example.com "
            }),
        )
        .unwrap();

        assert_eq!(settings.device_token, Some("qt_old".to_string()));
        assert_eq!(settings.last_sync_at, Some("123".to_string()));
        assert_eq!(settings.last_change_id, Some(7));
    }

    #[test]
    fn sync_changes_path_uses_only_numeric_change_id_cursor() {
        assert_eq!(sync_changes_path(None), "/sync/changes");
        assert_eq!(sync_changes_path(Some(42)), "/sync/changes?since=42");
    }

    #[test]
    fn max_change_id_reads_numeric_change_ids() {
        let response = serde_json::json!({
            "changes": [
                { "id": 2, "entityType": "copy_item" },
                { "id": 5, "entityType": "copy_item" }
            ]
        });

        assert_eq!(max_change_id(&response), Some(5));
    }

    #[test]
    fn merge_synced_copy_items_removes_remote_deletions() {
        let local = copy_item_for_test();
        let mut deleted_ids = HashSet::new();
        deleted_ids.insert(local.id.clone());

        let merged = merge_synced_copy_items(vec![local], Vec::new(), &deleted_ids);

        assert!(merged.is_empty());
    }

    #[test]
    fn remote_copy_item_parses_images_from_sync_service_shape() {
        let item: RemoteCopyItem = serde_json::from_value(serde_json::json!({
            "id": "copy-1",
            "title": "Image",
            "text": "",
            "order": 0,
            "images": [{
                "id": "remote-image-1",
                "copyItemId": "copy-1",
                "fileName": "photo.png",
                "mimeType": "image/png",
                "sizeBytes": 4,
                "sha256": "9f64a747e1b97f131fabb6b447296c9b6f0201e79fb3c5356e6c77e89b6a806a",
                "thumbnailPath": "thumbs/remote-image-1.webp",
                "createdAt": "2026-05-22T00:00:00.000Z"
            }]
        }))
        .unwrap();

        assert_eq!(item.images.len(), 1);
        assert_eq!(item.images[0].id, "remote-image-1");
        assert_eq!(
            item.images[0].sha256.as_deref(),
            Some("9f64a747e1b97f131fabb6b447296c9b6f0201e79fb3c5356e6c77e89b6a806a")
        );
    }

    #[test]
    fn remote_images_are_kept_when_local_has_no_cached_file() {
        let remote = RemoteCopyItem {
            id: "copy-1".to_string(),
            title: "Remote image".to_string(),
            text: String::new(),
            order: 0,
            images: vec![RemoteCopyImage {
                id: "remote-image-1".to_string(),
                copy_item_id: "copy-1".to_string(),
                file_name: "photo.png".to_string(),
                mime_type: "image/png".to_string(),
                size_bytes: 4,
                sha256: Some("hash".to_string()),
                thumbnail_path: Some("thumbs/remote-image-1.webp".to_string()),
                created_at: Some("2026-05-22T00:00:00.000Z".to_string()),
            }],
            created_at: Some("2026-05-22T00:00:00.000Z".to_string()),
            updated_at: Some("2026-05-22T00:00:00.000Z".to_string()),
            deleted_at: None,
        };

        let item = remote_to_copy_item(remote, None);

        assert_eq!(item.images.len(), 1);
        assert_eq!(item.images[0].id, "remote-image-1");
        assert_eq!(
            item.images[0].relative_path,
            "copy-assets/copy-1/remote-image-1.png"
        );
    }

    #[test]
    fn upload_candidate_skips_remote_image_with_matching_sha256() {
        let local_bytes = b"test";
        let remote = RemoteCopyImage {
            id: "remote-image-1".to_string(),
            copy_item_id: "copy-1".to_string(),
            file_name: "photo.png".to_string(),
            mime_type: "image/png".to_string(),
            size_bytes: local_bytes.len() as u64,
            sha256: Some(sha256_hex(local_bytes)),
            thumbnail_path: None,
            created_at: None,
        };
        let local = CopyImage {
            id: "local-image-1".to_string(),
            file_name: "photo.png".to_string(),
            mime_type: "image/png".to_string(),
            relative_path: "copy-assets/copy-1/local-image-1.png".to_string(),
            size_bytes: local_bytes.len() as u64,
            created_at: "now".to_string(),
        };

        assert!(!should_upload_copy_image(&local, local_bytes, &[remote]));
    }

    #[test]
    fn remote_metadata_match_does_not_require_reading_local_copy_image() {
        let remote = RemoteCopyImage {
            id: "remote-image-1".to_string(),
            copy_item_id: "copy-1".to_string(),
            file_name: "photo.png".to_string(),
            mime_type: "image/png".to_string(),
            size_bytes: 4,
            sha256: Some("hash".to_string()),
            thumbnail_path: None,
            created_at: None,
        };
        let local = CopyImage {
            id: "remote-image-1".to_string(),
            file_name: "photo.png".to_string(),
            mime_type: "image/png".to_string(),
            relative_path: "copy-assets/copy-1/remote-image-1.png".to_string(),
            size_bytes: 4,
            created_at: "now".to_string(),
        };

        assert!(!should_read_local_copy_image_for_upload(&local, &[remote]));
    }

    #[test]
    fn deleted_remote_copy_item_is_not_created_again() {
        let local = copy_item_for_test();
        let remote_ids = HashSet::new();
        let mut deleted_ids = HashSet::new();
        deleted_ids.insert(local.id.clone());

        assert!(!should_create_remote_copy_item(
            &local,
            &remote_ids,
            &deleted_ids
        ));
    }

    #[test]
    fn copy_item_order_push_requires_local_reorder_flag() {
        let mut second = copy_item_for_test();
        second.id = "copy-2".to_string();
        second.order = 1;
        let local_items = vec![copy_item_for_test(), second];
        let remote_items = vec![
            RemoteCopyItem {
                id: "copy-1".to_string(),
                title: "Quote <A>".to_string(),
                text: "Line 1\nLine 2 & note".to_string(),
                order: 0,
                images: Vec::new(),
                created_at: Some("now".to_string()),
                updated_at: Some("now".to_string()),
                deleted_at: None,
            },
            RemoteCopyItem {
                id: "copy-2".to_string(),
                title: "Second".to_string(),
                text: String::new(),
                order: 1,
                images: Vec::new(),
                created_at: Some("now".to_string()),
                updated_at: Some("now".to_string()),
                deleted_at: None,
            },
        ];

        assert!(!should_push_copy_item_order(
            false,
            &local_items,
            &remote_items
        ));
        assert!(should_push_copy_item_order(
            true,
            &local_items,
            &remote_items
        ));
    }

    #[test]
    fn local_reorder_does_not_push_stale_text_over_newer_remote_text() {
        let mut first = copy_item_for_test();
        first.updated_at = "2026-05-22T01:00:00.000Z".to_string();
        let mut second = copy_item_for_test();
        second.id = "copy-2".to_string();
        second.order = 1;
        second.updated_at = "2026-05-22T01:00:00.000Z".to_string();
        let mut local_items = vec![first, second];
        let remote_items = vec![
            RemoteCopyItem {
                id: "copy-1".to_string(),
                title: "Quote <A>".to_string(),
                text: "Remote newer text".to_string(),
                order: 0,
                images: Vec::new(),
                created_at: Some("2026-05-22T00:00:00.000Z".to_string()),
                updated_at: Some("2026-05-22T02:00:00.000Z".to_string()),
                deleted_at: None,
            },
            RemoteCopyItem {
                id: "copy-2".to_string(),
                title: "Second".to_string(),
                text: String::new(),
                order: 1,
                images: Vec::new(),
                created_at: Some("2026-05-22T00:00:00.000Z".to_string()),
                updated_at: Some("2026-05-22T02:00:00.000Z".to_string()),
                deleted_at: None,
            },
        ];

        apply_copy_item_order(
            &mut local_items,
            &["copy-2".to_string(), "copy-1".to_string()],
        );

        let local_first = local_items.iter().find(|item| item.id == "copy-1").unwrap();
        assert!(!should_push_local_copy_item(local_first, &remote_items[0]));
        assert!(should_push_copy_item_order(
            true,
            &local_items,
            &remote_items
        ));
    }

    #[test]
    fn sync_server_url_rejects_userinfo_query_and_fragment() {
        for server_url in [
            "ftp://quicktask.example.com",
            "https://user@quicktask.example.com",
            "https://user:pass@quicktask.example.com",
            "https://quicktask.example.com?x=1",
            "https://quicktask.example.com#sync",
        ] {
            assert!(
                validate_sync_server_url(server_url).is_err(),
                "{server_url}"
            );
        }
    }

    #[test]
    fn sync_endpoint_url_joins_valid_trailing_slash_server_url() {
        let settings = SyncSettings {
            server_url: "https://quicktask.example.com/".to_string(),
            device_token: None,
            auto_clipboard_sync: true,
            last_sync_at: None,
            last_change_id: None,
        };

        assert_eq!(
            sync_endpoint_url(&settings, "/devices").unwrap(),
            "https://quicktask.example.com/devices"
        );
    }

    #[test]
    fn pairing_code_request_body_uses_windows_identity() {
        assert_eq!(
            pairing_code_request_body(),
            serde_json::json!({
                "deviceName": "Windows QuickTask",
                "platform": "windows"
            })
        );
    }

    #[test]
    fn pairing_code_response_parses_code_and_expiry() {
        let response = parse_pairing_code_response(serde_json::json!({
            "code": "ABCD1234",
            "expiresAt": "2026-05-25T08:00:00.000Z"
        }))
        .unwrap();

        assert_eq!(response.code, "ABCD1234");
        assert_eq!(response.expires_at, "2026-05-25T08:00:00.000Z");
    }

    #[test]
    fn pairing_code_response_requires_non_empty_code() {
        let error = parse_pairing_code_response(serde_json::json!({
            "code": "",
            "expiresAt": "2026-05-25T08:00:00.000Z"
        }))
        .unwrap_err();

        assert_eq!(error, "sync server did not return a pairing code");
    }

    #[test]
    fn clipboard_text_upload_skips_trim_empty_text() {
        assert!(!should_upload_clipboard_text(" \r\n\t "));
        assert!(should_upload_clipboard_text(" text "));
    }

    #[test]
    fn startup_registry_value_data_quotes_exe_path() {
        let path = PathBuf::from(r"D:\Desktop Todo\app.exe");

        assert_eq!(startup_registry_value_name(), "Desktop Todo");
        assert_eq!(
            startup_registry_value_data(&path),
            r#""D:\Desktop Todo\app.exe""#
        );
    }

    #[test]
    fn startup_registry_args_target_current_user_run_key() {
        let args = startup_registry_args(&PathBuf::from(r"D:\Desktop Todo\app.exe"));

        assert_eq!(args[0], "add");
        assert_eq!(
            args[1],
            r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run"
        );
        assert!(args.contains(&"Desktop Todo".to_string()));
        assert!(args.contains(&r#""D:\Desktop Todo\app.exe""#.to_string()));
        assert!(args.contains(&"/f".to_string()));
    }

    #[test]
    fn window_snapshot_rejects_hidden_or_minimized_windows() {
        let current = WindowState {
            x: 1200,
            y: 80,
            width: 360,
            height: 640,
        };
        let next = WindowState {
            x: 1210,
            y: 90,
            width: 370,
            height: 650,
        };

        assert!(!should_save_window_snapshot(&current, &next, false, false));
        assert!(!should_save_window_snapshot(&current, &next, true, true));
    }

    #[test]
    fn window_snapshot_rejects_top_left_minimum_overwrite() {
        let current = WindowState {
            x: 1200,
            y: 80,
            width: 360,
            height: 640,
        };
        let next = WindowState {
            x: 0,
            y: 0,
            width: 260,
            height: 320,
        };

        assert!(!should_save_window_snapshot(&current, &next, true, false));
    }

    #[test]
    fn window_snapshot_rejects_minimized_sentinel_snapshot() {
        let current = WindowState {
            x: 1200,
            y: 80,
            width: 360,
            height: 640,
        };
        let next = WindowState {
            x: -32000,
            y: -32000,
            width: 160,
            height: 28,
        };

        assert!(!should_save_window_snapshot(&current, &next, true, false));
    }
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .setup(|app| {
            if let Err(error) = ensure_startup_registration() {
                eprintln!("Failed to register startup item: {}", error);
            }

            let menu = build_tray_menu(&app.handle())?;
            let _tray = TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Desktop Todo")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main_window(app),
                    "hide" => hide_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;

            if let Some(window) = app.get_webview_window("main") {
                let settings = load_settings(&app.handle()).unwrap_or_else(|_| default_settings());
                let window_state = clamp_window_state(&window, settings.window.clone());
                let _ = window.set_size(Size::Physical(PhysicalSize {
                    width: window_state.width,
                    height: window_state.height,
                }));
                let _ = window.set_position(Position::Physical(PhysicalPosition {
                    x: window_state.x,
                    y: window_state.y,
                }));
                let _ = apply_settings_to_window(&window, &settings);

                let app_handle = app.handle().clone();
                window.on_window_event(move |event| match event {
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        hide_main_window(&app_handle);
                    }
                    tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Moved(_) => {
                        if let Some(window) = app_handle.get_webview_window("main") {
                            let _ = save_window_snapshot(&app_handle, &window);
                        }
                    }
                    _ => {}
                });
            }

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_tasks,
            list_history_tasks,
            create_task,
            update_task,
            delete_task,
            clear_completed_tasks,
            reorder_tasks,
            list_copy_items,
            get_copy_item,
            create_copy_item,
            update_copy_item,
            delete_copy_item,
            reorder_copy_items,
            get_copy_payload,
            copy_image_files_to_clipboard,
            get_sync_settings,
            set_sync_settings,
            pair_device,
            create_pairing_code,
            list_sync_devices,
            unbind_sync_device,
            sync_now,
            sync_current_clipboard,
            get_settings,
            set_settings,
            request_close,
            quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| match event {
        tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit => {
            save_main_window_snapshot(app_handle);
        }
        _ => {}
    });
}
