//! Errors returned to the UI. Serialised as `{ kind, message }`.

use serde::Serialize;
use std::io;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ErrorKind {
    NotFound,
    PermissionDenied,
    NotADirectory,
    InvalidPath,
    InvalidName,
    AlreadyExists,
    Cancelled,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))] // only macOS Undo needs it so far
    Unsupported,
    Io,
}

#[derive(Debug, Serialize, thiserror::Error)]
#[error("{message}")]
pub struct AppError {
    pub kind: ErrorKind,
    pub message: String,
}

impl AppError {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }
}

impl From<io::Error> for AppError {
    fn from(e: io::Error) -> Self {
        let kind = match e.kind() {
            io::ErrorKind::NotFound => ErrorKind::NotFound,
            io::ErrorKind::PermissionDenied => ErrorKind::PermissionDenied,
            io::ErrorKind::NotADirectory => ErrorKind::NotADirectory,
            io::ErrorKind::AlreadyExists => ErrorKind::AlreadyExists,
            _ => ErrorKind::Io,
        };
        Self::new(kind, e.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_io_error_kinds() {
        let e: AppError = io::Error::from(io::ErrorKind::PermissionDenied).into();
        assert_eq!(e.kind, ErrorKind::PermissionDenied);
        let e: AppError = io::Error::from(io::ErrorKind::NotFound).into();
        assert_eq!(e.kind, ErrorKind::NotFound);
    }

    #[test]
    fn serialises_as_kind_and_message() {
        let json = serde_json::to_string(&AppError::new(ErrorKind::InvalidPath, "nope")).unwrap();
        assert_eq!(json, r#"{"kind":"invalidPath","message":"nope"}"#);
    }
}
