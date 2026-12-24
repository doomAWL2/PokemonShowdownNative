//! Pokémon Showdown! native shell.
//!
//! The client itself is the official open-source Showdown web client (AGPL-3.0),
//! bundled with this app. Rust handles the window, the native menu, the saved
//! theme choice, the login proxy (so login works outside the website origin)
//! and links that should open outside the app.

use cookie_store::CookieStore;
use reqwest::Client;
use reqwest_cookie_store::CookieStoreMutex;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{BufReader, BufWriter, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const MAIN_WINDOW: &str = "main";
const SETTINGS_FILE: &str = "settings.json";
const COOKIES_FILE: &str = "login-cookies.json";
/// Info about the release installed by the last update. The updated app reads
/// it once on start and shows the change log.
const PENDING_UPDATE_FILE: &str = "pending-update.json";
/// Marker file: if it sits next to the exe, the app runs in portable mode and
/// keeps its settings beside the exe instead of in %APPDATA%.
const PORTABLE_MARKER: &str = "portable";

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Dark,
    Light,
}

impl Default for Theme {
    fn default() -> Self {
        Theme::Dark
    }
}

impl Theme {
    fn as_str(self) -> &'static str {
        match self {
            Theme::Dark => "dark",
            Theme::Light => "light",
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub theme: Theme,
    pub auto_check_updates: bool,
    pub dismissed_version: Option<String>,
    pub hover_stats: bool,
    pub reduce_motion: bool,
    pub compact_chat: bool,
    pub ui_zoom: u32,
    pub start_fullscreen: bool,
    pub hide_userlist: bool,
    pub showdex_enabled: bool,
    pub showdex_button: bool,
    pub showdex_open_at_start: bool,
    pub showdex_battle_calc: bool,
    pub three_d_sprites: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: Theme::Dark,
            auto_check_updates: true,
            dismissed_version: None,
            hover_stats: true,
            reduce_motion: false,
            compact_chat: false,
            ui_zoom: 100,
            start_fullscreen: false,
            hide_userlist: false,
            showdex_enabled: true,
            showdex_button: true,
            showdex_open_at_start: false,
            showdex_battle_calc: true,
            three_d_sprites: true,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseAsset {
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub size: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfo {
    pub tag: String,
    pub name: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub published_at: String,
    #[serde(default)]
    pub html_url: String,
    #[serde(default)]
    pub prerelease: bool,
    #[serde(default)]
    pub draft: bool,
    #[serde(default)]
    pub assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct RawAsset {
    name: String,
    #[serde(default)]
    size: u64,
    browser_download_url: String,
}

#[derive(Deserialize)]
struct RawRelease {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    published_at: Option<String>,
    html_url: String,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    assets: Vec<RawAsset>,
}

impl RawRelease {
    fn into_info(self) -> ReleaseInfo {
        ReleaseInfo {
            name: self.name.unwrap_or_else(|| self.tag_name.clone()),
            tag: self.tag_name,
            body: self.body.unwrap_or_default(),
            published_at: self.published_at.unwrap_or_default(),
            html_url: self.html_url,
            prerelease: self.prerelease,
            draft: self.draft,
            assets: self
                .assets
                .into_iter()
                .map(|a| ReleaseAsset {
                    name: a.name,
                    url: a.browser_download_url,
                    size: a.size,
                })
                .collect(),
        }
    }
}

/// Persistent HTTP client for the Showdown login server.
///
/// The website keeps its login session in cookies on the play.pokemonshowdown.com
/// origin. The native app is served from the Tauri origin instead, so login
/// requests go through Rust and the cookies are stored in a small file next to
/// the app settings.
struct LoginProxyState {
    client: Client,
    cookie_store: Arc<CookieStoreMutex>,
    cookie_store_path: PathBuf,
}

impl LoginProxyState {
    fn new(app: &AppHandle) -> Result<Self, String> {
        let dir = config_dir(app);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let cookie_store_path = dir.join(COOKIES_FILE);

        let cookie_store = if cookie_store_path.exists() {
            let file = File::open(&cookie_store_path).map_err(|e| e.to_string())?;
            cookie_store::serde::json::load(BufReader::new(file)).unwrap_or_default()
        } else {
            CookieStore::default()
        };
        let cookie_store = Arc::new(CookieStoreMutex::new(cookie_store));

        let client = Client::builder()
            .user_agent(format!(
                "PokemonShowdownNative/{}",
                env!("CARGO_PKG_VERSION")
            ))
            .cookie_provider(cookie_store.clone())
            .build()
            .map_err(|e| e.to_string())?;

        Ok(Self {
            client,
            cookie_store,
            cookie_store_path,
        })
    }

    fn persist_cookies(&self) -> Result<(), String> {
        let file = File::create(&self.cookie_store_path).map_err(|e| e.to_string())?;
        let mut writer = BufWriter::new(file);
        let store = self.cookie_store.lock().map_err(|e| e.to_string())?;
        cookie_store::serde::json::save(&store, &mut writer).map_err(|e| e.to_string())
    }
}

fn portable_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.to_path_buf();
    dir.join(PORTABLE_MARKER).exists().then_some(dir)
}

fn config_dir(app: &AppHandle) -> PathBuf {
    portable_dir()
        .or_else(|| app.path().app_config_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."))
}

fn settings_path(app: &AppHandle) -> PathBuf {
    config_dir(app).join(SETTINGS_FILE)
}

pub fn load_settings(app: &AppHandle) -> Settings {
    fs::read_to_string(settings_path(app))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

/// Script that runs before the page loads. The page bootstrap (added by
/// scripts/prepare-dist.mjs) reads the saved theme from here, keeps the
/// client's theme preference in step with it, and uses the login proxy.
fn init_script(settings: &Settings) -> String {
    let payload = serde_json::json!({
        "native": true,
        "theme": settings.theme.as_str(),
        "portable": portable_dir().is_some(),
        "platform": std::env::consts::OS,
        "version": env!("CARGO_PKG_VERSION"),
        "settings": settings,
    });
    format!("window.__PSNATIVE__ = {payload};")
}

/// Hosts the client may load in-app. Anything else opens in the default browser.
fn is_in_app_host(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "data" | "blob" => true,
        "http" | "https" => matches!(
            url.host_str(),
            Some(host)
                if host == "tauri.localhost"
                    || host == "localhost"
                    || host.ends_with("pokemonshowdown.com")
                    || host.ends_with("psim.us")
                    || host.ends_with("smogon.com")
        ),
        _ => false,
    }
}

fn apply_theme(app: &AppHandle, theme: Theme) -> Result<(), String> {
    let mut settings = load_settings(app);
    settings.theme = theme;
    save_settings(app, &settings)?;

    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        // The client keeps its own theme preference and applies it to the page.
        let script = format!(
            "if (window.PS && PS.prefs && PS.prefs.theme !== '{t}') PS.prefs.set('theme', '{t}');",
            t = theme.as_str()
        );
        window.eval(&script).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn open_external(app: &AppHandle, url: &str) {
    let _ = app.opener().open_url(url, None::<&str>);
}

#[tauri::command]
fn get_theme(app: AppHandle) -> String {
    load_settings(&app).theme.as_str().to_string()
}

#[tauri::command]
fn get_native_settings(app: AppHandle) -> Settings {
    load_settings(&app)
}

#[tauri::command]
fn save_native_settings(app: AppHandle, settings: Settings) -> Result<Settings, String> {
    let mut next = settings;
    next.ui_zoom = next.ui_zoom.clamp(70, 160);
    save_settings(&app, &next)?;
    Ok(next)
}

const RELEASES_API: &str =
    "https://api.github.com/repos/doomAWL2/PokemonShowdownNative/releases?per_page=30";

async fn fetch_releases(client: &Client) -> Result<Vec<ReleaseInfo>, String> {
    let response = client
        .get(RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("Could not reach GitHub: {e}"))?;
    let status = response.status();
    if status.as_u16() == 403 || status.as_u16() == 429 {
        return Err("GitHub rate limit reached. Try again in a few minutes.".into());
    }
    if !status.is_success() {
        return Err(format!("GitHub returned {status}"));
    }
    let raw: Vec<RawRelease> = response
        .json()
        .await
        .map_err(|e| format!("Could not read the release list: {e}"))?;
    Ok(raw.into_iter().map(RawRelease::into_info).collect())
}

#[tauri::command]
async fn check_updates(state: State<'_, LoginProxyState>) -> Result<Vec<ReleaseInfo>, String> {
    fetch_releases(&state.client).await
}

/// Info about the release installed by an in-app update. Saved just before the
/// app closes. The updated app reads it once on start and shows the change log.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct PendingUpdate {
    pub tag: String,
    pub version: String,
    pub from_version: String,
    pub name: String,
    pub body: String,
    pub published_at: String,
}

/// Progress of the in-app update, read by the UI while it downloads.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    /// "idle", "downloading", "installing" or "error"
    pub phase: String,
    pub tag: String,
    pub downloaded: u64,
    pub total: u64,
    pub message: String,
}

impl Default for UpdateProgress {
    fn default() -> Self {
        Self {
            phase: "idle".into(),
            tag: String::new(),
            downloaded: 0,
            total: 0,
            message: String::new(),
        }
    }
}

struct UpdateState(Mutex<UpdateProgress>);

#[tauri::command]
fn update_status(state: State<'_, UpdateState>) -> UpdateProgress {
    state
        .0
        .lock()
        .map(|progress| progress.clone())
        .unwrap_or_default()
}

/// Returns the change log of the release that the last update installed, if
/// any. The file is deleted after it is read.
#[tauri::command]
fn pending_update(app: AppHandle) -> Option<PendingUpdate> {
    let path = config_dir(&app).join(PENDING_UPDATE_FILE);
    let raw = fs::read_to_string(&path).ok()?;
    let _ = fs::remove_file(&path);
    serde_json::from_str(&raw).ok()
}

/// Downloads the Windows installer of a chosen release while reporting
/// progress through `update_status`, then starts the silent installer and
/// closes the app. The installer starts the updated app again when it is done.
#[tauri::command]
async fn install_release(
    app: AppHandle,
    tag: String,
    state: State<'_, LoginProxyState>,
    update_state: State<'_, UpdateState>,
) -> Result<String, String> {
    if tag.is_empty()
        || !tag
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Err(format!("invalid release tag: {tag}"));
    }
    {
        let mut progress = update_state.0.lock().map_err(|e| e.to_string())?;
        if progress.phase == "downloading" || progress.phase == "installing" {
            return Err("An update is already in progress.".into());
        }
        *progress = UpdateProgress {
            phase: "downloading".into(),
            tag: tag.clone(),
            ..Default::default()
        };
    }
    let result = download_and_start_installer(&app, &tag, &state.client, &update_state).await;
    if let Err(err) = &result {
        if let Ok(mut progress) = update_state.0.lock() {
            progress.phase = "error".into();
            progress.message = err.clone();
        }
    }
    result
}

async fn download_and_start_installer(
    app: &AppHandle,
    tag: &str,
    client: &Client,
    update_state: &UpdateState,
) -> Result<String, String> {
    let url =
        format!("https://api.github.com/repos/doomAWL2/PokemonShowdownNative/releases/tags/{tag}");
    let response = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("Could not reach GitHub: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Release {tag} was not found on GitHub."));
    }
    let release: RawRelease = response
        .json()
        .await
        .map_err(|e| format!("Could not read the release: {e}"))?;
    let asset = release
        .assets
        .iter()
        .find(|a| a.name == "PokemonShowdown-Setup-x64.exe")
        .or_else(|| {
            release
                .assets
                .iter()
                .find(|a| a.name.to_ascii_lowercase().ends_with(".exe"))
        })
        .ok_or_else(|| format!("Release {tag} has no Windows installer."))?;

