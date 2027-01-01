/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
(function () {
  "use strict";

  const STACK_PROP = "__tmdbNavStack";
  const LOADING_CLASS = "tmdb-loading";
  const PLUGIN_API_BASE = `${window.__DEGOOG_BASE_URL__ || ""}/api/plugin/${encodeURIComponent(__PLUGIN_ID__)}`;

  function translate(key, element, values = {}) {
    const root = element?.closest?.(".tmdb-result") || document;
    const panel = element?.closest?.("[data-tmdb-i18n]") || root.querySelector("[data-tmdb-i18n]");
    let labels = {};
    try { labels = JSON.parse(panel?.getAttribute("data-tmdb-i18n") || "{}"); } catch { /* Older cached panels. */ }
    const fallback = { back: "Back", backTo: "Back to {title}", retry: "Retry", navigationError: "Could not load this view. Please try again.", imagePreview: "Image preview", closeImage: "Close image", close: "Close", openWith: "Open with", loadingEpisodes: "Loading episodes…", episodesError: "Could not load episodes. Try again later.", episode: "episode", episodes: "episodes" };
    return (labels[key] || fallback[key] || key).replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
  }

  function pluginApiUrl(path, params) {
    const search = new URLSearchParams();
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null) search.set(key, String(value));
    });
    const lang =
      document.documentElement.lang ||
      (typeof navigator !== "undefined" ? navigator.language : "");
    if (lang) search.set("lang", lang);
    const query = search.toString();
    return (
      `${PLUGIN_API_BASE}/${encodeURIComponent(path)}` +
      (query ? `?${query}` : "")
    );
  }

  // ── Answers, kept and fetched ahead ───────────────────────────────────────────
  // Every view, season and batch of cast members is asked for once per page.
  // What is likely next is fetched before the tap, so it opens at once.
  const answers = new Map();
  const ANSWER_LIMIT = 80;

  function ask(path, params) {
    const url = pluginApiUrl(path, params);
    let answer = answers.get(url);
    if (answer) return answer;
    answer = { data: null, promise: null };
    answer.promise = (async () => {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error(`TMDB ${path} fetch failed: ${res.status}`);
      const data = await res.json();
      if (!data || typeof data.html !== "string") {
        throw new Error(`TMDB ${path} response missing html`);
      }
      answer.data = data;
      return data;
    })();
    answers.set(url, answer);
    // A failure is forgotten, so the next tap tries again.
    answer.promise.catch(() => answers.delete(url));
    if (answers.size > ANSWER_LIMIT) answers.delete(answers.keys().next().value);
    return answer;
  }

  function savesData() {
    const connection = typeof navigator !== "undefined" ? navigator.connection : null;
    return Boolean(connection && (connection.saveData || /2g/.test(connection.effectiveType || "")));
  }

  // The first pictures of a view fetched ahead, so it doesn't open empty.
  function loadPictures(html, count) {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    [...parsed.querySelectorAll("img[src]")].slice(0, count).forEach((img) => {
      const picture = new Image();
      picture.fetchPriority = "low";
      picture.src = img.getAttribute("src");
    });
  }

  function questionOf(el) {
    if (el.matches("[data-tmdb-season-tab]")) {
      const tv = el.getAttribute("data-tmdb-season-tv") || el.closest("[data-tmdb-season-tv]")?.getAttribute("data-tmdb-season-tv");
      const season = el.getAttribute("data-tmdb-season-number");
      return tv && season ? ["season", { tv, season }] : null;
    }
    const type = el.getAttribute("data-tmdb-nav");
    const id = el.getAttribute("data-tmdb-id");
    return ["movie", "tv", "person"].includes(type) && /^\d+$/.test(id || "") ? [type, { id }] : null;
  }

  async function warm(el) {
    const question = questionOf(el);
    if (!question || el.__tmdbWarm) return;
    el.__tmdbWarm = true;
    try {
      loadPictures((await ask(...question).promise).html, 4);
    } catch {
      // Only a real tap asks again.
    }
  }

  // One after another and only when the page has nothing better to do.
  const waiting = [];
  let warming = false;

  const whenIdle = (run) =>
    typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 2000 }) : setTimeout(run, 300);

  function warmNext() {
    const el = waiting.shift();
    warming = Boolean(el);
    if (!el) return;
    whenIdle(async () => {
      if (el.isConnected) await warm(el);
      warmNext();
    });
  }

  function warmSoon(elements) {
    if (savesData()) return;
    waiting.push(...elements.filter((el) => el && !el.__tmdbWarm && !waiting.includes(el)));
    if (!warming) warmNext();
  }

  const WARM_CAST = 4;
  const castInView = typeof IntersectionObserver !== "function" ? null : new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      castInView.unobserve(target);
      warmSoon([...target.querySelectorAll("[data-tmdb-nav]")].slice(0, WARM_CAST));
    }
  });

  // The seasons beside the open one are the likely next taps.
  function neighbors(rail) {
    const tabs = [...rail.querySelectorAll("[data-tmdb-season-tab]")];
    const at = tabs.findIndex((tab) => tab.classList.contains("is-active"));
    return [tabs[at + 1], tabs[at + 2], tabs[at - 1]].filter(Boolean);
  }

  // A finger or mouse button going down, or a mouse resting on something, comes
  // before the click.
  const WARMABLE = "[data-tmdb-season-tab], [data-tmdb-nav]";
  let resting = 0;
  document.addEventListener("pointerdown", (e) => {
    clearTimeout(resting);
    const el = e.target?.closest?.(WARMABLE);
    if (el) warm(el);
  }, { passive: true });
  document.addEventListener("pointerover", (e) => {
    clearTimeout(resting);
    const el = e.pointerType === "mouse" ? e.target?.closest?.(WARMABLE) : null;
    if (el && !savesData()) resting = setTimeout(() => warm(el), 80);
  }, { passive: true });

  // ── Image Modal ───────────────────────────────────────────────────────────────
  let modalOverlay = null;
  let modalImg = null;

  function createModal(element) {
    if (modalOverlay) return;

    modalOverlay = document.createElement("div");
    modalOverlay.className = "tmdb-modal-overlay";
    modalOverlay.setAttribute("role", "dialog");
    modalOverlay.setAttribute("aria-modal", "true");
    modalOverlay.setAttribute("aria-label", translate("imagePreview", element));

    const closeBtn = document.createElement("button");
    closeBtn.className = "tmdb-modal-close";
    closeBtn.setAttribute("type", "button");
    closeBtn.setAttribute("aria-label", translate("closeImage", element));
    closeBtn.innerHTML = "&times;";
    closeBtn.addEventListener("click", closeModal);

    modalImg = document.createElement("img");
    modalImg.className = "tmdb-modal-img";
    modalImg.alt = "";

    modalOverlay.appendChild(closeBtn);
    modalOverlay.appendChild(modalImg);
    document.documentElement.appendChild(modalOverlay);

    modalOverlay.addEventListener("click", function (e) {
      if (e.target === modalOverlay) {
        closeModal();
      }
    });
  }

  function openModal(src, element) {
    if (!src) return;
    createModal(element);
    modalOverlay.setAttribute("aria-label", translate("imagePreview", element));
    modalOverlay.querySelector(".tmdb-modal-close").setAttribute("aria-label", translate("closeImage", element));

    modalImg.src = src;
    modalOverlay.classList.add("tmdb-modal--visible");
    document.body.style.overflow = "hidden";

    // Focus the close button for accessibility
    const closeBtn = modalOverlay.querySelector(".tmdb-modal-close");
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    if (!modalOverlay) return;
    modalOverlay.classList.remove("tmdb-modal--visible");
    document.body.style.overflow = "";
    modalImg.src = "";
  }

  // ── Service chooser ──────────────────────────────────────────────────────────
  let serviceModalOverlay = null;
  let serviceModalTitle = null;
  let serviceModalList = null;
  let serviceModalTrigger = null;

  function safeExternalUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:"
        ? url.href
        : "";
    } catch {
      return "";
    }
  }

  function createServiceModal(trigger) {
    if (serviceModalOverlay) return;

    serviceModalOverlay = document.createElement("div");
    serviceModalOverlay.className = "tmdb-service-modal-overlay";

    const dialog = document.createElement("div");
    dialog.className = "tmdb-service-modal";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "tmdb-service-modal-title");

    const closeBtn = document.createElement("button");
    closeBtn.className = "tmdb-service-modal-close";
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", translate("close", trigger));
    closeBtn.textContent = "\u00d7";
    closeBtn.addEventListener("click", closeServiceModal);

    const heading = document.createElement("div");
    heading.className = "tmdb-service-modal-heading";

    serviceModalTitle = document.createElement("h2");
    serviceModalTitle.id = "tmdb-service-modal-title";
    serviceModalTitle.className = "tmdb-service-modal-title";

    const subtitle = document.createElement("p");
    subtitle.className = "tmdb-service-modal-subtitle";
    subtitle.setAttribute("data-tmdb-service-modal-subtitle", "");

    heading.appendChild(serviceModalTitle);
    heading.appendChild(subtitle);

    serviceModalList = document.createElement("div");
    serviceModalList.className = "tmdb-service-modal-list";

    dialog.appendChild(closeBtn);
    dialog.appendChild(heading);
    dialog.appendChild(serviceModalList);
    serviceModalOverlay.appendChild(dialog);
    document.body.appendChild(serviceModalOverlay);

    serviceModalOverlay.addEventListener("click", function (event) {
      if (event.target === serviceModalOverlay) closeServiceModal();
    });
  }

  function openServiceModal(trigger) {
    let services = [];
    try {
      services = JSON.parse(trigger.getAttribute("data-tmdb-services") || "[]");
    } catch {
      return;
    }

    const validServices = services
      .map(function (service) {
        return {
          name: String(service?.name || ""),
          href: safeExternalUrl(service?.href),
          icon: String(service?.icon || ""),
        };
      })
      .filter(function (service) {
        return service.name && service.href;
      });
    if (!validServices.length) return;

    createServiceModal(trigger);
    serviceModalOverlay.querySelector("button").setAttribute("aria-label", translate("close", trigger));
    serviceModalTrigger = trigger;
    serviceModalList.replaceChildren();

    serviceModalTitle.textContent =
      trigger.getAttribute("data-tmdb-picker-heading") || translate("openWith", trigger);
    const subtitle = serviceModalOverlay.querySelector(
      "[data-tmdb-service-modal-subtitle]",
    );
    if (subtitle) {
      subtitle.textContent =
        trigger.getAttribute("data-tmdb-picker-title") || "";
    }

    validServices.forEach(function (service) {
      const option = document.createElement("a");
      option.className = "tmdb-service-option";
      option.href = service.href;
      option.target = "_blank";
      option.rel = "noopener";

      const iconWrap = document.createElement("span");
      iconWrap.className = "tmdb-service-option-icon";
      if (service.icon) {
        const icon = document.createElement("img");
        icon.src = service.icon;
        icon.alt = "";
        icon.width = 24;
        icon.height = 24;
        icon.loading = "lazy";
        iconWrap.appendChild(icon);
      } else {
        iconWrap.textContent = service.name.slice(0, 1).toUpperCase();
      }

      const label = document.createElement("span");
      label.className = "tmdb-service-option-label";
      label.textContent = service.name;

      const arrow = document.createElement("span");
      arrow.className = "tmdb-service-option-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "\u2197";

      option.appendChild(iconWrap);
      option.appendChild(label);
      option.appendChild(arrow);
      option.addEventListener("click", function () {
        window.setTimeout(closeServiceModal, 0);
      });
      serviceModalList.appendChild(option);
    });

    serviceModalOverlay.classList.add("tmdb-service-modal--visible");
    document.body.style.overflow = "hidden";
    const firstOption = serviceModalList.querySelector(".tmdb-service-option");
    if (firstOption) firstOption.focus();
  }

  function closeServiceModal() {
    if (!serviceModalOverlay) return;
    serviceModalOverlay.classList.remove("tmdb-service-modal--visible");
    document.body.style.overflow = "";
    if (serviceModalTrigger?.isConnected) serviceModalTrigger.focus();
    serviceModalTrigger = null;
  }

  document.addEventListener("keydown", function (e) {
    if (
      e.key === "Escape" &&
      serviceModalOverlay &&
      serviceModalOverlay.classList.contains("tmdb-service-modal--visible")
    ) {
      e.preventDefault();
      closeServiceModal();
      return;
    }
    if (
      e.key === "Escape" &&
      modalOverlay &&
      modalOverlay.classList.contains("tmdb-modal--visible")
    ) {
      e.preventDefault();
      closeModal();
    }
  });

  // ── Navigation helpers ───────────────────────────────────────────────────────

  function esc(s) {
    return String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }

  function findRoot(el) {
    return el && el.closest ? el.closest(".tmdb-result") : null;
  }

  function currentLabel(root) {
    if (!root) return "";
    const panel = root.querySelector(":scope > .tmdb-panel, .tmdb-panel");
    if (panel && panel.dataset && panel.dataset.tmdbLabel) {
      return panel.dataset.tmdbLabel;
    }
    return "";
  }

  function getStack(root) {
    if (!root[STACK_PROP]) root[STACK_PROP] = [];
    return root[STACK_PROP];
  }

  function backButtonHtml(label, root) {
    const text = `\u2190 ${esc(label || translate("back", root))}`;
    const aria = esc(label ? translate("backTo", root, { title: label }) : translate("back", root));
    return (
      `<button type="button" class="tmdb-back-btn" aria-label="${aria}" ` +
      `data-tmdb-back="1">${text}</button>`
    );
  }

  function renderStackedHtml(root, newInnerHtml) {
    const stack = getStack(root);
    if (stack.length === 0) {
      // No history — just the new content, no back button.
      root.innerHTML = newInnerHtml;
      return;
    }
    const prevLabel = stack[stack.length - 1].label || "";
    root.innerHTML = backButtonHtml(prevLabel, root) + newInnerHtml;
  }

  async function navigate(root, type, id, fallbackName) {
    if (!root || !["movie", "tv", "person"].includes(type) || !/^\d+$/.test(String(id)) || root.classList.contains(LOADING_CLASS)) return;
    root.querySelector(".tmdb-navigation-error")?.remove();

    // Capture current state for the back stack.
    const label = currentLabel(root) || "";
    const html = root.innerHTML;
    const stack = getStack(root);
    stack.push({ html, label });

    root.classList.add(LOADING_CLASS);
    root.setAttribute("aria-busy", "true");

    try {
      const answer = ask(type, { id });
      const data = answer.data || (await answer.promise);
      if (!data.html) throw new Error("TMDB nav response missing html");
      renderStackedHtml(root, data.html);
      initSeasonRails(root);
      initTvRailHeightSync(root);
      // Scroll the slot into view so the user sees the new panel.
      try {
        root.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch {
        // Older browsers: ignore.
      }
    } catch (err) {
      // Roll back the stack push since the navigation failed.
      stack.pop();
      const error = document.createElement("div");
      error.className = "tmdb-navigation-error";
      error.setAttribute("role", "alert");
      const message = document.createElement("span");
      message.textContent = translate("navigationError", root);
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = translate("retry", root);
      retry.addEventListener("click", () => navigate(root, type, id, fallbackName));
      error.append(message, retry);
      root.appendChild(error);
      if (window && window.console) {
        console.warn("[tmdb] navigation failed:", err, {
          type,
          id,
          fallbackName,
        });
      }
    } finally {
      root.classList.remove(LOADING_CLASS);
      root.removeAttribute("aria-busy");
    }
  }

  // Restored HTML still carries the init flags of the elements it was copied
  // from, but none of their listeners or observers, so clear them before the
  // rails and carousels are initialised again.
  function resetRestoredState(root) {
    root
      .querySelectorAll("[data-tmdb-season-rail-init], [data-tmdb-cast-init]")
      .forEach((el) => {
        delete el.dataset.tmdbSeasonRailInit;
        delete el.dataset.tmdbCastInit;
      });
    root.querySelectorAll("[data-tmdb-episodes]").forEach((el) => {
      delete el.dataset.tmdbSeasonRequested;
    });
  }

  function goBack(root) {
    if (!root || root.classList.contains(LOADING_CLASS)) return;
    const stack = getStack(root);
    const prev = stack.pop();
    if (!prev) return;
    root.innerHTML = prev.html;
    resetRestoredState(root);
    initCastCarousels(root);
    initSeasonRails(root);
    initTvRailHeightSync(root);
    try {
      root.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch {
      // ignore
    }
  }

  // ── TV layout: cap the episodes rail to the main column height (side-by-side) ─
  function teardownTvRailSync(body) {
    const sync = body && body.__tmdbTvRailSync;
    if (sync) {
      try {
        sync.roMain.disconnect();
      } catch {
        /* ignore */
      }
      if (sync.roContainer) {
        try {
          sync.roContainer.disconnect();
        } catch {
          /* ignore */
        }
      }
      if (sync.roBand) {
        try {
          sync.roBand.disconnect();
        } catch {
          /* ignore */
        }
      }
      delete body.__tmdbTvRailSync;
    }
    if (body && body.querySelector) {
      const railEl = body.querySelector(".tmdb-tv-rail");
      if (railEl && railEl.style) {
        railEl.style.removeProperty("height");
        railEl.style.removeProperty("max-height");
        railEl.style.removeProperty("min-height");
        railEl.style.removeProperty("overflow");
      }
    }
    if (body && body.style) {
      body.style.removeProperty("--tmdb-tv-main-height");
    }
  }

  /** Hero column height only (cast sits below the band in wide layouts). */
  function measureTvMainRailHeight(main) {
    if (!main || !main.getBoundingClientRect) return 0;
    return Math.ceil(main.getBoundingClientRect().height);
  }

  function setupTvRailSync(body) {
    if (!body || !body.querySelector) return;
    const band = body.querySelector(".tmdb-tv-band");
    const main = body.querySelector(".tmdb-tv-main");
    const rail = body.querySelector(".tmdb-tv-rail");
    if (!main || !rail) return;

    teardownTvRailSync(body);

    const rowHost = band || body;
    const container = body.closest(".tmdb-result") || null;
    let raf = 0;
    function apply() {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        raf = 0;
        if (!body.isConnected || !rail.isConnected) return;
        /* Grid band: rail height follows the grid cell; do not pin to hero column height. */
        if (body.querySelector(".tmdb-tv-band-head")) {
          body.style.removeProperty("--tmdb-tv-main-height");
          rail.style.removeProperty("height");
          rail.style.removeProperty("max-height");
          rail.style.removeProperty("min-height");
          rail.style.removeProperty("overflow");
          return;
        }
        const dir = window.getComputedStyle(rowHost).flexDirection;
        if (dir !== "row") {
          body.style.removeProperty("--tmdb-tv-main-height");
          rail.style.removeProperty("height");
          rail.style.removeProperty("max-height");
          rail.style.removeProperty("min-height");
          rail.style.removeProperty("overflow");
          return;
        }
        const h = measureTvMainRailHeight(main);
        if (h < 1) return;
        body.style.setProperty("--tmdb-tv-main-height", h + "px");
        /* Flex items use min-height:auto by default; episode content can force the rail
           taller than `height` unless min-height is explicitly 0. Inline beats themes. */
        rail.style.setProperty("height", h + "px");
        rail.style.setProperty("max-height", h + "px");
        rail.style.setProperty("min-height", "0");
        rail.style.setProperty("overflow", "hidden");
      });
    }

    const roMain = new ResizeObserver(apply);
    const roBand = band ? new ResizeObserver(apply) : null;
    const roContainer = container
      ? new ResizeObserver(apply)
      : null;
    roMain.observe(main);
    if (roBand && band) roBand.observe(band);
    if (roContainer && container) roContainer.observe(container);
    body.__tmdbTvRailSync = { roMain, roContainer, roBand, apply };
    apply();
  }

  function initTvRailHeightSync(scope) {
    const root =
      scope && scope.querySelectorAll ? scope : document;
    const bodies = new Set();
    if (
      root.nodeType === 1 &&
      root.matches &&
      root.matches(".tmdb-tv-body")
    ) {
      bodies.add(root);
    }
    root.querySelectorAll(".tmdb-tv-body").forEach((b) => bodies.add(b));
    bodies.forEach(setupTvRailSync);
  }

  // ── Horizontal strips (cast cards, season tabs): scroll step + nav enabled state
  function horizontalStripScrollStep(scrollEl, itemSelector) {
    let step = Math.max(220, Math.floor(scrollEl.clientWidth * 0.88));
    const item = scrollEl.querySelector(itemSelector);
    if (item && typeof item.getBoundingClientRect === "function") {
      const w = item.getBoundingClientRect().width;
      if (w > 0) {
        step = Math.ceil(w * 1.35 + 14);
      }
    }
    return Math.max(1, Math.round(step * 1.5));
  }

  function updateHorizontalScrollNav(scrollEl, prevBtn, nextBtn) {
    if (!scrollEl || !prevBtn || !nextBtn) return;
    const max = scrollEl.scrollWidth - scrollEl.clientWidth;
    if (max <= 2) {
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }
    const left = scrollEl.scrollLeft;
    prevBtn.disabled = left <= 2;
    nextBtn.disabled = left >= max - 2;
  }

  // A long cast arrives in batches; the panel only brings the first people.
  async function addCast(carousel, refresh) {
    const { tmdbCastType: type, tmdbCastId: id, tmdbCastNext: from } = carousel.dataset;
    if (!from || carousel.__tmdbCastLoading) return;
    carousel.__tmdbCastLoading = true;
    try {
      const data = await ask("cast", { type, id, from }).promise;
      carousel.querySelector(".tmdb-cast-strip").insertAdjacentHTML("beforeend", data.html);
      if (data.next) carousel.dataset.tmdbCastNext = data.next;
      else delete carousel.dataset.tmdbCastNext;
    } catch {
      // The next swipe tries again.
      return;
    } finally {
      carousel.__tmdbCastLoading = false;
    }
    refresh();
  }

  function initCastCarousel(carousel) {
    if (!carousel || carousel.dataset.tmdbCastInit === "1") return;
    const scrollEl = carousel.querySelector(".tmdb-cast-scroll");
    const prevBtn = carousel.querySelector('[data-tmdb-cast-nav="prev"]');
    const nextBtn = carousel.querySelector('[data-tmdb-cast-nav="next"]');
    if (!scrollEl || !prevBtn || !nextBtn) return;
    carousel.dataset.tmdbCastInit = "1";

    const refresh = function () {
      updateHorizontalScrollNav(scrollEl, prevBtn, nextBtn);
      // Two screens before the end, the next people are fetched.
      if (scrollEl.scrollLeft > 0 && scrollEl.scrollWidth - scrollEl.scrollLeft < scrollEl.clientWidth * 3) {
        addCast(carousel, refresh);
      }
    };

    scrollEl.addEventListener("scroll", refresh, { passive: true });
    castInView?.observe(carousel);
    const ro = new ResizeObserver(refresh);
    ro.observe(scrollEl);
    ro.observe(carousel);
    refresh();
  }

  function initCastCarousels(scope) {
    const root = scope && scope.querySelectorAll ? scope : document;
    root.querySelectorAll(".tmdb-cast-carousel").forEach(initCastCarousel);
  }

  function formatMediumDateFromIso(iso) {
    if (!iso || typeof iso !== "string") return "";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!m) return "";
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(dt.getTime())) return "";
    const options = { month: "short", day: "numeric", year: "numeric" };
    const lang = (document.documentElement.lang || "").trim();
    try {
      return dt.toLocaleDateString(lang || undefined, options);
    } catch {
      return dt.toLocaleDateString(undefined, options);
    }
  }

  function seasonFactsAriaLineFromObject(facts, element) {
    if (!facts || typeof facts !== "object") return "";
    const ep =
      facts.episodeCount > 0
        ? `${facts.episodeCount} ${translate(facts.episodeCount === 1 ? "episode" : "episodes", element)}`
        : "";
    const rt =
      typeof facts.runtimeTotal === "string" ? facts.runtimeTotal.trim() : "";
    const dr =
      typeof facts.dateRange === "string" ? facts.dateRange.trim() : "";
    return [dr, rt, ep].filter(Boolean).join(" \u00B7 ");
  }

  /** DOM order date → runtime → episodes (matches LTR reading order). */
  function seasonFactsHtmlFromObject(facts, element) {
    if (!facts || typeof facts !== "object") return "";
    const ep =
      facts.episodeCount > 0
        ? `${facts.episodeCount} ${translate(facts.episodeCount === 1 ? "episode" : "episodes", element)}`
        : "";
    const rt =
      typeof facts.runtimeTotal === "string" ? facts.runtimeTotal.trim() : "";
    const dr =
      typeof facts.dateRange === "string" ? facts.dateRange.trim() : "";
    const seg = (t) =>
      `<span class="tmdb-season-facts__seg" dir="ltr">${esc(t)}</span>`;
    const parts = [];
    if (dr) parts.push(seg(dr));
    if (rt) parts.push(seg(rt));
    if (ep) parts.push(seg(ep));
    if (parts.length === 0) {
      return `<span class="tmdb-season-facts__seg" dir="ltr">\u2014</span>`;
    }
    return parts.join(
      `<span class="tmdb-season-facts__sep" aria-hidden="true">\u00B7</span>`,
    );
  }

  function applySeasonFacts(factsEl, facts) {
    if (!factsEl) return;
    const aria = seasonFactsAriaLineFromObject(facts, factsEl) || "\u2014";
    factsEl.setAttribute("aria-label", aria);
    factsEl.innerHTML = seasonFactsHtmlFromObject(facts, factsEl);
  }

  function provisionalSeasonFactsFromTab(btn) {
    const epRaw = btn.getAttribute("data-tmdb-season-episode-count") || "0";
    const episodeCount = parseInt(epRaw, 10);
    const safeEp = Number.isNaN(episodeCount) ? 0 : episodeCount;
    const air = btn.getAttribute("data-tmdb-season-air-date") || "";
    const dateRange = formatMediumDateFromIso(air);
    return {
      episodeCount: safeEp,
      dateRange,
      runtimeTotal: "",
    };
  }

  // ── TV seasons rail: horizontal tabs + lazy-loaded episodes ─────────────────
  async function loadSeasonEpisodes(episodesEl, tvId, seasonNumber, factsEl) {
    if (!episodesEl || !tvId || seasonNumber == null || seasonNumber === "") return;
    const key = String(seasonNumber);
    // The last clicked season owns the episodes pane; slower responses for
    // seasons clicked earlier are kept but never rendered over it.
    episodesEl.dataset.tmdbSeasonRequested = key;
    const isCurrent = () => episodesEl.dataset.tmdbSeasonRequested === key;
    const show = (data) => {
      episodesEl.innerHTML = data.html;
      episodesEl.dataset.tmdbSeasonActive = key;
      if (factsEl && data.seasonFacts && typeof data.seasonFacts === "object") {
        applySeasonFacts(factsEl, data.seasonFacts);
      }
    };

    const answer = ask("season", { tv: tvId, season: seasonNumber });
    if (answer.data) {
      show(answer.data);
      return;
    }

    episodesEl.innerHTML =
      `<div class="tmdb-episodes-loading">${esc(translate("loadingEpisodes", episodesEl))}</div>`;

    try {
      const data = await answer.promise;
      if (isCurrent()) show(data);
    } catch (err) {
      if (window && window.console) {
        console.warn("[tmdb] season fetch failed:", err);
      }
      if (!isCurrent()) return;
      episodesEl.innerHTML =
        '<div class="tmdb-episodes-error">' +
        esc(translate("episodesError", episodesEl)) +
        "</div>";
    }
  }

  function updateSeasonButtons(rail, activeBtn) {
    rail.querySelectorAll("[data-tmdb-season-tab]").forEach((btn) => {
      const isActive = btn === activeBtn;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
  }

  async function activateSeasonTab(rail, btn) {
    if (!rail || !btn) return;
    const tvId = btn.getAttribute("data-tmdb-season-tv") || rail.getAttribute("data-tmdb-season-tv");
    const seasonNumber = btn.getAttribute("data-tmdb-season-number");
    const episodesEl = rail.querySelector("[data-tmdb-episodes]");
    const overviewEl = rail.querySelector("[data-tmdb-season-overview]");
    const factsEl = rail.querySelector("[data-tmdb-season-facts]");
    if (!tvId || !seasonNumber || !episodesEl) return;

    updateSeasonButtons(rail, btn);

    if (factsEl) {
      applySeasonFacts(factsEl, provisionalSeasonFactsFromTab(btn));
    }

    if (overviewEl) {
      const encoded = btn.getAttribute("data-tmdb-season-overview-uri") || "";
      let overviewText = "";
      try {
        overviewText = encoded ? decodeURIComponent(encoded) : "";
      } catch {
        overviewText = "";
      }
      overviewText = overviewText.replace(/\s+/g, " ").trim();
      overviewEl.textContent = overviewText;
      overviewEl.classList.toggle("tmdb-season-overview--empty", !overviewText);
    }

    await loadSeasonEpisodes(episodesEl, tvId, seasonNumber, factsEl);
    warmSoon(neighbors(rail));
  }

  function initSeasonRail(rail) {
    if (!rail || rail.dataset.tmdbSeasonRailInit === "1") return;
    rail.dataset.tmdbSeasonRailInit = "1";

    const carousel = rail.querySelector(".tmdb-seasons-carousel");
    const scrollEl = rail.querySelector(".tmdb-seasons-scroll");
    const leftBtn = rail.querySelector('[data-tmdb-season-scroll="left"]');
    const rightBtn = rail.querySelector('[data-tmdb-season-scroll="right"]');
    const tabs = Array.from(rail.querySelectorAll("[data-tmdb-season-tab]"));
    if (!scrollEl || !leftBtn || !rightBtn || tabs.length === 0) return;

    const refresh = function () {
      updateHorizontalScrollNav(scrollEl, leftBtn, rightBtn);
    };

    scrollEl.addEventListener("scroll", refresh, { passive: true });
    const ro = new ResizeObserver(refresh);
    ro.observe(scrollEl);
    if (carousel) ro.observe(carousel);
    refresh();

    tabs.forEach((btn) => {
      btn.addEventListener("click", () => activateSeasonTab(rail, btn));
    });

    const initiallyActive =
      rail.querySelector("[data-tmdb-season-tab].is-active") || tabs[0];
    activateSeasonTab(rail, initiallyActive);
  }

  function initSeasonRails(scope) {
    const root = scope && scope.querySelectorAll ? scope : document;
    root
      .querySelectorAll("[data-tmdb-seasons-rail]")
      .forEach((rail) => initSeasonRail(rail));
  }

  const seasonRailObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (!m.addedNodes || m.addedNodes.length === 0) continue;
      m.addedNodes.forEach((node) => {
        if (!node || node.nodeType !== 1) return;
        if (node.matches && node.matches("[data-tmdb-seasons-rail]")) {
          initSeasonRail(node);
          initTvRailHeightSync(node);
          return;
        }
        if (node.matches && node.matches(".tmdb-cast-carousel")) {
          initCastCarousel(node);
          return;
        }
        if (node.querySelectorAll) {
          initSeasonRails(node);
          initTvRailHeightSync(node);
          initCastCarousels(node);
        }
      });
    }
  });

  // Click delegation: works for cast cards, back button, image modal, and any
  // future element with [data-tmdb-nav="..."] + [data-tmdb-id="..."].
  document.addEventListener(
    "click",
    function (e) {
      const target = e.target;
      if (!target || !target.closest) return;

      const tabButton = target.closest("[data-tmdb-tab-index]");
      if (tabButton) {
        const tabs = tabButton.closest(".tmdb-tabs");
        const selectedIndex = Number(
          tabButton.getAttribute("data-tmdb-tab-index"),
        );
        if (!tabs || !Number.isInteger(selectedIndex)) return;

        e.preventDefault();
        tabs.querySelectorAll(".tmdb-tab-btn").forEach(function (button, index) {
          const selected = index === selectedIndex;
          button.classList.toggle("tmdb-tab-btn--active", selected);
          button.setAttribute("aria-selected", selected ? "true" : "false");
        });
        tabs.querySelectorAll(".tmdb-tab-panel").forEach(function (panel, index) {
          panel.hidden = index !== selectedIndex;
        });
        return;
      }

      const servicePicker = target.closest("[data-tmdb-service-picker]");
      if (servicePicker) {
        e.preventDefault();
        e.stopPropagation();
        openServiceModal(servicePicker);
        return;
      }

      const imgEl = target.closest("[data-tmdb-modal-src]");
      if (imgEl) {
        const src = imgEl.getAttribute("data-tmdb-modal-src");
        if (src) {
          e.preventDefault();
          e.stopPropagation();
          openModal(src, target);
          return;
        }
      }

      // Cast carousel arrows (above cards; must run before [data-tmdb-nav])
      const castNavBtn = target.closest("[data-tmdb-cast-nav]");
      if (castNavBtn) {
        const carousel = castNavBtn.closest(".tmdb-cast-carousel");
        const scrollEl = carousel?.querySelector(".tmdb-cast-scroll");
        if (carousel && scrollEl && !castNavBtn.disabled) {
          e.preventDefault();
          e.stopPropagation();
          const dir = castNavBtn.getAttribute("data-tmdb-cast-nav");
          const step = horizontalStripScrollStep(scrollEl, ".tmdb-cast-card");
          scrollEl.scrollBy({
            left: dir === "prev" ? -step : step,
            behavior: "smooth",
          });
          return;
        }
      }

      const seasonNavBtn = target.closest("[data-tmdb-season-scroll]");
      if (seasonNavBtn) {
        const carousel = seasonNavBtn.closest(".tmdb-seasons-carousel");
        const scrollEl = carousel?.querySelector(".tmdb-seasons-scroll");
        if (carousel && scrollEl && !seasonNavBtn.disabled) {
          e.preventDefault();
          e.stopPropagation();
          const dir = seasonNavBtn.getAttribute("data-tmdb-season-scroll");
          const step = horizontalStripScrollStep(scrollEl, ".tmdb-season-tab");
          const delta = dir === "left" ? -step : step;
          scrollEl.scrollBy({ left: delta, behavior: "smooth" });
          return;
        }
      }

      const back = target.closest("[data-tmdb-back]");
      if (back) {
        const root = findRoot(back);
        if (!root) return;
        e.preventDefault();
        e.stopPropagation();
        goBack(root);
        return;
      }

      const navEl = target.closest("[data-tmdb-nav]");
      if (!navEl) return;
      // The second half of a double-click would land on the view that just opened.
      if (e.detail > 1) return;

      // If the click happened on an internal anchor inside the nav card
      // (e.g. an external TMDB link we add later), let the anchor handle it.
      const anchor = target.closest("a");
      if (anchor && navEl.contains(anchor) && anchor !== navEl) return;

      const type = navEl.getAttribute("data-tmdb-nav");
      const id = navEl.getAttribute("data-tmdb-id");
      const name = navEl.getAttribute("data-tmdb-name") || "";
      if (!type || !id) return;

      const root = findRoot(navEl);
      if (!root) return;

      e.preventDefault();
      e.stopPropagation();
      navigate(root, type, id, name);
    },
    false,
  );

  document.addEventListener(
    "error",
    function (event) {
      const image = event.target;
      if (
        !image ||
        image.tagName !== "IMG" ||
        !image.hasAttribute("data-tmdb-image-fallback")
      ) {
        return;
      }

      const fallback = image.getAttribute("data-tmdb-image-fallback");
      if (fallback === "combo") {
        const placeholder = document.createElement("div");
        placeholder.className = "tmdb-combo-placeholder";
        image.replaceWith(placeholder);
      } else if (fallback === "cast") {
        image.hidden = true;
        const initial = image.nextElementSibling;
        if (initial) initial.style.display = "flex";
      } else if (fallback === "person") {
        const photo = image.closest(
          ".tmdb-person-photo, .tmdb-person-portrait-button, .tmdb-person-gallery-item",
        );
        if (photo) {
          photo.hidden = true;
        } else {
          image.hidden = true;
        }
      }
    },
    true,
  );

  // Keyboard accessibility: Enter/Space on a focused nav element activates it.
  document.addEventListener(
    "keydown",
    function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      const target = e.target;
      if (!target || !target.matches) return;

      if (target.matches("[data-tmdb-back]")) {
        e.preventDefault();
        const root = findRoot(target);
        if (root) goBack(root);
        return;
      }

      if (target.matches("[data-tmdb-modal-src]")) {
        e.preventDefault();
        const src = target.getAttribute("data-tmdb-modal-src");
        if (src) openModal(src, target);
        return;
      }

      if (target.matches("[data-tmdb-nav]")) {
        e.preventDefault();
        const type = target.getAttribute("data-tmdb-nav");
        const id = target.getAttribute("data-tmdb-id");
        const name = target.getAttribute("data-tmdb-name") || "";
        const root = findRoot(target);
        if (root && type && id) navigate(root, type, id, name);
      }
    },
    false,
  );

  initSeasonRails(document);
  initTvRailHeightSync(document);
  initCastCarousels(document);
  seasonRailObserver.observe(document.body, {
    childList: true,
    subtree: true,
  });
})();
