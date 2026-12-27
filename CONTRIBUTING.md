# Contributing

## Rules Before Opening a PR

1. Keep every change non-root (`UID 2000`) and reversible. Any setting modified at runtime must be restored in `plugin/uninstall.sh` and `plugin/webroot/js/system.js`.
2. In `plugin/webroot/js/`, never put `$` or NUL bytes inside `Ax.exec` or `Ax.run` shell commands.
3. In `axpulsed/`, add unit tests for any parser, matcher, or state transition you change, and avoid `.unwrap()` / `.expect()` / `panic!()` outside tests.

## Running Checks

```bash
cd axpulsed
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test
```

```bash
for f in plugin/*.sh; do sh -n "$f"; done
for f in plugin/webroot/js/*.js; do node --check "$f"; done
```
