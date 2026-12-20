/* Blackout Standalone Mobile App — Chat, Agents, Memory, Offline Maps & On-Device Wllama AI */
const SW_CACHE_VERSION = "blackout-site-v3";
const AGENTS_KEY = "blackout.agents.v1";
const HIST_PREFIX = "blackout.history.v1.";
const MEM_KEY = "blackout.memory.v1";
const SETTINGS_KEY = "blackout.pwa.settings.v1";

const OFFLINE_MODELS = [
  {
    id: "smollm2-360m",
    name: "SmolLM2 360M Instruct",
    quant: "Q4_K_M",
    sizeMB: 258,
    desc: "Fastest for phones & instant Airplane Mode chat",
    url: "https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF/resolve/main/SmolLM2-360M-Instruct-Q4_K_M.gguf"
  },
  {
    id: "qwen25-05b",
    name: "Qwen 2.5 0.5B Instruct",
    quant: "Q4_K_M",
    sizeMB: 469,
    desc: "Smarter compact all-rounder for mobile",
    url: "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf"
  },
  {
    id: "llama32-1b",
    name: "Llama 3.2 1B Instruct",
    quant: "Q4_K_M",
    sizeMB: 770,
    desc: "Highest quality on modern iPhones & Androids",
    url: "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf"
  }
];

const BUILTIN_AGENTS = [
  {
    id: "general", builtin: true, icon: "◉", name: "General", desc: "Everyday offline assistant for anything", temperature: 0.7,
    system: "You are Blackout, a helpful, direct, private local AI assistant running entirely offline on the user's own device. Answer clearly and practically.",
    chips: [
      ["Off-grid solar basics", "Explain how LiFePO4 batteries compare to AGM for off-grid solar in plain English."],
      ["Plan my day", "Give me a focused daily schedule for deep work, fitness, and recovery."],
      ["Summarize notes", "Summarize the following notes into 5 crisp bullet points:\n\n"],
      ["Quick checklist", "Give me an emergency 72-hour go-bag checklist for Colorado."]
    ]
  },
  {
    id: "coder", builtin: true, icon: "</>", name: "Coder", desc: "Writes code, scripts & quick tools", temperature: 0.3,
    system: "You are Blackout Coder, an expert software engineer running offline. Write clean, concise, working code with brief explanations.",
    chips: [
      ["Regex helper", "Write a JavaScript regex to validate ISO dates (YYYY-MM-DD) and explain it."],
      ["Python script", "Write a short Python script to merge all CSV files in a folder."],
      ["SQL query", "Write a SQL query to find duplicate emails in a users table."],
      ["Debug advice", "Explain how to diagnose a memory leak in a Node.js service."]
    ]
  },
  {
    id: "survival", builtin: true, icon: "⛰", name: "Field & Survival", desc: "Off-grid, wilderness & emergency help", temperature: 0.4,
    system: "You are Blackout Field & Survival, a calm, practical wilderness and emergency preparedness advisor running offline. Give clear, prioritized, actionable steps.",
    chips: [
      ["Purify water", "What are the 3 most reliable ways to purify creek water without power?"],
      ["Power outage", "My power just went out in winter. Give me a step-by-step first-hour checklist."],
      ["Hypothermia signs", "How do I recognize and treat mild vs. moderate hypothermia in the field?"],
      ["Radio channels", "What are standard GMRS/FRS emergency channels and radio etiquette?"]
    ]
  },
  {
    id: "writer", builtin: true, icon: "✎", name: "Writer & Strategist", desc: "Writing, editing & strategy", temperature: 0.75,
    system: "You are Blackout Writer & Strategist. Write crisp, persuasive, well-structured copy and strategic plans with zero fluff.",
    chips: [
      ["Rewrite crisper", "Rewrite this paragraph to be 50% shorter and punchier:\n\n"],
      ["Meeting agenda", "Create a tight 30-minute product launch meeting agenda."],
      ["Cold outreach", "Draft a 4-sentence executive outreach email with a clear call to action."],
      ["Pros & cons", "Build a quick decision matrix comparing two options."]
    ]
  },
  {
    id: "analyst", builtin: true, icon: "◎", name: "Research & Analyst", desc: "Breakdowns, math & structured logic", temperature: 0.4,
    system: "You are Blackout Research & Analyst. Break down complex problems into clear assumptions, numbers, and conclusions.",
    chips: [
      ["Unit economics", "Walk me through calculating LTV, CAC, and payback period."],
      ["Compare options", "Give me a structured framework to evaluate a major purchase."],
      ["Mental models", "Explain first-principles thinking with a practical example."],
      ["Risk checklist", "List the top 5 hidden risks in launching a hardware product."]
    ]
  },
  {
    id: "navigator", builtin: true, icon: "🧭", name: "Navigator", desc: "Routes, bearings & offline orientation", temperature: 0.3,
    system: "You are Blackout Navigator, an offline navigation and route-planning specialist. Give clear bearings, distances, terrain awareness, and contingency tips.",
    chips: [
      ["Sun navigation", "How do I find true north using a watch or shadow stick in the Northern Hemisphere?"],
      ["Trip fuel plan", "How should I plan fuel and rest stops for a 300-mile mountain drive?"],
      ["Grid coordinates", "Explain latitude/longitude decimal degrees vs. degrees-minutes-seconds."],
      ["Offline GPS", "Why does phone GPS still work in Airplane Mode without cell service?"]
    ]
  }
];

