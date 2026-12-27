#![cfg_attr(test, allow(clippy::unwrap_used, clippy::expect_used))]

mod config;
mod daemon;
mod sys;
mod watcher;

use std::env;
use std::fs;
use std::process;
use std::sync::atomic::{AtomicBool, Ordering};

use crate::config::{
    ensure_cfg_dir, has_any_daemon_task, log_msg, read_trimmed, write_text_atomic, CFG_DIR,
    PID_FILE, STATE_FILE, VERSION,
};
use crate::daemon::DaemonState;
use crate::sys::is_screen_on;
use crate::watcher::{sleep_interruptible, InotifyWatcher};

static RUNNING: AtomicBool = AtomicBool::new(true);

extern "C" fn handle_signal(_sig: libc::c_int) {
    RUNNING.store(false, Ordering::SeqCst);
}

fn install_signals() {
    // SAFETY: `handle_signal` only performs an async-signal-safe atomic store.
    unsafe {
        let handler = handle_signal as *const () as libc::sighandler_t;
        libc::signal(libc::SIGTERM, handler);
        libc::signal(libc::SIGINT, handler);
    }
}

fn stop_existing_daemons(my_pid: u32) {
    let Ok(entries) = fs::read_dir("/proc") else {
        return;
    };
    for entry in entries.flatten() {
        let fname = entry.file_name();
        let Ok(pid) = fname.to_string_lossy().parse::<u32>() else {
            continue;
        };
        if pid == my_pid {
            continue;
        }
        let Ok(cmd_bytes) = fs::read(entry.path().join("cmdline")) else {
            continue;
        };
        let cmdline = String::from_utf8_lossy(&cmd_bytes);
        if cmdline.contains("axpulsed")
            || (cmdline.contains("axpulse_engine") && cmdline.contains("service.sh"))
        {
            if let Ok(raw_pid) = i32::try_from(pid) {
                // SAFETY: `raw_pid` is a positive PID read from `/proc`.
                unsafe {
                    libc::kill(raw_pid, libc::SIGTERM);
                }
            }
        }
    }
}

fn main() {
    let mut args = env::args().skip(1);
    if let Some(arg) = args.next() {
        match arg.as_str() {
            "--version" | "-V" => {
                println!("axpulsed {VERSION}");
                return;
            }
            "--help" | "-h" => {
                println!("axpulsed {VERSION} - AxPulse Engine non-root Android daemon");
                println!("Usage: axpulsed [--version | --help]");
                return;
            }
            _ => {}
        }
    }

    ensure_cfg_dir();
    if read_trimmed(&format!("{CFG_DIR}/enabled")) == "0" {
        return;
    }

    install_signals();
    let my_pid = process::id();
    stop_existing_daemons(my_pid);
    write_text_atomic(PID_FILE, &format!("{my_pid}\n"));

    if !has_any_daemon_task() {
        write_text_atomic(STATE_FILE, "idle\n");
        if read_trimmed(PID_FILE) == my_pid.to_string() {
            let _ = fs::remove_file(PID_FILE);
        }
        return;
    }

    write_text_atomic(STATE_FILE, "running\n");
    log_msg(&format!("axpulsed v{VERSION} active (PID {my_pid})"));

    let watcher = InotifyWatcher::new(CFG_DIR);
    let mut state = DaemonState::new();

    while RUNNING.load(Ordering::Relaxed) {
        if read_trimmed(&format!("{CFG_DIR}/enabled")) == "0" {
            log_msg("axpulsed stopping (enabled=0)");
            break;
        }
        if !has_any_daemon_task() {
            write_text_atomic(STATE_FILE, "idle\n");
            log_msg("axpulsed entering idle (all daemon flags off)");
            break;
        }

        let sleep_ms = if is_screen_on() {
            state.tick_awake()
        } else {
            state.tick_asleep()
        };

        if let Some(ref w) = watcher {
            w.wait_ms(sleep_ms, &RUNNING);
        } else {
            sleep_interruptible(sleep_ms, &RUNNING);
        }
    }

    state.cleanup_on_stop();
    if read_trimmed(PID_FILE) == my_pid.to_string() {
        let _ = fs::remove_file(PID_FILE);
    }
}
