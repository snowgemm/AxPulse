use std::collections::BTreeSet;
use std::ffi::CString;
use std::fs;
use std::mem::MaybeUninit;
use std::process::{Command, Stdio};
use std::thread;

use crate::config::{flag_on, log_msg};

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub(crate) struct BatInfo {
    pub(crate) level: Option<i32>,
    pub(crate) temp_tenths: Option<i32>,
    pub(crate) charging: bool,
}

pub(crate) fn run_quiet(prog: &str, args: &[&str]) -> bool {
    Command::new(prog)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

pub(crate) fn run_out(prog: &str, args: &[&str]) -> String {
    Command::new(prog)
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .map_or_else(
            |_| String::new(),
            |out| String::from_utf8_lossy(&out.stdout).into_owned(),
        )
}

/// Runs a short maintenance command asynchronously on a worker thread so the
/// child process is always reaped and never left as a zombie.
pub(crate) fn spawn_reaped(prog: &'static str, args: &'static [&'static str]) {
    let _ = thread::Builder::new()
        .name("ax-maint".to_owned())
        .stack_size(256 * 1024)
        .spawn(move || {
            let _ = run_quiet(prog, args);
        });
}

pub(crate) fn notify_sys(msg: &str) {
    let _ = run_quiet(
        "cmd",
        &["notification", "post", "-t", "AxPulse", "axpulse", msg],
    );
}

pub(crate) fn parse_bat_info(raw: &str) -> BatInfo {
    let mut info = BatInfo::default();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed == "AC powered: true"
            || trimmed == "USB powered: true"
            || trimmed == "Wireless powered: true"
        {
            info.charging = true;
        } else if let Some(rest) = trimmed.strip_prefix("level:") {
            info.level = rest.trim().parse::<i32>().ok();
        } else if let Some(rest) = trimmed.strip_prefix("temperature:") {
            info.temp_tenths = rest.trim().parse::<i32>().ok();
        }
    }
    info
}

pub(crate) fn get_bat_info() -> BatInfo {
    parse_bat_info(&run_out("dumpsys", &["battery"]))
}

pub(crate) fn parse_meminfo_free_pct(raw: &str) -> u32 {
    let mut total: u64 = 0;
    let mut avail: u64 = 0;
    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("MemTotal:") {
            total = rest
                .split_whitespace()
                .next()
                .and_then(|v| v.parse().ok())
                .unwrap_or(0);
        } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
            avail = rest
                .split_whitespace()
                .next()
                .and_then(|v| v.parse().ok())
                .unwrap_or(0);
        }
    }
    if total == 0 {
        return 100;
    }
    let pct = avail.saturating_mul(100) / total;
    u32::try_from(pct.min(100)).unwrap_or(100)
}

pub(crate) fn get_ram_free_pct() -> u32 {
    fs::read_to_string("/proc/meminfo").map_or(100, |raw| parse_meminfo_free_pct(&raw))
}

#[allow(clippy::unnecessary_cast)]
pub(crate) fn get_data_used_pct() -> Option<u32> {
    let cpath = CString::new("/data").ok()?;
    let mut st = MaybeUninit::<libc::statvfs>::zeroed();
    // SAFETY: `cpath` is NUL-terminated and `st` is valid writable memory.
    let rc = unsafe { libc::statvfs(cpath.as_ptr(), st.as_mut_ptr()) };
    if rc != 0 {
        return None;
    }
    // SAFETY: `statvfs` succeeded and initialized `st`.
    let st = unsafe { st.assume_init() };
    let total = st.f_blocks as u64;
    if total == 0 {
        return None;
    }
    let avail = st.f_bavail as u64;
    let used = total.saturating_sub(avail);
    let pct = used.saturating_mul(100) / total;
    u32::try_from(pct.min(100)).ok()
}

pub(crate) fn parse_screen_on(power_out: &str, policy_out: &str) -> bool {
    for line in power_out.lines() {
        if line.contains("mWakefulness=Awake") || line.contains("Display Power: state=ON") {
            return true;
        }
        if line.contains("mWakefulness=Asleep")
            || line.contains("mWakefulness=Dozing")
            || line.contains("Display Power: state=OFF")
        {
            return false;
        }
    }
    for line in policy_out.lines() {
        if line.contains("mAwake=true") || line.contains("mScreenOnFully=true") {
            return true;
        }
    }
    false
}

