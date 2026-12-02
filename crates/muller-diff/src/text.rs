use std::path::Path;

use crate::{
    DecodedText, DiffError, FileDiffKind, FilePairInspection, HighlightRange, TextDiffReport,
    TextDiffRow, TextDiffTag,
};
use muller_core::{
    CancellationToken,
    text::{detect_text, read_text_prefix},
};
use similar::{Algorithm, ChangeTag, DiffTag, TextDiff};

pub const MAX_TEXT_FILE_BYTES: u64 = 64 * 1024 * 1024;
const TEXT_SAMPLE_BYTES: usize = 64 * 1024;

pub fn inspect_file_pair(
    left_path: &Path,
    right_path: &Path,
    cancellation: &CancellationToken,
) -> Result<FilePairInspection, DiffError> {
    let (left_size, left_sample) = read_text_prefix(left_path, TEXT_SAMPLE_BYTES, cancellation)?;
    let (right_size, right_sample) = read_text_prefix(right_path, TEXT_SAMPLE_BYTES, cancellation)?;
    let left_text = detect_text(&left_sample);
    let right_text = detect_text(&right_sample);
    let kind = if left_text.is_some() && right_text.is_some() {
        FileDiffKind::Text
    } else {
        FileDiffKind::Binary
    };

    Ok(FilePairInspection {
        left_path: left_path.to_path_buf(),
        right_path: right_path.to_path_buf(),
        kind,
        left_size,
        right_size,
        left_encoding: left_text.map(|(encoding, _)| encoding),
        right_encoding: right_text.map(|(encoding, _)| encoding),
        left_line_ending: left_text.map(|(_, line_ending)| line_ending),
        right_line_ending: right_text.map(|(_, line_ending)| line_ending),
    })
}

pub fn compare_text_files(
    left_path: &Path,
    right_path: &Path,
    cancellation: &CancellationToken,
) -> Result<TextDiffReport, DiffError> {
    let left = decode_text_file(left_path, cancellation)?;
    let right = decode_text_file(right_path, cancellation)?;
    let inspection = FilePairInspection {
        left_path: left_path.to_path_buf(),
        right_path: right_path.to_path_buf(),
        kind: FileDiffKind::Text,
        left_size: left.byte_len,
        right_size: right.byte_len,
        left_encoding: Some(left.encoding),
        right_encoding: Some(right.encoding),
        left_line_ending: Some(left.line_ending),
        right_line_ending: Some(right.line_ending),
    };
    let rows = build_diff_rows(&left.text, &right.text, cancellation)?;
    Ok(TextDiffReport { inspection, rows })
}

pub fn decode_text_file(
    path: &Path,
    cancellation: &CancellationToken,
) -> Result<DecodedText, DiffError> {
    Ok(muller_core::text::decode_text_file(
        path,
        MAX_TEXT_FILE_BYTES,
        cancellation,
    )?)
}

