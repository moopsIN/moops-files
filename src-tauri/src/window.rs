//! Main window setup. The top bar of our UI is the title bar on every OS:
//! - macOS: native traffic lights overlaid on our toolbar.
//! - Windows / Linux: no system frame; the UI draws minimise / maximise / close.

use tauri::{App, WebviewUrl, WebviewWindowBuilder};

pub const MAIN_LABEL: &str = "main";
pub const DEFAULT_SIZE: (f64, f64) = (1280.0, 820.0);
pub const MIN_SIZE: (f64, f64) = (640.0, 480.0);
/// Where the macOS traffic lights sit, in logical px from the window's top-left.
/// Matches the toolbar's left slot in `src/styles/app.css` (.titlebar .lights).
#[cfg(target_os = "macos")]
pub const TRAFFIC_LIGHTS: (f64, f64) = (16.0, 32.0); // measured: centres the 14 px buttons on the 60 px toolbar

pub fn create_main(app: &App) -> tauri::Result<()> {
    let builder = WebviewWindowBuilder::new(app, MAIN_LABEL, WebviewUrl::App("index.html".into()))
        .title(crate::APP_NAME)
        .inner_size(DEFAULT_SIZE.0, DEFAULT_SIZE.1)
        .min_inner_size(MIN_SIZE.0, MIN_SIZE.1)
        .center();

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
