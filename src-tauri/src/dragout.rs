//! Drag files out of Files by Moops as a real OS drag (Phase 9), so they can be dropped on
//! Finder, Explorer, Linux file managers, the desktop, other apps, or another Files by Moops
//! window. Drops *into* a window arrive through Tauri's drag-drop events instead.
//!
//! macOS and Linux are adapted from CrabNebula's `drag` crate (Copyright 2023 CrabNebula Ltd.,
//! MIT OR Apache-2.0), trimmed to files and moved to the GTK version Tauri uses. Windows uses the
//! shell's own data object and drag loop (`SHDoDragDrop`), which also draws Explorer's drag image.
//! Must be called on the main thread while the mouse button is held.

use std::path::PathBuf;

#[cfg(target_os = "macos")]
pub use mac::start;

#[cfg(windows)]
pub use win::start;

#[cfg(all(unix, not(target_os = "macos")))]
pub use gtk_impl::start;

#[cfg(target_os = "macos")]
mod mac {
    use super::PathBuf;
    use objc2::rc::Retained;
    use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{AnyThread, MainThreadMarker, MainThreadOnly, define_class, msg_send};
    use objc2_app_kit::{
        NSApp, NSDragOperation, NSDraggingContext, NSDraggingItem, NSDraggingSession,
        NSDraggingSource, NSEvent, NSEventModifierFlags, NSEventType, NSImage, NSWindow,
    };
    use objc2_foundation::{NSData, NSMutableArray, NSPoint, NSRect, NSString, NSURL};

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "MoopsDragSource"]
        struct DragSource;

        unsafe impl NSObjectProtocol for DragSource {}

        unsafe impl NSDraggingSource for DragSource {
            // Copy or move: the place it's dropped decides (Finder moves on the same disk).
            #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
            unsafe fn operation_mask(
                &self,
                _session: &NSDraggingSession,
                _context: NSDraggingContext,
            ) -> NSDragOperation {
                NSDragOperation::Copy | NSDragOperation::Move | NSDragOperation::Generic
            }
        }
    );

    impl DragSource {
        fn new(mtm: MainThreadMarker) -> Retained<Self> {
            let this = Self::alloc(mtm).set_ivars(());
            unsafe { msg_send![super(this), init] }
        }
    }

    pub fn start(window: &tauri::WebviewWindow, paths: Vec<PathBuf>, icon: Vec<u8>) -> bool {
        let Some(mtm) = MainThreadMarker::new() else {
            return false;
        };
        let Ok(ptr) = window.ns_window() else {
            return false;
        };
        // SAFETY: Tauri hands us its live NSWindow and we're on the main thread.
        let Some(ns_window) = (unsafe { (ptr as *mut NSWindow).as_ref() }) else {
            return false;
        };
        let Some(view) = ns_window.contentView() else {
            return false;
        };
        let at = ns_window.mouseLocationOutsideOfEventStream();
        let Some(img) = NSImage::initWithData(NSImage::alloc(), &NSData::from_vec(icon)) else {
            return false;
        };
        let size = img.size();
        let frame = NSRect::new(
            NSPoint::new(at.x - size.width / 2.0, at.y - size.height / 2.0),
            size,
        );
        let items = NSMutableArray::new();
        for path in paths {
            let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
            let item = NSDraggingItem::initWithPasteboardWriter(
                NSDraggingItem::alloc(),
                &ProtocolObject::from_retained(url),
            );
            // SAFETY: `img` is a live NSImage; AppKit retains what it needs.
            unsafe { item.setDraggingFrame_contents(frame, Some(&*img)) };
            items.addObject(&*item);
        }
        let timestamp = NSApp(mtm).currentEvent().map_or(0.0, |e| e.timestamp());
        let event = {
            NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
                NSEventType::LeftMouseDragged,
                at,
                NSEventModifierFlags::empty(),
                timestamp,
                ns_window.windowNumber(),
                None,
                0,
                1,
                1.0,
            )
        };
        let Some(event) = event else {
            return false;
        };
        let source = DragSource::new(mtm);
        let _ = view.beginDraggingSessionWithItems_event_source(
            &items,
            &event,
            &ProtocolObject::<dyn NSDraggingSource>::from_retained(source),
        );
        true
    }
}

