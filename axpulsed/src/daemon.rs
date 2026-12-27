use std::path::Path;
use std::process;

use crate::config::{
    flag_on, log_msg, read_games, read_trimmed, trim_log, write_text_atomic, ACTIVE_FILE,
    PROFILE_FILE, SCAN_SCRIPT,
};
use crate::sys::{
    apply_profile_quick, detect_max_hz, detect_oem_mfr, enforce_freeform_if_needed,
    force_off_rot_and_data, get_bat_info, get_data_used_pct, notify_sys, run_out, run_quiet,
    soft_trim_background, spawn_reaped,
};

pub(crate) const THERMAL_PAUSE_TENTHS: i32 = 410;
pub(crate) const THERMAL_RESUME_TENTHS: i32 = 385;

#[derive(Debug, Default)]
pub(crate) struct GameHooks {
    pub(crate) boost_on: bool,
    pub(crate) wifi_ll: bool,
    pub(crate) dnd_by_us: bool,
    pub(crate) bright_saved: Option<String>,
}

#[derive(Debug, Default)]
pub(crate) struct PowerState {
    pub(crate) lowbat_active: bool,
    pub(crate) doze_forced: bool,
    pub(crate) coolchg_active: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ThermalAction {
    Pause,
    Resume,
    Hold,
}

pub(crate) fn evaluate_thermal_guard(boost_on: bool, temp_tenths: i32) -> ThermalAction {
    if boost_on && temp_tenths >= THERMAL_PAUSE_TENTHS {
        ThermalAction::Pause
    } else if !boost_on && temp_tenths <= THERMAL_RESUME_TENTHS {
        ThermalAction::Resume
    } else {
        ThermalAction::Hold
    }
}

pub(crate) fn match_focused_game(focus_lines: &str, games: &[String]) -> Option<String> {
    for pkg in games {
        if focus_lines.contains(&format!("{pkg}/"))
            || focus_lines.contains(&format!("{pkg} "))
            || focus_lines.contains(&format!("{pkg}}}"))
        {
            return Some(pkg.clone());
        }
    }
    None
}

#[derive(Debug)]
pub(crate) struct DaemonState {
    pub(crate) active_game: Option<String>,
    pub(crate) hooks: GameHooks,
    pub(crate) power: PowerState,
    pub(crate) screen_off_ticks: u32,
    pub(crate) maint_ticks: u32,
    pub(crate) game_ticks: u32,
    pub(crate) oem_mfr: String,
    pub(crate) max_hz: Option<&'static str>,
}

impl DaemonState {
    pub(crate) fn new() -> Self {
        Self {
            active_game: None,
            hooks: GameHooks::default(),
            power: PowerState::default(),
            screen_off_ticks: 0,
            maint_ticks: 0,
            game_ticks: 0,
            oem_mfr: detect_oem_mfr(),
            max_hz: detect_max_hz(),
        }
    }

    pub(crate) fn release_game_hooks(&mut self) {
        if self.hooks.boost_on {
            let _ = run_quiet(
                "cmd",
                &["power", "set-fixed-performance-mode-enabled", "false"],
            );
            self.hooks.boost_on = false;
        }
        if self.hooks.wifi_ll {
            let _ = run_quiet("cmd", &["wifi", "force-low-latency-mode", "disabled"]);
            let _ = run_quiet("cmd", &["wifi", "force-hi-perf-mode", "disabled"]);
            self.hooks.wifi_ll = false;
        }
        if self.hooks.dnd_by_us {
            let _ = run_quiet("cmd", &["notification", "set_dnd", "off"]);
            self.hooks.dnd_by_us = false;
        }
        if let Some(saved) = self.hooks.bright_saved.take() {
            let _ = run_quiet(
                "settings",
                &["put", "system", "screen_brightness_mode", &saved],
            );
        }
        force_off_rot_and_data();
    }

    pub(crate) fn cleanup_on_stop(&mut self) {
        self.release_game_hooks();
        if self.power.doze_forced || self.power.coolchg_active {
            let _ = run_quiet("cmd", &["deviceidle", "unforce"]);
            self.power.doze_forced = false;
            self.power.coolchg_active = false;
        }
        write_text_atomic(ACTIVE_FILE, "");
    }

