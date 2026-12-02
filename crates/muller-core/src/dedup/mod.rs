//! Bounded duplicate discovery. Full hashing runs in the scan's dedicated Rayon pool.
mod error;
mod fingerprint;
mod model;
mod path_guard;
mod scanner;

pub use error::ScanError;
pub use fingerprint::HEAD_TAIL_BYTES;
pub use model::{
    DuplicateGroup, FileEntry, MAX_FINGERPRINT_THREADS, MAX_HASH_THREADS, ProgressEvent,
    ScanConfig, ScanPhase, ScanReport, ScanStats, SkippedFile, SkippedStage,
};
pub use scanner::{
    scan, scan_cancellable, scan_cancellable_with_progress,
    scan_cancellable_with_progress_and_groups, scan_with_progress,
};
