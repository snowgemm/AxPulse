#!/system/bin/sh
MODDIR="${0%/*}"
CFG_DIR="/data/local/tmp/axpulse_engine"
LOG="$CFG_DIR/service.log"

BACKUP_FILE="$CFG_DIR/backup.env"
GAMES_FILE="$CFG_DIR/games.txt"
FROZEN_FILE="$CFG_DIR/frozen.txt"
DISABLED_FILE="$CFG_DIR/disabled.txt"
PROFILE_FILE="$CFG_DIR/profile"
ACTIVE_FILE="$CFG_DIR/active_game"
PID_FILE="$CFG_DIR/service.pid"

read_val() {
    [ -r "$1" ] || return 1
    IFS= read -r _rv < "$1" 2>/dev/null || return 1
    printf '%s' "$_rv"
}

flag_on() {
    [ -r "$CFG_DIR/$1" ] || return 1
    IFS= read -r _fv < "$CFG_DIR/$1" 2>/dev/null || return 1
    [ "$_fv" = "1" ]
}

init_flag() {
    [ -f "$CFG_DIR/$1" ] || echo "$2" > "$CFG_DIR/$1"
}

log_msg() {
    echo "[$(date '+%H:%M:%S')] $1" >> "$LOG"
}

notify_sys() {
    cmd notification post -t "AxPulse" "axpulse" "$1" >/dev/null 2>&1
}

trim_log() {
    [ -f "$LOG" ] || return
    lines="$(wc -l < "$LOG" 2>/dev/null)"
    if [ -n "$lines" ] && [ "$lines" -gt 150 ] 2>/dev/null; then
        tail -n 80 "$LOG" > "${LOG}.tmp" 2>/dev/null && mv "${LOG}.tmp" "$LOG" 2>/dev/null
    fi
}

while [ "$(getprop sys.boot_completed)" != "1" ]; do
    sleep 2
done

mkdir -p "$CFG_DIR"
rmdir "$CFG_DIR/scan.lock" 2>/dev/null

# Terminate any previous or orphaned daemon instance
for pdir in /proc/[0-9]*; do
    pid="${pdir#/proc/}"
    [ "$pid" = "$$" ] && continue
    [ -r "$pdir/cmdline" ] || continue
    case "$(tr '\0' ' ' < "$pdir/cmdline" 2>/dev/null)" in
        *axpulsed*|*axpulse_engine*service.sh*) kill "$pid" 2>/dev/null ;;
    esac
done
if [ -f "$PID_FILE" ]; then
    old_pid="$(read_val "$PID_FILE")"
    if [ -n "$old_pid" ] && [ "$old_pid" != "$$" ] && [ -r "/proc/$old_pid/cmdline" ]; then
        case "$(tr '\0' ' ' < "/proc/$old_pid/cmdline" 2>/dev/null)" in
            *axpulsed*|*service.sh*) kill "$old_pid" 2>/dev/null ;;
        esac
    fi
fi
echo "$$" > "$PID_FILE"
echo "$MODDIR/service.sh" > "$CFG_DIR/service.path"

[ -f "$GAMES_FILE" ] || : > "$GAMES_FILE"
[ -f "$FROZEN_FILE" ] || : > "$FROZEN_FILE"
[ -f "$DISABLED_FILE" ] || : > "$DISABLED_FILE"
[ -f "$PROFILE_FILE" ] || echo "balanced" > "$PROFILE_FILE"
init_flag enabled 1
if [ "$(read_val "$CFG_DIR/enabled")" = "0" ]; then
    log_msg "Engine paused (enabled=0)."
    [ "$(read_val "$PID_FILE")" = "$$" ] && rm -f "$PID_FILE"
    exit 0
fi

init_flag autoboost 0
init_flag autodnd 0
echo 0 > "$CFG_DIR/autonet"
cmd netpolicy set restrict-background false >/dev/null 2>&1
settings put system accelerometer_rotation 0 >/dev/null 2>&1
wm user-rotation lock 0 >/dev/null 2>&1 || cmd window set-user-rotation lock 0 >/dev/null 2>&1
settings put system user_rotation 0 >/dev/null 2>&1
init_flag autobright 0
init_flag autolowbat 0
init_flag autodoze 0
init_flag automaint 0
init_flag autoclean 0
init_flag autocharge 0
init_flag autoshizuku 1
init_flag freeform 0
init_flag forcemaxhz 0
: > "$ACTIVE_FILE"