const $ = (id) => document.getElementById(id);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function renderFormattedText(src) {
  src = String(src == null ? "" : src);
  const FENCE = "```";
  let out = "";
  const parts = src.split(FENCE);
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      const code = parts[i].replace(/^[a-zA-Z0-9_-]*\n/, "");
      out += "<pre><code>" + esc(code.replace(/\n$/, "")) + "</code></pre>";
    } else {
      out += renderInlineBlock(parts[i]);
    }
  }
  return out;
}

function inlineFmt(s) {
  s = esc(s);
  s = s.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
  return s;
}

function renderInlineBlock(text) {
  const lines = text.split("\n");
  let html = "", list = null, para = [];
  const flushPara = () => { if (para.length) { html += "<p>" + para.map(inlineFmt).join("<br>") + "</p>"; para = []; } };
  const closeList = () => { if (list) { html += "</" + list + ">"; list = null; } };
  for (const ln of lines) {
    let m;
    if (/^\s*[-*•]\s+/.test(ln)) {
      flushPara(); if (list !== "ul") { closeList(); html += "<ul>"; list = "ul"; }
      html += "<li>" + inlineFmt(ln.replace(/^\s*[-*•]\s+/, "")) + "</li>";
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(ln))) {
      flushPara(); if (list !== "ol") { closeList(); html += "<ol>"; list = "ol"; }
      html += "<li>" + inlineFmt(m[1]) + "</li>";
    } else if (/^\s*#{1,4}\s+/.test(ln)) {
      flushPara(); closeList();
      html += "<p><strong>" + inlineFmt(ln.replace(/^\s*#{1,4}\s+/, "")) + "</strong></p>";
    } else if (!ln.trim()) {
      flushPara(); closeList();
    } else {
      closeList(); para.push(ln);
    }
  }
  flushPara(); closeList();
  return html;
}

let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

function openModal(id) { const el = $(id); if (el) el.classList.add("open"); }
function closeModal(id) { const el = $(id); if (el) el.classList.remove("open"); }

/* ---------- State ---------- */
const state = {
  view: "chat",
  activeId: LS.get("blackout.activeAgent.v1", "general"),
  customAgents: LS.get(AGENTS_KEY, []),
  memory: LS.get(MEM_KEY, []),
  settings: Object.assign({ desktopUrl: "", useDesktop: false, lastModelId: "" }, LS.get(SETTINGS_KEY, {})),
  messages: [],
  streaming: false,
  abortCtrl: null,
  // AI engine state
  wllama: null,
  wllamaMod: null,
  loadedModelId: null,
  loadingModelId: null,
  cachedModelUrls: new Set(),
  downloadProgress: {}, // id -> { pct, text }
  appCached: false,
  engineCached: false,
  editingAgentId: null
};

function allAgents() {
  const overrides = {};
  state.customAgents.forEach((a) => { overrides[a.id] = a; });
  const list = BUILTIN_AGENTS.map((b) => overrides[b.id] ? Object.assign({}, b, overrides[b.id], { builtin: true }) : b);
  state.customAgents.forEach((a) => {
    if (!BUILTIN_AGENTS.some((b) => b.id === a.id)) list.push(a);
  });
  return list;
}
function getAgent(id) { return allAgents().find((a) => a.id === id) || BUILTIN_AGENTS[0]; }
function loadHistory(id) { return LS.get(HIST_PREFIX + id, []); }
function saveHistory(id, msgs) { LS.set(HIST_PREFIX + id, msgs.slice(-60)); }
function saveSettings() { LS.set(SETTINGS_KEY, state.settings); }

/* ---------- View Switching ---------- */
function setView(name) {
  state.view = name;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  $("newChatBtn").classList.toggle("hidden", name !== "chat");
  if (name === "maps" && window.BlackoutMaps) {
    setTimeout(() => window.BlackoutMaps.onShow(), 30);
  }
  if (name === "settings") {
    refreshReadiness();
    refreshCachedModels();
  }
  updateTopBar();
}

function updateTopBar() {
  const agent = getAgent(state.activeId);
  const loaded = OFFLINE_MODELS.find((m) => m.id === state.loadedModelId);
  if (state.view === "chat") {
    $("topTitle").textContent = agent.name.toUpperCase();
    $("topSub").textContent = loaded ? loaded.name + " · On-Device" : (state.settings.useDesktop && state.settings.desktopUrl ? "Desktop Wi-Fi Mode" : "Offline AI & Agents");
  } else if (state.view === "maps") {
    $("topTitle").textContent = "OFFLINE MAPS";
    $("topSub").textContent = "100 Places · GPS & Sun Compass";
  } else if (state.view === "agents") {
    $("topTitle").textContent = "AGENTS";
    $("topSub").textContent = allAgents().length + " Ready Offline";
  } else if (state.view === "memory") {
    $("topTitle").textContent = "LOCAL MEMORY";
    $("topSub").textContent = state.memory.length + " Private Fact" + (state.memory.length === 1 ? "" : "s");
  } else {
    $("topTitle").textContent = "SETTINGS";
    $("topSub").textContent = "Airplane Mode & Offline AI";
  }
}

/* ---------- Service Worker & Airplane Mode Readiness ---------- */
async function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
  } catch {}
  refreshReadiness();
}

