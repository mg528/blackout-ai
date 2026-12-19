(() => {
  "use strict";

  /* ---------- OS detection ---------- */
  function detectOS() {
    const ua = navigator.userAgent || "";
    const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    const touchMac = /Mac/i.test(plat) && navigator.maxTouchPoints > 1; // iPadOS reports as Mac
    if (/iPhone|iPad|iPod/i.test(ua) || touchMac) return { os: "phone", label: "iPhone / iPad" };
    if (/Android/i.test(ua)) return { os: "phone", label: "Android" };
    if (/Win/i.test(plat) || /Windows/i.test(ua)) return { os: "windows", label: "Windows" };
    if (/Mac/i.test(plat) || /Mac OS X/i.test(ua)) return { os: "mac", label: "Mac" };
    if (/Linux|X11|CrOS/i.test(plat) || /Linux/i.test(ua)) return { os: "linux", label: "Linux" };
    return { os: "mac", label: "" };
  }
  const OS_NAMES = { mac: "Mac", windows: "Windows", linux: "Linux", phone: "iPhone & Android" };
  const detected = detectOS();
  let currentOS = detected.os;

  const panels = Array.from(document.querySelectorAll(".panel[data-os]"));
  const osTabs = Array.from(document.querySelectorAll('.tab[data-os]'));
  const heroLabel = document.getElementById("hero-download-label");
  const detectedLabel = document.getElementById("os-detected");

  function setOS(os, focusTab) {
    currentOS = os;
    panels.forEach((p) => { p.hidden = p.dataset.os !== os; });
    osTabs.forEach((t) => {
      const on = t.dataset.os === os;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      t.classList.toggle("detected", t.dataset.os === detected.os);
      if (on && focusTab && document.activeElement && document.activeElement.classList.contains("tab") && document.activeElement.dataset.os !== undefined) {
        const list = document.activeElement.closest('[role="tablist"]');
        const same = list && list.querySelector('.tab[data-os="' + os + '"]');
        if (same) same.focus();
      }
    });
    if (heroLabel) heroLabel.textContent = os === "phone" ? "Get Blackout on " + (detected.os === "phone" && detected.label ? detected.label : "your phone") : "Download for " + OS_NAMES[os];
  }

  osTabs.forEach((t) => {
    t.addEventListener("click", () => {
      setOS(t.dataset.os);
      if (t.closest("#hero-os")) {
        const target = document.getElementById("start");
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });

  // hero download on phone -> go to phone instructions instead of a desktop zip
  const heroDl = document.getElementById("hero-download");
  if (heroDl) heroDl.addEventListener("click", (e) => {
    if (currentOS === "phone") {
      e.preventDefault();
      document.getElementById("start").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  if (detectedLabel) {
    detectedLabel.innerHTML = detected.label
      ? 'Detected: <b></b> · pick another device anytime'
      : "Choose your device";
    const b = detectedLabel.querySelector("b");
    if (b) b.textContent = detected.label;
  }
  setOS(detected.os);

  /* keyboard navigation for tablists */
  document.querySelectorAll('[role="tablist"]').forEach((list) => {
    list.addEventListener("keydown", (e) => {
      const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      let n = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % tabs.length;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + tabs.length) % tabs.length;
      if (e.key === "Home") n = 0;
      if (e.key === "End") n = tabs.length - 1;
      if (n === null) return;
      e.preventDefault();
      tabs[n].focus();
      tabs[n].click();
      tabs[n].focus();
    });
  });

  /* ---------- Copy buttons ---------- */
  const toast = document.getElementById("toast");
  let toastTimer;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
  }
  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  document.querySelectorAll(".copy").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copy || "";
      let ok = false;
      try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; }
      } catch (_) { ok = false; }
      if (!ok) ok = fallbackCopy(text);
      btn.classList.add("ok");
      btn.textContent = ok ? "Copied" : "Select & copy";
      showToast(ok ? "Copied to clipboard" : "Press Ctrl/⌘ + C to copy");
      setTimeout(() => { btn.classList.remove("ok"); btn.textContent = "Copy"; }, 1600);
    });
  });

  /* ---------- Hardware tier switcher ---------- */
  const MODELS = [
    [
      { name: "Dolphin 3.0 Llama 3.2 3B", size: "~2.0 GB", best: "Fast everyday chat on older laptops and phones.", tag: "Uncensored fine-tune" },
      { name: "Qwen 3.5 4B (Official)", size: "~2.7 GB", best: "Smart small model for writing, questions and simple code.", tag: "Official release" },
      { name: "Qwen 3.5 4B Abliterated", size: "~2.7 GB", best: "Strong reasoning in a small size, with fewer refusals.", tag: "Low-refusal" },
      { name: "Gemma 3 4B Vision", size: "~2.5 GB", best: "Offline photos: identify parts, read documents, explain screenshots.", tag: "Vision", vision: true },
    ],
    [
      { name: "Dolphin 3.0 Llama 3.1 8B", size: "~4.9 GB", best: "A reliable daily driver for 16 GB laptops.", tag: "Uncensored fine-tune" },
      { name: "Hermes 3 Llama 3.1 8B", size: "~4.9 GB", best: "Follows instructions closely; great for agents and structured tasks.", tag: "Nous Research" },
      { name: "Qwen 3.5 9B (Official)", size: "~5.7 GB", best: "Excellent coding, writing and analysis.", tag: "Official release" },
      { name: "Qwen 3.5 9B Abliterated", size: "~5.6 GB", best: "Top pick for coding and writing with fewer refusals.", tag: "Low-refusal" },
      { name: "Qwen 3 VL 8B Vision", size: "~5.0 GB", best: "Sharper offline vision: text in images, diagrams and schematics.", tag: "Vision", vision: true },
    ],
    [
      { name: "Dolphin Mistral 24B Venice", size: "~14.3 GB", best: "Trusted large uncensored model for 32 GB Macs or 24 GB GPUs.", tag: "Uncensored fine-tune" },
      { name: "Qwen 3.8 27B (Official)", size: "~17.4 GB", best: "High-end reasoning and coding.", tag: "Official release" },
      { name: "Qwen 3.8 27B Abliterated", size: "~16.6 GB", best: "Near top-tier reasoning with fewer refusals.", tag: "Low-refusal" },
      { name: "Hermes 4.3 36B", size: "~21.8 GB", best: "Heavyweight model for deep analysis and long tasks.", tag: "Nous Research" },
      { name: "Qwen4 35B-A3B (Official)", size: "~37.3 GB", best: "Newest Qwen release; fast for its size. Best with ~48 GB memory.", tag: "Official release" },
    ],
  ];
  MODELS[1][4].best = MODELS[1][4].best.trim();
  const TIER_NAMES = ["Any Laptop / Phone (8 GB RAM)", "Modern Laptop (16 GB RAM)", "Workstation / Mac Studio (32+ GB RAM)"];
  const tierTabs = Array.from(document.querySelectorAll(".tab[data-tier]"));
  const tierRange = document.getElementById("tier-range");
  function esc(s) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  MODELS.forEach((list, i) => {
    const grid = document.getElementById("models-" + i);
    if (!grid) return;
    grid.innerHTML = list.map((m) =>
      '<article class="model' + (m.vision ? " vision" : "") + '">' +
      '<div class="model-top"><h3>' + esc(m.name) + '</h3><span class="size">' + esc(m.size) + "</span></div>" +
      '<p class="best"><b>Best for:</b> ' + esc(m.best) + "</p>" +
      '<span class="tag' + (m.vision ? " v" : "") + '">' + esc(m.tag) + "</span></article>"
    ).join("");
  });
  function setTier(i) {
    i = Math.max(0, Math.min(2, i | 0));
    tierTabs.forEach((t) => {
      const on = Number(t.dataset.tier) === i;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll(".tier-panel").forEach((p) => { p.hidden = Number(p.dataset.tier) !== i; });
    if (tierRange) { tierRange.value = String(i); tierRange.setAttribute("aria-valuetext", TIER_NAMES[i]); }
  }
  tierTabs.forEach((t) => t.addEventListener("click", () => setTier(Number(t.dataset.tier))));
  if (tierRange) tierRange.addEventListener("input", () => setTier(Number(tierRange.value)));
  setTier(1);

  /* ---------- Pocket Navigator: GPS + Sun Compass ---------- */
  const $ = (id) => document.getElementById(id);
  let loc = null;
  function sunPosition(date, lat, lon) {
    const rad = Math.PI / 180;
    const jd = date.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;
    const L = (280.46 + 0.9856474 * n) % 360;
    const g = ((357.528 + 0.9856003 * n) % 360) * rad;
    const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const eps = (23.439 - 0.0000004 * n) * rad;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
    const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
    const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
    const lst = ((gmst * 15 + lon) % 360) * rad;
    let H = lst - ra;
    const phi = lat * rad;
    const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
    let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / rad + 180;
    az = (az + 360) % 360;
    return { az, el: el / rad };
  }
  const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  function updateSun() {
    const now = new Date();
    if ($("clock-v")) $("clock-v").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (!loc) return;
    const s = sunPosition(now, loc.lat, loc.lon);
    $("sun-az").innerHTML = Math.round(s.az) + "° <small>" + DIRS[Math.round(s.az / 45) % 8] + "</small>";
    $("sun-el").innerHTML = Math.round(s.el) + "°" + (s.el < 0 ? " <small>below horizon</small>" : "");
    const needle = $("sun-needle");
    if (needle) needle.style.rotate = s.az + "deg";
  }
  const gpsBtn = $("gps-btn");
  if (gpsBtn) gpsBtn.addEventListener("click", () => {
    const status = $("gps-status");
    if (!("geolocation" in navigator)) { status.textContent = "GPS isn't available in this browser."; return; }
    status.textContent = "Locating…";
    navigator.geolocation.getCurrentPosition((pos) => {
      loc = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      try { localStorage.setItem("blackout.loc", JSON.stringify(loc)); } catch (_) {}
      $("lat-v").textContent = loc.lat.toFixed(5);
      $("lon-v").textContent = loc.lon.toFixed(5);
      $("acc-v").innerHTML = "±" + Math.round(pos.coords.accuracy) + " <small>m</small>";
      status.textContent = "Location found. Stays on your device.";
      updateSun();
    }, (err) => {
      status.textContent = err && err.code === 1 ? "Location permission was declined." : "Couldn't get a GPS fix. Try again outdoors.";
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
  try {
    const saved = JSON.parse(localStorage.getItem("blackout.loc") || "null");
    if (saved && typeof saved.lat === "number") {
      loc = saved;
      $("lat-v").textContent = loc.lat.toFixed(5);
      $("lon-v").textContent = loc.lon.toFixed(5);
      $("acc-v").textContent = "saved";
    }
  } catch (_) {}
  updateSun();
  setInterval(updateSun, 30000);

  /* ---------- PWA install ---------- */
  let deferredPrompt = null;
  const installBtn = $("install-btn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) installBtn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (_) {}
    deferredPrompt = null;
    installBtn.hidden = true;
  });
  window.addEventListener("appinstalled", () => { if (installBtn) installBtn.hidden = true; showToast("Blackout installed"); });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