detect_max_hz() {
    hz="$(dumpsys display 2>/dev/null | grep -oE 'fps=[0-9]+' | cut -d= -f2 | sort -nr | head -n1)"
    [ -n "$hz" ] || return
    if [ "$hz" -ge 160 ] 2>/dev/null; then echo "165.0"
    elif [ "$hz" -ge 140 ] 2>/dev/null; then echo "144.0"
    elif [ "$hz" -ge 115 ] 2>/dev/null; then echo "120.0"
    elif [ "$hz" -ge 85 ] 2>/dev/null; then echo "90.0"
    elif [ "$hz" -ge 55 ] 2>/dev/null; then echo "60.0"
    fi
}

# Snapshot initial density once
if [ ! -f "$CFG_DIR/orig_dpi" ]; then
    wm_out="$(wm density 2>/dev/null)"
    ovr="$(echo "$wm_out" | grep -m1 'Override density:' | tr -dc '0-9')"
    phy="$(echo "$wm_out" | grep -m1 'Physical density:' | tr -dc '0-9')"
    if [ -n "$ovr" ]; then
        echo "override:$ovr" > "$CFG_DIR/orig_dpi"
    elif [ -n "$phy" ]; then
        echo "physical:$phy" > "$CFG_DIR/orig_dpi"
    fi
fi

# Snapshot stock settings once
if [ ! -f "$BACKUP_FILE" ]; then
    {
        for pair in \
            global:window_animation_scale global:transition_animation_scale global:animator_duration_scale \
            global:cached_apps_freezer global:disable_window_blurs global:activity_starts_logging_enabled global:send_action_app_error \
            global:wifi_scan_always_enabled global:ble_scan_always_enabled \
            global:adaptive_battery_management_enabled global:app_standby_enabled \
            global:private_dns_mode global:private_dns_specifier \
            global:mobile_data_always_on global:wifi_sleep_policy global:tcp_default_init_rwnd \
            global:sem_enhanced_cpu_responsiveness global:enhanced_processing \
            global:accessibility_reduce_transparency global:low_power global:settings_enable_monitor_phantom_procs \
            global:force_resizable_activities global:enable_freeform_support global:enable_non_resizable_multi_window global:enable_sizecompat_freeform \
            secure:long_press_timeout secure:multi_press_timeout secure:tap_duration_threshold \
            secure:touch_blocking_period secure:immersive_mode_confirmations \
            secure:speed_mode_enable secure:user_refresh_rate secure:miui_refresh_rate secure:refresh_rate_mode \
            secure:oplus_customize_screen_refresh_rate \
            system:pointer_speed system:peak_refresh_rate system:min_refresh_rate system:user_refresh_rate \
            system:screen_brightness_mode system:speed_mode system:high_performance_mode_on \
            system:vivo_screen_refresh_rate_mode system:thermal_limit_refresh_rate \
            global:adservices_measurement_enabled global:adservices_topics_enabled global:adservices_fledge_enabled \
            global:network_scoring_ui_enabled global:network_recommendations_enabled global:wifi_wakeup_enabled \
            system:sound_effects_enabled system:haptic_feedback_enabled \
            system:tran_refresh_mode system:last_tran_refresh_mode_in_refresh_setting; do
            ns="${pair%%:*}"
            key="${pair#*:}"
            val="$(settings get "$ns" "$key" 2>/dev/null)"
            echo "${ns}:${key}=${val:-null}"
        done
    } > "$BACKUP_FILE"
fi

force_off_rot_and_data() {
    cmd netpolicy set restrict-background false >/dev/null 2>&1
    settings put system accelerometer_rotation 0 >/dev/null 2>&1
    settings put system user_rotation 0 >/dev/null 2>&1
    wm user-rotation lock 0 >/dev/null 2>&1
    cmd window set-user-rotation lock 0 >/dev/null 2>&1
}

is_shizuku_running() {
    for pdir in /proc/[0-9]*; do
        [ -r "$pdir/cmdline" ] || continue
        case "$(tr '\0' ' ' < "$pdir/cmdline" 2>/dev/null)" in
            *shizuku_server*) return 0 ;;
        esac
    done
    return 1
}

start_shizuku_if_needed() {
    flag_on autoshizuku || return
    is_shizuku_running && return
    apk="$(pm path moe.shizuku.privileged.api 2>/dev/null | sed 's/^package://' | head -n1)"
    [ -n "$apk" ] || return
    app_dir="${apk%/*}"
    for bin in "$app_dir/lib/arm64/libshizuku.so" "$app_dir/lib/arm/libshizuku.so" "$app_dir/lib/x86_64/libshizuku.so" "$app_dir/lib/x86/libshizuku.so"; do
        if [ -x "$bin" ]; then
            ("$bin" >/dev/null 2>&1 &)
            log_msg "Auto-started Shizuku (libshizuku.so)"
            return
        fi
    done
    for st in /storage/emulated/0/Android/data/moe.shizuku.privileged.api/start.sh /storage/emulated/0/Android/data/moe.shizuku.privileged.api/files/start.sh; do
        if [ -f "$st" ]; then
            (sh "$st" >/dev/null 2>&1 &)
            log_msg "Auto-started Shizuku (start.sh)"
            return
        fi
    done
}