async function refreshReadiness() {
  let appOk = false;
  let engineOk = false;
  try {
    if ("caches" in window) {
      const cache = await caches.open(SW_CACHE_VERSION);
      const keys = await cache.keys();
      const urls = keys.map((r) => r.url);
      appOk = urls.some((u) => u.endsWith("/app.html") || u.endsWith("app.html")) &&
              urls.some((u) => u.endsWith("/maps-engine.js") || u.endsWith("maps-engine.js"));
      engineOk = urls.some((u) => u.includes("vendor/wllama/index.min.js")) &&
                 urls.some((u) => u.includes("vendor/wllama/wllama"));
    }
  } catch {}
  state.appCached = appOk;
  state.engineCached = engineOk;

  const pill = $("airplanePill");
  const pillText = $("airplanePillText");
  const offlineNow = !navigator.onLine;
  const aiOk = state.cachedModelUrls.size > 0 || !!state.loadedModelId;
  const allReady = appOk && aiOk;
  pill.classList.remove("ready", "offline");
  if (allReady && offlineNow) {
    pill.classList.add("offline");
    pillText.textContent = "Airplane Mode ✓";
  } else if (allReady) {
    pill.classList.add("ready");
    pillText.textContent = "Ready for Airplane Mode ✓";
  } else if (state.loadingModelId) {
    const pr = state.downloadProgress[state.loadingModelId];
    pillText.textContent = "Preparing AI… " + (pr ? pr.pct : 0) + "%";
  } else {
    pillText.textContent = offlineNow ? "Setup incomplete" : (appOk ? "Preparing AI…" : "Caching…");
  }

  const appBadge = $("readyAppBadge");
  const engBadge = $("readyEngineBadge");
  const modBadge = $("readyModelBadge");
  if (appBadge) {
    appBadge.className = "badge " + (appOk ? "ok" : "warn");
    appBadge.textContent = appOk ? "Ready for Airplane Mode ✓" : "Caching…";
  }
  if (engBadge) {
    engBadge.className = "badge " + (engineOk ? "ok" : "warn");
    engBadge.textContent = engineOk ? "Cached ✓" : "Caching…";
  }
  if (modBadge) {
    if (aiOk) {
      modBadge.className = "badge ok";
      modBadge.textContent = "Built-in Offline AI: Ready ✓";
    } else if (state.loadingModelId) {
      const pr = state.downloadProgress[state.loadingModelId];
      modBadge.className = "badge info";
      modBadge.textContent = "Preparing… " + (pr ? pr.pct : 0) + "%";
    } else {
      modBadge.className = "badge warn";
      modBadge.textContent = offlineNow ? "Connect once to finish setup" : "Preparing…";
    }
  }
  updateAiBanner();
}

function refreshReadinessLight() {
  const pillText = $("airplanePillText");
  if (state.loadingModelId && !(state.cachedModelUrls.size > 0)) {
    const pr = state.downloadProgress[state.loadingModelId];
    pillText.textContent = "Preparing AI… " + (pr ? pr.pct : 0) + "%";
  }
}

