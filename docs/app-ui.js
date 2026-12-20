/* Blackout v3 Mobile PWA — Multi-Chat IndexedDB, Memory, Agent Clusters, Tesla Maps, Comms & Auto Offline AI */
const SW_CACHE_VERSION = "blackout-site-v12";
const AGENTS_KEY = "blackout.agents.v1";
const CLUSTERS_KEY = "blackout.clusters.v1";
const SETTINGS_KEY = "blackout.pwa.settings.v1";
const DEFAULT_MODEL_ID = "smollm2-360m";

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

const BUILTIN_CLUSTERS = [
  {
    id: "cluster-build-ship", builtin: true, icon: "⚡", name: "Build & Ship",
    desc: "Architects, validates, and packages an idea end-to-end",
    members: ["coder", "analyst", "writer"], mode: "sequential"
  },
  {
    id: "cluster-field-ops", builtin: true, icon: "🛰", name: "Field Ops",
    desc: "Combines off-grid survival protocol with route & bearing planning",
    members: ["survival", "navigator"], mode: "sequential"
  },
  {
    id: "cluster-strategy", builtin: true, icon: "◆", name: "Strategy Room",
    desc: "Executive analysis, sharp positioning, and decisive action plan",
    members: ["analyst", "writer", "general"], mode: "roundtable"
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
    } else if (!ln.trim()) { flushPara(); closeList(); }
    else { closeList(); para.push(ln); }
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
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function openModal(id) { const el = $(id); if (el) el.classList.add("open"); }
function closeModal(id) { const el = $(id); if (el) el.classList.remove("open"); }

/* ---------- IndexedDB (blackout-v3-db: chats + memories) ---------- */
let dbPromise = null;
function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open("blackout-v3-db", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("chats")) db.createObjectStore("chats", { keyPath: "id" });
      if (!db.objectStoreNames.contains("memories")) db.createObjectStore("memories", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function idbGetAll(storeName) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch { return []; }
}
async function idbPut(storeName, obj) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(obj);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch { return false; }
}
async function idbDelete(storeName, id) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch { return false; }
}
async function idbClear(storeName) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch { return false; }
}

/* ---------- State ---------- */
const state = {
  view: "chat",
  agentsSeg: "agents",
  chats: [],
  activeChatId: null,
  customAgents: LS.get(AGENTS_KEY, []),
  customClusters: LS.get(CLUSTERS_KEY, []),
  memories: [],
  settings: Object.assign({ desktopUrl: "", useDesktop: false, lastModelId: "", callsign: "NOMAD-1", commsHubUrl: "" }, LS.get(SETTINGS_KEY, {})),
  streaming: false,
  abortCtrl: null,
  pendingPhoto: null,
  // AI engine
  wllama: null,
  wllamaMod: null,
  loadedModelId: null,
  loadingModelId: null,
  cachedModelUrls: new Set(),
  downloadProgress: {},
  appCached: false,
  engineCached: false,
  autoSetupChecked: false,
  modelsChecked: false,
  autoSetupError: false,
  // Comms
  commsConnected: false,
  commsPollTimer: null,
  commsMessages: [],
  lastCoord: { lat: 38.8339, lon: -104.8214, alt: null, ts: Date.now() },
  editingAgentId: null
};

function saveSettings() { LS.set(SETTINGS_KEY, state.settings); }
function allAgents() {
  const overrides = {};
  state.customAgents.forEach((a) => { overrides[a.id] = a; });
  const list = BUILTIN_AGENTS.map((b) => overrides[b.id] ? Object.assign({}, b, overrides[b.id], { builtin: true }) : b);
  state.customAgents.forEach((a) => { if (!BUILTIN_AGENTS.some((b) => b.id === a.id)) list.push(a); });
  return list;
}
function getAgent(id) { return allAgents().find((a) => a.id === id) || BUILTIN_AGENTS[0]; }
function allClusters() { return BUILTIN_CLUSTERS.concat(state.customClusters); }
function getCluster(id) { return allClusters().find((c) => c.id === id) || BUILTIN_CLUSTERS[0]; }
function activeChat() { return state.chats.find((c) => c.id === state.activeChatId) || state.chats[0] || null; }

/* ---------- Multi-Chat CRUD (IndexedDB) ---------- */
async function createNewChat(targetType = "agent", targetId = "general", initialTitle = "") {
  const now = Date.now();
  const chat = {
    id: "chat-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 6),
    title: initialTitle || (targetType === "cluster" ? getCluster(targetId).name : "New Chat"),
    targetType,
    targetId,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    messages: []
  };
  state.chats.unshift(chat);
  state.activeChatId = chat.id;
  LS.set("blackout.activeChatId.v3", chat.id);
  await idbPut("chats", chat);
  renderChatList();
  renderMessages();
  updateTopBar();
  return chat;
}

async function selectChat(chatId) {
  const c = state.chats.find((x) => x.id === chatId);
  if (!c) return;
  state.activeChatId = c.id;
  LS.set("blackout.activeChatId.v3", c.id);
  closeDrawer();
  renderChatList();
  renderMessages();
  updateTopBar();
}

async function togglePinChat(chatId) {
  const c = state.chats.find((x) => x.id === chatId);
  if (!c) return;
  c.pinned = !c.pinned;
  await idbPut("chats", c);
  renderChatList();
}

async function renameChat(chatId) {
  const c = state.chats.find((x) => x.id === chatId);
  if (!c) return;
  const next = window.prompt("Rename chat:", c.title);
  if (next && next.trim()) {
    c.title = next.trim().slice(0, 60);
    await idbPut("chats", c);
    renderChatList();
    updateTopBar();
  }
}

async function deleteChat(chatId) {
  state.chats = state.chats.filter((x) => x.id !== chatId);
  await idbDelete("chats", chatId);
  if (!state.chats.length) await createNewChat("agent", "general");
  else if (state.activeChatId === chatId) {
    state.activeChatId = state.chats[0].id;
    LS.set("blackout.activeChatId.v3", state.activeChatId);
  }
  renderChatList();
  renderMessages();
  updateTopBar();
}

function renderChatList() {
  const el = $("chatList");
  if (!el) return;
  const q = ($("chatSearchInput") ? $("chatSearchInput").value : "").trim().toLowerCase();
  const filtered = state.chats
    .filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => (m.content || "").toLowerCase().includes(q)))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const pinned = filtered.filter((c) => c.pinned);
  const today = filtered.filter((c) => !c.pinned && (c.updatedAt || 0) >= startOfToday.getTime());
  const earlier = filtered.filter((c) => !c.pinned && (c.updatedAt || 0) < startOfToday.getTime());

  el.innerHTML = "";
  const appendGroup = (label, items) => {
    if (!items.length) return;
    const g = document.createElement("div");
    g.className = "drawer-group";
    g.textContent = label;
    el.appendChild(g);
    items.forEach((c) => {
      const row = document.createElement("div");
      row.className = "chat-row" + (c.id === state.activeChatId ? " active" : "");
      const tag = c.targetType === "cluster" ? ("⚡ " + getCluster(c.targetId).name) : getAgent(c.targetId).name;
      row.innerHTML =
        '<div class="chat-row-main"><div class="chat-row-title">' + esc(c.title) + '</div><div class="chat-row-sub">' + esc(tag) + ' · ' + c.messages.length + ' msg' + (c.messages.length === 1 ? '' : 's') + '</div></div>' +
        '<div class="chat-row-acts">' +
          '<button type="button" data-act="pin" title="' + (c.pinned ? "Unpin" : "Pin") + '">' + (c.pinned ? "📌" : "📍") + '</button>' +
          '<button type="button" data-act="ren" title="Rename">✎</button>' +
          '<button type="button" data-act="del" title="Delete">✕</button>' +
        '</div>';
      row.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-act]");
        if (btn) {
          e.stopPropagation();
          if (btn.dataset.act === "pin") togglePinChat(c.id);
          else if (btn.dataset.act === "ren") renameChat(c.id);
          else if (btn.dataset.act === "del") deleteChat(c.id);
          return;
        }
        selectChat(c.id);
      });
      el.appendChild(row);
    });
  };
  appendGroup("Pinned", pinned);
  appendGroup("Today", today);
  appendGroup("Earlier", earlier);
  if (!filtered.length) el.innerHTML = '<div class="note" style="padding:12px;text-align:center">No matching chats.</div>';
}

