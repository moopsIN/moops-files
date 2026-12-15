//! Main window setup. The top bar of our UI is the title bar on every OS:
//! - macOS: native traffic lights overlaid on our toolbar.
//! - Windows / Linux: no system frame; the UI draws minimise / maximise / close.

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::{App, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const MAIN_LABEL: &str = "main";
pub const DEFAULT_SIZE: (f64, f64) = (1280.0, 820.0);
pub const MIN_SIZE: (f64, f64) = (640.0, 480.0);
/// Where the macOS traffic lights sit, in logical px from the window's top-left.
/// Matches the toolbar's left slot in `src/styles/app.css` (.titlebar .lights).
#[cfg(target_os = "macos")]
pub const TRAFFIC_LIGHTS: (f64, f64) = (16.0, 32.0); // measured: centres the 14 px buttons on the 60 px toolbar

pub fn create_main(app: &App) -> tauri::Result<()> {
    build(app.handle(), MAIN_LABEL, "index.html".into(), None)
}

static NEXT_WINDOW: AtomicU32 = AtomicU32::new(2);

/// Another Files by Moops window (⌘N / Ctrl+N), opening `path` if given, cascaded from the focused one.
pub fn new_window(app: &AppHandle, path: Option<String>) -> tauri::Result<()> {
    let label = format!("files-{}", NEXT_WINDOW.fetch_add(1, Ordering::Relaxed));
    // `w=1` marks a second window: it doesn't restore or save the main window's tabs.
    let url = match path {
        Some(p) => format!("index.html?w=1&path={}", url_encode(&p)),
        None => "index.html?w=1".into(),
    };
    let near = app
        .webview_windows()
        .into_values()
        .find(|w| w.is_focused().unwrap_or(false))
        .and_then(|w| {
            let scale = w.scale_factor().ok()?;
            w.outer_position().ok().map(|p| p.to_logical::<f64>(scale))
        });
    build(app, &label, url, near.map(|p| (p.x + 32.0, p.y + 32.0)))
}

/// Percent-encode a path for the window URL's query string.
pub fn url_encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn build(app: &AppHandle, label: &str, url: String, at: Option<(f64, f64)>) -> tauri::Result<()> {
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
        .title(crate::APP_NAME)
        .inner_size(DEFAULT_SIZE.0, DEFAULT_SIZE.1)
        .min_inner_size(MIN_SIZE.0, MIN_SIZE.1);
    let builder = match at {
        Some((x, y)) => builder.position(x, y),
        None => builder.center(),
    };

    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(
            TRAFFIC_LIGHTS.0,
            TRAFFIC_LIGHTS.1,
        ));

    #[cfg(not(target_os = "macos"))]
    let builder = builder.decorations(false).shadow(true);

    builder.build()?;
    Ok(())
}

/// Where macOS actually drew the traffic lights: (top, height) in logical px from the window's
/// top edge. Used with MOOPS_TIMING to tune TRAFFIC_LIGHTS against the 60 px toolbar.
#[cfg(target_os = "macos")]
pub fn traffic_light_metrics(window: &tauri::WebviewWindow) -> Option<(f64, f64)> {
    use objc2_app_kit::{NSWindow, NSWindowButton};
    let ptr = window.ns_window().ok()? as *mut NSWindow;
    // SAFETY: Tauri hands us the live NSWindow; we only read frames on the main thread.
    let ns_window = unsafe { ptr.as_ref()? };
    let close = ns_window.standardWindowButton(NSWindowButton::CloseButton)?;
    let in_window = close.convertRect_toView(close.bounds(), None);
    let content_h = ns_window
        .contentLayoutRect()
        .size
        .height
        .max(ns_window.frame().size.height);
    let top = content_h - (in_window.origin.y + in_window.size.height);
    Some((top, in_window.size.height))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn min_size_fits_inside_default_size() {
        assert!(MIN_SIZE.0 <= DEFAULT_SIZE.0 && MIN_SIZE.1 <= DEFAULT_SIZE.1);
    }

    #[test]
    fn min_size_matches_design() {
        // docs/design.md: minimum window 640 x 480
        assert_eq!(MIN_SIZE, (640.0, 480.0));
    }
}