enforce_freeform_if_needed() {
    flag_on freeform || return
    [ "$(settings get global force_resizable_activities 2>/dev/null)" = "1" ] || settings put global force_resizable_activities 1 2>/dev/null
    [ "$(settings get global enable_freeform_support 2>/dev/null)" = "1" ] || settings put global enable_freeform_support 1 2>/dev/null
    [ "$(settings get global enable_non_resizable_multi_window 2>/dev/null)" = "1" ] || settings put global enable_non_resizable_multi_window 1 2>/dev/null
    [ "$(settings get global enable_sizecompat_freeform 2>/dev/null)" = "1" ] || settings put global enable_sizecompat_freeform 1 2>/dev/null
}

protect_messaging_apps() {
    mem_kb="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo 2>/dev/null)"
    if [ -n "$mem_kb" ] && [ "$mem_kb" -le 2600000 ] 2>/dev/null && ! flag_on fix_notif; then
        return
    fi
    pkgs="com.zing.zalo com.facebook.orca org.telegram.messenger com.whatsapp com.viber.voip com.discord com.google.android.gm"
    if flag_on fix_notif; then
        pkgs="com.google.android.gms com.google.android.gsf $pkgs"
    fi
    for mpkg in $pkgs; do
        grep -qxF "$mpkg" "$FROZEN_FILE" 2>/dev/null && continue
        pm path "$mpkg" >/dev/null 2>&1 || continue
        dumpsys deviceidle whitelist +"$mpkg" >/dev/null 2>&1
        am set-standby-bucket "$mpkg" active >/dev/null 2>&1
        cmd appops set "$mpkg" RUN_IN_BACKGROUND allow >/dev/null 2>&1
        cmd appops set "$mpkg" RUN_ANY_IN_BACKGROUND allow >/dev/null 2>&1
        cmd appops set "$mpkg" WAKE_LOCK allow >/dev/null 2>&1
    done
}

OEM_MFR="$(getprop ro.product.manufacturer 2>/dev/null | tr '[:upper:]' '[:lower:]')"
HW_MAX_HZ="$(detect_max_hz)"

apply_oem_tuning() {
    mode="$1"
    hz_int="${2%%.*}"
    case "$OEM_MFR" in
        *xiaomi*|*redmi*|*poco*)
            if [ "$mode" = "gaming" ]; then
                settings put system speed_mode 1 2>/dev/null
                settings put secure speed_mode_enable 1 2>/dev/null
                if [ -n "$hz_int" ]; then
                    settings put secure user_refresh_rate "$hz_int" 2>/dev/null
                    settings put secure miui_refresh_rate "$hz_int" 2>/dev/null
                    settings put system thermal_limit_refresh_rate "$hz_int" 2>/dev/null
                fi
            else
                settings put system speed_mode 0 2>/dev/null
                settings put secure speed_mode_enable 0 2>/dev/null
                settings delete secure user_refresh_rate 2>/dev/null
                settings delete secure miui_refresh_rate 2>/dev/null
                settings delete system thermal_limit_refresh_rate 2>/dev/null
            fi
            ;;
        *samsung*)
            if [ "$mode" = "gaming" ]; then
                settings put global sem_enhanced_cpu_responsiveness 1 2>/dev/null
                settings put global enhanced_processing 1 2>/dev/null
                settings put global accessibility_reduce_transparency 1 2>/dev/null
                settings put secure refresh_rate_mode 1 2>/dev/null
            elif [ "$mode" = "battery" ]; then
                settings put global sem_enhanced_cpu_responsiveness 0 2>/dev/null
                settings put global enhanced_processing 0 2>/dev/null
                settings put global accessibility_reduce_transparency 1 2>/dev/null
                settings put secure refresh_rate_mode 0 2>/dev/null
            else
                settings put global sem_enhanced_cpu_responsiveness 0 2>/dev/null
                settings put global enhanced_processing 0 2>/dev/null
                settings put global accessibility_reduce_transparency 0 2>/dev/null
                settings put secure refresh_rate_mode 1 2>/dev/null
            fi
            ;;
        *oppo*|*realme*|*oneplus*)
            [ "$mode" = "gaming" ] && v=1 || v=0
            settings put system high_performance_mode_on "$v" 2>/dev/null
            pm path com.heytap.htms >/dev/null 2>&1 && am set-standby-bucket com.heytap.htms restricted >/dev/null 2>&1
            if [ "$mode" = "gaming" ] && [ -n "$hz_int" ] && [ "$hz_int" -ge 90 ] 2>/dev/null; then
                settings put secure oplus_customize_screen_refresh_rate 0 2>/dev/null
            fi
            ;;
        *vivo*|*iqoo*)
            if [ "$mode" = "gaming" ] && [ -n "$hz_int" ]; then
                settings put system vivo_screen_refresh_rate_mode "$hz_int" 2>/dev/null
            elif [ "$mode" = "battery" ]; then
                settings put system vivo_screen_refresh_rate_mode 60 2>/dev/null
            else
                settings put system vivo_screen_refresh_rate_mode 1 2>/dev/null
            fi
            ;;
        *tecno*|*infinix*|*itel*|*transsion*)
            if [ "$mode" = "gaming" ] && [ -n "$hz_int" ]; then
                settings put system tran_refresh_mode "$hz_int" 2>/dev/null
                settings put system last_tran_refresh_mode_in_refresh_setting "$hz_int" 2>/dev/null
            elif [ "$mode" = "battery" ]; then
                settings put system tran_refresh_mode 60 2>/dev/null
                settings put system last_tran_refresh_mode_in_refresh_setting 60 2>/dev/null
            else
                settings put system tran_refresh_mode 0 2>/dev/null
            fi
            ;;
    esac
}

