(function () {
  const Ax = (window.Ax = window.Ax || {});
  const P = Ax.paths;
  const S = Ax.state;

  function buildOemCmd(mode) {
    const m = S.mfr;
    const hz = S.maxHz ? S.maxHz.split(".")[0] : "";
    if (m.includes("xiaomi") || m.includes("redmi") || m.includes("poco")) {
      if (mode === "gaming") {
        let c = " ; settings put system speed_mode 1 ; settings put secure speed_mode_enable 1";
        if (hz) c += " ; settings put secure user_refresh_rate " + hz + " ; settings put secure miui_refresh_rate " + hz + " ; settings put system thermal_limit_refresh_rate " + hz;
        return c;
      }
      return " ; settings put system speed_mode 0 ; settings put secure speed_mode_enable 0 ; settings delete secure user_refresh_rate ; settings delete secure miui_refresh_rate ; settings delete system thermal_limit_refresh_rate";
    }
    if (m.includes("samsung")) {
      if (mode === "gaming") return " ; settings put global sem_enhanced_cpu_responsiveness 1 ; settings put global enhanced_processing 1 ; settings put global accessibility_reduce_transparency 1 ; settings put secure refresh_rate_mode 1";
      if (mode === "battery") return " ; settings put global sem_enhanced_cpu_responsiveness 0 ; settings put global enhanced_processing 0 ; settings put global accessibility_reduce_transparency 1 ; settings put secure refresh_rate_mode 0";
      return " ; settings put global sem_enhanced_cpu_responsiveness 0 ; settings put global enhanced_processing 0 ; settings put global accessibility_reduce_transparency 0 ; settings put secure refresh_rate_mode 1";
    }
    if (m.includes("oppo") || m.includes("realme") || m.includes("oneplus")) {
      let c = " ; settings put system high_performance_mode_on " + (mode === "gaming" ? "1" : "0");
      if (mode === "gaming" && S.maxHzNum >= 90) c += " ; settings put secure oplus_customize_screen_refresh_rate 0";
      return c;
    }
    if (m.includes("vivo") || m.includes("iqoo")) {
      if (mode === "gaming" && hz) return " ; settings put system vivo_screen_refresh_rate_mode " + hz;
      return " ; settings put system vivo_screen_refresh_rate_mode " + (mode === "battery" ? "60" : "1");
    }
    if (m.includes("tecno") || m.includes("infinix") || m.includes("itel") || m.includes("transsion")) {
      if (mode === "gaming" && hz) return " ; settings put system tran_refresh_mode " + hz + " ; settings put system last_tran_refresh_mode_in_refresh_setting " + hz;
      if (mode === "battery") return " ; settings put system tran_refresh_mode 60 ; settings put system last_tran_refresh_mode_in_refresh_setting 60";
      return " ; settings put system tran_refresh_mode 0";
    }
    return "";
  }

  function renderHzButtons(selected) {
    const grp = document.getElementById("hzGroup");
    if (!grp) return;
    const tiers = [{ val: "auto", label: "Auto" }, { val: "60.0", label: "60Hz" }];
    if (S.maxHzNum >= 90) tiers.push({ val: "90.0", label: "90Hz" });
    if (S.maxHzNum >= 120) tiers.push({ val: "120.0", label: "120Hz" });
    if (S.maxHzNum >= 144) tiers.push({ val: "144.0", label: "144Hz" });
    if (S.maxHzNum >= 165) tiers.push({ val: "165.0", label: "165Hz" });

    grp.style.gridTemplateColumns = "repeat(" + tiers.length + ", 1fr)";
    grp.innerHTML = "";
    tiers.forEach((t) => {
      const b = document.createElement("button");
      b.className = "seg-btn hz-btn" + (selected === t.val ? " active" : "");
      b.dataset.hz = t.val;
      b.textContent = t.label;
      b.addEventListener("click", async () => {
        S.curHz = t.val;
        Ax.setSeg(".hz-btn", "hz", t.val);
        if (t.val === "auto") {
          let c = "mkdir -p " + P.dir + " ; echo 0 > " + P.dir + "/forcemaxhz ; settings delete system peak_refresh_rate ; settings delete system min_refresh_rate ; settings delete system user_refresh_rate";
          if (S.mfr.includes("oppo") || S.mfr.includes("realme") || S.mfr.includes("oneplus")) {
            c += " ; settings delete secure oplus_customize_screen_refresh_rate";
          } else if (S.mfr.includes("xiaomi") || S.mfr.includes("redmi") || S.mfr.includes("poco")) {
            c += " ; settings delete secure user_refresh_rate ; settings delete secure miui_refresh_rate ; settings delete system thermal_limit_refresh_rate";
          } else if (S.mfr.includes("vivo") || S.mfr.includes("iqoo")) {
            c += " ; settings put system vivo_screen_refresh_rate_mode 1";
          } else if (S.mfr.includes("tecno") || S.mfr.includes("infinix") || S.mfr.includes("itel") || S.mfr.includes("transsion")) {
            c += " ; settings put system tran_refresh_mode 0";
          }
          const sw = document.getElementById("swForceMaxHz");
          if (sw) sw.checked = false;
          await Ax.run(c + " ; true", Ax.tr("Tần số quét: Auto", "Refresh rate: Auto"));
          return;
        }
        const hzInt = t.val.split(".")[0];
        let cmd = "settings put system peak_refresh_rate " + t.val + " ; settings put system min_refresh_rate " + t.val;
        if (S.mfr.includes("oppo") || S.mfr.includes("realme") || S.mfr.includes("oneplus")) {
          if (Number(hzInt) >= 90) cmd += " ; settings put secure oplus_customize_screen_refresh_rate 0";
          else cmd += " ; settings delete secure oplus_customize_screen_refresh_rate";
        } else if (S.mfr.includes("xiaomi") || S.mfr.includes("redmi") || S.mfr.includes("poco")) {
          cmd += " ; settings put secure user_refresh_rate " + hzInt + " ; settings put secure miui_refresh_rate " + hzInt + " ; settings put system thermal_limit_refresh_rate " + hzInt;
        } else if (S.mfr.includes("vivo") || S.mfr.includes("iqoo")) {
          cmd += " ; settings put system vivo_screen_refresh_rate_mode " + hzInt;
        } else if (S.mfr.includes("samsung")) {
          cmd += " ; settings put secure refresh_rate_mode " + (hzInt === "60" ? "0" : "1");
        } else if (S.mfr.includes("tecno") || S.mfr.includes("infinix") || S.mfr.includes("itel") || S.mfr.includes("transsion")) {
          cmd += " ; settings put system tran_refresh_mode " + hzInt + " ; settings put system last_tran_refresh_mode_in_refresh_setting " + hzInt;
        }
        await Ax.run(cmd + " ; true", Ax.tr("Đã đặt ", "Set ") + hzInt + "Hz");
      });
      grp.appendChild(b);
    });
  }

  let hwDetected = false;
  let cachedUid = "2000";

  async function detectHardware() {
    if (hwDetected) return;
    hwDetected = true;
    const raw = await Ax.exec(
      "echo ==UID== ; id -u 2>/dev/null ; " +
      "echo ==SDK== ; getprop ro.build.version.sdk 2>/dev/null ; " +
      "echo ==MFR== ; getprop ro.product.manufacturer 2>/dev/null ; " +
      "echo ==FPS== ; dumpsys display 2>/dev/null | grep -oE 'fps=[0-9]+' | sort -u ; " +
      "echo ==ANGLE== ; pm list packages -s 2>/dev/null | grep -i angle | head -n 1 ; " +
      "echo ==GPU== ; dumpsys SurfaceFlinger 2>/dev/null | grep -m1 'GLES:'"
    );
    const t = Ax.parseTags(raw.stdout, ["UID", "SDK", "MFR", "FPS", "ANGLE", "GPU"]);
    const uidOut = t.UID, sdkOut = t.SDK, mfrOut = t.MFR, fpsOut = t.FPS;
    if (uidOut) cachedUid = uidOut;
    if (sdkOut && Number(sdkOut) > 0) S.sdk = Number(sdkOut);
    if (mfrOut) {
      S.mfr = mfrOut.toLowerCase();
      const sub = document.getElementById("deviceMeta");
      if (sub) sub.textContent = "v2.1.1 • " + mfrOut + " • Non-Root";
    }
    if (fpsOut) {
      const fpsList = fpsOut.match(/fps=(\d+)/g) || [];
      const maxF = fpsList.reduce((mx, s) => Math.max(mx, Number(s.split("=")[1]) || 0), 0);
      if (maxF >= 160) { S.maxHz = "165.0"; S.maxHzNum = 165; }
      else if (maxF >= 140) { S.maxHz = "144.0"; S.maxHzNum = 144; }
      else if (maxF >= 115) { S.maxHz = "120.0"; S.maxHzNum = 120; }
      else if (maxF >= 85) { S.maxHz = "90.0"; S.maxHzNum = 90; }
      else { S.maxHz = "60.0"; S.maxHzNum = 60; }
      renderHzButtons(S.curHz);
    }
    const gpuLow = (t.GPU || "").toLowerCase();
    const oldGpu = gpuLow.includes("powervr") || gpuLow.includes("rogue") || gpuLow.includes("ge83") || gpuLow.includes("mali-t");
    S.hasAngle = !oldGpu && (Boolean(t.ANGLE) || S.sdk >= 34);
    updateHzHardwareNote();
  }

  function updateHzHardwareNote() {
    const note = document.getElementById("hzHardwareNote");
    if (!note) return;
    const hz = S.maxHzNum || 60;
    if (hz >= 90) {
      note.textContent = Ax.tr("Màn hình phần cứng: " + hz + "Hz — hỗ trợ ép Max Hz mọi app", "Hardware panel: " + hz + "Hz — supports Force Max Hz");
    } else {
      note.textContent = Ax.tr("Màn hình phần cứng: 60Hz (trần vật lý 60 FPS; ép Max Hz dành cho máy 90/120Hz+)", "Hardware panel: 60Hz (60 FPS physical cap; Force Max Hz is for 90/120Hz+ panels)");
    }
  }

  async function setForceMaxHz(on) {
    const hzNum = S.maxHzNum || 60;
    if (on && hzNum < 90) {
      const sw = document.getElementById("swForceMaxHz");
      if (sw) sw.checked = false;
      Ax.toast(Ax.tr("Màn hình máy này là 60Hz cứng (không thể vượt quá 60Hz)", "This device has a 60Hz panel (cannot exceed 60Hz)"));
      return;
    }
    let cmd = "mkdir -p " + P.dir + " ; echo " + (on ? "1" : "0") + " > " + P.dir + "/forcemaxhz";
    if (on) {
      const hzStr = S.maxHz || (hzNum + ".0");
      if (S.mfr.includes("oppo") || S.mfr.includes("realme") || S.mfr.includes("oneplus")) {
        cmd += " ; settings put secure oplus_customize_screen_refresh_rate 0 ; settings put system peak_refresh_rate 1 ; settings put system min_refresh_rate 1 ; settings put system user_refresh_rate 1";
      } else {
        cmd += " ; settings put system peak_refresh_rate " + hzStr + " ; settings put system min_refresh_rate " + hzStr + buildOemCmd("gaming");
      }
      await Ax.run(cmd + " ; true", Ax.tr("Đã ép Max " + hzNum + "Hz toàn hệ thống", "Forced Max " + hzNum + "Hz system-wide"));
    } else {
      cmd += " ; settings delete system peak_refresh_rate ; settings delete system min_refresh_rate ; settings delete system user_refresh_rate";
      if (S.mfr.includes("oppo") || S.mfr.includes("realme") || S.mfr.includes("oneplus")) {
        cmd += " ; settings delete secure oplus_customize_screen_refresh_rate";
      } else if (S.mfr.includes("xiaomi") || S.mfr.includes("redmi") || S.mfr.includes("poco")) {
        cmd += " ; settings delete secure user_refresh_rate ; settings delete secure miui_refresh_rate ; settings delete system thermal_limit_refresh_rate";
      } else if (S.mfr.includes("vivo") || S.mfr.includes("iqoo")) {
        cmd += " ; settings put system vivo_screen_refresh_rate_mode 1";
      } else if (S.mfr.includes("tecno") || S.mfr.includes("infinix") || S.mfr.includes("itel") || S.mfr.includes("transsion")) {
        cmd += " ; settings put system tran_refresh_mode 0";
      }
      await Ax.run(cmd + " ; true", Ax.tr("Đã tắt ép Max Hz (về Auto)", "Force Max Hz off (Auto)"));
    }
    await loadStates();
  }

  async function refreshStats() {
    await detectHardware();
    const raw = await Ax.exec(
      "echo ==MEM== ; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo 2>/dev/null ; " +
      "echo ==DF== ; df -h /data 2>/dev/null | tail -n 1 ; " +
      "echo ==BAT== ; dumpsys battery 2>/dev/null ; " +
      "echo ==TH== ; dumpsys thermalservice 2>/dev/null | grep -m1 'Thermal Status:' ; " +
      "echo ==ACT== ; cat " + P.activeGame + " 2>/dev/null"
    );
    const t = Ax.parseTags(raw.stdout, ["MEM", "DF", "BAT", "TH", "ACT"]);
    const mem = { stdout: t.MEM };
    const df = { stdout: t.DF };
    const bat = { stdout: t.BAT };
    const therm = { stdout: t.TH };
    const active = { stdout: t.ACT };
    const uid = { stdout: cachedUid };

    const badge = document.getElementById("modeBadge");
    const boostEl = document.getElementById("boostStat");
    if (!Ax.hasKsu) {
      badge.textContent = Ax.tr("Xem trước", "Preview");
      boostEl.textContent = Ax.tr("Sẵn sàng", "Ready");
    } else if (active.stdout) {
      badge.textContent = Ax.tr("Đang Boost", "Boosting");
      badge.classList.add("ok");
      boostEl.textContent = S.appMap[active.stdout]?.label || active.stdout;
    } else {
      badge.classList.remove("ok");
      badge.textContent = uid.stdout === "0" ? "Root" : "Non-Root";
      boostEl.textContent = S.games.length + (Ax.lang === "en" ? (S.games.length === 1 ? " game" : " games") : " game");
    }

    if (mem.stdout) {
      const totalM = mem.stdout.match(/MemTotal:\s+(\d+)/);
      const availM = mem.stdout.match(/MemAvailable:\s+(\d+)/);
      if (totalM && availM) {
        const total = Number(totalM[1]);
        const avail = Number(availM[1]);
        const used = Math.max(0, total - avail);
        const usedPct = Math.max(5, Math.min(100, Math.round((used / total) * 100)));
        const totGb = Number((total / 1048576).toFixed(1));
        S.ramGb = totGb;
        updateHardwareTierCard(totGb);
        const avGb = Number((avail / 1048576).toFixed(1));
        const usGb = Math.max(0, totGb - avGb).toFixed(1);
        document.getElementById("ramStat").textContent =
          "RAM " + usGb + " / " + totGb.toFixed(1) + " GB (" +
          Ax.tr("trống ", "free ") + avGb.toFixed(1) + "G)";
        const bar = document.getElementById("ramBar");
        if (bar) {
          bar.style.width = usedPct + "%";
          bar.style.background = usedPct >= 85 ? "var(--err)" : usedPct >= 70 ? "var(--warn)" : "var(--accent)";
        }
      }
    }

    if (df.stdout) {
      const lines = df.stdout.split(/\r?\n/);
      const cols = (lines[lines.length - 1] || "").trim().split(/\s+/);
      if (cols.length >= 4) {
        document.getElementById("storageStat").textContent = Ax.tr("Bộ nhớ trống ", "Storage free ") + cols[3];
      }
    }

    const tempEl = document.getElementById("tempStat");
    const thermEl = document.getElementById("thermalStat");
    const alertEl = document.getElementById("heatAlert");
    const tm = bat.stdout.match(/temperature:\s*(\d+)/);
    const lvl = bat.stdout.match(/level:\s*(\d+)/);
    const plugged = /AC powered:\s*true|USB powered:\s*true|Wireless powered:\s*true/.test(bat.stdout);
    const thMatch = therm.stdout.match(/Thermal Status:\s*(\d+)/);
    const tempC = tm ? Number(tm[1]) / 10 : 0;

    const thNames = [
      Ax.tr("Mát", "Cool"),
      Ax.tr("Ấm nhẹ", "Warm"),
      Ax.tr("Giảm xung", "Throttling"),
      Ax.tr("Nóng", "Hot"),
      Ax.tr("Quá nhiệt", "Overheat")
    ];

    if (tempC >= 42) {
      thermEl.textContent = plugged ? Ax.tr("Nóng • Sạc", "Hot • Chg") : Ax.tr("Nóng", "Hot");
    } else if (tempC >= 38) {
      thermEl.textContent = plugged ? Ax.tr("Ấm • Sạc", "Warm • Chg") : Ax.tr("Hơi ấm", "Warm");
    } else if (thMatch) {
      const idx = Number(thMatch[1]);
      thermEl.textContent = (thNames[idx] || ("L" + idx)) + (plugged ? Ax.tr(" • Sạc", " • Chg") : "");
    } else {
      thermEl.textContent = plugged ? Ax.tr("Đang sạc", "Charging") : Ax.tr("Dùng pin", "Battery");
    }

    if (tm) {
      tempEl.textContent = (lvl ? lvl[1] + "% • " : "") + tempC.toFixed(1) + "°C";
      tempEl.className = "tele-v " + (tempC >= 42 ? "c-err" : tempC >= 38 ? "c-warn" : "c-ok");
      if (tempC >= 42) {
        alertEl.textContent = plugged
          ? Ax.tr("Máy đang nóng (" + tempC.toFixed(1) + "°C) khi sạc — nên rút sạc để tránh tụt FPS.", "Device is hot (" + tempC.toFixed(1) + "°C) while charging — unplug to avoid throttling.")
          : Ax.tr("Pin đang nóng (" + tempC.toFixed(1) + "°C) — Auto Boost sẽ tự hạ xung để bảo vệ máy.", "Battery is hot (" + tempC.toFixed(1) + "°C) — Auto Boost will pause to protect the device.");
        alertEl.classList.add("show");
      } else {
        alertEl.classList.remove("show");
      }
    }
  }

  async function checkWifi() {
    const res = await Ax.exec("cmd wifi status");
    const el = document.getElementById("wifiInfo");
    const fill = document.getElementById("wifiMeterFill");
    if (!res.stdout) {
      el.textContent = Ax.tr("Wi-Fi: Không đọc được", "Wi-Fi: Unavailable");
      return;
    }
    if (res.stdout.includes("not connected") || res.stdout.includes("Wifi is disabled")) {
      el.textContent = Ax.tr("Wi-Fi: Chưa kết nối", "Wi-Fi: Disconnected");
      if (fill) fill.style.width = "0%";
      return;
    }

    const freq = res.stdout.match(/Frequency:\s*(\d+)/);
    const spd = res.stdout.match(/Link speed:\s*(\d+)/);
    const rssi = res.stdout.match(/RSSI:\s*(-\d+)/);
    const parts = [];
    if (freq) parts.push(Number(freq[1]) >= 4900 ? "5GHz" : "2.4GHz");
    if (spd) parts.push(spd[1] + " Mbps");
    if (rssi) {
      const dbm = Number(rssi[1]);
      const pct = Math.max(8, Math.min(100, Math.round(((dbm + 95) / 55) * 100)));
      const q = dbm >= -60 ? Ax.tr("Mạnh", "Strong") : dbm >= -75 ? Ax.tr("Ổn", "Fair") : Ax.tr("Yếu", "Weak");
      parts.push(q + " (" + dbm + " dBm)");
      if (fill) {
        fill.style.width = pct + "%";
        fill.style.background = dbm >= -60 ? "var(--ok)" : dbm >= -75 ? "var(--warn)" : "var(--err)";
      }
    } else if (fill) {
      fill.style.width = "0%";
    }
    el.textContent = "Wi-Fi: " + (parts.length ? parts.join(" • ") : Ax.tr("Đã kết nối", "Connected"));
  }

  function parsePing(stdout) {
    if (!stdout) return null;
    const times = [];
    const re = /time[=<]([0-9.]+)/g;
    let m;
    while ((m = re.exec(stdout)) !== null) times.push(Number(m[1]));
    if (times.length > 0) {
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      let jitter = 0;
      for (let i = 1; i < times.length; i++) jitter += Math.abs(times[i] - times[i - 1]);
      if (times.length > 1) jitter /= (times.length - 1);
      return { avg: Math.round(avg), jitter: Math.round(jitter) };
    }
    const rtt = stdout.match(/=\s*[0-9.]+\/([0-9.]+)\/[0-9.]+\/([0-9.]+)/);
    return rtt ? { avg: Math.round(Number(rtt[1])), jitter: Math.round(Number(rtt[2])) } : null;
  }

  async function measureDns() {
    ["pingCf", "pingGg", "pingAg"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) { el.textContent = "..."; el.className = "ping-val"; }
    });
    ["barCf", "barGg", "barAg"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.width = "14%";
    });

    const pingCmd = (ip) => "/system/bin/ping -c 3 -W 2 " + ip + " 2>/dev/null || ping -c 3 -W 2 " + ip + " 2>/dev/null";
    const [cf, gg, ag] = await Promise.all([
      Ax.exec(pingCmd("1.1.1.1")),
      Ax.exec(pingCmd("8.8.8.8")),
      Ax.exec(pingCmd("94.140.14.14"))
    ]);

    const items = [
      { name: "Cloudflare", host: "one.one.one.one", valId: "pingCf", subId: "jitterCf", barId: "barCf", res: parsePing(cf.stdout) },
      { name: "Google", host: "dns.google", valId: "pingGg", subId: "jitterGg", barId: "barGg", res: parsePing(gg.stdout) },
      { name: "AdGuard", host: "dns.adguard-dns.com", valId: "pingAg", subId: "jitterAg", barId: "barAg", res: parsePing(ag.stdout) }
    ];

    const maxPing = Math.max(80, ...items.map((x) => (x.res ? x.res.avg : 0)));
    items.forEach((it) => {
      const vEl = document.getElementById(it.valId);
      const bEl = document.getElementById(it.barId);
      const sEl = document.getElementById(it.subId);
      if (!it.res) {
        vEl.textContent = Ax.tr("Lỗi", "Error");
        vEl.className = "ping-val c-err";
        sEl.textContent = it.name + ": --";
        bEl.style.width = "100%";
        bEl.style.background = "var(--err)";
        return;
      }
      const cls = it.res.avg <= 45 ? "c-ok" : it.res.avg <= 90 ? "c-warn" : "c-err";
      vEl.textContent = it.res.avg + " ms";
      vEl.className = "ping-val " + cls;
      sEl.textContent = it.name + " J:" + it.res.jitter + "ms";
      bEl.style.width = Math.max(12, Math.min(100, Math.round((it.res.avg / maxPing) * 100))) + "%";
      bEl.style.background = it.res.avg <= 45 ? "var(--ok)" : it.res.avg <= 90 ? "var(--warn)" : "var(--err)";
    });
    return items;
  }

  function densityToDp(density) {
    return density && S.shortSidePx ? Math.floor((S.shortSidePx * 160) / density) : 0;
  }

  function dpToDensity(dp) {
    return dp && S.shortSidePx ? Math.max(240, Math.round((S.shortSidePx * 160) / dp)) : 0;
  }

  async function loadDpiState() {
    const raw = await Ax.exec(
      "echo ==DEN== ; wm density 2>/dev/null ; " +
      "echo ==SZ== ; wm size 2>/dev/null ; " +
      "echo ==ORIG== ; cat " + P.origDpi + " 2>/dev/null ; " +
      "echo ==MODE== ; cat " + P.dpiMode + " 2>/dev/null"
    );
    const t = Ax.parseTags(raw.stdout, ["DEN", "SZ", "ORIG", "MODE"]);
    const denRes = { stdout: t.DEN };
    const sizeRes = { stdout: t.SZ };
    const origRes = { stdout: t.ORIG };
    const modeRes = { stdout: t.MODE };

    const sz = sizeRes.stdout.match(/Override size:\s*(\d+)x(\d+)/) || sizeRes.stdout.match(/Physical size:\s*(\d+)x(\d+)/);
    if (sz) S.shortSidePx = Math.min(Number(sz[1]), Number(sz[2]));

    const phys = denRes.stdout.match(/Physical density:\s*(\d+)/);
    const ovr = denRes.stdout.match(/Override density:\s*(\d+)/);
    const curDensity = ovr ? Number(ovr[1]) : (phys ? Number(phys[1]) : 0);
    const mode = (modeRes.stdout || "reset").trim();

    if (mode !== "110" && mode !== "120") {
      if (curDensity) {
        S.baseDpiType = ovr ? "override" : "physical";
        S.baseDpi = curDensity;
        await Ax.exec("mkdir -p " + P.dir + " ; echo " + S.baseDpiType + ":" + S.baseDpi + " > " + P.origDpi + " ; true");
      }
    } else if (origRes.stdout && origRes.stdout.includes(":")) {
      const [type, val] = origRes.stdout.split(":");
      S.baseDpiType = type;
      S.baseDpi = Number(val) || curDensity;
    }

    const curDp = densityToDp(curDensity);
    const baseDp = densityToDp(S.baseDpi);
    const desc = document.getElementById("dpiDesc");
    if (desc && curDp && baseDp) {
      desc.textContent = Ax.tr("Hiện tại: ", "Current: ") + curDp + " dp (" + Ax.tr("Gốc của bạn: ", "Your default: ") + baseDp + " dp)";
    }

    if (mode === "110" || mode === "120") {
      const ratio = baseDp ? Math.round((curDp / baseDp) * 100) : 100;
      if (ratio >= 115) Ax.setSeg(".dpi-btn", "dpi", "120");
      else if (ratio >= 106) Ax.setSeg(".dpi-btn", "dpi", "110");
      else {
        Ax.setSeg(".dpi-btn", "dpi", "reset");
        await Ax.exec("echo reset > " + P.dpiMode + " ; true");
      }
    } else {
      Ax.setSeg(".dpi-btn", "dpi", "reset");
    }
  }

  async function withRotationGuard(fn) {
    if ((await fn()) === false) return;
    const fix = "cmd netpolicy set restrict-background false ; settings put system accelerometer_rotation 0 ; settings put system user_rotation 0 ; wm user-rotation lock 0 ; cmd window set-user-rotation lock 0 ; true";
    await Ax.exec(fix);
  }

  async function applyDpi(val) {
    if (!["reset", "110", "120"].includes(val)) return false;
    Ax.setSeg(".dpi-btn", "dpi", val);
    const baseDp = densityToDp(S.baseDpi);
    if (val === "reset" || !S.baseDpi || !baseDp) {
      const cmd = S.baseDpiType === "override" && S.baseDpi ? "wm density " + S.baseDpi : "wm density reset";
      await Ax.run(cmd + " ; echo reset > " + P.dpiMode + " ; true", Ax.tr("Đã khôi phục DPI mặc định", "Restored default DPI"));
    } else {
      const targetDp = Math.min(580, Math.round(baseDp * (Number(val) / 100)));
      const targetDensity = dpToDensity(targetDp);
      await Ax.run("wm density " + targetDensity + " ; echo " + val + " > " + P.dpiMode + " ; true", "DPI: " + targetDp + " dp");
    }
    await loadDpiState();
  }

  async function applyProfile(prof) {
    if (!["balanced", "gaming", "battery", "lite"].includes(prof)) return false;
    document.querySelectorAll(".profile-row").forEach((r) => r.classList.toggle("active", r.dataset.profile === prof));
    document.body.classList.toggle("lite-mode", prof === "lite");
    const fnRes = await Ax.exec("cat " + P.dir + "/fix_notif 2>/dev/null");
    const keepNotif = (fnRes.stdout || "").trim() === "1";
    let cmd = "mkdir -p " + P.dir + " ; echo " + prof + " > " + P.profile +
      " ; settings put global wifi_scan_always_enabled 0" +
      " ; settings put global ble_scan_always_enabled 0" +
      (keepNotif ? "" : " ; settings put global adaptive_battery_management_enabled 1") +
      " ; settings put global app_standby_enabled 1" +
      " ; cmd deviceidle enable" +
      " ; settings put global window_animation_scale 0.5" +
      " ; settings put global transition_animation_scale 0.5" +
      " ; settings put global animator_duration_scale 0.5" +
      " ; settings put global mobile_data_always_on 0" +
      " ; settings delete global tcp_default_init_rwnd";

    if (prof === "gaming") {
      cmd += " ; device_config delete activity_manager max_cached_processes ; device_config delete activity_manager max_empty_time_millis";
      if (S.maxHz) cmd += " ; settings put system peak_refresh_rate " + S.maxHz + " ; settings put system min_refresh_rate " + S.maxHz;
      cmd +=
        " ; settings put global disable_window_blurs 1" +
        " ; settings put secure long_press_timeout 250" +
        " ; settings put secure multi_press_timeout 250" +
        " ; settings put system pointer_speed 3" +
        " ; settings put global wifi_sleep_policy 2" +
        " ; echo 1 > " + P.dir + "/autoboost" + buildOemCmd("gaming");
      await Ax.run(cmd + " ; true", Ax.tr("Đã bật chế độ Hiệu năng", "Performance profile active"));
    } else if (prof === "battery") {
      cmd +=
        " ; settings put global disable_window_blurs 1" +
        " ; settings put system peak_refresh_rate 60.0" +
        " ; settings put system min_refresh_rate 60.0" +
        " ; settings put secure long_press_timeout 300" +
        " ; settings put system pointer_speed 0" +
        " ; echo 0 > " + P.dir + "/autoboost" +
        " ; cmd power set-fixed-performance-mode-enabled false" + buildOemCmd("battery");
      await Ax.run(cmd + " ; true", Ax.tr("Đã bật chế độ Tiết kiệm pin", "Battery saver profile active"));
    } else if (prof === "lite") {
      cmd +=
        " ; settings put global send_action_app_error 0" +
        " ; device_config put activity_manager_native_boot use_freezer true >/dev/null 2>&1" +
        " ; settings put global cached_apps_freezer enabled ; device_config put activity_manager_native_boot use_freezer true >/dev/null 2>&1" +
        " ; settings put global window_animation_scale 0.0" +
        " ; settings put global transition_animation_scale 0.0" +
        " ; settings put global animator_duration_scale 0.0" +
        " ; settings put global disable_window_blurs 1" +
        " ; settings put global accessibility_reduce_transparency 1" +
        " ; settings put system sound_effects_enabled 0" +
        " ; settings put system haptic_feedback_enabled 0" +
        " ; settings put system peak_refresh_rate 60.0" +
        " ; settings put system min_refresh_rate 60.0" +
        " ; settings put secure long_press_timeout 250" +
        " ; settings put system pointer_speed 1" +
        " ; echo 0 > " + P.dir + "/autoboost" +
        " ; echo 0 > " + P.dir + "/freeform" +
        " ; settings put global force_resizable_activities 0" +
        " ; settings put global enable_freeform_support 0" +
        " ; settings put global enable_non_resizable_multi_window 0" +
        " ; settings put global enable_sizecompat_freeform 0" +
        " ; cmd power set-fixed-performance-mode-enabled false" +
        " ; cmd wifi force-low-latency-mode disabled >/dev/null 2>&1 ; cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1" + buildOemCmd("battery");
      await Ax.run(cmd + " ; true", Ax.tr("Đã bật chế độ Siêu nhẹ (Máy cực yếu)", "Ultra Lite profile active"));
    } else {
      cmd +=
        " ; device_config delete activity_manager max_cached_processes ; device_config delete activity_manager max_empty_time_millis" +
        " ; settings put global disable_window_blurs 0" +
        " ; settings delete system peak_refresh_rate" +
        " ; settings delete system min_refresh_rate" +
        " ; settings put secure long_press_timeout 250" +
        " ; settings put secure multi_press_timeout 250" +
        " ; settings put system pointer_speed 2" +
        " ; settings put global wifi_sleep_policy 2" + buildOemCmd("balanced");
      await Ax.run(cmd + " ; true", Ax.tr("Đã bật chế độ Cân bằng", "Balanced profile active"));
    }
    await loadStates();
  }

  async function loadStates() {
    const flags = ["autoboost", "autodnd", "autobright", "autolowbat", "autodoze", "automaint", "autoclean", "autocharge", "autoshizuku", "forcemaxhz", "enabled"];
    const probes = [
      ["prof", "cat " + P.profile + " 2>/dev/null"],
      ["anim", "settings get global window_animation_scale 2>/dev/null"],
      ["freezer", "settings get global cached_apps_freezer 2>/dev/null"],
      ["blur", "settings get global disable_window_blurs 2>/dev/null"],
      ["hz", "settings get system peak_refresh_rate 2>/dev/null"],
      ["touch", "settings get secure long_press_timeout 2>/dev/null"],
      ["ptr", "settings get system pointer_speed 2>/dev/null"],
      ["scan", "settings get global wifi_scan_always_enabled 2>/dev/null"],
      ["bat", "settings get global adaptive_battery_management_enabled 2>/dev/null"],
      ["wifiSleep", "settings get global wifi_sleep_policy 2>/dev/null"],
      ["dnsMode", "settings get global private_dns_mode 2>/dev/null"],
      ["dnsHost", "settings get global private_dns_specifier 2>/dev/null"],
      ["gmsWl", "dumpsys deviceidle whitelist 2>/dev/null | grep -q ',com.google.android.gms' && echo 1 || echo 0"],
      ["phMax", "device_config get activity_manager max_phantom_processes 2>/dev/null"],
      ["phMon", "settings get global settings_enable_monitor_phantom_procs 2>/dev/null"],
      ["freeRes", "settings get global force_resizable_activities 2>/dev/null"],
      ["uiSnd", "settings get system sound_effects_enabled 2>/dev/null"],
      ["uiHap", "settings get system haptic_feedback_enabled 2>/dev/null"],
      ["noHdr", "settings get global user_disabled_hdr_formats 2>/dev/null"],
      ...flags.map((f) => ["f_" + f, "cat " + P.dir + "/" + f + " 2>/dev/null"])
    ];
    const batchCmd = probes.map(([k, c]) => "echo ==" + k + "== ; " + c).join(" ; ") + " ; true";
    const res = await Ax.exec(batchCmd);
    const kv = Ax.parseTags(res.stdout, probes.map((x) => x[0]));

    const activeProf = kv.prof || "balanced";
    document.querySelectorAll(".profile-row").forEach((r) => r.classList.toggle("active", r.dataset.profile === activeProf));
    document.body.classList.toggle("lite-mode", activeProf === "lite");

    document.getElementById("swAnim").checked = kv.anim === "0.5";
    document.getElementById("swFreezer").checked = kv.freezer === "enabled";
    document.getElementById("swBlur").checked = kv.blur === "1";
    document.getElementById("swTouchDelay").checked = kv.touch === "250";
    document.getElementById("swPointer").checked = Number(kv.ptr) >= 2;
    document.getElementById("swScan").checked = kv.scan === "0";
    document.getElementById("swBattery").checked = kv.bat === "1";
    document.getElementById("swNet").checked = kv.wifiSleep === "2";
    document.getElementById("swGmsDoze").checked = Ax.hasKsu && kv.gmsWl === "0";
    document.getElementById("swPhantom").checked = (Number(kv.phMax) >= 100000) || (kv.phMon === "false");
    document.getElementById("swFreeform").checked = kv.freeRes === "1";
    const uiAudioEl = document.getElementById("swUiAudio");
    if (uiAudioEl) uiAudioEl.checked = kv.uiSnd === "0" && kv.uiHap === "0";
    const noHdrEl = document.getElementById("swNoHdr");
    if (noHdrEl) noHdrEl.checked = Boolean(kv.noHdr && kv.noHdr !== "null" && kv.noHdr !== "0");

    const flagMap = [
      ["swAutoBoost", "autoboost", false],
      ["swAutoDnd", "autodnd", false],
      ["swAutoBright", "autobright", false],
      ["swAutoLowBat", "autolowbat", false],
      ["swAutoDoze", "autodoze", false],
      ["swAutoMaint", "automaint", false],
      ["swAutoClean", "autoclean", false],
      ["swAutoCharge", "autocharge", false],
      ["swAutoShizuku", "autoshizuku", true],
      ["swForceMaxHz", "forcemaxhz", false],
      ["swMaster", "enabled", true]
    ];
    flagMap.forEach(([id, key, defOn]) => {
      const el = document.getElementById(id);
      if (!el) return;
      const val = kv["f_" + key] || "";
      el.checked = defOn ? val !== "0" : val === "1";
    });

    S.curHz = ["60.0", "90.0", "120.0", "144.0", "165.0"].includes(kv.hz) ? kv.hz : "auto";
    renderHzButtons(S.curHz);

    const validDns = ["one.one.one.one", "dns.google", "dns.adguard-dns.com"];
    Ax.setSeg(".dns-btn", "dns", kv.dnsMode === "hostname" && validDns.includes(kv.dnsHost) ? kv.dnsHost : "off");
  }

  let artStop = false;
  let artUserMode = "speed-profile";
  function setArtMode(m) {
    if (m === "speed-profile" || m === "everything-profile") artUserMode = m;
  }
  async function runArtOptimize(btn) {
    const stopBtn = document.getElementById("btnDexoptStop");
    const box = document.getElementById("artProgressBox");
    const stEl = document.getElementById("artStatusText");
    const pctEl = document.getElementById("artPctText");
    const fill = document.getElementById("artBarFill");

    const userTargets = S.apps.filter((a) => Ax.validPkg(a.pkg));
    if (!userTargets.length) {
      Ax.toast(Ax.tr("Chưa tải xong danh sách ứng dụng", "App list not ready yet"));
      return;
    }

    artStop = false;
    btn.disabled = true;
    stopBtn.style.display = "inline-block";
    box.style.display = "block";
    btn.textContent = Ax.tr("Đang chạy ART...", "Compiling...");

    // Detect active OEM launcher + active keyboard IME + core UI/Camera for Tier-1 full speed AOT
    const [lRes, imeRes] = await Promise.all([
      Ax.exec("pm resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN 2>/dev/null | tail -n1"),
      Ax.exec("settings get secure default_input_method 2>/dev/null")
    ]);
    const lPkg = (lRes.stdout || "").split("/")[0].trim();
    const imePkg = (imeRes.stdout || "").split("/")[0].trim();
    const coreCandidates = [
      "com.android.systemui",
      ...(Ax.validPkg(lPkg) ? [lPkg] : []),
      ...(Ax.validPkg(imePkg) ? [imePkg] : []),
      "com.android.settings",
      "com.oplus.camera",
      "com.android.cameraextensions",
      "com.coloros.gallery3d"
    ];
    const seenCore = new Set();
    const corePkgs = [];
    const chk = await Ax.exec(coreCandidates.map((p) => "pm path " + p + " >/dev/null 2>&1 && echo " + p).join(" ; ") + " ; true");
    (chk.stdout || "").split(/\r?\n/).forEach((p) => {
      const t = p.trim();
      if (Ax.validPkg(t) && !seenCore.has(t)) { seenCore.add(t); corePkgs.push(t); }
    });

    const total = corePkgs.length + userTargets.length;
    let done = 0;

    // Tier 1: Core UI & Camera (-m speed)
    for (let i = 0; i < corePkgs.length; i++) {
      if (artStop) break;
      const pkg = corePkgs[i];
      const pct = Math.round((done / total) * 100);
      stEl.textContent = "[Core speed] " + (done + 1) + "/" + total + " • " + pkg;
      pctEl.textContent = pct + "%";
      fill.style.width = Math.max(4, pct) + "%";
      await Ax.exec("cmd package compile -m speed -f " + pkg + " ; true", 30000);
      done++;
    }

    // Tier 2: User apps (-m speed-profile)
    for (let i = 0; i < userTargets.length; i++) {
      if (artStop) break;
      const app = userTargets[i];
      const pct = Math.round((done / total) * 100);
      stEl.textContent = (done + 1) + "/" + total + " • " + app.label;
      pctEl.textContent = pct + "%";
      fill.style.width = Math.max(4, pct) + "%";
      await Ax.exec("cmd package compile -m " + artUserMode + " -f " + app.pkg + " ; true", 30000);
      done++;
    }

    if (!artStop) {
      stEl.textContent = Ax.tr("Đang chạy sm fstrim...", "Running sm fstrim...");
      await Ax.exec("sm fstrim ; pm art cleanup 2>/dev/null || cmd otadexopt cleanup 2>/dev/null ; true", 30000);
    }

    const finalPct = Math.round((done / total) * 100);
    pctEl.textContent = finalPct + "%";
    fill.style.width = finalPct + "%";
    stEl.textContent = artStop
      ? Ax.tr("Đã dừng (" + done + "/" + total + ")", "Stopped (" + done + "/" + total + ")")
      : Ax.tr("Hoàn tất " + corePkgs.length + " lõi + " + userTargets.length + " app + TRIM", "Compiled " + corePkgs.length + " core + " + userTargets.length + " apps + TRIM");
    Ax.log("Hybrid ART (" + artUserMode + "): core=" + corePkgs.length + " user=" + userTargets.length + " done=" + done);
    Ax.toast(stEl.textContent);

    stopBtn.style.display = "none";
    btn.textContent = Ax.tr("Chạy ART lai", "Run Hybrid ART");
    btn.disabled = false;
  }

  async function runFstrim(btn) {
    if (btn) { btn.disabled = true; btn.textContent = "..."; }
    const bgCmd = S.sdk >= 34
      ? "(pm art dexopt-packages -r bg-dexopt >/dev/null 2>&1 || cmd package bg-dexopt-job >/dev/null 2>&1) &"
      : "(cmd package bg-dexopt-job >/dev/null 2>&1) &";
    await Ax.exec("sm fstrim 2>&1 ; pm art cleanup >/dev/null 2>&1 || cmd otadexopt cleanup >/dev/null 2>&1 ; " + bgCmd + " ; true", 30000);
    const msg = Ax.tr("Đã TRIM bộ nhớ Flash (sm fstrim) & kích hoạt ART nền", "Flash TRIM (sm fstrim) done & background ART triggered");
    Ax.log("OK: sm fstrim + bg-dexopt");
    Ax.toast(msg);
    if (btn) { btn.textContent = Ax.tr("TRIM Flash", "TRIM Flash"); btn.disabled = false; }
  }

  async function runDeepDiag(btn) {
    const outEl = document.getElementById("diagReport");
    if (btn) { btn.disabled = true; btn.textContent = Ax.tr("Đang chẩn đoán...", "Running audit..."); }
    if (outEl) {
      outEl.style.display = "block";
      outEl.textContent = Ax.tr("Đang thu thập số liệu thực từ nhân hệ thống...", "Collecting live kernel telemetry...");
    }

    const [memRes, psiRes, dfRes, a11yRes, gfxRes, sfCompRes, wlRes, exitRes, frzRes] = await Promise.all([
      Ax.exec("cat /proc/meminfo"),
      Ax.exec("echo ==PMEM== ; cat /proc/pressure/memory 2>/dev/null ; echo ==PIO== ; cat /proc/pressure/io 2>/dev/null ; echo ==PCPU== ; cat /proc/pressure/cpu 2>/dev/null ; true"),
      Ax.exec("df -h /data 2>/dev/null | tail -n1"),
      Ax.exec("settings get secure enabled_accessibility_services"),
      Ax.exec("dumpsys gfxinfo com.android.systemui 2>/dev/null | grep -E 'Pipeline=|Janky frames:|50th percentile:|95th percentile:|99th percentile:|Number Missed Vsync:|Number High input latency:|Number Slow UI thread:' | head -n 10"),
      Ax.exec("dumpsys SurfaceFlinger 2>/dev/null | grep -E 'Client composition|Device composition' | head -n 4"),
      Ax.exec("dumpsys power 2>/dev/null | awk '/Wake Locks:/{f=1;next} f && NF==0{exit} f{print}' | head -n 12"),
      Ax.exec("dumpsys activity exit-info 2>/dev/null | grep -E 'reason=CRASH|reason=ANR' | head -n 6"),
      Ax.exec("dumpsys activity 2>/dev/null | awk '/Apps frozen:/{f=1;next} f && NF==0{exit} f{print}' | wc -l")
    ]);

    const lines = [];

    // 1. RAM & Virtual Swap check
    const memTxt = memRes.stdout || "";
    const mTot = Number((memTxt.match(/MemTotal:\s+(\d+)/) || [])[1] || 0);
    const mAvail = Number((memTxt.match(/MemAvailable:\s+(\d+)/) || [])[1] || 0);
    const sTot = Number((memTxt.match(/SwapTotal:\s+(\d+)/) || [])[1] || 0);
    const sFree = Number((memTxt.match(/SwapFree:\s+(\d+)/) || [])[1] || 0);
    const ramGb = (mTot / 1048576).toFixed(1);
    const availGb = (mAvail / 1048576).toFixed(1);
    const swapGb = (sTot / 1048576).toFixed(1);
    const swapUsedGb = ((sTot - sFree) / 1048576).toFixed(1);
    lines.push("[1] RAM & Swap: " + availGb + "/" + ramGb + " GB free | Swap: " + swapUsedGb + "/" + swapGb + " GB");
    if (mTot >= 3000000 && sTot >= 1500000) {
      lines.push("    ! " + Ax.tr("CẢNH BÁO: Đang bật Swap/RAM ảo lớn (" + swapGb + "GB). Tắt Mở rộng RAM ảo trong Cài đặt để tránh khựng bộ nhớ (đặc biệt trên eMMC).", "WARNING: Large Swap/Virtual RAM (" + swapGb + "GB) active. Disable RAM Expansion in Settings to avoid flash stutter."));
    }

    // 2. Linux PSI (Pressure Stall Information)
    const psi = Ax.parseTags(psiRes.stdout, ["PMEM", "PIO", "PCPU"]);
    const memFull = Number((psi.PMEM.match(/full avg10=([0-9.]+)/) || [])[1] || 0);
    const memSome = Number((psi.PMEM.match(/some avg10=([0-9.]+)/) || [])[1] || 0);
    const ioSome = Number((psi.PIO.match(/some avg10=([0-9.]+)/) || [])[1] || 0);
    const cpuSome = Number((psi.PCPU.match(/some avg10=([0-9.]+)/) || [])[1] || 0);
    lines.push("[2] Linux PSI (avg10): CPU=" + cpuSome + "% | MEM some=" + memSome + "% full=" + memFull + "% | IO=" + ioSome + "%");
    if (memSome > 20 || memFull > 2) {
      lines.push("    ! " + Ax.tr("CẢNH BÁO: Áp lực RAM/Swap cao (thrashing). Nên ngủ đông bớt app nền hoặc tắt RAM ảo.", "WARNING: High RAM/Swap pressure (thrashing). Hibernate background apps or disable virtual RAM."));
    }

    // 3. Internal Storage FTL check
    const dfLine = (dfRes.stdout || "").trim();
    const usePctM = dfLine.match(/(\d+)%/);
    const usePct = usePctM ? Number(usePctM[1]) : 0;
    lines.push("[3] " + Ax.tr("Bộ nhớ trong (/data): ", "Internal storage (/data): ") + (usePct ? usePct + "% used" : Ax.tr("Không rõ", "Unknown")));
    if (usePct >= 80) {
      lines.push("    ! " + Ax.tr("CẢNH BÁO: Bộ nhớ đầy >= 80% làm tăng vọt F2FS GC & khuếch đại ghi FTL. Hãy giữ trống >= 20% và chạy TRIM Flash.", "WARNING: Storage >= 80% full triggers F2FS GC spikes & FTL write amplification. Keep >= 20% free and run TRIM Flash."));
    }

    // 4. Accessibility Services Audit
    const a11yRaw = (a11yRes.stdout || "").trim();
    const a11yList = (!a11yRaw || a11yRaw === "null") ? [] : a11yRaw.split(":").map((s) => s.trim()).filter(Boolean);
    lines.push("[4] " + Ax.tr("Dịch vụ Trợ năng (Accessibility): ", "Accessibility hooks: ") + a11yList.length);
    if (a11yList.length) {
      a11yList.slice(0, 4).forEach((s) => lines.push("    - " + s));
      lines.push("    ! " + Ax.tr("Gợi ý: Tắt dịch vụ Trợ năng thừa để tránh trễ chạm & tụt Hz.", "Tip: Disable unused Accessibility services to prevent touch/Hz drops."));
    } else {
      lines.push("    OK (" + Ax.tr("Sạch, không có hook chặn chạm", "Clean, no touch hooks") + ")");
    }

    // 5. HWUI 5-way Jank & SurfaceFlinger HWC Composition
    const gfxLines = (gfxRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    lines.push("[5] " + Ax.tr("Đồ họa & 5 chỉ số giật (SystemUI):", "Graphics & 5-way jank (SystemUI):"));
    if (gfxLines.length) gfxLines.slice(0, 6).forEach((l) => lines.push("    - " + l));
    else lines.push("    - " + Ax.tr("Chưa có dữ liệu gfxinfo", "No gfxinfo data yet"));
    const sfComp = (sfCompRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (sfComp.length) sfComp.slice(0, 2).forEach((l) => lines.push("    - HWC: " + l));

    // 6. Active WakeLocks & Recent Crashes
    const wlLines = (wlRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    lines.push("[6] Active WakeLocks: " + wlLines.length);
    wlLines.slice(0, 3).forEach((l) => lines.push("    - " + l.slice(0, 90)));

    const exLines = (exitRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    lines.push("[7] " + Ax.tr("App crash/ANR gần đây: ", "Recent app crashes/ANR: ") + exLines.length);
    exLines.slice(0, 3).forEach((l) => lines.push("    - " + l.slice(0, 90)));

    const frzCount = Number(((frzRes.stdout || "").match(/\d+/) || [0])[0]) || 0;
    lines.push("[8] " + Ax.tr("Cached Apps Freezer (cgroup v2): ", "Cached Apps Freezer (cgroup v2): ") + frzCount + Ax.tr(" tiến trình đang đóng băng", " processes frozen"));

    if (outEl) outEl.textContent = lines.join("\n");
    const qaWrap = document.getElementById("diagQuickActions");
    if (qaWrap) {
      qaWrap.innerHTML = "";
      const qaBtns = [];
      if (a11yList.length > 0) {
        qaBtns.push({ label: Ax.tr("Mở cài đặt Trợ năng", "Open Accessibility"), act: "android.settings.ACCESSIBILITY_SETTINGS" });
      }
      if (mTot >= 3000000 && sTot >= 1500000) {
        qaBtns.push({ label: Ax.tr("Mở cài đặt RAM ảo", "Open RAM / Device Info"), act: "android.settings.DEVICE_INFO_SETTINGS" });
      }
      if (usePct >= 80) {
        qaBtns.push({ label: Ax.tr("Mở cài đặt Bộ nhớ", "Open Storage"), act: "android.settings.INTERNAL_STORAGE_SETTINGS" });
      }
      qaWrap.style.display = qaBtns.length ? "flex" : "none";
      qaBtns.forEach((item) => {
        const b = document.createElement("button");
        b.className = "btn btn-tonal";
        b.style.flex = "1";
        b.textContent = item.label;
        b.addEventListener("click", () => Ax.exec("am start -a " + item.act + " >/dev/null 2>&1 ; true"));
        qaWrap.appendChild(b);
      });
    }
    Ax.log("Deep diagnostics v2.1.1 completed (PSI mem=" + memSome + "%, storage=" + usePct + "%, a11y=" + a11yList.length + ")");
    Ax.toast(Ax.tr("Đã xong chẩn đoán sâu", "Deep diagnostics complete"));
    if (btn) { btn.textContent = Ax.tr("Chạy chẩn đoán sâu", "Run deep diagnostics"); btn.disabled = false; }
  }

  async function coolDownNow(btn) {
    if (btn) {
      btn.disabled = true;
      btn.textContent = Ax.tr("Đang hạ nhiệt...", "Cooling...");
    }
    const cmd =
      "cmd power set-fixed-performance-mode-enabled false" +
      " ; cmd wifi force-low-latency-mode disabled >/dev/null 2>&1 ; cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1" +
      " ; settings put system peak_refresh_rate 60.0" +
      " ; settings put system min_refresh_rate 60.0" +
      " ; settings put global disable_window_blurs 1" +
      " ; settings put global wifi_scan_always_enabled 0" +
      " ; settings put global ble_scan_always_enabled 0" +
      " ; cmd wifi set-scan-always-available disabled" +
      " ; settings put global mobile_data_always_on 0" +
      buildOemCmd("battery") + " ; true";
    await Ax.exec(cmd);
    const bat = await Ax.exec("dumpsys battery | grep -m1 'temperature:'");
    const tm = bat.stdout.match(/(\d+)/);
    const tempTxt = tm ? " (" + (Number(tm[1]) / 10).toFixed(1) + "°C)" : "";
    const msg = Ax.tr("Đã hạ tải CPU/GPU về 60Hz & dọn nền", "Dropped to 60Hz, paused boost & cleared idle load") + tempTxt;
    Ax.log("OK: CoolDown" + tempTxt);
    Ax.toast(msg);
    await Promise.allSettled([refreshStats(), loadStates()]);
    if (btn) {
      btn.textContent = Ax.tr("Hạ nhiệt ngay", "Cool down now");
      btn.disabled = false;
    }
  }

  async function cleanRam(btn) {
    btn.disabled = true;
    btn.textContent = Ax.tr("Đang dọn...", "Cleaning...");
    const readMb = async () => {
      const m = await Ax.exec("cat /proc/meminfo");
      const hit = m.stdout.match(/MemAvailable:\s+(\d+)/);
      return hit ? Math.round(Number(hit[1]) / 1024) : 0;
    };
    const before = await readMb();
    const psRes = await Ax.exec("ps -A -o NAME 2>/dev/null");
    const targets = [...new Set(
      (psRes.stdout || "").split(/\r?\n/).map((s) => s.trim())
        .filter((p) => /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/.test(p) && !Ax.isProtected(p) && !p.includes("gms"))
    )].slice(0, 16);
    if (targets.length) {
      await runChunked(targets, 4, (p) => "am send-trim-memory " + p + " BACKGROUND >/dev/null 2>&1 ; am make-uid-idle " + p + " >/dev/null 2>&1");
    }
    await Ax.exec("pm trim-caches 512M >/dev/null 2>&1 ; (sm fstrim >/dev/null 2>&1 &) ; true");
    const freed = (await readMb()) - before;
    const msg = freed > 5
      ? Ax.tr("Đã giải phóng +" + freed + " MB RAM", "Freed +" + freed + " MB RAM")
      : Ax.tr("Đã dọn cache & giải phóng nền", "Cache trimmed & background cleared");
    Ax.log("OK: " + msg);
    Ax.toast(msg);
    await refreshStats();
    btn.textContent = Ax.tr("Dọn RAM & Cache", "Clean RAM & Cache");
    btn.disabled = false;
  }

  async function killDaemonSafe() {
    const pidRes = await Ax.exec("cat " + P.dir + "/service.pid 2>/dev/null");
    const pid = (pidRes.stdout || "").trim();
    if (/^\d+$/.test(pid)) {
      await Ax.exec("kill " + pid + " 2>/dev/null ; rm -f " + P.dir + "/service.pid ; true");
    } else {
      await Ax.exec("rm -f " + P.dir + "/service.pid ; true");
    }
  }

  async function runChunked(items, chunkSize, fn) {
    for (let i = 0; i < items.length; i += chunkSize) {
      const slice = items.slice(i, i + chunkSize);
      const cmd = slice.map(fn).join(" ; ") + " ; true";
      await Ax.exec(cmd, 30000);
    }
  }

  async function restoreStock(btn) {
    const setBtn = (vi, en) => { if (btn) { btn.disabled = true; btn.textContent = Ax.tr(vi, en); } };
    setBtn("Khôi phục (1/4)...", "Restoring (1/4)...");

    // Phase 1: Stop daemon & zero ALL automation flags using literal paths (no shell vars/quotes)
    await killDaemonSafe();
    const flagList = [
      "autoboost", "autodnd", "autobright", "autolowbat", "autodoze",
      "automaint", "autoclean", "autocharge", "autoshizuku", "freeform", "forcemaxhz"
    ];
    const p1 = "mkdir -p " + P.dir + " ; " +
      flagList.map((f) => "echo 0 > " + P.dir + "/" + f).join(" ; ") +
      " ; rm -f " + P.dir + "/fix_notif ; echo balanced > " + P.profile + " ; echo reset > " + P.dpiMode + " ; true";
    const r1 = await Ax.exec(p1, 20000);
    Ax.log("Restore 1/4 flags: errno=" + r1.errno + (r1.stderr ? " (" + r1.stderr + ")" : ""));

    // Phase 2: Read frozen.txt & disabled.txt in JS and restore in small literal chunks
    setBtn("Khôi phục app (2/4)...", "Restoring apps (2/4)...");
    const [frRes, dsRes] = await Promise.all([
      Ax.exec("cat " + P.frozen + " 2>/dev/null"),
      Ax.exec("cat " + P.disabled + " 2>/dev/null")
    ]);
    const frozenPkgs = [...new Set((frRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg))];
    const disabledPkgs = [...new Set((dsRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg))];

    if (frozenPkgs.length) {
      await runChunked(frozenPkgs, 4, (p) =>
        "cmd appops set " + p + " RUN_ANY_IN_BACKGROUND allow >/dev/null 2>&1" +
        " ; cmd appops set " + p + " RUN_IN_BACKGROUND allow >/dev/null 2>&1" +
        " ; cmd appops set " + p + " WAKE_LOCK allow >/dev/null 2>&1" +
        " ; cmd appops set " + p + " SCHEDULE_EXACT_ALARM default >/dev/null 2>&1" +
        " ; cmd app_hibernation set-state " + p + " false >/dev/null 2>&1" +
        " ; am set-standby-bucket " + p + " active >/dev/null 2>&1"
      );
      await Ax.exec("rm -f " + P.frozen + " ; touch " + P.frozen + " ; true");
    }
    if (disabledPkgs.length) {
      await runChunked(disabledPkgs, 4, (p) => "pm enable " + p + " >/dev/null 2>&1");
      await Ax.exec("rm -f " + P.disabled + " ; touch " + P.disabled + " ; true");
    }
    Ax.log("Restore 2/4 apps: woke=" + frozenPkgs.length + " enabled=" + disabledPkgs.length);

    // Phase 3: Read games.txt in JS and reset all game overrides in small literal chunks
    setBtn("Khôi phục game (3/4)...", "Restoring games (3/4)...");
    const gmRes = await Ax.exec("cat " + P.games + " 2>/dev/null");
    const gamePkgs = [...new Set((gmRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg))];
    if (gamePkgs.length) {
      await runChunked(gamePkgs, 4, (p) =>
        "cmd game reset " + p + " >/dev/null 2>&1" +
        " ; device_config delete game_overlay " + p + " >/dev/null 2>&1" +
        " ; cmd game mode standard " + p + " >/dev/null 2>&1" +
        " ; dumpsys deviceidle whitelist -" + p + " >/dev/null 2>&1"
      );
    }
    Ax.log("Restore 3/4 games: reset=" + gamePkgs.length);

    // Phase 4: Restore system settings, DPI, ColorOS/OEM overrides, HDR & telemetry
    setBtn("Khôi phục hệ thống (4/4)...", "Restoring system (4/4)...");
    const bRes = await Ax.exec("cat " + P.backup + " 2>/dev/null");
    const cmds = [
      "cmd power set-fixed-performance-mode-enabled false >/dev/null 2>&1",
      "cmd wifi force-low-latency-mode disabled >/dev/null 2>&1",
      "cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1",
      "cmd notification set_dnd off >/dev/null 2>&1",
      "cmd netpolicy set restrict-background false >/dev/null 2>&1",
      (S.baseDpiType === "override" && S.baseDpi ? "wm density " + S.baseDpi : "wm density reset") + " >/dev/null 2>&1",
      "settings delete secure oplus_customize_screen_refresh_rate >/dev/null 2>&1",
      "settings delete system user_refresh_rate >/dev/null 2>&1",
      "cmd deviceidle unforce >/dev/null 2>&1",
      "settings put global low_power 0 >/dev/null 2>&1",
      "device_config delete activity_manager_native_boot use_freezer >/dev/null 2>&1",
      "settings delete global angle_gl_driver_selection_pkgs >/dev/null 2>&1",
      "settings delete global angle_gl_driver_selection_values >/dev/null 2>&1",
      "device_config delete activity_manager use_compaction >/dev/null 2>&1",
      "device_config delete activity_manager bg_current_drain_auto_restrict_abusive_apps_enabled >/dev/null 2>&1",
      "device_config delete activity_manager max_phantom_processes >/dev/null 2>&1",
      "device_config delete activity_manager max_cached_processes >/dev/null 2>&1",
      "device_config delete activity_manager max_empty_time_millis >/dev/null 2>&1",
      "settings delete global settings_enable_monitor_phantom_procs >/dev/null 2>&1",
      "settings put global force_resizable_activities 0 >/dev/null 2>&1",
      "settings put global enable_freeform_support 0 >/dev/null 2>&1",
      "settings put global enable_non_resizable_multi_window 0 >/dev/null 2>&1",
      "settings put global enable_sizecompat_freeform 0 >/dev/null 2>&1",
      "dumpsys deviceidle whitelist +com.google.android.gms >/dev/null 2>&1",
      "cmd autofill set log_level default >/dev/null 2>&1",
      "cmd looper_stats enable >/dev/null 2>&1",
      "cmd dropbox restore-defaults >/dev/null 2>&1",
      "cmd binder_calls_stats --reset >/dev/null 2>&1",
      "cmd wifi set-scan-always-available enabled >/dev/null 2>&1",
      "pm path com.heytap.htms >/dev/null 2>&1 && am set-standby-bucket com.heytap.htms active >/dev/null 2>&1",
      "cmd display set-user-disabled-hdr-types >/dev/null 2>&1",
      "settings delete global user_disabled_hdr_formats >/dev/null 2>&1",
      "settings delete global are_user_disabled_hdr_formats_allowed >/dev/null 2>&1",
      "logcat -G 256K >/dev/null 2>&1",
      "settings delete global adservices_measurement_enabled >/dev/null 2>&1",
      "settings delete global adservices_topics_enabled >/dev/null 2>&1",
      "settings delete global adservices_fledge_enabled >/dev/null 2>&1",
      "settings delete global network_scoring_ui_enabled >/dev/null 2>&1",
      "settings delete global network_recommendations_enabled >/dev/null 2>&1",
      "settings delete global wifi_wakeup_enabled >/dev/null 2>&1"
    ];

    if (bRes.stdout) {
      bRes.stdout.split(/\r?\n/).forEach((line) => {
        const m = line.match(/^(global|secure|system):([a-zA-Z0-9_]+)=(.*)$/);
        if (!m) return;
        const val = m[3].trim();
        if (!val || val === "null") cmds.push("settings delete " + m[1] + " " + m[2] + " >/dev/null 2>&1");
        else if (/^[a-zA-Z0-9._-]+$/.test(val)) cmds.push("settings put " + m[1] + " " + m[2] + " " + val + " >/dev/null 2>&1");
      });
    }
    cmds.push(
      "settings put global window_animation_scale 1.0 >/dev/null 2>&1",
      "settings put global transition_animation_scale 1.0 >/dev/null 2>&1",
      "settings put global animator_duration_scale 1.0 >/dev/null 2>&1",
      "settings delete global cached_apps_freezer >/dev/null 2>&1",
      "device_config delete activity_manager_native_boot use_freezer >/dev/null 2>&1",
      "settings delete global angle_gl_driver_selection_pkgs >/dev/null 2>&1",
      "settings delete global angle_gl_driver_selection_values >/dev/null 2>&1",
      "settings delete global disable_window_blurs >/dev/null 2>&1",
      "settings delete system peak_refresh_rate >/dev/null 2>&1",
      "settings delete system min_refresh_rate >/dev/null 2>&1",
      "settings put secure long_press_timeout 400 >/dev/null 2>&1",
      "settings delete secure multi_press_timeout >/dev/null 2>&1",
      "settings put system pointer_speed 0 >/dev/null 2>&1",
      "settings put system sound_effects_enabled 1 >/dev/null 2>&1",
      "settings put system haptic_feedback_enabled 1 >/dev/null 2>&1",
      "settings put global wifi_scan_always_enabled 1 >/dev/null 2>&1",
      "settings put global ble_scan_always_enabled 1 >/dev/null 2>&1",
      "settings put global private_dns_mode off >/dev/null 2>&1",
      "settings delete global private_dns_specifier >/dev/null 2>&1",
      "settings put global mobile_data_always_on 1 >/dev/null 2>&1",
      "settings delete global wifi_sleep_policy >/dev/null 2>&1",
      "settings delete global tcp_default_init_rwnd >/dev/null 2>&1"
    );

    await Ax.run(cmds.join(" ; ") + " ; true", Ax.tr("Đã khôi phục toàn bộ cài đặt & app về gốc", "Restored all settings & apps to stock"));
    try {
      [...(S.games || []), ...gamePkgs].forEach((pkg) => {
        Ax.store.del("ax_ds_" + pkg);
        Ax.store.del("ax_fps_" + pkg);
        Ax.store.del("ax_aot_" + pkg);
      });
    } catch (_) {}
    const postTasks = [loadStates(), loadDpiState(), refreshStats()];
    if (Ax.apps && typeof Ax.apps.loadManaged === "function") postTasks.push(Ax.apps.loadManaged());
    if (Ax.games && typeof Ax.games.load === "function") postTasks.push(Ax.games.load());
    await Promise.allSettled(postTasks);
    if (btn) { btn.textContent = Ax.tr("Khôi phục gốc", "Restore stock"); btn.disabled = false; }
  }

  async function setMasterEnabled(on) {
    if (!on) {
      await Ax.exec("mkdir -p " + P.dir + " ; echo 0 > " + P.dir + "/enabled ; true");
      await killDaemonSafe();
      await restoreStock(null);
      await Ax.exec("mkdir -p " + P.dir + " ; echo 0 > " + P.dir + "/enabled ; true");
      const sw = document.getElementById("swMaster");
      if (sw) sw.checked = false;
      Ax.toast(Ax.tr("Đã tắt AxPulse Engine & trả về mặc định", "AxPulse Engine paused & stock restored"));
    } else {
      await Ax.exec("mkdir -p " + P.dir + " ; echo 1 > " + P.dir + "/enabled ; true");
      const cur = (await Ax.exec("cat " + P.profile + " 2>/dev/null")).stdout || "balanced";
      await applyProfile(["balanced", "gaming", "battery", "lite"].includes(cur) ? cur : "balanced");
      const sw = document.getElementById("swMaster");
      if (sw) sw.checked = true;
      Ax.toast(Ax.tr("Đã bật lại AxPulse Engine", "AxPulse Engine enabled"));
    }
  }


  function updateHardwareTierCard(ramGb) {
    const card = document.getElementById("tierCard");
    const titleEl = document.getElementById("tierTitle");
    const descEl = document.getElementById("tierDesc");
    if (!card || !titleEl || !descEl || !ramGb) return;
    let tier = 2;
    if (ramGb <= 4.2) tier = 1;
    else if (ramGb > 6.8) tier = 3;
    S.hwTier = tier;
    card.style.display = "block";
    if (tier === 1) {
      titleEl.textContent = Ax.tr("Phân tầng phần cứng: Tầng 1 · Siêu yếu (" + ramGb.toFixed(1) + " GB RAM)", "Hardware Tier: Tier 1 · Low-RAM (" + ramGb.toFixed(1) + " GB RAM)");
      descEl.textContent = Ax.tr("Khuyến nghị: Siêu nhẹ + Freezer + Game downscale 70-75% / 30-45 FPS", "Recommended: Ultra Lite + Freezer + 70-75% game downscale / 30-45 FPS");
    } else if (tier === 2) {
      titleEl.textContent = Ax.tr("Phân tầng phần cứng: Tầng 2 · Tầm trung (" + ramGb.toFixed(1) + " GB RAM)", "Hardware Tier: Tier 2 · Mid-range (" + ramGb.toFixed(1) + " GB RAM)");
      descEl.textContent = Ax.tr("Khuyến nghị: Cân bằng + Freezer + Downscale 80-85% cho game 3D nặng", "Recommended: Balanced + Freezer + 80-85% downscale for heavy 3D games");
    } else {
      titleEl.textContent = Ax.tr("Phân tầng phần cứng: Tầng 3 · Flagship (" + ramGb.toFixed(1) + " GB RAM)", "Hardware Tier: Tier 3 · Flagship (" + ramGb.toFixed(1) + " GB RAM)");
      descEl.textContent = Ax.tr("Khuyến nghị: Cân bằng / Hiệu năng + giữ độ phân giải gốc (100%)", "Recommended: Balanced / Performance + native resolution (100%)");
    }
  }

  async function applyRecommendedTier(btn) {
    if (btn) btn.disabled = true;
    try {
      const tier = S.hwTier || 2;
      const prof = tier === 1 ? "lite" : "balanced";
      await applyProfile(prof);
      if (tier <= 2) {
        await Ax.exec("settings put global cached_apps_freezer enabled ; device_config put activity_manager_native_boot use_freezer true >/dev/null 2>&1 ; true");
      }
      await loadStates();
      Ax.toast(Ax.tr("Đã áp dụng cấu hình tối ưu cho Tầng " + tier, "Applied Tier " + tier + " recommended setup"));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function updateFreezerCount() {
    const el = document.getElementById("freezerDesc");
    if (!el) return;
    const res = await Ax.exec("dumpsys activity 2>/dev/null | awk '/Apps frozen:/{f=1;next} f && NF==0{exit} f{print}' | wc -l");
    const cnt = Number(((res.stdout || "").match(/\d+/) || [0])[0]) || 0;
    const baseTxt = Ax.tr("Bật cached_apps_freezer & cgroup v2 freezer", "Enable cached_apps_freezer & cgroup v2 freezer");
    el.textContent = cnt > 0
      ? baseTxt + " • " + Ax.tr("Đang đóng băng: " + cnt + " tiến trình", "Frozen now: " + cnt + " processes")
      : baseTxt;
  }

  function populateGfxTargets() {
    const sel = document.getElementById("gfxTargetSel");
    if (!sel) return;
    const prev = sel.value || "com.android.systemui";
    sel.innerHTML = "";
    const addOpt = (val, label) => {
      const o = document.createElement("option");
      o.value = val;
      o.textContent = label;
      sel.appendChild(o);
    };
    addOpt("com.android.systemui", "SystemUI (com.android.systemui)");
    (S.games || []).forEach((pkg) => {
      const lbl = S.appMap[pkg]?.label || pkg;
      addOpt(pkg, lbl + " (" + pkg + ")");
    });
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  async function resetGfxStats(btn) {
    const sel = document.getElementById("gfxTargetSel");
    const pkg = sel ? sel.value : "com.android.systemui";
    if (!Ax.validPkg(pkg)) return;
    if (btn) btn.disabled = true;
    await Ax.exec("dumpsys gfxinfo " + pkg + " reset >/dev/null 2>&1 ; true");
    const out = document.getElementById("gfxReport");
    if (out) {
      out.style.display = "block";
      out.textContent = Ax.tr(
        "Đã reset mốc đo cho " + pkg + ". Hãy cuộn/chơi 15-30 giây rồi bấm 'Đọc P95 / P99'.",
        "Baseline reset for " + pkg + ". Scroll or play 15-30s then tap 'Read P95 / P99'."
      );
    }
    Ax.toast(Ax.tr("Đã reset mốc đo gfxinfo", "GfxInfo baseline reset"));
    if (btn) btn.disabled = false;
  }

  async function measureGfxStats(btn) {
    const sel = document.getElementById("gfxTargetSel");
    const pkg = sel ? sel.value : "com.android.systemui";
    if (!Ax.validPkg(pkg)) return;
    if (btn) btn.disabled = true;
    const res = await Ax.exec(
      "dumpsys gfxinfo " + pkg + " 2>/dev/null | grep -E 'Total frames rendered:|Janky frames:|50th percentile:|90th percentile:|95th percentile:|99th percentile:|Number Missed Vsync:|Number High input latency:|Number Slow UI thread:' | head -n 12"
    );
    const out = document.getElementById("gfxReport");
    const lines = (res.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (out) {
      out.style.display = "block";
      out.textContent = lines.length
        ? ("Target: " + pkg + "\n" + lines.join("\n"))
        : Ax.tr("Chưa có dữ liệu khung hình cho " + pkg + " (hãy mở app/game đó trước).", "No frame data yet for " + pkg + " (open the app/game first).");
    }
    Ax.log("GfxInfo (" + pkg + "): " + (lines[1] || lines[0] || "empty"));
    if (btn) btn.disabled = false;
  }


  async function checkDaemonHealth() {
    const el = document.getElementById("daemonStatus");
    if (!el) return;
    const res = await Ax.exec("echo ==PID== ; cat " + P.pidFile + " 2>/dev/null ; echo ==PATH== ; cat " + P.svcPath + " 2>/dev/null ; echo ==ST== ; cat " + P.svcState + " 2>/dev/null");
    const t = Ax.parseTags(res.stdout, ["PID", "PATH", "ST"]);
    const pid = (t.PID || "").trim();
    if (t.PATH && /^\/[a-zA-Z0-9._\/-]+service\.sh$/.test(t.PATH.trim())) {
      S.svcPath = t.PATH.trim();
    }
    if (/^\d+$/.test(pid)) {
      const cmdRes = await Ax.exec("grep -a -qE 'axpulsed|service\\.sh' /proc/" + pid + "/cmdline 2>/dev/null && echo ==ALIVE==");
      if ((cmdRes.stdout || "").includes("==ALIVE==")) {
        el.textContent = Ax.tr("Đang chạy ổn định (PID " + pid + ")", "Running healthy (PID " + pid + ")");
        el.style.color = "var(--ok)";
        return true;
      }
    }
    if ((t.ST || "").trim() === "idle") {
      el.textContent = Ax.tr("Chế độ tiết kiệm (không cần daemon nền)", "One-shot mode (zero background daemon)");
      el.style.color = "var(--muted)";
      return true;
    }
    el.textContent = Ax.tr("Đã dừng (có thể bị ROM diệt nền)", "Stopped (may be killed by ROM)");
    el.style.color = "var(--warn)";
    return false;
  }

  async function restartDaemon(btn) {
    if (btn) btn.disabled = true;
    try {
      let sp = S.svcPath || "";
      if (!sp) {
        const r = await Ax.exec("cat " + P.svcPath + " 2>/dev/null");
        const cand = (r.stdout || "").trim();
        if (/^\/[a-zA-Z0-9._\/-]+service\.sh$/.test(cand)) sp = cand;
      }
      if (!sp) {
        Ax.toast(Ax.tr("Không tìm thấy đường dẫn service.sh — hãy bật lại plugin trong AxManager", "service.sh path not found — re-toggle plugin in AxManager"));
        return;
      }
      await Ax.exec("nohup sh " + sp + " >/dev/null 2>&1 &");
      await new Promise((r) => setTimeout(r, 650));
      const alive = await checkDaemonHealth();
      Ax.toast(alive ? Ax.tr("Đã khởi chạy lại daemon", "Daemon restarted") : Ax.tr("Không thể khởi chạy daemon", "Failed to restart daemon"));
      Ax.log("Daemon restart -> " + (alive ? "OK" : "FAIL"));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function exportConfig(btn) {
    if (btn) btn.disabled = true;
    try {
      const profRes = await Ax.exec("echo ==PROF== ; cat " + P.profile + " 2>/dev/null ; echo ==AP== ; settings get global angle_gl_driver_selection_pkgs 2>/dev/null ; echo ==AV== ; settings get global angle_gl_driver_selection_values 2>/dev/null");
      const t = Ax.parseTags(profRes.stdout, ["PROF", "AP", "AV"]);
      const gamePrefs = {};
      (S.games || []).forEach((pkg) => {
        gamePrefs[pkg] = {
          ds: Ax.store.get("ax_ds_" + pkg, "0.85"),
          fps: Ax.store.get("ax_fps_" + pkg, "0"),
          aot: Ax.store.get("ax_aot_" + pkg, "")
        };
      });
      const payload = {
        version: "v2.1.1",
        exportedAt: new Date().toISOString(),
        profile: (t.PROF || "balanced").trim(),
        games: S.games || [],
        gamePrefs,
        frozen: S.frozen || [],
        disabled: S.disabled || [],
        uninstalled: S.uninstalled || [],
        anglePkgs: t.AP && t.AP !== "null" ? t.AP.trim() : "",
        angleVals: t.AV && t.AV !== "null" ? t.AV.trim() : ""
      };
      const jsonStr = JSON.stringify(payload, null, 2);
      const bytes = new TextEncoder().encode(jsonStr);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const b64 = btoa(bin);
      const res = await Ax.exec("mkdir -p /sdcard/Download && echo " + b64 + " | base64 -d > " + P.backupJson + " && echo ==OK==");
      if ((res.stdout || "").includes("==OK==")) {
        Ax.log("Exported config -> " + P.backupJson);
        Ax.toast(Ax.tr("Đã xuất cấu hình ra Download/axpulse_backup.json", "Exported to Download/axpulse_backup.json"));
      } else {
        Ax.toast(Ax.tr("Không ghi được file sao lưu", "Failed to write backup file"));
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function importConfig(btn) {
    if (btn) btn.disabled = true;
    try {
      const res = await Ax.exec("cat " + P.backupJson + " 2>/dev/null");
      if (!res.stdout || !res.stdout.trim()) {
        Ax.toast(Ax.tr("Không tìm thấy Download/axpulse_backup.json", "Download/axpulse_backup.json not found"));
        return;
      }
      let cfg;
      try { cfg = JSON.parse(res.stdout); } catch (_) {
        Ax.toast(Ax.tr("File JSON sao lưu bị lỗi cú pháp", "Invalid backup JSON file"));
        return;
      }
      const cleanList = (arr) => [...new Set((Array.isArray(arr) ? arr : []).filter((p) => typeof p === "string" && Ax.validPkg(p) && !Ax.isProtected(p)))];
      const games = cleanList(cfg.games);
      const frozen = cleanList(cfg.frozen);
      const disabled = cleanList(cfg.disabled);
      const uninstalled = cleanList(cfg.uninstalled);

      const writeList = async (path, arr) => {
        if (!arr.length) return;
        await Ax.exec("mkdir -p " + P.dir + " ; printf '%s\n' " + arr.join(" ") + " > " + path + " ; true");
      };
      await Promise.all([
        writeList(P.games, games),
        writeList(P.frozen, frozen),
        writeList(P.disabled, disabled),
        writeList(P.uninstalled, uninstalled)
      ]);
      if (cfg.gamePrefs && typeof cfg.gamePrefs === "object") {
        Object.entries(cfg.gamePrefs).forEach(([pkg, p]) => {
          if (!Ax.validPkg(pkg) || !p) return;
          if (p.ds) Ax.store.set("ax_ds_" + pkg, String(p.ds));
          if (p.fps) Ax.store.set("ax_fps_" + pkg, String(p.fps));
          if (p.aot) Ax.store.set("ax_aot_" + pkg, String(p.aot));
        });
      }
      if (cfg.anglePkgs && cfg.angleVals && /^[a-zA-Z0-9._,]+$/.test(cfg.anglePkgs) && /^[a-zA-Z0-9._,]+$/.test(cfg.angleVals)) {
        await Ax.exec("settings put global angle_gl_driver_selection_pkgs " + cfg.anglePkgs + " ; settings put global angle_gl_driver_selection_values " + cfg.angleVals + " ; true");
      }
      if (["balanced", "gaming", "battery", "lite"].includes(cfg.profile)) {
        await applyProfile(cfg.profile);
      }
      await Promise.allSettled([Ax.games.load(), Ax.apps.loadManaged(), loadStates()]);
      Ax.system.populateGfxTargets();
      Ax.log("Imported config (" + games.length + " games, " + frozen.length + " frozen)");
      Ax.toast(Ax.tr("Đã nhập cấu hình (" + games.length + " game, " + frozen.length + " app ngủ đông)", "Imported (" + games.length + " games, " + frozen.length + " hibernated)"));
    } finally {
      if (btn) btn.disabled = false;
    }
  }


  // --- In-WebUI GitHub Release Updater (zero-$, SHA-256 verified when curl available) ---
  const APP_VERSION = "v2.1.1";
  const DEFAULT_GH_REPO = "snowgemm/AxPulse";
  const REPO_RE = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
  const ASSET_NAME_RE = /^[a-zA-Z0-9_.-]+\.zip$/;
  const GH_DL_URL_RE = /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+\/releases\/download\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
  const GH_HTML_URL_RE = /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+\/releases(\/tag\/[a-zA-Z0-9_.-]+)?$/;

  let latestRelease = null;

  function parseSemver(tag) {
    const clean = String(tag || "").trim().replace(/^[vV]/, "").split("-")[0];
    const parts = clean.split(".").map((n) => parseInt(n, 10));
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  }

  function isNewerVersion(latest, current) {
    const a = parseSemver(latest);
    const b = parseSemver(current);
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  }

  function normalizeRepo(raw) {
    return String(raw || "")
      .trim()
      .replace(/^https?:\/\/github\.com\//i, "")
      .replace(/\.git$/i, "")
      .replace(/\/+$/, "");
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function initUpdater() {
    const inp = document.getElementById("ghRepoInput");
    if (inp && !inp.value) {
      let saved = Ax.store.get("ax_gh_repo", DEFAULT_GH_REPO);
      if (saved === "snowgemm/AxPulse-Engine") {
        saved = DEFAULT_GH_REPO;
        Ax.store.set("ax_gh_repo", saved);
      }
      inp.value = saved;
    }
  }

  async function checkGithubUpdate(btn) {
    const inp = document.getElementById("ghRepoInput");
    const statusEl = document.getElementById("updateStatus");
    const notesEl = document.getElementById("updateNotes");
    const dlBtn = document.getElementById("btnDownloadUpdate");
    const openBtn = document.getElementById("btnOpenRelease");

    const repo = normalizeRepo(inp ? inp.value : DEFAULT_GH_REPO) || DEFAULT_GH_REPO;
    if (!REPO_RE.test(repo)) {
      Ax.toast(Ax.tr("Định dạng repo không hợp lệ (dùng owner/repo)", "Invalid repo format (use owner/repo)"));
      return;
    }
    if (inp) inp.value = repo;
    Ax.store.set("ax_gh_repo", repo);

    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = Ax.tr("Đang kiểm tra GitHub Releases...", "Checking GitHub Releases...");
    if (dlBtn) dlBtn.style.display = "none";
    if (openBtn) openBtn.style.display = "none";
    if (notesEl) notesEl.style.display = "none";
    latestRelease = null;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;

    try {
      const resp = await fetch("https://api.github.com/repos/" + repo + "/releases/latest", {
        headers: { Accept: "application/vnd.github+json" },
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);

      if (resp.status === 404) {
        if (statusEl) statusEl.textContent = Ax.tr("Chưa có Release nào trên " + repo, "No releases published yet on " + repo);
        Ax.toast(Ax.tr("Kho chưa có bản phát hành (Release)", "No releases found in repo"));
        return;
      }
      if (resp.status === 403) {
        if (statusEl) statusEl.textContent = Ax.tr("GitHub API đang giới hạn tần suất, thử lại sau ít phút", "GitHub API rate limit reached, retry shortly");
        return;
      }
      if (!resp.ok) {
        throw new Error("HTTP " + resp.status);
      }

      const data = await resp.json();
      const tag = String(data.tag_name || "").trim();
      const htmlUrl = String(data.html_url || "").trim();
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const zipAsset =
        assets.find((a) => a && typeof a.name === "string" && /_Rust\.zip$/i.test(a.name)) ||
        assets.find((a) => a && typeof a.name === "string" && /\.zip$/i.test(a.name)) ||
        null;
      const shaAsset = assets.find((a) => a && a.name === "SHA256SUMS.txt") || null;

      latestRelease = {
        tag,
        htmlUrl,
        assetName: zipAsset ? String(zipAsset.name) : "",
        downloadUrl: zipAsset ? String(zipAsset.browser_download_url || "") : "",
        size: zipAsset ? Number(zipAsset.size || 0) : 0,
        shaUrl: shaAsset ? String(shaAsset.browser_download_url || "") : ""
      };

      const newer = tag && isNewerVersion(tag, APP_VERSION);
      const sizeStr = latestRelease.size ? " · " + formatBytes(latestRelease.size) : "";
      const dateStr = data.published_at ? String(data.published_at).slice(0, 10) : "";

      if (statusEl) {
        if (newer) {
          statusEl.textContent = Ax.tr(
            "Có bản mới: " + tag + " (hiện tại " + APP_VERSION + ")" + sizeStr,
            "Update available: " + tag + " (current " + APP_VERSION + ")" + sizeStr
          );
        } else {
          statusEl.textContent = Ax.tr(
            "Đang dùng bản mới nhất (" + APP_VERSION + " · GitHub: " + (tag || "?") + ")" + sizeStr,
            "Up to date (" + APP_VERSION + " · GitHub: " + (tag || "?") + ")" + sizeStr
          );
        }
      }

      if (notesEl) {
        const body = String(data.body || "").trim();
        const header = (data.name || tag) + (dateStr ? " (" + dateStr + ")" : "");
        notesEl.textContent = body ? header + "\n\n" + body.slice(0, 1200) : header;
        notesEl.style.display = "block";
      }

      if (dlBtn && latestRelease.downloadUrl) {
        dlBtn.textContent = Ax.tr("Tải " + (tag || "ZIP"), "Download " + (tag || "ZIP"));
        dlBtn.style.display = "";
      }
      if (openBtn && latestRelease.htmlUrl) {
        openBtn.style.display = "";
      }
      Ax.log("GitHub check (" + repo + "): latest=" + tag + ", current=" + APP_VERSION);
    } catch (err) {
      if (timer) clearTimeout(timer);
      const msg = err && err.name === "AbortError"
        ? Ax.tr("Hết thời gian kết nối GitHub", "GitHub request timed out")
        : Ax.tr("Không kết nối được GitHub (kiểm tra mạng)", "Cannot reach GitHub (check network)");
      if (statusEl) statusEl.textContent = msg;
      Ax.log("GitHub update check failed: " + String(err));
      Ax.toast(msg);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function downloadGithubUpdate(btn) {
    if (!latestRelease || !latestRelease.downloadUrl || !latestRelease.assetName) {
      Ax.toast(Ax.tr("Hãy kiểm tra bản mới trước", "Check for updates first"));
      return;
    }
    const name = latestRelease.assetName;
    const url = latestRelease.downloadUrl;
    const shaUrl = latestRelease.shaUrl;
    if (!ASSET_NAME_RE.test(name) || !GH_DL_URL_RE.test(url)) {
      Ax.toast(Ax.tr("URL hoặc tên file ZIP không hợp lệ", "Invalid ZIP asset URL or filename"));
      return;
    }

    const statusEl = document.getElementById("updateStatus");
    if (btn) btn.disabled = true;
    try {
      const probe = await Ax.exec("command -v curl >/dev/null 2>&1 && echo ==CURL== ; true");
      const hasCurl = (probe.stdout || "").includes("==CURL==");

      if (hasCurl && Ax.hasKsu) {
        const dest = "/sdcard/Download/" + name;
        if (statusEl) statusEl.textContent = Ax.tr("Đang tải " + name + " về Download...", "Downloading " + name + " to Download...");
        const dlRes = await Ax.exec(
          "mkdir -p /sdcard/Download && curl -fLsS --connect-timeout 15 --max-time 120 -o " + dest + " " + url + " && echo ==OK==",
          130000
        );
        if (!(dlRes.stdout || "").includes("==OK==")) {
          Ax.log("curl download failed: " + (dlRes.stderr || dlRes.errno));
          Ax.toast(Ax.tr("Tải trực tiếp thất bại, đang mở trình duyệt...", "Direct download failed, opening browser..."));
          await Ax.exec("am start -a android.intent.action.VIEW -d " + url + " >/dev/null 2>&1 ; true");
          return;
        }

        // Verify SHA-256 if SHA256SUMS.txt asset is published
        let shaNote = "";
        if (shaUrl && GH_DL_URL_RE.test(shaUrl)) {
          const vRes = await Ax.exec(
            "echo ==GOT== ; sha256sum " + dest + " 2>/dev/null ; echo ==EXP== ; curl -fLsS --max-time 20 " + shaUrl + " 2>/dev/null ; true",
            25000
          );
          const tags = Ax.parseTags(vRes.stdout, ["GOT", "EXP"]);
          const gotHash = ((tags.GOT || "").split(/\s+/)[0] || "").toLowerCase();
          const expLine = (tags.EXP || "").split(/\r?\n/).find((l) => l.includes(name));
          const expHash = expLine ? (expLine.trim().split(/\s+/)[0] || "").toLowerCase() : "";
          if (/^[0-9a-f]{64}$/.test(gotHash) && /^[0-9a-f]{64}$/.test(expHash)) {
            if (gotHash !== expHash) {
              await Ax.exec("rm -f " + dest + " ; true");
              const badMsg = Ax.tr("Lỗi kiểm tra SHA-256! File hỏng đã bị xóa.", "SHA-256 mismatch! Corrupt file removed.");
              if (statusEl) statusEl.textContent = badMsg;
              Ax.log("SHA-256 mismatch for " + name);
              Ax.toast(badMsg);
              return;
            }
            shaNote = Ax.tr(" · SHA-256 hợp lệ", " · SHA-256 verified");
          }
        }

        const okMsg = Ax.tr(
          "Đã tải Download/" + name + shaNote + " · Mở AxManager để flash",
          "Saved Download/" + name + shaNote + " · Flash in AxManager"
        );
        if (statusEl) statusEl.textContent = okMsg;
        Ax.log("Downloaded update -> " + dest + shaNote);
        Ax.toast(okMsg);
      } else if (Ax.hasKsu) {
        await Ax.exec("am start -a android.intent.action.VIEW -d " + url + " >/dev/null 2>&1 ; true");
        const msg = Ax.tr("Đã mở trình duyệt tải " + name + " về Download", "Opened browser to download " + name);
        if (statusEl) statusEl.textContent = msg;
        Ax.toast(msg);
      } else {
        window.open(url, "_blank", "noopener");
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function openGithubRelease() {
    if (!latestRelease || !latestRelease.htmlUrl) return;
    const url = latestRelease.htmlUrl;
    if (!GH_HTML_URL_RE.test(url)) return;
    if (Ax.hasKsu) {
      await Ax.exec("am start -a android.intent.action.VIEW -d " + url + " >/dev/null 2>&1 ; true");
    } else {
      window.open(url, "_blank", "noopener");
    }
  }

  Ax.system = {
    detectHardware,
    updateHzHardwareNote,
    setForceMaxHz,
    refreshStats,
    checkWifi,
    measureDns,
    loadDpiState,
    applyDpi: (v) => withRotationGuard(() => applyDpi(v)),
    applyProfile: (p) => withRotationGuard(() => applyProfile(p)),
    loadStates,
    setArtMode,
    runArtOptimize,
    runFstrim,
    runDeepDiag,
    applyRecommendedTier,
    updateFreezerCount,
    populateGfxTargets,
    resetGfxStats,
    measureGfxStats,
    checkDaemonHealth,
    restartDaemon,
    exportConfig,
    importConfig,
    initUpdater,
    checkGithubUpdate,
    downloadGithubUpdate,
    openGithubRelease,
    stopArt: () => {
      artStop = true;
      const el = document.getElementById("artStatusText");
      if (el) el.textContent = Ax.tr("Đang dừng...", "Stopping...");
    },
    cleanRam,
    coolDownNow,
    restoreStock: (b) => withRotationGuard(() => restoreStock(b)),
    setMasterEnabled
  };
})();
