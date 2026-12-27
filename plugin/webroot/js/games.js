(function () {
  const Ax = (window.Ax = window.Ax || {});
  const P = Ax.paths;
  const S = Ax.state;

  function parseOverlay(raw) {
    const out = { downscale: "1.0", fps: "0" };
    if (!raw || raw === "null") return out;
    const m2 = raw.split(":").find((part) => part.startsWith("mode=2")) || raw;
    const ds = m2.match(/downscaleFactor=([0-9.]+)/);
    const fp = m2.match(/fps=(\d+)/);
    if (ds) out.downscale = ds[1];
    if (fp) out.fps = fp[1];
    return out;
  }

  function buildGameCmd(pkg, ds, fps) {
    if (!Ax.validPkg(pkg)) return "true";
    const safeDs = ["1.0", "0.85", "0.75", "0.7", "0.65"].includes(String(ds)) ? String(ds) : "0.85";
    const safeFps = /^\d+$/.test(String(fps)) ? String(fps) : "0";
    ds = safeDs; fps = safeFps;
    const cliDs = ds === "1.0" ? "disable" : ds;
    let cmd =
      "dumpsys deviceidle whitelist +" + pkg +
      " ; am set-standby-bucket " + pkg + " active" +
      " ; cmd appops set " + pkg + " RUN_ANY_IN_BACKGROUND allow";

    if (ds === "1.0" && fps === "0") {
      cmd += " ; cmd game reset " + pkg + " >/dev/null 2>&1 ; device_config delete game_overlay " + pkg + " >/dev/null 2>&1 ; cmd game mode performance " + pkg + " >/dev/null 2>&1";
      return cmd + " ; true";
    }

    const overlay = "mode=2,downscaleFactor=" + ds + ",fps=" + fps + ":mode=3,downscaleFactor=0.7,fps=30";
    if (S.sdk >= 34) {
      cmd += " ; cmd game set --mode performance --downscale " + cliDs + (fps !== "0" ? " --fps " + fps : "") + " " + pkg + " >/dev/null 2>&1";
      cmd += " ; device_config put game_overlay " + pkg + " " + overlay + " >/dev/null 2>&1";
    } else if (S.sdk === 33) {
      cmd += " ; device_config put game_overlay " + pkg + " " + overlay + " >/dev/null 2>&1";
      cmd += " ; (cmd game set --mode performance --downscale " + cliDs + " " + pkg + " >/dev/null 2>&1 || cmd game downscale " + cliDs + " " + pkg + " >/dev/null 2>&1)";
      cmd += " ; cmd game mode performance " + pkg + " >/dev/null 2>&1";
    } else {
      cmd += " ; cmd game downscale " + cliDs + " " + pkg + " >/dev/null 2>&1";
    }
    return cmd + " ; true";
  }

  async function autoScan() {
    const [gRes, rRes, dGame] = await Promise.all([
      Ax.exec("cat " + P.games),
      Ax.exec("cat " + P.removed),
      Ax.exec("dumpsys game")
    ]);
    const existing = new Set((gRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg));
    const removed = new Set((rRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg));

    const sysGames = new Set();
    if (dGame.stdout) {
      const hits = dGame.stdout.match(/[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+/g) || [];
      hits.forEach((p) => { if (S.appMap[p] && !Ax.isNonGame(p)) sysGames.add(p); });
    }

    const toAdd = S.apps
      .map((a) => a.pkg)
      .filter((pkg) => !existing.has(pkg) && !removed.has(pkg) && (sysGames.has(pkg) || Ax.isLikelyGame(pkg)));

    if (toAdd.length > 0) {
      await Ax.exec("mkdir -p " + P.dir + " ; true");
      for (let i = 0; i < toAdd.length; i += 4) {
        const batch = toAdd.slice(i, i + 4);
        const cmds = [];
        batch.forEach((pkg) => {
          Ax.store.set("ax_ds_" + pkg, "0.85");
          cmds.push("(grep -qxF " + pkg + " " + P.games + " || echo " + pkg + " >> " + P.games + ")");
          cmds.push(buildGameCmd(pkg, "0.85", "0"));
        });
        await Ax.exec(cmds.join(" ; ") + " ; true", 30000);
      }
      Ax.log("Auto-detected " + toAdd.length + " game(s)");
    }
  }

  async function load() {
    const res = await Ax.exec("cat " + P.games + " 2>/dev/null");
    const raw = [...new Set((res.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg))];
    if (S.apps.length > 0) {
      const alive = raw.filter((pkg) => Boolean(S.appMap[pkg]));
      if (alive.length !== raw.length) {
        const writeCmd = alive.length
          ? "printf '%s\n' " + alive.join(" ") + " > " + P.games + " ; true"
          : "rm -f " + P.games + " ; touch " + P.games + " ; true";
        Ax.exec(writeCmd);
      }
      S.games = alive;
    } else {
      S.games = raw;
    }
    await renderConfigured();
    renderPicker();
    if (Ax.system && Ax.system.populateGfxTargets) Ax.system.populateGfxTargets();
  }

  async function renderConfigured() {
    const wrap = document.getElementById("configuredGames");
    wrap.innerHTML = "";
    if (!S.games.length) {
      wrap.appendChild(Ax.ui.empty(Ax.tr("Chưa có game nào. Chọn ở mục bên dưới.", "No games configured. Pick one below.")));
      return;
    }

    const [ovRes, angRes] = await Promise.all([
      Ax.exec("device_config list game_overlay 2>/dev/null"),
      S.hasAngle
        ? Ax.exec("echo ==PKGS== ; settings get global angle_gl_driver_selection_pkgs 2>/dev/null ; echo ==VALS== ; settings get global angle_gl_driver_selection_values 2>/dev/null")
        : Promise.resolve({ stdout: "" })
    ]);
    const angTags = Ax.parseTags(angRes.stdout, ["PKGS", "VALS"]);
    const angleMap = {};
    if (angTags.PKGS && angTags.PKGS !== "null") {
      const pArr = angTags.PKGS.split(",").map((s) => s.trim()).filter(Boolean);
      const vArr = (angTags.VALS && angTags.VALS !== "null" ? angTags.VALS : "").split(",").map((s) => s.trim());
      pArr.forEach((p, i) => { if (vArr[i]) angleMap[p] = vArr[i]; });
    }
    const saveAngleMap = async () => {
      const entries = Object.entries(angleMap).filter(([p, v]) => Ax.validPkg(p) && v);
      if (!entries.length) {
        await Ax.exec("settings delete global angle_gl_driver_selection_pkgs ; settings delete global angle_gl_driver_selection_values ; true");
      } else {
        const ps = entries.map(([p]) => p).join(",");
        const vs = entries.map(([, v]) => v).join(",");
        await Ax.exec("settings put global angle_gl_driver_selection_pkgs " + ps + " ; settings put global angle_gl_driver_selection_values " + vs + " ; true");
      }
    };
    const ovMap = {};
    (ovRes.stdout || "").split(/\r?\n/).forEach((line) => {
      const i = line.indexOf("=");
      if (i > 0) ovMap[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    });

    const dsSet = new Set();
    S.games.forEach((pkg) => {
      const hasOv = Boolean(ovMap[pkg] && ovMap[pkg] !== "null");
      const cfg = parseOverlay(ovMap[pkg] || "");
      if (!hasOv) {
        const savedDs = Ax.store.get("ax_ds_" + pkg, "");
        const savedFps = Ax.store.get("ax_fps_" + pkg, "");
        if (savedDs) cfg.downscale = savedDs;
        if (savedFps) cfg.fps = savedFps;
      }
      if (cfg.downscale === "0.7") cfg.downscale = "0.75";
      const label = S.appMap[pkg]?.label || pkg;
      let ds = cfg.downscale;
      dsSet.add(ds);

      const card = document.createElement("div");
      card.className = "game-card";

      const head = document.createElement("div");
      head.className = "game-head";
      const img = document.createElement("img");
      img.className = "app-icon";
      img.loading = "lazy";
      img.decoding = "async";
      img.src = "ax://package.icon/" + pkg;
      img.onerror = function () { this.style.display = "none"; };
      const meta = document.createElement("div");
      meta.className = "app-meta";
      meta.innerHTML = "";
      const title = document.createElement("div");
      title.className = "app-name";
      title.textContent = label;
      const sub = document.createElement("div");
      sub.className = "app-sub";
      sub.textContent = pkg;
      meta.append(title, sub);
      head.append(img, meta);
      card.appendChild(head);

      const seg = document.createElement("div");
      seg.className = "seg seg-4";
      seg.style.marginTop = "0";
      const presets = [
        ["1.0", Ax.tr("100%", "100%")],
        ["0.85", Ax.tr("Mượt 85%", "85%")],
        ["0.75", Ax.tr("Nhẹ 75%", "75%")],
        ["0.65", Ax.tr("Yếu 65%", "65%")]
      ];
      const pBtns = [];
      presets.forEach(([val, txt]) => {
        const b = document.createElement("button");
        b.className = "seg-btn" + (ds === val ? " active" : "");
        b.textContent = txt;
        b.addEventListener("click", async () => {
          ds = val;
          Ax.store.set("ax_ds_" + pkg, ds);
          pBtns.forEach((x) => { x.classList.remove("active"); x.disabled = true; });
          b.classList.add("active");
          await Ax.run(buildGameCmd(pkg, ds, fpsSel.value), label + ": " + txt);
          pBtns.forEach((x) => { x.disabled = false; });
        });
        pBtns.push(b);
        seg.appendChild(b);
      });
      card.appendChild(seg);

      const grid = document.createElement("div");
      grid.className = "game-grid";

      const fpsWrap = document.createElement("div");
      const fpsLbl = document.createElement("div");
      fpsLbl.className = "field-label";
      fpsLbl.textContent = Ax.tr("Giới hạn FPS", "Target FPS");
      const fpsSel = document.createElement("select");
      fpsSel.className = "field-select";
      const fpsOpts = [["0", Ax.tr("Mặc định", "Default")], ["30", "30 FPS"]];
      if (S.maxHzNum === 90) fpsOpts.push(["45", "45 FPS"]);
      if (S.maxHzNum >= 120) fpsOpts.push(["40", "40 FPS"]);
      fpsOpts.push(["60", "60 FPS"]);
      if (S.maxHzNum >= 90) fpsOpts.push(["90", "90 FPS"]);
      if (S.maxHzNum >= 120) fpsOpts.push(["120", "120 FPS"]);
      if (S.maxHzNum >= 144) fpsOpts.push(["144", "144 FPS"]);
      if (S.maxHzNum >= 165) fpsOpts.push(["165", "165 FPS"]);
      fpsOpts.forEach(([v, txt]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = txt;
        if (v === cfg.fps) o.selected = true;
        fpsSel.appendChild(o);
      });
      fpsSel.addEventListener("change", async () => {
        fpsSel.disabled = true;
        Ax.store.set("ax_fps_" + pkg, fpsSel.value);
        await Ax.run(buildGameCmd(pkg, ds, fpsSel.value), label + ": FPS " + (fpsSel.value === "0" ? "Auto" : fpsSel.value));
        fpsSel.disabled = false;
      });
      fpsWrap.append(fpsLbl, fpsSel);

      const aotWrap = document.createElement("div");
      const aotLbl = document.createElement("div");
      aotLbl.className = "field-label";
      aotLbl.textContent = Ax.tr("Biên dịch AOT", "AOT compile");
      const aotSel = document.createElement("select");
      aotSel.className = "field-select";
      const savedAot = Ax.store.get("ax_aot_" + pkg, "");
      [
        ["", Ax.tr("Chưa chạy", "Not set")],
        ["speed-profile", "speed-profile"],
        ["speed", "speed (full)"]
      ].forEach(([v, txt]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = txt;
        if (v === savedAot) o.selected = true;
        aotSel.appendChild(o);
      });

      const statusBar = document.createElement("div");
      statusBar.className = "game-status";

      aotSel.addEventListener("change", async () => {
        if (!["speed-profile", "speed"].includes(aotSel.value)) return;
        const mode = aotSel.value;
        aotSel.disabled = true;
        statusBar.style.display = "block";
        statusBar.textContent = Ax.tr("Đang biên dịch ", "Compiling ") + mode + "...";
        await Ax.run("cmd package compile -m " + mode + " -f " + pkg + " ; true", label + ": AOT " + mode);
        Ax.store.set("ax_aot_" + pkg, mode);
        statusBar.textContent = Ax.tr("Đã xong AOT ", "Finished AOT ") + mode;
        aotSel.value = mode;
        aotSel.disabled = false;
      });
      aotWrap.append(aotLbl, aotSel);

      grid.append(fpsWrap, aotWrap);
      card.append(grid, statusBar);

      const actions = document.createElement("div");
      actions.className = "game-actions";

      const btnPlay = document.createElement("button");
      btnPlay.className = "btn btn-primary";
      btnPlay.textContent = Ax.tr("Mở & Boost", "Boost & Launch");
      btnPlay.addEventListener("click", async () => {
        btnPlay.disabled = true;
        const actRes = await Ax.exec("cmd package resolve-activity --brief -c android.intent.category.LAUNCHER " + pkg + " 2>/dev/null | tail -n1");
        const comp = (actRes.stdout || "").trim();
        const launchCmd = /^[a-zA-Z0-9._]+\/[a-zA-Z0-9._]+$/.test(comp)
          ? "am start -n " + comp + " >/dev/null 2>&1 || monkey -p " + pkg + " -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1"
          : "monkey -p " + pkg + " -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1";
        await Ax.run(
          buildGameCmd(pkg, ds, fpsSel.value) + " ; " + launchCmd + " ; true",
          Ax.tr("Đang mở ", "Launching ") + label
        );
        btnPlay.disabled = false;
      });

      const btnDel = document.createElement("button");
      btnDel.className = "btn btn-err";
      btnDel.textContent = Ax.tr("Xóa", "Remove");
      btnDel.addEventListener("click", async () => {
        btnDel.disabled = true;
        await Ax.run(
          "cmd game reset " + pkg +
          " ; device_config delete game_overlay " + pkg +
          " ; cmd game mode standard " + pkg +
          " ; dumpsys deviceidle whitelist -" + pkg +
          " ; grep -vxF " + pkg + " " + P.games + " 2>/dev/null > " + P.gamesTmp + " ; mv " + P.gamesTmp + " " + P.games +
          " ; grep -vxF " + pkg + " " + P.manual + " 2>/dev/null > " + P.manualTmp + " ; mv " + P.manualTmp + " " + P.manual +
          " ; (grep -qxF " + pkg + " " + P.removed + " || echo " + pkg + " >> " + P.removed + ") ; true",
          Ax.tr("Đã gỡ ", "Removed ") + label
        );
        if (angleMap[pkg]) { delete angleMap[pkg]; await saveAngleMap(); }
        Ax.store.del("ax_aot_" + pkg); Ax.store.del("ax_ds_" + pkg); Ax.store.del("ax_fps_" + pkg);
        await load();
        await Ax.system.refreshStats();
      });

      if (S.hasAngle) {
        const btnAng = document.createElement("button");
        const isAng = angleMap[pkg] === "angle";
        btnAng.className = isAng ? "btn btn-ok" : "btn btn-tonal";
        btnAng.textContent = isAng ? "ANGLE: ON" : "ANGLE";
        btnAng.addEventListener("click", async () => {
          btnAng.disabled = true;
          if (angleMap[pkg] === "angle") {
            delete angleMap[pkg];
            await saveAngleMap();
            btnAng.className = "btn btn-tonal";
            btnAng.textContent = "ANGLE";
            Ax.toast(label + ": " + Ax.tr("Đã tắt ANGLE (GLES gốc)", "ANGLE off (native GLES)"));
          } else {
            angleMap[pkg] = "angle";
            await saveAngleMap();
            btnAng.className = "btn btn-ok";
            btnAng.textContent = "ANGLE: ON";
            Ax.toast(label + ": " + Ax.tr("Đã bật ANGLE (GLES → Vulkan)", "ANGLE on (GLES → Vulkan)"));
          }
          btnAng.disabled = false;
        });
        actions.append(btnPlay, btnAng, btnDel);
      } else {
        actions.append(btnPlay, btnDel);
      }
      card.appendChild(actions);
      wrap.appendChild(card);
    });
    Ax.setSeg(".all-ds-btn", "allDs", dsSet.size === 1 ? [...dsSet][0] : "");
  }

  function renderPicker() {
    const wrap = document.getElementById("appPickerList");
    const q = (document.getElementById("appSearch")?.value || "").trim().toLowerCase();
    const list = S.apps.filter((a) => {
      if (S.games.includes(a.pkg)) return false;
      return !q || a.label.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q);
    });

    wrap.innerHTML = "";
    if (!list.length) {
      wrap.appendChild(Ax.ui.empty(Ax.tr("Không tìm thấy ứng dụng.", "No matching apps.")));
      return;
    }

    list.slice(0, q ? 50 : 25).forEach((app) => {
      wrap.appendChild(Ax.ui.appRow({
        pkg: app.pkg,
        sub: app.pkg,
        actions: [{
          label: Ax.tr("+ Thêm", "+ Add"),
          cls: "btn-primary",
          onClick: async (btn) => {
            btn.disabled = true;
            await Ax.run(
              "mkdir -p " + P.dir +
              " ; (grep -qxF " + app.pkg + " " + P.games + " || echo " + app.pkg + " >> " + P.games + ")" +
              " ; (grep -qxF " + app.pkg + " " + P.manual + " || echo " + app.pkg + " >> " + P.manual + ")" +
              " ; grep -vxF " + app.pkg + " " + P.removed + " 2>/dev/null > " + P.removedTmp + " ; mv " + P.removedTmp + " " + P.removed +
              " ; " + buildGameCmd(app.pkg, "0.85", "0"),
              Ax.tr("Đã thêm ", "Added ") + app.label
            );
            await load();
            await Ax.system.refreshStats();
          }
        }]
      }));
    });
  }

  async function applyAllDownscale(ds) {
    const safeDs = ["1.0", "0.85", "0.75", "0.65"].includes(String(ds)) ? String(ds) : "0.85";
    Ax.setSeg(".all-ds-btn", "allDs", safeDs);
    if (!S.games.length) {
      Ax.toast(Ax.tr("Chưa có game nào trong danh sách", "No games configured yet"));
      return;
    }
    for (let i = 0; i < S.games.length; i += 4) {
      const batch = S.games.slice(i, i + 4);
      const cmds = batch.map((pkg) => {
        const savedFps = Ax.store.get("ax_fps_" + pkg, "0");
        Ax.store.set("ax_ds_" + pkg, safeDs);
        return buildGameCmd(pkg, safeDs, savedFps);
      });
      await Ax.exec(cmds.join(" ; ") + " ; true", 30000);
    }
    const pct = Math.round(Number(safeDs) * 100) + "%";
    const okMsg = Ax.tr("Đã đặt Downscale " + pct + " cho " + S.games.length + " game", "Applied " + pct + " downscale to " + S.games.length + " game(s)");
    Ax.log("OK: " + okMsg);
    Ax.toast(okMsg);
    await renderConfigured();
  }

  Ax.games = { autoScan, load, renderConfigured, renderPicker, applyAllDownscale, buildGameCmd };
})();
