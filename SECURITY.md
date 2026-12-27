# Security Policy

## Scope

AxPulse Engine runs with Android shell privileges (`UID 2000` via ADB/Shizuku/AxManager) and never requests root (`UID 0`).

Issues in scope:
- Command injection in WebUI `Ax.exec` / `Ax.run` bridges or shell scripts.
- Unintended modification or deletion of files outside `/data/local/tmp/axpulse_engine`.
- Settings left un-restored after `uninstall.sh` or `restoreStock()`.

## Reporting

Please open a private security advisory on GitHub or report the issue with reproduction steps and your Android version.
