#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

for tool in cargo zip; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Missing required tool: $tool (install with: pkg install rust zip)" >&2
    exit 1
  fi
done

ARCH="$(uname -m)"
case "$ARCH" in
  aarch64|arm64) BIN_NAME="axpulsed-arm64" ;;
  armv7*|arm*) BIN_NAME="axpulsed-arm32" ;;
  *) echo "Unsupported arch: $ARCH" >&2; exit 1 ;;
esac

echo "Running unit tests..."
(cd axpulsed && cargo test)

echo "Building $BIN_NAME natively in Termux..."
(cd axpulsed && cargo build --release)

mkdir -p plugin/bin
cp axpulsed/target/release/axpulsed "plugin/bin/$BIN_NAME"
chmod 755 "plugin/bin/$BIN_NAME"

(cd plugin && zip -9 -r ../AxPulse_Engine_v2.1.1_Rust.zip .)
echo "Done: AxPulse_Engine_v2.1.1_Rust.zip ($BIN_NAME)"
