//! Protected, conflict-aware file mutation primitives for Muller.
//!
//! Every operation validates its path policy before touching a file. Text saves
//! revalidate the original fingerprint, preserve encoding/line endings, write
//! and flush a same-directory temporary file, and atomically replace the target
//! while retaining a rollback backup.

mod atomic;
mod document;
mod recycle;

pub use atomic::{RollbackReport, SaveReport, rollback_document, save_document};
pub use document::{EditableDocument, EditableDocumentInfo, MAX_EDITABLE_BYTES, open_document};
pub use muller_core::file_ops::{
    ConflictStrategy, EntryExpectation, EntryKind, FileFingerprint, MutationError, MutationPolicy,
    Recycler, SystemRecycler, TransferMode, TransferOutcome, TransferReport, fingerprint_file,
    parse_hash_hex, recycle_entry, rename_entry, transfer_entry, transfer_entry_as,
};
pub use recycle::{RecycleCandidate, RecycleFailure, RecycleReport, recycle_candidates};
