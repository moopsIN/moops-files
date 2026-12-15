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
pub const TRAFFIC_LIGHTS: (f64, f64) = (16.0, 24.0);

pub fn create_main(app: &App) -> tauri::Result<()> {
    let builder = WebviewWindowBuilder::new(app, MAIN_LABEL, WebviewUrl::App("index.html".into()))
        .title("MoopsFiles")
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

    // Transparent, with the OS blur already behind the page. The page paints a solid background
    // over it unless the Glass background setting is on (see glass.rs and app.css), so toggling
    // never adds or removes native views at runtime.
    #[cfg(any(target_os = "macos", windows))]
    let builder = builder.transparent(true).effects(crate::glass::effects());

    builder.build()?;
    Ok(())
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