function updateAiBanner() {
  const bar = $("setupBar");
  if (!bar) return;
  const txt = $("setupText");
  const fill = $("setupFill");
  const aiOk = state.cachedModelUrls.size > 0 || !!state.loadedModelId;
  const offlineNow = !navigator.onLine;
  if (aiOk && state.appCached) {
    bar.dataset.state = "ready";
    txt.textContent = "Ready for Airplane Mode ✓";
    fill.style.width = "100%";
  } else if (aiOk) {
    bar.dataset.state = "preparing";
    txt.textContent = "Preparing offline AI… · keep open a few seconds";
    fill.style.width = "100%";
  } else if (state.loadingModelId) {
    const pr = state.downloadProgress[state.loadingModelId];
    const pct = pr ? pr.pct : 0;
    bar.dataset.state = "preparing";
    txt.textContent = "Preparing offline AI… " + pct + "% · keep open a few seconds";
    fill.style.width = pct + "%";
  } else if (offlineNow) {
    bar.dataset.state = "need";
    txt.textContent = "Connect once to finish setting up offline AI (Maps & Nav already work offline).";
    fill.style.width = "0%";
  } else if (state.autoSetupError) {
    bar.dataset.state = "need";
    txt.textContent = "Offline AI setup paused — will retry automatically. Maps & Nav work offline.";
    fill.style.width = "0%";
  } else {
    bar.dataset.state = "preparing";
    txt.textContent = "Preparing offline AI… · keep open a few seconds";
    fill.style.width = "2%";
  }
}

/* ---------- Zero-click automatic offline AI setup ---------- */
const DEFAULT_MODEL_ID = "smollm2-360m";
async function autoSetupOfflineAI() {
  if (state.cachedModelUrls.size > 0 || state.loadedModelId || state.loadingModelId) { refreshReadiness(); return; }
  if (!navigator.onLine) { refreshReadiness(); return; }
  state.autoSetupError = false;
  state.autoSetupRunning = true;
  refreshReadiness();
  await loadOrDownloadModel(DEFAULT_MODEL_ID, { silent: true });
  state.autoSetupRunning = false;
  if (!(state.cachedModelUrls.size > 0)) state.autoSetupError = true;
  refreshReadiness();
}

/* ---------- Vendored Wllama Engine (Single-Thread + Safari Compat, Zero SharedArrayBuffer) ---------- */
async function ensureWllama() {
  if (state.wllama) return state.wllama;
  if (!state.wllamaMod) {
    state.wllamaMod = await import("./vendor/wllama/index.min.js");
  }
  const { Wllama } = state.wllamaMod;
  const wasmUrl = new URL("./vendor/wllama/wllama.wasm", location.href).href;
  const compatWasmUrl = new URL("./vendor/wllama/wllama-compat.wasm", location.href).href;
  const w = new Wllama(
    { default: wasmUrl },
    { allowOffline: true, suppressNativeLog: true }
  );
  w.setCompat({ wasm: compatWasmUrl });
  state.wllama = w;
  return w;
}

async function refreshCachedModels() {
  try {
    const w = await ensureWllama();
    const models = await w.modelManager.getModels({ includeInvalid: false });
    state.cachedModelUrls = new Set(models.map((m) => m.url));
  } catch {
    // keep current set
  }
  renderModelCards();
  refreshReadiness();
  if (!state.autoSetupChecked) {
    state.autoSetupChecked = true;
    autoSetupOfflineAI();
  }
}

async function loadOrDownloadModel(modelId, opts) {
  opts = opts || {};
  const model = OFFLINE_MODELS.find((m) => m.id === modelId);
  if (!model || state.loadingModelId) return;
  const isCached = state.cachedModelUrls.has(model.url);
  if (!isCached && !navigator.onLine) {
    if (!opts.silent) toast("Connect once while online to finish setting up offline AI.");
    return;
  }
  state.loadingModelId = modelId;
  state.downloadProgress[modelId] = { pct: isCached ? 100 : 2, text: isCached ? "Loading from device cache…" : "Starting download…" };
  renderModelCards();
  updateAiBanner();

  try {
    const w = await ensureWllama();
    if (w.isModelLoaded()) {
      await w.exit();
      state.loadedModelId = null;
    }
    await w.loadModelFromUrl(model.url, {
      useCache: true,
      n_ctx: 2048,
      n_threads: 1,
      progressCallback: ({ loaded, total }) => {
        if (total > 0) {
          const pct = Math.max((state.downloadProgress[modelId] || {}).pct || 0, Math.min(100, Math.round((loaded / total) * 100)));
          const lMB = (loaded / 1048576).toFixed(0);
          const tMB = (total / 1048576).toFixed(0);
          state.downloadProgress[modelId] = { pct, text: lMB + " / " + tMB + " MB (" + pct + "%)" };
          const fill = $("prog-" + modelId);
          const lbl = $("progText-" + modelId);
          if (fill) fill.style.width = pct + "%";
          if (lbl) lbl.textContent = state.downloadProgress[modelId].text;
          updateAiBanner();
          refreshReadinessLight();
        }
      }
    });
    state.loadedModelId = modelId;
    state.cachedModelUrls.add(model.url);
    state.settings.lastModelId = modelId;
    saveSettings();
    if (!opts.silent) toast(model.name + " ready for Airplane Mode ✓");
  } catch (err) {
    if (!opts.silent) console.error("Model load failed:", err);
    if (!opts.silent) toast("Could not load model: " + (err && err.message ? err.message : "check connection"));
  } finally {
    state.loadingModelId = null;
    delete state.downloadProgress[modelId];
    renderModelCards();
    refreshReadiness();
    updateTopBar();
  }
}

