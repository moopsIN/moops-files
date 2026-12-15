//! Optional glass background: the OS blurs whatever is behind the window.
//! macOS: under-window vibrancy. Windows 11: Mica. Linux: not supported.
//!
//! The blur is created once with the window (window.rs). The Glass setting only decides whether
//! the page background is solid (blur hidden) or see-through (blur visible), which is reliable;
//! adding and removing native effect views at runtime was not.

pub const SUPPORTED: bool = cfg!(any(target_os = "macos", windows));

#[cfg(any(target_os = "macos", windows))]
pub fn effects() -> tauri::utils::config::WindowEffectsConfig {
    use tauri::window::{Effect, EffectsBuilder};
    #[cfg(target_os = "macos")]
    let fx = EffectsBuilder::new()
        .effect(Effect::UnderWindowBackground)
        .state(tauri::window::EffectState::Active); // stay blurred when the window loses focus
    #[cfg(windows)]
    let fx = EffectsBuilder::new().effect(Effect::Mica);
    fx.build()
}