    let mut download = client
        .get(&asset.browser_download_url)
        .send()
        .await
        .map_err(|e| format!("Could not download the installer: {e}"))?;
    if !download.status().is_success() {
        return Err(format!(
            "Could not download the installer (HTTP {}).",
            download.status()
        ));
    }
    let total = if asset.size > 0 {
        asset.size
    } else {
        download.content_length().unwrap_or(0)
    };
    if let Ok(mut progress) = update_state.0.lock() {
        progress.total = total;
        progress.downloaded = 0;
    }

    let path = std::env::temp_dir().join(format!("PokemonShowdownNative-{tag}-Setup.exe"));
    let mut file =
        File::create(&path).map_err(|e| format!("Could not write the installer: {e}"))?;
    let mut downloaded: u64 = 0;
    loop {
        let chunk = download
            .chunk()
            .await
            .map_err(|e| format!("Could not download the installer: {e}"))?;
        let Some(bytes) = chunk else { break };
        file.write_all(&bytes)
            .map_err(|e| format!("Could not save the installer: {e}"))?;
        downloaded += bytes.len() as u64;
        if let Ok(mut progress) = update_state.0.lock() {
            progress.downloaded = downloaded;
        }
    }
    drop(file);

    // Save the release info so the updated app can show the change log on start.
    let pending = PendingUpdate {
        tag: release.tag_name.clone(),
        version: release
            .tag_name
            .trim_start_matches(|c| c == 'v' || c == 'V')
            .to_string(),
        from_version: env!("CARGO_PKG_VERSION").to_string(),
        name: release
            .name
            .clone()
            .unwrap_or_else(|| release.tag_name.clone()),
        body: release.body.clone().unwrap_or_default(),
        published_at: release.published_at.clone().unwrap_or_default(),
    };
    let dir = config_dir(app);
    fs::create_dir_all(&dir).map_err(|e| format!("Could not save the update note: {e}"))?;
    let pending_path = dir.join(PENDING_UPDATE_FILE);
    let json = serde_json::to_string_pretty(&pending).map_err(|e| e.to_string())?;
    fs::write(&pending_path, json).map_err(|e| format!("Could not save the update note: {e}"))?;