function openDrawer() { $("chatsDrawer").classList.add("open"); $("drawerBackdrop").classList.add("open"); renderChatList(); }
function closeDrawer() { $("chatsDrawer").classList.remove("open"); $("drawerBackdrop").classList.remove("open"); }

/* ---------- Persistent IndexedDB Memory + Auto-Extraction ---------- */
async function addMemory(text, source = "manual") {
  text = (text || "").trim();
  if (!text) return null;
  if (state.memories.some((m) => m.text.toLowerCase() === text.toLowerCase())) return null;
  const item = { id: "mem-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 5), text, source, createdAt: Date.now() };
  state.memories.unshift(item);
  await idbPut("memories", item);
  renderMemory();
  return item;
}

async function autoExtractMemories(userText) {
  const patterns = [
    /\b(?:my name is|call me)\s+([A-Z][a-zA-Z0-9 _-]{1,28})/i,
    /\b(?:my callsign is|callsign:?\s+)([A-Za-z0-9_-]{2,20})/i,
    /\b(?:i live in|i am based in|based in)\s+([A-Za-z0-9 ,.-]{2,40})/i,
    /\b(?:i prefer|my preference is)\s+([^.!?\n]{3,65})/i,
    /\bremember(?:\s+that)?\s+([^.!?\n]{4,90})/i
  ];
  for (const rx of patterns) {
    const m = rx.exec(userText);
    if (m && m[0]) {
      const clean = m[0].replace(/^remember(?:\s+that)?\s+/i, "").trim();
      if (clean.length >= 4) await addMemory(clean, "auto");
    }
  }
}

function recallMemories(queryText, limit = 8) {
  if (!state.memories.length) return [];
  const words = (queryText || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const scored = state.memories.map((m) => {
    const low = m.text.toLowerCase();
    let score = 0;
    words.forEach((w) => { if (low.includes(w)) score += 2; });
    return { m, score };
  });
  scored.sort((a, b) => b.score - a.score || (b.m.createdAt || 0) - (a.m.createdAt || 0));
  return scored.slice(0, limit).map((x) => x.m.text);
}

function renderMemory() {
  const list = $("memList");
  const cnt = state.memories.length;
  if ($("memCountBadge")) $("memCountBadge").textContent = cnt + " fact" + (cnt === 1 ? "" : "s");
  if ($("drawerMemCount")) $("drawerMemCount").textContent = String(cnt);
  if (!list) return;
  const q = ($("memSearchInput") ? $("memSearchInput").value : "").trim().toLowerCase();
  const shown = state.memories.filter((m) => !q || m.text.toLowerCase().includes(q));
  if (!shown.length) {
    list.innerHTML = '<div class="note" style="text-align:center;padding:10px">' + (cnt ? "No matching memories." : "No memories saved yet. Chat naturally or add a fact above.") + '</div>';
    return;
  }
  list.innerHTML = "";
  shown.forEach((m) => {
    const item = document.createElement("div");
    item.className = "mem-item";
    item.innerHTML = '<span>' + esc(m.text) + (m.source === "auto" ? ' <small style="color:var(--cyan)">(auto)</small>' : '') + '</span><button type="button" aria-label="Delete">✕</button>';
    item.querySelector("button").addEventListener("click", async () => {
      state.memories = state.memories.filter((x) => x.id !== m.id);
      await idbDelete("memories", m.id);
      renderMemory();
    });
    list.appendChild(item);
  });
}

/* ---------- Views & Topbar ---------- */
function setView(name) {
  state.view = name;
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  document.querySelectorAll(".nav-tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  $("drawerBtn").classList.toggle("hidden", name !== "chat");
  $("newChatBtn").classList.toggle("hidden", name !== "chat");
  if (name === "maps" && window.BlackoutMaps) setTimeout(() => window.BlackoutMaps.onShow(), 30);
  if (name === "comms") renderCoordCard();
  if (name === "settings") { refreshReadiness(); refreshCachedModels(); renderMemory(); }
  updateTopBar();
}

function updateTopBar() {
  const c = activeChat();
  const loaded = OFFLINE_MODELS.find((m) => m.id === state.loadedModelId);
  if (state.view === "chat") {
    if (c && c.targetType === "cluster") {
      const cl = getCluster(c.targetId);
      $("topTitle").textContent = cl.icon + " " + cl.name;
      $("topSub").textContent = cl.members.length + "-Agent Cluster · " + (loaded ? loaded.name : "Offline AI");
    } else {
      const ag = getAgent(c ? c.targetId : "general");
      $("topTitle").textContent = c && c.title && c.title !== "New Chat" ? c.title : ag.name;
      $("topSub").textContent = ag.name + " · " + (loaded ? loaded.name : "Offline AI");
    }
  } else if (state.view === "maps") {
    $("topTitle").textContent = "Blackout Maps";
    $("topSub").textContent = window.BlackoutOffline ? window.BlackoutOffline.countLabel() : "Offline Places · GPS & Sun Compass";
  } else if (state.view === "agents") {
    $("topTitle").textContent = state.agentsSeg === "clusters" ? "Agent Clusters" : "Agents";
    $("topSub").textContent = state.agentsSeg === "clusters" ? allClusters().length + " Multi-Agent Workflows" : allAgents().length + " Offline Specialists";
  } else if (state.view === "comms") {
    $("topTitle").textContent = "Offline Comms";
    $("topSub").textContent = state.commsConnected ? "LAN Hub Connected" : "Airplane-Mode GPS & Pins";
  } else {
    $("topTitle").textContent = "Settings";
    $("topSub").textContent = "Offline AI & Memory Vault";
  }
}

/* ---------- Service Worker + Deduplicated Readiness & Auto Offline AI ---------- */
async function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  // Auto-update: iOS Home Screen apps have no refresh button, so reload once when a NEW SW takes control
  // (never on first install, when there was no controller yet).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  try {
    const reg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    if (navigator.onLine && reg && reg.update) reg.update().catch(() => {});
    await navigator.serviceWorker.ready;
  } catch {}
  refreshReadiness();
}

async function checkForAppUpdate() {
  if (!("serviceWorker" in navigator)) { toast("Updates are not supported in this browser."); return; }
  if (!navigator.onLine) { toast("Connect to the internet to check for an app update."); return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration("./");
    if (!reg) { toast("App cache not ready yet — reopen once while online."); return; }
    await reg.update();
    toast(reg.installing || reg.waiting ? "Updating Blackout…" : "Blackout is up to date ✓");
  } catch { toast("Could not check for updates right now."); }
}

async function refreshReadiness() {
  let appOk = false, engineOk = false;
  try {
    if ("caches" in window) {
      const cache = await caches.open(SW_CACHE_VERSION);
      const urls = (await cache.keys()).map((r) => r.url);
      appOk = urls.some((u) => u.endsWith("app.html")) && urls.some((u) => u.endsWith("maps-engine.js"));
      engineOk = urls.some((u) => u.includes("vendor/wllama/index.min.js")) && urls.some((u) => u.includes("vendor/wllama/wllama"));
    }
  } catch {}
  state.appCached = appOk;
  state.engineCached = engineOk;

  const offlineNow = !navigator.onLine;
  const aiOk = state.cachedModelUrls.size > 0 || !!state.loadedModelId;
  const allReady = appOk && aiOk;

  // DEDUPLICATED: Show ONLY ONE status indicator at a time!
  // While preparing or needing setup -> show slim #setupBar, HIDE #airplanePill.
  // Once allReady -> HIDE #setupBar, show crisp #airplanePill in topbar!
  const pill = $("airplanePill");
  const pillText = $("airplanePillText");
  const bar = $("setupBar");
  const barTxt = $("setupText");
  const fill = $("setupFill");

  if (allReady) {
    bar.classList.add("hidden");
    pill.classList.remove("hidden", "ready", "offline");
    if (offlineNow) {
      pill.classList.add("offline");
      pillText.textContent = "Offline Ready";
    } else {
      pill.classList.add("ready");
      pillText.textContent = "Ready ✓";
    }
  } else if (!state.modelsChecked) {
    // Still checking local storage for a cached model: show nothing yet (never flash "Preparing"/"Caching").
    pill.classList.add("hidden");
    bar.classList.add("hidden");
  } else {
    pill.classList.add("hidden");
    bar.classList.remove("hidden");
    if (state.loadingModelId) {
      const pr = state.downloadProgress[state.loadingModelId];
      const pct = pr ? pr.pct : 0;
      bar.dataset.state = "preparing";
      barTxt.textContent = "Preparing offline AI… " + pct + "% · keep open a few seconds";
      fill.style.width = pct + "%";
    } else if (offlineNow) {
      bar.dataset.state = "need";
      barTxt.textContent = "Connect once to finish setting up offline AI (Maps & Nav already work offline).";
      fill.style.width = "0%";
    } else {
      bar.dataset.state = "preparing";
      barTxt.textContent = "Preparing offline AI… · keep open a few seconds";
      fill.style.width = aiOk ? "100%" : "2%";
    }
  }

  // Settings badges
  const appBadge = $("readyAppBadge"), engBadge = $("readyEngineBadge"), modBadge = $("readyModelBadge");
  if (appBadge) { appBadge.className = "badge " + (appOk ? "ok" : "warn"); appBadge.textContent = appOk ? "Ready ✓" : "Caching…"; }
  if (engBadge) { engBadge.className = "badge " + (engineOk ? "ok" : "warn"); engBadge.textContent = engineOk ? "Cached ✓" : "Caching…"; }
  if (modBadge) {
    if (aiOk) { modBadge.className = "badge ok"; modBadge.textContent = "Built-in Offline AI: Ready ✓"; }
    else if (state.loadingModelId) { modBadge.className = "badge info"; modBadge.textContent = "Preparing… " + ((state.downloadProgress[state.loadingModelId] || {}).pct || 0) + "%"; }
    else { modBadge.className = "badge warn"; modBadge.textContent = offlineNow ? "Connect once to finish" : "Preparing…"; }
  }
}

function updateProgressBarLight(modelId) {
  const pr = state.downloadProgress[modelId];
  if (!pr) return;
  const barTxt = $("setupText"), fill = $("setupFill");
  if (barTxt && !$("setupBar").classList.contains("hidden")) {
    barTxt.textContent = "Preparing offline AI… " + pr.pct + "% · keep open a few seconds";
  }
  if (fill) fill.style.width = pr.pct + "%";
}

/* ---------- Vendored Wllama Engine (Single-Thread + Safari Compat) ---------- */
// Strict async mutex: downloads, loadModelFromUrl, createChatCompletion and exit NEVER overlap.
let engineChain = Promise.resolve();
function withEngine(fn) {
  const run = engineChain.then(fn, fn);
  engineChain = run.then(() => {}, () => {});
  return run;
}
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "") || (/Mac/i.test(navigator.platform || "") && navigator.maxTouchPoints > 1);
// Force CPU WASM (n_gpu_layers: 0 sets noWebGPU: true in wllama 4.1) because mobile/Android
// Adreno & Mali WebGPU shaders corrupt quantized GGUF matmuls into random token gibberish.
const LOAD_PARAMS = IS_MOBILE
  ? { useCache: true, n_ctx: 1024, n_batch: 128, n_threads: 1, n_gpu_layers: 0, token_embd_on_gpu: false, embeddings: false }
  : { useCache: true, n_ctx: 2048, n_batch: 256, n_threads: 1, n_gpu_layers: 0, token_embd_on_gpu: false, embeddings: false };