async function deleteCachedModel(modelId) {
  const model = OFFLINE_MODELS.find((m) => m.id === modelId);
  if (!model) return;
  try {
    const w = await ensureWllama();
    if (state.loadedModelId === modelId) {
      await w.exit();
      state.loadedModelId = null;
    }
    const models = await w.modelManager.getModels({ includeInvalid: true });
    for (const m of models) {
      if (m.url === model.url) await m.remove();
    }
    state.cachedModelUrls.delete(model.url);
    toast("Removed " + model.name + " from device");
  } catch (e) {
    toast("Could not remove model");
  }
  renderModelCards();
  refreshReadiness();
  updateTopBar();
}

function renderModelCards() {
  const wrap = $("modelCards");
  if (!wrap) return;
  wrap.innerHTML = "";
  OFFLINE_MODELS.forEach((m, idx) => {
    const isDefault = idx === 0;
    const isCached = state.cachedModelUrls.has(m.url);
    const isLoaded = state.loadedModelId === m.id;
    const isLoading = state.loadingModelId === m.id;
    const prog = state.downloadProgress[m.id];

    if (!isDefault && idx === 1) {
      const hd = document.createElement("div");
      hd.className = "upgrade-head";
      hd.textContent = "Optional: Upgrade AI Brain";
      wrap.appendChild(hd);
    }

    const card = document.createElement("div");
    card.className = "model-card" + (isLoaded ? " active-model" : "");
    let badgeHtml;
    if (isDefault) {
      badgeHtml = isCached || isLoaded
        ? '<span class="badge ok">Built-in Offline AI: Ready ✓</span>'
        : isLoading
        ? '<span class="badge info">Preparing… ' + (prog ? prog.pct : 0) + '%</span>'
        : '<span class="badge info">Sets up automatically</span>';
    } else {
      badgeHtml = isLoaded
        ? '<span class="badge ok">Active · Offline ✓</span>'
        : isCached
        ? '<span class="badge ok">Cached for Airplane Mode ✓</span>'
        : '<span class="badge info">' + m.sizeMB + ' MB</span>';
    }

    let btns = "";
    if (isDefault) {
      if (isCached && !isLoaded && !isLoading) btns = '<button type="button" class="secondary" data-action="load">Use Built-in AI</button>';
      else if (isLoaded) btns = '<button type="button" class="secondary" data-action="chat">Chat Now</button>';
      else if (!isLoading && navigator.onLine) btns = '<button type="button" class="secondary" data-action="load">Retry Setup</button>';
    } else {
      btns = isLoaded
        ? '<button type="button" class="secondary" data-action="chat">Chat Now</button>'
        : '<button type="button" class="primary" data-action="load" ' + (state.loadingModelId ? "disabled" : "") + '>' + (isLoading ? "Downloading…" : (isCached ? "Use This Brain" : "Upgrade (" + m.sizeMB + " MB)")) + '</button>';
      if (isCached && !isLoading) btns += '<button type="button" class="danger" data-action="del" style="flex:0 0 auto">Delete</button>';
    }

    card.innerHTML =
      '<div class="model-top"><div><strong>' + (isDefault ? 'Built-in Offline AI · ' : '') + esc(m.name) + '</strong><small>' + esc(m.quant) + ' · ' + m.sizeMB + ' MB · ' + esc(m.desc) + '</small></div>' + badgeHtml + '</div>' +
      (isLoading ? '<div class="prog-bar"><div class="prog-fill" id="prog-' + m.id + '" style="width:' + (prog ? prog.pct : 5) + '%"></div></div><div class="note" id="progText-' + m.id + '">' + esc(prog ? prog.text : "Working…") + '</div>' : '') +
      (btns ? '<div class="model-btns">' + btns + '</div>' : '');

    card.querySelectorAll("button[data-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.action;
        if (act === "load") loadOrDownloadModel(m.id);
        else if (act === "del") deleteCachedModel(m.id);
        else if (act === "chat") setView("chat");
      });
    });
    wrap.appendChild(card);
  });
}

/* ---------- Chat ---------- */
function buildSystemPrompt(agent) {
  let sys = agent.system || BUILTIN_AGENTS[0].system;
  if (state.memory.length) {
    sys += "\n\nPrivate facts the user saved on this device:\n" + state.memory.map((f) => "- " + f).join("\n");
  }
  return sys;
}

