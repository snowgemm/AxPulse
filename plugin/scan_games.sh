#!/system/bin/sh
CFG_DIR="/data/local/tmp/axpulse_engine"
GAMES_FILE="$CFG_DIR/games.txt"
REMOVED_FILE="$CFG_DIR/removed_games.txt"
DETECTED_TMP="$CFG_DIR/detected.tmp"
CLEAN_TMP="$CFG_DIR/games_clean.tmp"
LOCK_DIR="$CFG_DIR/scan.lock"

mkdir -p "$CFG_DIR"
mkdir "$LOCK_DIR" 2>/dev/null || exit 0
trap 'rmdir "$LOCK_DIR" 2>/dev/null; rm -f "$DETECTED_TMP" "$CLEAN_TMP" "$CFG_DIR/user3.tmp"' EXIT INT TERM

[ -f "$GAMES_FILE" ] || : > "$GAMES_FILE"
[ -f "$REMOVED_FILE" ] || : > "$REMOVED_FILE"

BLOCK_RE='(^android\.|^com\.android\.|^com\.google\.|play\.games|gamebooster|gamepad|gametools|gfxtool|optimizer|booster|controller|keymapper|zalo|zing\.mp3|messenger|facebook|tiktok|shopee|lazada|telegram|whatsapp|cloudflare|warp)'

# Fast game detection via GameManagerService (avoids heavy multi-MB dumpsys package packages)
dumpsys game 2>/dev/null | grep -oE '[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+' | grep -vEi "$BLOCK_RE" | sort -u > "$DETECTED_TMP"

pm list packages -3 2>/dev/null | sed 's/^package://' | sort -u > "$CFG_DIR/user3.tmp"
if [ -s "$CFG_DIR/user3.tmp" ]; then
    grep -Fx -f "$CFG_DIR/user3.tmp" "$DETECTED_TMP" > "$CLEAN_TMP" 2>/dev/null
    mv "$CLEAN_TMP" "$DETECTED_TMP"
    grep -Fx -f "$CFG_DIR/user3.tmp" "$GAMES_FILE" > "$CLEAN_TMP" 2>/dev/null
    mv "$CLEAN_TMP" "$GAMES_FILE"
fi
rm -f "$CFG_DIR/user3.tmp"

SDK="$(getprop ro.build.version.sdk 2>/dev/null)"
while IFS= read -r pkg; do
    [ -z "$pkg" ] && continue
    grep -qxF "$pkg" "$REMOVED_FILE" && continue
    grep -qxF "$pkg" "$GAMES_FILE" && continue

    echo "$pkg" >> "$GAMES_FILE"
    dumpsys deviceidle whitelist +"$pkg" 2>/dev/null
    am set-standby-bucket "$pkg" active 2>/dev/null
    cmd appops set "$pkg" RUN_ANY_IN_BACKGROUND allow 2>/dev/null

    if [ -n "$SDK" ] && [ "$SDK" -ge 34 ] 2>/dev/null; then
        cmd game set --mode performance --downscale 0.85 "$pkg" 2>/dev/null
        device_config put game_overlay "$pkg" "mode=2,downscaleFactor=0.85,fps=0:mode=3,downscaleFactor=0.7,fps=30" 2>/dev/null
    elif [ -n "$SDK" ] && [ "$SDK" -eq 33 ] 2>/dev/null; then
        device_config put game_overlay "$pkg" "mode=2,downscaleFactor=0.85,fps=0:mode=3,downscaleFactor=0.7,fps=30" 2>/dev/null
        cmd game mode performance "$pkg" 2>/dev/null
    else
        cmd game downscale 0.85 "$pkg" 2>/dev/null
    fi
done < "$DETECTED_TMP"

sort -u "$GAMES_FILE" > "$CLEAN_TMP" && mv "$CLEAN_TMP" "$GAMES_FILE"
rm -f "$DETECTED_TMP"