    if let Ok(mut progress) = update_state.0.lock() {
        progress.phase = "installing".into();
        progress.downloaded = downloaded;
        if progress.total == 0 {
            progress.total = downloaded;
        }
        progress.message = format!("Installing {tag}. The app will close and reopen.");
    }

    #[cfg(target_os = "windows")]
    {
        if let Err(err) = start_installer(&path) {
            // The install did not start, so do not show its change log later.
            let _ = fs::remove_file(&pending_path);
            return Err(err);
        }
        let handle = app.clone();
        std::thread::spawn(move || {
            // Give the UI a moment to show the installing state, then close so
            // the installer can replace the running files.
            std::thread::sleep(std::time::Duration::from_millis(1200));
            handle.exit(0);
        });
        Ok(format!("Installing {tag}. The app will close and reopen."))
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Ok(format!("Installer saved to {}", path.display()))
    }
}

/// Starts the downloaded Windows installer in silent mode. `/S` runs it with no
/// windows, `/NS` leaves the existing shortcuts alone and `/R` starts the
/// updated app again when the install finishes.
///
/// The installer needs admin rights, so a direct start from a non-elevated app
/// fails with OS error 740 (ERROR_ELEVATION_REQUIRED). In that case the
/// installer is started through PowerShell `Start-Process -Verb RunAs`, which
/// shows the UAC prompt.
#[cfg(target_os = "windows")]
fn start_installer(path: &std::path::Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const ERROR_ELEVATION_REQUIRED: i32 = 740;
    const INSTALLER_ARGS: [&str; 3] = ["/S", "/NS", "/R"];

    match std::process::Command::new(path)
        .args(INSTALLER_ARGS)
        .spawn()
    {
        Ok(_) => return Ok(()),
        Err(e) if e.raw_os_error() == Some(ERROR_ELEVATION_REQUIRED) => {}
        Err(e) => return Err(format!("Could not start the installer: {e}")),
    }

    let quoted = path.to_string_lossy().replace('\'', "''");
    let script = format!(
        "$ErrorActionPreference = 'Stop'; try {{ Start-Process -FilePath '{quoted}' -ArgumentList '/S','/NS','/R' -Verb RunAs -ErrorAction Stop }} catch {{ Write-Output $_.Exception.Message; exit 1 }}"
    );
    let output = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Could not start the installer: {e}"))?;
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let reason = if !stderr.is_empty() {
        stderr
    } else if !stdout.is_empty() {
        stdout
    } else {
        "the UAC prompt was closed or refused".to_string()
    };
    Err(format!("Could not start the installer: {reason}"))
}