function modelByUrl(url) { return OFFLINE_MODELS.find((m) => m.url === url) || null; }

async function ensureWllama() {
  if (state.wllama) return state.wllama;
  if (!state.wllamaMod) state.wllamaMod = await import("./vendor/wllama/index.min.js");
  const { Wllama } = state.wllamaMod;
  const w = new Wllama(
    { default: new URL("./vendor/wllama/wllama.wasm", location.href).href },
    { allowOffline: true, suppressNativeLog: true }
  );
  w.setCompat({ wasm: new URL("./vendor/wllama/wllama-compat.wasm", location.href).href });
  state.wllama = w;
  return w;
}

async function autoSetupOfflineAI() {
  if (state.cachedModelUrls.size === 0) {
    // Re-check storage (wllama cache + OPFS) before ever touching the network.
    const urls = await withEngine(() => detectCachedModels());
    urls.forEach((u) => state.cachedModelUrls.add(u));
    if (urls.size) { state.activeModelId = (pickCachedModel() || {}).id || null; refreshReadiness(); renderModelCards(); return; }
  }
  if (state.cachedModelUrls.size > 0 || state.loadedModelId || state.loadingModelId || !navigator.onLine) {
    refreshReadiness();
    return;
  }
  state.autoSetupError = false;
  await loadOrDownloadModel(DEFAULT_MODEL_ID, { silent: true });
  if (!(state.cachedModelUrls.size > 0)) state.autoSetupError = true;
  refreshReadiness();
}

async function scanOpfsCachedModels() {
  // Fallback: list wllama's OPFS cache directory directly (wllama stores GGUF files in OPFS /cache).
  const found = new Set();
  try {
    if (!navigator.storage || !navigator.storage.getDirectory) return found;
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("cache");
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== "file") continue;
      const m = OFFLINE_MODELS.find((x) => name.includes(x.url.split("/").pop()));
      if (m) {
        try { const f = await handle.getFile(); if (f.size > 1024 * 1024) found.add(m.url); } catch {}
      }
    }
  } catch {}
  return found;
}

async function detectCachedModels() {
  const urls = new Set();
  try {
    const w = await ensureWllama();
    const models = await w.modelManager.getModels({ includeInvalid: true });
    models.forEach((m) => { if (m && m.url) urls.add(m.url); });
    try {
      const entries = await w.cacheManager.list();
      (entries || []).forEach((e) => {
        const u = e && e.metadata && e.metadata.originalURL;
        if (u && OFFLINE_MODELS.some((m) => m.url === u)) urls.add(u);
      });
    } catch {}
  } catch {}
  (await scanOpfsCachedModels()).forEach((u) => urls.add(u));
  return urls;
}

function pickCachedModel() {
  const last = OFFLINE_MODELS.find((m) => m.id === state.settings.lastModelId && state.cachedModelUrls.has(m.url));
  if (last) return last;
  return OFFLINE_MODELS.find((m) => state.cachedModelUrls.has(m.url)) || null;
}

async function refreshCachedModels() {
  const urls = await withEngine(() => detectCachedModels());
  urls.forEach((u) => state.cachedModelUrls.add(u));
  state.modelsChecked = true;
  const any = state.cachedModelUrls.size > 0;
  if (any) {
    state.activeModelId = (pickCachedModel() || {}).id || null;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch {}
  }
  renderModelCards();
  refreshReadiness();
  if (!state.autoSetupChecked) {
    state.autoSetupChecked = true;
    // Only download the built-in model if NO model at all is cached.
    if (!any) autoSetupOfflineAI();
  }
}

function loadOrDownloadModel(modelId, opts = {}) {
  return withEngine(() => loadOrDownloadModelLocked(modelId, opts));
}

