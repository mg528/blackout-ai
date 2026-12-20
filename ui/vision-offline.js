/* Blackout Offline Vision Engine — 100% on-device single-threaded WASM (MobileNetV2-INT8)
 * Zero CDN requests, zero SharedArrayBuffer/COOP/COEP required, works in Airplane Mode.
 */
(function (global) {
  "use strict";

  const MODEL_FILE = "mobilenetv2-12-int8.onnx";
  const MODEL_DISPLAY = "MobileNetV2-INT8";
  const INPUT_SIZE = 224;
  const MEAN = [0.485, 0.456, 0.406];
  const STD = [0.229, 0.224, 0.225];

  let ortLoadPromise = null;
  let sessionPromise = null;
  let labelsPromise = null;
  let cachedLoadMs = 0;

  function vendorBaseUrl() {
    return new URL("./vendor/vision/", document.baseURI).href;
  }

  function loadOrtScript() {
    if (global.ort && global.ort.InferenceSession) return Promise.resolve(global.ort);
    if (ortLoadPromise) return ortLoadPromise;
    ortLoadPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = vendorBaseUrl() + "ort.wasm.min.js";
      s.async = true;
      s.onload = function () {
        if (!global.ort) return reject(new Error("ONNX Runtime failed to initialize."));
        global.ort.env.wasm.numThreads = 1;
        global.ort.env.wasm.proxy = false;
        global.ort.env.wasm.wasmPaths = vendorBaseUrl();
        resolve(global.ort);
      };
      s.onerror = function () {
        ortLoadPromise = null;
        reject(new Error("Could not load offline vision engine."));
      };
      document.head.appendChild(s);
    });
    return ortLoadPromise;
  }

  async function loadLabels() {
    if (!labelsPromise) {
      labelsPromise = fetch(vendorBaseUrl() + "imagenet-labels.json").then(function (r) {
        if (!r.ok) throw new Error("Failed to load vision labels (" + r.status + ")");
        return r.json();
      });
    }
    return labelsPromise;
  }

  async function getSession() {
    if (!sessionPromise) {
      sessionPromise = (async function () {
        var ort = await loadOrtScript();
        var t0 = performance.now();
        var sess = await ort.InferenceSession.create(vendorBaseUrl() + MODEL_FILE, {
          executionProviders: ["wasm"]
        });
        cachedLoadMs = Math.round(performance.now() - t0);
        return sess;
      })().catch(function (err) {
        sessionPromise = null;
        throw err;
      });
    }
    return sessionPromise;
  }

  function formatLabel(raw) {
    if (!raw) return "Unknown";
    return String(raw)
      .split(",")[0]
      .trim()
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function inferCategory(raw) {
    var s = String(raw || "").toLowerCase();
    if (/daisy|slipper|sunflower|rose|rapeseed|flower|orchid|tulip|lily|poppy|iris|lotus|corn|ear|acorn|hip|cardoon|artichoke|mushroom|plant|cactus|fern|moss|pot|vase/.test(s)) {
      if (/agaric|gyromitra|stinkhorn|earthstar|hen-of-the-woods|bolete|mushroom|fungus/.test(s)) return "Fungus";
      return "Plant / Flower";
    }
    if (/agaric|gyromitra|stinkhorn|earthstar|hen-of-the-woods|bolete|coral fungus/.test(s)) return "Fungus";
    if (/dog|terrier|retriever|spaniel|hound|shepherd|poodle|beagle|husky|cat|tabby|persian|siamese|tiger|lion|bear|wolf|fox|deer|horse|bird|eagle|owl|hawk|jay|robin|duck|goose|swan|bee|butterfly|monarch|dragonfly|ladybug|spider|snake|frog|turtle|fish|shark|whale|monkey|gorilla|elephant|zebra|giraffe/.test(s)) {
      return "Animal / Wildlife";
    }
    if (/apple|banana|orange|lemon|fig|pineapple|strawberry|pomegranate|broccoli|cabbage|cauliflower|zucchini|cucumber|pepper|mushroom|pizza|burger|burrito|espresso|coffee|bread|bagel|pretzel|ice cream|cake|guacamole/.test(s)) {
      return "Food / Produce";
    }
    if (/car|truck|van|bus|jeep|cab|convertible|minivan|pickup|ambulance|fire engine|bicycle|motorcycle|scooter|airplane|airliner|boat|ship|canoe|kayak|train|locomotive/.test(s)) {
      return "Vehicle";
    }
    return "Object";
  }

  function loadImageElement(source) {
    return new Promise(function (resolve, reject) {
      if (source instanceof HTMLImageElement) {
        if (source.complete && source.naturalWidth > 0) return resolve(source);
        source.onload = function () { resolve(source); };
        source.onerror = function () { reject(new Error("Failed to decode image.")); };
        return;
      }
      var img = new Image();
      var objectUrl = null;
      img.onload = function () {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = function () {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not decode image file."));
      };
      if (typeof source === "string") {
        img.src = source;
      } else if (source instanceof Blob) {
        objectUrl = URL.createObjectURL(source);
        img.src = objectUrl;
      } else {
        reject(new Error("Unsupported image source."));
      }
    });
  }

  function preprocessToTensor(ort, img) {
    var canvas = document.createElement("canvas");
    canvas.width = INPUT_SIZE;
    canvas.height = INPUT_SIZE;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var side = Math.min(w, h);
    var sx = Math.floor((w - side) / 2);
    var sy = Math.floor((h - side) / 2);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, INPUT_SIZE, INPUT_SIZE);
    var pixels = ctx.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;

    var plane = INPUT_SIZE * INPUT_SIZE;
    var data = new Float32Array(3 * plane);
    for (var i = 0; i < plane; i++) {
      var o = i * 4;
      data[i] = (pixels[o] / 255 - MEAN[0]) / STD[0];
      data[plane + i] = (pixels[o + 1] / 255 - MEAN[1]) / STD[1];
      data[2 * plane + i] = (pixels[o + 2] / 255 - MEAN[2]) / STD[2];
    }
    return new ort.Tensor("float32", data, [1, 3, INPUT_SIZE, INPUT_SIZE]);
  }

  async function classifyImage(source, opts) {
    var topK = (opts && opts.topK) || 5;
    var results = await Promise.all([getSession(), loadLabels(), loadImageElement(source)]);
    var session = results[0];
    var labels = results[1];
    var img = results[2];

    var ort = global.ort;
    var tensor = preprocessToTensor(ort, img);
    var inputName = session.inputNames[0];
    var outputName = session.outputNames[0];

    var t0 = performance.now();
    var feeds = {};
    feeds[inputName] = tensor;
    var outMap = await session.run(feeds);
    var inferMs = Math.round(performance.now() - t0);

    var logits = outMap[outputName].data;
    var maxL = -Infinity;
    for (var i = 0; i < logits.length; i++) {
      if (logits[i] > maxL) maxL = logits[i];
    }
    var exps = new Float64Array(logits.length);
    var sumExp = 0;
    for (var j = 0; j < logits.length; j++) {
      var e = Math.exp(logits[j] - maxL);
      exps[j] = e;
      sumExp += e;
    }

    var ranked = [];
    for (var k = 0; k < logits.length; k++) {
      ranked.push({ idx: k, prob: exps[k] / sumExp });
    }
    ranked.sort(function (a, b) { return b.prob - a.prob; });

    var predictions = ranked.slice(0, topK).map(function (item) {
      var raw = labels[item.idx] || ("Class #" + item.idx);
      return {
        label: formatLabel(raw),
        rawLabel: raw,
        confidence: item.prob,
        pct: Math.max(1, Math.round(item.prob * 100)),
        category: inferCategory(raw)
      };
    });

    return {
      predictions: predictions,
      inferMs: inferMs,
      loadMs: cachedLoadMs,
      model: MODEL_DISPLAY
    };
  }

  async function fileToDataUrl(fileOrBlob, maxDim) {
    var limit = maxDim || 640;
    var img = await loadImageElement(fileOrBlob);
    var w = img.naturalWidth || img.width || 1;
    var h = img.naturalHeight || img.height || 1;
    var scale = Math.min(1, limit / Math.max(w, h));
    var tw = Math.max(1, Math.round(w * scale));
    var th = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, tw, th);
    return canvas.toDataURL("image/jpeg", 0.86);
  }

  function formatPromptContext(result) {
    if (!result || !result.predictions || !result.predictions.length) return "";
    var top3 = result.predictions.slice(0, 3).map(function (p, i) {
      return (i + 1) + ". " + p.label + " (" + p.pct + "% confidence, " + p.category + ")";
    }).join("\n");
    return (
      "[On-device offline visual identification result (" + result.model + ", " + result.inferMs + " ms):\n" +
      top3 + "\n]\n" +
      "Using this on-device photo identification, give a concise, practical, helpful response to the user's request."
    );
  }

  function renderResultCardHtml(result, escFn) {
    var esc = escFn || function (s) {
      return String(s || "").replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    };
    if (!result || !result.predictions || !result.predictions.length) return "";
    var top3 = result.predictions.slice(0, 3);
    var primary = top3[0];
    var rowsHtml = top3.map(function (p, idx) {
      var barW = Math.max(3, Math.min(100, Math.round(p.confidence * 100)));
      return (
        '<div class="vision-row' + (idx === 0 ? " top" : "") + '">' +
          '<div class="vision-row-head">' +
            '<span class="vision-label">' + esc(p.label) + '</span>' +
            '<span class="vision-pct">' + esc(p.pct + "%") + '</span>' +
          '</div>' +
          '<div class="vision-bar"><div class="vision-bar-fill" style="width:' + barW + '%"></div></div>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="vision-card" data-top-label="' + esc(primary.label) + '" data-top-pct="' + esc(String(primary.pct)) + '">' +
        '<div class="vision-card-head">' +
          '<span class="vision-badge">Offline Visual ID</span>' +
          '<span class="vision-cat">' + esc(primary.category) + '</span>' +
        '</div>' +
        '<div class="vision-rows">' + rowsHtml + '</div>' +
        '<div class="vision-foot">Identified locally on-device · 0 bytes sent · ' + esc(String(result.inferMs)) + ' ms</div>' +
      '</div>'
    );
  }

  global.BlackoutVision = {
    classifyImage: classifyImage,
    fileToDataUrl: fileToDataUrl,
    formatPromptContext: formatPromptContext,
    renderResultCardHtml: renderResultCardHtml,
    MODEL_FILE: MODEL_FILE,
    MODEL_DISPLAY: MODEL_DISPLAY
  };
})(window);