apply_profile() {
    prof="$1"
    device_config delete activity_manager use_compaction 2>/dev/null
    device_config delete activity_manager bg_current_drain_auto_restrict_abusive_apps_enabled 2>/dev/null
    settings put global activity_starts_logging_enabled 0 2>/dev/null
    settings put global adservices_measurement_enabled 0 2>/dev/null
    settings put global adservices_topics_enabled 0 2>/dev/null
    settings put global adservices_fledge_enabled 0 2>/dev/null
    settings put global network_scoring_ui_enabled 0 2>/dev/null
    settings put global network_recommendations_enabled 0 2>/dev/null
    settings put global wifi_wakeup_enabled 0 2>/dev/null
    cmd autofill set log_level off >/dev/null 2>&1
    cmd binder_calls_stats --disable-detailed-tracking >/dev/null 2>&1
    cmd looper_stats disable >/dev/null 2>&1
    cmd display ab-logging-disable >/dev/null 2>&1
    cmd display dmd-logging-disable >/dev/null 2>&1
    cmd display dwb-logging-disable >/dev/null 2>&1
    cmd dropbox set-rate-limit 10000 >/dev/null 2>&1
    settings put global wifi_scan_always_enabled 0 2>/dev/null
    settings put global ble_scan_always_enabled 0 2>/dev/null
    if flag_on fix_notif; then
        settings put global adaptive_battery_management_enabled 0 2>/dev/null
    else
        settings put global adaptive_battery_management_enabled 1 2>/dev/null
    fi
    settings put global app_standby_enabled 1 2>/dev/null
    cmd deviceidle enable 2>/dev/null
    settings delete global tcp_default_init_rwnd 2>/dev/null
    cmd netpolicy set restrict-background false 2>/dev/null

    settings put global window_animation_scale 0.5 2>/dev/null
    settings put global transition_animation_scale 0.5 2>/dev/null
    settings put global animator_duration_scale 0.5 2>/dev/null
    settings put global mobile_data_always_on 0 2>/dev/null

    case "$prof" in
        gaming)
            device_config delete activity_manager max_cached_processes 2>/dev/null
            device_config delete activity_manager max_empty_time_millis 2>/dev/null
            settings put global disable_window_blurs 1 2>/dev/null
            max_hz="$HW_MAX_HZ"
            if [ -n "$max_hz" ]; then
                settings put system peak_refresh_rate "$max_hz" 2>/dev/null
                settings put system min_refresh_rate "$max_hz" 2>/dev/null
            fi
            settings put secure long_press_timeout 250 2>/dev/null
            settings put secure multi_press_timeout 250 2>/dev/null
            settings put system pointer_speed 3 2>/dev/null
            settings put global wifi_sleep_policy 2 2>/dev/null
            apply_oem_tuning gaming "$max_hz"
            ;;
        battery)
            settings put global disable_window_blurs 1 2>/dev/null
            settings put system peak_refresh_rate 60.0 2>/dev/null
            settings put system min_refresh_rate 60.0 2>/dev/null
            settings put secure long_press_timeout 300 2>/dev/null
            settings put system pointer_speed 0 2>/dev/null
            apply_oem_tuning battery ""
            ;;
        lite)
            settings put global send_action_app_error 0 2>/dev/null
            logcat -G 64K >/dev/null 2>&1
            device_config put activity_manager_native_boot use_freezer true >/dev/null 2>&1
            settings put global cached_apps_freezer enabled 2>/dev/null
            settings put global window_animation_scale 0.0 2>/dev/null
            settings put global transition_animation_scale 0.0 2>/dev/null
            settings put global animator_duration_scale 0.0 2>/dev/null
            settings put global disable_window_blurs 1 2>/dev/null
            settings put global accessibility_reduce_transparency 1 2>/dev/null
            settings put system sound_effects_enabled 0 2>/dev/null
            settings put system haptic_feedback_enabled 0 2>/dev/null
            settings put system peak_refresh_rate 60.0 2>/dev/null
            settings put system min_refresh_rate 60.0 2>/dev/null
            settings put secure long_press_timeout 250 2>/dev/null
            settings put system pointer_speed 1 2>/dev/null
            apply_oem_tuning battery ""
            ;;
        *)
            device_config delete activity_manager max_cached_processes 2>/dev/null
            device_config delete activity_manager max_empty_time_millis 2>/dev/null
            settings put global disable_window_blurs 0 2>/dev/null
            settings delete system peak_refresh_rate 2>/dev/null
            settings delete system min_refresh_rate 2>/dev/null
            settings put secure long_press_timeout 250 2>/dev/null
            settings put secure multi_press_timeout 250 2>/dev/null
            settings put system pointer_speed 2 2>/dev/null
            settings put global wifi_sleep_policy 2 2>/dev/null
            apply_oem_tuning off ""
            ;;
    esac
}

