(function () {
  const Ax = (window.Ax = window.Ax || {});
  const P = Ax.paths;

  async function ensureDaemonRunning() {
    const pidRes = await Ax.exec("cat " + P.dir + "/service.pid 2>/dev/null");
    const pid = (pidRes.stdout || "").trim();
    if (/^\d+$/.test(pid)) {
      const alive = await Ax.exec("cat /proc/" + pid + "/cmdline 2>/dev/null");
      if ((alive.stdout || "").includes("service.sh")) return;
    }
    await Ax.exec("nohup sh " + P.dir + "/service.sh >/dev/null 2>&1 &");
  }

  function bindFlagSwitch(id, file, onMsg, offMsg, extraOffCmd) {
    document.getElementById(id).addEventListener("change", async (e) => {
      const on = e.target.checked;
      let cmd = "mkdir -p " + P.dir + " ; echo " + (on ? "1" : "0") + " > " + P.dir + "/" + file;
      if (!on && extraOffCmd) cmd += " ; " + extraOffCmd;
      await Ax.run(cmd + " ; true", on ? Ax.tr(onMsg[0], onMsg[1]) : Ax.tr(offMsg[0], offMsg[1]));
      if (on) await ensureDaemonRunning();
    });
  }

  function wireEvents() {
    const mqLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)");
    let manualThemeSession = false;
    const applyThemeFromPref = (sysLight) => {
      if (manualThemeSession) return;
      if (typeof sysLight === "boolean") document.body.classList.toggle("light", sysLight);
      else document.body.classList.toggle("light", Boolean(mqLight && mqLight.matches));
    };
    applyThemeFromPref();
    if (mqLight && typeof mqLight.addEventListener === "function") {
      mqLight.addEventListener("change", () => applyThemeFromPref());
    }

    document.getElementById("btnTheme").addEventListener("click", () => {
      manualThemeSession = true;
      document.body.classList.toggle("light");
    });
    Ax._applyThemeFromPref = applyThemeFromPref;

    document.getElementById("btnLang").addEventListener("click", () => {
      Ax.applyI18n(Ax.lang === "vi" ? "en" : "vi", true);
      Ax.system.refreshStats();
      Ax.system.checkWifi();
      Ax.system.loadDpiState();
      Ax.system.updateHzHardwareNote();
      Ax.games.renderConfigured();
      Ax.games.renderPicker();
      Ax.apps.renderManaged();
      Ax.apps.renderPicker();
    });

    document.getElementById("btnPin").addEventListener("click", () => {
      if (Ax.hasKsu && typeof window.ksu.createShortcut === "function") {
        window.ksu.createShortcut();
        Ax.toast(Ax.tr("Đã gửi yêu cầu tạo lối tắt", "Shortcut requested"));
      } else {
        Ax.toast(Ax.tr("Mở trong AxManager để tạo lối tắt", "Open in AxManager to pin shortcut"));
      }
    });

    // Optical-Magnification Liquid Glass Draggable Bottom Navigation
    let bgScanned = false;
    const navEl = document.getElementById("bottomNav");
    const lensEl = document.getElementById("navGlassLens");
    const mirrorEl = document.getElementById("navLensMirror");
    const rimEl = document.getElementById("navGlassRim");
    const navBtns = [...document.querySelectorAll(".nav-item")];
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Clone tab icons & labels into the optical glass mirror layer (auto-syncs with data-i18n)
    if (mirrorEl && navBtns.length) {
      mirrorEl.innerHTML = "";
      navBtns.forEach((btn) => {
        const clone = document.createElement("div");
        clone.className = "nav-mirror-item";
        clone.innerHTML = btn.innerHTML;
        mirrorEl.appendChild(clone);
      });
    }

    let activeIdx = Math.max(0, navBtns.findIndex((b) => b.classList.contains("active")));
    let lensX = 0, lensTargetX = 0, lensVel = 0;
    let lensScaleX = 1, lensScaleY = 1;
    let rafId = 0;
    let dragging = false, didDrag = false, dragPid = -1;
    let startClientX = 0, lastClientX = 0, lastMoveMs = 0, dragVel = 0;
    let lastPointerActionMs = 0, holdTimer = 0;

    function getNavMetrics() {
      if (!navEl) return { innerW: 0, slotW: 0, maxX: 0 };
      const innerW = Math.max(0, navEl.clientWidth - 12);
      const slotW = innerW / Math.max(1, navBtns.length);
      return { innerW, slotW, maxX: Math.max(0, innerW - slotW) };
    }

    function syncMirrorWidth() {
      const { innerW } = getNavMetrics();
      if (mirrorEl && innerW > 0) mirrorEl.style.width = innerW + "px";
    }

    function setDraggingVisual(on) {
      if (lensEl) lensEl.classList.toggle("dragging", on);
      if (rimEl) rimEl.classList.toggle("dragging", on);
      if (!on) {
        navBtns.forEach((b) => { b.style.opacity = ""; });
      }
    }

    function renderLens() {
      if (!lensEl) return;
      const tf = "translate3d(" + lensX.toFixed(2) + "px, 0, 0) scale(" + lensScaleX.toFixed(3) + ", " + lensScaleY.toFixed(3) + ")";
      lensEl.style.transform = tf;
      if (rimEl) {
        rimEl.style.transform = tf;
        const { maxX } = getNavMetrics();
        const ratio = maxX > 0 ? Math.max(0, Math.min(1, lensX / maxX)) : 0;
        const ang = 122 + ratio * 64 + Math.max(-28, Math.min(28, dragVel * 2.4));
        rimEl.style.setProperty("--lens-angle", ang.toFixed(1) + "deg");
      }
      if (mirrorEl) mirrorEl.style.transform = "translate3d(" + (-lensX).toFixed(2) + "px, 0, 0)";
      if (dragging && lensEl.classList.contains("dragging")) {
        const { slotW } = getNavMetrics();
        if (slotW > 0) {
          const lensCenter = lensX + slotW * 0.5;
          navBtns.forEach((b, i) => {
            const tabCenter = (i + 0.5) * slotW;
            const d = Math.abs(lensCenter - tabCenter) / slotW;
            const op = d <= 0.36 ? 0 : d >= 0.68 ? 1 : (d - 0.36) / 0.32;
            b.style.opacity = op.toFixed(2);
          });
        }
      }
    }

    function stepSpring() {
      rafId = 0;
      if (dragging) {
        const stretch = Math.min(0.18, Math.abs(dragVel) * 0.011);
        const targetSX = 1.24 + stretch;
        const targetSY = 1.36 - stretch * 0.30;
        lensScaleX += (targetSX - lensScaleX) * 0.30;
        lensScaleY += (targetSY - lensScaleY) * 0.30;
        dragVel *= 0.78;
        renderLens();
        if (Math.abs(dragVel) > 0.15 || Math.abs(lensScaleX - 1.24) > 0.004 || Math.abs(lensScaleY - 1.36) > 0.004) {
          rafId = requestAnimationFrame(stepSpring);
        }
        return;
      }
      const force = (lensTargetX - lensX) * 0.26;
      lensVel = (lensVel + force) * 0.68;
      lensX += lensVel;
      const speedStretch = Math.min(0.16, Math.abs(lensVel) * 0.011);
      lensScaleX += ((1 + speedStretch) - lensScaleX) * 0.26;
      lensScaleY += ((1 - speedStretch * 0.28) - lensScaleY) * 0.26;
      renderLens();
      if (
        Math.abs(lensTargetX - lensX) > 0.25 ||
        Math.abs(lensVel) > 0.25 ||
        Math.abs(lensScaleX - 1) > 0.004 ||
        Math.abs(lensScaleY - 1) > 0.004
      ) {
        rafId = requestAnimationFrame(stepSpring);
      } else {
        lensX = lensTargetX;
        lensVel = 0;
        lensScaleX = 1;
        lensScaleY = 1;
        renderLens();
      }
    }

    function snapLensTo(idx, instant) {
      syncMirrorWidth();
      const { slotW } = getNavMetrics();
      lensTargetX = idx * slotW;
      if (instant || reducedMotion || document.body.classList.contains("lite-mode")) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        lensX = lensTargetX;
        lensVel = 0;
        lensScaleX = 1;
        lensScaleY = 1;
        renderLens();
      } else if (!rafId) {
        rafId = requestAnimationFrame(stepSpring);
      }
    }

    function switchTab(idx, instant) {
      const btn = navBtns[idx];
      if (!btn) return;
      activeIdx = idx;
      snapLensTo(idx, instant);
      if (btn.classList.contains("active")) return;
      navBtns.forEach((b) => { b.classList.remove("active"); b.setAttribute("aria-selected", "false"); });
      document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
      window.scrollTo(0, 0);
      if (btn.dataset.tab === "bg" && !bgScanned) {
        bgScanned = true;
        setTimeout(Ax.apps.scanRam, 40);
      }
    }

    navBtns.forEach((btn, idx) => {
      btn.addEventListener("click", () => {
        if (Date.now() - lastPointerActionMs < 350) return;
        switchTab(idx, false);
      });
    });

    if (navEl && lensEl) {
      let pressStartIdx = activeIdx;
      const finishDrag = (e) => {
        if (!dragging || (e && dragPid !== -1 && e.pointerId !== dragPid)) return;
        clearTimeout(holdTimer);
        dragging = false;
        dragPid = -1;
        lastPointerActionMs = Date.now();
        setDraggingVisual(false);
        const { slotW, maxX } = getNavMetrics();
        if (didDrag && slotW) {
          const freshVel = (Date.now() - lastMoveMs < 80) ? dragVel : 0;
          const nudge = Math.max(-slotW * 0.25, Math.min(slotW * 0.25, freshVel * 1.4));
          const clampedX = Math.max(0, Math.min(maxX, lensX + nudge));
          const targetIdx = Math.max(0, Math.min(navBtns.length - 1, Math.round(clampedX / slotW)));
          didDrag = false;
          switchTab(targetIdx, false);
        } else {
          didDrag = false;
          switchTab(pressStartIdx, false);
        }
      };

      navEl.addEventListener("pointerdown", (e) => {
        if (e.button && e.button !== 0) return;
        syncMirrorWidth();
        const { slotW, maxX } = getNavMetrics();
        if (!slotW) return;
        dragging = true;
        didDrag = false;
        dragPid = e.pointerId;
        startClientX = e.clientX;
        lastClientX = e.clientX;
        lastMoveMs = Date.now();
        dragVel = 0;
        const rect = navEl.getBoundingClientRect();
        const relX = e.clientX - rect.left - 6;
        pressStartIdx = Math.max(0, Math.min(navBtns.length - 1, Math.floor(relX / slotW)));
        if (pressStartIdx === activeIdx) {
          setDraggingVisual(true);
          if (!rafId) rafId = requestAnimationFrame(stepSpring);
        } else {
          clearTimeout(holdTimer);
          holdTimer = setTimeout(() => {
            if (!dragging || didDrag) return;
            didDrag = true;
            lensX = Math.max(0, Math.min(maxX, relX - slotW / 2));
            setDraggingVisual(true);
            renderLens();
            if (!rafId) rafId = requestAnimationFrame(stepSpring);
          }, 65);
        }
      });

      navEl.addEventListener("pointermove", (e) => {
        if (!dragging || e.pointerId !== dragPid) return;
        const dx = e.clientX - startClientX;
        if (!didDrag && Math.abs(dx) > 5) {
          clearTimeout(holdTimer);
          didDrag = true;
          setDraggingVisual(true);
          try { navEl.setPointerCapture(e.pointerId); } catch (_) {}
        }
        if (!didDrag) return;
        const now = Date.now();
        dragVel = e.clientX - lastClientX;
        lastClientX = e.clientX;
        lastMoveMs = now;
        const { slotW, maxX } = getNavMetrics();
        const rect = navEl.getBoundingClientRect();
        let nextX = (e.clientX - rect.left - 6) - slotW / 2;
        if (nextX < 0) nextX = nextX * 0.24;
        else if (nextX > maxX) nextX = maxX + (nextX - maxX) * 0.24;
        lensX = nextX;
        renderLens();
        if (!rafId) rafId = requestAnimationFrame(stepSpring);
      });

      navEl.addEventListener("pointerup", finishDrag);
      navEl.addEventListener("pointercancel", finishDrag);
      window.addEventListener("resize", () => snapLensTo(activeIdx, true));
      requestAnimationFrame(() => snapLensTo(activeIdx, true));
    }

    document.getElementById("swMaster").addEventListener("change", async (e) => {
      e.currentTarget.disabled = true;
      await Ax.system.setMasterEnabled(e.currentTarget.checked);
      e.currentTarget.disabled = false;
    });

        // Profiles & DPI & DNS
    document.querySelectorAll(".profile-row").forEach((r) => {
      r.addEventListener("click", () => Ax.system.applyProfile(r.dataset.profile));
    });
    document.querySelectorAll(".dpi-btn").forEach((b) => {
      b.addEventListener("click", () => Ax.system.applyDpi(b.dataset.dpi));
    });
    document.querySelectorAll(".all-ds-btn").forEach((b) => {
      b.addEventListener("click", () => Ax.games.applyAllDownscale(b.dataset.allDs));
    });
    document.getElementById("swForceMaxHz").addEventListener("change", (e) => {
      Ax.system.setForceMaxHz(e.target.checked);
    });
    document.querySelectorAll(".dns-btn").forEach((b) => {
      b.addEventListener("click", async () => {
        const val = b.dataset.dns;
        if (!["off", "one.one.one.one", "dns.google", "dns.adguard-dns.com"].includes(val)) return;
        Ax.setSeg(".dns-btn", "dns", val);
        const cmd = val === "off"
          ? "settings put global private_dns_mode off ; settings delete global private_dns_specifier ; true"
          : "settings put global private_dns_mode hostname ; settings put global private_dns_specifier " + val + " ; true";
        await Ax.run(cmd, "Private DNS: " + (val === "off" ? Ax.tr("Tắt", "Off") : val));
      });
    });

    // Network & Maintenance buttons
    document.getElementById("btnWifiCheck").addEventListener("click", Ax.system.checkWifi);
    let pingBusy = false;
    document.getElementById("btnPing").addEventListener("click", async (e) => {
      if (pingBusy) return;
      pingBusy = true;
      const b = e.currentTarget;
      b.disabled = true;
      b.textContent = Ax.tr("Đang đo...", "Testing...");
      await Ax.system.measureDns();
      b.textContent = Ax.tr("Đo Ping", "Ping test");
      b.disabled = false;
      pingBusy = false;
    });
    document.getElementById("btnBestDns").addEventListener("click", async (e) => {
      if (pingBusy) return;
      pingBusy = true;
      const b = e.currentTarget;
      b.disabled = true;
      b.textContent = Ax.tr("Đang tìm...", "Finding...");
      const items = await Ax.system.measureDns();
      // Exclude AdGuard from auto-pick (its blocklist + overseas routing can stall apps/games)
      const fastPool = items.filter((x) => x.res !== null && x.host !== "dns.adguard-dns.com").sort((a, c) => a.res.avg - c.res.avg);
      const best = fastPool[0];
      if (!best || best.res.avg >= 55) {
        Ax.setSeg(".dns-btn", "dns", "off");
        await Ax.run(
          "settings put global private_dns_mode off ; settings delete global private_dns_specifier ; true",
          Ax.tr("Đã tắt Private DNS (mạng nhà mạng nhanh hơn)", "Private DNS Off (carrier DNS is faster)")
        );
      } else {
        Ax.setSeg(".dns-btn", "dns", best.host);
        await Ax.run(
          "settings put global private_dns_mode hostname ; settings put global private_dns_specifier " + best.host + " ; true",
          best.name + " (" + best.res.avg + " ms)"
        );
      }
      b.textContent = Ax.tr("Chọn DNS nhanh nhất", "Use fastest DNS");
      b.disabled = false;
      pingBusy = false;
    });

    document.getElementById("btnClean").addEventListener("click", (e) => Ax.system.cleanRam(e.currentTarget));
    document.getElementById("btnCool").addEventListener("click", (e) => Ax.system.coolDownNow(e.currentTarget));
    let resetArmed = false;
    let resetArmTimer = null;
    document.getElementById("btnReset").addEventListener("click", async (e) => {
      const b = e.currentTarget;
      if (!resetArmed) {
        resetArmed = true;
        b.textContent = Ax.tr("Bấm lại để xác nhận", "Tap again to confirm");
        Ax.toast(Ax.tr("Bấm Khôi phục gốc thêm lần nữa để xác nhận", "Tap Restore stock again to confirm"));
        clearTimeout(resetArmTimer);
        resetArmTimer = setTimeout(() => {
          resetArmed = false;
          b.textContent = Ax.tr("Khôi phục gốc", "Restore stock");
        }, 4000);
        return;
      }
      resetArmed = false;
      clearTimeout(resetArmTimer);
      await Ax.system.restoreStock(b);
    });
    document.querySelectorAll(".art-mode-btn").forEach((b) => {
      b.addEventListener("click", () => {
        Ax.setSeg(".art-mode-btn", "artMode", b.dataset.artMode);
        Ax.system.setArtMode(b.dataset.artMode);
      });
    });
    document.getElementById("btnDexopt").addEventListener("click", (e) => Ax.system.runArtOptimize(e.currentTarget));
    document.getElementById("btnFstrim").addEventListener("click", (e) => Ax.system.runFstrim(e.currentTarget));
    document.getElementById("btnDiag").addEventListener("click", (e) => Ax.system.runDeepDiag(e.currentTarget));
    document.getElementById("btnApplyTier")?.addEventListener("click", (e) => Ax.system.applyRecommendedTier(e.currentTarget));
    document.getElementById("btnGfxReset")?.addEventListener("click", (e) => Ax.system.resetGfxStats(e.currentTarget));
    document.getElementById("btnGfxMeasure")?.addEventListener("click", (e) => Ax.system.measureGfxStats(e.currentTarget));
    document.getElementById("btnRestartDaemon")?.addEventListener("click", (e) => Ax.system.restartDaemon(e.currentTarget));
    document.getElementById("btnExportCfg")?.addEventListener("click", (e) => Ax.system.exportConfig(e.currentTarget));
    document.getElementById("btnImportCfg")?.addEventListener("click", (e) => Ax.system.importConfig(e.currentTarget));
    document.getElementById("btnCheckUpdate")?.addEventListener("click", (e) => Ax.system.checkGithubUpdate(e.currentTarget));
    document.getElementById("btnDownloadUpdate")?.addEventListener("click", (e) => Ax.system.downloadGithubUpdate(e.currentTarget));
    document.getElementById("btnOpenRelease")?.addEventListener("click", () => Ax.system.openGithubRelease());
    document.getElementById("btnDexoptStop").addEventListener("click", Ax.system.stopArt);

    // Search & Scan
    document.getElementById("appSearch").addEventListener("input", Ax.games.renderPicker);
    document.getElementById("bgSearch").addEventListener("input", Ax.apps.renderPicker);
    document.getElementById("swShowSysBg").addEventListener("change", async (e) => {
      if (e.target.checked) await Ax.loadSystemApps();
      Ax.apps.renderPicker();
    });
    document.getElementById("btnScanRam").addEventListener("click", Ax.apps.scanRam);
    document.getElementById("btnScanWake").addEventListener("click", Ax.apps.scanWakeLocks);

    // Automation switches
    bindFlagSwitch("swAutoBoost", "autoboost", ["Đã bật Auto Boost", "Auto Boost on"], ["Đã tắt Auto Boost", "Auto Boost off"], "cmd power set-fixed-performance-mode-enabled false >/dev/null 2>&1 ; cmd wifi force-low-latency-mode disabled >/dev/null 2>&1 ; cmd wifi force-hi-perf-mode disabled >/dev/null 2>&1");
    bindFlagSwitch("swAutoBright", "autobright", ["Đã bật khóa sáng", "Brightness lock on"], ["Đã tắt khóa sáng", "Brightness lock off"]);
    bindFlagSwitch("swAutoDnd", "autodnd", ["Đã bật tự động DND", "Auto DND on"], ["Đã tắt tự động DND", "Auto DND off"], "cmd notification set_dnd off");
    bindFlagSwitch("swAutoLowBat", "autolowbat", ["Đã bật tiết kiệm pin yếu", "Low battery saver on"], ["Đã tắt tiết kiệm pin yếu", "Low battery saver off"], "settings put global low_power 0");
    bindFlagSwitch("swAutoDoze", "autodoze", ["Đã bật Deep Doze", "Deep Doze on"], ["Đã tắt Deep Doze", "Deep Doze off"], "cmd deviceidle unforce");
    bindFlagSwitch("swAutoMaint", "automaint", ["Đã bật bảo trì định kỳ", "Periodic maintenance on"], ["Đã tắt bảo trì định kỳ", "Periodic maintenance off"]);
    bindFlagSwitch("swAutoClean", "autoclean", ["Đã bật tự dọn RAM", "Auto RAM clean on"], ["Đã tắt tự dọn RAM", "Auto RAM clean off"]);
    bindFlagSwitch("swAutoCharge", "autocharge", ["Đã bật sạc mát", "Cool charging on"], ["Đã tắt sạc mát", "Cool charging off"], "cmd deviceidle unforce");
    document.getElementById("swAutoShizuku").addEventListener("change", async (e) => {
      const on = e.target.checked;
      await Ax.run(
        "mkdir -p " + P.dir + " ; echo " + (on ? "1" : "0") + " > " + P.dir + "/autoshizuku ; true",
        on ? Ax.tr("Đã bật tự khởi động Shizuku", "Shizuku auto-start on") : Ax.tr("Đã tắt tự khởi động Shizuku", "Shizuku auto-start off")
      );
      if (on) {
        const psRes = await Ax.exec("ps -A -o ARGS 2>/dev/null | grep -m1 shizuku_server");
        if (!(psRes.stdout || "").includes("shizuku_server")) {
          const apkRes = await Ax.exec("pm path moe.shizuku.privileged.api 2>/dev/null");
          const apk = (apkRes.stdout || "").split(/\r?\n/)[0].replace(/^package:/, "").trim();
          if (apk && apk.includes("/")) {
            const d = apk.slice(0, apk.lastIndexOf("/"));
            const bins = [d + "/lib/arm64/libshizuku.so", d + "/lib/arm/libshizuku.so", d + "/lib/x86_64/libshizuku.so", d + "/lib/x86/libshizuku.so"];
            const stPaths = [
              "/storage/emulated/0/Android/data/moe.shizuku.privileged.api/start.sh",
              "/storage/emulated/0/Android/data/moe.shizuku.privileged.api/files/start.sh"
            ];
            const probe = await Ax.exec(
              bins.map((b) => "ls " + b + " 2>/dev/null").join(" ; ") + " ; " +
              stPaths.map((s) => "ls " + s + " 2>/dev/null").join(" ; ") + " ; true"
            );
            const firstHit = (probe.stdout || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean);
            if (firstHit) {
              if (firstHit.endsWith(".sh")) await Ax.exec("sh " + firstHit + " >/dev/null 2>&1 &");
              else await Ax.exec(firstHit + " >/dev/null 2>&1 &");
            }
          }
        }
      }
    });

    // System switches
    document.getElementById("swAnim").addEventListener("change", (e) => {
      const v = e.target.checked ? "0.5" : "1.0";
      Ax.run(
        "settings put global window_animation_scale " + v + " ; settings put global transition_animation_scale " + v + " ; settings put global animator_duration_scale " + v + " ; true",
        Ax.tr("Hoạt ảnh: " + v + "x", "Animations: " + v + "x")
      );
    });

    document.getElementById("swFreezer").addEventListener("change", async (e) => {
      if (e.target.checked) {
        await Ax.exec("device_config put activity_manager_native_boot use_freezer true >/dev/null 2>&1 ; true");
        await Ax.writeVerified("global", "cached_apps_freezer", "enabled", Ax.tr("Đã bật đóng băng nền", "App freezer on"));
      } else {
        await Ax.run("settings delete global cached_apps_freezer ; device_config delete activity_manager_native_boot use_freezer >/dev/null 2>&1 ; true", Ax.tr("Đã tắt đóng băng nền", "App freezer off"));
      }
      Ax.system.updateFreezerCount();
    });

    document.getElementById("swNoHdr").addEventListener("change", (e) => {
      const cmd = e.target.checked
        ? "settings put global are_user_disabled_hdr_formats_allowed 0 ; settings put global user_disabled_hdr_formats 1,2,3,4 ; cmd display set-user-disabled-hdr-types 1 2 3 4 ; true"
        : "cmd display set-user-disabled-hdr-types ; settings delete global user_disabled_hdr_formats ; settings delete global are_user_disabled_hdr_formats_allowed ; true";
      Ax.run(cmd, e.target.checked ? Ax.tr("Đã tắt giải mã HDR (ép SDR mượt hơn)", "Streaming HDR disabled (SDR mode)") : Ax.tr("Đã bật lại HDR mặc định", "Default HDR restored"));
    });

    document.getElementById("swBlur").addEventListener("change", (e) => {
      Ax.writeVerified("global", "disable_window_blurs", e.target.checked ? "1" : "0", e.target.checked ? Ax.tr("Đã tắt mờ cửa sổ", "Window blur off") : Ax.tr("Đã bật mờ cửa sổ", "Window blur on"));
    });

    document.getElementById("swPhantom").addEventListener("change", (e) => {
      const cmd = e.target.checked
        ? "device_config put activity_manager max_phantom_processes 2147483647 ; settings put global settings_enable_monitor_phantom_procs false ; true"
        : "device_config delete activity_manager max_phantom_processes ; settings delete global settings_enable_monitor_phantom_procs ; true";
      Ax.run(cmd, e.target.checked ? Ax.tr("Đã tắt Phantom Process Killer", "Phantom Process Killer disabled") : Ax.tr("Đã khôi phục mặc định Phantom Killer", "Phantom Killer restored"));
    });

    document.getElementById("swFreeform").addEventListener("change", (e) => {
      const v = e.target.checked ? "1" : "0";
      const cmd =
        "mkdir -p " + P.dir + " ; echo " + v + " > " + P.dir + "/freeform" +
        " ; settings put global force_resizable_activities " + v +
        " ; settings put global enable_freeform_support " + v +
        " ; settings put global enable_non_resizable_multi_window " + v + " ; settings put global enable_sizecompat_freeform " + v + " ; true";
      Ax.run(cmd, e.target.checked ? Ax.tr("Đã ép mở đa cửa sổ (hãy mở lại app)", "Multi-window forced (relaunch app)") : Ax.tr("Đã tắt ép đa cửa sổ", "Forced multi-window off"));
    });

    document.getElementById("swTouchDelay").addEventListener("change", (e) => {
      const cmd = e.target.checked
        ? "settings put secure long_press_timeout 250 ; settings put secure multi_press_timeout 250 ; true"
        : "settings put secure long_press_timeout 400 ; settings delete secure multi_press_timeout ; true";
      Ax.run(cmd, e.target.checked ? Ax.tr("Độ trễ chạm: 250ms", "Touch timeout: 250ms") : Ax.tr("Đã khôi phục độ trễ chạm", "Touch timeout restored"));
    });

    document.getElementById("swUiAudio").addEventListener("change", (e) => {
      const v = e.target.checked ? "0" : "1";
      Ax.run(
        "settings put system sound_effects_enabled " + v + " ; settings put system haptic_feedback_enabled " + v + " ; true",
        e.target.checked ? Ax.tr("Đã tắt âm chạm & rung giao diện", "Touch sound & UI haptics off") : Ax.tr("Đã bật lại âm chạm & rung", "Touch sound & UI haptics on")
      );
    });

    document.getElementById("swPointer").addEventListener("change", (e) => {
      Ax.writeVerified("system", "pointer_speed", e.target.checked ? "3" : "0", e.target.checked ? Ax.tr("Tốc độ con trỏ: +3", "Pointer speed: +3") : Ax.tr("Tốc độ con trỏ: mặc định", "Pointer speed: default"));
    });

    document.getElementById("swScan").addEventListener("change", (e) => {
      const v = e.target.checked ? "0" : "1";
      Ax.run(
        "settings put global wifi_scan_always_enabled " + v + " ; settings put global ble_scan_always_enabled " + v + " ; cmd wifi set-scan-always-available " + (e.target.checked ? "disabled" : "enabled") + " ; true",
        e.target.checked ? Ax.tr("Đã tắt quét Wi-Fi/BT ngầm", "Background scan off") : Ax.tr("Đã bật quét Wi-Fi/BT ngầm", "Background scan on")
      );
    });

    document.getElementById("swBattery").addEventListener("change", (e) => {
      const cmd = e.target.checked
        ? "rm -f " + P.dir + "/fix_notif ; settings put global adaptive_battery_management_enabled 1 ; settings put global app_standby_enabled 1 ; cmd deviceidle enable ; true"
        : "settings put global adaptive_battery_management_enabled 0 ; true";
      Ax.run(cmd, e.target.checked ? Ax.tr("Đã bật Pin thích ứng", "Adaptive Battery on") : Ax.tr("Đã tắt Pin thích ứng", "Adaptive Battery off"));
    });

    document.getElementById("swGmsDoze").addEventListener("change", async (e) => {
      const on = e.target.checked;
      await Ax.exec(on
        ? "rm -f " + P.dir + "/fix_notif ; cmd deviceidle whitelist -com.google.android.gms ; dumpsys deviceidle whitelist -com.google.android.gms ; true"
        : "cmd deviceidle whitelist +com.google.android.gms ; dumpsys deviceidle whitelist +com.google.android.gms ; true"
      );
      const wl = await Ax.exec("dumpsys deviceidle whitelist");
      if (on && wl.stdout && wl.stdout.includes("system,com.google.android.gms") && !wl.stdout.includes("user,com.google.android.gms")) {
        Ax.toast(Ax.tr("ROM khóa GMS hệ thống (đã áp dụng mức cho phép)", "ROM system-locks GMS (applied max allowed)"));
      } else {
        Ax.toast(on ? Ax.tr("Đã bật GMS Doze", "GMS Doze on") : Ax.tr("Đã khôi phục GMS", "GMS restored"));
      }
      Ax.log("GMS Doze -> " + (on ? "ON" : "OFF"));
    });

    document.getElementById("btnFixNotif").addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      b.textContent = Ax.tr("Đang áp dụng...", "Applying...");
      const pkgs = [
        "com.google.android.gms", "com.google.android.gsf",
        "com.zing.zalo", "com.facebook.orca", "org.telegram.messenger",
        "com.whatsapp", "com.viber.voip", "com.discord", "com.google.android.gm"
      ];
      await Ax.exec(
        "cmd deviceidle unforce >/dev/null 2>&1 ; settings put global adaptive_battery_management_enabled 0 ; " +
        "mkdir -p " + P.dir + " ; echo 1 > " + P.dir + "/fix_notif ; echo 0 > " + P.dir + "/autodoze ; echo 0 > " + P.dir + "/autocharge ; true"
      );
      for (let i = 0; i < pkgs.length; i += 3) {
        const batch = pkgs.slice(i, i + 3).map((p) =>
          "pm path " + p + " >/dev/null 2>&1 && (dumpsys deviceidle whitelist +" + p + " >/dev/null 2>&1 ; " +
          "am set-standby-bucket " + p + " active >/dev/null 2>&1 ; " +
          "cmd appops set " + p + " RUN_IN_BACKGROUND allow >/dev/null 2>&1 ; " +
          "cmd appops set " + p + " RUN_ANY_IN_BACKGROUND allow >/dev/null 2>&1 ; " +
          "cmd appops set " + p + " WAKE_LOCK allow >/dev/null 2>&1)"
        );
        await Ax.exec(batch.join(" ; ") + " ; true", 30000);
      }
      const okMsg = Ax.tr("Đã áp dụng Fix thông báo máy nội địa", "CN ROM notification fix applied");
      Ax.log("OK: " + okMsg);
      Ax.toast(okMsg);
      await Ax.system.loadStates();
      b.textContent = Ax.tr("Áp dụng Fix thông báo ngay", "Apply notification fix");
      b.disabled = false;
    });

        document.getElementById("swNet").addEventListener("change", (e) => {
      const cmd = e.target.checked
        ? "settings put global mobile_data_always_on 0 ; settings put global wifi_sleep_policy 2 ; settings delete global tcp_default_init_rwnd ; true"
        : "settings put global mobile_data_always_on 1 ; settings delete global wifi_sleep_policy ; settings delete global tcp_default_init_rwnd ; true";
      Ax.run(cmd, e.target.checked ? Ax.tr("Đã bật giữ Wi-Fi ổn định", "Wi-Fi stability on") : Ax.tr("Đã khôi phục cấu hình mạng", "Network defaults restored"));
    });
  }

  async function syncSystemTheme() {
    const res = await Ax.exec("cmd uimode night 2>/dev/null ; settings get secure ui_night_mode 2>/dev/null");
    const out = (res.stdout || "").toLowerCase();
    if (out.includes("night mode: no")) Ax._applyThemeFromPref(true);
    else if (out.includes("night mode: yes")) Ax._applyThemeFromPref(false);
    else if (/\b1\b/.test(out)) Ax._applyThemeFromPref(true);
    else if (/\b2\b/.test(out)) Ax._applyThemeFromPref(false);
  }

  async function syncSystemThemeAndLocale() {
    const tasks = [syncSystemTheme()];
    if (!Ax.hasManualLang()) {
      tasks.push(
        Ax.exec("getprop persist.sys.locale ; getprop ro.product.locale").then((res) => {
          const loc = (res.stdout || "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) || "";
          if (loc) {
            const detected = loc.toLowerCase().startsWith("vi") ? "vi" : "en";
            if (detected !== Ax.lang) Ax.applyI18n(detected, false);
          }
        })
      );
    }
    if (tasks.length) await Promise.all(tasks);
  }

  function setBootProgress(pct, vi, en) {
    const stepEl = document.getElementById("bootStep");
    const pctEl = document.getElementById("bootPct");
    const fillEl = document.getElementById("bootFill");
    if (stepEl) stepEl.textContent = Ax.tr(vi, en);
    if (pctEl) pctEl.textContent = pct + "%";
    if (fillEl) fillEl.style.width = pct + "%";
  }

  function hideBootLoader() {
    const el = document.getElementById("bootLoader");
    if (!el) return;
    el.classList.add("hide");
    setTimeout(() => { el.style.display = "none"; }, 220);
  }

  async function boot() {
    wireEvents();
    Ax.applyI18n(Ax.lang, false);
    Ax.system.initUpdater();
    try {
      setBootProgress(20, "Đang nhận diện phần cứng & ứng dụng...", "Detecting hardware & apps...");
      await Promise.allSettled([
        syncSystemThemeAndLocale(),
        Ax.loadInstalledApps(),
        Ax.system.detectHardware()
      ]);

      setBootProgress(65, "Đang đọc trạng thái hệ thống, game & mạng...", "Loading states, games & network...");
      await Promise.allSettled([
        Ax.games.autoScan().then(() => Ax.games.load()).then(() => Ax.system.populateGfxTargets()),
        Ax.system.refreshStats(),
        Ax.system.checkWifi(),
        Ax.system.loadStates().then(() => Promise.allSettled([Ax.system.updateFreezerCount(), Ax.system.checkDaemonHealth()])),
        Ax.system.loadDpiState(),
        Ax.apps.loadManaged()
      ]);
      setBootProgress(100, "Sẵn sàng", "Ready");
    } finally {
      hideBootLoader();
    }
    Ax.log(Ax.tr("Sẵn sàng.", "Ready."));

    // Auto-measure DNS ping once after initial load (skip in Ultra Lite mode to save CPU on 2GB devices)
    setTimeout(() => {
      const liteOn = document.querySelector('.profile-row[data-profile="lite"]')?.classList.contains("active");
      if (!liteOn && document.visibilityState === "visible") Ax.system.measureDns();
    }, 600);

    // Auto-refresh live stats (15s) & Wi-Fi (30s) — truly clears timer when WebUI is hidden
    let statsBusy = false;
    let pollTick = 0;
    let pollTimer = 0;
    const pollOnce = async () => {
      if (statsBusy || document.visibilityState !== "visible") return;
      const home = document.getElementById("tab-home");
      if (home && home.classList.contains("active")) {
        statsBusy = true;
        pollTick++;
        try {
          await Ax.system.refreshStats();
          if (pollTick % 2 === 0) await Ax.system.checkWifi();
        } finally {
          statsBusy = false;
        }
      }
    };
    const startPolling = () => {
      if (!pollTimer) pollTimer = setInterval(pollOnce, 15000);
    };
    const stopPolling = () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; }
    };
    if (document.visibilityState === "visible") startPolling();

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        syncSystemThemeAndLocale();
        startPolling();
      } else {
        stopPolling();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
