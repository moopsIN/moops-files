mod window;

/// App name shown in logs and, later, in About.
pub const APP_NAME: &str = "MoopsFiles";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            window::create_main(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MoopsFiles");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_name_is_set() {
        assert_eq!(APP_NAME, "MoopsFiles");
    }
}