#[cfg(windows)]
mod win {
    use super::PathBuf;
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_MOVE};
    use windows::Win32::UI::Shell::Common::ITEMIDLIST;
    use windows::Win32::UI::Shell::{
        BHID_DataObject, ILCreateFromPathW, ILFree, IShellItemArray,
        SHCreateShellItemArrayFromIDLists, SHDoDragDrop,
    };
    use windows::core::HSTRING;

    pub fn start(window: &tauri::WebviewWindow, paths: Vec<PathBuf>, _icon: Vec<u8>) -> bool {
        let Ok(hwnd) = window.hwnd() else {
            return false;
        };
        // SAFETY: shell calls on the UI thread; every ID list we create is freed below.
        unsafe {
            let pidls: Vec<*mut ITEMIDLIST> = paths
                .iter()
                .map(|p| ILCreateFromPathW(&HSTRING::from(p.as_os_str())))
                .filter(|p| !p.is_null())
                .collect();
            let started = (|| -> windows::core::Result<()> {
                let list: Vec<*const ITEMIDLIST> = pidls.iter().map(|p| *p as *const _).collect();
                let items: IShellItemArray = SHCreateShellItemArrayFromIDLists(&list)?;
                let data: IDataObject = items.BindToHandler(None, &BHID_DataObject)?;
                // Explorer's own drag loop and drag image; the drop target chooses copy or move.
                SHDoDragDrop(
                    Some(hwnd),
                    &data,
                    None,
                    DROPEFFECT_COPY | DROPEFFECT_MOVE | DROPEFFECT_LINK,
                )?;
                Ok(())
            })()
            .is_ok();
            for p in pidls {
                ILFree(Some(p));
            }
            started
        }
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
mod gtk_impl {
    use super::PathBuf;
    use gtk::gdk;
    use gtk::gdk_pixbuf::PixbufLoader;
    use gtk::glib::ObjectExt;
    use gtk::prelude::{DragContextExtManual, PixbufLoaderExt, WidgetExt, WidgetExtManual};
    use std::cell::RefCell;
    use std::rc::Rc;

    pub fn start(window: &tauri::WebviewWindow, paths: Vec<PathBuf>, icon: Vec<u8>) -> bool {
        let Ok(win) = window.gtk_window() else {
            return false;
        };
        let actions = gdk::DragAction::COPY | gdk::DragAction::MOVE;
        win.drag_source_set(gdk::ModifierType::BUTTON1_MASK, &[], actions);
        win.drag_source_add_uri_targets();
        let uris: Vec<String> = paths
            .iter()
            .filter_map(|p| gtk::glib::filename_to_uri(p, None).ok())
            .map(|u| u.to_string())
            .collect();
        let handlers = Rc::new(RefCell::new(Vec::new()));
        handlers
            .borrow_mut()
            .push(win.connect_drag_data_get(move |_, _, data, _, _| {
                let refs: Vec<&str> = uris.iter().map(String::as_str).collect();
                data.set_uris(&refs);
            }));
        // Tidy up after the drag, whatever happened.
        let w2 = win.clone();
        let h2 = handlers.clone();
        handlers
            .borrow_mut()
            .push(win.connect_drag_end(move |_, _| {
                for id in h2.borrow_mut().drain(..) {
                    w2.disconnect(id);
                }
                w2.drag_source_unset();
            }));
        let Some(targets) = win.drag_source_get_target_list() else {
            return false;
        };
        let Some(ctx) = win.drag_begin_with_coordinates(
            &targets,
            actions,
            gdk::ffi::GDK_BUTTON1_MASK as i32,
            None,
            -1,
            -1,
        ) else {
            return false;
        };
        let loader = PixbufLoader::new();
        if loader.write(&icon).and_then(|_| loader.close()).is_ok() {
            if let Some(pix) = loader.pixbuf() {
                ctx.drag_set_icon_pixbuf(&pix, 0, 0);
            }
        }
        true
    }
}
