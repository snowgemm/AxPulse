#!/system/bin/sh
CFG_DIR="/data/local/tmp/axpulse_engine"

ui_print "AxPulse Engine v2.1.1 · Installer"
ui_print "────────────────────────────"
ui_print ""

ui_print "[ 15%] Device Info"
MFR="$(getprop ro.product.manufacturer 2>/dev/null)"
MODEL="$(getprop ro.product.model 2>/dev/null)"
MARKET="$(getprop ro.vendor.oplus.market.name 2>/dev/null)"
[ -z "$MARKET" ] && MARKET="$(getprop ro.product.marketname 2>/dev/null)"
[ -z "$MARKET" ] && MARKET="$(getprop ro.product.odm.marketname 2>/dev/null)"
REL="$(getprop ro.build.version.release 2>/dev/null)"
SDK="$(getprop ro.build.version.sdk 2>/dev/null)"
PATCH="$(getprop ro.build.version.security_patch 2>/dev/null)"
SOC="$(getprop ro.soc.model 2>/dev/null)"
[ -z "$SOC" ] && SOC="$(getprop ro.board.platform 2>/dev/null)"
[ -z "$SOC" ] && SOC="$(getprop ro.hardware 2>/dev/null)"
ABI="$(getprop ro.product.cpu.abi 2>/dev/null)"
CORES="$(grep -c '^processor' /proc/cpuinfo 2>/dev/null)"
KERNEL="$(uname -r 2>/dev/null)"
RAM_T="$(awk '/^MemTotal:/ {printf "%.1f", $2/1048576}' /proc/meminfo 2>/dev/null)"
RAM_A="$(awk '/^MemAvailable:/ {printf "%.1f", $2/1048576}' /proc/meminfo 2>/dev/null)"
RAM_U="$(awk '/^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2} END {if (t>=a) printf "%.1f", (t-a)/1048576; else print "0.0"}' /proc/meminfo 2>/dev/null)"
SWP_T="$(awk '/^SwapTotal:/ {printf "%.1f", $2/1048576}' /proc/meminfo 2>/dev/null)"
SWP_U="$(awk '/^SwapTotal:/ {t=$2} /^SwapFree:/ {f=$2} END {if (t>=f) printf "%.1f", (t-f)/1048576; else print "0.0"}' /proc/meminfo 2>/dev/null)"
STG="$(df -h /data 2>/dev/null | awk 'END {if (NF>=4) print $4 "/" $2}')"
BAT_D="$(dumpsys battery 2>/dev/null)"
BAT_L="$(echo "$BAT_D" | grep -m1 'level:' | tr -dc '0-9')"
BAT_T="$(echo "$BAT_D" | grep -m1 'temperature:' | tr -dc '0-9')"
BAT_C="$(awk -v t="${BAT_T:-0}" 'BEGIN {printf "%.1f", t/10}')"

if [ -n "$MARKET" ] && [ "$MARKET" != "$MODEL" ]; then
    ui_print "├─ Model: ${MARKET} (${MODEL:-?})"
else
    ui_print "├─ Model: ${MFR:-Unknown} ${MODEL:-}"
fi
ui_print "├─ Android: ${REL:-?} (API ${SDK:-?}) · Patch ${PATCH:-?}"
ui_print "├─ SoC: ${SOC:-?} · ${CORES:-?} cores (${ABI:-?})"
ui_print "├─ Kernel: ${KERNEL:-?}"
ui_print "├─ RAM: ${RAM_U:-?} / ${RAM_T:-?} GB used (${RAM_A:-?} GB free)"
[ -n "$SWP_T" ] && [ "$SWP_T" != "0.0" ] && ui_print "├─ Swap: ${SWP_U:-0.0} / ${SWP_T} GB (ZRAM/Expansion)"
ui_print "├─ Storage: ${STG:-?} free"
ui_print "└─ Battery: ${BAT_L:-?}% · ${BAT_C:-?}°C"
ui_print ""

ui_print "[ 35%] Display"
MAX_HZ="$(dumpsys display 2>/dev/null | grep -oE 'fps=[0-9]+' | cut -d= -f2 | sort -nr | head -n1)"
RES="$(wm size 2>/dev/null | grep -m1 -E 'Override|Physical' | awk '{print $NF}')"
DENS="$(wm density 2>/dev/null | grep -m1 -E 'Override|Physical' | tr -dc '0-9')"
ui_print "├─ Resolution: ${RES:-auto} · Max ${MAX_HZ:-60}Hz"
ui_print "└─ Density: ${DENS:-auto} dpi"
ui_print ""

