use std::path::PathBuf;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum DiffError {
    #[error("comparison cancelled")]
    Cancelled,

    #[error("path does not exist: {0}")]
    PathNotFound(PathBuf),

    #[error("folder comparison root is not a directory: {0}")]
    RootNotDirectory(PathBuf),

    #[error("file comparison path is not a file: {0}")]
    PathNotFile(PathBuf),

    #[error("cannot inspect {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },

    #[error("text file exceeds the {limit} byte comparison limit: {path}")]
    TextTooLarge { path: PathBuf, limit: u64 },

    #[error("file is not recognized as text: {0}")]
    NotText(PathBuf),

    #[error("binary range length {requested} exceeds the {maximum} byte limit")]
    BinaryRangeTooLarge { requested: usize, maximum: usize },
}

impl From<muller_core::text::TextReadError> for DiffError {
    fn from(error: muller_core::text::TextReadError) -> Self {
        use muller_core::text::TextReadError;
        match error {
            TextReadError::Cancelled => Self::Cancelled,
            TextReadError::PathNotFound(path) => Self::PathNotFound(path),
            TextReadError::PathNotFile(path) => Self::PathNotFile(path),
            TextReadError::Io { path, source } => Self::Io { path, source },
            TextReadError::TooLarge { path, limit } => Self::TextTooLarge { path, limit },
            TextReadError::NotText(path) => Self::NotText(path),
        }
    }
}
