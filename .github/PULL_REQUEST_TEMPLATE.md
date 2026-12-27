## What changed

- Describe the bug fix or feature in 2-4 bullets.

## Verification

- [ ] `cargo fmt --all -- --check`
- [ ] `cargo clippy --all-targets -- -D warnings`
- [ ] `cargo test`
- [ ] `sh -n plugin/*.sh` and `shellcheck`
- [ ] `node --check plugin/webroot/js/*.js`
- [ ] Verified zero `$` and zero NUL bytes inside WebUI `Ax.exec` / `Ax.run` strings
- [ ] Verified `restoreStock()` and `uninstall.sh` revert any new setting
