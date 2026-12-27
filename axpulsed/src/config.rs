use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::process;
use std::time::{SystemTime, UNIX_EPOCH};

pub(crate) const VERSION: &str = env!("CARGO_PKG_VERSION");
pub(crate) const CFG_DIR: &str = "/data/local/tmp/axpulse_engine";
pub(crate) const LOG_FILE: &str = "/data/local/tmp/axpulse_engine/service.log";
pub(crate) const GAMES_FILE: &str = "/data/local/tmp/axpulse_engine/games.txt";
pub(crate) const PROFILE_FILE: &str = "/data/local/tmp/axpulse_engine/profile";
pub(crate) const ACTIVE_FILE: &str = "/data/local/tmp/axpulse_engine/active_game";
pub(crate) const PID_FILE: &str = "/data/local/tmp/axpulse_engine/service.pid";
pub(crate) const STATE_FILE: &str = "/data/local/tmp/axpulse_engine/service.state";
pub(crate) const SCAN_SCRIPT: &str = "/data/local/tmp/axpulse_engine/scan_games.sh";

pub(crate) const DAEMON_FLAGS: &[&str] = &[
    "autoboost",
    "autodnd",
    "autobright",
    "autolowbat",
    "autodoze",
    "autoclean",
    "autocharge",
    "automaint",
    "freeform",
];

pub(crate) fn read_trimmed(path: &str) -> String {
    fs::read_to_string(path).map_or_else(|_| String::new(), |s| s.trim().to_owned())
}

pub(crate) fn flag_on(name: &str) -> bool {
    let path = format!("{CFG_DIR}/{name}");
    read_trimmed(&path) == "1"
}

pub(crate) fn write_text_atomic(path: &str, content: &str) {
    let tmp = format!("{path}.tmp.{}", process::id());
    if fs::write(&tmp, content).is_ok() {
        if fs::rename(&tmp, path).is_ok() {
            return;
        }
        let _ = fs::remove_file(&tmp);
    }
    let _ = fs::write(path, content);
}

pub(crate) fn parse_games_list(raw: &str) -> Vec<String> {
    raw.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_owned)
        .collect()
}

pub(crate) fn read_games() -> Vec<String> {
    fs::read_to_string(GAMES_FILE).map_or_else(|_| Vec::new(), |raw| parse_games_list(&raw))
}

pub(crate) fn has_any_daemon_task() -> bool {
    DAEMON_FLAGS.iter().any(|name| flag_on(name))
}

pub(crate) fn format_hms_utc(secs: u64) -> String {
    let h = (secs / 3600) % 24;
    let m = (secs / 60) % 60;
    let s = secs % 60;
    format!("{h:02}:{m:02}:{s:02}")
}

pub(crate) fn log_msg(msg: &str) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    let ts = format_hms_utc(secs);
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(LOG_FILE) {
        let _ = writeln!(f, "[{ts}] {msg}");
    }
}

pub(crate) fn trim_log() {
    let Ok(content) = fs::read_to_string(LOG_FILE) else {
        return;
    };
    let lines: Vec<&str> = content.lines().collect();
    if lines.len() > 150 {
        let kept = lines[lines.len() - 80..].join("\n") + "\n";
        write_text_atomic(LOG_FILE, &kept);
    }
}

pub(crate) fn ensure_cfg_dir() {
    if !Path::new(CFG_DIR).exists() {
        let _ = fs::create_dir_all(CFG_DIR);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_games_ignoring_blank_lines() {
        let raw = "com.tencent.ig\n\n  com.dts.freefireth  \n\r\ncom.miHoYo.GenshinImpact\n";
        assert_eq!(
            parse_games_list(raw),
            vec![
                "com.tencent.ig",
                "com.dts.freefireth",
                "com.miHoYo.GenshinImpact",
            ]
        );
    }

    #[test]
    fn formats_utc_hms_wrapping_days() {
        assert_eq!(format_hms_utc(0), "00:00:00");
        assert_eq!(format_hms_utc(3661), "01:01:01");
        assert_eq!(format_hms_utc(86_400 + 7325), "02:02:05");
    }

    #[test]
    fn atomic_write_round_trips() {
        let p = format!("/tmp/axpulsed_test_atomic_{}.txt", process::id());
        write_text_atomic(&p, "balanced");
        assert_eq!(read_trimmed(&p), "balanced");
        write_text_atomic(&p, "gaming");
        assert_eq!(read_trimmed(&p), "gaming");
        let _ = fs::remove_file(&p);
    }
}
