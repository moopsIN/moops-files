//! Which modifier keys are held right now. Drops use them like Finder/Explorer:
//! ⌥ (macOS) / Ctrl (Windows) forces a copy, ⌘ (macOS) / Shift (Windows) forces a move.
//! The webview gets no key events during an OS drag, so we ask the OS directly.
//! Linux has no portable way without X11/Wayland specifics: all false (the drive rule decides).

use serde::Serialize;

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Modifiers {
    pub alt: bool,
    pub ctrl: bool,
    pub meta: bool,
    pub shift: bool,
}

#[cfg(target_os = "macos")]
pub fn now() -> Modifiers {
    use objc2_app_kit::{NSEvent, NSEventModifierFlags as F};
    let f = NSEvent::modifierFlags_class();
    Modifiers {
        alt: f.contains(F::Option),
        ctrl: f.contains(F::Control),
        meta: f.contains(F::Command),
        shift: f.contains(F::Shift),
    }
}

#[cfg(windows)]
pub fn now() -> Modifiers {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    // SAFETY: GetAsyncKeyState only reads the global key state.
    let down = |vk: u16| unsafe { GetAsyncKeyState(vk as i32) } < 0;
    Modifiers {
        alt: down(VK_MENU.0),
        ctrl: down(VK_CONTROL.0),
        meta: down(VK_LWIN.0) || down(VK_RWIN.0),
        shift: down(VK_SHIFT.0),
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
pub fn now() -> Modifiers {
    Modifiers::default()
}
