//! Names the rules by what they are written in, so that a recording can say which ones
//! it was flown by: flown again by others, it goes another way.
use std::path::{Path, PathBuf};
use std::{fs, io};

const LOCK: &str = "../../Cargo.lock";
/// How large the jet is to a radar.
const ECHO: &str = "rcs/jet.rcs";
/// Another version of these can round another way: the sines, the turns, the air and the echoes.
const ROUNDING: [&str; 4] = ["glam", "libm", "aeronautic-flight-data", "aeronautic-radar-cross-section"];

fn files_in(folder: &Path, found: &mut Vec<PathBuf>) -> io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let path = entry?.path();

        if path.is_dir() {
            files_in(&path, found)?;
        } else {
            found.push(path);
        }
    }

    Ok(())
}

fn main() -> io::Result<()> {
    let mut files = Vec::new();

    for folder in ["src", "flight", "ground"] {
        println!("cargo::rerun-if-changed={folder}");
        files_in(Path::new(folder), &mut files)?;
    }

    println!("cargo::rerun-if-changed={ECHO}");
    files.push(ECHO.into());
    files.sort();
    // FNV-1a: it only has to tell them apart
    let mut hash = 0xcbf2_9ce4_8422_2325_u64;
    let mut add = |bytes: &[u8]| {
        for byte in bytes {
            hash = (hash ^ u64::from(*byte)).wrapping_mul(0x0100_0000_01b3);
        }
    };

    for file in files {
        add(&fs::read(file)?);
    }

    println!("cargo::rerun-if-changed={LOCK}");
    for package in fs::read_to_string(LOCK)?
        .split("[[package]]")
        .filter(|package| ROUNDING.iter().any(|name| package.contains(&format!("name = \"{name}\""))))
    {
        add(package.trim().as_bytes());
    }

    println!("cargo::rustc-env=RULES={hash:016x}");

    Ok(())
}