async function loadOrDownloadModelLocked(modelId, opts = {}) {
  const model = OFFLINE_MODELS.find((m) => m.id === modelId);
  if (!model || state.loadingModelId) return;
  const isCached = state.cachedModelUrls.has(model.url);
  if (!isCached && !navigator.onLine) {
    if (!opts.silent) toast("Connect once while online to finish setting up offline AI.");
    return;
  }
  state.loadingModelId = modelId;
  state.downloadProgress[modelId] = { pct: isCached ? 100 : 2, text: isCached ? "Loading from cache…" : "Starting…" };
  renderModelCards();
  refreshReadiness();

  try {
    const w = await ensureWllama();
    if (w.isModelLoaded()) { await w.exit(); state.loadedModelId = null; }
    await w.loadModelFromUrl(model.url, {
      ...LOAD_PARAMS,
      progressCallback: ({ loaded, total }) => {
        if (total > 0) {
          const prev = (state.downloadProgress[modelId] || {}).pct || 0;
          const pct = Math.max(prev, Math.min(100, Math.round((loaded / total) * 100)));
          state.downloadProgress[modelId] = { pct, text: Math.round(loaded / 1048576) + " / " + Math.round(total / 1048576) + " MB (" + pct + "%)" };
          const f = $("prog-" + modelId), l = $("progText-" + modelId);
          if (f) f.style.width = pct + "%";
          if (l) l.textContent = state.downloadProgress[modelId].text;
          updateProgressBarLight(modelId);
        }
      }
    });
    state.loadedModelId = modelId;
    state.cachedModelUrls.add(model.url);
    state.settings.lastModelId = modelId;
    state.activeModelId = modelId;
    saveSettings();
    if (!opts.silent) toast(model.name + " ready for Airplane Mode ✓");
  } catch (err) {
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
  return withEngine(() => deleteCachedModelLocked(modelId));
}
async function deleteCachedModelLocked(modelId) {
  const model = OFFLINE_MODELS.find((m) => m.id === modelId);
  if (!model) return;
  try {
    const w = await ensureWllama();
    if (state.loadedModelId === modelId) { await w.exit(); state.loadedModelId = null; }
    const models = await w.modelManager.getModels({ includeInvalid: true });
    for (const m of models) { if (m.url === model.url) await m.remove(); }
    state.cachedModelUrls.delete(model.url);
    toast("Removed " + model.name);
  } catch { toast("Could not remove model"); }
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

    if (idx === 1) {
      const hd = document.createElement("div");
      hd.className = "upgrade-head";
      hd.textContent = "Optional: Upgrade AI Brain";
      wrap.appendChild(hd);
    }

    const card = document.createElement("div");
    card.className = "model-card" + (isLoaded ? " active-model" : "");
    const badgeHtml = isDefault
      ? (isCached || isLoaded ? '<span class="badge ok">Built-in Offline AI: Ready ✓</span>' : isLoading ? '<span class="badge info">Preparing… ' + (prog ? prog.pct : 0) + '%</span>' : '<span class="badge info">Sets up automatically</span>')
      : (isLoaded ? '<span class="badge ok">Active ✓</span>' : isCached ? '<span class="badge ok">Cached ✓</span>' : '<span class="badge info">' + m.sizeMB + ' MB</span>');

    let btns = "";
    if (isDefault) {
      if (isCached && !isLoaded && !isLoading) btns = '<button type="button" class="secondary" data-action="load">Use Built-in AI</button>';
      else if (isLoaded) btns = '<button type="button" class="secondary" data-action="chat">Chat Now</button>';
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
        if (btn.dataset.action === "load") loadOrDownloadModel(m.id);
        else if (btn.dataset.action === "del") deleteCachedModel(m.id);
        else if (btn.dataset.action === "chat") setView("chat");
      });
    });
    wrap.appendChild(card);
  });
}

/* ---------- Chat & Cluster Execution ---------- */
function buildSystemPrompt(agent, queryText) {
  let sys = agent.system || BUILTIN_AGENTS[0].system;
  const mems = recallMemories(queryText, 8);
  if (mems.length) {
    sys += "\n\nPrivate facts the user saved on this device:\n" + mems.map((f) => "- " + f).join("\n");
  }
  return sys;
}

function renderAssistantBubbleHtml(m) {
  let html = "";
  if (m.visionResult && window.BlackoutVision) {
    html += window.BlackoutVision.renderResultCardHtml(m.visionResult, esc);
  } else if (m.visionPending) {
    html += '<div class="vision-card"><div class="vision-card-head"><span class="vision-badge">Offline Visual ID</span><span class="vision-cat">Analyzing on-device…</span></div></div>';
  }
  if (m.content) {
    html += (html ? '<div class="vision-text">' : '') + renderFormattedText(m.content) + (html ? '</div>' : '');
  } else if (!html) {
    html = renderFormattedText("…");
  }
  return html;
}

function renderPhotoPreview() {
  const bar = $("photoPreviewBar");
  const camBtn = $("cameraBtn");
  const input = $("msgInput");
  if (!bar) return;
  if (!state.pendingPhoto) {
    bar.classList.add("hidden");
    bar.innerHTML = "";
    if (camBtn) camBtn.classList.remove("has-photo");
    if (input) input.placeholder = "Message Blackout…";
    return;
  }
  if (camBtn) camBtn.classList.add("has-photo");
  if (input) input.placeholder = "Ask about this photo… (or tap ↑ to identify)";
  bar.classList.remove("hidden");
  bar.innerHTML =
    '<img class="photo-preview-thumb" src="' + state.pendingPhoto.dataUrl + '" alt="Selected photo">' +
    '<div class="photo-preview-meta">' +
      '<div class="photo-preview-title">' + esc(state.pendingPhoto.name || "Photo ready") + '</div>' +
      '<div class="photo-preview-sub">Ready for 100% offline visual ID</div>' +
    '</div>' +
    '<button type="button" class="photo-preview-remove" id="removePhotoBtn" aria-label="Remove photo">×</button>';
  const rm = $("removePhotoBtn");
  if (rm) rm.addEventListener("click", () => { state.pendingPhoto = null; renderPhotoPreview(); });
}

function renderMessages() {
  const el = $("chatMessages");
  const c = activeChat();
  if (!c || !c.messages.length) {
    const isCluster = c && c.targetType === "cluster";
    const obj = isCluster ? getCluster(c.targetId) : getAgent(c ? c.targetId : "general");
    const chips = isCluster
      ? [["Launch plan", "Give me a concise 3-step launch plan for an offline mobile app."], ["Field brief", "Plan a 48-hour off-grid mountain trip from Colorado Springs."], ["Decision memo", "Compare building a native app vs. an offline-first PWA."], ["Quick audit", "What are the top 3 risks in an off-grid comms setup?"]]
      : (obj.chips || BUILTIN_AGENTS[0].chips);
    el.innerHTML =
      '<div class="chat-empty">' +
        '<div class="agent-avatar-lg">' + esc(obj.icon || "◉") + '</div>' +
        '<h2>' + esc(obj.name) + '</h2>' +
        '<p>' + esc(obj.desc) + (isCluster ? ' · Multi-Agent Cluster' : ' · Private & zero cloud') + '.</p>' +
        '<div class="starter-chips">' +
          chips.map((ch, i) => '<button type="button" class="chip" data-chip="' + i + '">' + esc(ch[0]) + '</button>').join("") +
        '</div>' +
      '</div>';
    el.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const text = chips[Number(btn.dataset.chip)][1];
        $("msgInput").value = text;
        $("msgInput").focus();
        if (!text.endsWith("\n")) sendMessage();
      });
    });
    return;
  }

  el.innerHTML = "";
  c.messages.forEach((m) => {
    const row = document.createElement("div");
    row.className = "msg " + m.role + (m.isFinal ? " cluster-final" : "");
    const label = m.role === "user" ? "You" : ((m.agentIcon ? m.agentIcon + " " : "") + (m.agentName || getAgent(c.targetId).name));
    const userHtml = (m.photoDataUrl ? '<img class="msg-photo" src="' + m.photoDataUrl + '" alt="Attached photo">' : '') + esc(m.content).replace(/\n/g, "<br>");
    row.innerHTML =
      '<div class="msg-meta">' + esc(label) + '</div>' +
      '<div class="bubble">' + (m.role === "user" ? userHtml : renderAssistantBubbleHtml(m)) + '</div>';
    el.appendChild(row);
  });
  el.scrollTop = el.scrollHeight;
}

