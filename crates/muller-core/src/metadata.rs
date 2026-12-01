//! Filesystem metadata shared by scanners, file views and write preflight.
use std::{
    fs::Metadata,
    time::{SystemTime, UNIX_EPOCH},
};

#[must_use]
pub fn unix_ms(time: SystemTime) -> Option<u64> {
    time.duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis()
        .try_into()
        .ok()
}

#[must_use]
pub fn modified_unix_ms(metadata: &Metadata) -> Option<u64> {
    metadata.modified().ok().and_then(unix_ms)
}

/// Expects metadata for the entry itself, obtained with `symlink_metadata`.
#[must_use]
pub fn is_link_or_reparse_point(metadata: &Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        metadata.file_type().is_symlink()
            || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}