/// Fetches a Pokédex page from Pokémon Database or the Showdown dex. The web
/// client cannot call these hosts directly (CORS), so the shell fetches the
/// page and the Pokédex overlay parses the HTML.
#[tauri::command]
async fn pokedex_fetch(url: String, state: State<'_, LoginProxyState>) -> Result<String, String> {
    if !url.starts_with("https://pokemondb.net/pokedex/")
        && !url.starts_with("https://dex.pokemonshowdown.com/")
    {
        return Err("URL is not allowed".into());
    }
    let response = state
        .client
        .get(&url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
        )
        .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("Could not reach the Pokédex source: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("Pokédex source returned {status}"));
    }
    response.text().await.map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle) -> Result<bool, String> {
    let window = app
        .get_webview_window(MAIN_WINDOW)
        .ok_or_else(|| "main window not found".to_string())?;
    let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/doomAWL2/PokemonShowdownNative")
        && !url.starts_with("https://github.com/doshidak/showdex")
        && !url.starts_with("https://pokemonshowdown.com")
    {
        return Err("URL is not allowed".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_theme(app: AppHandle, theme: String) -> Result<(), String> {
    let theme = match theme.as_str() {
        "dark" => Theme::Dark,
        "light" => Theme::Light,
        other => return Err(format!("unknown theme: {other}")),
    };
    apply_theme(&app, theme)
}

/// Forwards a login server query to play.pokemonshowdown.com with persistent
/// cookies. The web client normally does this through a hidden iframe on the
/// website origin; that iframe cannot work from the app origin.
#[tauri::command]
async fn login_query(
    server_id: String,
    data: HashMap<String, String>,
    state: State<'_, LoginProxyState>,
) -> Result<String, String> {
    if server_id.is_empty()
        || !server_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(format!("invalid server id: {server_id}"));
    }
    let url = format!("https://play.pokemonshowdown.com/~~{server_id}/action.php");
    // The login server rejects requests without a same-origin Origin/Referer
    // ("Login requires a same-origin request"). Rust is not a browser, so we
    // send the headers the website would send.
    let response = state
        .client
        .post(&url)
        .header("Origin", "https://play.pokemonshowdown.com")
        .header("Referer", "https://play.pokemonshowdown.com/")
        .header("Sec-Fetch-Site", "same-origin")
        .form(&data)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    if status.is_server_error() {
        return Err(format!("login server returned {status}"));
    }
    let text = response.text().await.map_err(|e| e.to_string())?;
    let _ = state.persist_cookies();
    Ok(text)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_theme,
            set_theme,
            login_query,
            get_native_settings,
            save_native_settings,
            check_updates,
            install_release,
            update_status,
            pending_update,
            open_url,
            pokedex_fetch,
            toggle_fullscreen
        ])
        .setup(|app| {
            let login_state =
                LoginProxyState::new(app.handle()).map_err(|e| std::io::Error::other(e))?;
            app.manage(login_state);
            app.manage(UpdateState(Mutex::new(UpdateProgress::default())));

            let settings = load_settings(app.handle());
            let handle = app.handle().clone();

            let url = WebviewUrl::App("index.html".into());
            let window = WebviewWindowBuilder::new(app, MAIN_WINDOW, url)
                .title("Pokémon Showdown!")
                .inner_size(1400.0, 900.0)
                .min_inner_size(960.0, 600.0)
                .initialization_script(&init_script(&settings))
                .on_navigation(move |url| {
                    if is_in_app_host(url) {
                        true
                    } else {
                        open_external(&handle, url.as_str());
                        false
                    }
                })
                .build()?;

            if settings.start_fullscreen {
                let _ = window.set_fullscreen(true);
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Pokémon Showdown! native");
}