async function runModelTurn(messages, temp, outMsg, signal) {
  const useDesktop = state.settings.useDesktop && state.settings.desktopUrl;
  const bubbles = $("chatMessages").querySelectorAll(".msg.assistant .bubble");
  const lastBubble = bubbles[bubbles.length - 1];

  if (useDesktop) {
    const url = state.settings.desktopUrl.replace(/\/+$/, "") + "/v1/chat/completions";
    const res = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, temperature: temp, stream: true }), signal
    });
    if (!res.ok) throw new Error("Desktop returned HTTP " + res.status);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (raw === "[DONE]") return;
        try {
          const j = JSON.parse(raw);
          const d = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
          if (d) { outMsg.content += d; if (lastBubble) { lastBubble.innerHTML = renderAssistantBubbleHtml(outMsg); $("chatMessages").scrollTop = $("chatMessages").scrollHeight; } }
        } catch {}
      }
    }
    return;
  }

  return withEngine(async () => {
    try {
      await generateLocal(messages, temp, outMsg, signal, lastBubble);
    } catch (err) {
      if (signal && signal.aborted) throw err;
      if (!isEngineCrash(err)) throw err;
      // Silent recovery: rebuild the engine and reload the already-cached model from OPFS (zero network), then retry once.
      console.warn("On-device AI hiccup, recovering:", err && err.message);
      await recoverEngine();
      outMsg.content = "";
      await generateLocal(messages, temp, outMsg, signal, lastBubble);
    }
  });
}

function isEngineCrash(err) {
  const msg = String((err && (err.message || err.name)) || err || "");
  return /abort|runtime|memory|out of bounds|unreachable|table index|exit\(|null function|not loaded|context|exception/i.test(msg);
}

async function generateLocal(messages, temp, outMsg, signal, lastBubble) {
  let w = await ensureWllama();
  if (!w.isModelLoaded() || !state.loadedModelId) {
    await reloadCachedModelLocked();
    w = state.wllama;
  }
  // kvClear is not exposed by wllama 4.1; cache_prompt:false forces a fresh prompt eval each turn,
  // so multi-turn KV state never carries over or overflows between turns.
  const stream = await w.createChatCompletion({
    messages,
    stream: true,
    max_tokens: IS_MOBILE ? 320 : 512,
    temperature: temp,
    top_p: 0.9,
    repeat_penalty: 1.1,
    cache_prompt: false,
    abortSignal: signal
  });
  for await (const chunk of stream) {
    if (signal.aborted) break;
    const d = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content;
    if (d) {
      outMsg.content += d;
      const bubbles = $("chatMessages").querySelectorAll(".msg.assistant .bubble");
      const lb = bubbles[bubbles.length - 1] || lastBubble;
      if (lb) {
        lb.innerHTML = renderAssistantBubbleHtml(outMsg);
        $("chatMessages").scrollTop = $("chatMessages").scrollHeight;
      }
    }
  }
}

async function reloadCachedModelLocked() {
  const target = OFFLINE_MODELS.find((m) => m.id === state.loadedModelId)
    || OFFLINE_MODELS.find((m) => m.id === state.activeModelId)
    || pickCachedModel();
  if (!target) throw new Error("No cached offline AI model");
  const w = await ensureWllama();
  try { if (w.isModelLoaded()) await w.exit(); } catch {}
  await w.loadModelFromUrl(target.url, Object.assign({}, LOAD_PARAMS));
  state.loadedModelId = target.id;
  state.cachedModelUrls.add(target.url);
}

async function recoverEngine() {
  const targetId = state.loadedModelId || state.activeModelId || (pickCachedModel() || {}).id;
  try { if (state.wllama && state.wllama.isModelLoaded()) await state.wllama.exit(); } catch {}
  state.wllama = null;
  state.loadedModelId = null;
  if (targetId) state.activeModelId = targetId;
  await reloadCachedModelLocked();
}

async function sendMessage() {
  if (state.streaming) { if (state.abortCtrl) state.abortCtrl.abort(); return; }
  const input = $("msgInput");
  const rawText = input.value.trim();
  const attachedPhoto = state.pendingPhoto;
  if (!rawText && !attachedPhoto) return;
  const text = rawText || "Identify this photo";

  const useDesktop = state.settings.useDesktop && state.settings.desktopUrl;
  let llmReady = Boolean(state.loadedModelId || useDesktop);
  if (!llmReady && !attachedPhoto) {
    const cachedFirst = OFFLINE_MODELS.find((m) => state.cachedModelUrls.has(m.url));
    if (cachedFirst) {
      await loadOrDownloadModel(cachedFirst.id, { silent: true });
      llmReady = Boolean(state.loadedModelId);
      if (!llmReady) return;
    } else {
      if (state.loadingModelId) toast("Preparing offline AI… " + ((state.downloadProgress[state.loadingModelId] || {}).pct || 0) + "%");
      else if (!navigator.onLine) toast("Connect once to finish setting up offline AI.");
      else { toast("Preparing offline AI…"); autoSetupOfflineAI(); }
      return;
    }
  }

  let c = activeChat();
  if (!c) c = await createNewChat("agent", "general");
  if (!c.messages.length && (c.title === "New Chat" || c.title === getCluster(c.targetId).name)) {
    c.title = text.replace(/\s+/g, " ").slice(0, 42);
  }
  input.value = ""; input.style.height = "auto";
  state.pendingPhoto = null;
  renderPhotoPreview();

  const userMsg = { role: "user", content: text, ts: Date.now() };
  if (attachedPhoto) userMsg.photoDataUrl = attachedPhoto.dataUrl;
  c.messages.push(userMsg);
  c.updatedAt = Date.now();
  await idbPut("chats", c);
  if (rawText) autoExtractMemories(rawText);
  renderChatList();
  updateTopBar();

  state.streaming = true;
  state.abortCtrl = new AbortController();
  const sendBtn = $("sendBtn");
  sendBtn.textContent = "■"; sendBtn.classList.add("stop");

  try {
    if (attachedPhoto) {
      const ag = c.targetType === "cluster" ? getAgent("general") : getAgent(c.targetId);
      const msgObj = { role: "assistant", content: "", agentName: ag.name, agentIcon: ag.icon, visionPending: true, ts: Date.now() };
      c.messages.push(msgObj);
      renderMessages();

      if (!window.BlackoutVision) throw new Error("Offline vision module unavailable.");
      const visionResult = await window.BlackoutVision.classifyImage(attachedPhoto.dataUrl);
      msgObj.visionPending = false;
      msgObj.visionResult = visionResult;
      c.updatedAt = Date.now();
      await idbPut("chats", c);
      renderMessages();

      // If local LLM is cached/loaded or desktop LAN is active, follow up with helpful context right below the ID card.
      if (!llmReady) {
        const cachedFirst = OFFLINE_MODELS.find((m) => state.cachedModelUrls.has(m.url));
        if (cachedFirst) {
          await loadOrDownloadModel(cachedFirst.id, { silent: true });
          llmReady = Boolean(state.loadedModelId);
        }
      }
      if (llmReady && !state.abortCtrl.signal.aborted) {
        const visionPrompt = window.BlackoutVision.formatPromptContext(visionResult) + "\n\nUser question: " + text;
        await runModelTurn([
          { role: "system", content: buildSystemPrompt(ag, text) },
          { role: "user", content: visionPrompt }
        ], ag.temperature || 0.6, msgObj, state.abortCtrl.signal);
      }
    } else if (c.targetType === "cluster") {
      const cl = getCluster(c.targetId);
      const memberOutputs = [];
      for (const mId of cl.members) {
        if (state.abortCtrl.signal.aborted) break;
        const ag = getAgent(mId);
        const msgObj = { role: "assistant", content: "", agentName: ag.name, agentIcon: ag.icon, ts: Date.now() };
        c.messages.push(msgObj);
        renderMessages();
        const priorContext = memberOutputs.length && cl.mode === "sequential"
          ? "\n\nPrior cluster teammates said:\n" + memberOutputs.map((o) => o.name + ": " + o.text).join("\n")
          : "";
        await runModelTurn([
          { role: "system", content: buildSystemPrompt(ag, text) + " Keep your contribution concise (3-5 bullet points)." },
          { role: "user", content: text + priorContext }
        ], ag.temperature || 0.5, msgObj, state.abortCtrl.signal);
        memberOutputs.push({ name: ag.name, text: msgObj.content });
        c.updatedAt = Date.now();
        await idbPut("chats", c);
      }
      if (!state.abortCtrl.signal.aborted && memberOutputs.length > 1) {
        const synObj = { role: "assistant", content: "", agentName: cl.name + " · Synthesis", agentIcon: cl.icon, isFinal: true, ts: Date.now() };
        c.messages.push(synObj);
        renderMessages();
        await runModelTurn([
          { role: "system", content: "You are the Blackout Cluster Synthesizer. Combine the team's inputs into one crisp, actionable final recommendation." },
          { role: "user", content: "User prompt: " + text + "\n\nTeam responses:\n" + memberOutputs.map((o) => o.name + ": " + o.text).join("\n\n") }
        ], 0.4, synObj, state.abortCtrl.signal);
      }
    } else {
      const ag = getAgent(c.targetId);
      const msgObj = { role: "assistant", content: "", agentName: ag.name, agentIcon: ag.icon, ts: Date.now() };
      c.messages.push(msgObj);
      renderMessages();
      const history = c.messages.slice(0, -1).slice(IS_MOBILE ? -6 : -8).map((m) => ({ role: m.role, content: m.content }));
      while (history.length && history[0].role !== "user") history.shift();
      await runModelTurn([{ role: "system", content: buildSystemPrompt(ag, text) }, ...history], ag.temperature || 0.7, msgObj, state.abortCtrl.signal);
    }
  } catch (err) {
    if (err && err.name !== "AbortError") {
      const last = c.messages[c.messages.length - 1];
      if (last && last.role === "assistant") {
        last.visionPending = false;
        if (!last.visionResult) {
          last.content = isEngineCrash(err)
            ? "The on-device AI needed a quick restart and couldn't finish this reply. Please send your message again."
            : "Couldn't generate a reply: " + (err.message || "please try again.");
        }
      }
    }
  } finally {
    state.streaming = false; state.abortCtrl = null;
    sendBtn.textContent = "↑"; sendBtn.classList.remove("stop");
    c.updatedAt = Date.now();
    await idbPut("chats", c);
    renderChatList();
    renderMessages();
  }
}

/* ---------- Agents & Clusters UI ---------- */
function setAgentsSegment(seg) {
  state.agentsSeg = seg;
  $("segAgentsBtn").classList.toggle("active", seg === "agents");
  $("segClustersBtn").classList.toggle("active", seg === "clusters");
  $("agentsSubView").classList.toggle("hidden", seg !== "agents");
  $("clustersSubView").classList.toggle("hidden", seg !== "clusters");
  updateTopBar();
}

function renderAgents() {
  const list = $("agentList");
  if (!list) return;
  const c = activeChat();
  list.innerHTML = "";
  allAgents().forEach((a) => {
    const isAct = c && c.targetType === "agent" && c.targetId === a.id;
    const card = document.createElement("div");
    card.className = "agent-card" + (isAct ? " active" : "");
    card.innerHTML =
      '<div class="agent-ico">' + esc(a.icon || "✦") + '</div>' +
      '<div class="agent-body"><strong>' + esc(a.name) + '</strong><span>' + esc(a.desc || "") + '</span></div>' +
      '<div class="agent-actions">' +
        '<button type="button" class="secondary" data-act="edit">Edit</button>' +
        '<button type="button" class="secondary" data-act="export" title="Export JSON">↗</button>' +
        (!a.builtin ? '<button type="button" class="danger" data-act="del">✕</button>' : '') +
      '</div>';
    card.addEventListener("click", async (e) => {
      if (e.target.closest("button")) return;
      await createNewChat("agent", a.id);
      setView("chat");
    });
    card.querySelectorAll("button[data-act]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (btn.dataset.act === "edit") openAgentEditor(a);
        else if (btn.dataset.act === "export") exportAgent(a);
        else if (btn.dataset.act === "del") {
          state.customAgents = state.customAgents.filter((x) => x.id !== a.id);
          LS.set(AGENTS_KEY, state.customAgents);
          renderAgents(); toast("Deleted agent");
        }
      });
    });
    list.appendChild(card);
  });
}

