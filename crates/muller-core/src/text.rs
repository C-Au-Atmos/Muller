//! Bounded text reads and encoding detection shared by preview, comparison and editing.
use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
};

use chardetng::EncodingDetector;
use encoding_rs::{GBK, UTF_16BE, UTF_16LE, WINDOWS_1252};
use serde::Serialize;
use thiserror::Error;

use crate::CancellationToken;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TextEncoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
    Utf16Be,
    Gbk,
    Windows1252,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LineEnding {
    None,
    Lf,
    Crlf,
    Cr,
    Mixed,
}

#[derive(Debug, Clone)]
pub struct DecodedText {
    pub text: String,
    pub encoding: TextEncoding,
    pub line_ending: LineEnding,
    pub byte_len: u64,
}

#[derive(Debug, Error)]
pub enum TextReadError {
    #[error("text read cancelled")]
    Cancelled,
    #[error("path does not exist: {0}")]
    PathNotFound(PathBuf),
    #[error("text path is not a file: {0}")]
    PathNotFile(PathBuf),
    #[error("cannot read {path}: {source}")]
    Io { path: PathBuf, source: io::Error },
    #[error("text file exceeds the {limit} byte limit: {path}")]
    TooLarge { path: PathBuf, limit: u64 },
    #[error("file is not recognized as text: {0}")]
    NotText(PathBuf),
}

fn read_error(path: &Path, source: io::Error) -> TextReadError {
    if source.kind() == io::ErrorKind::NotFound {
        TextReadError::PathNotFound(path.into())
    } else {
        TextReadError::Io {
            path: path.into(),
            source,
        }
    }
}

fn file_size(path: &Path) -> Result<u64, TextReadError> {
    let metadata = fs::metadata(path).map_err(|source| read_error(path, source))?;
    if !metadata.is_file() {
        return Err(TextReadError::PathNotFile(path.into()));
    }
    Ok(metadata.len())
}

fn read_bytes(
    path: &Path,
    file: &mut File,
    limit: u64,
    capacity: u64,
    cancellation: &CancellationToken,
) -> Result<Vec<u8>, TextReadError> {
    let mut reader = file.take(limit);
    let mut bytes = Vec::with_capacity(usize::try_from(capacity).unwrap_or(0));
    let mut chunk = [0; 32 * 1024];
    loop {
        if cancellation.is_cancelled() {
            return Err(TextReadError::Cancelled);
        }
        let count = reader
            .read(&mut chunk)
            .map_err(|source| read_error(path, source))?;
        if count == 0 {
            return Ok(bytes);
        }
        bytes.extend_from_slice(&chunk[..count]);
    }
}

/// Returns the observed file size and at most `limit` bytes for a preview or sample.
pub fn read_text_prefix(
    path: &Path,
    limit: usize,
    cancellation: &CancellationToken,
) -> Result<(u64, Vec<u8>), TextReadError> {
    let size = file_size(path)?;
    let mut file = File::open(path).map_err(|source| read_error(path, source))?;
    let bytes = read_bytes(
        path,
        &mut file,
        limit as u64,
        size.min(limit as u64),
        cancellation,
    )?;
    Ok((size, bytes))
}

/// Decodes a whole regular file. A growing or oversized file is never returned as partial text.
pub fn decode_text_file(
    path: &Path,
    limit: u64,
    cancellation: &CancellationToken,
) -> Result<DecodedText, TextReadError> {
    let size = file_size(path)?;
    let too_large = || TextReadError::TooLarge {
        path: path.into(),
        limit,
    };
    if size > limit {
        return Err(too_large());
    }
    let mut file = File::open(path).map_err(|source| read_error(path, source))?;
    let bytes = read_bytes(path, &mut file, limit, size, cancellation)?;
    let byte_len = bytes.len() as u64;
    // Probe one byte past the budget without growing a full buffer for that byte.
    if byte_len == limit
        && file
            .read(&mut [0])
            .map_err(|source| read_error(path, source))?
            != 0
    {
        return Err(too_large());
    }
    let (encoding, text) =
        decode_text_bytes(&bytes).ok_or_else(|| TextReadError::NotText(path.into()))?;
    Ok(DecodedText {
        line_ending: detect_line_ending(&text),
        text,
        encoding,
        byte_len,
    })
}

pub fn decode_text_bytes(bytes: &[u8]) -> Option<(TextEncoding, String)> {
    if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
        return String::from_utf8(bytes[3..].to_vec())
            .ok()
            .map(|text| (TextEncoding::Utf8Bom, text));
    }
    if bytes.starts_with(&[0xff, 0xfe]) {
        let (text, _, had_errors) = UTF_16LE.decode(&bytes[2..]);
        return (!had_errors).then(|| (TextEncoding::Utf16Le, text.into_owned()));
    }
    if bytes.starts_with(&[0xfe, 0xff]) {
        let (text, _, had_errors) = UTF_16BE.decode(&bytes[2..]);
        return (!had_errors).then(|| (TextEncoding::Utf16Be, text.into_owned()));
    }
    if looks_binary(bytes) {
        return None;
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        return Some((TextEncoding::Utf8, text.to_owned()));
    }

    let mut detector = EncodingDetector::new();
    detector.feed(bytes, true);
    let encoding = detector.guess(None, true);
    let (text, _, had_errors) = encoding.decode(bytes);
    if had_errors {
        return None;
    }
    if encoding == GBK {
        Some((TextEncoding::Gbk, text.into_owned()))
    } else if encoding == WINDOWS_1252 {
        Some((TextEncoding::Windows1252, text.into_owned()))
    } else {
        None
    }
}