cur_profile="$(read_val "$PROFILE_FILE")"
echo "[$(date '+%H:%M:%S')] Started v2.1.1 (profile=${cur_profile:-balanced})" > "$LOG"
apply_profile "$cur_profile"
if flag_on forcemaxhz; then
    fmax_hz="$HW_MAX_HZ"
    fmax_int="${fmax_hz%%.*}"
    if [ -n "$fmax_int" ] && [ "$fmax_int" -ge 90 ] 2>/dev/null; then
        case "$OEM_MFR" in
            *oppo*|*realme*|*oneplus*)
                settings put secure oplus_customize_screen_refresh_rate 0 2>/dev/null
                settings put system peak_refresh_rate 1 2>/dev/null
                settings put system min_refresh_rate 1 2>/dev/null
                settings put system user_refresh_rate 1 2>/dev/null
                ;;
            *)
                settings put system peak_refresh_rate "$fmax_hz" 2>/dev/null
                settings put system min_refresh_rate "$fmax_hz" 2>/dev/null
                apply_oem_tuning gaming "$fmax_hz"
                ;;
        esac
    fi
fi
force_off_rot_and_data
start_shizuku_if_needed
protect_messaging_apps
for aodpkg in com.oplus.aod com.miui.aod com.samsung.android.app.aodservice; do
    pm path "$aodpkg" >/dev/null 2>&1 && dumpsys deviceidle whitelist +"$aodpkg" >/dev/null 2>&1
done
enforce_freeform_if_needed
notify_sys "Shell active (PID $$) · Profile: ${cur_profile:-balanced}"
(sleep 2; force_off_rot_and_data) &

if [ -f "$MODDIR/scan_games.sh" ]; then
    cp "$MODDIR/scan_games.sh" "$CFG_DIR/scan_games.sh"
    chmod 0755 "$CFG_DIR/scan_games.sh"
        sh "$CFG_DIR/scan_games.sh" 2>/dev/null
    force_off_rot_and_data
fi

if [ -s "$FROZEN_FILE" ]; then
    while IFS= read -r pkg; do
        [ -z "$pkg" ] && continue
        cmd appops set "$pkg" RUN_ANY_IN_BACKGROUND ignore 2>/dev/null
        cmd appops set "$pkg" RUN_IN_BACKGROUND ignore 2>/dev/null
        cmd appops set "$pkg" WAKE_LOCK ignore 2>/dev/null
        cmd appops set "$pkg" SCHEDULE_EXACT_ALARM ignore 2>/dev/null
        cmd jobscheduler cancel "$pkg" >/dev/null 2>&1
        cmd app_hibernation set-state "$pkg" true >/dev/null 2>&1
        am set-standby-bucket "$pkg" restricted 2>/dev/null || am set-standby-bucket "$pkg" rare 2>/dev/null
        am make-uid-idle "$pkg" >/dev/null 2>&1
    done < "$FROZEN_FILE"
fi

# Daemon state
ACTIVE_GAME=""
BOOST_ON=0
WIFI_LL=0
DND_BY_US=0
BRIGHT_SAVED=""
LOWBAT_ACTIVE=0
DOZE_FORCED=0
COOLCHG_ACTIVE=0
SCREEN_OFF_TICKS=0
MAINT_TICKS=0

