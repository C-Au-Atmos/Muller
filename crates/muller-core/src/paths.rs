//! Lexical comparisons for already resolved paths. Callers own canonicalization and access policy.
use std::path::Path;

#[must_use]
pub fn path_sort_key(path: &Path) -> String {
    let value = path.to_string_lossy().replace('/', "\\");
    if cfg!(windows) {
        value.to_lowercase()
    } else {
        value
    }
}

#[must_use]
pub fn same_path(left: &Path, right: &Path) -> bool {
    if cfg!(windows) {
        path_sort_key(left) == path_sort_key(right)
    } else {
        left == right
    }
}

#[must_use]
pub fn same_or_descendant(path: &Path, parent: &Path) -> bool {
    if cfg!(windows) {
        let path = path_sort_key(path);
        let parent = path_sort_key(parent);
        let parent = parent.trim_end_matches('\\');
        path == parent
            || path
                .strip_prefix(parent)
                .is_some_and(|rest| rest.starts_with('\\'))
    } else {
        path.starts_with(parent)
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::same_or_descendant;

    #[cfg(windows)]
    #[test]
    fn drive_and_unc_roots_observe_case_and_component_boundaries() {
        for (path, parent) in [
            (r"D:\folder", r"d:\"),
            (r"\\server\share\Folder\x", r"\\SERVER\SHARE\folder\"),
        ] {
            assert!(same_or_descendant(Path::new(path), Path::new(parent)));
        }
        assert!(!same_or_descendant(
            Path::new(r"D:\data2"),
            Path::new(r"d:\DATA")
        ));
    }

    #[cfg(unix)]
    #[test]
    fn backslash_is_a_filename_character_on_unix() {
        assert!(!super::same_path(Path::new("/a/b"), Path::new(r"/a\b")));
        assert!(!same_or_descendant(Path::new(r"/a\b"), Path::new("/a")));
    }

    #[test]
    fn path_boundaries_do_not_use_naive_prefixes() {
        assert!(same_or_descendant(
            Path::new("/safe/child"),
            Path::new("/safe")
        ));
        assert!(!same_or_descendant(
            Path::new("/safe-looking"),
            Path::new("/safe")
        ));
    }
}
