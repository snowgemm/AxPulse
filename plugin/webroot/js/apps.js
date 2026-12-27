(function () {
  const Ax = (window.Ax = window.Ax || {});
  const P = Ax.paths;
  const S = Ax.state;

  const EXTRA_NO_UNINSTALL = ["google.android.gms", "google.android.gsf", "android.vending", "telephony", "ims", "cellbroadcast", "media.module", "documentsui", "captiveportallogin"];
  const canUninstallBloat = (pkg) => Ax.validPkg(pkg) && !Ax.isProtected(pkg) && !EXTRA_NO_UNINSTALL.some((k) => pkg.toLowerCase().includes(k));

  async function loadManaged() {
    const [fRes, dRes, uRes] = await Promise.all([
      Ax.exec("cat " + P.frozen + " 2>/dev/null"),
      Ax.exec("cat " + P.disabled + " 2>/dev/null"),
      Ax.exec("cat " + P.uninstalled + " 2>/dev/null")
    ]);
    S.frozen = (fRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg);
    S.disabled = (dRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg);
    S.uninstalled = (uRes.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Ax.validPkg);
    renderManaged();
    renderPicker();
  }

  async function hibernate(pkg) {
    if (!Ax.validPkg(pkg) || Ax.isProtected(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    const bucket = S.sdk >= 31 ? "restricted" : "rare";
    await Ax.run(
      "mkdir -p " + P.dir +
      " && (grep -qxF " + pkg + " " + P.frozen + " || echo " + pkg + " >> " + P.frozen + ")" +
      " ; cmd appops set " + pkg + " RUN_ANY_IN_BACKGROUND ignore" +
      " ; cmd appops set " + pkg + " RUN_IN_BACKGROUND ignore" +
      " ; cmd appops set " + pkg + " WAKE_LOCK ignore" +
      " ; cmd appops set " + pkg + " SCHEDULE_EXACT_ALARM ignore" +
      " ; cmd jobscheduler cancel " + pkg +
      " ; cmd app_hibernation set-state " + pkg + " true" +
      " ; am set-standby-bucket " + pkg + " " + bucket +
      " ; am make-uid-idle " + pkg +
      " ; am force-stop " + pkg + " ; true",
      Ax.tr("Đã ngủ đông ", "Hibernated ") + label
    );
    await Promise.all([loadManaged(), scanRam(), Ax.system.refreshStats()]);
  }

  async function standbyOnly(pkg) {
    if (!Ax.validPkg(pkg) || Ax.isProtected(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    const bucket = S.sdk >= 31 ? "restricted" : "rare";
    await Ax.run(
      "am set-standby-bucket " + pkg + " " + bucket + " ; cmd jobscheduler cancel " + pkg + " ; true",
      Ax.tr("Đã hạn chế nền (" + bucket + ") ", "Standby restricted (" + bucket + ") ") + label
    );
    Ax.log("Standby bucket -> " + pkg + " (" + bucket + ")");
  }

  async function disableApp(pkg) {
    if (!Ax.validPkg(pkg) || Ax.isProtected(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    await Ax.run(
      "mkdir -p " + P.dir +
      " && pm disable-user --user 0 " + pkg +
      " && (grep -qxF " + pkg + " " + P.disabled + " 2>/dev/null || echo " + pkg + " >> " + P.disabled + ")",
      Ax.tr("Đã tắt tạm ", "Disabled ") + label
    );
    await Promise.all([loadManaged(), scanRam(), Ax.system.refreshStats()]);
  }

  async function wake(pkg) {
    if (!Ax.validPkg(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    await Ax.run(
      "cmd appops set " + pkg + " RUN_ANY_IN_BACKGROUND allow" +
      " ; cmd appops set " + pkg + " RUN_IN_BACKGROUND allow" +
      " ; cmd appops set " + pkg + " WAKE_LOCK allow" +
      " ; cmd appops set " + pkg + " SCHEDULE_EXACT_ALARM allow" +
      " ; cmd app_hibernation set-state " + pkg + " false" +
      " ; am set-standby-bucket " + pkg + " active" +
      " ; grep -vxF " + pkg + " " + P.frozen + " 2>/dev/null > " + P.frozenTmp + " ; mv " + P.frozenTmp + " " + P.frozen + " ; true",
      Ax.tr("Đã đánh thức ", "Woke up ") + label
    );
    await loadManaged();
  }

  async function enableApp(pkg) {
    if (!Ax.validPkg(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    await Ax.run(
      "pm enable " + pkg +
      " ; grep -vxF " + pkg + " " + P.disabled + " 2>/dev/null > " + P.disabledTmp + " ; mv " + P.disabledTmp + " " + P.disabled + " ; true",
      Ax.tr("Đã bật lại ", "Re-enabled ") + label
    );
    await loadManaged();
  }

  async function uninstallBloat(pkg) {
    if (!canUninstallBloat(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    const res = await Ax.exec(
      "mkdir -p " + P.dir +
      " && pm uninstall -k --user 0 " + pkg +
      " && (grep -qxF " + pkg + " " + P.uninstalled + " 2>/dev/null || echo " + pkg + " >> " + P.uninstalled + ")"
    );
    if ((res.stdout || "").toLowerCase().includes("success")) {
      Ax.log("Uninstalled bloat (user 0): " + pkg);
      Ax.toast(Ax.tr("Đã gỡ rác ", "Uninstalled ") + label);
    } else {
      Ax.toast(Ax.tr("ROM không cho gỡ gói này", "ROM blocked uninstalling this package"));
    }
    await Promise.all([loadManaged(), Ax.system.refreshStats()]);
  }

  async function restoreBloat(pkg) {
    if (!Ax.validPkg(pkg)) return;
    const label = S.appMap[pkg]?.label || pkg;
    await Ax.run(
      "pm install-existing --user 0 " + pkg + " >/dev/null 2>&1 || pm install-existing " + pkg +
      " ; grep -vxF " + pkg + " " + P.uninstalled + " 2>/dev/null > " + P.uninstalledTmp + " ; mv " + P.uninstalledTmp + " " + P.uninstalled + " ; true",
      Ax.tr("Đã khôi phục ", "Restored ") + label
    );
    await loadManaged();
  }

  async function shrinkFrozenArt(btn) {
    if (!S.frozen.length) return;
    if (btn) { btn.disabled = true; btn.textContent = Ax.tr("Đang hạ cấp ART...", "Downgrading ART..."); }
    for (let i = 0; i < S.frozen.length; i += 3) {
      const batch = S.frozen.slice(i, i + 3).map((p) => "cmd package compile -m verify -f " + p + " >/dev/null 2>&1");
      await Ax.exec(batch.join(" ; ") + " ; true", 60000);
    }
    Ax.log("ART verify downgrade completed for " + S.frozen.length + " hibernated app(s)");
    Ax.toast(Ax.tr("Đã giảm dung lượng ART cho " + S.frozen.length + " app ngủ đông", "Reclaimed ART space for " + S.frozen.length + " hibernated apps"));
    await Ax.system.refreshStats();
    if (btn) { btn.disabled = false; btn.textContent = Ax.tr("Giảm dung lượng ART (app ngủ đông)", "Reclaim ART space (hibernated)"); }
  }

  function renderManaged() {
    const wrap = document.getElementById("managedBgList");
    wrap.innerHTML = "";
    if (!S.frozen.length && !S.disabled.length && !S.uninstalled.length) {
      wrap.appendChild(Ax.ui.empty(Ax.tr("Chưa có ứng dụng nào đang bị hạn chế.", "No restricted apps yet.")));
      return;
    }

    if (S.frozen.length) {
      const shrinkBtn = document.createElement("button");
      shrinkBtn.className = "btn btn-tonal";
      shrinkBtn.style.width = "100%";
      shrinkBtn.style.marginBottom = "10px";
      shrinkBtn.textContent = Ax.tr("Giảm dung lượng ART (app ngủ đông)", "Reclaim ART space (hibernated)");
      shrinkBtn.addEventListener("click", () => shrinkFrozenArt(shrinkBtn));
      wrap.appendChild(shrinkBtn);
    }
    const list = document.createElement("div");
    list.className = "app-list";
    list.style.marginTop = "0";

    S.frozen.forEach((pkg) => {
      list.appendChild(Ax.ui.appRow({
        pkg,
        sub: Ax.tr("Đang ngủ đông • ", "Hibernated • ") + pkg,
        actions: [{ label: Ax.tr("Đánh thức", "Wake"), cls: "btn-ok", onClick: (b) => { b.disabled = true; wake(pkg); } }]
      }));
    });

    S.disabled.forEach((pkg) => {
      list.appendChild(Ax.ui.appRow({
        pkg,
        sub: Ax.tr("Đang tắt tạm • ", "Disabled • ") + pkg,
        actions: [{ label: Ax.tr("Bật lại", "Enable"), cls: "btn-primary", onClick: (b) => { b.disabled = true; enableApp(pkg); } }]
      }));
    });

    S.uninstalled.forEach((pkg) => {
      list.appendChild(Ax.ui.appRow({
        pkg,
        sub: Ax.tr("Đã gỡ rác (User 0) • ", "Uninstalled bloat • ") + pkg,
        actions: [{ label: Ax.tr("Khôi phục", "Restore"), cls: "btn-ok", onClick: (b) => { b.disabled = true; restoreBloat(pkg); } }]
      }));
    });

    wrap.appendChild(list);
  }

  let scanSeq = 0;

  async function scanRam() {
    const seq = ++scanSeq;
    const wrap = document.getElementById("ramHogsList");
    wrap.innerHTML = "";
    wrap.appendChild(Ax.ui.empty(Ax.tr("Đang quét tiến trình...", "Scanning processes...")));

    const res = await Ax.exec("ps -A -o RSS,NAME 2>/dev/null || ps");
    if (seq !== scanSeq) return;
    const usage = {};
    if (res.stdout) {
      res.stdout.split(/\r?\n/).forEach((line) => {
        const m = line.trim().match(/^(\d+)\s+([a-zA-Z0-9._]+)/);
        if (!m) return;
        const pkg = m[2];
        if (!S.appMap[pkg] || Ax.isProtected(pkg) || S.games.includes(pkg)) return;
        usage[pkg] = (usage[pkg] || 0) + Number(m[1]);
      });
    }

    const top = Object.entries(usage)
      .map(([pkg, kb]) => ({ pkg, mb: Math.round(kb / 1024) }))
      .filter((x) => x.mb >= 20)
      .sort((a, b) => b.mb - a.mb)
      .slice(0, 8);

    wrap.innerHTML = "";
    if (!top.length) {
      wrap.appendChild(Ax.ui.empty(Ax.tr("Không có app nền nào dùng RAM cao.", "No heavy background apps found.")));
      return;
    }

    top.forEach((item) => {
      wrap.appendChild(Ax.ui.appRow({
        pkg: item.pkg,
        sub: "~" + item.mb + " MB RAM",
        subClass: "warn",
        actions: [{ label: Ax.tr("Ngủ đông", "Hibernate"), cls: "btn-warn", onClick: (b) => { b.disabled = true; hibernate(item.pkg); } }]
      }));
    });
  }

  async function scanWakeLocks() {
    const seq = ++scanSeq;
    const wrap = document.getElementById("ramHogsList");
    wrap.innerHTML = "";
    wrap.appendChild(Ax.ui.empty(Ax.tr("Đang quét WakeLock...", "Scanning WakeLocks...")));

    const res = await Ax.exec("dumpsys power | awk '/Wake Locks:/{f=1;print;next} f && NF==0{exit} f{print}'");
    if (seq !== scanSeq) return;
    const found = [];
    const seen = new Set();
    if (res.stdout) {
      let inSec = false;
      for (const line of res.stdout.split(/\r?\n/)) {
        if (line.includes("Wake Locks:")) { inSec = true; continue; }
        if (inSec && !line.trim()) break;
        if (!inSec) continue;
        const m = line.match(/([a-zA-Z0-9._]+\.[a-zA-Z0-9._]+)/);
        if (m && S.appMap[m[1]] && !Ax.isProtected(m[1]) && !seen.has(m[1])) {
          seen.add(m[1]);
          found.push(m[1]);
        }
      }
    }

    wrap.innerHTML = "";
    if (!found.length) {
      wrap.appendChild(Ax.ui.empty(Ax.tr("Không có app nào đang giữ WakeLock.", "No user apps holding WakeLocks.")));
      return;
    }

    found.slice(0, 8).forEach((pkg) => {
      wrap.appendChild(Ax.ui.appRow({
        pkg,
        sub: Ax.tr("Đang giữ CPU thức (WakeLock)", "Holding WakeLock"),
        subClass: "warn",
        actions: [{ label: Ax.tr("Ngủ đông", "Hibernate"), cls: "btn-warn", onClick: (b) => { b.disabled = true; hibernate(pkg); } }]
      }));
    });
  }

  function renderPicker() {
    const wrap = document.getElementById("bgPickerList");
    const q = (document.getElementById("bgSearch")?.value || "").trim().toLowerCase();
    const showSys = Boolean(document.getElementById("swShowSysBg")?.checked);
    const pool = showSys ? [...S.apps, ...S.sysApps] : S.apps;
    const list = pool.filter((a) => {
      if (S.frozen.includes(a.pkg) || S.disabled.includes(a.pkg) || S.uninstalled.includes(a.pkg) || S.games.includes(a.pkg) || Ax.isProtected(a.pkg)) return false;
      return !q || a.label.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q);
    });

    wrap.innerHTML = "";
    if (!list.length) {
      wrap.appendChild(Ax.ui.empty(Ax.tr("Không tìm thấy ứng dụng.", "No matching apps.")));
      return;
    }

    const sysSet = new Set(S.sysApps.map((x) => x.pkg));
    list.slice(0, q ? 50 : 25).forEach((app) => {
      const acts = [
        { label: Ax.tr("Hạn chế", "Standby"), cls: "btn-tonal", onClick: async (b) => { b.disabled = true; await standbyOnly(app.pkg); b.disabled = false; } },
        { label: Ax.tr("Ngủ đông", "Hibernate"), cls: "btn-warn", onClick: (b) => { b.disabled = true; hibernate(app.pkg); } },
        { label: Ax.tr("Tắt tạm", "Disable"), cls: "btn-err", onClick: (b) => { b.disabled = true; disableApp(app.pkg); } }
      ];
      if (showSys && sysSet.has(app.pkg) && canUninstallBloat(app.pkg)) {
        acts.push({ label: Ax.tr("Gỡ rác", "Debloat"), cls: "btn-err", onClick: (b) => { b.disabled = true; uninstallBloat(app.pkg); } });
      }
      wrap.appendChild(Ax.ui.appRow({ pkg: app.pkg, sub: app.pkg, actions: acts }));
    });
  }

  Ax.apps = { loadManaged, renderManaged, renderPicker, scanRam, scanWakeLocks, standbyOnly };
})();
