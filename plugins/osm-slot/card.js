/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
(function () {
  function translate(key, element, fallback) {
    return element?.closest?.(".places-wrap")?.getAttribute(`data-t-${key}`) || fallback;
  }
  var REFRESH_TIMEOUT_MS = 22000;
  var TILE_SIZE = 256;
  var darkMedia = window.matchMedia("(prefers-color-scheme: dark)");

  function _isDebugEnabled(node) {
    var wrap = null;
    if (node && node.classList && node.classList.contains("places-wrap")) {
      wrap = node;
    } else if (node && typeof node.closest === "function") {
      wrap = node.closest(".places-wrap");
    }
    return !!(wrap && wrap.dataset.placesDebug === "true");
  }

  function _setButtonState(btn, text, disabled) {
    btn.textContent = text;
    btn.disabled = disabled;
  }

  var GEO_TIMEOUT_MS = 8000;
  var GEO_OPTIONS = { enableHighAccuracy: false, timeout: GEO_TIMEOUT_MS, maximumAge: 60000 };

  function _initGeoButtons() {
    document.querySelectorAll(".places-geo-btn:not([data-places-init])").forEach(function (btn) {
      btn.dataset.placesInit = "1";
      btn.addEventListener("click", function () {
        if (btn.dataset.placesBusy === "true") return;
        btn.dataset.placesBusy = "true";
        _setButtonState(btn, translate("locating", btn, "Locating\u2026"), true);

        // Post to the refresh route. lat/lon may be null — the server then resolves
        // an approximate location via IP geolocation (no browser CORS dependency).
        async function _sendRefreshRequest(lat, lon) {
          _setButtonState(btn, translate("searching", btn, "Searching\u2026"), true);
          var controller = new AbortController();
          var timeout = window.setTimeout(function () {
            controller.abort();
          }, REFRESH_TIMEOUT_MS);

          var hasCoords = typeof lat === "number" && typeof lon === "number" &&
            isFinite(lat) && isFinite(lon);

          try {
            var res = await fetch((window.__DEGOOG_BASE_URL__ || "") + "/api/plugin/" + __PLUGIN_ID__ + "/refresh", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                lat: hasCoords ? lat : null,
                lon: hasCoords ? lon : null,
                query: btn.dataset.query || "",
                lang: document.documentElement.lang || "",
              }),
            });
            if (!res.ok) throw new Error("Refresh failed (" + res.status + ")");
            var data = await res.json();
            var wrap = btn.closest(".places-wrap");
            if (wrap && data && data.html) {
              var temp = document.createElement("div");
              temp.innerHTML = data.html.trim();
              var newWrap = temp.firstElementChild;
              if (newWrap) {
                // Only the browser's own position is marked. An estimated or
                // configured one stays on the server: it can be the owner's home.
                var newMap = hasCoords ? newWrap.querySelector(".places-tile-map") : null;
                if (newMap) newMap._placesHere = { lat: lat, lon: lon };
                wrap.replaceWith(newWrap);
                _initGeoButtons();
                _initPlaceCards();
                _initInteractiveMaps();
                _initDirectionsModals();
                _initHoursToggles();
                _initTodayHours();
                return; // old btn is detached; finally still clears its busy flag
              }
            }
            _setButtonState(btn, translate("noResults", btn, "No results nearby"), false);
          } catch (e) {
            _setButtonState(
              btn,
              e && e.name === "AbortError" ? translate("timeout", btn, "Timed out \u2014 try again") : translate("refreshError", btn, "Couldn't refresh"),
              false
            );
          } finally {
            window.clearTimeout(timeout);
            btn.dataset.placesBusy = "false";
          }
        }

        // Prefer precise browser geolocation; on denial/timeout/no-API, fall back
        // to server-side IP geolocation by sending null coords.
        if (!navigator.geolocation) {
          _sendRefreshRequest(null, null);
          return;
        }

        var settled = false;
        var geoTimer = window.setTimeout(function () {
          if (settled) return;
          settled = true;
          _sendRefreshRequest(null, null);
        }, GEO_TIMEOUT_MS);

        navigator.geolocation.getCurrentPosition(
          function (pos) {
            if (settled) return;
            settled = true;
            window.clearTimeout(geoTimer);
            _sendRefreshRequest(pos.coords.latitude, pos.coords.longitude);
          },
          function (err) {
            if (settled) return;
            settled = true;
            window.clearTimeout(geoTimer);
            if (_isDebugEnabled(btn)) {
              console.warn("[places] Browser geolocation unavailable, using server IP geo:", err && err.message);
            }
            _sendRefreshRequest(null, null);
          },
          GEO_OPTIONS
        );
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Place cards                                                         */
  /* ------------------------------------------------------------------ */

  var loggingTimeout = null;
  function _logClientSummary() {
    document.querySelectorAll(".places-wrap").forEach(function (wrap) {
      if (!_isDebugEnabled(wrap)) return;
      var version = wrap.dataset.placesVersion || "unknown";
      var cards = wrap.querySelectorAll(".places-card[data-place-card]");
      if (cards.length === 0) return;

      console.log("[Places Client v" + version + "] Active Place Cards Summary:");
      cards.forEach(function (card, idx) {
        var name = card.querySelector(".places-name")?.textContent || "Unknown";
        var dist = card.querySelector(".places-distance")?.textContent || "Unknown";
        var hasPhone = !card.querySelector(".places-action-call")?.classList.contains("places-disabled");
        var hasWebsite = !card.querySelector(".places-action-website")?.classList.contains("places-disabled");
        var address = card.querySelector(".places-address")?.title || "Unknown";
        var hoursBadge = card.querySelector(".places-hours")?.textContent || "NONE";
        var hoursDetail = card.querySelector(".places-today-hours")?.textContent || "NONE";
        var lat = card.dataset.lat || "unknown";
        var lon = card.dataset.lon || "unknown";
        console.log(
          "  [" + idx + "] Name: " + name + 
          " | Dist: " + dist + 
          " | Lat: " + lat + 
          " | Lon: " + lon + 
          " | Phone: " + (hasPhone ? "AVAILABLE" : "MISSING") + 
          " | Website: " + (hasWebsite ? "AVAILABLE" : "MISSING") +
          " | Hours Badge: " + hoursBadge +
          " | Hours Detail: " + hoursDetail +
          " | Address: " + address
        );
      });

      if (wrap.dataset.placesApis) {
        try {
          var apis = JSON.parse(wrap.dataset.placesApis);
          if (apis.debug) {
            console.log("[Places Client v" + version + "] Query plan:");
            console.log(
              "  Original: " + (apis.debug.originalQuery || "?") +
              " | Search text: " + (apis.debug.searchText || "?") +
              " | Near hint: " + (apis.debug.placeHint || "none") +
              " | Mode: " + (apis.debug.planMode || "?") +
              "/" + (apis.debug.planConfidence || "?") +
              " | Radius: " + (apis.debug.searchRadiusMiles != null ? apis.debug.searchRadiusMiles + " mi" : "?")
            );
          }
          if (apis.searchCenter) {
            console.log(
              "[Places Client v" + version + "] Search center: " +
              (apis.searchCenter.label || "?") +
              " (" + apis.searchCenter.lat + ", " + apis.searchCenter.lon + ")"
            );
          }
          console.log("[Places Client v" + version + "] API Execution Status:");
          Object.keys(apis).forEach(function (key) {
            if (key === "debug" || key === "searchCenter") return;
            var api = apis[key];
            if (!api || typeof api !== "object") return;
            var statusStr = api.status;
            if (api.configured === false) {
              statusStr = "not configured";
            }
            var detail = "Status: " + statusStr;
            if (api.count !== undefined) detail += " | Results: " + api.count;
            if (api.cached) detail += " | Cached: yes";
            if (api.source) detail += " | Source: " + api.source;
            if (api.mode) detail += " | Mode: " + api.mode;
            if (api.query) detail += " | Hint/query: " + api.query;
            if (api.label) detail += " | Resolved: " + api.label;
            if (api.lat != null && api.lon != null) detail += " | Coords: " + api.lat + ", " + api.lon;
            if (api.endpoint) detail += " | Endpoint: " + api.endpoint;
            if (api.radiusMiles != null) detail += " | Radius: " + api.radiusMiles + " mi";
            if (api.request) detail += " | Request: " + api.request;
            if (api.categories) detail += " | Categories: " + api.categories;
            if (api.error) detail += " | Error: " + api.error;
            console.log("  - " + key + ": " + detail);
          });
        } catch (err) {
          console.warn("[Places Client] Failed to parse API status:", err);
        }
      }
    });
  }

  function _initPlaceCards() {
    var newDebugCardsFound = false;
    document.querySelectorAll(".places-card[data-place-card]:not([data-places-card-init])").forEach(function (card) {
      card.dataset.placesCardInit = "1";
      if (_isDebugEnabled(card)) newDebugCardsFound = true;
      card.addEventListener("click", function (event) {
        if (event.target.closest("a,button")) return;
        _selectPlace(card);
      });
      card.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" && event.key !== " ") return;
        if (event.target.closest("a,button")) return;
        event.preventDefault();
        _selectPlace(card);
      });
    });
    if (newDebugCardsFound) {
      if (loggingTimeout) clearTimeout(loggingTimeout);
      loggingTimeout = setTimeout(_logClientSummary, 100);
    }
  }

  function _selectPlace(card) {
    var wrap = card.closest(".places-wrap");
    if (!wrap) return;

    var lat = Number(card.dataset.lat);
    var lon = Number(card.dataset.lon);
    var name = card.dataset.placeName || "";
    var idx = Number(card.dataset.placeIndex);
    var panel = wrap.querySelector("[data-map-panel]");
    if (!panel || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

    wrap.querySelectorAll(".places-card-selected").forEach(function (selected) {
      selected.classList.remove("places-card-selected");
    });
    card.classList.add("places-card-selected");

    panel.dataset.placeName = name;
    panel.setAttribute("aria-label", translate("mapFor", card, "Map for") + ": " + name);
    panel.dataset.lat = String(lat);
    panel.dataset.lon = String(lon);

    _updateMapExtLinks(panel, lat, lon, name);

    var tileMap = panel.querySelector(".places-tile-map");
    if (tileMap) {
      var state = _getMapState(tileMap);
      var targetZoom = Math.max(16, Number(state.zoomFloat) || 15);
      // Keep all pins, just mark this one active immediately.
      if (Number.isFinite(idx)) state.activeIndex = idx;
      tileMap.setAttribute("aria-label", translate("mapFor", card, "Map for") + ": " + name);
      card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      _animatePanAndZoom(tileMap, state, lat, lon, targetZoom, 400);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Interactive tile map                                                */
  /* ------------------------------------------------------------------ */

  function _getMapState(mapEl) {
    if (!mapEl._mapState) {
      var points = [];
      try {
        points = JSON.parse(mapEl.dataset.placesPoints || "[]");
      } catch {
        points = [];
      }
      points = (Array.isArray(points) ? points : []).filter(function (p) {
        return p && isFinite(p.lat) && isFinite(p.lon);
      });

      var here = mapEl._placesHere || null;
      var fitPoints = here && _isNearAny(here, points) ? points.concat(here) : points;
      var center = fitPoints === points
        ? { lat: Number(mapEl.dataset.lat), lon: Number(mapEl.dataset.lon) }
        : _boundsCenter(fitPoints);

      mapEl._mapState = {
        points: points,
        here: here,
        fitPoints: fitPoints,
        lat: center.lat,
        lon: center.lon,
        zoom: Number(mapEl.dataset.zoom || 15),
        zoomFloat: Number(mapEl.dataset.zoom || 15),
        lastRenderKey: null,
        zoomAnimFrame: null,
        activeIndex: 0,
        fitDone: mapEl.dataset.fitBounds !== "1",
        dragging: false,
        startX: 0,
        startY: 0,
        offsetX: 0,
        offsetY: 0,
      };
    }
    return mapEl._mapState;
  }

  // A visitor far from every result would zoom the map out to a continent.
  var HERE_FIT_KM = 80;
  function _isNearAny(here, points) {
    var rad = Math.PI / 180;
    return points.some(function (p) {
      var x = (p.lon - here.lon) * rad * Math.cos(((p.lat + here.lat) / 2) * rad);
      var y = (p.lat - here.lat) * rad;
      return Math.sqrt(x * x + y * y) * 6371 <= HERE_FIT_KM;
    });
  }

  function _boundsCenter(points) {
    var lats = points.map(function (p) { return p.lat; });
    var lons = points.map(function (p) { return p.lon; });
    return {
      lat: (Math.min.apply(null, lats) + Math.max.apply(null, lats)) / 2,
      lon: (Math.min.apply(null, lons) + Math.max.apply(null, lons)) / 2,
    };
  }

  function _clampZoomFloat(value) {
    return Math.max(2, Math.min(19, value));
  }

  function _cancelZoomAnim(state) {
    if (state.zoomAnimFrame) {
      cancelAnimationFrame(state.zoomAnimFrame);
      state.zoomAnimFrame = null;
    }
  }

  function _getZoomParts(state) {
    var tileZoom = Math.floor(state.zoomFloat);
    return {
      tileZoom: tileZoom,
      scale: Math.pow(2, state.zoomFloat - tileZoom),
    };
  }

  function _clientToLatLon(state, mapEl, anchorX, anchorY) {
    var parts = _getZoomParts(state);
    var width = mapEl.clientWidth;
    var height = mapEl.clientHeight;
    var viewCenterX = width / 2 + state.offsetX;
    var viewCenterY = height / 2 + state.offsetY;
    var center = _latLonToTile(state.lat, state.lon, parts.tileZoom);
    var centerPxX = center.x * TILE_SIZE;
    var centerPxY = center.y * TILE_SIZE;
    var worldX = centerPxX + (anchorX - viewCenterX) / parts.scale;
    var worldY = centerPxY + (anchorY - viewCenterY) / parts.scale;
    return _tileToLatLon(worldX / TILE_SIZE, worldY / TILE_SIZE, parts.tileZoom);
  }

  function _setCenterForLatLonAtScreen(state, mapEl, lat, lon, screenX, screenY) {
    var parts = _getZoomParts(state);
    var width = mapEl.clientWidth;
    var height = mapEl.clientHeight;
    var viewCenterX = width / 2 + state.offsetX;
    var viewCenterY = height / 2 + state.offsetY;
    var point = _latLonToTile(lat, lon, parts.tileZoom);
    var pointPxX = point.x * TILE_SIZE;
    var pointPxY = point.y * TILE_SIZE;
    var centerPxX = pointPxX - (screenX - viewCenterX) / parts.scale;
    var centerPxY = pointPxY - (screenY - viewCenterY) / parts.scale;
    var next = _tileToLatLon(centerPxX / TILE_SIZE, centerPxY / TILE_SIZE, parts.tileZoom);
    state.lat = next.lat;
    state.lon = next.lon;
  }

  function _applyZoomTransform(mapEl, state, scale) {
    var width = mapEl.clientWidth;
    var height = mapEl.clientHeight;
    var originX = width / 2 + state.offsetX;
    var originY = height / 2 + state.offsetY;
    var origin = originX + "px " + originY + "px";
    var transform = "scale(" + scale + ")";
    var tileLayer = mapEl.querySelector(".places-tile-layer");
    var pinLayer = mapEl.querySelector(".places-pin-layer");
    if (tileLayer) {
      tileLayer.style.transformOrigin = origin;
      tileLayer.style.transform = transform;
    }
    if (pinLayer) {
      pinLayer.style.transformOrigin = origin;
      pinLayer.style.transform = transform;
    }
  }

  function _applyDragTransform(mapEl, state) {
    var parts = _getZoomParts(state);
    var origin = mapEl.clientWidth / 2 + "px " + mapEl.clientHeight / 2 + "px";
    var transform =
      "translate3d(" + state.offsetX + "px," + state.offsetY + "px,0) " +
      "scale(" + parts.scale + ")";
    var tileLayer = mapEl.querySelector(".places-tile-layer");
    var pinLayer = mapEl.querySelector(".places-pin-layer");
    [tileLayer, pinLayer].forEach(function (layer) {
      if (!layer) return;
      layer.style.transformOrigin = origin;
      layer.style.transform = transform;
    });
  }

  function _syncMapDataset(mapEl, state) {
    mapEl.dataset.lat = String(state.lat);
    mapEl.dataset.lon = String(state.lon);
    mapEl.dataset.zoom = String(Math.round(state.zoomFloat));
  }

  function _updateMapLinksFromState(mapEl, state) {
    var panel = mapEl.closest("[data-map-panel]");
    // The links open the view on other sites. Finding yourself on this map must
    // not put your position into them.
    if (!panel || _isCenteredOnHere(state)) return;
    panel.dataset.lat = String(state.lat);
    panel.dataset.lon = String(state.lon);
    _updateMapExtLinks(panel, state.lat, state.lon, panel.dataset.placeName || "");
  }

  function _animatePanAndZoom(mapEl, state, targetLat, targetLon, targetZoomFloat, durationMs) {
    _cancelZoomAnim(state);
    var startLat = state.lat;
    var startLon = state.lon;
    var startZoom = state.zoomFloat;
    var startTime = performance.now();

    state.offsetX = 0;
    state.offsetY = 0;

    function frame(now) {
      if (!mapEl.isConnected) {
        state.zoomAnimFrame = null;
        return;
      }
      var t = Math.min(1, (now - startTime) / durationMs);
      var eased = 1 - Math.pow(1 - t, 3); // easeOutCubic

      state.lat = startLat + (targetLat - startLat) * eased;
      state.lon = startLon + (targetLon - startLon) * eased;
      state.zoomFloat = _clampZoomFloat(startZoom + (targetZoomFloat - startZoom) * eased);
      state.zoom = Math.floor(state.zoomFloat);

      _syncMapDataset(mapEl, state);
      _renderTiles(mapEl, state);

      if (t < 1) {
        state.zoomAnimFrame = requestAnimationFrame(frame);
      } else {
        state.zoomAnimFrame = null;
        state.lat = targetLat;
        state.lon = targetLon;
        state.zoomFloat = _clampZoomFloat(targetZoomFloat);
        state.zoom = Math.floor(state.zoomFloat);
        _syncMapDataset(mapEl, state);
        _updateMapLinksFromState(mapEl, state);
        _renderTiles(mapEl, state);
      }
    }

    state.zoomAnimFrame = requestAnimationFrame(frame);
  }

  function _animateZoom(mapEl, state, targetZoomFloat, anchorX, anchorY, durationMs) {
    _cancelZoomAnim(state);
    var startZoom = state.zoomFloat;
    var anchor = _clientToLatLon(state, mapEl, anchorX, anchorY);
    var startTime = performance.now();

    function frame(now) {
      if (!mapEl.isConnected) {
        state.zoomAnimFrame = null;
        return;
      }
      var t = Math.min(1, (now - startTime) / durationMs);
      var eased = 1 - Math.pow(1 - t, 3);
      state.zoomFloat = _clampZoomFloat(startZoom + (targetZoomFloat - startZoom) * eased);
      _setCenterForLatLonAtScreen(state, mapEl, anchor.lat, anchor.lon, anchorX, anchorY);
      _syncMapDataset(mapEl, state);
      _renderTiles(mapEl, state);
      if (t < 1) {
        state.zoomAnimFrame = requestAnimationFrame(frame);
      } else {
        state.zoomAnimFrame = null;
        state.zoomFloat = _clampZoomFloat(targetZoomFloat);
        state.zoom = Math.floor(state.zoomFloat);
        _updateMapLinksFromState(mapEl, state);
      }
    }

    state.zoomAnimFrame = requestAnimationFrame(frame);
  }

  function _smoothZoomBy(mapEl, state, delta) {
    var target = _clampZoomFloat(Math.round(state.zoomFloat) + delta);
    if (target === state.zoomFloat) return;
    var anchorX = mapEl.clientWidth / 2;
    var anchorY = mapEl.clientHeight / 2;
    _animateZoom(mapEl, state, target, anchorX, anchorY, 220);
  }

  // Largest integer zoom (clamped 2..18) where all pins fit in the container,
  // with light padding. Single point keeps the default ~15 zoom.
  function _fitZoom(points, width, height, defaultZoom) {
    if (!points || points.length <= 1) return defaultZoom;

    var minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    points.forEach(function (p) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    });

    var padFactor = 1.25; // ~20% breathing room around the outermost pins
    for (var z = 18; z >= 2; z--) {
      var nw = _latLonToTile(maxLat, minLon, z); // top-left tile coords
      var se = _latLonToTile(minLat, maxLon, z); // bottom-right tile coords
      var pxW = Math.abs(se.x - nw.x) * TILE_SIZE * padFactor;
      var pxH = Math.abs(se.y - nw.y) * TILE_SIZE * padFactor;
      if (pxW <= width && pxH <= height) return z;
    }
    return 2;
  }

  function _initInteractiveMaps() {
    document.querySelectorAll(".places-tile-map:not([data-places-map-init])").forEach(function (mapEl) {
      mapEl.dataset.placesMapInit = "1";
      var state = _getMapState(mapEl);
      _renderTiles(mapEl, state);

      if (typeof ResizeObserver === "function") {
        var observer = new ResizeObserver(function () {
          if (!mapEl.isConnected) {
            observer.disconnect();
            return;
          }
          if (state.dragging) return;
          _renderTiles(mapEl, state);
        });
        observer.observe(mapEl);
        mapEl._placesResizeObserver = observer;
      } else {
        var resizeHandler = function () {
          if (state.dragging) return;
          _renderTiles(mapEl, state);
        };
        window.addEventListener("resize", resizeHandler);
        mapEl._placesResizeHandler = resizeHandler;
      }

      function commitDrag(updateLinks) {
        var dragScale = _getZoomParts(state).scale;
        var newCenter = _pixelOffsetToLatLon(
          state.offsetX / dragScale,
          state.offsetY / dragScale,
          state.lat,
          state.lon,
          Math.floor(state.zoomFloat)
        );
        state.lat = newCenter.lat;
        state.lon = newCenter.lon;
        state.offsetX = 0;
        state.offsetY = 0;

        mapEl.dataset.lat = String(state.lat);
        mapEl.dataset.lon = String(state.lon);

        if (updateLinks) _updateMapLinksFromState(mapEl, state);

        _renderTiles(mapEl, state);
      }

      function updateDrag(clientX, clientY) {
        _cancelZoomAnim(state);
        state.offsetX = clientX - state.startX;
        state.offsetY = clientY - state.startY;
        _applyDragTransform(mapEl, state);

        if (
          Math.abs(state.offsetX) > TILE_SIZE * 0.75 ||
          Math.abs(state.offsetY) > TILE_SIZE * 0.75
        ) {
          commitDrag(false);
          state.startX = clientX;
          state.startY = clientY;
        }
      }

      function onMouseMove(e) {
        if (!state.dragging) return;
        updateDrag(e.clientX, e.clientY);
      }

      function onMouseUp() {
        if (!state.dragging) return;
        state.dragging = false;
        mapEl.style.cursor = "grab";

        commitDrag(true);

        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      }

      mapEl.addEventListener("mousedown", function (e) {
        if (e.target.closest("button, a")) return;
        _cancelZoomAnim(state);
        state.dragging = true;
        state.startX = e.clientX;
        state.startY = e.clientY;
        mapEl.style.cursor = "grabbing";
        e.preventDefault();

        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
      });

      function onTouchMove(e) {
        if (!state.dragging || e.touches.length !== 1) return;
        e.preventDefault();
        updateDrag(e.touches[0].clientX, e.touches[0].clientY);
      }

      function onTouchEnd() {
        if (!state.dragging) return;
        state.dragging = false;

        commitDrag(true);

        document.removeEventListener("touchmove", onTouchMove);
        document.removeEventListener("touchend", onTouchEnd);
        document.removeEventListener("touchcancel", onTouchEnd);
      }

      mapEl.addEventListener("touchstart", function (e) {
        if (e.target.closest("button, a")) return;
        if (e.touches.length !== 1) return;
        _cancelZoomAnim(state);
        state.dragging = true;
        state.startX = e.touches[0].clientX;
        state.startY = e.touches[0].clientY;

        document.addEventListener("touchmove", onTouchMove, { passive: false });
        document.addEventListener("touchend", onTouchEnd);
        document.addEventListener("touchcancel", onTouchEnd);
      }, { passive: true });

      // Continuous wheel zoom — fractional levels with cursor anchoring
      var wheelPending = false;

      mapEl.addEventListener("wheel", function (e) {
        e.preventDefault();
        _cancelZoomAnim(state);

        var delta = e.deltaY;
        if (e.deltaMode === 1) delta *= 16;
        else if (e.deltaMode === 2) delta *= mapEl.clientHeight;

        var rect = mapEl.getBoundingClientRect();
        var anchorX = e.clientX - rect.left;
        var anchorY = e.clientY - rect.top;
        var anchor = _clientToLatLon(state, mapEl, anchorX, anchorY);
        var nextZoom = _clampZoomFloat(state.zoomFloat - delta * 0.0025);
        if (nextZoom === state.zoomFloat) return;

        state.zoomFloat = nextZoom;
        _setCenterForLatLonAtScreen(state, mapEl, anchor.lat, anchor.lon, anchorX, anchorY);
        _syncMapDataset(mapEl, state);

        if (!wheelPending) {
          wheelPending = true;
          requestAnimationFrame(function () {
            wheelPending = false;
            _renderTiles(mapEl, state);
            _updateMapLinksFromState(mapEl, state);
          });
        }
      }, { passive: false });

      var zoomIn = mapEl.querySelector("[data-zoom-in]");
      var zoomOut = mapEl.querySelector("[data-zoom-out]");

      if (zoomIn) {
        zoomIn.addEventListener("click", function (e) {
          e.stopPropagation();
          _smoothZoomBy(mapEl, state, 1);
        });
      }

      if (zoomOut) {
        zoomOut.addEventListener("click", function (e) {
          e.stopPropagation();
          _smoothZoomBy(mapEl, state, -1);
        });
      }

      var locate = mapEl.querySelector("[data-map-locate]");
      if (locate) {
        locate.addEventListener("click", function () {
          _locate(mapEl, state, locate);
        });
      }

      var mapSwitch = mapEl.querySelector("[data-map-switch]");
      if (mapSwitch) {
        mapSwitch.addEventListener("click", function () {
          _switchAppearance(mapEl);
        });
      }

      // Pin click -> select the matching card (highlights row, recenters, marks pin active).
      mapEl.addEventListener("click", function (e) {
        var pinEl = e.target.closest(".places-pin");
        if (!pinEl) return;
        e.stopPropagation();
        var idx = Number(pinEl.dataset.placeIndex);
        if (!Number.isFinite(idx)) return;
        var wrap = mapEl.closest(".places-wrap");
        if (!wrap) return;
        var card = wrap.querySelector('.places-card[data-place-index="' + idx + '"]');
        if (card) _selectPlace(card);
      });
    });
  }

  /* -- "Show my location" button on the map -- */

  // Also the longest a permission prompt may stay unanswered: Firefox reports
  // nothing when it is dismissed.
  var LOCATE_TIMEOUT_MS = 30000;
  var LOCATE_ZOOM = 14;

  function _isCenteredOnHere(state) {
    var here = state.here;
    return Boolean(here) && !state.offsetX && !state.offsetY &&
      Math.abs(state.lat - here.lat) < 1e-4 && Math.abs(state.lon - here.lon) < 1e-4;
  }

  function _setMapStatus(mapEl, text, isProblem) {
    var status = mapEl.querySelector("[data-map-status]");
    if (!status) return;
    window.clearTimeout(status._placesTimer);
    // Problems are shown; the rest the map itself makes visible, so it is only
    // for screen readers.
    status.classList.toggle("places-map-status-shown", isProblem);
    status.textContent = text;
    if (isProblem) {
      status._placesTimer = window.setTimeout(function () { _setMapStatus(mapEl, "", false); }, 10000);
    }
  }

  // The position stays in this page: it moves the map and places the dot, and
  // nothing here sends it to the server.
  function _locate(mapEl, state, btn) {
    if (btn.getAttribute("aria-busy") === "true") return;
    if (window.isSecureContext === false) {
      _setMapStatus(mapEl, translate("locationNeedsHttps", mapEl, "Browsers only share your location with secure (https) pages."), true);
      return;
    }
    var notFound = translate("locationNotFound", mapEl, "Your location could not be found.");
    if (!navigator.geolocation) {
      _setMapStatus(mapEl, notFound, true);
      return;
    }

    var request = {};
    state.locateRequest = request;
    btn.setAttribute("aria-busy", "true");
    _setMapStatus(mapEl, translate("locating", mapEl, "Locating\u2026"), false);
    var timer = window.setTimeout(function () {
      finish(translate("timeout", mapEl, "Timed out \u2014 try again"), true);
    }, LOCATE_TIMEOUT_MS);

    function finish(text, isProblem) {
      window.clearTimeout(timer);
      btn.removeAttribute("aria-busy");
      _setMapStatus(mapEl, text, isProblem);
    }

    navigator.geolocation.getCurrentPosition(
      function (pos) {
        // A prompt allowed after the time limit still counts, unless the button
        // was pressed again since.
        if (state.locateRequest !== request || !mapEl.isConnected) return;
        finish(translate("youAreHere", mapEl, "You are here"), false);
        _showHere(mapEl, state, { lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      function (error) {
        if (state.locateRequest !== request || !mapEl.isConnected) return;
        var code = error && error.code;
        finish(
          code === 1 ? translate("locationBlocked", mapEl, "Location is blocked for this site. You can allow it in your browser\u2019s settings.")
            : code === 3 ? translate("timeout", mapEl, "Timed out \u2014 try again") : notFound,
          true
        );
      },
      GEO_OPTIONS
    );
  }

  function _showHere(mapEl, state, here) {
    _cancelZoomAnim(state);
    var zoom = Math.max(LOCATE_ZOOM, state.zoomFloat);
    var hadDot = Boolean(state.here);
    state.here = here;
    if (hadDot && zoom === state.zoomFloat && _isCenteredOnHere(state)) return;
    state.lastRenderKey = null; // draws the dot even when the map doesn't move
    var from = _latLonToTile(state.lat, state.lon, zoom);
    var to = _latLonToTile(here.lat, here.lon, zoom);
    var tilesAway = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y));
    // Sliding across a country would fetch every tile on the way.
    var slides = !_isCenteredOnHere(state) && tilesAway < 4 &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (slides) {
      _animatePanAndZoom(mapEl, state, here.lat, here.lon, zoom, 400);
      return;
    }
    state.lat = here.lat;
    state.lon = here.lon;
    state.offsetX = 0;
    state.offsetY = 0;
    state.zoomFloat = zoom;
    _syncMapDataset(mapEl, state);
    _renderTiles(mapEl, state);
  }

  /* -- Light or dark map -- */

  var APPEARANCE_KEY = "places-map-appearance";
  var chosenAppearance = null; // "light" or "dark" once the switch was used
  try {
    chosenAppearance = window.localStorage.getItem(APPEARANCE_KEY);
  } catch (e) {
    // Storage can be blocked; the switch then lasts until the page closes.
  }

  // What the map shows until the switch is used: the plugin's setting, or the page.
  function _defaultIsDark(mapEl) {
    var preference = mapEl.dataset.mapAppearance || "auto";
    if (preference !== "auto") return preference === "dark";
    var theme = document.documentElement.getAttribute("data-theme");
    return theme === "dark" || (theme !== "light" && darkMedia.matches);
  }

  function _mapIsDark(mapEl) {
    var isChosen = (chosenAppearance === "light" || chosenAppearance === "dark") &&
      mapEl.querySelector("[data-map-switch]");
    return isChosen ? chosenAppearance === "dark" : _defaultIsDark(mapEl);
  }

  function _switchAppearance(mapEl) {
    var dark = !_mapIsDark(mapEl);
    // Back to what the page would show anyway: follow the page again.
    chosenAppearance = dark === _defaultIsDark(mapEl) ? null : dark ? "dark" : "light";
    try {
      if (chosenAppearance) window.localStorage.setItem(APPEARANCE_KEY, chosenAppearance);
      else window.localStorage.removeItem(APPEARANCE_KEY);
    } catch (e) {
      // As above.
    }
    _refreshMapAppearance();
  }

  function _renderTiles(mapEl, state) {
    var layer = mapEl.querySelector(".places-tile-layer");
    if (!layer) return;

    var template = mapEl.dataset.tileTemplate || "";
    var dark = _mapIsDark(mapEl);
    if (dark && mapEl.dataset.darkTileTemplate) template = mapEl.dataset.darkTileTemplate;
    // Native dark tiles need dark controls too; the image filter flag only
    // describes the default OSM fallback, not the selected map's appearance.
    mapEl.dataset.mapTheme = dark || mapEl.dataset.baseMapDark === "true" ? "dark" : "light";
    mapEl.dataset.mapDarkened = dark && mapEl.dataset.filterDark === "true" ? "true" : "false";
    var mapSwitch = mapEl.querySelector("[data-map-switch]");
    if (mapSwitch) mapSwitch.setAttribute("aria-pressed", String(dark));
    mapEl.dataset.mapCentered = String(_isCenteredOnHere(state));
    var width = Math.max(mapEl.clientWidth, TILE_SIZE);
    var height = Math.max(mapEl.clientHeight, TILE_SIZE);

    if (
      !template ||
      !Number.isFinite(state.lat) ||
      !Number.isFinite(state.lon) ||
      !Number.isFinite(state.zoomFloat)
    ) {
      return;
    }

    // Fit all pins on the first render once the container has a real size.
    if (!state.fitDone && mapEl.clientWidth > 0 && state.fitPoints.length > 1) {
      state.zoom = _fitZoom(state.fitPoints, width, height, Number(mapEl.dataset.zoom || 15));
      state.zoomFloat = state.zoom;
      mapEl.dataset.zoom = String(state.zoom);
      state.fitDone = true;
      state.lastRenderKey = null;
    }

    var parts = _getZoomParts(state);
    state.zoom = parts.tileZoom;

    var renderKey =
      template + "|" + parts.tileZoom +
      "|" +
      state.lat +
      "|" +
      state.lon +
      "|" +
      state.offsetX +
      "|" +
      state.offsetY +
      "|" +
      width +
      "x" +
      height;

    if (state.lastRenderKey === renderKey) {
      _applyZoomTransform(mapEl, state, parts.scale);
      return;
    }

    state.lastRenderKey = renderKey;
    state.lastTileZoom = parts.tileZoom;

    var center = _latLonToTile(state.lat, state.lon, parts.tileZoom);
    var centerPxX = center.x * TILE_SIZE;
    var centerPxY = center.y * TILE_SIZE;

    var viewCenterX = width / 2 + state.offsetX;
    var viewCenterY = height / 2 + state.offsetY;

    var startX = Math.floor((centerPxX - viewCenterX) / TILE_SIZE);
    var endX = Math.floor((centerPxX - viewCenterX + width) / TILE_SIZE);
    var startY = Math.floor((centerPxY - viewCenterY) / TILE_SIZE);
    var endY = Math.floor((centerPxY - viewCenterY + height) / TILE_SIZE);
    var maxTile = Math.pow(2, parts.tileZoom);

    var html = "";
    for (var x = startX; x <= endX; x += 1) {
      for (var y = startY; y <= endY; y += 1) {
        if (y < 0 || y >= maxTile) continue;

        var wrappedX = ((x % maxTile) + maxTile) % maxTile;
        var left = Math.round(x * TILE_SIZE - centerPxX + viewCenterX);
        var top = Math.round(y * TILE_SIZE - centerPxY + viewCenterY);
        var src = _tileUrl(template, parts.tileZoom, wrappedX, y);

        html +=
          '<img class="places-tile" alt="" draggable="false" referrerpolicy="strict-origin-when-cross-origin" src="' +
          _escapeAttr(src) +
          '" style="left:' +
          left +
          "px;top:" +
          top +
          'px">';
      }
    }

    layer.innerHTML = html;

    _renderPins(mapEl, state, {
      tileZoom: parts.tileZoom,
      centerPxX: centerPxX,
      centerPxY: centerPxY,
      viewCenterX: viewCenterX,
      viewCenterY: viewCenterY,
    });

    _applyZoomTransform(mapEl, state, parts.scale);
  }

  function _renderPins(mapEl, state, geom) {
    var layer = mapEl.querySelector(".places-pin-layer");
    if (!layer) return;

    var points = state.points || [];
    if (points.length === 0) {
      layer.innerHTML = "";
      return;
    }

    var html = "";
    points.forEach(function (pt) {
      var tile = _latLonToTile(pt.lat, pt.lon, geom.tileZoom);
      var left = Math.round(tile.x * TILE_SIZE - geom.centerPxX + geom.viewCenterX);
      var top = Math.round(tile.y * TILE_SIZE - geom.centerPxY + geom.viewCenterY);
      var active = pt.index === state.activeIndex ? " places-pin-active" : "";
      var label = pt.index + 1;
      html +=
        '<button class="places-pin' + active + '" type="button" data-place-index="' + pt.index +
        '" style="left:' + left + "px;top:" + top + 'px" title="' + _escapeAttr(pt.name || "") +
        '" aria-label="' + _escapeAttr(pt.name || "") + '"><span class="places-pin-label">' +
        label + "</span></button>";
    });

    if (state.here) {
      var hereTile = _latLonToTile(state.here.lat, state.here.lon, geom.tileZoom);
      var hereLabel = _escapeAttr(translate("youAreHere", mapEl, "You are here"));
      html +=
        '<span class="places-here" role="img" style="left:' +
        Math.round(hereTile.x * TILE_SIZE - geom.centerPxX + geom.viewCenterX) + "px;top:" +
        Math.round(hereTile.y * TILE_SIZE - geom.centerPxY + geom.viewCenterY) + 'px" title="' +
        hereLabel + '" aria-label="' + hereLabel + '"></span>';
    }

    layer.innerHTML = html;
  }

  function _pixelOffsetToLatLon(offsetX, offsetY, lat, lon, zoom) {
    var center = _latLonToTile(lat, lon, zoom);
    var newTileX = center.x - offsetX / TILE_SIZE;
    var newTileY = center.y - offsetY / TILE_SIZE;
    return _tileToLatLon(newTileX, newTileY, zoom);
  }

  function _tileToLatLon(x, y, zoom) {
    var n = Math.pow(2, zoom);
    var lon = (x / n) * 360 - 180;
    var latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n)));
    var lat = latRad * 180 / Math.PI;
    return { lat: lat, lon: lon };
  }

  function _latLonToTile(lat, lon, zoom) {
    var sinLat = Math.sin((Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180);
    var scale = Math.pow(2, zoom);
    return {
      x: ((lon + 180) / 360) * scale,
      y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale,
    };
  }

  function _tileUrl(template, zoom, x, y) {
    return template
      .replace(/\{z\}/g, String(zoom))
      .replace(/\{x\}/g, String(x))
      .replace(/\{y\}/g, String(y));
  }

  function _mapProviderUrls(lat, lon, name) {
    var latStr = String(lat);
    var lonStr = String(lon);
    var label = String(name || "Location").trim();
    return {
      osm:
        "https://www.openstreetmap.org/?mlat=" +
        encodeURIComponent(latStr) +
        "&mlon=" +
        encodeURIComponent(lonStr) +
        "#map=15/" +
        encodeURIComponent(latStr) +
        "/" +
        encodeURIComponent(lonStr),
      google: "https://www.google.com/maps?q=" + encodeURIComponent(latStr + "," + lonStr),
      apple:
        "https://maps.apple.com/?ll=" +
        encodeURIComponent(latStr + "," + lonStr) +
        "&q=" +
        encodeURIComponent(label || latStr + "," + lonStr),
    };
  }

  function _updateMapExtLinks(panel, lat, lon, name) {
    if (!panel || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return;
    var urls = _mapProviderUrls(lat, lon, name);
    var osm = panel.querySelector('[data-map-ext="osm"]');
    var google = panel.querySelector('[data-map-ext="google"]');
    var apple = panel.querySelector('[data-map-ext="apple"]');
    if (osm) osm.href = urls.osm;
    if (google) google.href = urls.google;
    if (apple) apple.href = urls.apple;
  }

  function _escapeAttr(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  /* ------------------------------------------------------------------ */
  /* Directions modal                                                    */
  /* ------------------------------------------------------------------ */

  // One document listener serves every card's modal; per-wrap listeners
  // piled up on each search and kept detached cards alive.
  var modalKeydownBound = false;
  function _onModalKeydown(e) {
    var modal = document.querySelector(".places-wrap [data-places-modal]:not([hidden])");
    if (!modal || typeof modal._placesCloseModal !== "function") return;
    if (e.key === "Escape") {
      e.preventDefault();
      modal._placesCloseModal();
      return;
    }
    if (e.key !== "Tab") return;
    var focusable = Array.from(
      modal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter(function (element) { return !element.hidden; });
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function _initDirectionsModals() {
    document.querySelectorAll(".places-wrap:not([data-places-modal-init])").forEach(function (wrap) {
      wrap.dataset.placesModalInit = "1";

      var modal = wrap.querySelector("[data-places-modal]");
      if (!modal) return;
      var modalOpener = null;

      function closeModal() {
        modal.hidden = true;
        if (modalOpener && modalOpener.isConnected) modalOpener.focus();
        modalOpener = null;
      }
      modal._placesCloseModal = closeModal;
      if (!modalKeydownBound) {
        modalKeydownBound = true;
        document.addEventListener("keydown", _onModalKeydown);
      }

      wrap.querySelectorAll("[data-directions-btn]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();

          var name = btn.dataset.placeName || "";
          var lat = btn.dataset.lat || "";
          var lon = btn.dataset.lon || "";
          var address = btn.dataset.address || "";

          var appleUrl = "https://maps.apple.com/?q=" + encodeURIComponent(name) + "&ll=" + lat + "," + lon;
          var googleUrl = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name + " " + address);
          var osmUrl = "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lon + "#map=15/" + lat + "/" + lon;

          var appleLink = modal.querySelector('[data-modal-option="apple"]');
          var googleLink = modal.querySelector('[data-modal-option="google"]');
          var osmLink = modal.querySelector('[data-modal-option="osm"]');

          if (appleLink) appleLink.href = appleUrl;
          if (googleLink) googleLink.href = googleUrl;
          if (osmLink) osmLink.href = osmUrl;

          modalOpener = btn;
          modal.hidden = false;
          (appleLink || modal.querySelector(".places-modal-content")).focus();
        });
      });

      modal.querySelectorAll("[data-modal-close]").forEach(function (el) {
        el.addEventListener("click", closeModal);
      });

      modal.querySelectorAll("[data-modal-option]").forEach(function (link) {
        link.addEventListener("click", closeModal);
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Expandable full-week hours                                          */
  /* ------------------------------------------------------------------ */

  function _initHoursToggles() {
    document.querySelectorAll("[data-hours-toggle]:not([data-hours-init])").forEach(function (btn) {
      btn.dataset.hoursInit = "1";
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        var card = btn.closest(".places-card");
        if (!card) return;
        var week = card.querySelector("[data-week-hours]");
        if (!week) return;
        var willOpen = week.hidden;
        week.hidden = !willOpen;
        btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
        btn.classList.toggle("places-hours-toggle-open", willOpen);
      });
    });
  }

  // The server sends one summary per weekday when HERE gave no place time
  // zone; pick today's from the browser instead of trusting the server clock.
  function _initTodayHours() {
    document.querySelectorAll(".places-today-hours[data-hours-by-day]:not([data-hours-day-init])").forEach(function (el) {
      el.dataset.hoursDayInit = "1";
      try {
        var byDay = JSON.parse(el.dataset.hoursByDay || "[]");
        var today = byDay[new Date().getDay()];
        if (typeof today === "string" && today) el.textContent = today;
      } catch (e) {
        // Keep the server-rendered summary.
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */

  _initGeoButtons();
  _initPlaceCards();
  _initInteractiveMaps();
  _initDirectionsModals();
  _initHoursToggles();
  _initTodayHours();

  function _cleanupInteractiveMaps(root) {
    var maps = [];
    if (root.matches && root.matches(".places-tile-map")) maps.push(root);
    if (root.querySelectorAll) {
      root.querySelectorAll(".places-tile-map").forEach(function (mapEl) {
        maps.push(mapEl);
      });
    }
    maps.forEach(function (mapEl) {
      if (mapEl._mapState) _cancelZoomAnim(mapEl._mapState);
      if (mapEl._placesResizeObserver) {
        mapEl._placesResizeObserver.disconnect();
        mapEl._placesResizeObserver = null;
      }
      if (mapEl._placesResizeHandler) {
        window.removeEventListener("resize", mapEl._placesResizeHandler);
        mapEl._placesResizeHandler = null;
      }
    });
  }

  var initFrame = null;
  function _scheduleInit() {
    if (initFrame !== null) return;
    initFrame = requestAnimationFrame(function () {
      initFrame = null;
      _initGeoButtons();
      _initPlaceCards();
      _initInteractiveMaps();
      _initDirectionsModals();
      _initHoursToggles();
      _initTodayHours();
    });
  }

  // Respect provider/browser caching. Do not retry failures with cache-busting
  // parameters, which also amplified key/quota errors on third-party providers.
  var themeFrame = null;
  function _refreshMapAppearance() {
    if (themeFrame !== null) return;
    themeFrame = requestAnimationFrame(function () {
      themeFrame = null;
      document.querySelectorAll(".places-tile-map[data-places-map-init]").forEach(function (mapEl) {
        _renderTiles(mapEl, _getMapState(mapEl));
      });
    });
  }
  var themeObserver = new MutationObserver(_refreshMapAppearance);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  darkMedia.addEventListener("change", _refreshMapAppearance);

  var observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
      mutation.removedNodes.forEach(function (node) {
        if (node.nodeType === 1) _cleanupInteractiveMaps(node);
      });
    });
    _scheduleInit();
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
