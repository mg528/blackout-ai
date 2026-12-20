/* Blackout Maps v4 — shared offline engine (Mobile PWA + Desktop Kit)
 *  - 40,000+ built-in offline places (US ZIPs, cities/towns, world cities, airports)
 *  - Downloadable offline dark street packs (CartoDB dark tiles z10–14 in CacheStorage 'blackout-map-tiles-v1')
 *  - Online street-address lookup (OpenStreetMap Nominatim) + real road routing (OSRM),
 *    auto-saved on device so the same address + route work in Airplane Mode.
 */
(function () {
  "use strict";
  var TILE_CACHE = "blackout-map-tiles-v1";
  var PACKS_KEY = "blackout.maps.streetpacks.v1";
  var ADDR_KEY = "blackout.maps.addresses.v1";
  var ROUTES_KEY = "blackout.maps.routes.v1";
  // Carto dark tiles now return an "API KEY REQUIRED" watermark, so street packs use the
  // keyless Esri World Dark Gray Canvas base (note Esri tile order is z/y/x).
  var TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/";
  var PACK_MIN_Z = 10, PACK_MAX_Z = 14;
  var DEG = Math.PI / 180;

  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fold(s) {
    s = String(s == null ? "" : s).toLowerCase();
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s;
  }
  function isOnline() { return typeof navigator === "undefined" || navigator.onLine !== false; }
  function fmtBytes(n) {
    if (!n && n !== 0) return "";
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + " KB";
    return (n / 1048576).toFixed(1) + " MB";
  }
  function haversineKm(aLat, aLon, bLat, bLon) {
    var dLat = (bLat - aLat) * DEG, dLon = (bLon - aLon) * DEG;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(aLat * DEG) * Math.cos(bLat * DEG) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * 6371 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  }

  /* ---------------- Places database ---------------- */
  var DB = { loaded: false, loading: null, count: 0, places: [], countries: {}, byZip: {}, byIata: {}, listeners: [] };

  function dataUrl() {
    try {
      var s = document.currentScript && document.currentScript.src;
      if (!s) {
        var els = document.querySelectorAll('script[src*="maps-offline.js"]');
        if (els.length) s = els[els.length - 1].src;
      }
      if (s) return new URL("data/places-40k.json", s).href;
    } catch (e) {}
    return "data/places-40k.json";
  }

  function decodePlaces(doc) {
    var rows = Array.isArray(doc) ? doc : (doc && doc.places) || [];
    DB.countries = (doc && doc.countries) || {};
    var out = new Array(rows.length);
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var t = r[5] === "z" ? "zip" : r[5] === "a" ? "airport" : r[5] === "zip" || r[5] === "airport" ? r[5] : "city";
      var p = { name: r[0], region: r[1] || "", country: r[2] || "", lat: +r[3], lon: +r[4], cat: t, code: r[6] || "", builtin: true };
      p._n = fold(p.name);
      p._r = fold(p.region);
      p._c = fold(p.country + " " + (DB.countries[p.country] || ""));
      p._k = fold(p.code);
      p._w = (" " + p._n.replace(/[\-\/\.,'’()]+/g, " ")).replace(/\s+/g, " ");
      p._rw = " " + p._r;
      out[i] = p;
      if (t === "zip" && p.code) DB.byZip[p.code] = p;
      if (t === "airport" && p.code) DB.byIata[p.code.toLowerCase()] = p;
    }
    DB.places = out;
    DB.count = out.length;
    DB.loaded = true;
  }

  function loadPlaces() {
    if (DB.loaded) return Promise.resolve(DB);
    if (DB.loading) return DB.loading;
    DB.loading = fetch(dataUrl(), { cache: "default" }).then(function (r) {
      if (!r.ok) throw new Error("places " + r.status);
      return r.json();
    }).then(function (doc) {
      decodePlaces(doc);
      DB.listeners.forEach(function (fn) { try { fn(DB.count); } catch (e) {} });
      try { window.dispatchEvent(new CustomEvent("blackout-places-ready", { detail: { count: DB.count } })); } catch (e) {}
      return DB;
    }).catch(function () { DB.loading = null; return DB; });
    return DB.loading;
  }

  function onPlaces(fn) { if (DB.loaded) fn(DB.count); else DB.listeners.push(fn); }
  function countLabel() {
    if (!DB.loaded) return "Offline Places · GPS & Sun Compass";
    return DB.count.toLocaleString() + " Offline Places · GPS & Sun Compass";
  }

  function countryName(cc) { return DB.countries[cc] || cc || ""; }

  function placeLabel(p) {
    if (!p) return "";
    if (p.cat === "zip") return p.code + " · " + p.name + (p.region ? ", " + p.region : "");
    if (p.cat === "airport") return p.name + (p.code ? " (" + p.code + ")" : "");
    return p.name;
  }
  function placeSub(p) {
    if (!p) return "";
    if (p.saved) return p.region || "Saved";
    if (p.recent) return "Recent" + (p.region ? " · " + p.region : "");
    if (p.cat === "address") return p.region || "Street address";
    if (p.country === "US") return (p.region ? p.region + ", " : "") + "US" + (p.cat === "zip" ? " · ZIP" : p.cat === "airport" ? " · Airport" : "");
    var cn = countryName(p.country);
    return (p.region && p.region !== p.name ? p.region + ", " : "") + cn + (p.cat === "airport" ? " · Airport" : "");
  }

  /* ---------------- Saved street addresses & cached road routes ---------------- */
  function savedAddresses() { return lsGet(ADDR_KEY, []); }
  function saveAddress(p) {
    var list = savedAddresses().filter(function (a) { return !(Math.abs(a.lat - p.lat) < 1e-5 && Math.abs(a.lon - p.lon) < 1e-5) && a.name !== p.name; });
    list.unshift({ id: "a" + Date.now().toString(36), name: p.name, full: p.full || p.name, region: p.region || "Saved address", cat: "address", lat: p.lat, lon: p.lon, saved: true, custom: true, savedAt: Date.now() });
    lsSet(ADDR_KEY, list.slice(0, 60));
  }
  function routeKey(a, b, mode) {
    return mode + ":" + a.lat.toFixed(4) + "," + a.lon.toFixed(4) + ">" + b.lat.toFixed(4) + "," + b.lon.toFixed(4);
  }
  function getCachedRoute(a, b, mode) {
    var all = lsGet(ROUTES_KEY, {});
    return all[routeKey(a, b, mode)] || null;
  }
  function cacheRoute(a, b, mode, route) {
    var all = lsGet(ROUTES_KEY, {});
    all[routeKey(a, b, mode)] = route;
    var keys = Object.keys(all);
    if (keys.length > 40) {
      keys.sort(function (x, y) { return (all[x].savedAt || 0) - (all[y].savedAt || 0); });
      keys.slice(0, keys.length - 40).forEach(function (k) { delete all[k]; });
    }
    if (!lsSet(ROUTES_KEY, all)) {
      // storage full: drop oldest half and retry once
      keys.sort(function (x, y) { return (all[x].savedAt || 0) - (all[y].savedAt || 0); });
      keys.slice(0, Math.ceil(keys.length / 2)).forEach(function (k) { delete all[k]; });
      lsSet(ROUTES_KEY, all);
    }
  }

  /* ---------------- Search (prefix + token, < 15 ms on 80k rows) ---------------- */
  var DEFAULT_NAMES = ["Colorado Springs", "Denver", "New York City", "Los Angeles", "Chicago", "Houston", "Phoenix", "Seattle", "San Francisco", "Miami", "Portland", "Salt Lake City", "Las Vegas", "Boston", "London", "Tokyo"];
  var defaults = null;
  function defaultCities() {
    if (defaults && defaults.length) return defaults;
    if (!DB.loaded) return [];
    defaults = [];
    DEFAULT_NAMES.forEach(function (n) {
      var nf = fold(n);
      var hit = DB.places.find(function (p) { return p.cat === "city" && p._n === nf && (n === "London" || n === "Tokyo" || p.country === "US"); });
      if (hit) defaults.push(hit);
    });
    return defaults;
  }

  function searchBuiltIn(q, cat, limit) {
    limit = limit || 25;
    var res = [];
    var P = DB.places;
    var i, p;
    if (!q && (cat === "city" || !cat || cat === "all")) return defaultCities().slice(0, limit);
    if (!q) {
      // empty query on ZIPs / Airports: list from the Colorado Springs area first, then file order
      var pool = [];
      for (i = 0; i < P.length; i++) if (P[i].cat === cat) pool.push(P[i]);
      pool.sort(function (a, b) { return haversineKm(38.8339, -104.8214, a.lat, a.lon) - haversineKm(38.8339, -104.8214, b.lat, b.lon); });
      return pool.slice(0, limit);
    }
    var qf = fold(q).replace(/,/g, " ").replace(/\s+/g, " ").trim();
    var tokens = qf.split(" ").filter(Boolean);
    var zipQ = /^\d{3,5}$/.test(qf) ? qf : null;
    var scored = [];
    for (i = 0; i < P.length; i++) {
      p = P[i];
      if (cat === "city" && p.cat !== "city") continue;
      if (cat === "zip" && p.cat !== "zip") continue;
      if (cat === "airport" && p.cat !== "airport") continue;
      var score = 0;
      if (zipQ && p.cat === "zip") {
        if (p.code === zipQ) score = 1000;
        else if (p.code.indexOf(zipQ) === 0) score = 600;
      }
      if (!score && p.cat === "airport" && p._k && p._k === qf) score = 950;
      if (!score) {
        if (p._n === qf) score = p.cat === "zip" ? 680 : 900;
        else if (p._n.indexOf(qf) === 0) score = 700;
        else {
          var ok = true, allPrefix = true, s = 0;
          for (var t = 0; t < tokens.length; t++) {
            var tk = tokens[t];
            var hit = 0;
            if (p._w.indexOf(" " + tk) >= 0) hit = 3;
            if (!hit && p._n.indexOf(tk) >= 0) hit = 1;
            if (!hit && p._rw.indexOf(" " + tk) >= 0) hit = 2;
            if (!hit && (p._c.indexOf(tk) >= 0 && (p._c.indexOf(tk) === 0 || p._c.charAt(p._c.indexOf(tk) - 1) === " "))) hit = 2;
            if (!hit && p._k && p._k.indexOf(tk) === 0) hit = 3;
            if (!hit) { ok = false; break; }
            if (hit < 3) allPrefix = false;
            s += hit;
          }
          if (ok) score = 300 + s * 20 + (allPrefix ? 40 : 0);
        }
      }
      if (!score) continue;
      // prefer cities over ZIP rows with the same name, and bigger places earlier (stable by file order)
      if (p.cat === "city") score += 6;
      if (p.cat === "airport") score += 2;
      scored.push([score, i, p]);
    }
    scored.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; });
    for (i = 0; i < scored.length && res.length < limit; i++) res.push(scored[i][2]);
    return res;
  }

  function matchLocalList(list, q) {
    var qf = fold(q).trim();
    if (!qf) return list.slice();
    return list.filter(function (p) {
      return fold(p.name + " " + (p.full || "") + " " + (p.region || "")).indexOf(qf) >= 0;
    });
  }

  /* extras: { custom: [], recents: [] } */
  function search(q, cat, extras) {
    extras = extras || {};
    var custom = (extras.custom || []).concat(savedAddresses());
    var recents = extras.recents || [];
    q = (q || "").trim();
    if (cat === "recent") return matchLocalList(recents.map(function (r) { return Object.assign({}, r, { recent: true }); }), q).slice(0, 25);
    if (cat === "custom" || cat === "saved") return matchLocalList(custom.map(function (c) { return Object.assign({}, c, { saved: true }); }), q).slice(0, 25);
    if (!q) {
      if (!cat || cat === "all") return custom.slice(0, 6).map(function (c) { return Object.assign({}, c, { saved: true }); }).concat(searchBuiltIn("", "city", 30));
      return searchBuiltIn("", cat, 30);
    }
    var local = (!cat || cat === "all") ? matchLocalList(custom.map(function (c) { return Object.assign({}, c, { saved: true }); }), q).slice(0, 5) : [];
    var built = DB.loaded ? searchBuiltIn(q, cat || "all", 25) : [];
    var seen = {};
    var out = [];
    local.concat(built).forEach(function (p) {
      var k = fold(p.name) + "|" + p.lat.toFixed(3) + "|" + p.lon.toFixed(3);
      if (seen[k]) return;
      seen[k] = 1;
      out.push(p);
    });
    return out.slice(0, 25);
  }

  function resolve(text, extras) {
    var t = fold(text).trim();
    if (!t) return null;
    extras = extras || {};
    var lists = [(extras.custom || []), savedAddresses(), (extras.recents || [])];
    for (var l = 0; l < lists.length; l++) {
      var hit = lists[l].find(function (p) { return fold(p.name) === t; });
      if (hit) return hit;
    }
    if (/^\d{5}$/.test(t) && DB.byZip[t]) return DB.byZip[t];
    if (DB.byIata[t]) return DB.byIata[t];
    var r = search(text, "all", extras);
    if (r.length) {
      var exact = r.find(function (p) { return fold(p.name) === t; });
      return exact || r[0];
    }
    return null;
  }

  function looksLikeAddress(q) {
    q = (q || "").trim();
    if (q.length < 5) return false;
    if (/^\d{5}(-\d{4})?$/.test(q)) return false;
    return /\d/.test(q) || /,/.test(q) || /\b(street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|way|court|ct|place|pl|highway|hwy|parkway|pkwy|circle|cir|terrace|trail)\b\.?/i.test(q);
  }

  /* ---------------- Online lookups (only when online; never throw) ---------------- */
  function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeoutMs || 9000);
    return fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { "Accept": "application/json" } }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).catch(function (e) { clearTimeout(timer); throw e; });
  }

  function shortAddress(display) {
    var parts = String(display || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length <= 3) return parts.join(", ");
    return parts.slice(0, 3).join(", ");
  }

  function lookupAddress(q) {
    if (!isOnline()) return Promise.resolve([]);
    var url = "https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=" + encodeURIComponent(q);
    return fetchJson(url, 9000).then(function (arr) {
      if (!Array.isArray(arr)) return [];
      return arr.map(function (a) {
        var ad = a.address || {};
        var house = [ad.house_number, ad.road].filter(Boolean).join(" ");
        var city = ad.city || ad.town || ad.village || ad.hamlet || ad.county || "";
        var name = house || a.name || shortAddress(a.display_name);
        if (city && name.indexOf(city) < 0) name += ", " + city;
        return {
          name: name, full: a.display_name, region: [ad.state, ad.postcode].filter(Boolean).join(" ") || shortAddress(a.display_name),
          lat: parseFloat(a.lat), lon: parseFloat(a.lon), cat: "address", online: true
        };
      }).filter(function (p) { return isFinite(p.lat) && isFinite(p.lon); });
    }).catch(function () { return []; });
  }

  var MANEUVER = {
    "turn": "Turn", "new name": "Continue", "depart": "Depart", "arrive": "Arrive", "merge": "Merge", "on ramp": "Take ramp", "off ramp": "Take exit",
    "fork": "Keep", "end of road": "Turn", "continue": "Continue", "roundabout": "Enter roundabout", "rotary": "Enter roundabout", "roundabout turn": "At roundabout",
    "notification": "Continue", "exit roundabout": "Exit roundabout", "exit rotary": "Exit rotary"
  };
  function stepText(s) {
    var m = s.maneuver || {};
    var type = m.type || "continue";
    var mod = m.modifier ? m.modifier.replace(/\b\w/g, function (c) { return c.toUpperCase(); }) : "";
    var verb = MANEUVER[type] || "Continue";
    var txt;
    if (type === "depart") txt = "Head " + (mod ? mod.toLowerCase() : "out") + (s.name ? " on " + s.name : "");
    else if (type === "arrive") txt = "Arrive at destination";
    else if (type === "roundabout" || type === "rotary") txt = verb + (m.exit ? ", take exit " + m.exit : "") + (s.name ? " onto " + s.name : "");
    else txt = verb + (mod ? " " + mod.toLowerCase() : "") + (s.name ? " onto " + s.name : "");
    return txt;
  }
  function arrowFor(s) {
    var m = (s.maneuver || {});
    var mod = m.modifier || "";
    if (m.type === "arrive") return "⚑";
    if (m.type === "depart") return "↑";
    if (/roundabout|rotary/.test(m.type || "")) return "⟳";
    if (mod.indexOf("left") >= 0) return mod.indexOf("slight") >= 0 ? "↖" : "↰";
    if (mod.indexOf("right") >= 0) return mod.indexOf("slight") >= 0 ? "↗" : "↱";
    if (mod === "uturn") return "⤵";
    return "↑";
  }

  function fetchRoadRoute(from, to, mode) {
    if (!isOnline()) return Promise.resolve(null);
    var profile = mode === "walking" ? "foot" : mode === "cycling" ? "bike" : "driving";
    var url = "https://router.project-osrm.org/route/v1/" + profile + "/" + from.lon + "," + from.lat + ";" + to.lon + "," + to.lat + "?overview=full&geometries=geojson&steps=true";
    return fetchJson(url, 12000).then(function (d) {
      if (!d || d.code !== "Ok" || !d.routes || !d.routes.length) return null;
      var r = d.routes[0];
      var coords = (r.geometry && r.geometry.coordinates || []).map(function (c) { return [Math.round(c[1] * 1e5) / 1e5, Math.round(c[0] * 1e5) / 1e5]; });
      var steps = [];
      (r.legs || []).forEach(function (leg) {
        (leg.steps || []).forEach(function (s) {
          steps.push({ text: stepText(s), arrow: arrowFor(s), mi: Math.round(s.distance * 0.000621371 * 10) / 10, name: s.name || "" });
        });
      });
      return { source: "osrm", coords: coords, steps: steps, distance_km: Math.round(r.distance / 100) / 10, duration_min: r.duration / 60, savedAt: Date.now() };
    }).catch(function () { return null; });
  }

  /* ---------------- Street packs (tiles) ---------------- */
  function lon2tx(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
  function lat2ty(lat, z) {
    var l = Math.max(-85.05, Math.min(85.05, lat)) * DEG;
    return (1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2 * Math.pow(2, z);
  }
  function tx2lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function ty2lat(y, z) { var n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }

  function packBounds(lat, lon, radiusKm) {
    var dLat = radiusKm / 110.574;
    var dLon = radiusKm / (111.320 * Math.max(0.05, Math.cos(lat * DEG)));
    return { s: Math.max(-85, lat - dLat), n: Math.min(85, lat + dLat), w: Math.max(-180, lon - dLon), e: Math.min(180, lon + dLon) };
  }
  function tilesForBounds(b, z0, z1) {
    var list = [];
    for (var z = z0; z <= z1; z++) {
      var n = Math.pow(2, z);
      var x0 = Math.floor(lon2tx(b.w, z)), x1 = Math.floor(lon2tx(b.e, z));
      var y0 = Math.floor(lat2ty(b.n, z)), y1 = Math.floor(lat2ty(b.s, z));
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) {
        if (y < 0 || y >= n) continue;
        list.push([z, ((x % n) + n) % n, y]);
      }
    }
    return list;
  }
  function tileKey(z, x, y) { return TILE_URL + z + "/" + y + "/" + x; }

  function estimatePack(lat, lon, radiusKm) {
    var tiles = tilesForBounds(packBounds(lat, lon, radiusKm), PACK_MIN_Z, PACK_MAX_Z);
    return { tiles: tiles.length, bytes: tiles.length * 14000 };
  }

  function getPacks() { return lsGet(PACKS_KEY, []); }
  function setPacks(p) { lsSet(PACKS_KEY, p); }

  var downloadState = null;
  function downloadPack(opts, onProgress) {
    var lat = +opts.lat, lon = +opts.lon, radiusKm = +opts.radiusKm || 15;
    var name = opts.name || "Street pack";
    if (!isOnline()) return Promise.resolve({ ok: false, error: "offline" });
    if (!("caches" in window)) return Promise.resolve({ ok: false, error: "nocache" });
    var b = packBounds(lat, lon, radiusKm);
    var tiles = tilesForBounds(b, PACK_MIN_Z, PACK_MAX_Z);
    var done = 0, failed = 0, bytes = 0, cancelled = false;
    downloadState = { cancel: function () { cancelled = true; } };
    return caches.open(TILE_CACHE).then(function (cache) {
      var idx = 0;
      function worker() {
        if (cancelled || idx >= tiles.length) return Promise.resolve();
        var t = tiles[idx++];
        var url = tileKey(t[0], t[1], t[2]);
        return cache.match(url).then(function (hit) {
          if (hit) return null;
          return fetch(url, { mode: "cors", credentials: "omit" }).then(function (res) {
            if (!res || !res.ok) { failed++; return null; }
            return res.clone().blob().then(function (bl) { bytes += bl.size; return cache.put(url, res); });
          }).catch(function () { failed++; });
        }).then(function () {
          done++;
          if (onProgress) onProgress(done, tiles.length);
          return worker();
        });
      }
      var workers = [];
      for (var w = 0; w < 6; w++) workers.push(worker());
      return Promise.all(workers).then(function () {
        downloadState = null;
        if (cancelled) return { ok: false, error: "cancelled", done: done };
        var pack = {
          id: "pk" + Date.now().toString(36), name: name, lat: lat, lon: lon, radiusKm: radiusKm,
          bounds: b, minZ: PACK_MIN_Z, maxZ: PACK_MAX_Z, tileCount: tiles.length, failed: failed,
          bytes: bytes, savedAt: Date.now()
        };
        var packs = getPacks().filter(function (p) { return !(Math.abs(p.lat - lat) < 0.01 && Math.abs(p.lon - lon) < 0.01 && p.radiusKm === radiusKm); });
        packs.unshift(pack);
        setPacks(packs);
        indexPacks();
        return { ok: true, pack: pack, failed: failed };
      });
    }).catch(function () { downloadState = null; return { ok: false, error: "failed" }; });
  }
  function cancelDownload() { if (downloadState) downloadState.cancel(); }

  function deletePack(id) {
    var packs = getPacks();
    var gone = packs.find(function (p) { return p.id === id; });
    packs = packs.filter(function (p) { return p.id !== id; });
    setPacks(packs);
    indexPacks();
    if (!gone || !("caches" in window)) return Promise.resolve();
    // delete tiles that no remaining pack needs
    var keep = {};
    packs.forEach(function (p) { tilesForBounds(p.bounds, p.minZ, p.maxZ).forEach(function (t) { keep[tileKey(t[0], t[1], t[2])] = 1; }); });
    return caches.open(TILE_CACHE).then(function (cache) {
      var dels = tilesForBounds(gone.bounds, gone.minZ, gone.maxZ).map(function (t) { return tileKey(t[0], t[1], t[2]); }).filter(function (u) { return !keep[u]; });
      return Promise.all(dels.map(function (u) { mem.delete(u); return cache.delete(u); }));
    }).catch(function () {});
  }

  /* pack tile index for quick "is this tile in a saved pack" checks */
  var packIndex = null;
  function indexPacks() {
    packIndex = {};
    getPacks().forEach(function (p) {
      tilesForBounds(p.bounds, p.minZ, p.maxZ).forEach(function (t) { packIndex[t[0] + "/" + t[1] + "/" + t[2]] = 1; });
    });
  }

  /* in-memory tile images */
  var mem = new Map(); // url -> { img, state }
  var redrawCb = null, redrawTimer = 0;
  function scheduleRedraw() {
    if (redrawTimer) return;
    redrawTimer = setTimeout(function () { redrawTimer = 0; if (redrawCb) redrawCb(); }, 40);
  }
  function requestTile(z, x, y, allowNetwork) {
    var url = tileKey(z, x, y);
    var e = mem.get(url);
    if (e) return e;
    e = { state: "loading", img: null };
    mem.set(url, e);
    var finish = function (blob) {
      if (!blob) { e.state = "missing"; return; }
      var img = new Image();
      var obj = URL.createObjectURL(blob);
      img.onload = function () { e.img = img; e.state = "ready"; URL.revokeObjectURL(obj); scheduleRedraw(); };
      img.onerror = function () { e.state = "missing"; URL.revokeObjectURL(obj); };
      img.src = obj;
    };
    if (!("caches" in window)) { e.state = "missing"; return e; }
    caches.open(TILE_CACHE).then(function (cache) {
      return cache.match(url).then(function (hit) {
        if (hit) return hit.blob();
        if (!allowNetwork || !isOnline()) return null;
        return fetch(url, { mode: "cors", credentials: "omit" }).then(function (res) {
          if (!res || !res.ok) return null;
          cache.put(url, res.clone()).catch(function () {});
          return res.blob();
        }).catch(function () { return null; });
      });
    }).then(finish).catch(function () { e.state = "missing"; });
    if (mem.size > 900) {
      var k = mem.keys().next().value; mem.delete(k);
    }
    return e;
  }

  /* Draw dark street tiles under routes/pins.
   * view: { w, h, zoom, project(lat, lon) -> {x, y}, unproject(x, y) -> {lat, lon} }
   * Tile zoom is chosen from the on-screen scale (Web Mercator equivalent).
   */
  var attribVisible = false;
  function drawTiles(ctx, view) {
    attribVisible = false;
    if (!view || !view.w || !view.h) return false;
    if (!packIndex) indexPacks();
    var z = Math.round(view.zoom);
    if (z < 9) return false;
    var online = isOnline();
    var hasPacks = Object.keys(packIndex).length > 0;
    if (!online && !hasPacks) return false;
    var tz = Math.max(PACK_MIN_Z, Math.min(PACK_MAX_Z, z));
    // If this area has no pack and we are offline, nothing to draw
    var tl = view.unproject(0, 0), br = view.unproject(view.w, view.h);
    var tr = view.unproject(view.w, 0), bl = view.unproject(0, view.h);
    var north = Math.max(tl.lat, tr.lat), south = Math.min(bl.lat, br.lat);
    var west = Math.min(tl.lon, bl.lon), east = Math.max(tr.lon, br.lon);
    if (east < west) return false;
    var n = Math.pow(2, tz);
    var x0 = Math.floor(lon2tx(west, tz)) - 1, x1 = Math.floor(lon2tx(east, tz)) + 1;
    var y0 = Math.max(0, Math.floor(lat2ty(north, tz)) - 1), y1 = Math.min(n - 1, Math.floor(lat2ty(south, tz)) + 1);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return false;
    var drew = 0;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    try { ctx.filter = "brightness(0.78) contrast(1.12) saturate(0.85)"; } catch (e) {}
    for (var x = x0; x <= x1; x++) {
      for (var y = y0; y <= y1; y++) {
        var wx = ((x % n) + n) % n;
        var inPack = !!packIndex[tz + "/" + wx + "/" + y];
        if (!inPack && !online) continue;
        var e = requestTile(tz, wx, y, online);
        var img = e.state === "ready" ? e.img : null;
        if (!img && tz > PACK_MIN_Z) {
          // fall back to a parent tile from the pack while the exact tile loads
          for (var pz = tz - 1; pz >= PACK_MIN_Z && !img; pz--) {
            var d = tz - pz, px = Math.floor(wx / Math.pow(2, d)), py = Math.floor(y / Math.pow(2, d));
            if (!packIndex[pz + "/" + px + "/" + py] && !online) continue;
            var pe = mem.get(tileKey(pz, px, py));
            if (pe && pe.state === "ready") {
              var sub = 256 / Math.pow(2, d);
              var sx = (wx - px * Math.pow(2, d)) * sub, sy = (y - py * Math.pow(2, d)) * sub;
              drawTileImage(ctx, view, pe.img, sx, sy, sub, tz, x, y);
              drew++;
            } else if (!pe) requestTile(pz, px, py, false);
          }
          continue;
        }
        if (!img) continue;
        drawTileImage(ctx, view, img, 0, 0, 256, tz, x, y);
        drew++;
      }
    }
    ctx.restore();
    attribVisible = drew > 0;
    return drew > 0;
  }
  function drawTileImage(ctx, view, img, sx, sy, sSize, tz, x, y) {
    var latN = ty2lat(y, tz), latS = ty2lat(y + 1, tz);
    var lonW = tx2lon(x, tz), lonE = tx2lon(x + 1, tz);
    var a = view.project(latN, lonW), b = view.project(latS, lonE);
    var dx = a.x, dy = a.y, dw = b.x - a.x, dh = b.y - a.y;
    if (dx > view.w || dy > view.h || dx + dw < 0 || dy + dh < 0) return;
    ctx.drawImage(img, sx, sy, sSize, sSize, dx, dy, dw + 0.6, dh + 0.6);
  }
  function attributionShown() { return attribVisible; }

  /* ---------------- UI: search result rows, street packs drawer, turn list ---------------- */
  var CSS = "" +
    ".bo-packs-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(103,232,249,.35);background:rgba(8,12,21,.78);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#e0f2fe;padding:6px 12px;border-radius:999px;font:600 12px inherit;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.45)}" +
    ".bo-packs-btn:hover{border-color:#67e8f9}" +
    ".bo-packs-fab{position:absolute;z-index:16}" +
    ".bo-drawer{position:absolute;z-index:40;left:12px;right:12px;bottom:12px;max-width:440px;max-height:78%;overflow:auto;background:rgba(9,13,22,.96);border:1px solid rgba(103,232,249,.28);border-radius:20px;padding:16px;color:#e5edf7;box-shadow:0 24px 60px rgba(0,0,0,.7);font-family:inherit}" +
    "@media (min-width:760px){.bo-drawer{left:auto;right:76px;top:16px;bottom:auto;width:400px;max-height:calc(100% - 32px)}}" +
    ".bo-drawer.hidden{display:none}" +
    ".bo-drawer h3{margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em}" +
    ".bo-drawer .bo-sub{margin:4px 0 12px;font-size:12.5px;color:#94a3b8;line-height:1.4}" +
    ".bo-drawer label{display:block;font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.06em;margin:10px 0 5px}" +
    ".bo-drawer input[type=text]{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(5,7,11,.7);color:#f8fafc;font:500 14px inherit}" +
    ".bo-target{font-size:13px;padding:9px 12px;border-radius:12px;background:rgba(56,189,248,.1);border:1px solid rgba(56,189,248,.25);margin-top:6px}" +
    ".bo-radius{display:flex;gap:8px}" +
    ".bo-radius button{flex:1;padding:10px 8px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(17,24,39,.85);color:#cbd5e1;font:600 12.5px inherit;cursor:pointer}" +
    ".bo-radius button.active{border-color:#67e8f9;background:rgba(56,189,248,.2);color:#fff}" +
    ".bo-radius small{display:block;font-weight:500;color:#94a3b8;margin-top:2px}" +
    ".bo-dl{width:100%;margin-top:12px;padding:12px;border-radius:14px;border:0;background:#f8fafc;color:#05070b;font:700 14px inherit;cursor:pointer}" +
    ".bo-dl[disabled]{opacity:.55;cursor:default}" +
    ".bo-prog{height:6px;border-radius:99px;background:rgba(255,255,255,.08);margin-top:10px;overflow:hidden;display:none}" +
    ".bo-prog i{display:block;height:100%;width:0;background:#38bdf8;transition:width .2s}" +
    ".bo-msg{font-size:12px;color:#94a3b8;margin-top:8px;min-height:16px}" +
    ".bo-pack{display:flex;align-items:center;gap:8px;padding:9px 10px;border-radius:12px;background:rgba(17,24,39,.85);border:1px solid rgba(255,255,255,.08);margin-top:6px}" +
    ".bo-pack .bo-pk-main{flex:1;min-width:0;cursor:pointer}" +
    ".bo-pack strong{display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".bo-pack small{color:#94a3b8;font-size:11px}" +
    ".bo-pack button{border:1px solid rgba(255,255,255,.12);background:transparent;color:#cbd5e1;border-radius:9px;padding:5px 9px;font:600 11.5px inherit;cursor:pointer}" +
    ".bo-head{display:flex;justify-content:space-between;align-items:center;gap:8px}" +
    ".bo-close{width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.08);color:#cbd5e1;cursor:pointer}" +
    ".bo-suggest{display:flex;flex-direction:column;gap:4px;margin-top:6px;max-height:150px;overflow:auto}" +
    ".bo-suggest button{text-align:left;border:1px solid rgba(255,255,255,.08);background:rgba(17,24,39,.85);color:#e5edf7;border-radius:10px;padding:7px 10px;font:500 12.5px inherit;cursor:pointer}" +
    ".bo-online-row{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 10px;border-radius:11px;border:1px dashed rgba(103,232,249,.45);background:rgba(56,189,248,.08);color:#e0f2fe;font:600 12.5px inherit;cursor:pointer}" +
    ".bo-sec{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#67e8f9;padding:6px 4px 2px}" +
    ".bo-steps{margin-top:8px;max-height:150px;overflow:auto;border-top:1px solid rgba(255,255,255,.08);padding-top:6px;display:none}" +
    ".bo-steps.open{display:block}" +
    ".bo-step{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;padding:5px 2px;border-bottom:1px solid rgba(255,255,255,.05)}" +
    ".bo-step .a{width:18px;text-align:center;color:#67e8f9;flex:0 0 auto}" +
    ".bo-step .d{margin-left:auto;color:#94a3b8;white-space:nowrap;font-size:11.5px}" +
    ".bo-steps-btn{border:1px solid rgba(103,232,249,.35);background:rgba(56,189,248,.12);color:#e0f2fe;border-radius:999px;padding:5px 10px;font:600 11.5px inherit;cursor:pointer}" +
    ".bo-attrib{position:absolute;left:8px;bottom:4px;z-index:12;font:500 10px inherit;color:rgba(226,232,240,.75);background:rgba(5,7,11,.55);padding:1px 6px;border-radius:6px;pointer-events:none;display:none}" +
    ".bo-attrib.show{display:block}";

  function injectCss() {
    if (document.getElementById("boMapsCss")) return;
    var st = document.createElement("style");
    st.id = "boMapsCss";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function iconFor(p) {
    if (p.recent) return "🕘";
    if (p.saved) return p.cat === "address" ? "🏠" : "★";
    if (p.cat === "airport") return "✈️";
    if (p.cat === "zip") return "📮";
    if (p.cat === "address") return "📍";
    return "🏙️";
  }

  /* Street packs drawer. host: element to append into (map stage). adapter: { getCenter(), getSelection(), jumpTo(lat, lon, radiusKm), toast(msg) } */
  function mountPacksUI(host, adapter, buttonParent, buttonClass) {
    if (!host || document.getElementById("boPacksDrawer")) return;
    injectCss();
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "boPacksBtn";
    btn.className = "bo-packs-btn" + (buttonClass ? " " + buttonClass : "");
    btn.innerHTML = "⬇ Offline Street Packs";
    btn.title = "Download street maps for offline use";
    (buttonParent || host).appendChild(btn);

    var dr = document.createElement("div");
    dr.id = "boPacksDrawer";
    dr.className = "bo-drawer hidden";
    dr.setAttribute("role", "dialog");
    dr.setAttribute("aria-label", "Offline Street Packs");
    dr.innerHTML =
      '<div class="bo-head"><h3>Offline Street Packs</h3><button type="button" class="bo-close" id="boPacksClose" aria-label="Close">✕</button></div>' +
      '<p class="bo-sub">Save real dark street maps for a city or metro once while online. They stay on this device and work in Airplane Mode.</p>' +
      '<label for="boPackSearch">Area</label>' +
      '<input type="text" id="boPackSearch" placeholder="Search a city, town, or ZIP" autocomplete="off">' +
      '<div class="bo-suggest" id="boPackSuggest"></div>' +
      '<div class="bo-target" id="boPackTarget"></div>' +
      '<label>Detail radius</label>' +
      '<div class="bo-radius" id="boPackRadius">' +
      '<button type="button" class="active" data-r="15">City · 15 km<small id="boEstCity"></small></button>' +
      '<button type="button" data-r="30">Metro · 30 km<small id="boEstMetro"></small></button>' +
      '</div>' +
      '<button type="button" class="bo-dl" id="boPackDownload">Download Street Pack</button>' +
      '<div class="bo-prog" id="boPackProg"><i></i></div>' +
      '<div class="bo-msg" id="boPackMsg"></div>' +
      '<label>Saved street packs</label>' +
      '<div id="boPackList"></div>';
    host.appendChild(dr);

    var attrib = document.createElement("div");
    attrib.className = "bo-attrib";
    attrib.id = "boAttrib";
    attrib.textContent = "Esri, HERE, Garmin · © OpenStreetMap contributors";
    host.appendChild(attrib);

    var target = null;
    var radius = 15;
    var downloading = false;

    function setTarget(t) {
      target = t;
      var el = document.getElementById("boPackTarget");
      el.textContent = t ? "📍 " + t.name + "  ·  " + t.lat.toFixed(3) + ", " + t.lon.toFixed(3) : "Move the map or search for an area.";
      updateEstimates();
    }
    function updateEstimates() {
      if (!target) return;
      var c = estimatePack(target.lat, target.lon, 15), m = estimatePack(target.lat, target.lon, 30);
      document.getElementById("boEstCity").textContent = c.tiles + " tiles · ~" + fmtBytes(c.bytes);
      document.getElementById("boEstMetro").textContent = m.tiles + " tiles · ~" + fmtBytes(m.bytes);
    }
    function renderPacks() {
      var list = document.getElementById("boPackList");
      var packs = getPacks();
      if (!packs.length) { list.innerHTML = '<div class="bo-msg">No street packs saved yet.</div>'; return; }
      list.innerHTML = "";
      packs.forEach(function (p) {
        var row = document.createElement("div");
        row.className = "bo-pack";
        row.innerHTML = '<div class="bo-pk-main"><strong>' + esc(p.name) + '</strong><small>' + p.radiusKm + ' km · ' + p.tileCount + ' tiles' + (p.bytes ? ' · ' + fmtBytes(p.bytes) : '') + ' · ' + new Date(p.savedAt).toLocaleDateString() + '</small></div>' +
          '<button type="button" data-act="go">View</button><button type="button" data-act="del">Delete</button>';
        row.querySelector('[data-act="go"]').addEventListener("click", function () { adapter.jumpTo(p.lat, p.lon, p.radiusKm); close(); });
        row.querySelector('[data-act="del"]').addEventListener("click", function () {
          deletePack(p.id).then(function () { renderPacks(); if (adapter.redraw) adapter.redraw(); adapter.toast("Deleted street pack: " + p.name); });
        });
        row.querySelector(".bo-pk-main").addEventListener("click", function () { adapter.jumpTo(p.lat, p.lon, p.radiusKm); close(); });
        list.appendChild(row);
      });
    }
    function open() {
      dr.classList.remove("hidden");
      var sel = adapter.getSelection && adapter.getSelection();
      var c = sel || adapter.getCenter();
      setTarget(c);
      renderPacks();
      document.getElementById("boPackMsg").textContent = isOnline() ? "" : "You are offline — connect once to download new street packs. Saved packs still work.";
    }
    function close() { dr.classList.add("hidden"); }
    btn.addEventListener("click", function () { if (dr.classList.contains("hidden")) open(); else close(); });
    document.getElementById("boPacksClose").addEventListener("click", close);

    var sugTimer = 0;
    document.getElementById("boPackSearch").addEventListener("input", function () {
      var q = this.value;
      clearTimeout(sugTimer);
      sugTimer = setTimeout(function () {
        var box = document.getElementById("boPackSuggest");
        box.innerHTML = "";
        if (!q.trim()) return;
        search(q, "all", {}).slice(0, 6).forEach(function (p) {
          var b = document.createElement("button");
          b.type = "button";
          b.textContent = iconFor(p) + " " + placeLabel(p) + " · " + placeSub(p);
          b.addEventListener("click", function () { setTarget({ name: placeLabel(p), lat: p.lat, lon: p.lon }); box.innerHTML = ""; });
          box.appendChild(b);
        });
      }, 60);
    });
    document.getElementById("boPackRadius").querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        radius = +b.dataset.r;
        document.getElementById("boPackRadius").querySelectorAll("button").forEach(function (x) { x.classList.toggle("active", x === b); });
      });
    });
    document.getElementById("boPackDownload").addEventListener("click", function () {
      if (downloading) { cancelDownload(); return; }
      if (!target) return;
      var msg = document.getElementById("boPackMsg"), prog = document.getElementById("boPackProg"), dl = this;
      if (!isOnline()) { msg.textContent = "You are offline — connect to the internet to download a street pack."; return; }
      downloading = true;
      dl.textContent = "Cancel Download";
      prog.style.display = "block";
      prog.firstChild.style.width = "0%";
      var t = target;
      downloadPack({ name: t.name, lat: t.lat, lon: t.lon, radiusKm: radius }, function (done, total) {
        prog.firstChild.style.width = Math.round(done / total * 100) + "%";
        msg.textContent = "Downloading street tiles… " + done + " / " + total;
      }).then(function (res) {
        downloading = false;
        dl.textContent = "Download Street Pack";
        prog.style.display = "none";
        if (res.ok) {
          msg.textContent = "Saved ✓ " + res.pack.tileCount + " street tiles" + (res.pack.bytes ? " (" + fmtBytes(res.pack.bytes) + ")" : "") + " — available in Airplane Mode.";
          adapter.toast("Street pack saved: " + res.pack.name);
          renderPacks();
          if (adapter.redraw) adapter.redraw();
        } else if (res.error === "cancelled") msg.textContent = "Download cancelled.";
        else msg.textContent = "Could not download the street pack. Check your connection and try again.";
      });
    });
    return { open: open, close: close };
  }

  function updateAttribution() {
    var a = document.getElementById("boAttrib");
    if (a) a.classList.toggle("show", attribVisible);
  }

  window.BlackoutOffline = {
    TILE_CACHE: TILE_CACHE,
    loadPlaces: loadPlaces, onPlaces: onPlaces, countLabel: countLabel,
    db: DB,
    search: search, resolve: resolve, looksLikeAddress: looksLikeAddress,
    placeLabel: placeLabel, placeSub: placeSub, iconFor: iconFor,
    savedAddresses: savedAddresses, saveAddress: saveAddress,
    lookupAddress: lookupAddress, fetchRoadRoute: fetchRoadRoute,
    getCachedRoute: getCachedRoute, cacheRoute: cacheRoute,
    getPacks: getPacks, downloadPack: downloadPack, deletePack: deletePack, estimatePack: estimatePack,
    drawTiles: drawTiles, setRedraw: function (fn) { redrawCb = fn; },
    mountPacksUI: mountPacksUI, updateAttribution: updateAttribution,
    isOnline: isOnline, esc: esc, haversineKm: haversineKm
  };
})();
