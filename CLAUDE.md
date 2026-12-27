# CLAUDE.md

Engineering rules for working on AxPulse Engine. Follow these before editing code or reporting results.

## Architecture

- `axpulsed/`: Native Rust daemon (`edition = 2021`, `libc` only, static `musl` builds for `arm64-v8a` and `armeabi-v7a`).
  - `src/main.rs`: CLI flags, POSIX signal handling, PID deduplication, main loop.
  - `src/config.rs`: Flag I/O, atomic temp+rename writes, UTC timestamp logging.
  - `src/sys.rs`: Pure parsers (`parse_bat_info`, `parse_meminfo_free_pct`, `parse_max_hz`, `parse_screen_on`) and `cmd`/`settings`/`dumpsys` wrappers.
  - `src/watcher.rs`: Linux `inotify_init1` + `poll()` sleep with `EINTR` handling and interruptible fallback.
  - `src/daemon.rs`: Game focus boundary matching, thermal hysteresis (`410` pause / `385` resume), awake/asleep ticks.
- `plugin/`: AxManager non-root (`UID 2000`) plugin. `service.sh` performs one-shot boot tuning, then hands off to `axpulsed` via `exec` if a matching binary exists, or falls back to the POSIX shell loop.
- `plugin/webroot/`: Static HTML/CSS/JS WebUI running inside AxManager's WebView.

## Non-Negotiable Invariants

1. **Zero `$` and zero NUL bytes in WebUI shell calls**: AxManager's `ksu.exec` bridge silently breaks on unescaped `$var`/`$(...)` and truncates on JS `\0`. Keep every `Ax.exec` / `Ax.run` string single-line, `$`-free, and NUL-free.
2. **Full stock reversibility**: Every `settings put`, `device_config put`, `cmd`, or package state change must have an exact reverse step in both `plugin/webroot/js/system.js` (`restoreStock()`) and `plugin/uninstall.sh`.
3. **No destructive background killing**: Never call `am kill-all`. Keep `pm trim-caches` gated to `/data >= 80%` in background maintenance.
4. **Rotation & data-saver guard**: Keep `force_off_rot_and_data` in `service.sh` and `axpulsed`, and `withRotationGuard` in `system.js`.
5. **No panics in daemon code**: Do not add `.unwrap()`, `.expect()`, or `panic!()` outside `#[cfg(test)]`.
6. **No zombie children**: Never spawn a child process in Rust and drop `Child` without reaping it; use `sys::spawn_reaped`.

## Development Workflow (Superpowers Discipline)

- **Write the test first (RED-GREEN-REFACTOR)**: Before fixing a parser, matcher, or state-machine bug in `axpulsed`, add a failing unit test in the owning module (`config.rs`, `sys.rs`, or `daemon.rs`), watch it fail, then implement the minimal fix.
- **Root-cause before patching**: Reproduce or trace the exact failing line before editing. Do not stack speculative workarounds.
- **Evidence before completion claims**: Never claim a build, lint, or test passed unless you actually ran the command in the current session. List what ran and what could not run.

## Local Verification Commands

```bash
cd axpulsed && cargo fmt --all -- --check && cargo clippy --all-targets -- -D warnings && cargo test
for f in plugin/*.sh; do sh -n "$f"; done
for f in plugin/webroot/js/*.js; do node --check "$f"; done
```
