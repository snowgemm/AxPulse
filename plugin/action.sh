#!/system/bin/sh
CFG_DIR="/data/local/tmp/axpulse_engine"
PID_FILE="$CFG_DIR/service.pid"

avail_ram_mb() {
    kb="$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo 2>/dev/null)"
    echo $(( ${kb:-0} / 1024 ))
}

echo "AxPulse Engine v2.1.1 · Quick Boost"
echo "────────────────────────────"
echo ""

echo "[ 20%] Memory"
echo "├─ cmd: awk /proc/meminfo"
BEFORE_MB="$(avail_ram_mb)"
echo "└─ Available: ${BEFORE_MB} MB"
echo ""

echo "[ 40%] Background Daemon"
echo "├─ cmd: check service.pid"
DAEMON_PID="$(cat "$PID_FILE" 2>/dev/null)"
if [ -n "$DAEMON_PID" ] && grep -a -qE "axpulsed|service\.sh" "/proc/$DAEMON_PID/cmdline" 2>/dev/null; then
    echo "└─ Running (PID ${DAEMON_PID})"
elif [ "$(cat "$CFG_DIR/service.state" 2>/dev/null)" = "idle" ]; then
    echo "└─ One-shot mode (zero background daemon)"
else
    echo "└─ Stopped"
fi
echo ""

echo "[ 60%] App Cache"
DATA_PCT="$(df -P /data 2>/dev/null | awk 'NR==2{gsub(/%/,"",$5); print $5}')"
if [ -n "$DATA_PCT" ] && [ "$DATA_PCT" -ge 80 ] 2>/dev/null; then
    echo "├─ cmd: pm trim-caches 512M (/data ${DATA_PCT}% >= 80%)"
    pm trim-caches 512M >/dev/null 2>&1
    echo "└─ Trimmed"
else
    echo "└─ Skipped (/data ${DATA_PCT:-?}% healthy, preserving clean cache)"
fi
echo ""

echo "[ 80%] Idle Processes"
echo "├─ cmd: soft trim (BACKGROUND, excludes core/messaging/AxManager)"
FG_LINE="$(dumpsys window displays 2>/dev/null | grep -m1 'mCurrentFocus=')"
TRIMMED=0
for upkg in $(ps -A -o NAME 2>/dev/null | sed -nE '/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/p' | sort -u | head -n 16); do
    case "$FG_LINE" in *"$upkg"*) continue ;; esac
    case "$upkg" in com.android.systemui|com.android.settings|com.google.android.gms|com.zing.zalo|com.facebook.orca|org.telegram.messenger|com.whatsapp|*aod*|*alwayson*|*oplus.nas*|*oplus.athena*|*heytap.accessory*|*axmanager*|*axeron*) continue ;; esac
    am send-trim-memory "$upkg" BACKGROUND >/dev/null 2>&1
    am make-uid-idle "$upkg" >/dev/null 2>&1
    TRIMMED=$((TRIMMED + 1))
done
echo "└─ Soft-trimmed ${TRIMMED} background app(s)"
echo ""

echo "[ 90%] Game Scanner"
if [ -x "$CFG_DIR/scan_games.sh" ]; then
    echo "├─ cmd: sh scan_games.sh"
    sh "$CFG_DIR/scan_games.sh" >/dev/null 2>&1
    GCNT="$(wc -l < "$CFG_DIR/games.txt" 2>/dev/null | tr -dc '0-9')"
    echo "└─ Tracked: ${GCNT:-0} game(s)"
else
    echo "└─ Skipped"
fi
echo ""

AFTER_MB="$(avail_ram_mb)"
FREED=$(( AFTER_MB - BEFORE_MB ))
echo "[100%] Complete"
if [ "$FREED" -gt 0 ]; then
    echo "├─ RAM: ${BEFORE_MB} MB -> ${AFTER_MB} MB (+${FREED} MB)"
    cmd notification post -t "AxPulse" "axpulse" "Quick Boost: +${FREED} MB RAM (${AFTER_MB} MB free)" >/dev/null 2>&1
else
    echo "├─ RAM: ${AFTER_MB} MB available"
    cmd notification post -t "AxPulse" "axpulse" "Quick Boost done (${AFTER_MB} MB free)" >/dev/null 2>&1
fi
cmd netpolicy set restrict-background false >/dev/null 2>&1
settings put system accelerometer_rotation 0 >/dev/null 2>&1
wm user-rotation lock 0 >/dev/null 2>&1
ROT_CUR="$(settings get system accelerometer_rotation 2>/dev/null)"
ROT_LOG="$(grep 'ROTATION_FLIP' "$CFG_DIR/service.log" 2>/dev/null | tail -n 1)"
echo "├─ Auto-Rotate: ${ROT_CUR:-?} (0=Off, 1=On)"
[ -n "$ROT_LOG" ] && echo "├─ Guard: ${ROT_LOG}"
TOP_RAM="$(ps -A -o RSS,NAME 2>/dev/null | awk 'NR>1 && $1>30000 && $2 ~ /\./ {printf "%dMB %s\n", $1/1024, $2}' | sort -nr | head -n 3)"
if [ -n "$TOP_RAM" ]; then
    echo "├─ Top RAM:"
    echo "$TOP_RAM" | while IFS= read -r line; do echo "│  $line"; done
fi
echo "└─ Ready"
