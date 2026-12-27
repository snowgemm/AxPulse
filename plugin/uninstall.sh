#!/system/bin/sh
CFG_DIR="/data/local/tmp/axpulse_engine"
BACKUP_FILE="$CFG_DIR/backup.env"
GAMES_FILE="$CFG_DIR/games.txt"
FROZEN_FILE="$CFG_DIR/frozen.txt"
DISABLED_FILE="$CFG_DIR/disabled.txt"
UNINSTALLED_FILE="$CFG_DIR/uninstalled.txt"
PID_FILE="$CFG_DIR/service.pid"

ROT_PRE="$(settings get system accelerometer_rotation 2>/dev/null)"
# Stop active or orphaned background daemon
for pdir in /proc/[0-9]*; do
    pid="${pdir#/proc/}"
    [ -r "$pdir/cmdline" ] || continue
    case "$(tr '\0' ' ' < "$pdir/cmdline" 2>/dev/null)" in
        *axpulsed*|*axpulse_engine*service.sh*) kill "$pid" 2>/dev/null ;;
    esac
done
if [ -f "$PID_FILE" ]; then
    pid="$(cat "$PID_FILE" 2>/dev/null)"
    if [ -n "$pid" ] && [ -r "/proc/$pid/cmdline" ]; then
        case "$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null)" in
            *axpulsed*|*service.sh*) kill "$pid" 2>/dev/null; sleep 1; kill -9 "$pid" 2>/dev/null ;;
        esac
    fi
fi

# Release active runtime overrides
cmd power set-fixed-performance-mode-enabled false 2>/dev/null
cmd wifi force-low-latency-mode disabled >/dev/null 2>&1
cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1
cmd display set-user-disabled-hdr-types >/dev/null 2>&1
settings delete global user_disabled_hdr_formats >/dev/null 2>&1
settings delete global are_user_disabled_hdr_formats_allowed >/dev/null 2>&1
settings delete secure oplus_customize_screen_refresh_rate >/dev/null 2>&1
settings delete system user_refresh_rate >/dev/null 2>&1
logcat -G 256K >/dev/null 2>&1
cmd autofill set log_level default >/dev/null 2>&1
cmd looper_stats enable >/dev/null 2>&1
cmd dropbox restore-defaults >/dev/null 2>&1
cmd binder_calls_stats --reset >/dev/null 2>&1
cmd wifi set-scan-always-available enabled >/dev/null 2>&1
pm path com.heytap.htms >/dev/null 2>&1 && am set-standby-bucket com.heytap.htms active >/dev/null 2>&1
cmd notification set_dnd off 2>/dev/null
cmd netpolicy set restrict-background false 2>/dev/null
cmd deviceidle unforce 2>/dev/null
settings put global low_power 0 2>/dev/null

# Restore original display density
if [ -f "$CFG_DIR/orig_dpi" ]; then
    orig_dpi="$(cat "$CFG_DIR/orig_dpi" 2>/dev/null)"
    case "$orig_dpi" in
        override:*) wm density "${orig_dpi#override:}" 2>/dev/null ;;
        *) wm density reset 2>/dev/null ;;
    esac
else
    wm density reset 2>/dev/null
fi

# Clear device_config flags
device_config delete activity_manager_native_boot use_freezer 2>/dev/null
settings delete global angle_gl_driver_selection_pkgs 2>/dev/null
settings delete global angle_gl_driver_selection_values 2>/dev/null
device_config delete activity_manager use_compaction 2>/dev/null
device_config delete activity_manager bg_current_drain_auto_restrict_abusive_apps_enabled 2>/dev/null
device_config delete activity_manager max_phantom_processes 2>/dev/null
device_config delete activity_manager max_cached_processes 2>/dev/null
device_config delete activity_manager max_empty_time_millis 2>/dev/null

# Reset per-game overrides
if [ -f "$GAMES_FILE" ]; then
    while IFS= read -r pkg; do
        [ -z "$pkg" ] && continue
        cmd game reset "$pkg" 2>/dev/null
        device_config delete game_overlay "$pkg" 2>/dev/null
        cmd game mode standard "$pkg" 2>/dev/null
        dumpsys deviceidle whitelist -"$pkg" 2>/dev/null
    done < "$GAMES_FILE"
fi

# Wake hibernated apps
if [ -f "$FROZEN_FILE" ]; then
    while IFS= read -r pkg; do
        [ -z "$pkg" ] && continue
        cmd appops set "$pkg" RUN_ANY_IN_BACKGROUND allow 2>/dev/null
        cmd appops set "$pkg" RUN_IN_BACKGROUND allow 2>/dev/null
        cmd appops set "$pkg" WAKE_LOCK allow 2>/dev/null
        cmd appops set "$pkg" SCHEDULE_EXACT_ALARM default 2>/dev/null
        cmd app_hibernation set-state "$pkg" false 2>/dev/null
        am set-standby-bucket "$pkg" active 2>/dev/null
    done < "$FROZEN_FILE"
fi

# Restore user-0 uninstalled system packages tracked by AxPulse
if [ -f "$UNINSTALLED_FILE" ]; then
    while IFS= read -r pkg; do
        [ -z "$pkg" ] && continue
        pm install-existing --user 0 "$pkg" >/dev/null 2>&1 || pm install-existing "$pkg" >/dev/null 2>&1
    done < "$UNINSTALLED_FILE"
fi

# Re-enable disabled user apps
if [ -f "$DISABLED_FILE" ]; then
    while IFS= read -r pkg; do
        [ -z "$pkg" ] && continue
        pm enable "$pkg" 2>/dev/null
    done < "$DISABLED_FILE"
fi

dumpsys deviceidle whitelist +com.google.android.gms 2>/dev/null

# Restore backed-up settings
if [ -f "$BACKUP_FILE" ]; then
    while IFS= read -r line; do
        [ -z "$line" ] && continue
        left="${line%%=*}"
        val="${line#*=}"
        ns="${left%%:*}"
        key="${left#*:}"
        if [ "$val" = "null" ] || [ -z "$val" ]; then
            settings delete "$ns" "$key" 2>/dev/null
        else
            settings put "$ns" "$key" "$val" 2>/dev/null
        fi
    done < "$BACKUP_FILE"
else
    settings put global window_animation_scale 1.0 2>/dev/null
    settings put global transition_animation_scale 1.0 2>/dev/null
    settings put global animator_duration_scale 1.0 2>/dev/null
    settings delete global cached_apps_freezer 2>/dev/null
    settings delete global disable_window_blurs 2>/dev/null
    settings put secure long_press_timeout 400 2>/dev/null
    settings put system pointer_speed 0 2>/dev/null
    settings put global wifi_scan_always_enabled 1 2>/dev/null
    settings put global ble_scan_always_enabled 1 2>/dev/null
    settings put global private_dns_mode off 2>/dev/null
    settings delete global private_dns_specifier 2>/dev/null
    settings put global mobile_data_always_on 1 2>/dev/null
    settings delete global tcp_default_init_rwnd 2>/dev/null
fi

if [ -n "$ROT_PRE" ] && [ "$ROT_PRE" != "null" ]; then
    ROT_POST="$(settings get system accelerometer_rotation 2>/dev/null)"
    [ -n "$ROT_POST" ] && [ "$ROT_POST" != "$ROT_PRE" ] && settings put system accelerometer_rotation "$ROT_PRE" 2>/dev/null
fi
rm -rf "$CFG_DIR" /data/local/tmp/axpulse_engine.log