pub fn detect_text(bytes: &[u8]) -> Option<(TextEncoding, LineEnding)> {
    decode_text_bytes(bytes).map(|(encoding, text)| (encoding, detect_line_ending(&text)))
}

fn looks_binary(bytes: &[u8]) -> bool {
    if bytes.is_empty() {
        return false;
    }
    if bytes.contains(&0) {
        return true;
    }
    let controls = bytes
        .iter()
        .filter(|byte| **byte < 0x20 && !matches!(**byte, b'\t' | b'\n' | b'\r' | 0x0c))
        .count();
    controls.saturating_mul(20) > bytes.len()
}

fn detect_line_ending(text: &str) -> LineEnding {
    let bytes = text.as_bytes();
    let mut crlf = 0;
    let mut lf = 0;
    let mut cr = 0;
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'\r' if bytes.get(index + 1) == Some(&b'\n') => {
                crlf += 1;
                index += 2;
            }
            b'\r' => {
                cr += 1;
                index += 1;
            }
            b'\n' => {
                lf += 1;
                index += 1;
            }
            _ => index += 1,
        }
    }
    match (crlf > 0, lf > 0, cr > 0) {
        (false, false, false) => LineEnding::None,
        (true, false, false) => LineEnding::Crlf,
        (false, true, false) => LineEnding::Lf,
        (false, false, true) => LineEnding::Cr,
        _ => LineEnding::Mixed,
    }
}

/// Returns whether a path belongs to a developer-facing text format that is safe to
/// offer as an inline preview after its bytes pass [`decode_text_bytes`].
pub fn is_developer_text_path(path: &Path) -> bool {
    let file_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if matches!(
        file_name.as_str(),
        "makefile"
            | "gnumakefile"
            | "dockerfile"
            | "containerfile"
            | "jenkinsfile"
            | "procfile"
            | "rakefile"
            | "gemfile"
            | "podfile"
            | "brewfile"
            | "justfile"
            | "vagrantfile"
            | "cmakelists.txt"
            | ".env"
            | ".gitignore"
            | ".gitattributes"
            | ".gitmodules"
            | ".editorconfig"
            | ".dockerignore"
            | ".npmrc"
            | ".yarnrc"
            | ".prettierrc"
            | ".eslintrc"
            | ".babelrc"
    ) {
        return true;
    }

    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    matches!(
        extension.as_str(),
        "txt"
            | "text"
            | "md"
            | "markdown"
            | "rst"
            | "adoc"
            | "log"
            | "csv"
            | "tsv"
            | "ini"
            | "cfg"
            | "conf"
            | "config"
            | "properties"
            | "env"
            | "toml"
            | "yaml"
            | "yml"
            | "json"
            | "jsonc"
            | "json5"
            | "xml"
            | "xsd"
            | "xsl"
            | "xslt"
            | "plist"
            | "html"
            | "htm"
            | "css"
            | "scss"
            | "sass"
            | "less"
            | "vue"
            | "svelte"
            | "astro"
            | "js"
            | "jsx"
            | "mjs"
            | "cjs"
            | "ts"
            | "tsx"
            | "mts"
            | "cts"
            | "c"
            | "h"
            | "cc"
            | "hh"
            | "cpp"
            | "cxx"
            | "hpp"
            | "hxx"
            | "inl"
            | "ipp"
            | "rs"
            | "go"
            | "zig"
            | "java"
            | "kt"
            | "kts"
            | "scala"
            | "groovy"
            | "gradle"
            | "swift"
            | "m"
            | "mm"
            | "cs"
            | "fs"
            | "fsx"
            | "vb"
            | "py"
            | "pyw"
            | "pyx"
            | "rb"
            | "php"
            | "lua"
            | "pl"
            | "pm"
            | "r"
            | "jl"
            | "dart"
            | "ex"
            | "exs"
            | "erl"
            | "hrl"
            | "clj"
            | "cljs"
            | "cljc"
            | "edn"
            | "hs"
            | "lhs"
            | "bat"
            | "cmd"
            | "ps1"
            | "psm1"
            | "psd1"
            | "sh"
            | "bash"
            | "zsh"
            | "fish"
            | "sql"
            | "graphql"
            | "gql"
            | "proto"
            | "cmake"
            | "make"
            | "mk"
            | "ninja"
            | "bazel"
            | "bzl"
            | "build"
            | "workspace"
            | "tex"
            | "bib"
            | "diff"
            | "patch"
            | "lock"
            | "sln"
            | "csproj"
            | "vcxproj"
            | "fsproj"
            | "props"
            | "targets"
            | "manifest"
            | "blob"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sampling_returns_a_prefix_and_full_decoding_enforces_the_callers_limit() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("mixed.txt");
        fs::write(&path, b"a\r\nb\n").unwrap();
        let token = CancellationToken::default();
        assert_eq!(
            read_text_prefix(&path, 3, &token).unwrap(),
            (5, b"a\r\n".to_vec())
        );
        assert!(matches!(
            decode_text_file(&path, 4, &token),
            Err(TextReadError::TooLarge { limit: 4, .. })
        ));
        let whole = decode_text_file(&path, 5, &token).unwrap();
        assert_eq!(whole.byte_len, 5);
        assert_eq!(whole.line_ending, LineEnding::Mixed);
        assert_eq!(whole.text, "a\r\nb\n");
        token.cancel();
        assert!(matches!(
            read_text_prefix(&path, 3, &token),
            Err(TextReadError::Cancelled)
        ));
        assert!(matches!(
            decode_text_file(&path, 5, &token),
            Err(TextReadError::Cancelled)
        ));
    }
}