ui_print "[ 55%] Permissions"
set_perm_recursive "$MODPATH" 0 0 0755 0644
for script in service.sh action.sh uninstall.sh scan_games.sh; do
    set_perm "$MODPATH/$script" 0 0 0755
done
for binf in "$MODPATH"/bin/axpulsed-*; do
    [ -f "$binf" ] && set_perm "$binf" 0 0 0755
done
ui_print "└─ Module & scripts set to 0755"
ui_print ""

ui_print "[ 75%] Runtime Setup"
mkdir -p "$CFG_DIR" 2>/dev/null
MEM_KB="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo 2>/dev/null)"
if [ -n "$MEM_KB" ] && [ "$MEM_KB" -le 2600000 ] 2>/dev/null; then
    [ ! -f "$CFG_DIR/profile" ] && echo "lite" > "$CFG_DIR/profile" 2>/dev/null
    echo "0" > "$CFG_DIR/autoboost" 2>/dev/null
    echo "0" > "$CFG_DIR/autobright" 2>/dev/null
    echo "0" > "$CFG_DIR/automaint" 2>/dev/null
    echo "0" > "$CFG_DIR/autoshizuku" 2>/dev/null
elif [ ! -f "$CFG_DIR/profile" ] && [ -n "$MEM_KB" ] && [ "$MEM_KB" -le 4400000 ] 2>/dev/null; then
    echo "lite" > "$CFG_DIR/profile" 2>/dev/null
    echo "0" > "$CFG_DIR/autoboost" 2>/dev/null
fi
echo 0 > "$CFG_DIR/autonet" 2>/dev/null
if [ ! -f "$CFG_DIR/.migrated_v3" ]; then
    for fl in autoboost autodnd autonet autobright autolowbat autodoze automaint autoclean autocharge; do
        echo 0 > "$CFG_DIR/$fl" 2>/dev/null
    done
    cmd deviceidle unforce >/dev/null 2>&1
    settings delete global cached_apps_freezer >/dev/null 2>&1
    device_config delete activity_manager_native_boot use_freezer >/dev/null 2>&1
    device_config delete activity_manager max_cached_processes >/dev/null 2>&1
    device_config delete activity_manager max_empty_time_millis >/dev/null 2>&1
    settings put system high_performance_mode_on 0 >/dev/null 2>&1
    : > "$CFG_DIR/.migrated_v3"
fi
cmd netpolicy set restrict-background false >/dev/null 2>&1
settings put system accelerometer_rotation 0 >/dev/null 2>&1
wm user-rotation lock 0 >/dev/null 2>&1 || cmd window set-user-rotation lock 0 >/dev/null 2>&1
settings put system user_rotation 0 >/dev/null 2>&1
settings put global private_dns_mode off >/dev/null 2>&1
settings delete global private_dns_specifier >/dev/null 2>&1
cp "$MODPATH/scan_games.sh" "$CFG_DIR/scan_games.sh" 2>/dev/null
chmod 0755 "$CFG_DIR/scan_games.sh" 2>/dev/null
cp "$MODPATH/service.sh" "$CFG_DIR/service.sh" 2>/dev/null
chmod 0755 "$CFG_DIR/service.sh" 2>/dev/null
case "$ABI" in
    arm64-v8a*) [ -f "$MODPATH/bin/axpulsed-arm64" ] && cp "$MODPATH/bin/axpulsed-arm64" "$CFG_DIR/axpulsed" 2>/dev/null && chmod 0755 "$CFG_DIR/axpulsed" 2>/dev/null ;;
    armeabi-v7a*) [ -f "$MODPATH/bin/axpulsed-arm32" ] && cp "$MODPATH/bin/axpulsed-arm32" "$CFG_DIR/axpulsed" 2>/dev/null && chmod 0755 "$CFG_DIR/axpulsed" 2>/dev/null ;;
esac
ui_print "└─ Config staged & network defaults cleaned"
ui_print ""

ui_print "[ 90%] Game Scanner"
sh "$CFG_DIR/scan_games.sh" >/dev/null 2>&1
GCNT="$(wc -l < "$CFG_DIR/games.txt" 2>/dev/null | tr -dc '0-9')"
ui_print "└─ Detected: ${GCNT:-0} game(s)"
ui_print ""

settings put system accelerometer_rotation 0 >/dev/null 2>&1
wm user-rotation lock 0 >/dev/null 2>&1 || cmd window set-user-rotation lock 0 >/dev/null 2>&1
ui_print "[100%] Complete"
ui_print "└─ Open WebUI in AxManager to configure."
