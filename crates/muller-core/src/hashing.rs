use std::{
    fs::File,
    io::{self, Read},
    path::Path,
};

use crate::CancellationToken;

pub const FULL_HASH_BUFFER_BYTES: usize = 256 * 1024;

#[derive(Debug)]
pub enum FileHashError {
    Io(io::Error),
    Cancelled,
}

impl std::fmt::Display for FileHashError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Io(error) => error.fmt(formatter),
            Self::Cancelled => formatter.write_str("file hashing cancelled"),
        }
    }
}

impl std::error::Error for FileHashError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(error) => Some(error),
            Self::Cancelled => None,
        }
    }
}

pub fn hash_file_blake3(
    path: &Path,
    cancellation: &CancellationToken,
) -> Result<([u8; 32], u64), FileHashError> {
    let mut file = File::open(path).map_err(FileHashError::Io)?;
    let mut hasher = blake3::Hasher::new();
    let mut buffer = vec![0_u8; FULL_HASH_BUFFER_BYTES];
    let mut bytes_read = 0_u64;

    loop {
        if cancellation.is_cancelled() {
            return Err(FileHashError::Cancelled);
        }
        let count = file.read(&mut buffer).map_err(FileHashError::Io)?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
        bytes_read = bytes_read.saturating_add(count as u64);
    }

    Ok((*hasher.finalize().as_bytes(), bytes_read))
}
