use std::{
    fs::File,
    io::{self, Read},
    path::Path,
};

pub const HEAD_TAIL_BYTES: usize = 64 * 1024;

pub(crate) fn head_tail_fingerprint(path: &Path, size: u64) -> io::Result<(u64, u64)> {
    use std::io::{Seek, SeekFrom};
    use xxhash_rust::xxh3::Xxh3;

    let mut file = File::open(path)?;
    let mut hasher = Xxh3::new();
    hasher.update(&size.to_le_bytes());

    if size <= (HEAD_TAIL_BYTES * 2) as u64 {
        let contents = read_small_file(file, size)?;
        hasher.update(&contents);
        return Ok((hasher.digest(), contents.len() as u64));
    }

    let mut buffer = vec![0_u8; HEAD_TAIL_BYTES];
    file.read_exact(&mut buffer)?;
    hasher.update(&[0x48]);
    hasher.update(&buffer);
    file.seek(SeekFrom::End(-(HEAD_TAIL_BYTES as i64)))?;
    file.read_exact(&mut buffer)?;
    hasher.update(&[0x54]);
    hasher.update(&buffer);

    Ok((hasher.digest(), (HEAD_TAIL_BYTES * 2) as u64))
}

fn read_small_file(reader: impl Read, size: u64) -> io::Result<Vec<u8>> {
    let mut contents = Vec::with_capacity(size as usize + 1);
    reader.take(size + 1).read_to_end(&mut contents)?;
    if contents.len() as u64 != size {
        return Err(io::Error::new(
            io::ErrorKind::UnexpectedEof,
            "file size changed while reading the head/tail fingerprint",
        ));
    }
    Ok(contents)
}

#[cfg(test)]
mod tests {
    use std::{fs, io::Write as _};

    use tempfile::tempdir;

    use super::{HEAD_TAIL_BYTES, head_tail_fingerprint, read_small_file};
    use crate::{CancellationToken, FULL_HASH_BUFFER_BYTES, hash_file_blake3};

    #[test]
    fn small_file_that_grew_after_discovery_is_rejected() {
        let mut growing = std::io::Cursor::new(vec![0; HEAD_TAIL_BYTES * 3]);
        let error = read_small_file(&mut growing, 32).unwrap_err();
        assert_eq!(growing.position(), 33);
        assert_eq!(error.kind(), std::io::ErrorKind::UnexpectedEof);
    }

    #[test]
    fn fingerprints_boundary_sizes_without_unbounded_buffers() {
        let directory = tempdir().expect("temporary directory");
        let sizes = [
            0,
            1,
            HEAD_TAIL_BYTES - 1,
            HEAD_TAIL_BYTES,
            HEAD_TAIL_BYTES * 2,
            HEAD_TAIL_BYTES * 2 + 1,
        ];

        for size in sizes {
            let path = directory.path().join(format!("boundary-{size}.bin"));
            let mut file = fs::File::create(&path).expect("create fixture");
            file.write_all(&vec![0x5a; size]).expect("write fixture");
            drop(file);

            let (_, partial_bytes) =
                head_tail_fingerprint(&path, size as u64).expect("head/tail hash");
            let (_, full_bytes) =
                hash_file_blake3(&path, &CancellationToken::default()).expect("full hash");
            assert_eq!(partial_bytes, size.min(HEAD_TAIL_BYTES * 2) as u64);
            assert_eq!(full_bytes, size as u64);
        }

        assert_eq!(FULL_HASH_BUFFER_BYTES, 256 * 1024);
    }
}