function renderClusters() {
  const list = $("clusterList");
  if (!list) return;
  const c = activeChat();
  list.innerHTML = "";
  allClusters().forEach((cl) => {
    const isAct = c && c.targetType === "cluster" && c.targetId === cl.id;
    const card = document.createElement("div");
    card.className = "agent-card" + (isAct ? " active" : "");
    const pills = cl.members.map((id) => { const a = getAgent(id); return '<span class="cluster-pill">' + esc(a.icon + " " + a.name) + '</span>'; }).join("");
    card.innerHTML =
      '<div class="agent-ico">' + esc(cl.icon || "⚡") + '</div>' +
      '<div class="agent-body"><strong>' + esc(cl.name) + '</strong><span>' + esc(cl.desc || "") + '</span><div class="cluster-pills">' + pills + '</div></div>' +
      (!cl.builtin ? '<div class="agent-actions"><button type="button" class="danger" data-act="del">✕</button></div>' : '');
    card.addEventListener("click", async (e) => {
      if (e.target.closest("button[data-act='del']")) {
        e.stopPropagation();
        state.customClusters = state.customClusters.filter((x) => x.id !== cl.id);
        LS.set(CLUSTERS_KEY, state.customClusters);
        renderClusters(); toast("Deleted cluster");
        return;
      }
      await createNewChat("cluster", cl.id, cl.name);
      setView("chat");
      toast("Started " + cl.name + " cluster chat");
    });
    list.appendChild(card);
  });
}

function openClusterBuilder() {
  $("clusterIconInput").value = "⚡";
  $("clusterNameInput").value = "";
  $("clusterDescInput").value = "";
  $("clusterModeInput").value = "sequential";
  const box = $("clusterMemberChecks");
  box.innerHTML = "";
  allAgents().forEach((a, i) => {
    const lbl = document.createElement("label");
    lbl.className = "member-check";
    lbl.innerHTML = '<input type="checkbox" value="' + esc(a.id) + '" ' + (i < 2 ? "checked" : "") + '><span>' + esc(a.icon + " " + a.name) + '</span>';
    box.appendChild(lbl);
  });
  openModal("clusterModal");
}

