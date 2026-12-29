//! How much of the machine is in use, as Linux says in `/proc`. In a container that still tells
//! of the whole machine, and `/sys/fs/cgroup` what the container may use of it.
use std::ffi::CString;
use std::fs;
use std::os::unix::ffi::OsStrExt;
use std::path::Path;
use std::time::Instant;

const TICKS_A_SECOND: f64 = 100.0;

/// Shares are of what there is, up to 1. None where the machine does not say.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Load {
    pub cpu: Option<f64>,
    pub memory: Option<f64>,
    pub memory_bytes: Option<i64>,
    pub machine_cpu: Option<f64>,
    pub machine_memory: Option<f64>,
    pub disk: Option<f64>,
    pub disk_free_bytes: Option<i64>,
}

/// Processor time so far, to compare the next with.
struct Spent {
    at: Instant,
    own_seconds: Option<f64>,
    /// Of the whole machine: busy, and all
    ticks: Option<(f64, f64)>,
}

impl Spent {
    fn now() -> Self {
        Self {
            at: Instant::now(),
            own_seconds: read("/proc/self/stat").and_then(|text| own_seconds(&text)),
            ticks: read("/proc/stat").and_then(|text| machine_ticks(&text)),
        }
    }
}

pub struct Gauge {
    before: Spent,
}

impl Gauge {
    pub fn new() -> Self {
        Self { before: Spent::now() }
    }

    /// Of the time since it was last read.
    pub fn read(&mut self, folder: &Path) -> Load {
        let now = Spent::now();
        let before = std::mem::replace(&mut self.before, now);
        let now = &self.before;
        let processors = read("/sys/fs/cgroup/cpu.max")
            .and_then(|text| allowed_processors(&text))
            .or_else(|| std::thread::available_parallelism().ok().map(|count| count.get() as f64))
            .unwrap_or(1.0);
        let elapsed = now.at.duration_since(before.at).as_secs_f64() * processors;
        let cpu = now.own_seconds.zip(before.own_seconds).map(|(now, before)| (now - before) / elapsed);
        let machine_cpu = now
            .ticks
            .zip(before.ticks)
            .filter(|(now, before)| now.1 > before.1)
            .map(|(now, before)| (now.0 - before.0) / (now.1 - before.1));

        let memory_bytes = read("/proc/self/status")
            .and_then(|text| kilobytes(&text, "VmRSS:"))
            .map(|kilobytes| kilobytes * 1024);
        let machine = read("/proc/meminfo").unwrap_or_default();
        let total = kilobytes(&machine, "MemTotal:");
        let available = kilobytes(&machine, "MemAvailable:");
        // Says "max" where there is no limit
        let limit = read("/sys/fs/cgroup/memory.max").and_then(|text| text.trim().parse::<i64>().ok());
        let limit = limit.or(total.map(|kilobytes| kilobytes * 1024));
        let disk = disk_bytes(folder);

        Load {
            cpu: cpu.map(share),
            memory: memory_bytes.zip(limit).map(|(used, limit)| share(used as f64 / limit as f64)),
            memory_bytes,
            machine_cpu: machine_cpu.map(share),
            machine_memory: total
                .zip(available)
                .map(|(total, available)| share(1.0 - available as f64 / total as f64)),
            disk: disk.map(|(free, all)| share(1.0 - free as f64 / all as f64)),
            disk_free_bytes: disk.map(|(free, _)| free),
        }
    }
}

fn read(path: &str) -> Option<String> {
    fs::read_to_string(path).ok()
}

/// Rounded, as nobody needs more of it.
fn share(value: f64) -> f64 {
    (value.clamp(0.0, 1.0) * 1000.0).round() / 1000.0
}

/// The name in it may hold spaces and brackets, so it is read from after that.
fn own_seconds(stat: &str) -> Option<f64> {
    let mut numbers = stat.rsplit_once(')')?.1.split_whitespace().skip(11);
    let mut next = || numbers.next()?.parse::<f64>().ok();

    Some((next()? + next()?) / TICKS_A_SECOND)
}

fn machine_ticks(stat: &str) -> Option<(f64, f64)> {
    let line = stat.lines().next()?.strip_prefix("cpu ")?;
    // Those after the eighth are counted in the first two already
    let ticks: Vec<f64> = line.split_whitespace().take(8).filter_map(|number| number.parse().ok()).collect();
    let all: f64 = ticks.iter().sum();
    // Idle, and waiting for a disk
    let idle: f64 = ticks.iter().skip(3).take(2).sum();

    (ticks.len() >= 5).then_some((all - idle, all))
}

fn allowed_processors(limit: &str) -> Option<f64> {
    let (most, period) = limit.trim().split_once(' ')?;

    Some(most.parse::<f64>().ok()? / period.parse::<f64>().ok()?)
}

fn kilobytes(text: &str, name: &str) -> Option<i64> {
    let line = text.lines().find_map(|line| line.strip_prefix(name))?;

    line.split_whitespace().next()?.parse().ok()
}

/// What is free on the disk with that folder, and all there is.
// Their types are others on other systems
#[allow(clippy::unnecessary_cast)]
fn disk_bytes(folder: &Path) -> Option<(i64, i64)> {
    let folder = CString::new(folder.as_os_str().as_bytes()).ok()?;
    // SAFETY: it is plain numbers, for which zeros are good
    let mut about: libc::statvfs = unsafe { std::mem::zeroed() };
    // SAFETY: the name ends with a zero, and both outlive the call
    let is_known = unsafe { libc::statvfs(folder.as_ptr(), &mut about) } == 0;
    let bytes = |blocks: u64| (blocks * about.f_frsize as u64) as i64;

    (is_known && about.f_blocks > 0).then(|| (bytes(about.f_bavail as u64), bytes(about.f_blocks as u64)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_what_linux_says() {
        let stat = "7 (com) bat) S 1 7 7 0 -1 4194560 100 0 0 0 250 50 0 0 20 0 9 0 1000 1 2";
        assert_eq!(own_seconds(stat), Some(3.0));
        assert_eq!(
            machine_ticks("cpu  10 0 20 60 10 0 0 0 5 0\ncpu0 1 2 3"),
            Some((30.0, 100.0)),
            "guests are among the users"
        );
        assert_eq!(allowed_processors("150000 100000\n"), Some(1.5));
        assert_eq!(allowed_processors("max 100000\n"), None);
        assert_eq!(kilobytes("MemTotal:  2048 kB\nMemFree: 1 kB", "MemFree:"), Some(1));
        assert_eq!(kilobytes("", "MemFree:"), None);
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn knows_how_this_machine_fares() {
        let mut gauge = Gauge::new();
        let begin = Instant::now();
        while begin.elapsed().as_millis() < 300 {
            std::hint::spin_loop();
        }
        let load = gauge.read(&std::env::temp_dir());

        assert!(load.cpu.unwrap() > 0.0);
        assert!(load.memory_bytes.unwrap() > 1024 * 1024);
        assert!(
            [load.memory, load.machine_cpu, load.machine_memory, load.disk]
                .iter()
                .all(|share| share.is_some_and(|share| (0.0..=1.0).contains(&share)))
        );
    }
}
