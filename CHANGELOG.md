# Changelog

All notable changes to AxPulse Engine are documented here.

## [2.1.1] - 2026-12-27

### Added
- Added an in-WebUI GitHub Releases updater card (`Cập nhật từ GitHub`) in the System tab: editable `owner/repo`, semver comparison against `v2.1.1`, release notes preview, direct `.zip` download to `/sdcard/Download/` via `curl` with automatic `SHA256SUMS.txt` verification (deletes corrupt downloads on mismatch), and clean browser/Download Manager fallback via `am start`.

## [2.1.0] - 2026-12-27

### Added
- Split `axpulsed` into `main.rs`, `config.rs`, `sys.rs`, `watcher.rs`, and `daemon.rs` with unit tests for battery parsing, meminfo math, refresh-rate buckets, screen state, package boundary matching, thermal hysteresis, and atomic writes.
- Added strict `[lints.rust]` and `[lints.clippy]` (`pedantic`, `unwrap_used`, `expect_used`, `panic`) plus `rustfmt.toml` and `.cargo/config.toml` (`rust-lld` static musl).
- Added GitHub Actions `ci.yml` and `release.yml`, Dependabot config, issue/PR templates, `CLAUDE.md`, `CONTRIBUTING.md`, `SECURITY.md`, and MIT `LICENSE`.

### Fixed
- `service.sh`: Fixed a compound `if` bug in the shell fallback where `autoboost` turned off `BOOST_ON` and `WIFI_LL` on every odd game tick.
- `service.sh`: Stopped existing `axpulsed` processes (not only `service.sh`) during restart to prevent duplicate daemons.
- `service.sh` & `customize.sh`: Staged the matching ABI `axpulsed` binary to `/data/local/tmp/axpulse_engine/axpulsed` and set `0755` permissions on `plugin/bin/*` so WebUI restarts always launch the Rust binary.
- `uninstall.sh`: Narrowed process termination from `*service.sh*` to `*axpulse_engine*service.sh*` so other modules are never touched.
- `action.sh` & `service.sh`: Switched `df /data` to `df -P /data` to avoid line-wrap parsing failures on long `/dev/block` paths.
- `scan_games.sh`: Trapped `INT` and `TERM` alongside `EXIT` to clean up lock and temp files reliably.
- `axpulsed`: Replaced detached `Command::spawn()` with a reaped worker thread (`spawn_reaped`) to avoid `<defunct>` zombie processes, switched file writes to atomic temp+rename, and handled `EINTR` in `poll()`.

## [2.0.1] - 2026-12-26

### Fixed
- Achieved full feature parity between `axpulsed` and `service.sh` (`enforce_freeform_if_needed`, OEM-aware `autolowbat`, 50-tick `fstrim` + ART cleanup).
- Switched GitHub Actions musl cross-linking to `rust-lld` + `+crt-static`.

## [2.0.0] - 2026-12-26

### Added
- Initial native Rust daemon (`axpulsed`) with `inotify` + `poll()` event-driven sleep and hybrid handoff from `service.sh`.

## [1.5.0] - 2026-12-26

### Added
- Pure POSIX shell optimization pass: zero-fork battery parser, adaptive sleep intervals, one-shot idle mode, `/data >= 80%` cache-trim gate, and ANGLE/`uninstalled.txt` restore in `uninstall.sh`.