pub(crate) fn is_screen_on() -> bool {
    let pwr = run_out("dumpsys", &["power"]);
    for line in pwr.lines() {
        if line.contains("mWakefulness=Awake") || line.contains("Display Power: state=ON") {
            return true;
        }
        if line.contains("mWakefulness=Asleep")
            || line.contains("mWakefulness=Dozing")
            || line.contains("Display Power: state=OFF")
        {
            return false;
        }
    }
    let pol = run_out("dumpsys", &["window", "policy"]);
    parse_screen_on("", &pol)
}

pub(crate) fn detect_oem_mfr() -> String {
    run_out("getprop", &["ro.product.manufacturer"])
        .trim()
        .to_ascii_lowercase()
}

pub(crate) fn parse_max_hz(raw: &str) -> Option<&'static str> {
    let mut best: u32 = 0;
    for part in raw.split("fps=").skip(1) {
        let digits: String = part.chars().take_while(char::is_ascii_digit).collect();
        if let Ok(v) = digits.parse::<u32>() {
            if v > best {
                best = v;
            }
        }
    }
    if best >= 160 {
        Some("165.0")
    } else if best >= 140 {
        Some("144.0")
    } else if best >= 115 {
        Some("120.0")
    } else if best >= 85 {
        Some("90.0")
    } else if best >= 55 {
        Some("60.0")
    } else {
        None
    }
}

pub(crate) fn detect_max_hz() -> Option<&'static str> {
    parse_max_hz(&run_out("dumpsys", &["display"]))
}

pub(crate) fn force_off_rot_and_data() {
    let _ = run_quiet("cmd", &["netpolicy", "set", "restrict-background", "false"]);
    let _ = run_quiet(
        "settings",
        &["put", "system", "accelerometer_rotation", "0"],
    );
    let _ = run_quiet("settings", &["put", "system", "user_rotation", "0"]);
    if !run_quiet("wm", &["user-rotation", "lock", "0"]) {
        let _ = run_quiet("cmd", &["window", "set-user-rotation", "lock", "0"]);
    }
}

pub(crate) fn enforce_freeform_if_needed() {
    if !flag_on("freeform") {
        return;
    }
    for key in [
        "force_resizable_activities",
        "enable_freeform_support",
        "enable_non_resizable_multi_window",
        "enable_sizecompat_freeform",
    ] {
        if run_out("settings", &["get", "global", key]).trim() != "1" {
            let _ = run_quiet("settings", &["put", "global", key, "1"]);
        }
    }
}

pub(crate) fn apply_oem_hz(oem: &str, mode: &str, hz_opt: Option<&str>) {
    let hz_int = hz_opt.and_then(|h| h.split('.').next()).unwrap_or("");
    if oem.contains("xiaomi") || oem.contains("redmi") || oem.contains("poco") {
        if mode == "gaming" {
            let _ = run_quiet("settings", &["put", "system", "speed_mode", "1"]);
            let _ = run_quiet("settings", &["put", "secure", "speed_mode_enable", "1"]);
            if !hz_int.is_empty() {
                let _ = run_quiet("settings", &["put", "secure", "user_refresh_rate", hz_int]);
                let _ = run_quiet("settings", &["put", "secure", "miui_refresh_rate", hz_int]);
                let _ = run_quiet(
                    "settings",
                    &["put", "system", "thermal_limit_refresh_rate", hz_int],
                );
            }
        } else {
            let _ = run_quiet("settings", &["put", "system", "speed_mode", "0"]);
            let _ = run_quiet("settings", &["put", "secure", "speed_mode_enable", "0"]);
            let _ = run_quiet("settings", &["delete", "secure", "user_refresh_rate"]);
            let _ = run_quiet("settings", &["delete", "secure", "miui_refresh_rate"]);
            let _ = run_quiet(
                "settings",
                &["delete", "system", "thermal_limit_refresh_rate"],
            );
        }
    } else if oem.contains("samsung") {
        let (resp, trans, rate) = match mode {
            "gaming" => ("1", "1", "1"),
            "battery" => ("0", "1", "0"),
            _ => ("0", "0", "1"),
        };
        let _ = run_quiet(
            "settings",
            &["put", "global", "sem_enhanced_cpu_responsiveness", resp],
        );
        let _ = run_quiet("settings", &["put", "global", "enhanced_processing", resp]);
        let _ = run_quiet(
            "settings",
            &["put", "global", "accessibility_reduce_transparency", trans],
        );
        let _ = run_quiet("settings", &["put", "secure", "refresh_rate_mode", rate]);
    } else if oem.contains("oppo") || oem.contains("realme") || oem.contains("oneplus") {
        let v = if mode == "gaming" { "1" } else { "0" };
        let _ = run_quiet(
            "settings",
            &["put", "system", "high_performance_mode_on", v],
        );
        if mode == "gaming" && hz_int.parse::<u32>().unwrap_or(0) >= 90 {
            let _ = run_quiet(
                "settings",
                &["put", "secure", "oplus_customize_screen_refresh_rate", "0"],
            );
        }
    } else if oem.contains("vivo") || oem.contains("iqoo") {
        let v = if mode == "gaming" && !hz_int.is_empty() {
            hz_int
        } else if mode == "battery" {
            "60"
        } else {
            "1"
        };
        let _ = run_quiet(
            "settings",
            &["put", "system", "vivo_screen_refresh_rate_mode", v],
        );
    } else if oem.contains("tecno")
        || oem.contains("infinix")
        || oem.contains("itel")
        || oem.contains("transsion")
    {
        if mode == "gaming" && !hz_int.is_empty() {
            let _ = run_quiet("settings", &["put", "system", "tran_refresh_mode", hz_int]);
            let _ = run_quiet(
                "settings",
                &[
                    "put",
                    "system",
                    "last_tran_refresh_mode_in_refresh_setting",
                    hz_int,
                ],
            );
        } else if mode == "battery" {
            let _ = run_quiet("settings", &["put", "system", "tran_refresh_mode", "60"]);
            let _ = run_quiet(
                "settings",
                &[
                    "put",
                    "system",
                    "last_tran_refresh_mode_in_refresh_setting",
                    "60",
                ],
            );
        } else {
            let _ = run_quiet("settings", &["put", "system", "tran_refresh_mode", "0"]);
        }
    }
}

