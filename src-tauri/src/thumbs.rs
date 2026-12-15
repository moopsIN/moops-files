//! Thumbnails for images and videos (Phase 9). Common image formats are decoded here; everything
//! else (videos, HEIC, RAW, PSD…) asks the OS: Quick Look on macOS, the Explorer thumbnail
//! cache on Windows, ffmpegthumbnailer / gdk-pixbuf on Linux. Results are cached on disk, keyed
//! by path + size + modified time + pixel size, so each file is worked out once.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Longest side of a thumbnail in pixels (sharp at the largest grid size on 2× screens).
pub const PX: u32 = 320;
/// Images bigger than this aren't decoded here (too slow for a thumbnail).
const MAX_DECODE_BYTES: u64 = 150 * 1024 * 1024;

/// Formats decoded in Rust on every OS.
const DECODED: &[&str] = &["jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff"];
/// Formats left to the OS thumbnailer.
const OS_MADE: &[&str] = &[
    "mp4", "m4v", "mov", "avi", "mkv", "webm", "wmv", "flv", "mpg", "mpeg", "3gp", "heic", "heif",
    "avif", "dng", "cr2", "cr3", "nef", "arw", "raf", "orf", "rw2", "psd", "svg", "ico",
];

fn ext_of(path: &Path) -> String {
    path.extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// Can this file get a thumbnail at all?
pub fn supported(path: &Path) -> bool {
    let e = ext_of(path);
    DECODED.contains(&e.as_str()) || OS_MADE.contains(&e.as_str())
}

/// The cache file name for `path` as it is now (changes when the file changes).
pub fn cache_key(path: &Path, len: u64, modified_ms: u128, px: u32) -> String {
    let mut h = DefaultHasher::new();
    path.hash(&mut h);
    len.hash(&mut h);
    modified_ms.hash(&mut h);
    px.hash(&mut h);
    format!("{:016x}", h.finish())
}

/// A cached or freshly made thumbnail file for `path`, or `None` when there can't be one.
pub fn thumbnail(path: &Path, px: u32, cache: &Path) -> Option<PathBuf> {
    if !supported(path) {
        return None;
    }
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis());
    let key = cache_key(path, meta.len(), modified, px);
    for ext in ["jpg", "png"] {
        let hit = cache.join(format!("{key}.{ext}"));
        if hit.is_file() {
            return Some(hit);
        }
    }
    fs::create_dir_all(cache).ok()?;
    if DECODED.contains(&ext_of(path).as_str()) {
        // Pictures Rust can read are never handed to the OS (a broken one would just stall it).
        return (meta.len() <= MAX_DECODE_BYTES)
            .then(|| decode(path, px, cache, &key))
            .flatten();
    }
    let out = cache.join(format!("{key}.png"));
    os_thumb(path, px, &out)
        .then_some(out)
        .filter(|p| p.is_file())
}

/// Decode, shrink and save: JPEG for opaque pictures, PNG when there's transparency.
fn decode(path: &Path, px: u32, cache: &Path, key: &str) -> Option<PathBuf> {
    let img = image::ImageReader::open(path)
        .ok()?
        .with_guessed_format()
        .ok()?
        .decode()
        .ok()?;
    // Shrink to fit; small pictures keep their size.
    let small = if img.width() > px || img.height() > px {
        img.thumbnail(px, px)
    } else {
        img
    };
    if small.color().has_alpha() {
        let out = cache.join(format!("{key}.png"));
        small.save_with_format(&out, image::ImageFormat::Png).ok()?;
        Some(out)
    } else {
        let out = cache.join(format!("{key}.jpg"));
        let file = fs::File::create(&out).ok()?;
        let mut enc =
            image::codecs::jpeg::JpegEncoder::new_with_quality(std::io::BufWriter::new(file), 82);
        enc.encode_image(&small.to_rgb8()).ok()?;
        Some(out)
    }
}

