//! Runtime-independent file primitives and optional duplicate discovery for Muller.

mod cancellation;
#[cfg(feature = "dedup")]
pub mod dedup;
#[cfg(feature = "file-ops")]
pub mod file_ops;
mod hashing;
pub mod identity;
pub mod metadata;
pub mod paths;
#[cfg(feature = "text")]
pub mod text;

pub use cancellation::CancellationToken;
pub use hashing::{FULL_HASH_BUFFER_BYTES, FileHashError, hash_file_blake3};
// Preserve the original scan API for CLI, benchmarks and library clients.
#[cfg(feature = "dedup")]
pub use dedup::*;