function renderMessages() {
  const el = $("chatMessages");
  const agent = getAgent(state.activeId);
  if (!state.messages.length) {
    el.innerHTML =
      '<div class="chat-empty">' +
        '<div class="agent-avatar-lg">' + esc(agent.icon) + '</div>' +
        '<h2>' + esc(agent.name) + '</h2>' +
        '<p>' + esc(agent.desc) + '. Private, local, and zero cloud.</p>' +
        '<div class="starter-chips">' +
          (agent.chips || BUILTIN_AGENTS[0].chips).map((c, i) =>
            '<button type="button" class="chip" data-chip="' + i + '">' + esc(c[0]) + '</button>'
          ).join("") +
        '</div>' +
      '</div>';
    el.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chips = agent.chips || BUILTIN_AGENTS[0].chips;
        const text = chips[Number(btn.dataset.chip)][1];
        $("msgInput").value = text;
        $("msgInput").focus();
        if (!text.endsWith("\n")) sendMessage();
      });
    });
    return;
  }

  el.innerHTML = "";
  state.messages.forEach((m) => {
    const row = document.createElement("div");
    row.className = "msg " + m.role;
    row.innerHTML =
      '<div class="msg-meta">' + (m.role === "user" ? "You" : esc(agent.name)) + '</div>' +
      '<div class="bubble">' + (m.role === "user" ? esc(m.content).replace(/\n/g, "<br>") : renderFormattedText(m.content || "…")) + '</div>';
    el.appendChild(row);
  });
  el.scrollTop = el.scrollHeight;
}

async function sendMessage() {
  if (state.streaming) {
    if (state.abortCtrl) state.abortCtrl.abort();
    return;
  }
  const input = $("msgInput");
  const text = input.value.trim();
  if (!text) return;

  const agent = getAgent(state.activeId);
  const useDesktop = state.settings.useDesktop && state.settings.desktopUrl;

  if (!state.loadedModelId && !useDesktop) {
    const cachedFirst = OFFLINE_MODELS.find((m) => state.cachedModelUrls.has(m.url));
    if (cachedFirst) {
      toast("Loading " + cachedFirst.name + " from offline cache…");
      await loadOrDownloadModel(cachedFirst.id);
      if (!state.loadedModelId) return;
    } else {
      if (state.loadingModelId) toast("Preparing offline AI… " + ((state.downloadProgress[state.loadingModelId] || {}).pct || 0) + "% · keep open a few seconds");
      else if (!navigator.onLine) toast("Connect once to finish setting up offline AI (Maps & Nav already work offline).");
      else { toast("Preparing offline AI…"); autoSetupOfflineAI(); }
      return;
    }
  }

  input.value = "";
  input.style.height = "auto";
  state.messages.push({ role: "user", content: text });
  const assistantMsg = { role: "assistant", content: "" };
  state.messages.push(assistantMsg);
  saveHistory(state.activeId, state.messages);
  renderMessages();

  state.streaming = true;
  state.abortCtrl = new AbortController();
  const sendBtn = $("sendBtn");
  sendBtn.textContent = "■";
  sendBtn.classList.add("stop");

  const payloadMsgs = [
    { role: "system", content: buildSystemPrompt(agent) },
    ...state.messages.slice(0, -1).slice(-12)
  ];

  try {
    if (useDesktop) {
      await streamDesktop(state.settings.desktopUrl, payloadMsgs, agent.temperature || 0.7, assistantMsg, state.abortCtrl.signal);
    } else {
      await streamWllama(payloadMsgs, agent.temperature || 0.7, assistantMsg, state.abortCtrl.signal);
    }
  } catch (err) {
    if (err && err.name !== "AbortError") {
      assistantMsg.content = assistantMsg.content || ("Error: " + (err.message || "Could not generate response."));
    }
  } finally {
    state.streaming = false;
    state.abortCtrl = null;
    sendBtn.textContent = "↑";
    sendBtn.classList.remove("stop");
    saveHistory(state.activeId, state.messages);
    renderMessages();
  }
}

async function streamWllama(messages, temp, outMsg, signal) {
  const w = await ensureWllama();
  const bubbles = $("chatMessages").querySelectorAll(".msg.assistant .bubble");
  const lastBubble = bubbles[bubbles.length - 1];
  const stream = await w.createChatCompletion({
    messages,
    stream: true,
    nPredict: 384,
    sampling: { temp, top_p: 0.9 },
    signal
  });
  for await (const chunk of stream) {
    if (signal.aborted) break;
    const delta = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content;
    if (delta) {
      outMsg.content += delta;
      if (lastBubble) {
        lastBubble.innerHTML = renderFormattedText(outMsg.content);
        $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
      }
    }
  }
}