/// Run a helper, giving up after `secs` (thumbnailers can hang on odd files).
#[cfg_attr(windows, allow(dead_code))]
fn run_briefly(cmd: &mut std::process::Command, secs: u64) -> bool {
    use std::process::Stdio;
    use std::time::{Duration, Instant};
    let Ok(mut child) = cmd.stdout(Stdio::null()).stderr(Stdio::null()).spawn() else {
        return false;
    };
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) if start.elapsed() < Duration::from_secs(secs) => {
                std::thread::sleep(Duration::from_millis(40));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
        }
    }
}

#[cfg(target_os = "macos")]
fn os_thumb(src: &Path, px: u32, out: &Path) -> bool {
    // Quick Look writes "<file name>.png" into the folder it's given.
    let tmp = out.with_extension("ql");
    if fs::create_dir_all(&tmp).is_err() {
        return false;
    }
    let ok = run_briefly(
        std::process::Command::new("qlmanage")
            .args(["-t", "-s", &px.to_string(), "-o"])
            .arg(&tmp)
            .arg(src),
        12,
    );
    let made = src
        .file_name()
        .map(|n| tmp.join(format!("{}.png", n.to_string_lossy())));
    let moved = ok && made.is_some_and(|m| fs::rename(m, out).is_ok());
    let _ = fs::remove_dir_all(&tmp);
    moved
}

#[cfg(all(unix, not(target_os = "macos")))]
fn os_thumb(src: &Path, px: u32, out: &Path) -> bool {
    use std::process::Command;
    let s = px.to_string();
    run_briefly(
        Command::new("ffmpegthumbnailer")
            .arg("-i")
            .arg(src)
            .arg("-o")
            .arg(out)
            .args(["-s", &s, "-q", "8"]),
        15,
    ) || run_briefly(
        Command::new("gdk-pixbuf-thumbnailer")
            .args(["-s", &s])
            .arg(src)
            .arg(out),
        15,
    )
}