pub(crate) fn apply_profile_quick(prof: &str, oem: &str, max_hz: Option<&str>) {
    match prof {
        "battery" => {
            let _ = run_quiet("settings", &["put", "global", "disable_window_blurs", "1"]);
            let _ = run_quiet("settings", &["put", "system", "peak_refresh_rate", "60.0"]);
            let _ = run_quiet("settings", &["put", "system", "min_refresh_rate", "60.0"]);
            let _ = run_quiet("settings", &["put", "secure", "long_press_timeout", "300"]);
            let _ = run_quiet("settings", &["put", "system", "pointer_speed", "0"]);
            apply_oem_hz(oem, "battery", None);
        }
        "gaming" => {
            let _ = run_quiet("settings", &["put", "global", "disable_window_blurs", "1"]);
            if let Some(hz) = max_hz {
                let _ = run_quiet("settings", &["put", "system", "peak_refresh_rate", hz]);
                let _ = run_quiet("settings", &["put", "system", "min_refresh_rate", hz]);
            }
            let _ = run_quiet("settings", &["put", "secure", "long_press_timeout", "250"]);
            let _ = run_quiet("settings", &["put", "secure", "multi_press_timeout", "250"]);
            let _ = run_quiet("settings", &["put", "system", "pointer_speed", "3"]);
            apply_oem_hz(oem, "gaming", max_hz);
        }
        "lite" => {
            let _ = run_quiet("settings", &["put", "global", "disable_window_blurs", "1"]);
            let _ = run_quiet(
                "settings",
                &["put", "global", "accessibility_reduce_transparency", "1"],
            );
            let _ = run_quiet("settings", &["put", "system", "peak_refresh_rate", "60.0"]);
            let _ = run_quiet("settings", &["put", "system", "min_refresh_rate", "60.0"]);
            let _ = run_quiet("settings", &["put", "secure", "long_press_timeout", "250"]);
            let _ = run_quiet("settings", &["put", "system", "pointer_speed", "1"]);
            apply_oem_hz(oem, "battery", None);
        }
        _ => {
            let _ = run_quiet("settings", &["put", "global", "disable_window_blurs", "0"]);
            let _ = run_quiet("settings", &["delete", "system", "peak_refresh_rate"]);
            let _ = run_quiet("settings", &["delete", "system", "min_refresh_rate"]);
            let _ = run_quiet("settings", &["put", "secure", "long_press_timeout", "250"]);
            let _ = run_quiet("settings", &["put", "secure", "multi_press_timeout", "250"]);
            let _ = run_quiet("settings", &["put", "system", "pointer_speed", "2"]);
            apply_oem_hz(oem, "off", None);
        }
    }
    force_off_rot_and_data();
}