async function streamDesktop(baseUrl, messages, temp, outMsg, signal) {
  const url = baseUrl.replace(/\/+$/, "") + "/v1/chat/completions";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, temperature: temp, stream: true }),
    signal
  });
  if (!res.ok) throw new Error("Desktop returned HTTP " + res.status);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const bubbles = $("chatMessages").querySelectorAll(".msg.assistant .bubble");
  const lastBubble = bubbles[bubbles.length - 1];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (raw === "[DONE]") return;
      try {
        const j = JSON.parse(raw);
        const delta = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
        if (delta) {
          outMsg.content += delta;
          if (lastBubble) {
            lastBubble.innerHTML = renderFormattedText(outMsg.content);
            $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
          }
        }
      } catch {}
    }
  }
}

/* ---------- Agents ---------- */
function switchAgent(id) {
  state.activeId = id;
  LS.set("blackout.activeAgent.v1", id);
  state.messages = loadHistory(id);
  renderAgents();
  renderMessages();
  updateTopBar();
}

function renderAgents() {
  const list = $("agentList");
  if (!list) return;
  list.innerHTML = "";
  allAgents().forEach((a) => {
    const card = document.createElement("div");
    card.className = "agent-card" + (a.id === state.activeId ? " active" : "");
    card.innerHTML =
      '<div class="agent-ico">' + esc(a.icon || "✦") + '</div>' +
      '<div class="agent-body"><strong>' + esc(a.name) + '</strong><span>' + esc(a.desc || "") + '</span></div>' +
      '<div class="agent-actions">' +
        '<button type="button" class="secondary" data-act="edit">Edit</button>' +
        '<button type="button" class="secondary" data-act="export" title="Export JSON">↗</button>' +
        (!a.builtin ? '<button type="button" class="danger" data-act="del" title="Delete">✕</button>' : '') +
      '</div>';

    card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      switchAgent(a.id);
      setView("chat");
    });
    card.querySelectorAll("button[data-act]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        if (act === "edit") openAgentEditor(a);
        else if (act === "export") exportAgent(a);
        else if (act === "del") {
          state.customAgents = state.customAgents.filter((x) => x.id !== a.id);
          LS.set(AGENTS_KEY, state.customAgents);
          if (state.activeId === a.id) switchAgent("general");
          else renderAgents();
          toast("Deleted agent");
        }
      });
    });
    list.appendChild(card);
  });
}

function openAgentEditor(a) {
  state.editingAgentId = a ? a.id : null;
  $("agentModalTitle").textContent = a ? "Edit Agent" : "New Agent";
  $("agentIconInput").value = a ? (a.icon || "✦") : "✦";
  $("agentNameInput").value = a ? a.name : "";
  $("agentDescInput").value = a ? (a.desc || "") : "";
  $("agentSystemInput").value = a ? (a.system || "") : "";
  openModal("agentModal");
}

function saveAgentModal() {
  const name = $("agentNameInput").value.trim();
  if (!name) { toast("Give the agent a name."); return; }
  const id = state.editingAgentId || ("custom-" + Date.now().toString(36));
  const data = {
    id,
    icon: $("agentIconInput").value.trim() || "✦",
    name,
    desc: $("agentDescInput").value.trim() || "Custom offline agent",
    system: $("agentSystemInput").value.trim() || "You are a helpful offline AI assistant.",
    temperature: 0.6
  };
  const idx = state.customAgents.findIndex((x) => x.id === id);
  if (idx >= 0) state.customAgents[idx] = data;
  else state.customAgents.push(data);
  LS.set(AGENTS_KEY, state.customAgents);
  closeModal("agentModal");
  switchAgent(id);
  toast("Saved " + name);
}

function exportAgent(a) {
  const payload = JSON.stringify({
    schema: "blackout.agent.v1",
    id: a.id, icon: a.icon, name: a.name, desc: a.desc, system: a.system, temperature: a.temperature || 0.7
  }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = (a.name || "agent").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".blackout-agent.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Exported " + a.name);
}

/* ---------- Memory ---------- */
function renderMemory() {
  const list = $("memList");
  if (!list) return;
  if (!state.memory.length) {
    list.innerHTML = '<div class="note" style="text-align:center;padding:12px">No saved facts yet. Add one above to personalize every offline chat.</div>';
    return;
  }
  list.innerHTML = "";
  state.memory.forEach((fact, idx) => {
    const item = document.createElement("div");
    item.className = "mem-item";
    item.innerHTML = '<span>' + esc(fact) + '</span><button type="button" aria-label="Remove">✕</button>';
    item.querySelector("button").addEventListener("click", () => {
      state.memory.splice(idx, 1);
      LS.set(MEM_KEY, state.memory);
      renderMemory();
      updateTopBar();
    });
    list.appendChild(item);
  });
}