get_bat_info() {
    BAT_TEMP=""
    BAT_LVL=""
    BAT_CHG=0
    while IFS= read -r _bl; do
        case "$_bl" in
            *"AC powered: true"*|*"USB powered: true"*|*"Wireless powered: true"*) BAT_CHG=1 ;;
            *"level:"*) BAT_LVL="${_bl#*: }"; BAT_LVL="${BAT_LVL%%[!0-9]*}" ;;
            *"temperature:"*) BAT_TEMP="${_bl#*: }"; BAT_TEMP="${BAT_TEMP%%[!0-9]*}" ;;
        esac
    done <<EOF_BAT
$(dumpsys battery 2>/dev/null)
EOF_BAT
}

get_temp_tenths() {
    get_bat_info
    printf '%s' "$BAT_TEMP"
}

get_ram_free_pct() {
    awk '/^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2} END {if (t>0) printf "%d", (a*100)/t; else print 100}' /proc/meminfo 2>/dev/null
}

is_screen_on() {
    pwr="$(dumpsys power 2>/dev/null | grep -m1 -E 'mWakefulness=|Display Power: state=')"
    case "$pwr" in
        *"mWakefulness=Awake"*|*"state=ON"*) return 0 ;;
        *"mWakefulness=Asleep"*|*"mWakefulness=Dozing"*|*"state=OFF"*) return 1 ;;
        *)
            pol="$(dumpsys window policy 2>/dev/null | grep -m1 -E 'mAwake=|mScreenOnFully=')"
            case "$pol" in
                *"mAwake=true"*|*"mScreenOnFully=true"*) return 0 ;;
                *) return 1 ;;
            esac
            ;;
    esac
}

release_game_hooks() {
        if [ "$BOOST_ON" = "1" ]; then
        cmd power set-fixed-performance-mode-enabled false 2>/dev/null
        BOOST_ON=0
    fi
    if [ "$WIFI_LL" = "1" ]; then
        cmd wifi force-low-latency-mode disabled >/dev/null 2>&1; cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1
        WIFI_LL=0
    fi
    if [ "$DND_BY_US" = "1" ]; then
        cmd notification set_dnd off 2>/dev/null
        DND_BY_US=0
    fi
    if [ -n "$BRIGHT_SAVED" ]; then
        settings put system screen_brightness_mode "$BRIGHT_SAVED" 2>/dev/null
        BRIGHT_SAVED=""
    fi
    force_off_rot_and_data
}

cleanup_on_stop() {
    release_game_hooks
    if [ "$DOZE_FORCED" = "1" ] || [ "$COOLCHG_ACTIVE" = "1" ]; then
        cmd deviceidle unforce 2>/dev/null
    fi
    [ "$(read_val "$PID_FILE")" = "$$" ] && rm -f "$PID_FILE"
    exit 0
}
trap cleanup_on_stop TERM INT

has_any_daemon_task() {
    flag_on autoboost || flag_on autodnd || flag_on autobright || flag_on autolowbat || flag_on autodoze || flag_on autoclean || flag_on autocharge || flag_on automaint || flag_on freeform
}

if ! has_any_daemon_task; then
    echo "idle" > "$CFG_DIR/service.state"
    log_msg "One-shot tuning complete (zero background daemon)."
    [ "$(read_val "$PID_FILE")" = "$$" ] && rm -f "$PID_FILE"
    exit 0
fi
echo "running" > "$CFG_DIR/service.state"
GAME_TICKS=0

# --- Hybrid Rust Native Daemon Handoff (falls back seamlessly to POSIX shell below if absent) ---
ABI="$(getprop ro.product.cpu.abi 2>/dev/null)"
RUST_SRC=""
case "$ABI" in
    arm64-v8a*) [ -f "$MODDIR/bin/axpulsed-arm64" ] && RUST_SRC="$MODDIR/bin/axpulsed-arm64" ;;
    armeabi-v7a*) [ -f "$MODDIR/bin/axpulsed-arm32" ] && RUST_SRC="$MODDIR/bin/axpulsed-arm32" ;;
esac
if [ -n "$RUST_SRC" ]; then
    cp "$RUST_SRC" "$CFG_DIR/axpulsed" 2>/dev/null && chmod 755 "$CFG_DIR/axpulsed" 2>/dev/null
fi
if [ -x "$CFG_DIR/axpulsed" ] && "$CFG_DIR/axpulsed" --version >/dev/null 2>&1; then
    exec "$CFG_DIR/axpulsed"
fi