    fn handle_game_enter(&mut self, pkg: &str) {
        write_text_atomic(ACTIVE_FILE, &format!("{pkg}\n"));
        self.active_game = Some(pkg.to_owned());
        self.game_ticks = 0;

        if flag_on("autoboost") {
            let temp = get_bat_info().temp_tenths;
            if match temp {
                None => true,
                Some(t) => t < THERMAL_PAUSE_TENTHS,
            } {
                let _ = run_quiet(
                    "cmd",
                    &["power", "set-fixed-performance-mode-enabled", "true"],
                );
                self.hooks.boost_on = true;
            }
            if !run_quiet("cmd", &["wifi", "force-low-latency-mode", "enabled"]) {
                let _ = run_quiet("cmd", &["wifi", "force-hi-perf-mode", "enabled"]);
            }
            self.hooks.wifi_ll = true;
        }
        if flag_on("autodnd") {
            let _ = run_quiet("cmd", &["notification", "set_dnd", "priority"]);
            self.hooks.dnd_by_us = true;
        }
        if flag_on("autobright") {
            let cur_bm = run_out("settings", &["get", "system", "screen_brightness_mode"]);
            if cur_bm.trim() == "1" {
                self.hooks.bright_saved = Some("1".to_owned());
                let _ = run_quiet(
                    "settings",
                    &["put", "system", "screen_brightness_mode", "0"],
                );
            }
        }
        force_off_rot_and_data();
        log_msg(&format!(
            "Game enter: {pkg} (boost={} dnd={})",
            u8::from(self.hooks.boost_on),
            u8::from(self.hooks.dnd_by_us)
        ));

        let mut tags = Vec::new();
        if self.hooks.boost_on {
            tags.push("FixedPerf");
        }
        if self.hooks.wifi_ll {
            tags.push("WiFi-LL");
        }
        if self.hooks.dnd_by_us {
            tags.push("DND");
        }
        if self.hooks.bright_saved.is_some() {
            tags.push("BrightLock");
        }
        let label = if tags.is_empty() {
            "Active".to_owned()
        } else {
            tags.join(" + ")
        };
        notify_sys(&format!("Game Boost: {pkg} ({label})"));
        trim_log();
    }

    fn handle_game_active(&mut self) {
        self.game_ticks = self.game_ticks.wrapping_add(1);
        if flag_on("autoboost") {
            if self.game_ticks % 2 == 0 {
                if let Some(temp) = get_bat_info().temp_tenths {
                    match evaluate_thermal_guard(self.hooks.boost_on, temp) {
                        ThermalAction::Pause => {
                            let _ = run_quiet(
                                "cmd",
                                &["power", "set-fixed-performance-mode-enabled", "false"],
                            );
                            self.hooks.boost_on = false;
                            log_msg(&format!("Thermal guard ({temp}): paused Fixed Performance"));
                            notify_sys("Running: cmd power fixed-perf false (>=41C)");
                        }
                        ThermalAction::Resume => {
                            let _ = run_quiet(
                                "cmd",
                                &["power", "set-fixed-performance-mode-enabled", "true"],
                            );
                            self.hooks.boost_on = true;
                        }
                        ThermalAction::Hold => {}
                    }
                }
            }
        } else {
            if self.hooks.boost_on {
                let _ = run_quiet(
                    "cmd",
                    &["power", "set-fixed-performance-mode-enabled", "false"],
                );
                self.hooks.boost_on = false;
            }
            if self.hooks.wifi_ll {
                let _ = run_quiet("cmd", &["wifi", "force-low-latency-mode", "disabled"]);
                let _ = run_quiet("cmd", &["wifi", "force-hi-perf-mode", "disabled"]);
                self.hooks.wifi_ll = false;
            }
        }
    }

    pub(crate) fn tick_awake(&mut self) -> i32 {
        self.screen_off_ticks = 0;
        if self.power.doze_forced || self.power.coolchg_active {
            let _ = run_quiet("cmd", &["deviceidle", "unforce"]);
            self.power.doze_forced = false;
            self.power.coolchg_active = false;
        }

        let want_game = flag_on("autoboost") || flag_on("autodnd") || flag_on("autobright");
        let games = if want_game { read_games() } else { Vec::new() };

        if !games.is_empty() {
            let focus_raw = run_out("dumpsys", &["window", "displays"]);
            let focus_lines: String = focus_raw
                .lines()
                .filter(|line| line.contains("mCurrentFocus=") || line.contains("mFocusedApp="))
                .take(4)
                .collect::<Vec<_>>()
                .join("\n");
            let found = match_focused_game(&focus_lines, &games);

            match (found, self.active_game.as_deref()) {
                (Some(pkg), None) => self.handle_game_enter(&pkg),
                (Some(pkg), cur) if cur != Some(pkg.as_str()) => self.handle_game_enter(&pkg),
                (Some(_), Some(_)) => self.handle_game_active(),
                (None, Some(prev)) => {
                    let prev_owned = prev.to_owned();
                    log_msg(&format!("Game exit: {prev_owned}"));
                    notify_sys("Shell idle · Game hooks released");
                    self.active_game = None;
                    write_text_atomic(ACTIVE_FILE, "");
                    self.release_game_hooks();
                }
                (None, None) => {}
            }
        } else if self.active_game.is_some() {
            self.active_game = None;
            write_text_atomic(ACTIVE_FILE, "");
            self.release_game_hooks();
        }

        self.maint_ticks = self.maint_ticks.wrapping_add(1);

        if self.maint_ticks % 10 == 0 {
            enforce_freeform_if_needed();
        }

        if self.maint_ticks % 10 == 0 && flag_on("autolowbat") {
            let bat = get_bat_info();
            if let Some(lvl) = bat.level {
                if !bat.charging
                    && self.active_game.is_none()
                    && lvl <= 20
                    && !self.power.lowbat_active
                {
                    self.power.lowbat_active = true;
                    apply_profile_quick("battery", &self.oem_mfr, self.max_hz);
                    log_msg(&format!("Low battery ({lvl}%): battery profile enabled"));
                    notify_sys(&format!("Low Battery ({lvl}%): 60Hz Saver ON"));
                } else if self.power.lowbat_active && (bat.charging || lvl >= 25) {
                    self.power.lowbat_active = false;
                    let prof = read_trimmed(PROFILE_FILE);
                    let target = if prof.is_empty() {
                        "balanced"
                    } else {
                        prof.as_str()
                    };
                    apply_profile_quick(target, &self.oem_mfr, self.max_hz);
                    log_msg("Low battery cleared: profile restored");
                    notify_sys(&format!("Running: restore profile (PID {})", process::id()));
                }
            }
        }

        if self.maint_ticks % 5 == 0 && self.active_game.is_none() && flag_on("autoclean") {
            soft_trim_background();
            if self.maint_ticks % 50 == 0 {
                spawn_reaped(
                    "sh",
                    &[
                        "-c",
                        "sm fstrim >/dev/null 2>&1; pm art cleanup >/dev/null 2>&1 || cmd otadexopt cleanup >/dev/null 2>&1",
                    ],
                );
            }
        }

        if read_trimmed(PROFILE_FILE) == "lite" {
            20_000
        } else if self.active_game.is_some() {
            15_000
        } else {
            12_000
        }
    }