/* ---------- Host Bridge for Maps ---------- */
window.BlackoutHost = {
  toast,
  openModal,
  closeModal,
  askNavigator(promptText) {
    switchAgent("navigator");
    setView("chat");
    $("msgInput").value = promptText || "";
    $("msgInput").focus();
    toast("Route handed off to Navigator Agent");
  }
};

/* ---------- Init ---------- */
function init() {
  state.messages = loadHistory(state.activeId);

  // Bottom nav
  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => setView(tab.dataset.view));
  });
  $("airplanePill").addEventListener("click", () => setView("settings"));
  $("newChatBtn").addEventListener("click", () => {
    state.messages = [];
    saveHistory(state.activeId, []);
    renderMessages();
    toast("Started new chat");
  });

  // Chat composer
  $("sendBtn").addEventListener("click", sendMessage);
  $("msgInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  $("msgInput").addEventListener("input", function () {
    this.style.height = "auto";
    this.style.height = Math.min(120, this.scrollHeight) + "px";
  });

  // Agents
  $("newAgentBtn").addEventListener("click", () => openAgentEditor(null));
  $("agentCancelBtn").addEventListener("click", () => closeModal("agentModal"));
  $("agentSaveBtn").addEventListener("click", saveAgentModal);
  $("importAgentBtn").addEventListener("click", () => $("importAgentFile").click());
  $("importAgentFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(String(reader.result));
        if (!obj.name) throw new Error("Missing name");
        const id = "import-" + Date.now().toString(36);
        state.customAgents.push({
          id, icon: obj.icon || "✦", name: obj.name,
          desc: obj.desc || "Imported agent", system: obj.system || "", temperature: obj.temperature || 0.7
        });
        LS.set(AGENTS_KEY, state.customAgents);
        renderAgents();
        toast("Imported " + obj.name);
      } catch { toast("Invalid .blackout-agent.json file"); }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  // Memory
  const addFact = () => {
    const v = $("memInput").value.trim();
    if (!v) return;
    state.memory.unshift(v);
    LS.set(MEM_KEY, state.memory);
    $("memInput").value = "";
    renderMemory();
    updateTopBar();
    toast("Saved to local memory");
  };
  $("addMemBtn").addEventListener("click", addFact);
  $("memInput").addEventListener("keydown", (e) => { if (e.key === "Enter") addFact(); });
  $("clearMemBtn").addEventListener("click", () => {
    state.memory = [];
    LS.set(MEM_KEY, []);
    renderMemory();
    updateTopBar();
    toast("Cleared local memory");
  });

  // Desktop LAN settings
  $("desktopUrlInput").value = state.settings.desktopUrl || "";
  $("useDesktopToggle").checked = !!state.settings.useDesktop;
  $("desktopUrlInput").addEventListener("change", (e) => {
    state.settings.desktopUrl = e.target.value.trim();
    saveSettings();
    updateAiBanner();
  });
  $("useDesktopToggle").addEventListener("change", (e) => {
    state.settings.useDesktop = e.target.checked;
    saveSettings();
    updateAiBanner();
    updateTopBar();
  });
  $("testDesktopBtn").addEventListener("click", async () => {
    const url = $("desktopUrlInput").value.trim().replace(/\/+$/, "");
    if (!url) { $("desktopStatus").textContent = "Enter your desktop Blackout URL first."; return; }
    state.settings.desktopUrl = url;
    saveSettings();
    $("desktopStatus").textContent = "Testing " + url + "…";
    try {
      const r = await fetch(url + "/v1/models", { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      $("desktopStatus").textContent = "Connected to Desktop Blackout ✓";
      toast("Connected to Desktop Blackout ✓");
    } catch {
      $("desktopStatus").textContent = "Could not reach desktop. Make sure both devices are on the same Wi-Fi and ./run.sh --lan is running.";
    }
  });

  $("resetAppBtn").addEventListener("click", () => {
    localStorage.clear();
    toast("Local data cleared — reloading…");
    setTimeout(() => location.reload(), 600);
  });

  // Network status listeners
  window.addEventListener("online", () => { refreshReadiness(); if (state.autoSetupChecked) autoSetupOfflineAI(); });
  window.addEventListener("offline", refreshReadiness);

  // Init Maps & UI
  if (window.BlackoutMaps) window.BlackoutMaps.init();
  renderAgents();
  renderMessages();
  renderMemory();
  renderModelCards();
  updateTopBar();
  registerSW();
  refreshCachedModels();

  if (location.hash === "#maps") setView("maps");
  else if (location.hash === "#settings") setView("settings");

  // Expose minimal debug hooks for automated verification
  window.BlackoutApp = { setView, switchAgent, state, refreshReadiness, ensureWllama, loadOrDownloadModel, OFFLINE_MODELS };
}

document.addEventListener("DOMContentLoaded", init);