while true; do
    if is_screen_on; then
        SCREEN_OFF_TICKS=0
        if [ "$DOZE_FORCED" = "1" ] || [ "$COOLCHG_ACTIVE" = "1" ]; then
            cmd deviceidle unforce 2>/dev/null
            DOZE_FORCED=0
            COOLCHG_ACTIVE=0
        fi

        if [ -s "$GAMES_FILE" ] && { flag_on autoboost || flag_on autodnd || flag_on autobright; }; then
            # Check both mCurrentFocus and mFocusedApp (up to 4 lines for multi-display/bubbles) with boundary match
            focus="$(dumpsys window displays 2>/dev/null | grep -E 'mCurrentFocus=|mFocusedApp=' | head -n 4)"
            found=""
            while IFS= read -r pkg; do
                [ -z "$pkg" ] && continue
                case "$focus" in
                    *"$pkg/"*|*"$pkg "*|*"$pkg}"*) found="$pkg"; break ;;
                esac
            done < "$GAMES_FILE"

            if [ -n "$found" ] && [ "$found" != "$ACTIVE_GAME" ]; then
                                ACTIVE_GAME="$found"
                echo "$ACTIVE_GAME" > "$ACTIVE_FILE"
                if flag_on autoboost; then
                    temp="$(get_temp_tenths)"
                    if [ -z "$temp" ] || [ "$temp" -lt 410 ]; then
                        cmd power set-fixed-performance-mode-enabled true 2>/dev/null
                        BOOST_ON=1
                    fi
                    cmd wifi force-low-latency-mode enabled >/dev/null 2>&1 || cmd wifi force-hi-perf-mode enabled >/dev/null 2>&1
                    WIFI_LL=1
                fi
                if flag_on autodnd; then
                    cmd notification set_dnd priority 2>/dev/null
                    DND_BY_US=1
                fi
                    if flag_on autobright; then
                    cur_bm="$(settings get system screen_brightness_mode 2>/dev/null)"
                    if [ "$cur_bm" = "1" ]; then
                        BRIGHT_SAVED="1"
                        settings put system screen_brightness_mode 0 2>/dev/null
                    fi
                fi
                force_off_rot_and_data
                log_msg "Game enter: $ACTIVE_GAME (boost=$BOOST_ON dnd=$DND_BY_US)"
                hooks=""
                [ "$BOOST_ON" = "1" ] && hooks="FixedPerf"
                [ "$WIFI_LL" = "1" ] && hooks="${hooks:+$hooks + }WiFi-LL"
                [ "$DND_BY_US" = "1" ] && hooks="${hooks:+$hooks + }DND"
                [ -n "$BRIGHT_SAVED" ] && hooks="${hooks:+$hooks + }BrightLock"
                notify_sys "Game Boost: $ACTIVE_GAME (${hooks:-Active})"
                trim_log

            elif [ -n "$found" ] && [ "$found" = "$ACTIVE_GAME" ]; then
                GAME_TICKS=$((GAME_TICKS + 1))
                if flag_on autoboost; then
                    if [ $((GAME_TICKS % 2)) -eq 0 ]; then
                        temp="$(get_temp_tenths)"
                        if [ -n "$temp" ]; then
                            if [ "$BOOST_ON" = "1" ] && [ "$temp" -ge 410 ]; then
                                cmd power set-fixed-performance-mode-enabled false 2>/dev/null
                                BOOST_ON=0
                                log_msg "Thermal guard ($temp): paused Fixed Performance"
                                notify_sys "Running: cmd power fixed-perf false (>=41C)"
                            elif [ "$BOOST_ON" = "0" ] && [ "$temp" -le 385 ]; then
                                cmd power set-fixed-performance-mode-enabled true 2>/dev/null
                                BOOST_ON=1
                            fi
                        fi
                    fi
                else
                    if [ "$BOOST_ON" = "1" ]; then
                        cmd power set-fixed-performance-mode-enabled false 2>/dev/null
                        BOOST_ON=0
                    fi
                    if [ "$WIFI_LL" = "1" ]; then
                        cmd wifi force-low-latency-mode disabled >/dev/null 2>&1; cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1
                        WIFI_LL=0
                    fi
                fi

            elif [ -z "$found" ] && [ -n "$ACTIVE_GAME" ]; then
                log_msg "Game exit: $ACTIVE_GAME"
                notify_sys "Shell idle · Game hooks released"
                ACTIVE_GAME=""
                : > "$ACTIVE_FILE"
                release_game_hooks
            fi
        elif [ -n "$ACTIVE_GAME" ]; then
            ACTIVE_GAME=""
            : > "$ACTIVE_FILE"
            release_game_hooks
        fi

        MAINT_TICKS=$((MAINT_TICKS + 1))

        if [ $((MAINT_TICKS % 10)) -eq 0 ]; then
            enforce_freeform_if_needed
        fi

        # Low-battery safeguard (every ~80s while awake)
        if [ $((MAINT_TICKS % 10)) -eq 0 ] && flag_on autolowbat; then
            get_bat_info
            if [ -n "$BAT_LVL" ] && [ "$BAT_CHG" = "0" ] && [ -z "$ACTIVE_GAME" ] && [ "$BAT_LVL" -le 20 ] && [ "$LOWBAT_ACTIVE" = "0" ]; then
                LOWBAT_ACTIVE=1
                                apply_profile battery
                force_off_rot_and_data
                log_msg "Low battery (${BAT_LVL}%): battery profile enabled"
                notify_sys "Low Battery (${BAT_LVL}%): 60Hz Saver ON"
            elif [ "$LOWBAT_ACTIVE" = "1" ] && { [ "$BAT_CHG" = "1" ] || { [ -n "$BAT_LVL" ] && [ "$BAT_LVL" -ge 25 ]; }; }; then
                LOWBAT_ACTIVE=0
                                apply_profile "$(read_val "$PROFILE_FILE")"
                force_off_rot_and_data
                log_msg "Low battery cleared: profile restored"
                notify_sys "Running: restore profile (PID $$)"
            fi
        fi

        # Pressure-gated Soft RAM & Cache clean (only trims when free RAM < 30%; avoids binder spam & UI cache eviction)
        if [ $((MAINT_TICKS % 5)) -eq 0 ] && [ -z "$ACTIVE_GAME" ] && flag_on autoclean; then
            free_pct="$(get_ram_free_pct)"
            if [ -n "$free_pct" ] && [ "$free_pct" -lt 30 ] 2>/dev/null; then
                fg_line="$(dumpsys window displays 2>/dev/null | grep -m1 'mCurrentFocus')"
                for upkg in $(ps -A -o NAME 2>/dev/null | sed -nE '/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/p' | sort -u | head -n 10); do
                    case "$fg_line" in *"$upkg"*) continue ;; esac
                    case "$upkg" in com.android.systemui|com.android.settings|com.google.android.gms|com.zing.zalo|com.facebook.orca|org.telegram.messenger|com.whatsapp|*aod*|*alwayson*|*oplus.nas*|*oplus.athena*|*heytap.accessory*|*axmanager*|*axeron*) continue ;; esac
                    am send-trim-memory "$upkg" BACKGROUND >/dev/null 2>&1
                    am make-uid-idle "$upkg" >/dev/null 2>&1
                done
                log_msg "Soft RAM trim triggered (free=${free_pct}%)"
            fi
            if [ $((MAINT_TICKS % 50)) -eq 0 ]; then
                (sm fstrim >/dev/null 2>&1; pm art cleanup >/dev/null 2>&1 || cmd otadexopt cleanup >/dev/null 2>&1) &
            fi
        fi

        if [ "$(read_val "$PROFILE_FILE")" = "lite" ]; then
            sleep 20 &
        elif [ -n "$ACTIVE_GAME" ]; then
            sleep 15 &
        else
            sleep 12 &
        fi
        wait "$!" 2>/dev/null
    else
        if [ -n "$ACTIVE_GAME" ]; then
            ACTIVE_GAME=""
            : > "$ACTIVE_FILE"
            release_game_hooks
        fi

        SCREEN_OFF_TICKS=$((SCREEN_OFF_TICKS + 1))
        MAINT_TICKS=$((MAINT_TICKS + 2))

        if flag_on autocharge && [ "$COOLCHG_ACTIVE" = "0" ]; then
            get_bat_info
            if [ "$BAT_CHG" = "1" ]; then
                COOLCHG_ACTIVE=1
                cmd deviceidle force-idle 2>/dev/null
                log_msg "Cool charging enabled"
            fi
        fi

        if flag_on autodoze && [ "$DOZE_FORCED" = "0" ] && [ "$SCREEN_OFF_TICKS" -ge 12 ]; then
            get_bat_info
            if [ "$BAT_CHG" = "0" ]; then
                cmd deviceidle force-idle 2>/dev/null
                DOZE_FORCED=1
                log_msg "Deep Doze forced"
            fi
        fi

        if flag_on automaint && [ "$MAINT_TICKS" -ge 360 ]; then
            MAINT_TICKS=0
            [ -x "$CFG_DIR/scan_games.sh" ] && sh "$CFG_DIR/scan_games.sh" 2>/dev/null
            data_pct="$(df -P /data 2>/dev/null | awk 'NR==2{gsub(/%/,"",$5); print $5}')"
            [ -n "$data_pct" ] && [ "$data_pct" -ge 80 ] 2>/dev/null && pm trim-caches 512M 2>/dev/null
            sm fstrim >/dev/null 2>&1
            pm art cleanup >/dev/null 2>&1 || cmd otadexopt cleanup >/dev/null 2>&1
            log_msg "Idle maintenance finished"
            trim_log
        fi

        if [ "$DOZE_FORCED" = "1" ] || { ! flag_on autodoze && ! flag_on autocharge; }; then
            MAINT_TICKS=$((MAINT_TICKS + 7))
            sleep 45 &
        else
            sleep 10 &
        fi
        wait "$!" 2>/dev/null
    fi
done