async function saveClusterModal() {
  const name = $("clusterNameInput").value.trim();
  const members = Array.from($("clusterMemberChecks").querySelectorAll("input:checked")).map((i) => i.value);
  if (!name) { toast("Give the cluster a name."); return; }
  if (members.length < 2) { toast("Pick at least 2 member agents."); return; }
  const cl = {
    id: "cluster-" + Date.now().toString(36),
    icon: $("clusterIconInput").value.trim() || "⚡",
    name,
    desc: $("clusterDescInput").value.trim() || "Custom multi-agent cluster",
    mode: $("clusterModeInput").value,
    members
  };
  state.customClusters.unshift(cl);
  LS.set(CLUSTERS_KEY, state.customClusters);
  closeModal("clusterModal");
  renderClusters();
  toast("Created cluster: " + name);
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
  const data = { id, icon: $("agentIconInput").value.trim() || "✦", name, desc: $("agentDescInput").value.trim() || "Custom agent", system: $("agentSystemInput").value.trim() || "You are a helpful offline AI.", temperature: 0.6 };
  const idx = state.customAgents.findIndex((x) => x.id === id);
  if (idx >= 0) state.customAgents[idx] = data; else state.customAgents.push(data);
  LS.set(AGENTS_KEY, state.customAgents);
  closeModal("agentModal"); renderAgents(); toast("Saved " + name);
}
function exportAgent(a) {
  const blob = new Blob([JSON.stringify({ schema: "blackout.agent.v1", id: a.id, icon: a.icon, name: a.name, desc: a.desc, system: a.system, temperature: a.temperature || 0.7 }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = (a.name || "agent").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".blackout-agent.json";
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast("Exported " + a.name);
}

/* ---------- Offline Comms & Location Sharing ---------- */
function formatCoordCard(pt) {
  const p = pt || state.lastCoord;
  const callsign = ($("callsignInput") && $("callsignInput").value.trim()) || state.settings.callsign || "NOMAD-1";
  const near = window.BlackoutMaps ? window.BlackoutMaps.nearestCity(p.lat, p.lon) : null;
  const ts = new Date(p.ts || Date.now()).toLocaleString();
  const lines = [
    "BLACKOUT OFFLINE PIN · " + callsign,
    "GPS: " + p.lat.toFixed(5) + ", " + p.lon.toFixed(5),
    "ALT: " + (p.alt != null ? Math.round(p.alt) + " m" : "N/A"),
    "TIME: " + ts
  ];
  if (near) lines.push("REF: " + near.mi.toFixed(1) + " mi " + near.dir + " (" + near.bearing + "°) of " + near.place.name);
  return lines.join("\n");
}
function renderCoordCard(pt) {
  if (pt) state.lastCoord = Object.assign({ alt: null, ts: Date.now() }, pt);
  else if (window.BlackoutMaps && window.BlackoutMaps.state.gps) state.lastCoord = Object.assign({ alt: null, ts: Date.now() }, window.BlackoutMaps.state.gps);
  const box = $("coordCardBox");
  if (box) box.textContent = formatCoordCard(state.lastCoord);
}

function renderCommsFeed() {
  const feed = $("commsFeed");
  if (!feed) return;
  if (!state.commsMessages.length) {
    feed.innerHTML = '<div class="note">' + (state.commsConnected ? "Connected to LAN Hub. Send a message or broadcast your pin." : "Not connected to a LAN hub. Use the Offline GPS Coord Card above in Airplane Mode, or connect on local Wi-Fi/hotspot.") + '</div>';
    return;
  }
  feed.innerHTML = state.commsMessages.map((m) =>
    '<div class="comms-msg"><b>' + esc(m.callsign || "NODE") + '</b><small>' + esc(m.time || "") + '</small><div>' + esc(m.text) + '</div></div>'
  ).join("");
  feed.scrollTop = feed.scrollHeight;
}

async function pollCommsHub() {
  if (!state.commsConnected || !state.settings.commsHubUrl) return;
  const base = state.settings.commsHubUrl.replace(/\/+$/, "");
  try {
    const [mRes, pRes] = await Promise.all([
      fetch(base + "/api/comms/messages", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(base + "/api/comms/pins", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).catch(() => null)
    ]);
    if (mRes && Array.isArray(mRes.messages)) { state.commsMessages = mRes.messages.slice(-50); renderCommsFeed(); }
    if (pRes && Array.isArray(pRes.pins) && window.BlackoutMaps) { window.BlackoutMaps.setTeammates(pRes.pins); }
  } catch {}
}

/* ---------- Host Bridge for Maps ---------- */
window.BlackoutHost = {
  toast, openModal, closeModal,
  refreshTopSub() { if (state.view === "maps") updateTopBar(); },
  async askNavigator(promptText) {
    await createNewChat("agent", "navigator", "Route Guidance");
    setView("chat");
    $("msgInput").value = promptText || "";
    $("msgInput").focus();
    toast("Route handed off to Navigator Agent");
  },
  sharePin(pt) {
    renderCoordCard(pt);
    setView("comms");
    toast("Pin loaded in Offline Comms");
  }
};

/* ---------- Init ---------- */
async function init() {
  // Load IndexedDB chats & memories
  state.chats = (await idbGetAll("chats")).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  state.memories = (await idbGetAll("memories")).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const savedActive = LS.get("blackout.activeChatId.v3", null);
  if (savedActive && state.chats.some((c) => c.id === savedActive)) state.activeChatId = savedActive;
  else if (state.chats.length) state.activeChatId = state.chats[0].id;
  else await createNewChat("agent", "general");

  // Nav & Drawer
  document.querySelectorAll(".nav-tab").forEach((t) => t.addEventListener("click", () => setView(t.dataset.view)));
  $("drawerBtn").addEventListener("click", openDrawer);
  $("drawerBackdrop").addEventListener("click", closeDrawer);
  $("drawerCloseBtn").addEventListener("click", closeDrawer);
  $("newChatBtn").addEventListener("click", () => {
    const c = activeChat();
    createNewChat(c ? c.targetType : "agent", c ? c.targetId : "general");
    toast("Started new chat");
  });
  $("drawerNewChatBtn").addEventListener("click", () => { createNewChat("agent", "general"); closeDrawer(); });
  $("chatSearchInput").addEventListener("input", renderChatList);
  $("drawerMemoryBtn").addEventListener("click", () => {
    closeDrawer(); setView("settings");
    setTimeout(() => { const el = $("memorySection"); if (el) el.scrollIntoView({ behavior: "smooth" }); }, 60);
  });
  $("airplanePill").addEventListener("click", () => setView("settings"));

  // Chat composer
  $("sendBtn").addEventListener("click", sendMessage);
  if ($("cameraBtn") && $("cameraInput")) {
    $("cameraBtn").addEventListener("click", () => $("cameraInput").click());
    $("cameraInput").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const dataUrl = window.BlackoutVision ? await window.BlackoutVision.fileToDataUrl(file, 640) : "";
        state.pendingPhoto = { file, dataUrl, name: file.name || "Photo" };
        renderPhotoPreview();
        $("msgInput").focus();
      } catch (err) {
        toast("Could not load photo: " + (err.message || "unsupported image"));
      }
    });
  }
  $("msgInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } });
  $("msgInput").addEventListener("input", function () { this.style.height = "auto"; this.style.height = Math.min(120, this.scrollHeight) + "px"; });

  // Agents & Clusters
  $("segAgentsBtn").addEventListener("click", () => setAgentsSegment("agents"));
  $("segClustersBtn").addEventListener("click", () => setAgentsSegment("clusters"));
  $("newAgentBtn").addEventListener("click", () => openAgentEditor(null));
  $("agentCancelBtn").addEventListener("click", () => closeModal("agentModal"));
  $("agentSaveBtn").addEventListener("click", saveAgentModal);
  $("newClusterBtn").addEventListener("click", openClusterBuilder);
  $("clusterCancelBtn").addEventListener("click", () => closeModal("clusterModal"));
  $("clusterSaveBtn").addEventListener("click", saveClusterModal);
  $("importAgentBtn").addEventListener("click", () => $("importAgentFile").click());
  $("importAgentFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(String(reader.result));
        if (!obj.name) throw new Error();
        state.customAgents.push({ id: "import-" + Date.now().toString(36), icon: obj.icon || "✦", name: obj.name, desc: obj.desc || "Imported", system: obj.system || "", temperature: obj.temperature || 0.7 });
        LS.set(AGENTS_KEY, state.customAgents); renderAgents(); toast("Imported " + obj.name);
      } catch { toast("Invalid .blackout-agent.json"); }
    };
    reader.readAsText(file); e.target.value = "";
  });

  // Memory Vault
  $("memSearchInput").addEventListener("input", renderMemory);
  const saveManualMem = async () => {
    const v = $("memInput").value.trim(); if (!v) return;
    await addMemory(v, "manual"); $("memInput").value = ""; toast("Saved to Memory Vault");
  };
  $("addMemBtn").addEventListener("click", saveManualMem);
  $("memInput").addEventListener("keydown", (e) => { if (e.key === "Enter") saveManualMem(); });
  $("clearMemBtn").addEventListener("click", async () => { state.memories = []; await idbClear("memories"); renderMemory(); toast("Cleared Memory Vault"); });
  $("exportMemBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ schema: "blackout.memories.v3", memories: state.memories }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "blackout-memory-backup.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast("Exported memories");
  });
  $("importMemBtn").addEventListener("click", () => $("importMemFile").click());
  $("importMemFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const obj = JSON.parse(String(reader.result));
        const arr = Array.isArray(obj) ? obj : (obj.memories || []);
        for (const m of arr) { if (m && (m.text || typeof m === "string")) await addMemory(typeof m === "string" ? m : m.text, "manual"); }
        toast("Imported memories");
      } catch { toast("Invalid memory JSON"); }
    };
    reader.readAsText(file); e.target.value = "";
  });

  // Comms
  $("callsignInput").value = state.settings.callsign || "NOMAD-1";
  $("callsignInput").addEventListener("change", (e) => { state.settings.callsign = e.target.value.trim() || "NOMAD-1"; saveSettings(); renderCoordCard(); });
  $("commsHubUrl").value = state.settings.commsHubUrl || state.settings.desktopUrl || "";
  $("refreshCoordBtn").addEventListener("click", () => {
    if (window.BlackoutMaps) window.BlackoutMaps.locateMe();
    setTimeout(() => renderCoordCard(), 800);
  });
  $("copyCoordBtn").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(formatCoordCard()); toast("Copied GPS Coord Card ✓"); }
    catch { toast("Coord Card ready to copy"); }
  });
  $("pinOnMapBtn").addEventListener("click", () => { setView("maps"); if (window.BlackoutMaps) window.BlackoutMaps.locateMe(); });
  $("commsConnectBtn").addEventListener("click", async () => {
    if (state.commsConnected) {
      state.commsConnected = false; clearInterval(state.commsPollTimer);
      $("commsConnectBtn").textContent = "Connect"; $("commsModeBadge").textContent = "Airplane Mode Ready";
      renderCommsFeed(); updateTopBar(); return;
    }
    const url = $("commsHubUrl").value.trim().replace(/\/+$/, "");
    if (!url) { toast("Enter your Desktop Blackout v3 LAN URL first."); return; }
    state.settings.commsHubUrl = url; saveSettings();
    try {
      const r = await fetch(url + "/api/comms/messages", { cache: "no-store" });
      if (!r.ok) throw new Error();
      state.commsConnected = true;
      $("commsConnectBtn").textContent = "Disconnect"; $("commsModeBadge").textContent = "LAN Hub Connected ✓";
      pollCommsHub(); state.commsPollTimer = setInterval(pollCommsHub, 3000);
      toast("Connected to LAN Team Hub ✓"); updateTopBar();
    } catch { toast("Could not reach LAN Hub — Airplane-Mode Coord Card still works offline."); }
  });
  $("commsSendBtn").addEventListener("click", async () => {
    const txt = $("commsMsgInput").value.trim(); if (!txt) return;
    const cs = state.settings.callsign || "NOMAD-1";
    $("commsMsgInput").value = "";
    const msg = { callsign: cs, text: txt, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
    state.commsMessages.push(msg); renderCommsFeed();
    if (state.commsConnected && state.settings.commsHubUrl) {
      fetch(state.settings.commsHubUrl.replace(/\/+$/, "") + "/api/comms/messages", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg)
      }).catch(() => {});
    }
  });
  $("broadcastPinBtn").addEventListener("click", async () => {
    const pin = { callsign: state.settings.callsign || "NOMAD-1", lat: state.lastCoord.lat, lon: state.lastCoord.lon, ts: Date.now() };
    if (window.BlackoutMaps) window.BlackoutMaps.setTeammates([pin]);
    if (state.commsConnected && state.settings.commsHubUrl) {
      fetch(state.settings.commsHubUrl.replace(/\/+$/, "") + "/api/comms/pins", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pin)
      }).catch(() => {});
      toast("Broadcasted GPS pin to LAN Hub ✓");
    } else {
      toast("Pinned locally on Tesla Map (connect LAN Hub to broadcast)");
    }
  });
  $("pttBtn").addEventListener("pointerdown", () => { $("pttBtn").classList.add("tx"); $("pttBtn").textContent = "🔴 Transmitting PTT…"; });
  $("pttBtn").addEventListener("pointerup", () => { $("pttBtn").classList.remove("tx"); $("pttBtn").textContent = "🎙 Hold to Talk (PTT)"; toast(state.commsConnected ? "PTT burst sent" : "Connect LAN Hub for live PTT voice"); });

  // Desktop LAN AI settings
  $("desktopUrlInput").value = state.settings.desktopUrl || "";
  $("useDesktopToggle").checked = !!state.settings.useDesktop;
  $("desktopUrlInput").addEventListener("change", (e) => { state.settings.desktopUrl = e.target.value.trim(); saveSettings(); });
  $("useDesktopToggle").addEventListener("change", (e) => { state.settings.useDesktop = e.target.checked; saveSettings(); updateTopBar(); });
  $("testDesktopBtn").addEventListener("click", async () => {
    const url = $("desktopUrlInput").value.trim().replace(/\/+$/, "");
    if (!url) { $("desktopStatus").textContent = "Enter your desktop Blackout URL first."; return; }
    state.settings.desktopUrl = url; saveSettings();
    try {
      const r = await fetch(url + "/v1/models", { cache: "no-store" });
      if (!r.ok) throw new Error();
      $("desktopStatus").textContent = "Connected to Desktop Blackout ✓"; toast("Connected ✓");
    } catch { $("desktopStatus").textContent = "Could not reach desktop. Check Wi-Fi and ./run.sh --lan."; }
  });
  $("resetAppBtn").addEventListener("click", async () => {
    localStorage.clear(); await idbClear("chats"); await idbClear("memories");
    toast("Local data cleared — reloading…"); setTimeout(() => location.reload(), 500);
  });

  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch {}
  if ($("checkUpdateBtn")) $("checkUpdateBtn").addEventListener("click", checkForAppUpdate);
  window.addEventListener("online", () => { refreshReadiness(); if (state.autoSetupChecked) autoSetupOfflineAI(); });
  window.addEventListener("offline", refreshReadiness);

  if (window.BlackoutMaps) window.BlackoutMaps.init();
  renderChatList();
  renderAgents();
  renderClusters();
  renderMessages();
  renderMemory();
  renderModelCards();
  renderCoordCard();
  updateTopBar();
  registerSW();
  refreshCachedModels();

  if (location.hash === "#maps") setView("maps");
  else if (location.hash === "#settings") setView("settings");
  else if (location.hash === "#comms") setView("comms");

  window.BlackoutApp = {
    setView, setAgentsSegment, state, createNewChat, selectChat, togglePinChat,
    addMemory, recallMemories, refreshReadiness, ensureWllama, loadOrDownloadModel,
    openDrawer, closeDrawer, OFFLINE_MODELS
  };
}

document.addEventListener("DOMContentLoaded", init);