/// Windows: ask the shell (the same thumbnails Explorer shows), then save the bitmap as PNG.
#[cfg(windows)]
fn os_thumb(src: &Path, px: u32, out: &Path) -> bool {
    use std::ffi::c_void;
    use windows::Win32::Foundation::SIZE;
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAP, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleDC, DIB_RGB_COLORS, DeleteDC,
        DeleteObject, GetDIBits, GetObjectW, HGDIOBJ,
    };
    use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize};
    use windows::Win32::UI::Shell::{
        IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK,
        SIIGBF_THUMBNAILONLY,
    };
    use windows::core::HSTRING;

    unsafe {
        let inited = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let result = (|| -> Option<image::RgbaImage> {
            let factory: IShellItemImageFactory =
                SHCreateItemFromParsingName(&HSTRING::from(src.as_os_str()), None).ok()?;
            let size = SIZE {
                cx: px as i32,
                cy: px as i32,
            };
            let hbmp = factory
                .GetImage(size, SIIGBF_THUMBNAILONLY | SIIGBF_BIGGERSIZEOK)
                .ok()?;
            let obj = HGDIOBJ(hbmp.0);
            let mut bm = BITMAP::default();
            let got = GetObjectW(
                obj,
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bm as *mut BITMAP as *mut c_void),
            );
            let (w, h) = (bm.bmWidth, bm.bmHeight.abs());
            if got == 0 || w <= 0 || h <= 0 {
                let _ = DeleteObject(obj);
                return None;
            }
            let mut info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: w,
                    biHeight: -h, // top-down rows
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let mut buf = vec![0u8; (w * h * 4) as usize];
            let dc = CreateCompatibleDC(None);
            let lines = GetDIBits(
                dc,
                hbmp,
                0,
                h as u32,
                Some(buf.as_mut_ptr() as *mut c_void),
                &mut info,
                DIB_RGB_COLORS,
            );
            let _ = DeleteDC(dc);
            let _ = DeleteObject(obj);
            if lines == 0 {
                return None;
            }
            // BGRA → RGBA; many shell bitmaps leave alpha at 0 for opaque pictures.
            let opaque = buf.as_chunks::<4>().0.iter().all(|p| p[3] == 0);
            for p in buf.as_chunks_mut::<4>().0 {
                p.swap(0, 2);
                if opaque {
                    p[3] = 255;
                }
            }
            image::RgbaImage::from_raw(w as u32, h as u32, buf)
        })();
        if inited {
            CoUninitialize();
        }
        result.is_some_and(|img| img.save_with_format(out, image::ImageFormat::Png).is_ok())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn picture(path: &Path, w: u32, h: u32, alpha: bool) {
        if alpha {
            image::RgbaImage::from_pixel(w, h, image::Rgba([200, 30, 90, 128]))
                .save(path)
                .unwrap();
        } else {
            image::RgbImage::from_pixel(w, h, image::Rgb([20, 160, 90]))
                .save(path)
                .unwrap();
        }
    }

    #[test]
    fn pictures_shrink_to_fit_and_are_cached() {
        let d = tempdir().unwrap();
        let cache = d.path().join("cache");
        let src = d.path().join("wide.png");
        picture(&src, 1200, 600, false);
        let t = thumbnail(&src, PX, &cache).unwrap();
        assert_eq!(t.extension().unwrap(), "jpg"); // opaque → JPEG
        let img = image::open(&t).unwrap();
        assert_eq!((img.width(), img.height()), (320, 160));
        // Same file again: the same cached thumbnail.
        assert_eq!(thumbnail(&src, PX, &cache).unwrap(), t);
    }

    #[test]
    fn transparent_pictures_stay_png_and_changes_make_a_new_thumbnail() {
        let d = tempdir().unwrap();
        let cache = d.path().join("cache");
        let src = d.path().join("logo.png");
        picture(&src, 64, 64, true);
        let first = thumbnail(&src, PX, &cache).unwrap();
        assert_eq!(first.extension().unwrap(), "png");
        assert_eq!(image::open(&first).unwrap().width(), 64); // never enlarged
        picture(&src, 80, 40, true); // different size → different key
        let second = thumbnail(&src, PX, &cache).unwrap();
        assert_ne!(first, second);
    }

    #[test]
    fn other_files_and_broken_pictures_get_no_thumbnail() {
        let d = tempdir().unwrap();
        let cache = d.path().join("cache");
        let txt = d.path().join("notes.txt");
        fs::write(&txt, "hello").unwrap();
        assert!(thumbnail(&txt, PX, &cache).is_none());
        let broken = d.path().join("broken.jpg");
        fs::write(&broken, b"not a jpeg").unwrap();
        assert!(thumbnail(&broken, PX, &cache).is_none()); // and quickly: no OS fallback
        assert!(thumbnail(d.path(), PX, &cache).is_none()); // folders: no
        assert!(supported(Path::new("a.MP4")) && !supported(Path::new("a.docx")));
    }

    /// Real OS thumbnailer on a real video: `THUMB_VIDEO=/path/clip.mov cargo test -- --ignored os_made`.
    #[test]
    #[ignore]
    fn os_made_video_thumbnail() {
        let src = PathBuf::from(std::env::var("THUMB_VIDEO").expect("set THUMB_VIDEO"));
        let d = tempdir().unwrap();
        let t = thumbnail(&src, PX, d.path()).expect("the OS made no thumbnail");
        let img = image::open(&t).unwrap();
        assert!(img.width().max(img.height()) <= PX && img.width() > 0);
    }

    #[test]
    fn cache_keys_change_with_the_file() {
        let p = Path::new("/a/b.jpg");
        assert_eq!(cache_key(p, 1, 2, PX), cache_key(p, 1, 2, PX));
        assert_ne!(cache_key(p, 1, 2, PX), cache_key(p, 1, 3, PX));
        assert_ne!(cache_key(p, 1, 2, PX), cache_key(p, 2, 2, PX));
    }
}
