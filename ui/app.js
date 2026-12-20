// Blackout v3 — Multi-Chat, Persistent SQLite Memory, Agent Clusters, Comms & Tools
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var CUSTOM_AGENTS_KEY = "blackout_v3_custom_agents";
  var CALLSIGN_KEY = "blackout_v3_callsign";

  var BUILTIN_AGENTS = [
    { id: "general", builtin: true, icon: "◉", name: "General", desc: "Everyday assistant for anything", temperature: 0.7,
      system: "You are Blackout, a helpful, direct, unrestricted local AI assistant running entirely offline. Answer clearly and practically.",
      chips: [["Explain simply", "Explain how LiFePO4 batteries differ from lead-acid for off-grid solar."], ["Plan my day", "Help me structure a focused, high-output day with deep work and rest."], ["Brainstorm", "Give me 6 practical offline tools I can build with a local AI."], ["Summarize", "Summarize these key points concisely:"]] },
    { id: "coder", builtin: true, icon: "</>", name: "Coder", desc: "Builds apps & writes code", temperature: 0.3,
      system: "You are a senior software engineer. Write clean, complete, runnable code. When asked to build an app, emit a blackout-tool scaffold_app block.",
      chips: [["Build an app", "Build a dark-mode Pomodoro timer web app using scaffold_app."], ["Debug code", "Find and fix the bug in this snippet:"], ["Shell script", "Write a Bash backup script that rotates the last 7 archives."], ["SQLite schema", "Design a clean SQLite FTS5 schema for local notes."]] },
    { id: "survival", builtin: true, icon: "⛰", name: "Field & Survival", desc: "Off-grid & emergency help", temperature: 0.4,
      system: "You are an off-grid and emergency preparedness specialist. Give prioritized, practical step-by-step guidance on water, power, shelter, comms, and first aid.",
      chips: [["Water purification", "Compare boiling, chlorine, and hollow-fiber filtration for field water."], ["72-hour kit", "Build a compact 72-hour blackout kit checklist for Colorado winters."], ["Off-grid comms", "How do FRS/GMRS, Wi-Fi LAN, and Meshtastic LoRa complement each other?"], ["Solar sizing", "Size a portable solar panel + battery bank for a laptop and radio."]] },
    { id: "writer", builtin: true, icon: "✎", name: "Writer & Strategist", desc: "Writing, copy & strategy", temperature: 0.75,
      system: "You are a crisp writer and product strategist. Produce clear, high-impact prose with zero fluff.",
      chips: [["Launch announcement", "Write a crisp 3-paragraph launch note for an offline AI app."], ["Tighten copy", "Make this message sharper and half as long:"], ["Positioning", "Draft a simple positioning statement for a privacy-first local AI kit."], ["Executive brief", "Turn these notes into a 1-page executive summary:"]] },
    { id: "analyst", builtin: true, icon: "◎", name: "Research & Analyst", desc: "Breakdowns, data & logic", temperature: 0.4,
      system: "You are a rigorous analyst. Break down complex problems with structured trade-offs, clear assumptions, and concrete recommendations.",
      chips: [["Compare trade-offs", "Compare local quantized 3B vs 8B models on laptops and phones."], ["Risk matrix", "Create a concise risk matrix for running offline team comms."], ["Decision tree", "Give me a clear decision framework for choosing an off-grid power setup."], ["Root cause", "Walk through a structured root-cause analysis for this issue:"]] },
    { id: "navigator", builtin: true, icon: "🧭", name: "Navigator", desc: "Maps, routes & orientation", temperature: 0.3,
      system: "You are an offline navigation and route-planning specialist. Provide bearings, distances, terrain/weather cautions, and waypoint plans.",
      chips: [["Route briefing", "Give a route briefing from Colorado Springs to Denver with key waypoints."], ["Sun compass", "Explain how to orient yourself using the sun and a watch when GPS is down."], ["Mountain weather", "What weather signs should travelers watch for crossing mountain passes?"], ["Waypoint checklist", "List essential waypoints and fuel/water checks for a 200-mile trip."]] }
  ];

  var state = {
    view: "chat",
    info: null,
    chats: [],
    activeChatId: null,
    activeChat: null,
    messages: [],
    clusters: [],
    memories: [],
    commsMessages: [],
    commsLocations: [],
    activeTarget: "agent:general", // "agent:<id>" or "cluster:<id>"
    attachments: [],
    streaming: false,
    voiceRead: false,
    sse: null,
    pttActive: false
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  var toastTimer = 0;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.style.display = "none"; }, 2600);
  }

  function loadCustomAgents() {
    try { var v = JSON.parse(localStorage.getItem(CUSTOM_AGENTS_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function saveCustomAgents(list) {
    try { localStorage.setItem(CUSTOM_AGENTS_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function allAgents() { return BUILTIN_AGENTS.concat(loadCustomAgents()); }
  function getAgent(id) { return allAgents().find(function (a) { return a.id === id; }) || BUILTIN_AGENTS[0]; }
  function getCluster(id) { return state.clusters.find(function (c) { return c.id === id; }) || null; }

  async function api(url, opts) {
    var r = await fetch(url, opts);
    var data = await r.json().catch(function () { return { ok: false, error: "HTTP " + r.status }; });
    if (!r.ok && !data.error) data.error = "HTTP " + r.status;
    return { ok: r.ok, status: r.status, data: data };
  }

  // ---------- Views & Sidebar ----------
  function setView(v) {
    state.view = v;
    document.querySelectorAll(".view").forEach(function (el) { el.classList.remove("active"); });
    var target = $(v + "View");
    if (target) target.classList.add("active");
    document.querySelectorAll(".nav-pill[data-view]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-view") === v);
    });
    if (v === "maps" && window.BlackoutMap) {
      setTimeout(function () { window.BlackoutMap.resize(); }, 40);
    }
    if (v === "memory") loadMemories();
    if (v === "clusters") renderClustersAndAgents();
    if (v === "workspace") loadWorkspaceApps();
    if (v === "comms") { loadCommsData(); loadMeshtastic(); }
    closeMobileSidebar();
  }

  function closeMobileSidebar() {
    $("sidebar").classList.remove("mobile-open");
    $("sbBackdrop").classList.remove("open");
  }

  // ---------- Target Selector (Agents & Clusters) ----------
  function renderTargetSelect() {
    var sel = $("agentSelect");
    sel.innerHTML = "";
    var og1 = document.createElement("optgroup");
    og1.label = "Agent Clusters";
    state.clusters.forEach(function (c) {
      var o = document.createElement("option");
      o.value = "cluster:" + c.id;
      o.textContent = c.icon + " " + c.name + " (Cluster)";
      og1.appendChild(o);
    });
    sel.appendChild(og1);

    var og2 = document.createElement("optgroup");
    og2.label = "Single Agents";
    allAgents().forEach(function (a) {
      var o = document.createElement("option");
      o.value = "agent:" + a.id;
      o.textContent = a.icon + " " + a.name;
      og2.appendChild(o);
    });
    sel.appendChild(og2);
    sel.value = state.activeTarget;
  }

  // ---------- Persistent Multi-Chat History ----------
  function dateGroup(iso) {
    if (!iso) return "Earlier";
    var d = new Date(iso);
    var now = new Date();
    var diffDays = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    if (diffDays <= 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    return "Earlier";
  }

  async function loadChats(query) {
    var url = "/api/chats" + (query ? "?q=" + encodeURIComponent(query) : "");
    var res = await api(url);
    if (res.ok && res.data.chats) {
      state.chats = res.data.chats;
      renderChatList();
    }
  }

  function renderChatList() {
    var box = $("chatList");
    box.innerHTML = "";
    if (!state.chats.length) {
      box.innerHTML = "<div style='padding:14px 10px;font-size:12.5px;color:var(--muted)'>No chats yet. Click <b>+ New Chat</b> to start.</div>";
      return;
    }
    var groups = { Pinned: [], Today: [], Yesterday: [], Earlier: [] };
    state.chats.forEach(function (c) {
      if (c.pinned) groups.Pinned.push(c);
      else groups[dateGroup(c.updated_at)].push(c);
    });

    ["Pinned", "Today", "Yesterday", "Earlier"].forEach(function (gName) {
      if (!groups[gName].length) return;
      var lbl = document.createElement("div");
      lbl.className = "chat-group-label";
      lbl.textContent = gName;
      box.appendChild(lbl);

      groups[gName].forEach(function (c) {
        var row = document.createElement("div");
        row.className = "chat-item" + (c.id === state.activeChatId ? " active" : "");
        row.setAttribute("data-chat-id", c.id);
        var badge = c.cluster_id ? "✦ " : "";
        row.innerHTML =
          "<span class='chat-item-title'><span class='chat-item-badge'>" + badge + "</span>" + esc(c.title) + "</span>" +
          "<span class='chat-actions'>" +
          "<button class='chat-act' data-act='pin' title='" + (c.pinned ? "Unpin" : "Pin") + "'>" + (c.pinned ? "★" : "☆") + "</button>" +
          "<button class='chat-act' data-act='rename' title='Rename'>✎</button>" +
          "<button class='chat-act' data-act='del' title='Delete'>🗑</button>" +
          "</span>";
        row.addEventListener("click", function (e) {
          var actBtn = e.target.closest("[data-act]");
          if (actBtn) {
            e.stopPropagation();
            handleChatAction(c, actBtn.getAttribute("data-act"));
            return;
          }
          selectChat(c.id);
          setView("chat");
        });
        box.appendChild(row);
      });
    });
  }

  async function handleChatAction(c, act) {
    if (act === "pin") {
      await api("/api/chats/" + encodeURIComponent(c.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: !c.pinned })
      });
      await loadChats($("chatSearchInput").value.trim());
    } else if (act === "rename") {
      var next = prompt("Rename chat:", c.title);
      if (next && next.trim()) {
        await api("/api/chats/" + encodeURIComponent(c.id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: next.trim() })
        });
        await loadChats($("chatSearchInput").value.trim());
      }
    } else if (act === "del") {
      await api("/api/chats/" + encodeURIComponent(c.id), { method: "DELETE" });
      if (state.activeChatId === c.id) {
        state.activeChatId = null;
        state.activeChat = null;
        state.messages = [];
      }
      await loadChats($("chatSearchInput").value.trim());
      if (!state.activeChatId && state.chats.length) await selectChat(state.chats[0].id);
      else renderMessages();
    }
  }

  async function createNewChat(opts) {
    opts = opts || {};
    var clusterId = opts.cluster_id || (state.activeTarget.startsWith("cluster:") ? state.activeTarget.slice(8) : null);
    var agentId = opts.agent_id || (state.activeTarget.startsWith("agent:") ? state.activeTarget.slice(6) : "general");
    var res = await api("/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: opts.title || "New Chat", agent_id: agentId, cluster_id: clusterId })
    });
    if (res.ok && res.data.chat) {
      state.activeChatId = res.data.chat.id;
      state.activeChat = res.data.chat;
      state.messages = [];
      if (clusterId) state.activeTarget = "cluster:" + clusterId;
      else state.activeTarget = "agent:" + agentId;
      renderTargetSelect();
      await loadChats($("chatSearchInput").value.trim());
      renderMessages();
      setView("chat");
      $("promptInput").focus();
    }
  }

  async function selectChat(chatId) {
    var res = await api("/api/chats/" + encodeURIComponent(chatId));
    if (res.ok && res.data.chat) {
      state.activeChatId = res.data.chat.id;
      state.activeChat = res.data.chat;
      state.messages = res.data.chat.messages || [];
      state.activeTarget = res.data.chat.cluster_id
        ? ("cluster:" + res.data.chat.cluster_id)
        : ("agent:" + (res.data.chat.agent_id || "general"));
      renderTargetSelect();
      renderChatList();
      renderMessages();
    }
  }

  // ---------- Markdown & Tool Block Rendering ----------
  function renderMd(src) {
    var s = esc(src || "");
    var fence = String.fromCharCode(96, 96, 96);
    var bt = String.fromCharCode(96);
    s = s.replace(new RegExp(fence + "([a-zA-Z0-9_-]*)\\n([\\s\\S]*?)" + fence, "g"), function (_, lang, code) {
      return "<pre><code>" + code + "</code></pre>";
    });
    s = s.replace(new RegExp(bt + "([^" + bt + "]+)" + bt, "g"), "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\n/g, "<br>");
    return s;
  }

  function parseToolBlocks(text) {
    var tools = [];
    var fence = String.fromCharCode(96, 96, 96);
    var re = new RegExp(fence + "blackout-tool\\s*\\n([\\s\\S]*?)" + fence, "g");
    var m;
    while ((m = re.exec(text || "")) !== null) {
      try {
        var obj = JSON.parse(m[1].trim());
        if (obj && obj.tool) tools.push(obj);
      } catch (e) {}
    }
    return tools;
  }

  function renderMessages() {
    var box = $("messages");
    box.innerHTML = "";
    if (!state.messages.length) {
      var isCluster = state.activeTarget.startsWith("cluster:");
      var targetObj = isCluster ? getCluster(state.activeTarget.slice(8)) : getAgent(state.activeTarget.slice(6));
      var heading = targetObj ? (targetObj.icon + " " + targetObj.name) : "Blackout v3";
      var sub = targetObj ? (targetObj.description || targetObj.desc || "Private offline AI running on your own hardware.") : "Private offline AI.";
      var chips = isCluster
        ? [
            ["Run full team brief", "Design a resilient offline-first field ops checklist and architecture."],
            ["Ship a mini web app", "Spec, code, and review a compact offline task tracker app."],
            ["Executive strategy", "Analyze the pros and cons of local AI clusters vs cloud APIs."],
            ["Emergency plan", "Coordinate a Colorado Springs to Denver blackout travel & comms plan."]
          ]
        : (targetObj && targetObj.chips ? targetObj.chips : BUILTIN_AGENTS[0].chips);

      var empty = document.createElement("div");
      empty.className = "empty-state";
      empty.innerHTML = "<h1>" + esc(heading) + "</h1><p>" + esc(sub) + "</p><div class='chip-grid' id='emptyChips'></div>";
      box.appendChild(empty);
      var cg = empty.querySelector("#emptyChips");
      chips.forEach(function (c) {
        var b = document.createElement("button");
        b.className = "chip";
        b.innerHTML = "<b>" + esc(c[0]) + "</b><span>" + esc(c[1]) + "</span>";
        b.addEventListener("click", function () { $("promptInput").value = c[1]; sendPrompt(); });
        cg.appendChild(b);
      });
      return;
    }

    state.messages.forEach(function (m) {
      appendMsgDom(m);
    });
    box.scrollTop = box.scrollHeight;
  }

  function appendMsgDom(m) {
    var box = $("messages");
    var empty = box.querySelector(".empty-state");
    if (empty) empty.remove();

    var wrap = document.createElement("div");
    wrap.className = "msg-wrap";
    var el = document.createElement("div");
    el.className = "msg " + (m.role === "user" ? "user" : "assistant");

    var html = "";
    if (m.role !== "user" && m.agent_name) {
      var stepTag = (m.meta && m.meta.step) ? "<span class='step-pill'>" + esc(m.meta.step) + "</span>" : "";
      html += "<div class='msg-head'><span>" + esc(m.agent_name) + "</span>" + stepTag + "</div>";
    }
    if (m.meta && m.meta.photos && m.meta.photos.length) {
      html += m.meta.photos.map(function (src) { return "<img class='msg-photo' src='" + src + "' alt='Attached photo'>"; }).join("");
    }
    if (m.meta && m.meta.files && m.meta.files.length) {
      html += "<div class='msg-atts'>" + m.meta.files.map(function (f) { return "<span class='att-pill'>📄 " + esc(f) + "</span>"; }).join("") + "</div>";
    }
    var bodyHtml = "";
    if (m.meta && m.meta.visionResult && window.BlackoutVision) {
      bodyHtml += window.BlackoutVision.renderResultCardHtml(m.meta.visionResult, esc);
    } else if (m.meta && m.meta.visionPending) {
      bodyHtml += "<div class='vision-card'><div class='vision-card-head'><span class='vision-badge'>Offline Visual ID</span><span class='vision-cat'>Analyzing on-device…</span></div></div>";
    }
    if (m.content) {
      bodyHtml += (bodyHtml ? "<div class='vision-text'>" : "") + renderMd(m.content) + (bodyHtml ? "</div>" : "");
    }
    html += "<div class='msg-body'>" + bodyHtml + "</div>";
    el.innerHTML = html;
    wrap.appendChild(el);

    if (m.role === "assistant") {
      var tools = parseToolBlocks(m.content);
      tools.forEach(function (t) {
        var tc = document.createElement("div");
        tc.className = "tool-card";
        tc.innerHTML =
          "<div class='tool-card-head'><span>🛠 Workspace Tool: <code>" + esc(t.tool) + "</code></span></div>" +
          "<pre>" + esc(JSON.stringify(t.args || {}, null, 2).slice(0, 600)) + "</pre>" +
          "<div class='tool-btns'><button class='btn-primary run-tool-btn'>Run in Sandbox</button><span class='tool-res' style='font-size:12px;color:var(--muted)'></span></div>";
        tc.querySelector(".run-tool-btn").addEventListener("click", async function (ev) {
          ev.target.disabled = true;
          var r = await api("/api/tools/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tool: t.tool, args: t.args || {} })
          });
          tc.querySelector(".tool-res").textContent = r.ok ? "✓ Executed cleanly" : ("✗ " + (r.data.error || "Blocked"));
          if (r.ok && t.tool === "scaffold_app" && r.data.name) openPreview(r.data.name);
        });
        wrap.appendChild(tc);
      });
    }

    box.appendChild(wrap);
    box.scrollTop = box.scrollHeight;
    return el.querySelector(".msg-body");
  }

  // ---------- Memory Injection & Streaming Chat / Cluster Execution ----------
  async function buildMemoryContext(promptText) {
    if (!$("memoryEnabledChk").checked) return "";
    var pinned = state.memories.filter(function (m) { return m.pinned; }).slice(0, 5);
    var res = await api("/api/memory/search?q=" + encodeURIComponent(promptText.slice(0, 120)));
    var rel = (res.ok && res.data.memories) ? res.data.memories.slice(0, 5) : [];
    var seen = {};
    var merged = [];
    pinned.concat(rel).forEach(function (m) {
      if (!seen[m.id]) { seen[m.id] = true; merged.push("- " + m.content); }
    });
    return merged.length ? ("\n\nRelevant persistent user memories:\n" + merged.join("\n")) : "";
  }

  async function streamCompletion(messagesPayload, temperature, onToken) {
    var resp = await fetch("/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messagesPayload, temperature: temperature, stream: true })
    });
    if (!resp.ok) {
      var errTxt = await resp.text().catch(function () { return "HTTP " + resp.status; });
      throw new Error("Local AI engine error (" + resp.status + "): " + errTxt.slice(0, 160));
    }
    var ct = resp.headers.get("Content-Type") || "";
    if (ct.indexOf("application/json") !== -1) {
      var j = await resp.json();
      var full = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "";
      onToken(full);
      return full;
    }
    var reader = resp.body.getReader();
    var dec = new TextDecoder();
    var buf = "";
    var acc = "";
    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      var lines = buf.split("\n");
      buf = lines.pop() || "";
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].trim();
        if (!ln.startsWith("data:")) continue;
        var dataStr = ln.slice(5).trim();
        if (dataStr === "[DONE]") continue;
        try {
          var ev = JSON.parse(dataStr);
          var delta = ev.choices && ev.choices[0] && ev.choices[0].delta && ev.choices[0].delta.content;
          if (delta) { acc += delta; onToken(acc); }
        } catch (e) {}
      }
    }
    return acc;
  }

  async function sendPrompt() {
    if (state.streaming) return;
    var input = $("promptInput");
    var text = input.value.trim();
    if (!text && !state.attachments.length) return;

    if (!state.activeChatId) await createNewChat();

    // Build file & photo context if attachments exist
    var fileCtx = "";
    var fileNames = [];
    var imageAttachments = [];
    state.attachments.forEach(function (a) {
      if (a.kind === "image" && a.dataUrl) {
        imageAttachments.push(a);
      } else {
        fileNames.push(a.name);
        if (a.text) fileCtx += "\n\n[Attached File: " + a.name + "]\n" + a.text.slice(0, 6000);
      }
    });
    if (!text && imageAttachments.length) text = "Identify this photo";
    var userContent = text + fileCtx;
    var photoUrls = imageAttachments.map(function (a) { return a.dataUrl; });
    var userMeta = (fileNames.length || photoUrls.length) ? { files: fileNames.length ? fileNames : undefined, photos: photoUrls.length ? photoUrls : undefined } : null;
    input.value = "";
    state.attachments = [];
    renderAttachments();

    // Persist user message to SQLite
    var uRes = await api("/api/chats/" + encodeURIComponent(state.activeChatId) + "/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "user", content: text, meta: userMeta })
    });
    var uMsg = (uRes.ok && uRes.data.message) ? uRes.data.message : { role: "user", content: text, meta: userMeta };
    state.messages.push(uMsg);
    appendMsgDom(uMsg);
    await loadChats($("chatSearchInput").value.trim());

    // Auto-extract durable memories in background
    if ($("memoryEnabledChk").checked && text.length >= 8) {
      api("/api/memory/auto-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text, source: "auto" })
      }).then(function (r) {
        if (r.ok && r.data.count > 0) {
          toast("Remembered " + r.data.count + " new fact" + (r.data.count > 1 ? "s" : ""));
          loadMemories();
        }
      });
    }

    state.streaming = true;
    $("sendBtn").disabled = true;

    try {
      var memCtx = await buildMemoryContext(text);

      if (state.activeTarget.startsWith("cluster:")) {
        var cluster = getCluster(state.activeTarget.slice(8));
        if (!cluster) throw new Error("Cluster not found.");
        var memberIds = cluster.agent_ids || [];
        var transcript = [];

        for (var i = 0; i < memberIds.length; i++) {
          var ag = getAgent(memberIds[i]);
          var stepLabel = "Step " + (i + 1) + "/" + memberIds.length + " · " + cluster.name;
          var placeholder = { role: "assistant", agent_name: ag.icon + " " + ag.name, content: "Thinking…", meta: { step: stepLabel, cluster_id: cluster.id } };
          var bodyEl = appendMsgDom(placeholder);

          var handoff = transcript.length
            ? "\n\nPrior contributions from your cluster teammates:\n" + transcript.map(function (t) { return "[" + t.name + "]:\n" + t.text; }).join("\n\n")
            : "";
          var sysPrompt = ag.system + memCtx + "\n\nYou are collaborating inside the '" + cluster.name + "' Agent Cluster. Give your focused specialist contribution concisely.";
          var reply = await streamCompletion(
            [{ role: "system", content: sysPrompt }, { role: "user", content: userContent + handoff }],
            ag.temperature || 0.5,
            function (acc) { bodyEl.innerHTML = renderMd(acc); $("messages").scrollTop = $("messages").scrollHeight; }
          );
          placeholder.content = reply;
          transcript.push({ name: ag.name, text: reply });

          await api("/api/chats/" + encodeURIComponent(state.activeChatId) + "/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role: "assistant", agent_name: ag.icon + " " + ag.name, content: reply, meta: { step: stepLabel, cluster_id: cluster.id } })
          });
          state.messages.push(placeholder);
        }

        // Final Synthesis card
        var synHolder = { role: "assistant", agent_name: cluster.icon + " " + cluster.name + " — Final Synthesis", content: "Synthesizing…", meta: { step: "Synthesis", cluster_id: cluster.id } };
        var synEl = appendMsgDom(synHolder);
        var synReply = await streamCompletion(
          [
            { role: "system", content: "Synthesize the multi-agent cluster responses below into one clear, actionable final answer." + memCtx },
            { role: "user", content: "Original prompt: " + userContent + "\n\nCluster contributions:\n" + transcript.map(function (t) { return "[" + t.name + "]:\n" + t.text; }).join("\n\n") }
          ],
          0.4,
          function (acc) { synEl.innerHTML = renderMd(acc); $("messages").scrollTop = $("messages").scrollHeight; }
        );
        synHolder.content = synReply;
        await api("/api/chats/" + encodeURIComponent(state.activeChatId) + "/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "assistant", agent_name: synHolder.agent_name, content: synReply, meta: { step: "Synthesis", cluster_id: cluster.id } })
        });
        state.messages.push(synHolder);
        if (state.voiceRead) speakText(synReply);
      } else if (imageAttachments.length && window.BlackoutVision) {
        var vAgent = state.activeTarget.startsWith("agent:") ? getAgent(state.activeTarget.slice(6)) : getAgent("general");
        var vHolder = { role: "assistant", agent_name: vAgent.icon + " " + vAgent.name, content: "", meta: { visionPending: true } };
        var vBodyEl = appendMsgDom(vHolder);

        var visionResult = await window.BlackoutVision.classifyImage(imageAttachments[0].dataUrl);
        vHolder.meta = { visionResult: visionResult };
        var cardHtml = window.BlackoutVision.renderResultCardHtml(visionResult, esc);
        vBodyEl.innerHTML = cardHtml;
        $("messages").scrollTop = $("messages").scrollHeight;

        // Dual-path desktop LLM: native multimodal image_url if vision mmproj is active, else text-only follow-up with ONNX context.
        var nativeVision = Boolean(state.status && state.status.vision);
        var visionCtx = window.BlackoutVision.formatPromptContext(visionResult);
        var llmOut = "";
        try {
          var vPayload;
          if (nativeVision) {
            vPayload = [
              { role: "system", content: vAgent.system + memCtx },
              {
                role: "user",
                content: [
                  { type: "text", text: visionCtx + "\n\nUser question: " + userContent },
                  { type: "image_url", image_url: { url: imageAttachments[0].dataUrl } }
                ]
              }
            ];
          } else {
            vPayload = [
              { role: "system", content: vAgent.system + memCtx },
              { role: "user", content: visionCtx + "\n\nUser question: " + userContent }
            ];
          }
          llmOut = await streamCompletion(vPayload, vAgent.temperature || 0.6, function (acc) {
            vBodyEl.innerHTML = cardHtml + "<div class='vision-text'>" + renderMd(acc) + "</div>";
            $("messages").scrollTop = $("messages").scrollHeight;
          });
        } catch (_llmErr) {
          // Offline Visual ID card already delivered the identification cleanly even if llama-server is stopped.
          llmOut = "";
        }
        vHolder.content = llmOut;
        await api("/api/chats/" + encodeURIComponent(state.activeChatId) + "/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "assistant", agent_name: vHolder.agent_name, content: llmOut, meta: { visionResult: visionResult } })
        });
        state.messages.push(vHolder);
        if (state.voiceRead && llmOut) speakText(llmOut);
      } else {
        var agent = getAgent(state.activeTarget.slice(6));
        var holder = { role: "assistant", agent_name: agent.icon + " " + agent.name, content: "…" };
        var aBodyEl = appendMsgDom(holder);

        var history = state.messages.slice(-12).map(function (m) {
          return { role: m.role === "user" ? "user" : "assistant", content: m.content };
        });
        var payload = [{ role: "system", content: agent.system + memCtx }].concat(history);
        if (fileCtx) payload[payload.length - 1].content = userContent;

        var out = await streamCompletion(payload, agent.temperature || 0.7, function (acc) {
          aBodyEl.innerHTML = renderMd(acc);
          $("messages").scrollTop = $("messages").scrollHeight;
        });
        holder.content = out;
        await api("/api/chats/" + encodeURIComponent(state.activeChatId) + "/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: "assistant", agent_name: holder.agent_name, content: out })
        });
        state.messages.push(holder);
        if (state.voiceRead) speakText(out);
      }
    } catch (err) {
      var errMsg = { role: "assistant", agent_name: "Blackout", content: "⚠ " + err.message };
      appendMsgDom(errMsg);
    } finally {
      state.streaming = false;
      $("sendBtn").disabled = false;
    }
  }

  // ---------- File Brain & Vision ----------
  async function attachFiles(files) {
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if ((f.type && f.type.startsWith("image/"))) {
        var dataUrl = window.BlackoutVision ? await window.BlackoutVision.fileToDataUrl(f, 640) : "";
        state.attachments.push({ name: f.name || "Photo", kind: "image", dataUrl: dataUrl, text: "[Image attached: " + (f.name || "Photo") + "]" });
      } else {
        var fd = new FormData();
        fd.append("file", f, f.name);
        var r = await fetch("/api/files/extract", { method: "POST", body: fd });
        var d = await r.json().catch(function () { return { ok: false }; });
        if (d.ok) {
          var fullText = (d.chunks || []).map(function (c) { return c.text; }).join("\n");
          state.attachments.push({ name: d.filename, kind: "file", text: fullText });
          toast("Extracted " + d.filename + " (" + d.chunk_count + " chunks)");
        }
      }
    }
    renderAttachments();
  }

  function renderAttachments() {
    var bar = $("attBar");
    bar.innerHTML = "";
    bar.classList.toggle("hidden", !state.attachments.length);
    state.attachments.forEach(function (a, idx) {
      var p = document.createElement("span");
      p.className = "att-pill";
      p.innerHTML = (a.kind === "image" && a.dataUrl ? "<img class='att-thumb' src='" + a.dataUrl + "' alt=''>" : "") + esc(a.name) + " <button style='border:0;background:transparent;color:#fff' data-i='" + idx + "'>✕</button>";
      p.querySelector("button").addEventListener("click", function () { state.attachments.splice(idx, 1); renderAttachments(); });
      bar.appendChild(p);
    });
  }

  // ---------- Clusters & Agents View ----------
  async function loadClusters() {
    var res = await api("/api/clusters");
    if (res.ok && res.data.clusters) {
      state.clusters = res.data.clusters;
      renderTargetSelect();
      renderClustersAndAgents();
    }
  }

  function renderClustersAndAgents() {
    var cg = $("clustersGrid");
    cg.innerHTML = "";
    state.clusters.forEach(function (c) {
      var card = document.createElement("div");
      card.className = "card";
      var membersHtml = (c.agent_ids || []).map(function (id) {
        var a = getAgent(id);
        return "<span class='tag'>" + esc(a.icon + " " + a.name) + "</span>";
      }).join("");
      card.innerHTML =
        "<div class='card-title'><span class='card-icon'>" + esc(c.icon) + "</span><span>" + esc(c.name) + "</span></div>" +
        "<div style='font-size:13px;color:var(--muted)'>" + esc(c.description || "Collaborative offline agent cluster.") + "</div>" +
        "<div class='tag-row'>" + membersHtml + "<span class='tag' style='border-color:var(--accent);color:var(--accent)'>" + esc(c.mode) + "</span></div>" +
        "<div style='display:flex;gap:8px;margin-top:auto'>" +
        "<button class='btn-primary open-clu-btn' style='flex:1'>Open Cluster Chat</button>" +
        (c.builtin ? "" : "<button class='btn-sec del-clu-btn'>Delete</button>") +
        "</div>";
      card.querySelector(".open-clu-btn").addEventListener("click", function () {
        createNewChat({ title: c.name + " Session", cluster_id: c.id });
      });
      var delBtn = card.querySelector(".del-clu-btn");
      if (delBtn) {
        delBtn.addEventListener("click", async function () {
          await api("/api/clusters/" + encodeURIComponent(c.id), { method: "DELETE" });
          await loadClusters();
          toast("Deleted cluster " + c.name);
        });
      }
      cg.appendChild(card);
    });

    var ag = $("agentsGrid");
    ag.innerHTML = "";
    allAgents().forEach(function (a) {
      var card = document.createElement("div");
      card.className = "card";
      card.innerHTML =
        "<div class='card-title'><span class='card-icon'>" + esc(a.icon) + "</span><span>" + esc(a.name) + "</span></div>" +
        "<div style='font-size:13px;color:var(--muted)'>" + esc(a.desc || "") + "</div>" +
        "<div style='display:flex;gap:8px;margin-top:auto'>" +
        "<button class='btn-sec use-ag-btn' style='flex:1'>Chat with " + esc(a.name) + "</button>" +
        "</div>";
      card.querySelector(".use-ag-btn").addEventListener("click", function () {
        createNewChat({ title: a.name + " Chat", agent_id: a.id, cluster_id: null });
      });
      ag.appendChild(card);
    });
  }

  function openNewClusterModal() {
    $("cluNameInput").value = "";
    $("cluIconInput").value = "✦";
    $("cluDescInput").value = "";
    var box = $("cluAgentsChecks");
    box.innerHTML = "";
    allAgents().forEach(function (a, i) {
      var lbl = document.createElement("label");
      lbl.className = "check-pill";
      lbl.innerHTML = "<input type='checkbox' value='" + esc(a.id) + "'" + (i < 2 ? " checked" : "") + "> " + esc(a.icon + " " + a.name);
      box.appendChild(lbl);
    });
    $("clusterModal").classList.add("open");
  }

  // ---------- Persistent SQLite Memory View ----------
  async function loadMemories(query) {
    var url = query ? ("/api/memory/search?q=" + encodeURIComponent(query)) : "/api/memory";
    var res = await api(url);
    if (res.ok && res.data.memories) {
      state.memories = res.data.memories;
      renderMemories();
    }
  }

  function renderMemories() {
    var box = $("memoryList");
    box.innerHTML = "";
    if (!state.memories.length) {
      box.innerHTML = "<div style='color:var(--muted);padding:14px'>No memories found. Add one above or mention facts in chat (e.g. 'My name is…', 'I live in…').</div>";
      return;
    }
    state.memories.forEach(function (m) {
      var row = document.createElement("div");
      row.className = "mem-item" + (m.pinned ? " pinned" : "");
      row.innerHTML =
        "<div style='min-width:0;flex:1'>" +
        "<div style='font-size:14px'>" + esc(m.content) + "</div>" +
        "<div style='font-size:11.5px;color:var(--muted);margin-top:4px'><span class='tag'>" + esc(m.category) + "</span> · " + esc(m.source) + "</div>" +
        "</div>" +
        "<div style='display:flex;gap:6px'>" +
        "<button class='btn-sec pin-mem-btn'>" + (m.pinned ? "★ Pinned" : "☆ Pin") + "</button>" +
        "<button class='btn-sec del-mem-btn'>Delete</button>" +
        "</div>";
      row.querySelector(".pin-mem-btn").addEventListener("click", async function () {
        await api("/api/memory/" + encodeURIComponent(m.id), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pinned: !m.pinned })
        });
        loadMemories($("memSearchInput").value.trim());
      });
      row.querySelector(".del-mem-btn").addEventListener("click", async function () {
        await api("/api/memory/" + encodeURIComponent(m.id), { method: "DELETE" });
        loadMemories($("memSearchInput").value.trim());
      });
      box.appendChild(row);
    });
  }

  // ---------- Offline Comms, SSE, WebRTC Signaling & Location Sharing ----------
  function getCallsign() {
    var v = ($("commsCallsignInput").value || "").trim() || localStorage.getItem(CALLSIGN_KEY) || "Operator-1";
    localStorage.setItem(CALLSIGN_KEY, v);
    return v;
  }

  async function loadCommsData() {
    var ch = $("commsChannelSelect").value || "general";
    var [mRes, lRes] = await Promise.all([
      api("/api/comms/messages?channel=" + encodeURIComponent(ch)),
      api("/api/comms/locations")
    ]);
    if (mRes.ok && mRes.data.messages) {
      state.commsMessages = mRes.data.messages;
      renderCommsMessages();
    }
    if (lRes.ok && lRes.data.locations) {
      state.commsLocations = lRes.data.locations;
      renderCommsLocations();
      if (window.BlackoutMap) window.BlackoutMap.setCommsLocations(state.commsLocations);
    }
  }

  function renderCommsMessages() {
    var feed = $("commsFeed");
    feed.innerHTML = "";
    if (!state.commsMessages.length) {
      feed.innerHTML = "<div style='color:var(--muted);font-size:13px'>No messages in #" + esc($("commsChannelSelect").value) + " yet. Open this LAN URL on another phone/laptop to chat offline.</div>";
      return;
    }
    state.commsMessages.forEach(function (m) {
      var d = document.createElement("div");
      d.className = "cmsg";
      var gpsTag = (m.lat != null && m.lon != null) ? (" · 📍 " + Number(m.lat).toFixed(3) + ", " + Number(m.lon).toFixed(3)) : "";
      d.innerHTML =
        "<div class='cmsg-meta'><b>" + esc(m.sender) + "</b><span>" + esc((m.created_at || "").slice(11, 19)) + gpsTag + "</span></div>" +
        "<div>" + esc(m.text) + "</div>";
      feed.appendChild(d);
    });
    feed.scrollTop = feed.scrollHeight;
  }

  function renderCommsLocations() {
    var box = $("commsLocList");
    box.innerHTML = "";
    if (!state.commsLocations.length) {
      box.innerHTML = "<div style='color:var(--muted);font-size:12.5px'>No live teammate pins yet.</div>";
      return;
    }
    state.commsLocations.forEach(function (loc) {
      var row = document.createElement("div");
      row.style.cssText = "display:flex;justify-content:space-between;align-items:center;padding:7px 9px;background:var(--bg2);border:1px solid var(--line);border-radius:9px;font-size:12.5px";
      row.innerHTML =
        "<div><strong style='color:var(--good)'>📍 " + esc(loc.callsign) + "</strong> <span style='color:var(--muted)'>" + esc(loc.note || "") + "</span><div style='font-size:11px;color:var(--muted)'>" + Number(loc.lat).toFixed(4) + ", " + Number(loc.lon).toFixed(4) + "</div></div>" +
        "<button class='btn-sec' style='padding:4px 8px;font-size:11.5px'>Map</button>";
      row.querySelector("button").addEventListener("click", function () {
        setView("maps");
        if (window.BlackoutMap) window.BlackoutMap.focusLocation(loc.lat, loc.lon);
      });
      box.appendChild(row);
    });
  }

  function connectCommsSSE() {
    if (state.sse) { try { state.sse.close(); } catch (e) {} }
    try {
      var es = new EventSource("/api/comms/events");
      state.sse = es;
      es.addEventListener("connected", function () { $("sseStatusText").textContent = "SSE Live"; });
      es.addEventListener("message", function (ev) {
        try {
          var m = JSON.parse(ev.data);
          if (m.channel === $("commsChannelSelect").value) {
            if (!state.commsMessages.some(function (x) { return x.id === m.id; })) {
              state.commsMessages.push(m);
              renderCommsMessages();
            }
          }
        } catch (e) {}
      });
      es.addEventListener("location", function (ev) {
        try {
          var loc = JSON.parse(ev.data);
          state.commsLocations = [loc].concat(state.commsLocations.filter(function (x) { return x.callsign !== loc.callsign; }));
          renderCommsLocations();
          if (window.BlackoutMap) window.BlackoutMap.setCommsLocations(state.commsLocations);
        } catch (e) {}
      });
      es.addEventListener("signal", function (ev) {
        try {
          var sig = JSON.parse(ev.data);
          $("pttStatusText").textContent = "LAN Signal (" + sig.type + ") from " + sig.from;
        } catch (e) {}
      });
    } catch (e) {}
  }

  async function shareLocationPin(lat, lon, note) {
    var cs = getCallsign();
    var res = await api("/api/comms/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callsign: cs, lat: lat, lon: lon, accuracy: 12, note: note || "" })
    });
    if (res.ok) {
      toast("Shared live GPS pin for " + cs);
      await loadCommsData();
    }
  }

  async function loadMeshtastic() {
    var res = await api("/api/comms/meshtastic");
    if (res.ok) {
      $("meshStatusText").textContent = res.data.status_text || (res.data.connected ? "Connected" : "No radio detected");
    }
  }

  // ---------- Workspace & Live Preview ----------
  async function loadWorkspaceApps() {
    var res = await api("/api/preview/list");
    var apps = (res.ok && res.data.apps) ? res.data.apps : [];
    var sel = $("previewAppSelect");
    sel.innerHTML = apps.length
      ? apps.map(function (a) { return "<option value='" + esc(a.name) + "'>" + esc(a.name) + "</option>"; }).join("")
      : "<option value=''>No apps yet</option>";

    var grid = $("workspaceAppsGrid");
    grid.innerHTML = "";
    if (!apps.length) {
      grid.innerHTML = "<div class='card'><div class='card-title'>No scaffolded apps yet</div><div style='font-size:13px;color:var(--muted)'>Ask the <b>Coder</b> agent or <b>Build &amp; Ship</b> cluster to build a web app and it will appear here with instant live preview.</div></div>";
      return;
    }
    apps.forEach(function (a) {
      var c = document.createElement("div");
      c.className = "card";
      c.innerHTML =
        "<div class='card-title'><span class='card-icon'>⚡</span><span>" + esc(a.name) + "</span></div>" +
        "<div style='font-size:12.5px;color:var(--muted)'>" + esc(a.entry || "index.html") + "</div>" +
        "<button class='btn-primary'>Open Live Preview</button>";
      c.querySelector("button").addEventListener("click", function () { setView("chat"); openPreview(a.name); });
      grid.appendChild(c);
    });
  }

  function openPreview(name) {
    $("previewPane").classList.remove("hidden");
    $("previewTitle").textContent = "Preview: " + name;
    $("previewFrame").src = "/preview/" + encodeURIComponent(name) + "/";
  }

  // ---------- Voice & LAN QR ----------
  function speakText(text) {
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(String(text || "").slice(0, 800)));
      }
    } catch (e) {}
  }

  async function initInfo() {
    var res = await api("/api/info");
    if (res.ok) {
      state.info = res.data;
      $("statusText").textContent = "v" + (res.data.version || "3.0.0") + " · Offline Ready";
    }
  }

  // ---------- Event Wiring ----------
  function wireEvents() {
    // Sidebar toggle
    $("collapseSbBtn").addEventListener("click", function () {
      if (window.innerWidth <= 820) closeMobileSidebar();
      else $("sidebar").classList.toggle("collapsed");
    });
    $("openSbBtn").addEventListener("click", function () {
      if (window.innerWidth <= 820) {
        $("sidebar").classList.toggle("mobile-open");
        $("sbBackdrop").classList.toggle("open");
      } else {
        $("sidebar").classList.toggle("collapsed");
      }
    });
    $("sbBackdrop").addEventListener("click", closeMobileSidebar);

    // Nav pills
    document.querySelectorAll(".nav-pill[data-view]").forEach(function (b) {
      b.addEventListener("click", function () { setView(b.getAttribute("data-view")); });
    });

    // Multi-chat controls
    $("newChatBtn").addEventListener("click", function () { createNewChat(); });
    $("chatSearchInput").addEventListener("input", function (e) { loadChats(e.target.value.trim()); });
    $("agentSelect").addEventListener("change", async function (e) {
      state.activeTarget = e.target.value;
      if (state.activeChatId) {
        var patch = state.activeTarget.startsWith("cluster:")
          ? { cluster_id: state.activeTarget.slice(8) }
          : { agent_id: state.activeTarget.slice(6), cluster_id: null };
        await api("/api/chats/" + encodeURIComponent(state.activeChatId), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch)
        });
      }
      renderMessages();
    });
    $("manageAgentBtn").addEventListener("click", function () { setView("clusters"); });

    // Composer
    $("sendBtn").addEventListener("click", sendPrompt);
    $("promptInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendPrompt(); }
    });
    $("attachBtn").addEventListener("click", function () { $("fileInput").click(); });
    $("fileInput").addEventListener("change", function (e) { if (e.target.files.length) attachFiles(e.target.files); e.target.value = ""; });
    if ($("cameraBtn") && $("cameraInput")) {
      $("cameraBtn").addEventListener("click", function () { $("cameraInput").click(); });
      $("cameraInput").addEventListener("change", function (e) {
        if (e.target.files && e.target.files.length) {
          attachFiles(e.target.files);
          $("promptInput").focus();
        }
        e.target.value = "";
      });
    }
    $("voiceReadBtn").addEventListener("click", function () {
      state.voiceRead = !state.voiceRead;
      $("voiceReadBtn").classList.toggle("on", state.voiceRead);
      toast(state.voiceRead ? "Voice auto-speak ON" : "Voice auto-speak OFF");
    });
    $("micBtn").addEventListener("click", function () {
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { toast("Browser speech recognition unavailable; type your prompt."); return; }
      var rec = new SR();
      rec.onresult = function (ev) { $("promptInput").value = ev.results[0][0].transcript; };
      rec.start();
      toast("Listening…");
    });

    // Live preview
    $("previewToggleBtn").addEventListener("click", function () {
      $("previewPane").classList.toggle("hidden");
      loadWorkspaceApps();
    });
    $("closePreviewBtn").addEventListener("click", function () { $("previewPane").classList.add("hidden"); });
    $("previewAppSelect").addEventListener("change", function (e) { if (e.target.value) openPreview(e.target.value); });
    $("refreshWorkspaceBtn").addEventListener("click", loadWorkspaceApps);

    // Clusters & Agents CRUD
    $("newClusterBtn").addEventListener("click", openNewClusterModal);
    $("saveClusterBtn").addEventListener("click", async function () {
      var name = $("cluNameInput").value.trim();
      var icon = $("cluIconInput").value.trim() || "✦";
      var mode = $("cluModeSelect").value;
      var desc = $("cluDescInput").value.trim();
      var checked = Array.from($("cluAgentsChecks").querySelectorAll("input:checked")).map(function (i) { return i.value; });
      if (!name || checked.length < 2) { toast("Enter a name and select at least 2 agents."); return; }
      var res = await api("/api/clusters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, icon: icon, mode: mode, description: desc, agent_ids: checked })
      });
      if (res.ok) {
        $("clusterModal").classList.remove("open");
        await loadClusters();
        toast("Created cluster: " + name);
      } else {
        toast(res.data.error || "Failed to create cluster");
      }
    });

    $("newAgentBtn").addEventListener("click", function () {
      $("agEditId").value = ""; $("agIconInput").value = "◈"; $("agNameInput").value = ""; $("agDescInput").value = ""; $("agSysInput").value = "";
      $("agentModal").classList.add("open");
    });
    $("saveAgentBtn").addEventListener("click", function () {
      var name = $("agNameInput").value.trim();
      if (!name) return;
      var list = loadCustomAgents();
      list.push({
        id: "custom_" + Date.now().toString(36),
        builtin: false,
        icon: $("agIconInput").value.trim() || "◈",
        name: name,
        desc: $("agDescInput").value.trim() || "Custom offline agent",
        system: $("agSysInput").value.trim() || "You are a helpful offline assistant.",
        temperature: 0.6
      });
      saveCustomAgents(list);
      $("agentModal").classList.remove("open");
      renderTargetSelect();
      renderClustersAndAgents();
      toast("Saved agent: " + name);
    });
    $("exportAgentsBtn").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(loadCustomAgents(), null, 2)], { type: "application/json" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "blackout-agents.json"; a.click();
    });
    $("importAgentsBtn").addEventListener("click", function () { $("importAgentsFile").click(); });
    $("importAgentsFile").addEventListener("change", function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var arr = JSON.parse(r.result);
          if (Array.isArray(arr)) { saveCustomAgents(loadCustomAgents().concat(arr)); renderTargetSelect(); renderClustersAndAgents(); toast("Imported " + arr.length + " agents"); }
        } catch (err) { toast("Invalid JSON file"); }
      };
      r.readAsText(f);
    });

    // Memory CRUD & FTS5 search
    $("addMemBtn").addEventListener("click", async function () {
      var content = $("memNewInput").value.trim();
      if (!content) return;
      var res = await api("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: content, category: $("memCatSelect").value, source: "user" })
      });
      if (res.ok) {
        $("memNewInput").value = "";
        await loadMemories();
        toast(res.data.deduped ? "Already in memory" : "Saved to SQLite memory");
      }
    });
    $("memSearchBtn").addEventListener("click", function () { loadMemories($("memSearchInput").value.trim()); });
    $("memSearchInput").addEventListener("input", function (e) { loadMemories(e.target.value.trim()); });

    // Offline Comms & Location Sharing
    $("commsCallsignInput").value = localStorage.getItem(CALLSIGN_KEY) || "Operator-1";
    $("commsChannelSelect").addEventListener("change", loadCommsData);
    $("commsSendBtn").addEventListener("click", async function () {
      var txt = $("commsMsgInput").value.trim();
      if (!txt) return;
      var body = { sender: getCallsign(), channel: $("commsChannelSelect").value, text: txt };
      if ($("commsAttachGpsChk").checked && window.BlackoutMap) {
        var pos = window.BlackoutMap.getCurrentPos();
        body.lat = pos.lat; body.lon = pos.lon;
      }
      var res = await api("/api/comms/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      if (res.ok) { $("commsMsgInput").value = ""; await loadCommsData(); }
    });
    $("commsMsgInput").addEventListener("keydown", function (e) { if (e.key === "Enter") $("commsSendBtn").click(); });

    $("shareLocBtn").addEventListener("click", function () {
      var pos = window.BlackoutMap ? window.BlackoutMap.getCurrentPos() : { lat: 38.8339, lon: -104.8214 };
      shareLocationPin(pos.lat, pos.lon, $("locNoteInput").value.trim() || "Live GPS Pin");
    });

    // WebRTC Voice / Push-to-Talk signaling
    $("pttBtn").addEventListener("click", async function () {
      state.pttActive = !state.pttActive;
      $("pttBtn").classList.toggle("live", state.pttActive);
      $("pttBtn").textContent = state.pttActive ? "🔴 Transmitting PTT… (Click to Release)" : "Hold or Click to Transmit (PTT)";
      await api("/api/comms/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: getCallsign(), to: "*", type: state.pttActive ? "ptt-start" : "ptt-stop", payload: { channel: $("commsChannelSelect").value } })
      });
    });

    $("voiceCallOfferBtn").addEventListener("click", async function () {
      var sdp = { type: "offer", sdp: "v=0 (LAN host-only ICE offer)" };
      try {
        if (window.RTCPeerConnection) {
          var pc = new RTCPeerConnection({ iceServers: [] });
          pc.createDataChannel("blackout-voice");
          var offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sdp = { type: offer.type, sdp: offer.sdp };
          pc.close();
        }
      } catch (e) {}
      await api("/api/comms/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: getCallsign(), to: "*", type: "webrtc-offer", payload: sdp })
      });
      toast("Sent LAN WebRTC voice offer (zero STUN)");
    });

    $("meshSendBtn").addEventListener("click", async function () {
      var txt = $("meshMsgInput").value.trim();
      if (!txt) return;
      var res = await api("/api/comms/meshtastic/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: txt })
      });
      toast(res.ok ? "Sent via Meshtastic" : (res.data.error || "No Meshtastic radio attached"));
    });

    // LAN QR & Settings modals
    $("lanBtn").addEventListener("click", function () {
      var url = (state.info && state.info.lan_url) || window.location.origin;
      var qrSvg = window.BlackoutQR ? window.BlackoutQR.svg(url, { size: 200 }) : "";
      $("lanModalBody").innerHTML =
        "<div style='background:#fff;padding:12px;border-radius:14px'>" + qrSvg + "</div>" +
        "<div style='font-weight:700;font-size:15px'>" + esc(url) + "</div>" +
        "<div style='font-size:12.5px;color:var(--muted)'>Scan with any phone on the same Wi-Fi or Hotspot for offline AI, Maps, and LAN Comms.</div>";
      $("lanModal").classList.add("open");
    });

    $("settingsBtn").addEventListener("click", function () {
      var inf = state.info || {};
      $("settingsBody").innerHTML =
        "<div><b>Version:</b> Blackout v" + esc(inf.version || "3.0.0") + "</div>" +
        "<div><b>Model:</b> " + esc(inf.model_name || "Local GGUF") + "</div>" +
        "<div><b>Storage:</b> SQLite + FTS5 (<code>data/memory.db</code>)</div>" +
        "<div><b>Workspace Sandbox:</b> <code>" + esc(inf.workspace_dir || "workspace/") + "</code></div>" +
        "<div><b>Zero Cloud / Zero CDN:</b> All assets, AI, maps, and comms stay 100% local.</div>";
      $("settingsModal").classList.add("open");
    });

    document.querySelectorAll("[data-close-modal]").forEach(function (b) {
      b.addEventListener("click", function () { $(b.getAttribute("data-close-modal")).classList.remove("open"); });
    });
  }

  // Expose bridge for maps.js
  window.BlackoutApp = {
    toast: toast,
    askNavigator: async function (promptText) {
      await createNewChat({ title: "Navigator Briefing", agent_id: "navigator", cluster_id: null });
      $("promptInput").value = promptText;
      sendPrompt();
    },
    sharePinToComms: async function (lat, lon, note) {
      await shareLocationPin(lat, lon, note);
    }
  };

  async function boot() {
    wireEvents();
    if (window.BlackoutMap) window.BlackoutMap.init();
    await Promise.all([initInfo(), loadClusters(), loadMemories(), loadChats(), loadCommsData(), loadMeshtastic()]);
    if (state.chats.length) await selectChat(state.chats[0].id);
    else renderMessages();
    connectCommsSSE();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(function () {});
    }
  }

  boot();
})();
