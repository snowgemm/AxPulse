(function () {
  const Ax = (window.Ax = window.Ax || {});

  const CFG = "/data/local/tmp/axpulse_engine";
  Ax.paths = {
    dir: CFG,
    backup: CFG + "/backup.env",
    games: CFG + "/games.txt",
    gamesTmp: CFG + "/games.tmp",
    manual: CFG + "/manual_games.txt",
    manualTmp: CFG + "/manual_games.tmp",
    removed: CFG + "/removed_games.txt",
    removedTmp: CFG + "/removed_games.tmp",
    frozen: CFG + "/frozen.txt",
    frozenTmp: CFG + "/frozen.tmp",
    disabled: CFG + "/disabled.txt",
    disabledTmp: CFG + "/disabled.tmp",
    uninstalled: CFG + "/uninstalled.txt",
    uninstalledTmp: CFG + "/uninstalled.tmp",
    profile: CFG + "/profile",
    activeGame: CFG + "/active_game",
    origDpi: CFG + "/orig_dpi",
    dpiMode: CFG + "/dpi_mode",
    scanner: CFG + "/scan_games.sh",
    pidFile: CFG + "/service.pid",
    svcPath: CFG + "/service.path",
    svcState: CFG + "/service.state",
    backupJson: "/sdcard/Download/axpulse_backup.json"
  };

  Ax.state = {
    sdk: 33,
    mfr: "",
    maxHz: "",
    maxHzNum: 60,
    curHz: "auto",
    baseDpi: 0,
    baseDpiType: "physical",
    shortSidePx: 1080,
    apps: [],
    sysApps: [],
    appMap: {},
    games: [],
    frozen: [],
    disabled: [],
    uninstalled: [],
    hasAngle: false
  };

  const PROTECTED = [
    "systemui", "settings", "axmanager", "axeron", "inputmethod",
    "keyboard", "gboard", "launcher", "dialer", "telecom", "shizuku",
    "com.android.phone", "com.android.providers.", "com.android.server",
    "com.android.bluetooth", "com.android.nfc", "com.android.se",
    "com.android.shell", "webview", "packageinstaller", "permissioncontroller",
    "aod", "alwayson", "com.oplus.nas", "com.oplus.athena", "com.heytap.accessory"
  ];

  const NON_GAMES = [
    "zalo", "zing.mp3", "zalopay", "messenger", "facebook", "instagram", "tiktok",
    "shopee", "lazada", "tiki", "telegram", "whatsapp", "viber", "discord",
    "youtube", "chrome", "browser", "spotify", "netflix", "cloudflare", "warp",
    "momo", "grab", "bank", "vietcombank", "techcombank", "mbbank", "vpbank",
    "bidv", "agribank", "acb", "tpbank", "sacombank", "vietinbank", "vneid",
    "play.games", "gamebooster", "gamepad", "booster", "optimizer", "gfxtool",
    "gametools", "controller", "keymapper"
  ];

  const GAME_HINTS = [
    "com.garena.", "com.tencent.", "com.dts.", "com.roblox.", "com.mihoyo.",
    "com.hoyoverse.", "com.mobile.legends", "com.riotgames.", "com.supercell.",
    "com.activision.", "com.mojang.", "com.kurogame.", "com.netease.",
    "com.levelinfinite.", "com.krafton.", "com.epicgames.", "com.innersloth.",
    "com.ea.gp.", "com.gameloft.", "jp.konami.", "com.habby.", "com.igg.",
    "com.vng.pubg", "com.vng.mlbb", "com.vng.speed", "com.vng.g6", "vnggames",
    "pubg", "freefire", "codm", "genshin", "honkai", "minecraft", "brawlstars",
    "clashofclans", "clashroyale", "arenaofvalor", "wildrift", "sohagame",
    "gamota", "funtap", "lilithgame", "nexon", "ncsoft", "brotato",
    "miniworld", "bmgames", "survivors", "shooting"
  ];

  Ax.hasKsu = typeof window.ksu !== "undefined" && typeof window.ksu.exec === "function";
  Ax.validPkg = (pkg) => /^[a-zA-Z0-9._]+$/.test(pkg);
  Ax.isProtected = (pkg) => pkg === "android" || PROTECTED.some((k) => pkg.toLowerCase().includes(k));
  Ax.isNonGame = (pkg) => NON_GAMES.some((k) => pkg.toLowerCase().includes(k));
  Ax.isLikelyGame = (pkg) => !Ax.isNonGame(pkg) && GAME_HINTS.some((k) => pkg.toLowerCase().includes(k));

  Ax.store = {
    get(k, fallback) {
      try { return localStorage.getItem(k) ?? fallback; } catch (_) { return fallback; }
    },
    set(k, v) {
      try { localStorage.setItem(k, v); } catch (_) {}
    },
    del(k) {
      try { localStorage.removeItem(k); } catch (_) {}
    }
  };

  Ax.log = function (msg) {
    const el = document.getElementById("log");
    if (!el) return;
    const ts = new Date().toLocaleTimeString("en-GB", { hour12: false });
    const lines = ("[" + ts + "] " + msg + "\n" + el.textContent).split("\n");
    el.textContent = lines.slice(0, 120).join("\n");
  };

  // Zero-$ tagged output parser: parses blocks delimited by ==TAG== markers
  Ax.parseTags = function (stdout, tags) {
    const out = {};
    const src = stdout || "";
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i];
      const marker = "==" + tag + "==";
      const a = src.indexOf(marker);
      if (a < 0) { out[tag] = ""; continue; }
      const st = a + marker.length;
      let end = src.length;
      for (let j = i + 1; j < tags.length; j++) {
        const nextIdx = src.indexOf("==" + tags[j] + "==", st);
        if (nextIdx >= 0) { end = nextIdx; break; }
      }
      out[tag] = src.slice(st, end).trim();
    }
    return out;
  };

  let toastTimer = null;
  Ax.toast = function (msg) {
    if (Ax.hasKsu && typeof window.ksu.toast === "function") {
      try {
        window.ksu.toast(String(msg));
        return;
      } catch (_) {}
    }
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  };

  let cbSeq = 0;
  Ax.exec = function (cmd, timeoutMs) {
    const limit = timeoutMs || (cmd.includes("package compile") ? 180000 : 30000);
    return new Promise((resolve) => {
      if (!Ax.hasKsu) {
        Ax.log("[preview] " + cmd);
        resolve({ errno: 0, stdout: "", stderr: "" });
        return;
      }
      const cb = "__ax_cb_" + (++cbSeq);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        delete window[cb];
        resolve({ errno: 124, stdout: "", stderr: "timeout" });
      }, limit);

      window[cb] = (errno, stdout, stderr) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        delete window[cb];
        resolve({
          errno: Number(errno) || 0,
          stdout: (stdout || "").trim(),
          stderr: (stderr || "").trim()
        });
      };

      try {
        window.ksu.exec(cmd, "{}", cb);
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          delete window[cb];
          resolve({ errno: 1, stdout: "", stderr: String(err) });
        }
      }
    });
  };

  Ax.run = async function (cmd, okMsg) {
    const res = await Ax.exec(cmd);
    Ax.log((res.errno === 0 ? "OK: " : "ERR: ") + okMsg + (res.stderr ? " (" + res.stderr + ")" : ""));
    if (res.errno === 0) Ax.toast(okMsg);
    else if (res.errno === 124) Ax.toast(Ax.tr("Lệnh chạy hơi lâu, vui lòng thử lại", "Command timed out, please retry"));
    else Ax.toast(Ax.tr("ROM chặn thao tác này", "Blocked by this ROM"));
    return res;
  };

  Ax.writeVerified = async function (ns, key, val, okMsg) {
    const res = await Ax.exec("settings put " + ns + " " + key + " " + val);
    const chk = await Ax.exec("settings get " + ns + " " + key);
    const ok = res.errno === 0 && chk.stdout === String(val);
    if (ok) {
      Ax.log("OK: " + ns + "/" + key + "=" + val);
      Ax.toast(okMsg);
    } else {
      Ax.log("WARN: " + ns + "/" + key + " -> '" + chk.stdout + "'");
      Ax.toast(Ax.tr("ROM không hỗ trợ mục này", "Not supported on this ROM"));
    }
    return ok;
  };

  Ax.setSeg = function (selector, attr, val) {
    document.querySelectorAll(selector).forEach((b) => b.classList.toggle("active", b.dataset[attr] === val));
  };

  // Shared app row component used across Games & Background tabs
  Ax.ui = {
    appRow({ pkg, sub, subClass, actions }) {
      const row = document.createElement("div");
      row.className = "app-row";

      const img = document.createElement("img");
      img.className = "app-icon";
      img.loading = "lazy";
      img.decoding = "async";
      img.src = "ax://package.icon/" + pkg;
      img.onerror = function () { this.style.display = "none"; };

      const meta = document.createElement("div");
      meta.className = "app-meta";
      const name = document.createElement("div");
      name.className = "app-name";
      name.textContent = Ax.state.appMap[pkg]?.label || pkg;
      const subEl = document.createElement("div");
      subEl.className = "app-sub" + (subClass ? " " + subClass : "");
      subEl.textContent = sub || pkg;
      meta.append(name, subEl);

      const actWrap = document.createElement("div");
      actWrap.className = "app-actions";
      (actions || []).forEach(({ label, cls, onClick }) => {
        const btn = document.createElement("button");
        btn.className = "btn btn-sm " + cls;
        btn.textContent = label;
        btn.addEventListener("click", () => onClick(btn));
        actWrap.appendChild(btn);
      });

      row.append(img, meta, actWrap);
      return row;
    },

    empty(text) {
      const d = document.createElement("div");
      d.className = "empty";
      d.textContent = text;
      return d;
    }
  };


  function readPkgInfosChunked(pkgs) {
    if (typeof window.ksu.getPackagesInfo !== "function" || !pkgs.length) {
      return pkgs.map((p) => ({ pkg: p, label: p }));
    }
    const out = [];
    for (let i = 0; i < pkgs.length; i += 80) {
      const slice = pkgs.slice(i, i + 80);
      try {
        const infos = JSON.parse(window.ksu.getPackagesInfo(JSON.stringify(slice)) || "[]");
        infos.forEach((x) => {
          if (x && x.packageName && !x.error) out.push({ pkg: x.packageName, label: x.appLabel || x.packageName });
        });
      } catch (_) {
        slice.forEach((p) => out.push({ pkg: p, label: p }));
      }
    }
    return out;
  }

  Ax.loadSystemApps = async function () {
    if (Ax.state.sysApps.length > 0) return Ax.state.sysApps;
    let list = [];
    if (Ax.hasKsu && typeof window.ksu.listPackages === "function") {
      try {
        const pkgs = JSON.parse(window.ksu.listPackages("system") || "[]");
        list = readPkgInfosChunked(pkgs);
      } catch (_) {}
    }
    if (list.length === 0) {
      const res = await Ax.exec("pm list packages -s");
      if (res.stdout) {
        list = res.stdout
          .split(/\r?\n/)
          .map((l) => l.replace(/^package:/, "").trim())
          .filter(Ax.validPkg)
          .map((p) => ({ pkg: p, label: p }));
      }
    }
    list.sort((a, b) => a.label.localeCompare(b.label));
    Ax.state.sysApps = list;
    list.forEach((a) => { if (!Ax.state.appMap[a.pkg]) Ax.state.appMap[a.pkg] = a; });
    return list;
  };

  Ax.loadInstalledApps = async function () {
    let list = [];
    if (Ax.hasKsu && typeof window.ksu.listPackages === "function") {
      try {
        const pkgs = JSON.parse(window.ksu.listPackages("user") || "[]");
        list = readPkgInfosChunked(pkgs);
      } catch (_) {
        Ax.log("Fallback to pm list packages");
      }
    }

    if (list.length === 0) {
      const res = await Ax.exec("pm list packages -3");
      if (res.stdout) {
        list = res.stdout
          .split(/\r?\n/)
          .map((l) => l.replace(/^package:/, "").trim())
          .filter(Ax.validPkg)
          .map((p) => ({ pkg: p, label: p }));
      }
    }

    list.sort((a, b) => {
      const ga = Ax.isLikelyGame(a.pkg) ? 0 : 1;
      const gb = Ax.isLikelyGame(b.pkg) ? 0 : 1;
      return ga !== gb ? ga - gb : a.label.localeCompare(b.label);
    });

    Ax.state.apps = list;
    Ax.state.appMap = {};
    list.forEach((a) => { Ax.state.appMap[a.pkg] = a; });
  };
})();
