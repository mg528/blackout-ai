// Blackout v3 — Tesla-Style Full-Bleed Offline Vector Map & Navigation Engine
(function () {
  "use strict";

  var POI_KEY = "blackout_v3_pois";
  var REC_KEY = "blackout_v3_recents";
  var DEG = Math.PI / 180;
  var BO = window.BlackoutOffline || null;
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function toast(msg) { if (window.BlackoutApp && window.BlackoutApp.toast) window.BlackoutApp.toast(msg); }

  var PLACES = (window.BLACKOUT_PLACES_RAW || []).map(function (p) {
    return Array.isArray(p) ? { name: p[0], region: p[1], cat: p[2], lat: p[3], lon: p[4] } : p;
  });

  function loadJson(k, d) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  }
  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  var state = {
    lat: 38.8339,
    lon: -104.8214,
    zoom: 5.4,
    myPos: { name: "Colorado Springs", lat: 38.8339, lon: -104.8214, src: "default" },
    dest: null,
    mode: "driving",
    route: null,
    commsPins: [],
    showCommsPins: true,
    showSun: false,
    cat: "all",
    dragging: false,
    dragX: 0,
    dragY: 0,
    pulse: 0,
    rafId: 0
  };

  var canvas, ctx;

  function $(id) { return document.getElementById(id); }

  function mercY(lat) {
    var cl = Math.max(-85, Math.min(85, lat)) * DEG;
    return Math.log(Math.tan(Math.PI / 4 + cl / 2));
  }
  function invMercY(y) {
    return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / DEG;
  }

  function scalePx() {
    return 256 * Math.pow(2, state.zoom) / (2 * Math.PI);
  }

  function project(lat, lon) {
    var s = scalePx();
    var cx = canvas.clientWidth / 2;
    var cy = canvas.clientHeight / 2;
    var x = cx + (lon - state.lon) * DEG * s;
    var y = cy - (mercY(lat) - mercY(state.lat)) * s;
    return [x, y];
  }

  function unproject(x, y) {
    var s = scalePx();
    var cx = canvas.clientWidth / 2;
    var cy = canvas.clientHeight / 2;
    var lon = state.lon + (x - cx) / (DEG * s);
    var lat = invMercY(mercY(state.lat) - (y - cy) / s);
    return { lat: Math.max(-85, Math.min(85, lat)), lon: ((lon + 540) % 360) - 180 };
  }

  function haversineKm(aLat, aLon, bLat, bLon) {
    var R = 6371;
    var dLat = (bLat - aLat) * DEG;
    var dLon = (bLon - aLon) * DEG;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(aLat * DEG) * Math.cos(bLat * DEG) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(aLat, aLon, bLat, bLon) {
    var y = Math.sin((bLon - aLon) * DEG) * Math.cos(bLat * DEG);
    var x = Math.cos(aLat * DEG) * Math.sin(bLat * DEG) -
      Math.sin(aLat * DEG) * Math.cos(bLat * DEG) * Math.cos((bLon - aLon) * DEG);
    return ((Math.atan2(y, x) / DEG) + 360) % 360;
  }

  function cardinal(deg) {
    var dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return dirs[Math.floor((deg + 11.25) / 22.5) % 16];
  }

  function fmtDur(min) {
    if (min < 60) return Math.max(1, Math.round(min)) + " min";
    var h = Math.floor(min / 60);
    var m = Math.round(min % 60);
    return h + "h " + (m < 10 ? "0" : "") + m + "m";
  }

  function fmtArrival(min) {
    var d = new Date(Date.now() + min * 60000);
    var h = d.getHours();
    var m = d.getMinutes();
    var ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return h + ":" + (m < 10 ? "0" : "") + m + " " + ap;
  }

  function drawRing(coords, fill, stroke) {
    if (!coords || coords.length < 6) return;
    ctx.beginPath();
    for (var i = 0; i < coords.length; i += 2) {
      var pt = project(coords[i + 1], coords[i]);
      if (i === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function draw() {
    if (!canvas || !ctx) return;
    var w = canvas.clientWidth;
    var h = canvas.clientHeight;
    if (w < 10 || h < 10) return;

    var dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Tesla dark vector ocean
    ctx.fillStyle = "#080d16";
    ctx.fillRect(0, 0, w, h);

    // Subtle graticule grid
    ctx.strokeStyle = "rgba(56,189,248,0.05)";
    ctx.lineWidth = 1;
    var step = state.zoom >= 5 ? 2 : state.zoom >= 3 ? 10 : 30;
    for (var lon = -180; lon <= 180; lon += step) {
      var px = project(0, lon)[0];
      if (px >= -2 && px <= w + 2) {
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
      }
    }
    for (var lat = -80; lat <= 80; lat += step) {
      var py = project(lat, 0)[1];
      if (py >= -2 && py <= h + 2) {
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
      }
    }

    // Land & Lakes
    var lands = window.WORLD_LAND || [];
    for (var i = 0; i < lands.length; i++) drawRing(lands[i], "#121b2b", "#22324c");
    var lakes = window.WORLD_LAKES || [];
    for (var j = 0; j < lakes.length; j++) drawRing(lakes[j], "#09111d", "#1b2b42");

    // Dark street tiles from downloaded offline street packs (or live when online)
    if (BO) {
      BO.drawTiles(ctx, {
        w: w, h: h, zoom: state.zoom,
        project: function (lat, lon) { var q = project(lat, lon); return { x: q[0], y: q[1] }; },
        unproject: function (x, y) { return unproject(x, y); }
      });
      BO.updateAttribution();
    }

    // Built-in cities & airports
    ctx.font = "600 11px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif";
    for (var k = 0; k < PLACES.length; k++) {
      var pl = PLACES[k];
      var p = project(pl.lat, pl.lon);
      if (p[0] < -20 || p[0] > w + 20 || p[1] < -20 || p[1] > h + 20) continue;
      var isMajor = pl.cat === "city";
      if (!isMajor && state.zoom < 4) continue;
      ctx.fillStyle = isMajor ? "rgba(148,163,184,0.85)" : "rgba(56,189,248,0.65)";
      ctx.beginPath();
      ctx.arc(p[0], p[1], isMajor ? 2.6 : 2, 0, Math.PI * 2);
      ctx.fill();
      if (state.zoom >= 3.2 || pl.name === "Colorado Springs" || pl.name === "Denver" || (state.dest && state.dest.name === pl.name)) {
        ctx.fillStyle = "rgba(203,213,225,0.78)";
        ctx.fillText(pl.name, p[0] + 6, p[1] + 3);
      }
    }

    // Saved custom POIs
    var pois = loadJson(POI_KEY, []);
    pois.forEach(function (poi) {
      var pp = project(poi.lat, poi.lon);
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath(); ctx.arc(pp[0], pp[1], 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#080d16"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.fillText("★ " + poi.name, pp[0] + 8, pp[1] + 4);
    });

    // Active Tesla-style glowing cyan route
    if (state.route && state.route.coords && state.route.coords.length >= 2) {
      var pts = state.route.coords.map(function (c) { return project(c[0], c[1]); });
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      // Outer cyan glow
      ctx.strokeStyle = "rgba(56,189,248,0.28)";
      ctx.lineWidth = 11;
      ctx.beginPath();
      pts.forEach(function (pt, idx) { if (idx === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]); });
      ctx.stroke();
      // Core Tesla blue-cyan path
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      pts.forEach(function (pt, idx) { if (idx === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]); });
      ctx.stroke();
      ctx.restore();

      // Destination pin
      var endPt = pts[pts.length - 1];
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath(); ctx.arc(endPt[0], endPt[1], 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#080d16";
      ctx.beginPath(); ctx.arc(endPt[0], endPt[1], 3.5, 0, Math.PI * 2); ctx.fill();
    }

    // Live Comms Teammate Pins
    if (state.showCommsPins && state.commsPins.length) {
      state.commsPins.forEach(function (pin) {
        var tp = project(pin.lat, pin.lon);
        if (tp[0] < -40 || tp[0] > w + 40 || tp[1] < -40 || tp[1] > h + 40) return;
        ctx.fillStyle = "rgba(52,211,153,0.22)";
        ctx.beginPath(); ctx.arc(tp[0], tp[1], 13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#34d399";
        ctx.beginPath(); ctx.arc(tp[0], tp[1], 6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#080d16"; ctx.lineWidth = 2; ctx.stroke();

        var label = pin.callsign + (pin.note ? " · " + pin.note : "");
        ctx.font = "700 11px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif";
        var tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(13,19,30,0.9)";
        ctx.strokeStyle = "rgba(52,211,153,0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tp[0] + 10, tp[1] - 11, tw + 12, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#d1fae5";
        ctx.fillText(label, tp[0] + 16, tp[1] + 3);
      });
    }

    // Animated Pulsing Vehicle GPS Chevron (Tesla signature)
    var mp = project(state.myPos.lat, state.myPos.lon);
    var pulseR = 14 + (Math.sin(state.pulse) + 1) * 6;
    ctx.fillStyle = "rgba(56,189,248,0.16)";
    ctx.beginPath(); ctx.arc(mp[0], mp[1], pulseR, 0, Math.PI * 2); ctx.fill();

    var headingRad = state.route ? ((state.route.bearing - 90) * DEG) : (-90 * DEG);
    ctx.save();
    ctx.translate(mp[0], mp[1]);
    ctx.rotate(headingRad + Math.PI / 2);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 5);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    var hud = $("mapCoordsHud");
    if (hud) hud.textContent = state.lat.toFixed(2) + "°, " + state.lon.toFixed(2) + "° · Z" + state.zoom.toFixed(1);
    var pinsHud = $("mapPinsCountHud");
    if (pinsHud) pinsHud.textContent = state.commsPins.length + " live pin" + (state.commsPins.length === 1 ? "" : "s");
  }

  function animate() {
    state.pulse += 0.06;
    var view = $("mapsView");
    if (view && view.classList.contains("active")) draw();
    state.rafId = requestAnimationFrame(animate);
  }

  function drawSunCompass() {
    var sc = $("sunCompassCanvas");
    if (!sc) return;
    var c = sc.getContext("2d");
    var cx = 70, cy = 70, r = 56;
    c.clearRect(0, 0, 140, 140);
    c.strokeStyle = "rgba(56,189,248,0.35)";
    c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();

    // Approximate solar azimuth from UTC hour + longitude
    var now = new Date();
    var utcH = now.getUTCHours() + now.getUTCMinutes() / 60;
    var solarH = (utcH + state.myPos.lon / 15 + 24) % 24;
    var az = ((solarH - 12) * 15 + 180 + 360) % 360;
    var rad = (az - 90) * DEG;

    c.fillStyle = "#e2e8f0";
    c.font = "700 11px sans-serif";
    c.textAlign = "center";
    c.fillText("N", cx, cy - r + 14);
    c.fillText("S", cx, cy + r - 6);
    c.fillText("E", cx + r - 10, cy + 4);
    c.fillText("W", cx - r + 10, cy + 4);

    // Sun ray
    c.strokeStyle = "#fbbf24";
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(rad) * (r - 16), cy + Math.sin(rad) * (r - 16));
    c.stroke();
    c.fillStyle = "#fbbf24";
    c.beginPath();
    c.arc(cx + Math.cos(rad) * (r - 16), cy + Math.sin(rad) * (r - 16), 5, 0, Math.PI * 2);
    c.fill();

    var meta = $("sunHudMeta");
    if (meta) meta.textContent = "Sun Azimuth " + Math.round(az) + "° (" + cardinal(az) + ")";
  }

  function fitRoute(a, b) {
    state.lat = (a.lat + b.lat) / 2;
    state.lon = (a.lon + b.lon) / 2;
    var km = haversineKm(a.lat, a.lon, b.lat, b.lon);
    if (km < 30) state.zoom = 9.5;
    else if (km < 150) state.zoom = 7.4;
    else if (km < 600) state.zoom = 5.6;
    else if (km < 2500) state.zoom = 3.8;
    else state.zoom = 2.3;
  }

  function addRecent(place) {
    var recs = loadJson(REC_KEY, []).filter(function (x) { return x.name !== place.name; });
    recs.unshift({ name: place.name, region: place.region || "", lat: place.lat, lon: place.lon, cat: place.cat || "city", code: place.code || "", country: place.country || "", full: place.full || "" });
    saveJson(REC_KEY, recs.slice(0, 12));
  }

  var routeSeq = 0;
  async function routeTo(place) {
    state.dest = place;
    addRecent(place);
    if (BO && place.cat === "address" && !place.saved) BO.saveAddress(place);
    var from = state.myPos;
    var km = haversineKm(from.lat, from.lon, place.lat, place.lon);
    var brg = bearingDeg(from.lat, from.lon, place.lat, place.lon);
    var speeds = { driving: 82, cycling: 20, walking: 5 };
    var durMin = (km / (speeds[state.mode] || 82)) * 60;
    var coords = [[from.lat, from.lon], [place.lat, place.lon]];
    var seq = ++routeSeq;
    var mode = state.mode;
    var road = null, source = "direct";

    if (BO) {
      var cached = BO.getCachedRoute(from, place, mode);
      if (cached && cached.coords && cached.coords.length >= 2) { road = cached; source = "saved"; }
    }
    if (!road) {
      try {
        var url = "/api/route?from=" + from.lat + "," + from.lon + "&to=" + place.lat + "," + place.lon + "&mode=" + encodeURIComponent(mode);
        var r = await fetch(url);
        if (r.ok) {
          var d = await r.json();
          if (d && d.distance_km != null) {
            km = d.distance_km;
            durMin = d.duration_min || durMin;
            brg = d.bearing_deg != null ? d.bearing_deg : brg;
            if (Array.isArray(d.geometry) && d.geometry.length >= 2) coords = d.geometry;
          }
        }
      } catch (e) {}
    }
    if (seq !== routeSeq) return;
    if (road) {
      coords = road.coords;
      km = road.distance_km;
      durMin = road.duration_min;
    }
    state.route = { km: km, mi: km * 0.621371, durMin: durMin, bearing: brg, cardinal: cardinal(brg), coords: coords, steps: road ? road.steps : null, source: source };
    fitRoute(from, place);
    renderTripCard();
    draw();

    // Online: fetch real road-by-road directions and save them for Airplane Mode / offline use
    if (BO && BO.isOnline()) {
      var fresh = await BO.fetchRoadRoute(from, place, mode);
      if (fresh && seq === routeSeq && state.route && state.dest === place) {
        BO.cacheRoute(from, place, mode, fresh);
        state.route.coords = fresh.coords;
        state.route.steps = fresh.steps;
        state.route.km = fresh.distance_km;
        state.route.mi = fresh.distance_km * 0.621371;
        state.route.durMin = fresh.duration_min;
        state.route.source = "osrm";
        fitRoute(from, place);
        renderTripCard();
        draw();
      }
    }
  }

  function renderTripCard() {
    var card = $("teslaTripCard");
    if (!card) return;
    if (!state.route || !state.dest) {
      card.classList.add("hidden");
      return;
    }
    card.classList.remove("hidden");
    $("tripCueText").textContent = "Head " + state.route.cardinal + " (" + Math.round(state.route.bearing) + "°)";
    $("tripDestTitle").textContent = state.dest.name + (state.dest.region ? ", " + state.dest.region : "");
    var srcTxt = state.route.source === "osrm" ? " · Road route (saved offline)" : state.route.source === "saved" ? " · Saved road route" : "";
    $("tripOriginSub").textContent = "From " + state.myPos.name + " (" + state.myPos.lat.toFixed(2) + ", " + state.myPos.lon.toFixed(2) + ")" + srcTxt;
    renderSteps();
    $("tripEtaVal").textContent = fmtDur(state.route.durMin);
    $("tripDistVal").textContent = state.route.mi.toFixed(1) + " mi";
    $("tripArrVal").textContent = fmtArrival(state.route.durMin);
  }

  function renderSteps() {
    var box = $("boSteps"), btn = $("boStepsBtn");
    if (!box || !btn) return;
    var steps = state.route && state.dest && state.route.steps;
    if (!steps || !steps.length) { btn.style.display = "none"; box.classList.remove("open"); box.innerHTML = ""; return; }
    btn.style.display = "";
    btn.textContent = (box.classList.contains("open") ? "Hide" : "Show") + " " + steps.length + " turns";
    box.innerHTML = steps.map(function (s) {
      return '<div class="bo-step"><span class="a">' + esc(s.arrow) + '</span><span>' + esc(s.text) + '</span>' + (s.mi ? '<span class="d">' + s.mi + ' mi</span>' : '') + '</div>';
    }).join("");
  }

  function extras() {
    return {
      custom: loadJson(POI_KEY, []).map(function (p) { return Object.assign({ cat: "custom", region: "Saved POI", saved: true }, p); }),
      recents: loadJson(REC_KEY, [])
    };
  }

  var onlineSeq = 0;
  function addOnlineRow(dd, text, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "bo-online-row";
    b.textContent = text;
    if (onClick) b.addEventListener("click", onClick);
    dd.appendChild(b);
    return b;
  }
  function choosePlace(p) {
    $("mapSearchInput").value = BO && p.builtin ? BO.placeLabel(p) : p.name;
    $("mapSearchClear").classList.remove("hidden");
    $("mapDropdown").classList.add("hidden");
    routeTo(p);
  }
  function maybeOnlineLookup(q, items) {
    if (!BO) return;
    var dd = $("mapDropdown");
    q = (q || "").trim();
    var seq = ++onlineSeq;
    if (!q || q.length < 3 || (state.cat !== "all" && state.cat !== "city")) return;
    if (!BO.isOnline()) return;
    var addr = BO.looksLikeAddress(q);
    if (!addr && items.length >= 3) return;
    var run = function () {
      if (seq !== onlineSeq) return;
      dd.classList.remove("hidden");
      var status = addOnlineRow(dd, "🌐 Looking up street address online…");
      BO.lookupAddress(q).then(function (found) {
        if (seq !== onlineSeq) return;
        status.remove();
        if (!found.length) { if (!items.length) addOnlineRow(dd, "No street address found online."); return; }
        var hdr = document.createElement("div");
        hdr.className = "bo-sec";
        hdr.textContent = "Street addresses · OpenStreetMap";
        dd.appendChild(hdr);
        found.forEach(function (p) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tesla-drop-item bo-addr";
          btn.innerHTML = "<div><strong>📍 " + esc(p.name) + "</strong><div class='tesla-drop-sub'>" + esc(p.full || "Street address") + "</div></div><span class='tesla-drop-sub'>Address</span>";
          btn.addEventListener("click", function () { choosePlace(p); });
          dd.appendChild(btn);
        });
      });
    };
    if (addr) run();
    else addOnlineRow(dd, "🌐 Search street addresses online", run);
  }

  function renderDropdown(query) {
    var dd = $("mapDropdown");
    var raw = (query || "").trim();
    var q = raw.toLowerCase();
    var ex = extras();
    var items = [];
    var cat = state.cat;
    if (q === "recent" || cat === "recent") {
      items = BO ? BO.search(q === "recent" ? "" : raw, "recent", ex) : ex.recents;
    } else if (q === "poi" || cat === "saved") {
      items = BO ? BO.search(q === "poi" ? "" : raw, "saved", ex) : ex.custom;
    } else if (BO) {
      items = BO.search(raw, cat, ex);
      if (!raw && cat === "all") items = items.slice(0, 10);
    } else if (q) {
      items = ex.custom.concat(PLACES).filter(function (p) {
        return p.name.toLowerCase().indexOf(q) !== -1 || (p.region || "").toLowerCase().indexOf(q) !== -1;
      }).slice(0, 12);
    }
    dd.innerHTML = "";
    if (!items.length && !(BO && raw && BO.isOnline())) {
      if (raw || cat !== "all") {
        dd.innerHTML = '<div class="nav-empty" style="padding:10px;color:var(--muted);font-size:12px;text-align:center">' + (BO && !BO.db.loaded && raw ? "Loading offline places…" : "No matching places.") + '</div>';
        dd.classList.remove("hidden");
      } else {
        dd.classList.add("hidden");
      }
      return;
    }
    items.forEach(function (p) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tesla-drop-item";
      var km = haversineKm(state.myPos.lat, state.myPos.lon, p.lat, p.lon);
      var label = BO && p.builtin ? BO.placeLabel(p) : p.name;
      var sub = BO ? BO.placeSub(p) : (p.region || p.cat);
      var ico = BO ? BO.iconFor(p) + " " : "";
      btn.innerHTML = "<div><strong>" + ico + esc(label) + "</strong><div class='tesla-drop-sub'>" + esc(sub) + "</div></div><span class='tesla-drop-sub'>" + Math.round(km * 0.621371) + " mi</span>";
      btn.addEventListener("click", function () { choosePlace(p); });
      dd.appendChild(btn);
    });
    dd.classList.remove("hidden");
    if (q !== "recent" && q !== "poi") maybeOnlineLookup(raw, items);
  }

  function init() {
    canvas = $("mapCanvas");
    if (!canvas) return;
    ctx = canvas.getContext("2d");

    // Pan & Zoom
    canvas.addEventListener("mousedown", function (e) {
      state.dragging = true; state.dragX = e.clientX; state.dragY = e.clientY;
    });
    window.addEventListener("mousemove", function (e) {
      if (!state.dragging) return;
      var s = scalePx();
      var dx = e.clientX - state.dragX;
      var dy = e.clientY - state.dragY;
      state.dragX = e.clientX; state.dragY = e.clientY;
      state.lon = ((state.lon - dx / (DEG * s) + 540) % 360) - 180;
      state.lat = Math.max(-80, Math.min(80, invMercY(mercY(state.lat) + dy / s)));
      draw();
    });
    window.addEventListener("mouseup", function () { state.dragging = false; });
    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      state.zoom = Math.max(1.4, Math.min(16, state.zoom + (e.deltaY < 0 ? 0.5 : -0.5)));
      draw();
    }, { passive: false });

    // Search input
    var inp = $("mapSearchInput");
    var clr = $("mapSearchClear");
    inp.addEventListener("input", function () {
      clr.classList.toggle("hidden", !inp.value);
      renderDropdown(inp.value);
    });
    inp.addEventListener("focus", function () {
      if (!inp.value) renderDropdown("");
    });
    inp.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var first = $("mapDropdown").querySelector(".tesla-drop-item");
        if (first) first.click();
      }
    });
    clr.addEventListener("click", function () {
      inp.value = ""; clr.classList.add("hidden"); $("mapDropdown").classList.add("hidden");
    });

    // Category pills: All, Cities, ZIPs, Airports, Saved, Recent
    var catRow = $("mapCatPills");
    if (catRow) {
      catRow.querySelectorAll(".tesla-qchip").forEach(function (ch) {
        ch.addEventListener("click", function () {
          state.cat = ch.getAttribute("data-cat") || "all";
          catRow.querySelectorAll(".tesla-qchip").forEach(function (x) { x.classList.toggle("on", x === ch); });
          renderDropdown(inp.value);
          inp.focus();
        });
      });
    }

    // Quick chips
    $("mapQuickChips").querySelectorAll(".tesla-qchip").forEach(function (ch) {
      ch.addEventListener("click", function () {
        var q = ch.getAttribute("data-q");
        if (q === "recent" || q === "poi") {
          renderDropdown(q);
          return;
        }
        var found = (BO && BO.resolve(q, extras())) || PLACES.find(function (p) { return p.name.toLowerCase() === q.toLowerCase(); });
        if (found) {
          inp.value = found.name;
          clr.classList.remove("hidden");
          $("mapDropdown").classList.add("hidden");
          routeTo(found);
        }
      });
    });

    // Mode buttons
    document.querySelectorAll(".trip-mode-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll(".trip-mode-btn").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        state.mode = b.getAttribute("data-mode");
        if (state.dest) routeTo(state.dest);
      });
    });

    $("endTripBtn").addEventListener("click", function () {
      state.dest = null; state.route = null; routeSeq++; renderTripCard(); draw();
    });

    $("askNavAgentBtn").addEventListener("click", function () {
      if (!state.dest || !state.route) return;
      if (window.BlackoutApp && window.BlackoutApp.askNavigator) {
        window.BlackoutApp.askNavigator(
          "Plan an offline travel briefing from " + state.myPos.name + " to " + state.dest.name +
          " (" + state.route.mi.toFixed(1) + " mi / " + state.route.km.toFixed(1) + " km, bearing " +
          Math.round(state.route.bearing) + "° " + state.route.cardinal + ", mode: " + state.mode + ")."
        );
      }
    });

    $("shareRoutePinBtn").addEventListener("click", function () {
      if (window.BlackoutApp && window.BlackoutApp.sharePinToComms) {
        var p = state.dest || state.myPos;
        window.BlackoutApp.sharePinToComms(p.lat, p.lon, "Nav waypoint: " + p.name);
      }
    });

    // Floating right glass controls
    $("mapZoomInBtn").addEventListener("click", function () { state.zoom = Math.min(16, state.zoom + 0.8); draw(); });
    $("mapZoomOutBtn").addEventListener("click", function () { state.zoom = Math.max(1.4, state.zoom - 0.8); draw(); });
    $("mapRecenterBtn").addEventListener("click", function () {
      state.lat = state.myPos.lat; state.lon = state.myPos.lon; state.zoom = Math.max(6.2, state.zoom); draw();
    });
    $("mapCompassBtn").addEventListener("click", function () {
      state.showSun = !state.showSun;
      $("sunHud").classList.toggle("hidden", !state.showSun);
      $("mapCompassBtn").classList.toggle("on", state.showSun);
      if (state.showSun) drawSunCompass();
    });
    $("closeSunHudBtn").addEventListener("click", function () {
      state.showSun = false; $("sunHud").classList.add("hidden"); $("mapCompassBtn").classList.remove("on");
    });
    $("mapCommsPinsBtn").addEventListener("click", function () {
      state.showCommsPins = !state.showCommsPins;
      $("mapCommsPinsBtn").classList.toggle("on", state.showCommsPins);
      draw();
    });
    $("mapAddPoiBtn").addEventListener("click", function () {
      $("poiNameInput").value = "";
      $("poiLatInput").value = state.lat.toFixed(4);
      $("poiLonInput").value = state.lon.toFixed(4);
      $("poiModal").classList.add("open");
    });
    $("savePoiBtn").addEventListener("click", function () {
      var name = $("poiNameInput").value.trim();
      var lat = parseFloat($("poiLatInput").value);
      var lon = parseFloat($("poiLonInput").value);
      if (!name || isNaN(lat) || isNaN(lon)) return;
      var pois = loadJson(POI_KEY, []);
      pois.push({ id: Date.now().toString(36), name: name, lat: lat, lon: lon });
      saveJson(POI_KEY, pois);
      $("poiModal").classList.remove("open");
      draw();
      if (window.BlackoutApp && window.BlackoutApp.toast) window.BlackoutApp.toast("Saved POI: " + name);
    });

    window.addEventListener("resize", draw);
    animate();

    if (BO) {
      BO.setRedraw(function () { draw(); });
      BO.loadPlaces().then(function () {
        var hud = $("mapPlacesHud");
        if (hud && BO.db.loaded) hud.textContent = BO.db.count.toLocaleString() + " offline places";
      });
      var acts = document.querySelector("#teslaTripCard .trip-actions");
      if (acts && !$("boStepsBtn")) {
        var sb = document.createElement("button");
        sb.type = "button"; sb.id = "boStepsBtn"; sb.className = "bo-steps-btn"; sb.style.display = "none";
        sb.textContent = "Show turns";
        acts.insertBefore(sb, acts.firstChild);
        var box = document.createElement("div");
        box.id = "boSteps"; box.className = "bo-steps";
        $("teslaTripCard").appendChild(box);
        sb.addEventListener("click", function () { box.classList.toggle("open"); renderSteps(); });
      }
      BO.mountPacksUI($("mapsView"), {
        getCenter: function () { return { name: "Map center", lat: state.lat, lon: state.lon }; },
        getSelection: function () {
          if (state.dest) return { name: BO.placeLabel(state.dest) || state.dest.name, lat: state.dest.lat, lon: state.dest.lon };
          if (state.myPos && state.myPos.src !== "default") return { name: "My Location", lat: state.myPos.lat, lon: state.myPos.lon };
          return null;
        },
        jumpTo: function (lat, lon, radiusKm) { state.lat = lat; state.lon = lon; state.zoom = radiusKm > 20 ? 11 : 12; draw(); },
        redraw: draw,
        toast: toast
      }, $("mapsView"), "bo-packs-fab");
      var pb = $("boPacksBtn");
      if (pb) { pb.style.right = "18px"; pb.style.bottom = "52px"; }
    }
  }

  window.BlackoutMap = {
    init: init,
    resize: draw,
    routeToName: function (name) {
      var p = (BO && BO.resolve(name, extras())) || PLACES.find(function (x) { return x.name.toLowerCase() === String(name || "").toLowerCase(); });
      if (p) return routeTo(p);
    },
    setCommsLocations: function (locs) {
      state.commsPins = Array.isArray(locs) ? locs : [];
      draw();
    },
    focusLocation: function (lat, lon) {
      state.lat = lat; state.lon = lon; state.zoom = Math.max(6.5, state.zoom); draw();
    },
    getCurrentPos: function () { return state.myPos; }
  };
})();
