//! Protected filesystem operations shared by desktop commands and editing workflows.
mod entries;
mod error;
mod fingerprint;
mod policy;

use std::path::Path;

pub use entries::{
    ConflictStrategy, EntryExpectation, EntryKind, TransferMode, TransferOutcome, TransferReport,
    recycle_entry, rename_entry, transfer_entry, transfer_entry_as,
};
pub use error::MutationError;
pub use fingerprint::{FileFingerprint, fingerprint_file, parse_hash_hex};
pub use policy::MutationPolicy;

pub trait Recycler: Send + Sync {
    fn recycle(&self, path: &Path) -> Result<(), String>;
}

#[derive(Debug, Clone, Copy, Default)]
pub struct SystemRecycler;

impl Recycler for SystemRecycler {
    fn recycle(&self, path: &Path) -> Result<(), String> {
        trash::delete(path).map_err(|error| error.to_string())
    }
}