    pub(crate) fn tick_asleep(&mut self) -> i32 {
        if self.active_game.is_some() {
            self.active_game = None;
            write_text_atomic(ACTIVE_FILE, "");
            self.release_game_hooks();
        }
        self.screen_off_ticks = self.screen_off_ticks.saturating_add(1);
        self.maint_ticks = self.maint_ticks.saturating_add(2);

        if flag_on("autocharge") && !self.power.coolchg_active && get_bat_info().charging {
            self.power.coolchg_active = true;
            let _ = run_quiet("cmd", &["deviceidle", "force-idle"]);
            log_msg("Cool charging enabled");
        }

        if flag_on("autodoze")
            && !self.power.doze_forced
            && self.screen_off_ticks >= 12
            && !get_bat_info().charging
        {
            self.power.doze_forced = true;
            let _ = run_quiet("cmd", &["deviceidle", "force-idle"]);
            log_msg("Deep Doze forced");
        }

        if flag_on("automaint") && self.maint_ticks >= 360 {
            self.maint_ticks = 0;
            if Path::new(SCAN_SCRIPT).exists() {
                let _ = run_quiet("sh", &[SCAN_SCRIPT]);
            }
            if get_data_used_pct().is_some_and(|pct| pct >= 80) {
                let _ = run_quiet("pm", &["trim-caches", "512M"]);
            }
            let _ = run_quiet("sm", &["fstrim"]);
            if !run_quiet("pm", &["art", "cleanup"]) {
                let _ = run_quiet("cmd", &["otadexopt", "cleanup"]);
            }
            log_msg("Idle maintenance finished");
            trim_log();
        }

        if self.power.doze_forced || (!flag_on("autodoze") && !flag_on("autocharge")) {
            self.maint_ticks = self.maint_ticks.saturating_add(7);
            45_000
        } else {
            10_000
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_game_package_on_strict_boundaries() {
        let games = vec!["com.game".to_owned(), "com.tencent.ig".to_owned()];
        let false_match = "mCurrentFocus=Window{123 u0 com.game.pro/com.game.pro.MainActivity}";
        assert_eq!(match_focused_game(false_match, &games), None);

        let slash_match =
            "mCurrentFocus=Window{123 u0 com.tencent.ig/com.epicgames.ue4.GameActivity}";
        assert_eq!(
            match_focused_game(slash_match, &games),
            Some("com.tencent.ig".to_owned())
        );

        let brace_match = "mCurrentFocus=Window{123 u0 com.game}";
        assert_eq!(
            match_focused_game(brace_match, &games),
            Some("com.game".to_owned())
        );
    }

    #[test]
    fn enforces_thermal_guard_hysteresis() {
        assert_eq!(evaluate_thermal_guard(true, 410), ThermalAction::Pause);
        assert_eq!(evaluate_thermal_guard(true, 409), ThermalAction::Hold);
        assert_eq!(evaluate_thermal_guard(false, 395), ThermalAction::Hold);
        assert_eq!(evaluate_thermal_guard(false, 385), ThermalAction::Resume);
        assert_eq!(evaluate_thermal_guard(true, 380), ThermalAction::Hold);
    }
}
