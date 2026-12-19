/**
 * Texas Food Banks & Shelters — Two-Color Overlap Map
 * Zero-build vanilla JS + MapLibre GL JS.
 *
 * Data flow:
 *   1. Try fetch('./data.json').
 *   2. If that fails (e.g. the page was opened directly via file://, where browsers
 *      block fetch of local files), fall back to ./data.js, which defines
 *      window.TEXAS_DATA with the same contents.
 *   3. If both fail, show a helpful error with the local-server command.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------
  var COLORS = { food_bank: "#0EA5E9", shelter: "#EA580C" };
  var BASEMAP_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
  var TEXAS_CENTER = [-99.3, 31.2];
  var TEXAS_ZOOM = 5.2;
  var TARRANT_CENTER = [-97.29, 32.79];
  var TARRANT_ZOOM = 9.6;
  var PITCH_3D = 50;

  // Texas Triangle vertices: Dallas–Fort Worth ↔ Houston ↔ San Antonio.
  // DFW uses the midpoint between downtown Dallas and downtown Fort Worth.
  var TRIANGLE = [
    { name: "Dallas–Fort Worth", lngLat: [-97.064, 32.766] },
    { name: "Houston", lngLat: [-95.3698, 29.7604] },
    { name: "San Antonio", lngLat: [-98.4936, 29.4241] },
  ];

  var REGION_ORDER = [
    "Dallas–Fort Worth", "North Texas", "Houston / Gulf Coast", "Austin / Central Texas", "San Antonio",
    "El Paso & West Texas", "Panhandle & South Plains", "Rio Grande Valley / South Texas", "Coastal Bend",
    "East & Southeast Texas",
  ];

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  var state = {
    data: null,
    locations: [],
    layer: "Both",
    region: "All regions",
    query: "",
    triangle: false,
    tilted: false,
    selectedId: null,
    defaults: null,      // pristine copy of the default data.json
    customized: false,   // true when localStorage holds user changes
    editingId: null,     // id being edited in the Add/Edit dialog (null = adding)
    picking: false,      // "Pick on map" mode
    pendingImport: null, // validated locations waiting for the import dialog
  };

  var map = null;
  var markers = {}; // id -> { marker, el }
  var popup = null;
  var mapReady = false;

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(url || "") ? url : "#";
  }

  function kindClass(loc) { return loc.category === "food_bank" ? "food" : "shelter"; }

  function showError(title, messageHtml) {
    var box = $("map-error");
    box.innerHTML = '<div class="box"><h2>' + escapeHtml(title) + "</h2>" + messageHtml + "</div>";
    box.hidden = false;
    $("map-status").textContent = "Unavailable";
  }

  // ---------------------------------------------------------------------------
  // Data loading
  // ---------------------------------------------------------------------------
  function loadFallbackScript() {
    return new Promise(function (resolve, reject) {
      if (window.TEXAS_DATA) return resolve(window.TEXAS_DATA);
      var s = document.createElement("script");
      s.src = "./data.js";
      s.onload = function () {
        window.TEXAS_DATA ? resolve(window.TEXAS_DATA) : reject(new Error("data.js loaded but window.TEXAS_DATA is missing"));
      };
      s.onerror = function () { reject(new Error("Could not load data.js")); };
      document.head.appendChild(s);
    });
  }

  function loadData() {
    return fetch("./data.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status + " while loading data.json");
        return res.json();
      })
      .catch(function (err) {
        console.warn("fetch('./data.json') failed, trying data.js fallback:", err);
        return loadFallbackScript();
      });
  }

  // ---------------------------------------------------------------------------
  // Filtering
  // ---------------------------------------------------------------------------
  function inRegion(loc) {
    if (state.region === "All regions") return true;
    if (state.region === "Tarrant County (Zoom)") return loc.tarrantCounty === true;
    return loc.region === state.region;
  }

  function matchesQuery(loc, q) {
    if (!q) return true;
    var hay = [loc.name, loc.city, loc.county + " County", loc.region, loc.categoryLabel, loc.typeLabel, loc.address]
      .join(" ")
      .toLowerCase();
    return hay.indexOf(q) !== -1;
  }

  function filteredLocations() {
    var q = state.query.trim().toLowerCase();
    return state.locations.filter(function (loc) {
      if (state.layer === "Food Banks" && loc.category !== "food_bank") return false;
      if (state.layer === "Shelters" && loc.category !== "shelter") return false;
      return inRegion(loc) && matchesQuery(loc, q);
    });
  }

  function sortLocations(list) {
    return list.slice().sort(function (a, b) {
      var ra = REGION_ORDER.indexOf(a.region), rb = REGION_ORDER.indexOf(b.region);
      if (ra !== rb) return ra - rb;
      if (a.category !== b.category) return a.category === "food_bank" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  // ---------------------------------------------------------------------------
  // Detail / popup markup
  // ---------------------------------------------------------------------------
  function detailHtml(loc, compact) {
    var cls = kindClass(loc);
    var html = '<div class="' + (compact ? "popup" : "detail") + '">';
    html += '<span class="popup-badge ' + cls + '">' + escapeHtml(loc.categoryLabel) + "</span>";
    html += "<h3>" + escapeHtml(loc.name) + "</h3>";
    if (compact) {
      html += "<p>" + escapeHtml(loc.typeLabel) + "</p>";
      html += "<p>" + escapeHtml(loc.address) + "</p>";
      html += '<p class="muted">' + escapeHtml(loc.county) + " County · " + escapeHtml(loc.region) + "</p>";
      html += '<p><a href="#" data-detail-id="' + escapeHtml(loc.id) + '">Show full details →</a></p>';
    } else {
      html += '<dl class="detail-grid">';
      html += "<dt>Type</dt><dd>" + escapeHtml(loc.typeLabel) + "</dd>";
      html += "<dt>Address</dt><dd>" + escapeHtml(loc.address) + "</dd>";
      html += "<dt>County</dt><dd>" + escapeHtml(loc.county) + " County</dd>";
      html += "<dt>Region</dt><dd>" + escapeHtml(loc.region) + "</dd>";
      if (loc.phone) html += "<dt>Phone</dt><dd>" + escapeHtml(loc.phone) + "</dd>";
      if (loc.details) html += "<dt>Details</dt><dd>" + escapeHtml(loc.details) + "</dd>";
      html += "</dl>";
      html += '<div class="detail-actions">';
      if (loc.url) html += '<a class="detail-link" href="' + escapeHtml(safeUrl(loc.url)) + '" target="_blank" rel="noopener">Official website ↗</a>';
      html += '<button type="button" class="detail-link" data-edit-id="' + escapeHtml(loc.id) + '">✎ Edit</button>';
      html += '<button type="button" class="detail-link danger" data-delete-id="' + escapeHtml(loc.id) + '">🗑 Delete</button>';
      html += "</div>";
    }
    html += "</div>";
    return html;
  }

  function renderDetail() {
    var panel = $("detail-panel");
    var loc = state.locations.find(function (l) { return l.id === state.selectedId; });
    if (!loc) {
      panel.innerHTML = '<p class="muted">Select a marker or a directory entry to see its details.</p>';
      return;
    }
    panel.innerHTML = detailHtml(loc, false);
  }

  function renderDirectory(list) {
    var ul = $("directory");
    var food = list.filter(function (l) { return l.category === "food_bank"; }).length;
    var shelter = list.length - food;
    $("list-count").textContent = food + " food · " + shelter + " shelter" + (shelter === 1 ? "" : "s");
    $("map-status").textContent = "Showing " + food + " food location" + (food === 1 ? "" : "s") + " and " +
      shelter + " shelter" + (shelter === 1 ? "" : "s");

    if (!list.length) {
      ul.innerHTML = '<li class="empty">No locations match these filters. Try Reset.</li>';
      return;
    }
    ul.innerHTML = sortLocations(list).map(function (loc) {
      var active = loc.id === state.selectedId ? " active" : "";
      return '<li><button type="button" class="' + active.trim() + '" data-id="' + escapeHtml(loc.id) + '">' +
        '<span class="dot ' + kindClass(loc) + '"></span>' +
        '<span><span class="name">' + escapeHtml(loc.name) + "</span>" +
        '<span class="meta">' + escapeHtml(loc.categoryLabel) + " · " + escapeHtml(loc.city) + " · " +
        escapeHtml(loc.county) + " County</span></span></button></li>";
    }).join("");
  }

  // ---------------------------------------------------------------------------
  // Map
  // ---------------------------------------------------------------------------
  function initMap() {
    if (typeof maplibregl === "undefined") {
      showError("Map library failed to load",
        "<p>MapLibre GL JS could not be loaded from the CDN. Check your internet connection, or self-host " +
        "<code>maplibre-gl.js</code> and <code>maplibre-gl.css</code>.</p>");
      return;
    }
    map = new maplibregl.Map({
      container: "map",
      style: BASEMAP_STYLE,
      center: TEXAS_CENTER,
      zoom: TEXAS_ZOOM,
      pitch: 0,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    map.on("load", function () {
      mapReady = true;
      addTriangleLayers();
      buildMarkers();
      applyFilters(false);
    });

    map.on("error", function (e) {
      console.warn("Map error:", e && e.error);
    });

    map.on("click", function (e) {
      if (state.picking) finishPick(e.lngLat.lng, e.lngLat.lat);
    });
  }

  function addTriangleLayers() {
    var ring = TRIANGLE.map(function (v) { return v.lngLat; });
    ring.push(TRIANGLE[0].lngLat);
    map.addSource("texas-triangle", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: ring } },
          { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } },
        ].concat(TRIANGLE.map(function (v) {
          return { type: "Feature", properties: { name: v.name }, geometry: { type: "Point", coordinates: v.lngLat } };
        })),
      },
    });
    var vis = state.triangle ? "visible" : "none";
    map.addLayer({
      id: "triangle-fill", type: "fill", source: "texas-triangle",
      filter: ["==", ["geometry-type"], "Polygon"],
      layout: { visibility: vis },
      paint: { "fill-color": "#a78bfa", "fill-opacity": 0.08 },
    });
    map.addLayer({
      id: "triangle-glow", type: "line", source: "texas-triangle",
      filter: ["==", ["geometry-type"], "LineString"],
      layout: { visibility: vis, "line-join": "round" },
      paint: { "line-color": "#a78bfa", "line-width": 8, "line-blur": 6, "line-opacity": 0.45 },
    });
    map.addLayer({
      id: "triangle-line", type: "line", source: "texas-triangle",
      filter: ["==", ["geometry-type"], "LineString"],
      layout: { visibility: vis, "line-join": "round" },
      paint: { "line-color": "#c4b5fd", "line-width": 2, "line-dasharray": [3, 2] },
    });
    map.addLayer({
      id: "triangle-labels", type: "symbol", source: "texas-triangle",
      filter: ["==", ["geometry-type"], "Point"],
      layout: {
        visibility: vis,
        "text-field": ["get", "name"],
        "text-size": 12,
        "text-offset": [0, 1.3],
        "text-anchor": "top",
        "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
      },
      paint: { "text-color": "#ddd6fe", "text-halo-color": "#070b14", "text-halo-width": 1.5 },
    });
  }

  function setTriangleVisible(on) {
    if (!mapReady) return;
    ["triangle-fill", "triangle-glow", "triangle-line", "triangle-labels"].forEach(function (id) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    });
  }

  function buildMarkers() {
    state.locations.forEach(function (loc) {
      var el = document.createElement("div");
      el.className = "marker " + kindClass(loc);
      el.title = loc.name;
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", loc.name);
      el.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (state.picking) { finishPick(loc.lon, loc.lat); return; }
        selectLocation(loc.id, { fly: false, openPopup: true });
      });
      var marker = new maplibregl.Marker({ element: el }).setLngLat([loc.lon, loc.lat]).addTo(map);
      markers[loc.id] = { marker: marker, el: el };
    });
  }

  function rebuildMarkers() {
    Object.keys(markers).forEach(function (id) { markers[id].marker.remove(); });
    markers = {};
    if (map && typeof maplibregl !== "undefined") buildMarkers();
    if (popup) { popup.remove(); popup = null; }
  }

  function openPopup(loc) {
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ offset: 16, closeButton: true, maxWidth: "320px" })
      .setLngLat([loc.lon, loc.lat])
      .setHTML(detailHtml(loc, true))
      .addTo(map);
    var link = popup.getElement().querySelector("[data-detail-id]");
    if (link) {
      link.addEventListener("click", function (ev) {
        ev.preventDefault();
        $("detail-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }

  function selectLocation(id, opts) {
    opts = opts || {};
    state.selectedId = id;
    var loc = state.locations.find(function (l) { return l.id === id; });
    Object.keys(markers).forEach(function (mid) {
      markers[mid].el.classList.toggle("selected", mid === id);
    });
    renderDetail();
    var active = document.querySelector('#directory button[data-id="' + id + '"]');
    document.querySelectorAll("#directory button").forEach(function (b) { b.classList.remove("active"); });
    if (active) {
      active.classList.add("active");
      if (opts.scrollList) active.scrollIntoView({ block: "nearest" });
    }
    if (loc && map) {
      if (opts.fly) {
        map.flyTo({ center: [loc.lon, loc.lat], zoom: Math.max(map.getZoom(), 10), speed: 1.2 });
      }
      if (opts.openPopup) openPopup(loc);
    }
  }

  function fitTo(list) {
    if (!map) return;
    var pitch = state.tilted ? PITCH_3D : 0;
    if (state.region === "Tarrant County (Zoom)") {
      map.easeTo({ center: TARRANT_CENTER, zoom: TARRANT_ZOOM, pitch: pitch, duration: 900 });
      return;
    }
    if (state.region === "All regions" && !state.query.trim()) {
      map.easeTo({ center: TEXAS_CENTER, zoom: TEXAS_ZOOM, pitch: pitch, duration: 900 });
      return;
    }
    if (!list.length) return;
    var bounds = new maplibregl.LngLatBounds();
    list.forEach(function (l) { bounds.extend([l.lon, l.lat]); });
    map.fitBounds(bounds, { padding: 70, maxZoom: 11, pitch: pitch, duration: 900 });
  }

  // ---------------------------------------------------------------------------
  // Apply filters to markers, directory, status and camera
  // ---------------------------------------------------------------------------
  function applyFilters(moveCamera) {
    var list = filteredLocations();
    var visible = {};
    list.forEach(function (l) { visible[l.id] = true; });

    Object.keys(markers).forEach(function (id) {
      markers[id].el.style.display = visible[id] ? "" : "none";
    });

    // Drop the selection if it is filtered out.
    if (state.selectedId && !visible[state.selectedId]) {
      state.selectedId = null;
      if (popup) { popup.remove(); popup = null; }
      Object.keys(markers).forEach(function (id) { markers[id].el.classList.remove("selected"); });
    }

    renderDirectory(list);
    renderDetail();
    if (moveCamera) fitTo(list);
  }

  // ---------------------------------------------------------------------------
  // Controls
  // ---------------------------------------------------------------------------
  function populateRegions() {
    var select = $("region-filter");
    var regions = (state.data.metadata && state.data.metadata.regions) || REGION_ORDER;
    regions.forEach(function (r) {
      var opt = document.createElement("option");
      opt.value = r;
      opt.textContent = r;
      select.appendChild(opt);
    });
  }

  function setLayerButtons() {
    document.querySelectorAll("#layer-toggle button").forEach(function (b) {
      var on = b.getAttribute("data-layer") === state.layer;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function bindControls() {
    document.querySelectorAll("#layer-toggle button").forEach(function (b) {
      b.addEventListener("click", function () {
        state.layer = b.getAttribute("data-layer");
        setLayerButtons();
        applyFilters(false);
      });
    });

    $("region-filter").addEventListener("change", function (e) {
      state.region = e.target.value;
      applyFilters(true);
    });

    $("search-box").addEventListener("input", function (e) {
      state.query = e.target.value;
      applyFilters(true);
    });

    $("triangle-toggle").addEventListener("click", function () {
      state.triangle = !state.triangle;
      this.setAttribute("aria-pressed", state.triangle ? "true" : "false");
      $("legend-triangle").hidden = !state.triangle;
      setTriangleVisible(state.triangle);
    });

    $("view-toggle").addEventListener("click", function () {
      state.tilted = !state.tilted;
      this.setAttribute("aria-pressed", state.tilted ? "true" : "false");
      this.textContent = state.tilted ? "3D Tilted View" : "2D View";
      if (map) map.easeTo({ pitch: state.tilted ? PITCH_3D : 0, bearing: state.tilted ? -12 : 0, duration: 800 });
    });

    $("reset-btn").addEventListener("click", function () {
      state.layer = "Both";
      state.region = "All regions";
      state.query = "";
      state.selectedId = null;
      $("region-filter").value = "All regions";
      $("search-box").value = "";
      setLayerButtons();
      if (popup) { popup.remove(); popup = null; }
      applyFilters(true);
    });

    $("directory").addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-id]");
      if (!btn) return;
      selectLocation(btn.getAttribute("data-id"), { fly: true, openPopup: true });
    });
  }


  // ---------------------------------------------------------------------------
  // Data management: Add / Edit / Delete / Import / Export / Reset (localStorage)
  // ---------------------------------------------------------------------------
  var STORAGE_KEY = "tx-foodbanks-shelters-map:data:v1";

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function readStorage() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.locations)) return null;
      return parsed;
    } catch (e) {
      console.warn("Could not read saved data:", e);
      return null;
    }
  }

  function saveStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        savedAt: new Date().toISOString(),
        metadata: state.data.metadata || {},
        locations: state.locations,
      }));
      state.customized = true;
    } catch (e) {
      console.warn("Could not save to localStorage:", e);
      toast("Changes applied, but this browser could not save them (storage blocked or full). Use Export JSON to keep them.");
    }
    updateDataBadge();
  }

  function updateDataBadge() {
    var b = $("data-badge");
    if (b) b.hidden = !state.customized;
  }

  function updateHeaderCounts() {
    var food = state.locations.filter(function (l) { return l.category === "food_bank"; }).length;
    $("count-food").textContent = food;
    $("count-shelter").textContent = state.locations.length - food;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 4500);
  }

  function slug(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "location";
  }

  function uniqueId(base) {
    var id = base, n = 2;
    while (state.locations.some(function (l) { return l.id === id; })) id = base + "-" + (n++);
    return id;
  }

  // Apply a new locations array to state, markers, counts and filters.
  function commitLocations(locations, message) {
    state.locations = locations;
    state.data.locations = locations;
    saveStorage();
    updateHeaderCounts();
    rebuildMarkers();
    applyFilters(false);
    if (message) toast(message);
  }

  function knownRegions() {
    var regions = ((state.defaults && state.defaults.metadata && state.defaults.metadata.regions) || REGION_ORDER).slice();
    state.locations.forEach(function (l) { if (l.region && regions.indexOf(l.region) === -1) regions.push(l.region); });
    return regions;
  }

  function populateFormRegions() {
    var sel = $("f-region");
    sel.innerHTML = knownRegions().map(function (r) {
      return '<option value="' + escapeHtml(r) + '">' + escapeHtml(r) + "</option>";
    }).join("");
  }

  // Keep the Region filter in sync if imported data introduces new regions.
  function refreshRegionFilter() {
    var sel = $("region-filter");
    var current = sel.value;
    sel.innerHTML = '<option value="All regions">All regions</option><option value="Tarrant County (Zoom)">Tarrant County (Zoom)</option>' +
      knownRegions().map(function (r) { return '<option value="' + escapeHtml(r) + '">' + escapeHtml(r) + "</option>"; }).join("");
    var ok = Array.prototype.some.call(sel.options, function (o) { return o.value === current; });
    sel.value = ok ? current : "All regions";
    state.region = sel.value;
  }

  // ----- Add / Edit dialog -----
  function openEditor(loc) {
    state.editingId = loc ? loc.id : null;
    populateFormRegions();
    $("add-title").textContent = loc ? "Edit Location" : "Add Location";
    $("add-save").textContent = loc ? "Save changes" : "Save location";
    $("f-name").value = loc ? loc.name : "";
    $("f-category").value = loc ? loc.category : "food_bank";
    $("f-region").value = loc ? loc.region : knownRegions()[0];
    if (loc && $("f-region").value !== loc.region) {
      var o = document.createElement("option");
      o.value = loc.region;
      o.textContent = loc.region;
      $("f-region").appendChild(o);
      $("f-region").value = loc.region;
    }
    $("f-city").value = loc ? loc.city : "";
    $("f-county").value = loc ? loc.county : "";
    $("f-address").value = loc ? loc.address : "";
    $("f-lat").value = loc ? loc.lat : "";
    $("f-lon").value = loc ? loc.lon : "";
    $("f-phone").value = loc && loc.phone ? loc.phone : "";
    $("f-url").value = loc && loc.url ? loc.url : "";
    $("f-details").value = loc ? (loc.details || "") : "";
    $("f-tarrant").checked = loc ? !!loc.tarrantCounty : false;
    showFormError("add-error", "");
    var dlg = $("add-dialog");
    if (!dlg.open) dlg.showModal();
  }

  function closeEditor() {
    var dlg = $("add-dialog");
    if (dlg.open) dlg.close();
    state.editingId = null;
  }

  function showFormError(id, msg) {
    var el = $(id);
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function readEditorForm() {
    var errors = [];
    var v = function (id) { return $(id).value.trim(); };
    var name = v("f-name"), city = v("f-city"), county = v("f-county").replace(/\s+County$/i, ""), address = v("f-address");
    var lat = $("f-lat").value.trim() === "" ? NaN : parseFloat($("f-lat").value);
    var lon = $("f-lon").value.trim() === "" ? NaN : parseFloat($("f-lon").value);
    var url = v("f-url");
    if (!name) errors.push("Name is required.");
    if (!city) errors.push("City is required.");
    if (!county) errors.push("County is required.");
    if (!address) errors.push("Street address is required.");
    if (!isFinite(lat) || lat < -90 || lat > 90) errors.push("Latitude must be a number between -90 and 90.");
    if (!isFinite(lon) || lon < -180 || lon > 180) errors.push("Longitude must be a number between -180 and 180.");
    if (url && !/^https?:\/\//i.test(url)) errors.push("Website must start with http:// or https://.");
    if (errors.length) return { errors: errors };
    return {
      errors: [],
      values: {
        category: $("f-category").value === "shelter" ? "shelter" : "food_bank",
        name: name, city: city, county: county, region: $("f-region").value, address: address,
        lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6,
        phone: v("f-phone") || null, url: url || "", details: v("f-details"),
        tarrantCounty: $("f-tarrant").checked || /^tarrant$/i.test(county),
      },
    };
  }

  function saveEditor(ev) {
    ev.preventDefault();
    var res = readEditorForm();
    if (res.errors.length) { showFormError("add-error", res.errors.join("\n")); return; }
    var val = res.values;
    var list = state.locations.slice();
    var savedId;
    if (state.editingId) {
      var idx = -1;
      for (var i = 0; i < list.length; i++) if (list[i].id === state.editingId) idx = i;
      if (idx === -1) { showFormError("add-error", "This location no longer exists."); return; }
      var prev = list[idx];
      var updated = Object.assign({}, prev, val);
      updated.categoryLabel = val.category === "food_bank" ? "Food Bank / Pantry Hub" : "Shelter";
      if (prev.category !== val.category) updated.typeLabel = updated.categoryLabel + " (edited)";
      list[idx] = updated;
      savedId = prev.id;
    } else {
      var label = val.category === "food_bank" ? "Food Bank / Pantry Hub" : "Shelter";
      var rec = {
        id: uniqueId("custom-" + (val.category === "food_bank" ? "food-" : "shelter-") + slug(val.name)),
        category: val.category,
        categoryLabel: label,
        name: val.name,
        typeLabel: label + " (added by user)",
        city: val.city,
        county: val.county,
        region: val.region,
        address: val.address,
        lat: val.lat,
        lon: val.lon,
        phone: val.phone,
        details: val.details,
        url: val.url,
        tarrantCounty: val.tarrantCounty,
        addedForTarrantZoom: false,
        userAdded: true,
      };
      list.push(rec);
      savedId = rec.id;
    }
    var wasEdit = !!state.editingId;
    $("add-dialog").close();
    state.editingId = null;
    // Make sure the saved location is visible.
    state.layer = "Both"; setLayerButtons();
    state.query = ""; $("search-box").value = "";
    state.region = "All regions";
    refreshRegionFilter();
    commitLocations(list, (wasEdit ? "Updated " : "Added ") + val.name + ". Saved in this browser.");
    selectLocation(savedId, { fly: true, openPopup: false });
  }

  function deleteLocation(id) {
    var loc = state.locations.find(function (l) { return l.id === id; });
    if (!loc) return;
    if (!confirm('Delete "' + loc.name + '" from the map?\n\nThis only changes your copy in this browser. "Reset data" restores the default 64 locations.')) return;
    if (popup) { popup.remove(); popup = null; }
    state.selectedId = null;
    commitLocations(state.locations.filter(function (l) { return l.id !== id; }), "Deleted " + loc.name + ".");
  }

  // ----- Pick on map -----
  function startPick() {
    if (!map) { showFormError("add-error", "The map is not ready yet."); return; }
    $("add-dialog").close();
    state.picking = true;
    document.body.classList.add("picking");
    $("pick-banner").hidden = false;
    $("map").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function finishPick(lon, lat) {
    state.picking = false;
    document.body.classList.remove("picking");
    $("pick-banner").hidden = true;
    if (typeof lat === "number") {
      $("f-lat").value = (Math.round(lat * 1e6) / 1e6).toFixed(6);
      $("f-lon").value = (Math.round(lon * 1e6) / 1e6).toFixed(6);
    }
    var dlg = $("add-dialog");
    if (!dlg.open) dlg.showModal();
  }

  // ----- Import -----
  function normalizeCategory(raw) {
    var c = String(raw == null ? "" : raw).toLowerCase();
    if (/shelter|homeless/.test(c)) return "shelter";
    if (/food|pantry|bank|hub/.test(c)) return "food_bank";
    return null;
  }

  function validateImport(json) {
    var arr = Array.isArray(json) ? json : (json && Array.isArray(json.locations) ? json.locations : null);
    if (!arr) throw new Error("Expected an object with a 'locations' array (the repo's data.json format) or a plain array of locations.");
    if (!arr.length) throw new Error("The file contains no locations.");
    var out = [], problems = [], seen = {};
    arr.forEach(function (r, i) {
      var n = i + 1;
      if (!r || typeof r !== "object") { problems.push("Item " + n + ": not an object."); return; }
      var cat = normalizeCategory(r.category || r.kind || r.categoryLabel);
      var lat = typeof r.lat === "string" ? parseFloat(r.lat) : r.lat;
      var lonRaw = r.lon != null ? r.lon : r.lng;
      var lon = typeof lonRaw === "string" ? parseFloat(lonRaw) : lonRaw;
      var errs = [];
      if (!r.name || typeof r.name !== "string") errs.push("missing name");
      if (!cat) errs.push('unknown category (use "food_bank" or "shelter")');
      if (typeof lat !== "number" || !isFinite(lat) || lat < -90 || lat > 90) errs.push("invalid lat");
      if (typeof lon !== "number" || !isFinite(lon) || lon < -180 || lon > 180) errs.push("invalid lon");
      if (errs.length) { problems.push("Item " + n + " (" + (r.name || "unnamed") + "): " + errs.join(", ") + "."); return; }
      var label = cat === "food_bank" ? "Food Bank / Pantry Hub" : "Shelter";
      var county = String(r.county || "").replace(/\s+County$/i, "");
      var id = r.id ? String(r.id) : "import-" + (cat === "food_bank" ? "food-" : "shelter-") + slug(r.name);
      while (seen[id]) id = id + "-2";
      seen[id] = true;
      var rec = {
        id: id,
        category: cat,
        categoryLabel: r.categoryLabel ? String(r.categoryLabel) : label,
        name: String(r.name),
        typeLabel: r.typeLabel ? String(r.typeLabel) : label,
        city: r.city ? String(r.city) : "",
        county: county,
        region: r.region ? String(r.region) : (r.area ? String(r.area) : "Other"),
        address: r.address ? String(r.address) : "",
        lat: lat,
        lon: lon,
        phone: r.phone ? String(r.phone) : null,
        details: r.details ? String(r.details) : (r.detail ? String(r.detail) : ""),
        url: r.url && /^https?:\/\//i.test(r.url) ? String(r.url) : "",
        tarrantCounty: r.tarrantCounty === true || r.tarrant === true || /^tarrant$/i.test(county),
        addedForTarrantZoom: r.addedForTarrantZoom === true || r.local === true,
      };
      if (r.userAdded === true) rec.userAdded = true;
      out.push(rec);
    });
    if (!out.length) throw new Error("No valid locations found.\n" + problems.slice(0, 8).join("\n"));
    return {
      locations: out,
      problems: problems,
      metadata: (!Array.isArray(json) && json.metadata && typeof json.metadata === "object") ? json.metadata : null,
    };
  }

  function handleImportFile(file) {
    if (!file) return;
    file.text().then(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (e) { throw new Error("The file is not valid JSON: " + e.message); }
      var res = validateImport(parsed);
      res.fileName = file.name;
      state.pendingImport = res;
      var food = res.locations.filter(function (l) { return l.category === "food_bank"; }).length;
      var ids = {};
      state.locations.forEach(function (l) { ids[l.id] = true; });
      var overlap = res.locations.filter(function (l) { return ids[l.id]; }).length;
      $("import-summary").innerHTML = "<p><strong>" + escapeHtml(file.name) + "</strong>: " + res.locations.length +
        " valid locations (" + food + " food · " + (res.locations.length - food) + " shelters). " +
        overlap + " match existing ids.</p>" +
        (res.problems.length ? "<ul><li>" + res.problems.length + " item(s) skipped:</li>" +
          res.problems.slice(0, 6).map(function (p) { return "<li>" + escapeHtml(p) + "</li>"; }).join("") + "</ul>" : "");
      showFormError("import-error", "");
      $("import-dialog").showModal();
    }).catch(function (err) {
      alert("Import failed.\n\n" + err.message);
    }).then(function () { $("import-file").value = ""; });
  }

  function applyImport() {
    var res = state.pendingImport;
    if (!res) return;
    var checked = document.querySelector('input[name="import-mode"]:checked');
    var mode = checked ? checked.value : "merge";
    var list;
    if (mode === "replace") {
      list = res.locations.slice();
      if (res.metadata) state.data.metadata = Object.assign({}, clone((state.defaults && state.defaults.metadata) || {}), res.metadata);
    } else {
      list = state.locations.slice();
      res.locations.forEach(function (inc) {
        var idx = -1;
        for (var i = 0; i < list.length; i++) if (list[i].id === inc.id) idx = i;
        if (idx !== -1) list[idx] = Object.assign({}, list[idx], inc);
        else list.push(inc);
      });
    }
    $("import-dialog").close();
    state.pendingImport = null;
    state.selectedId = null;
    refreshRegionFilter();
    commitLocations(list, "Imported " + res.locations.length + " locations (" + mode + "). Now showing " + list.length + " total.");
  }

  // ----- Export -----
  function computeCounts() {
    var L = state.locations;
    var c = function (cat, f) { return L.filter(function (l) { return l.category === cat && (!f || f(l)); }).length; };
    return {
      totalLocations: L.length,
      foodBanksAndPantryHubs: c("food_bank"),
      feedingTexasRegionalFoodBanks: c("food_bank", function (l) { return !l.addedForTarrantZoom && !l.userAdded && !/^(custom|import)-/.test(l.id); }),
      tarrantCountyPantryHubsAdded: c("food_bank", function (l) { return l.addedForTarrantZoom; }),
      shelters: c("shelter"),
      statewideMajorShelters: c("shelter", function (l) { return !l.addedForTarrantZoom && !l.userAdded && !/^(custom|import)-/.test(l.id); }),
      tarrantCountySheltersAdded: c("shelter", function (l) { return l.addedForTarrantZoom; }),
      tarrantCountyFoodLocations: c("food_bank", function (l) { return l.tarrantCounty; }),
      tarrantCountyShelters: c("shelter", function (l) { return l.tarrantCounty; }),
      texasCounties: 254,
    };
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function exportJson() {
    var meta = clone((state.data && state.data.metadata) || {});
    meta.counts = Object.assign({}, meta.counts || {}, computeCounts());
    var userAdded = state.locations.filter(function (l) { return l.userAdded; }).length;
    if (userAdded) meta.counts.userAddedLocations = userAdded; else delete meta.counts.userAddedLocations;
    meta.regions = knownRegions();
    var d = new Date();
    meta.updated = d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
    var payload = {
      metadata: meta,
      locations: state.locations.map(function (l) {
        // Stable key order matching the repo's data.json schema.
        var o = {
          id: l.id, category: l.category, categoryLabel: l.categoryLabel, name: l.name, typeLabel: l.typeLabel,
          city: l.city, county: l.county, region: l.region, address: l.address, lat: l.lat, lon: l.lon,
          phone: l.phone || null, details: l.details || "", url: l.url || "",
          tarrantCounty: !!l.tarrantCounty, addedForTarrantZoom: !!l.addedForTarrantZoom,
        };
        if (l.userAdded) o.userAdded = true;
        return o;
      }),
    };
    var blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "data.json";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast("Exported " + state.locations.length + " locations as data.json.");
  }

  // ----- Reset data -----
  function resetData() {
    if (!state.defaults) return;
    if (state.customized && !confirm("Reset data to the default 64 locations?\n\nYour added, edited, deleted or imported locations saved in this browser will be cleared. Export JSON first if you want to keep them.")) return;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    state.customized = false;
    state.data = clone(state.defaults);
    state.locations = state.data.locations;
    state.selectedId = null;
    updateDataBadge();
    updateHeaderCounts();
    refreshRegionFilter();
    rebuildMarkers();
    applyFilters(false);
    toast("Restored the default " + state.locations.length + " locations.");
  }

  function bindDataControls() {
    $("add-btn").addEventListener("click", function () { openEditor(null); });
    $("add-form").addEventListener("submit", saveEditor);
    $("add-close").addEventListener("click", closeEditor);
    $("add-cancel").addEventListener("click", closeEditor);
    $("pick-btn").addEventListener("click", startPick);
    $("pick-cancel").addEventListener("click", function () { finishPick(); });
    $("f-county").addEventListener("input", function () {
      if (/^tarrant(\s+county)?$/i.test(this.value.trim())) $("f-tarrant").checked = true;
    });

    $("import-btn").addEventListener("click", function () { $("import-file").click(); });
    $("import-file").addEventListener("change", function (e) { handleImportFile(e.target.files && e.target.files[0]); });
    $("import-apply").addEventListener("click", applyImport);
    $("import-close").addEventListener("click", function () { $("import-dialog").close(); state.pendingImport = null; });
    $("import-cancel").addEventListener("click", function () { $("import-dialog").close(); state.pendingImport = null; });

    $("export-btn").addEventListener("click", exportJson);
    $("restore-btn").addEventListener("click", resetData);

    $("detail-panel").addEventListener("click", function (e) {
      var ed = e.target.closest("[data-edit-id]");
      if (ed) {
        var loc = state.locations.find(function (l) { return l.id === ed.getAttribute("data-edit-id"); });
        if (loc) openEditor(loc);
        return;
      }
      var del = e.target.closest("[data-delete-id]");
      if (del) deleteLocation(del.getAttribute("data-delete-id"));
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.picking) finishPick();
    });
  }


  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", function () {
    bindControls();
    bindDataControls();
    loadData()
      .then(function (data) {
        if (!data || !Array.isArray(data.locations)) throw new Error("data.json is missing a 'locations' array");
        state.defaults = clone(data);
        var saved = readStorage();
        if (saved) {
          state.data = { metadata: clone(data.metadata || {}), locations: saved.locations };
          if (saved.metadata && typeof saved.metadata === "object") {
            state.data.metadata = Object.assign({}, clone(data.metadata || {}), saved.metadata);
          }
          state.locations = saved.locations;
          state.customized = true;
        } else {
          state.data = data;
          state.locations = data.locations;
        }
        updateHeaderCounts();
        updateDataBadge();
        populateRegions();
        populateFormRegions();
        initMap();
        if (!mapReady) {
          // Markers are added on map load; still render the directory now.
          renderDirectory(filteredLocations());
        }
        if (saved) toast("Loaded your saved changes from this browser (" + state.locations.length + " locations). Use Reset data to restore the defaults.");
      })
      .catch(function (err) {
        console.error(err);
        var isFile = location.protocol === "file:";
        showError(
          "Could not load the location data",
          "<p>" + (isFile
            ? "This page was opened directly from disk (<code>file://</code>), and browsers block loading <code>data.json</code> that way."
            : "Neither <code>data.json</code> nor the <code>data.js</code> fallback could be loaded.") + "</p>" +
          "<p>Serve the folder with a small local web server, then open the address it prints:</p>" +
          "<code>python3 -m http.server 8000</code>" +
          "<p>Then visit <a href=\"http://localhost:8000\">http://localhost:8000</a>. On GitHub Pages this works automatically.</p>" +
          "<p class=\"muted\">Details: " + escapeHtml(err && err.message) + "</p>"
        );
      });
  });
})();
