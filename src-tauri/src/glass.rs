//! Optional glass background: the OS blurs whatever is behind the window.
//! macOS: under-window vibrancy. Windows 11: Mica (Acrylic as a fallback). Linux: not supported.

use crate::error::{AppError, AppResult, ErrorKind};
use tauri::WebviewWindow;

pub const SUPPORTED: bool = cfg!(any(target_os = "macos", windows));

pub fn set(window: &WebviewWindow, on: bool) -> AppResult<()> {
    let fail = |e: tauri::Error| {
        AppError::new(
            ErrorKind::Io,
            format!("Couldn’t change the window background: {e}"),
        )
    };
    if !on {
        return if SUPPORTED {
            window.set_effects(None).map_err(fail)
        } else {
            Ok(())
        };
    }
    #[cfg(target_os = "macos")]
    {
        use tauri::window::{Effect, EffectState, EffectsBuilder};
        let fx = EffectsBuilder::new()
            .effect(Effect::UnderWindowBackground)
            .state(EffectState::Active)
            .build();
        window.set_effects(fx).map_err(fail)
    }
    #[cfg(windows)]
    {
        use tauri::window::{Effect, EffectsBuilder};
        window
            .set_effects(EffectsBuilder::new().effect(Effect::Mica).build())
            .or_else(|_| window.set_effects(EffectsBuilder::new().effect(Effect::Acrylic).build()))
            .map_err(fail)
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    {
        let _ = window;
        Err(AppError::new(
            ErrorKind::Unsupported,
            "Glass backgrounds aren’t available on Linux",
        ))
    }
}