fn build_diff_rows(
    left: &str,
    right: &str,
    cancellation: &CancellationToken,
) -> Result<Vec<TextDiffRow>, DiffError> {
    let normalized_left = normalize_line_endings(left);
    let normalized_right = normalize_line_endings(right);
    let diff = TextDiff::configure()
        .algorithm(Algorithm::Myers)
        .diff_lines(&normalized_left, &normalized_right);
    let mut rows = Vec::new();
    let mut left_line = 1_u64;
    let mut right_line = 1_u64;

    for op in diff.ops() {
        if cancellation.is_cancelled() {
            return Err(DiffError::Cancelled);
        }
        match op.tag() {
            DiffTag::Equal => {
                for change in diff.iter_changes(op) {
                    let value = clean_line(change.value());
                    rows.push(TextDiffRow {
                        tag: TextDiffTag::Equal,
                        left_line_number: Some(left_line),
                        right_line_number: Some(right_line),
                        left_text: Some(value.clone()),
                        right_text: Some(value),
                        left_highlights: Vec::new(),
                        right_highlights: Vec::new(),
                    });
                    left_line += 1;
                    right_line += 1;
                }
            }
            DiffTag::Delete => {
                for change in diff.iter_changes(op) {
                    rows.push(delete_row(change.value(), left_line));
                    left_line += 1;
                }
            }
            DiffTag::Insert => {
                for change in diff.iter_changes(op) {
                    rows.push(insert_row(change.value(), right_line));
                    right_line += 1;
                }
            }
            DiffTag::Replace => {
                let mut deleted = Vec::new();
                let mut inserted = Vec::new();
                for change in diff.iter_changes(op) {
                    match change.tag() {
                        ChangeTag::Delete => deleted.push(clean_line(change.value())),
                        ChangeTag::Insert => inserted.push(clean_line(change.value())),
                        ChangeTag::Equal => {}
                    }
                }
                for index in 0..deleted.len().max(inserted.len()) {
                    let left_text = deleted.get(index).cloned();
                    let right_text = inserted.get(index).cloned();
                    match (left_text, right_text) {
                        (Some(left_text), Some(right_text)) => {
                            let (left_highlights, right_highlights) =
                                character_highlights(&left_text, &right_text);
                            rows.push(TextDiffRow {
                                tag: TextDiffTag::Replace,
                                left_line_number: Some(left_line),
                                right_line_number: Some(right_line),
                                left_text: Some(left_text),
                                right_text: Some(right_text),
                                left_highlights,
                                right_highlights,
                            });
                            left_line += 1;
                            right_line += 1;
                        }
                        (Some(left_text), None) => {
                            rows.push(delete_row(&left_text, left_line));
                            left_line += 1;
                        }
                        (None, Some(right_text)) => {
                            rows.push(insert_row(&right_text, right_line));
                            right_line += 1;
                        }
                        (None, None) => {}
                    }
                }
            }
        }
    }
    Ok(rows)
}

fn delete_row(value: &str, line: u64) -> TextDiffRow {
    TextDiffRow {
        tag: TextDiffTag::Delete,
        left_line_number: Some(line),
        right_line_number: None,
        left_text: Some(clean_line(value)),
        right_text: None,
        left_highlights: Vec::new(),
        right_highlights: Vec::new(),
    }
}

fn insert_row(value: &str, line: u64) -> TextDiffRow {
    TextDiffRow {
        tag: TextDiffTag::Insert,
        left_line_number: None,
        right_line_number: Some(line),
        left_text: None,
        right_text: Some(clean_line(value)),
        left_highlights: Vec::new(),
        right_highlights: Vec::new(),
    }
}

fn character_highlights(left: &str, right: &str) -> (Vec<HighlightRange>, Vec<HighlightRange>) {
    let diff = TextDiff::from_chars(left, right);
    let mut left_position = 0;
    let mut right_position = 0;
    let mut left_ranges = Vec::new();
    let mut right_ranges = Vec::new();
    for change in diff.iter_all_changes() {
        let length = change.value().chars().count();
        match change.tag() {
            ChangeTag::Equal => {
                left_position += length;
                right_position += length;
            }
            ChangeTag::Delete => {
                push_range(&mut left_ranges, left_position, left_position + length);
                left_position += length;
            }
            ChangeTag::Insert => {
                push_range(&mut right_ranges, right_position, right_position + length);
                right_position += length;
            }
        }
    }
    (left_ranges, right_ranges)
}

fn push_range(ranges: &mut Vec<HighlightRange>, start: usize, end: usize) {
    if let Some(last) = ranges.last_mut()
        && last.end == start
    {
        last.end = end;
        return;
    }
    ranges.push(HighlightRange { start, end });
}

fn clean_line(value: &str) -> String {
    value.trim_end_matches(['\r', '\n']).to_owned()
}

fn normalize_line_endings(value: &str) -> String {
    value.replace("\r\n", "\n").replace('\r', "\n")
}
