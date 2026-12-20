(() => {
  "use strict";

  const SW_CACHE = "blackout-site-v10";

  function detectOS() {
    const ua = navigator.userAgent || "";
    const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    const touchMac = /Mac/i.test(plat) && navigator.maxTouchPoints > 1;
    if (/iPhone|iPad|iPod/i.test(ua) || touchMac) return { os: "phone", sub: "ios", label: "iPhone / iPad" };
    if (/Android/i.test(ua)) return { os: "phone", sub: "android", label: "Android" };
    if (/Win/i.test(plat) || /Windows/i.test(ua)) return { os: "windows", sub: "windows", label: "Windows" };
    if (/Mac/i.test(plat) || /Mac OS X/i.test(ua)) return { os: "mac", sub: "mac", label: "Mac" };
    if (/Linux|X11|CrOS/i.test(plat) || /Linux/i.test(ua)) return { os: "linux", sub: "linux", label: "Linux" };
    return { os: "mac", sub: "mac", label: "" };
  }

  const detected = detectOS();
  const OS_CTA = {
    mac: { text: "Download for Mac", href: "https://github.com/mg528/blackout-ai/archive/refs/heads/main.zip" },
    windows: { text: "Download for Windows", href: "https://github.com/mg528/blackout-ai/archive/refs/heads/main.zip" },
    linux: { text: "Download for Linux", href: "https://github.com/mg528/blackout-ai/archive/refs/heads/main.zip" },
    phone: { text: "Launch Blackout App", href: "./app.html" }
  };

  function setOS(os) {
    document.querySelectorAll('.tab[data-os]').forEach((btn) => {
      const on = btn.dataset.os === os;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll('.panel[data-os]').forEach((p) => {
      p.hidden = p.dataset.os !== os;
    });
    const cta = document.getElementById("hero-cta");
    const sec = document.getElementById("hero-secondary");
    if (cta && OS_CTA[os]) {
      cta.textContent = OS_CTA[os].text;
      cta.href = OS_CTA[os].href;
    }
    if (sec) {
      if (os === "phone") {
        sec.textContent = "Home Screen Setup";
        sec.href = "#start";
      } else {
        sec.textContent = "Launch Web & Phone App";
        sec.href = "./app.html";
      }
    }
  }

  const detEl = document.getElementById("os-detected");
  if (detEl && detected.label) detEl.textContent = "Detected: " + detected.label;
  document.querySelectorAll('.tab[data-os]').forEach((btn) => {
    btn.addEventListener("click", () => setOS(btn.dataset.os));
  });
  setOS(detected.os);

  // Copy buttons
  document.querySelectorAll(".copy[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        const orig = btn.textContent;
        btn.textContent = "Copied ✓";
        setTimeout(() => { btn.textContent = orig; }, 1600);
      } catch {}
    });
  });

  // 3-tier hardware models
  const TIERS = {
    lite: [
      { name: "SmolLM2 360M", size: "258 MB", desc: "Instant in-browser phone AI for Airplane Mode." },
      { name: "Qwen 2.5 0.5B", size: "469 MB", desc: "Smart compact mobile model, fast on phones." },
      { name: "Dolphin 3.0 3B", size: "2.0 GB", desc: "Fast everyday desktop assistant for 8 GB laptops." }
    ],
    mid: [
      { name: "Dolphin 3.0 8B", size: "4.9 GB", desc: "Balanced writing, research, and general chat." },
      { name: "Qwen 2.5 Coder 7B", size: "4.7 GB", desc: "Sharp offline code generation and debugging." },
      { name: "Llama 3.2 Vision 11B", size: "7.8 GB", desc: "Read screenshots, photos, and PDFs locally." }
    ],
    pro: [
      { name: "Qwen 2.5 32B", size: "19.8 GB", desc: "Deep reasoning and long-form strategy offline." },
      { name: "Qwen 2.5 Coder 32B", size: "19.8 GB", desc: "Workstation-grade local software engineering." },
      { name: "Mistral Small 24B", size: "14.3 GB", desc: "Fast, crisp flagship general intelligence." }
    ]
  };

  function renderTier(tier) {
    document.querySelectorAll('#tier-tabs .tab').forEach((b) => {
      const on = b.dataset.tier === tier;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    const grid = document.getElementById("tier-cards");
    if (!grid) return;
    grid.innerHTML = (TIERS[tier] || TIERS.lite).map((m) =>
      '<article class="card tier-card"><div class="tier-head"><h3>' + m.name + '</h3><span class="tier-size">' + m.size + '</span></div><p>' + m.desc + '</p></article>'
    ).join("");
  }
  document.querySelectorAll('#tier-tabs .tab').forEach((b) => {
    b.addEventListener("click", () => renderTier(b.dataset.tier));
  });
  renderTier("lite");

  // Android / Chrome native install prompt
  let deferredInstall = null;
  const androidBtn = document.getElementById("androidInstallBtn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (androidBtn) androidBtn.classList.remove("hidden");
  });
  if (androidBtn) {
    androidBtn.addEventListener("click", async () => {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      await deferredInstall.userChoice;
      deferredInstall = null;
      androidBtn.classList.add("hidden");
    });
  }

  // Service Worker + live "Ready for Airplane Mode ✓" status for iPhone, Android & Desktop
  async function updateAirplaneBadges() {
    let ready = false;
    try {
      if ("caches" in window) {
        const cache = await caches.open(SW_CACHE);
        const keys = await cache.keys();
        ready = keys.some((r) => r.url.endsWith("/app.html") || r.url.endsWith("app.html"));
      }
    } catch {}
    const pills = [
      [document.getElementById("siteAirplanePill"), document.getElementById("siteAirplaneText")],
      [document.getElementById("phoneAirplanePill"), document.getElementById("phoneAirplaneText")]
    ];
    for (const [pill, txt] of pills) {
      if (!pill || !txt) continue;
      if (ready) {
        pill.dataset.state = !navigator.onLine ? "offline" : "ready";
        txt.textContent = !navigator.onLine ? "Ready for Airplane Mode ✓" : "App cached · open icon once for AI";
      } else {
        pill.dataset.state = "caching";
        txt.textContent = "Preparing Airplane Mode…";
      }
    }
  }

  if ("serviceWorker" in navigator) {
    // Auto-update: when a NEW service worker takes over an existing install, reload once to show the new version.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("./sw.js", { scope: "./" })
      .then((reg) => { if (navigator.onLine && reg && reg.update) reg.update().catch(() => {}); return navigator.serviceWorker.ready; })
      .then(() => updateAirplaneBadges())
      .catch(() => {});
  }
  window.addEventListener("online", updateAirplaneBadges);
  window.addEventListener("offline", updateAirplaneBadges);
  updateAirplaneBadges();
})();
