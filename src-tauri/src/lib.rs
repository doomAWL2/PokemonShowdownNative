//! Pokémon Showdown! native shell.
//!
//! The client itself is the official open-source Showdown web client (AGPL-3.0),
//! bundled with this app. Rust handles the window, the native menu, the saved
//! theme choice and links that should open outside the app.

use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, Wry,
};
use tauri_plugin_opener::OpenerExt;

const MAIN_WINDOW: &str = "main";
const SETTINGS_FILE: &str = "settings.json";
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

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Settings {
    pub theme: Theme,
}

/// Menu handles that need to be updated when the theme changes.
struct ThemeMenu {
    dark: CheckMenuItem<Wry>,
    light: CheckMenuItem<Wry>,
}

fn portable_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.to_path_buf();
    dir.join(PORTABLE_MARKER).exists().then_some(dir)
}

fn settings_path(app: &AppHandle) -> PathBuf {
    let dir = portable_dir()
        .or_else(|| app.path().app_config_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."));
    dir.join(SETTINGS_FILE)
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
/// scripts/prepare-dist.mjs) reads the saved theme from here and keeps the
/// client's theme preference in step with it.
fn init_script(settings: &Settings) -> String {
    let payload = serde_json::json!({
        "theme": settings.theme.as_str(),
        "portable": portable_dir().is_some(),
        "platform": std::env::consts::OS,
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
    let settings = Settings { theme };
    save_settings(app, &settings)?;

    if let Some(menu) = app.try_state::<ThemeMenu>() {
        let _ = menu.dark.set_checked(theme == Theme::Dark);
        let _ = menu.light.set_checked(theme == Theme::Light);
    }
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

/// Runs a snippet of JavaScript in the client, such as opening a room.
fn client_eval(app: &AppHandle, script: &str) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.eval(script);
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let settings = load_settings(app);

    let dark = CheckMenuItem::with_id(
        app,
        "theme-dark",
        "Dark mode",
        true,
        settings.theme == Theme::Dark,
        None::<&str>,
    )?;
    let light = CheckMenuItem::with_id(
        app,
        "theme-light",
        "Light mode",
        true,
        settings.theme == Theme::Light,
        None::<&str>,
    )?;
    app.manage(ThemeMenu {
        dark: dark.clone(),
        light: light.clone(),
    });

    let view = SubmenuBuilder::new(app, "View")
        .item(&dark)
        .item(&light)
        .separator()
        .item(&MenuItemBuilder::with_id("zoom-in", "Zoom in").accelerator("CmdOrCtrl+=").build(app)?)
        .item(&MenuItemBuilder::with_id("zoom-out", "Zoom out").accelerator("CmdOrCtrl+-").build(app)?)
        .item(&MenuItemBuilder::with_id("zoom-reset", "Actual size").accelerator("CmdOrCtrl+0").build(app)?)
        .separator()
        .fullscreen()
        .build()?;

    let go = SubmenuBuilder::new(app, "Go")
        .item(&MenuItemBuilder::with_id("go-teambuilder", "Teambuilder & Pokédex").accelerator("CmdOrCtrl+T").build(app)?)
        .item(&MenuItemBuilder::with_id("go-ladder", "Ladder").build(app)?)
        .item(&MenuItemBuilder::with_id("go-volume", "Music & sound").accelerator("CmdOrCtrl+,").build(app)?)
        .separator()
        .item(&MenuItemBuilder::with_id("go-home", "Main menu").build(app)?)
        .build()?;

    let file = SubmenuBuilder::new(app, "File")
        .item(&MenuItemBuilder::with_id("reload", "Reload").accelerator("CmdOrCtrl+R").build(app)?)
        .separator()
        .quit()
        .build()?;

    let help = SubmenuBuilder::new(app, "Help")
        .item(&MenuItemBuilder::with_id("help-source", "Source code (AGPL-3.0)").build(app)?)
        .item(&MenuItemBuilder::with_id("help-showdown", "Pokémon Showdown website").build(app)?)
        .build()?;

    MenuBuilder::new(app)
        .items(&[&file, &view, &go, &help])
        .build()
}

fn open_external(app: &AppHandle, url: &str) {
    let _ = app.opener().open_url(url, None::<&str>);
}

#[tauri::command]
fn get_theme(app: AppHandle) -> String {
    load_settings(&app).theme.as_str().to_string()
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

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![get_theme, set_theme])
        .menu(build_menu)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref().to_string();
            match id.as_str() {
                "theme-dark" => {
                    let _ = apply_theme(app, Theme::Dark);
                }
                "theme-light" => {
                    let _ = apply_theme(app, Theme::Light);
                }
                "zoom-in" | "zoom-out" | "zoom-reset" => {
                    // Zoom is applied in the page; each step is 10%.
                    let script = match id.as_str() {
                        "zoom-in" => "document.body.style.zoom = String((parseFloat(document.body.style.zoom || 1) + 0.1).toFixed(2));",
                        "zoom-out" => "document.body.style.zoom = String(Math.max(0.5, parseFloat(document.body.style.zoom || 1) - 0.1).toFixed(2));",
                        _ => "document.body.style.zoom = '1';",
                    };
                    client_eval(app, script);
                }
                "reload" => {
                    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
                        let _ = window.eval("location.reload();");
                    }
                }
                "go-teambuilder" => client_eval(app, "PS.join('teambuilder');"),
                "go-ladder" => client_eval(app, "PS.join('ladder');"),
                "go-volume" => client_eval(app, "PS.join('volume');"),
                "go-home" => client_eval(app, "PS.join('');"),
                "help-source" => open_external(app, "https://github.com/doomAWL2/PokemonShowdownNative"),
                "help-showdown" => open_external(app, "https://pokemonshowdown.com"),
                _ => {}
            }
        })
        .setup(|app| {
            let settings = load_settings(app.handle());
            let handle = app.handle().clone();

            let url = WebviewUrl::App("index.html".into());
            WebviewWindowBuilder::new(app, MAIN_WINDOW, url)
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

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Pokémon Showdown! native");
}
