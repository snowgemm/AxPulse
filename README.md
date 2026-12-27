# AxPulse Engine

Non-root (`UID 2000` / ADB / Shizuku / AxManager) Android tuning plugin with a static Rust background daemon (`axpulsed`) and a WebUI.

Built and tested around mid-range and low-RAM Android devices (such as Dimensity 800U / ColorOS 13 and Unisoc SC9863A / Android 14 Go) where every setting must stay reversible without root access.

## What It Does

- **One-shot boot tuning (`plugin/service.sh`)**: Snapshots stock settings to `/data/local/tmp/axpulse_engine/backup.env`, applies the selected profile (`balanced`, `gaming`, `battery`, `lite`), protects messaging apps from aggressive OEM kills, and exits with zero background processes if all automation flags are off.
- **Native Rust daemon (`axpulsed`)**: When any automation toggle is enabled, `service.sh` hands off via `exec` to a static `musl` Rust binary (`arm64-v8a` or `armeabi-v7a`). It sleeps on Linux `inotify` + `poll()` so toggle changes from the WebUI wake it immediately without polling every second. If no binary is present, `service.sh` falls back to its POSIX shell loop.
- **Game Boost with thermal guard**: Watches focused windows with strict package boundary matching (`pkg/`, `pkg `, `pkg}`), toggles Fixed Performance Mode, Wi-Fi Low-Latency, DND, and brightness lock, and pauses Fixed Performance at `>= 41.0°C` (resuming at `<= 38.5°C`).
- **Gentle memory and storage care**: Soft background RAM trim (`am send-trim-memory BACKGROUND` + `am make-uid-idle`) only runs when free RAM drops below 30%, excluding system UI, messaging apps, AOD, and AxManager. Idle `pm trim-caches` only runs when `/data` is at least 80% full.
- **100% stock restore**: Both the WebUI `Restore Stock` button and `plugin/uninstall.sh` revert backed-up `settings`, `device_config`, per-game overrides, ANGLE flags, hibernated/disabled apps, and User-0 uninstalled packages.

## Repository Layout

```text
.
├── axpulsed/                 # Static Rust daemon crate (libc only)
│   ├── .cargo/config.toml    # rust-lld static musl targets (arm64 + arm32)
│   ├── Cargo.toml            # Strict rustc/clippy lints + size release profile
│   ├── rustfmt.toml
│   └── src/
│       ├── main.rs           # CLI flags, signals, PID cleanup, event loop
│       ├── config.rs         # Atomic config I/O and log rotation
│       ├── sys.rs            # Pure parsers + Android shell/statvfs wrappers
│       ├── watcher.rs        # inotify + poll() with EINTR handling
│       └── daemon.rs         # Game hooks, thermal hysteresis, awake/asleep ticks
├── plugin/                   # Flashable AxManager plugin (scripts + WebUI)
├── .github/workflows/        # CI (fmt/clippy/test/shellcheck/build) & tag Release
├── build_termux.sh           # Native on-device Termux build script
├── CLAUDE.md                 # Engineering invariants and TDD rules
└── CHANGELOG.md
```

## Building

### Option 1: GitHub Actions (Recommended)

Push this repository to GitHub. The `CI` workflow checks formatting, Clippy (`-D warnings`), unit tests, POSIX shell syntax, `shellcheck`, and JS syntax, then cross-compiles both `axpulsed-arm64` and `axpulsed-arm32` using `rust-lld` and uploads `AxPulse_Engine_v2.1.1_Rust.zip`.

Pushing a version tag (for example `git tag v2.1.1 && git push origin v2.1.1`) triggers `Release` and publishes the ZIP with `SHA256SUMS.txt`.

### Option 2: On-Device in Termux

```bash
pkg install rust zip
bash build_termux.sh
```

## License

MIT — see [LICENSE](LICENSE).