pub(crate) fn is_protected_bg(pkg: &str) -> bool {
    const EXACT: &[&str] = &[
        "com.android.systemui",
        "com.android.settings",
        "com.google.android.gms",
        "com.zing.zalo",
        "com.facebook.orca",
        "org.telegram.messenger",
        "com.whatsapp",
    ];
    if EXACT.contains(&pkg) {
        return true;
    }
    pkg.contains("aod")
        || pkg.contains("alwayson")
        || pkg.contains("oplus.nas")
        || pkg.contains("oplus.athena")
        || pkg.contains("heytap.accessory")
        || pkg.contains("axmanager")
        || pkg.contains("axeron")
}

pub(crate) fn is_valid_pkg_name(s: &str) -> bool {
    let Some(first) = s.bytes().next() else {
        return false;
    };
    if !first.is_ascii_lowercase() || !s.contains('.') {
        return false;
    }
    s.bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'.')
}

pub(crate) fn soft_trim_background() {
    let free_pct = get_ram_free_pct();
    if free_pct >= 30 {
        return;
    }
    let fg = run_out("dumpsys", &["window", "displays"]);
    let fg_line = fg
        .lines()
        .find(|line| line.contains("mCurrentFocus"))
        .unwrap_or("");
    let ps_out = run_out("ps", &["-A", "-o", "NAME"]);
    let mut pkgs = BTreeSet::new();
    for line in ps_out.lines().skip(1) {
        let name = line.trim();
        if is_valid_pkg_name(name) {
            pkgs.insert(name.to_owned());
        }
    }
    let mut trimmed = 0usize;
    for pkg in pkgs.into_iter().take(10) {
        if fg_line.contains(&pkg) || is_protected_bg(&pkg) {
            continue;
        }
        let _ = run_quiet("am", &["send-trim-memory", &pkg, "BACKGROUND"]);
        let _ = run_quiet("am", &["make-uid-idle", &pkg]);
        trimmed += 1;
    }
    if trimmed > 0 {
        log_msg(&format!(
            "Soft RAM trim triggered (free={free_pct}%, apps={trimmed})"
        ));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_battery_dump_charging_and_discharging() {
        let sample = "Current Battery Service state:\n  AC powered: false\n  USB powered: true\n  Wireless powered: false\n  level: 19\n  temperature: 412\n";
        let info = parse_bat_info(sample);
        assert!(info.charging);
        assert_eq!(info.level, Some(19));
        assert_eq!(info.temp_tenths, Some(412));

        let empty = parse_bat_info("garbage\nlevel: nope\n");
        assert!(!empty.charging);
        assert_eq!(empty.level, None);
        assert_eq!(empty.temp_tenths, None);
    }

    #[test]
    fn computes_meminfo_free_pct_safely() {
        let mem = "MemTotal:        8000000 kB\nMemFree:          500000 kB\nMemAvailable:    2000000 kB\n";
        assert_eq!(parse_meminfo_free_pct(mem), 25);
        assert_eq!(parse_meminfo_free_pct("MemTotal: 0 kB\n"), 100);
        assert_eq!(parse_meminfo_free_pct(""), 100);
    }

    #[test]
    fn parses_max_refresh_rate_buckets() {
        assert_eq!(
            parse_max_hz("mode={id=1, fps=60.0} mode={id=2, fps=90.0}"),
            Some("90.0")
        );
        assert_eq!(parse_max_hz("fps=120.00001"), Some("120.0"));
        assert_eq!(parse_max_hz("fps=165"), Some("165.0"));
        assert_eq!(parse_max_hz("no modes"), None);
    }

    #[test]
    fn detects_screen_state_with_policy_fallback() {
        assert!(parse_screen_on("  mWakefulness=Awake\n", ""));
        assert!(!parse_screen_on("  mWakefulness=Dozing\n", "mAwake=true"));
        assert!(parse_screen_on("", "  mScreenOnFully=true\n"));
        assert!(!parse_screen_on("", ""));
    }

    #[test]
    fn protects_critical_and_messaging_packages() {
        assert!(is_protected_bg("com.zing.zalo"));
        assert!(is_protected_bg("com.oplus.aod"));
        assert!(is_protected_bg("io.github.axmanager"));
        assert!(!is_protected_bg("com.example.shop"));
    }

    #[test]
    fn validates_android_package_names() {
        assert!(is_valid_pkg_name("com.tencent.ig"));
        assert!(!is_valid_pkg_name("NAME"));
        assert!(!is_valid_pkg_name("kworker/0:1"));
        assert!(!is_valid_pkg_name("singleword"));
    }
}
