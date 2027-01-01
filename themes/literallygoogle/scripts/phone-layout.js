// Phone layout: the best answer first, everything else in rows that open in
// place, then the results. Runs below 768px on every tab but Images, for any
// extension. design.md ("Phone layout") has the contract cards can opt in to.
(() => {
    const page = document.getElementById("results-page");
    if (!page) return;

    const PHONE = window.matchMedia("(max-width: 767px)");
    const CALM = window.matchMedia("(prefers-reduced-motion: reduce)");
    const HEAD_CLASS = "lg-phone";
    const ON_CLASS = "lg-compact";
    const SPLIT_CLASS = "lg-compact-split";
    const ENDLESS_CLASS = "lg-compact-endless";
    const KIND = "data-lg-kind";
    const OPEN = "data-lg-open";
    const PLACE = "data-lg-row-place";
    const STATE = "data-compact-state";
    const MOVING = "data-lg-moving";
    const LABEL = "data-compact-label";
    // search.js: what the visitor did with Engine Performance, and its setting.
    const ENGINES_CHOICE = "data-lg-sidebar-user-engine";
    const ENGINES_MODE = "data-sidebar-panels-mobile";
    // A box from another extension shows whole up to this height.
    const SHORT_BOX = 160;
    const PANELS = [
        "#slot-full-width-above-results > *",
        "#at-a-glance > *",
        "#slot-above-results > *",
        "#slot-above-sidebar > *",
        "#results-sidebar > :not(.skeleton-sidebar)",
        "#slot-below-sidebar > *",
    ].join();
    const HOSTS = PANELS.split(",").map(panels => panels.split(" > ")[0]);
    // Something to type in, pick from or play: the tool itself is the answer.
    const CONTROLS = "input:not([type='hidden']), select, textarea, canvas, [contenteditable='true']";
    const ANSWER = `[${LABEL}], [data-compact="answer"]`;

    const icon = (path, name = "") =>
        `<svg class="lg-row-icon${name}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const CHEVRON = icon('<path d="m6 9 6 6 6-6"/>', " lg-row-chevron");
    const ICONS = {
        ai: icon('<path d="M12 4l1.800 6.200L20 12l-6.200 1.800L12 20l-1.800-6.200L4 12l6.200-1.800z"/>'),
        code: icon('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m9 9-2 3 2 3M15 9l2 3-2 3"/>'),
        engines: icon('<path d="M6 19v-6M12 19V5M18 19v-9"/>'),
        about: icon('<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.01"/>'),
        box: icon('<rect x="4" y="4" width="6" height="6" rx="1.500"/><rect x="14" y="4" width="6" height="6" rx="1.500"/><rect x="4" y="14" width="6" height="6" rx="1.500"/><rect x="14" y="14" width="6" height="6" rx="1.500"/>'),
    };
    const TEXT = {
        readAll: "Read it all",
        showLess: "Show less",
        resultCount: "{count} results",
        secondsShort: "{time} s",
    };

    function text(key) {
        const value = page.getAttribute(`data-t-${key.replace(/([A-Z])/g, "-$1").toLowerCase()}`);
        return value && !value.includes(`.${key}`) ? value : TEXT[key];
    }

    function wanted() {
        return PHONE.matches && document.documentElement.getAttribute("data-phone-layout") !== "classic";
    }

    function isOn() {
        return (
            wanted() &&
            (page.getAttribute("data-lg-search-type") || "web") !== "images" &&
            !page.classList.contains("lg-command-mode") &&
            !document.getElementById("results-layout")?.classList.contains("media-mode")
        );
    }

    /* ── What each panel is ── */

    function isKnowledgeRow(panel) {
        return (
            panel.parentElement?.id === "results-sidebar" &&
            !panel.classList.contains("theme-plugin-panel") &&
            Boolean(panel.querySelector(":scope > .sidebar-accordion-toggle")?.textContent?.trim())
        );
    }

    function kindOf(panel) {
        if (panel.querySelector(".sra-card")) return "chips";
        if (panel.querySelector("[data-slot-bare]")) return "strip";
        if (panel.querySelector(".engine-stat-row") || panel.classList.contains("streaming-engine-panel")) return "engines";
        if (panel.querySelector(".related-search-link")) return "related";
        if (panel.querySelector(".glance-ai")) return "row";
        if (panel.matches(".glance-box") || panel.querySelector(".glance-snippet, .skeleton-glance")) return "glance";
        if (panel.querySelector(`${ANSWER}, ${CONTROLS}`)) return "answer";
        if (isKnowledgeRow(panel)) return "row";
        // Measured whole, so a box keeps its kind once it has become a row.
        if (panel.getAttribute(KIND) === "row") return "row";
        return panel.getBoundingClientRect().height > SHORT_BOX ? "row" : "box";
    }

    function rowName(panel) {
        const named = panel.querySelector(
            ".results-slot-panel-title, .glance-ai-title, [data-theme-panel-title], h1, h2, h3, h4",
        );
        const name = named?.getAttribute("data-theme-panel-title") || named?.textContent?.trim();
        if (name) return name;
        const id = (panel.getAttribute("data-slot") || "").replace(/-slot$/, "").split("-").pop() || "";
        return id ? id[0].toUpperCase() + id.slice(1) : text("readAll");
    }

    function rowIcon(panel) {
        if (panel.getAttribute(KIND) === "engines") return ICONS.engines;
        if (panel.querySelector(".glance-ai")) return ICONS.ai;
        if (panel.querySelector(".wiki-card, .kp-title, .kp-description")) return ICONS.about;
        return /git|code|npm|stack/i.test(panel.getAttribute("data-slot") || "") ? ICONS.code : ICONS.box;
    }

    function rowSide(panel) {
        if (panel.getAttribute(KIND) === "engines") return engineSummary();
        if (panel.querySelector(".wiki-card")) return "Wikipedia";
        return panel.querySelector(".glance-ai-sources-label")?.textContent?.trim() || "";
    }

    // Core's "About 176 results (0.46 seconds)" line, in any language.
    function engineSummary() {
        const line = document.getElementById("results-meta")?.textContent || "";
        const count = line.replace(/\(.*$/, "").match(/\d[\d.,\u00a0\u202f]*/)?.[0].trim();
        const time = line.match(/\((\d+(?:[.,]\d+)?)/)?.[1];
        return [
            count && text("resultCount").replace("{count}", count),
            time && text("secondsShort").replace("{time}", time),
        ].filter(Boolean).join(" · ");
    }

    /* ── Rows ── */

    function makeRow(label, open) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "lg-row";
        row.setAttribute("aria-expanded", String(open));
        const name = document.createElement("span");
        name.textContent = label;
        row.append(name);
        row.insertAdjacentHTML("beforeend", CHEVRON);
        return row;
    }

    function setSide(host, before, side) {
        let small = host.querySelector(":scope > .lg-row-side");
        if (!side) {
            small?.remove();
            return;
        }
        if (!small) {
            small = document.createElement("small");
            small.className = "lg-row-side";
            host.insertBefore(small, before);
        }
        if (small.textContent !== side) small.textContent = side;
    }

    // Core draws these two sidebar panels as accordions already.
    function dressAccordion(panel) {
        const toggle = panel.querySelector(":scope > .sidebar-accordion-toggle");
        if (!toggle) return false;
        if (!toggle.querySelector(":scope > .lg-row-icon")) toggle.insertAdjacentHTML("afterbegin", rowIcon(panel));
        setSide(toggle, toggle.querySelector(":scope > .accordion-chevron"), rowSide(panel));
        return true;
    }

    function dressRow(panel) {
        if (dressAccordion(panel)) return;
        let row = panel.querySelector(":scope > .lg-row");
        if (!row) {
            row = makeRow(rowName(panel), panel.hasAttribute(OPEN));
            row.insertAdjacentHTML("afterbegin", rowIcon(panel));
            panel.prepend(row);
        }
        setSide(row, row.lastElementChild, rowSide(panel));
    }

    function dressCard(panel) {
        const card = panel.querySelector(`[${LABEL}]`);
        const more = card?.querySelector("[data-compact-more]");
        if (!card || !more) return;
        const open = panel.hasAttribute(OPEN);
        card.querySelectorAll("[data-compact-only]").forEach(node => {
            node.hidden = false;
        });
        const state = open ? "open" : "closed";
        if (card.getAttribute(STATE) !== state) card.setAttribute(STATE, state);
        if (card.querySelector(".lg-row")) return;
        const row = makeRow(card.getAttribute(LABEL), open);
        const spot = card.querySelector("[data-compact-row]");
        if (spot) spot.append(row);
        else more.before(row);
    }

    function dressGlance(panel) {
        const snippet = panel.querySelector(".glance-snippet");
        if (!snippet || panel.querySelector(":scope > .lg-row")) return;
        if (snippet.scrollHeight <= snippet.clientHeight + 2) return;
        panel.append(makeRow(text("readAll"), false));
    }

    const heightOf = panel => panel.getBoundingClientRect().height;
    const moves = new WeakMap();

    function stopMove(panel) {
        const move = moves.get(panel);
        moves.delete(panel);
        move?.cancel();
        panel.removeAttribute(MOVING);
    }

    // The panel grows or shrinks to its new height. A closing one keeps its
    // details in view on the way, so `done` is what hides them. Only the part on
    // screen slides: all of a long answer would rush past too fast to see. Safari
    // shows the page under its bottom bar as well, hence the room to spare.
    const BELOW_SCREEN = 60;

    function startMove(panel, before, after, way, done) {
        const open = way === "open";
        const edge = Math.max(window.innerHeight + BELOW_SCREEN - panel.getBoundingClientRect().top, Math.min(before, after));
        const from = Math.min(before, edge);
        const to = Math.min(after, edge);
        if (CALM.matches || Math.abs(from - to) < 1) {
            done();
            return;
        }
        const [time, easing] = getComputedStyle(page).getPropertyValue(open ? "--lg-sheet-in" : "--lg-sheet-out").trim().split(" ");
        const duration = parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
        const move = panel.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration, easing, fill: "forwards" });
        moves.set(panel, move);
        panel.setAttribute(MOVING, way);
        move.onfinish = () => {
            if (moves.get(panel) !== move) return;
            done();
            stopMove(panel);
            // A closed answer's source takes the place of its last visible line.
            if (!open) panel.querySelectorAll(".glance-link").forEach(link => link.animate([{ opacity: 0 }, { opacity: 1 }], 120));
        };
    }

    function unfold(panel, row, open) {
        panel.toggleAttribute(OPEN, open);
        const kind = panel.getAttribute(KIND);
        if (kind === "answer") panel.querySelector(`[${LABEL}]`)?.setAttribute(STATE, open ? "open" : "closed");
        if (kind === "glance") row.firstElementChild.textContent = text(open ? "showLess" : "readAll");
    }

    function toggle(row) {
        const panel = row.closest(`[${KIND}]`);
        if (!panel) return;
        const open = row.getAttribute("aria-expanded") !== "true";
        const from = heightOf(panel);
        stopMove(panel);
        row.setAttribute("aria-expanded", String(open));
        unfold(panel, row, open);
        const to = heightOf(panel);
        if (!open) unfold(panel, row, true);
        startMove(panel, from, to, open ? "open" : "closed", () => unfold(panel, row, open));
        // Charts, maps and carousels had no size while they were hidden.
        if (open) window.dispatchEvent(new Event("resize"));
    }

    // Core opens its own accordions, and an AI answer its own "Read more", so
    // those are measured around the click.
    function followOwnButton(event) {
        const button = event.target?.closest?.(".sidebar-accordion-toggle, .glance-ai-expand, .glance-ai-collapse");
        const panel = button?.closest(`[${KIND}]`);
        if (!panel) return;
        const accordion = button.matches(".sidebar-accordion-toggle");
        const isOpen = () => (accordion ? panel.classList.contains("open") : button.matches(".glance-ai-expand"));
        const from = heightOf(panel);
        const was = accordion && isOpen();
        requestAnimationFrame(() => {
            const open = isOpen();
            if (accordion && open === was) return;
            stopMove(panel);
            startMove(panel, from, heightOf(panel), open ? "open" : accordion ? "closed" : "less", () => {});
        });
    }

    /* ── Pictures ── */

    // Pictures in a closed row load lazily, so not one would be there when it is
    // opened. Once the page is quiet a few of each kind are fetched, after
    // everything else, and the row opens complete.
    const AHEAD_PER_KIND = 5;
    const AHEAD_PER_PANEL = 16;
    const AHEAD = "data-lg-ahead";
    let aheadTimer = 0;

    function fetchAhead(panel) {
        const done = [...panel.querySelectorAll(`img[${AHEAD}]`)];
        const perKind = new Map();
        const count = image => perKind.set(image.className, (perKind.get(image.className) || 0) + 1);
        done.forEach(count);
        let left = AHEAD_PER_PANEL - done.length;
        for (const image of panel.querySelectorAll('img[loading="lazy"]')) {
            if (left <= 0) return;
            if (image.getClientRects().length || (perKind.get(image.className) || 0) >= AHEAD_PER_KIND) continue;
            count(image);
            left -= 1;
            image.setAttribute(AHEAD, "");
            image.fetchPriority = "low";
            image.loading = "eager";
        }
    }

    function fetchAheadSoon() {
        if (navigator.connection?.saveData) return;
        clearTimeout(aheadTimer);
        aheadTimer = setTimeout(() => {
            if (page.classList.contains(ON_CLASS)) page.querySelectorAll(`[${KIND}]`).forEach(fetchAhead);
        }, 400);
    }

    /* ── Page ── */

    // Rows that touch share one rounded card.
    function placeRows(rows) {
        rows.forEach((row, index) => {
            const place = rows.length === 1 ? "only" : index === 0 ? "first" : index === rows.length - 1 ? "last" : "middle";
            if (row.getAttribute(PLACE) !== place) row.setAttribute(PLACE, place);
        });
    }

    const boxes = new ResizeObserver(entries => {
        if (entries.some(({ target }) => target.isConnected && target.getAttribute(KIND) === "box" && kindOf(target) === "row")) {
            // Next frame: changing the layout here would make the observer loop.
            syncSoon();
        }
    });

    function isShown(node) {
        return getComputedStyle(node).display !== "none";
    }

    function syncMeta() {
        const meta = document.getElementById("results-meta");
        const says = Boolean(meta?.querySelector(".spell-check-notice"));
        meta?.toggleAttribute("data-lg-says", says);
    }

    // Engine Performance opens by itself while engines answer. Here it stays a
    // closed row, unless the visitor opens it or the setting says so.
    function holdEngines(hold) {
        const sidebar = document.getElementById("results-sidebar");
        if (!sidebar) return;
        if (hold) {
            if (sidebar.hasAttribute(ENGINES_CHOICE) || document.documentElement.getAttribute(ENGINES_MODE) === "open") return;
            sidebar.setAttribute(ENGINES_CHOICE, "false");
            sidebar.setAttribute("data-lg-held", "");
        } else if (sidebar.hasAttribute("data-lg-held")) {
            if (sidebar.getAttribute(ENGINES_CHOICE) === "false") sidebar.removeAttribute(ENGINES_CHOICE);
            sidebar.removeAttribute("data-lg-held");
        }
    }

    // Each pass asks the browser which cards show. What changes nothing a visitor
    // sees unfolded waits for the next frame, so one pass covers it all.
    let frame = 0;
    function syncSoon() {
        frame ||= requestAnimationFrame(sync);
    }

    function sync() {
        cancelAnimationFrame(frame);
        frame = 0;
        page.classList.toggle(HEAD_CLASS, wanted());
        const on = isOn();
        if (!on) {
            if (page.classList.contains(ON_CLASS)) undo();
            return;
        }
        page.classList.add(ON_CLASS);
        holdEngines(true);
        syncMeta();
        const panels = [...document.querySelectorAll(PANELS)].filter(node => !node.matches("style, script, link"));
        // Everything is read before anything is changed, so the browser works out
        // the page once per pass and not once per panel.
        const kinds = panels.map(kindOf);
        panels.forEach((panel, index) => {
            if (panel.getAttribute(KIND) !== kinds[index]) panel.setAttribute(KIND, kinds[index]);
            if (kinds[index] === "box") boxes.observe(panel);
        });
        const of = kind => panels.filter((_, index) => kinds[index] === kind);
        const shown = new Set([...of("answer"), ...of("row")].filter(isShown));
        const answers = of("answer");
        page.toggleAttribute("data-lg-answered", answers.some(panel => shown.has(panel)));
        answers.forEach(dressCard);
        of("glance").forEach(dressGlance);
        page.classList.toggle(SPLIT_CLASS, of("strip").some(panel => panel.querySelector("[data-slot-bare]:not([hidden])")));
        // With endless results nothing below the list can be reached.
        const endless = Boolean(document.querySelector("#results-main .degoog-infinite"));
        page.classList.toggle(ENDLESS_CLASS, endless);
        const rows = of("row");
        const engines = of("engines");
        [...rows, ...engines].forEach(dressRow);
        const wide = panel => Boolean(panel.closest("#slot-full-width-above-results"));
        placeRows(rows.filter(wide));
        const inline = rows.filter(panel => !wide(panel) && shown.has(panel));
        placeRows(endless ? [...inline, ...engines] : inline);
        if (!endless) placeRows(engines);
        fetchAheadSoon();
    }

    // Turning a phone sideways, or the Images tab, brings the usual layout back.
    function undo() {
        page.classList.remove(ON_CLASS, SPLIT_CLASS, ENDLESS_CLASS);
        page.removeAttribute("data-lg-answered");
        holdEngines(false);
        boxes.disconnect();
        page.querySelectorAll(".lg-row, .lg-row-side, .lg-row-icon").forEach(node => node.remove());
        page.querySelectorAll("[data-compact-only]").forEach(node => {
            node.hidden = true;
        });
        page.querySelectorAll(`[${STATE}]`).forEach(node => node.removeAttribute(STATE));
        page.querySelectorAll(`[${KIND}]`).forEach(node => {
            stopMove(node);
            for (const name of [KIND, OPEN, PLACE]) node.removeAttribute(name);
        });
    }

    // iPhones only apply :active, the look of a pressed row, inside something that
    // listens for touches.
    page.addEventListener("touchstart", () => {}, { passive: true });

    page.addEventListener("click", event => {
        const row = event.target?.closest?.(".lg-row");
        if (row) toggle(row);
    });
    page.addEventListener("click", followOwnButton, true);

    // The finger lands a moment before the tap counts.
    page.addEventListener("pointerdown", event => {
        const panel = event.target?.closest?.(".lg-row, .sidebar-accordion-toggle")?.closest(`[${KIND}]`);
        if (panel) fetchAhead(panel);
    }, { passive: true });

    // The keyboard would cover the end of a long list under the search bar, so
    // phone.css ends the list above it.
    function measureList() {
        const input = document.getElementById("results-search-input");
        const bar = input?.closest(".results-search-bar");
        const view = window.visualViewport;
        if (!bar || !view || document.activeElement !== input) return;
        const room = view.offsetTop + view.height - bar.getBoundingClientRect().bottom;
        bar.style.setProperty("--lg-list-room", `${Math.floor(room)}px`);
    }
    page.addEventListener("focusin", measureList);
    window.visualViewport?.addEventListener("resize", measureList);

    // Core swaps a panel for its finished version; keep it open if it was.
    function carryOpen(records) {
        const keyOf = node => node.getAttribute("data-slot-order") || node.getAttribute("data-slot");
        const all = kind => records.flatMap(record => [...record[kind]]).filter(node => node.nodeType === 1);
        for (const gone of all("removedNodes")) {
            if (!gone.hasAttribute(OPEN) || gone.getAttribute(MOVING) === "closed" || gone.isConnected || !keyOf(gone)) continue;
            all("addedNodes").find(next => next.isConnected && keyOf(next) === keyOf(gone))?.setAttribute(OPEN, "");
        }
    }

    const OWN = ".lg-row, .lg-row-side, .lg-row-icon";
    const CARD_PARTS = `[${LABEL}], [data-compact-more], .results-slot-panel, .sidebar-accordion, .engine-stat-row, .glance-snippet, .glance-ai`;

    function matters(record) {
        const host = record.target;
        if (host.id === "results-meta" || host.parentElement?.id === "results-meta") return true;
        if (host.matches?.(HOSTS.join())) return true;
        // A card that draws itself again drops the row it didn't make.
        if ([...record.removedNodes].some(node => node.nodeType === 1 && node.matches(".lg-row"))) return true;
        return [...record.addedNodes].some(
            node => node.nodeType === 1 && !node.matches(OWN) && (node.matches(CARD_PARTS) || node.querySelector(CARD_PARTS)),
        );
    }

    function start() {
        const changes = new MutationObserver(records => {
            if (!wanted()) return;
            carryOpen(records);
            // At once: waiting for a frame could paint a card unfolded first.
            if (records.some(matters)) sync();
            else fetchAheadSoon();
        });
        for (const host of [...HOSTS, "#results-meta"]) {
            const node = document.querySelector(host);
            if (node) changes.observe(node, { childList: true, subtree: true });
        }
        // Strips fill in, and tabs and commands switch, without new panels.
        const above = document.getElementById("slot-above-results");
        const flags = new MutationObserver(syncSoon);
        if (above) flags.observe(above, { attributes: true, attributeFilter: ["hidden"], subtree: true });
        flags.observe(page, { attributes: true, attributeFilter: ["data-lg-search-type"] });
        let command = page.classList.contains("lg-command-mode");
        new MutationObserver(() => {
            const now = page.classList.contains("lg-command-mode");
            if (now !== command) {
                command = now;
                sync();
            }
        }).observe(page, { attributes: true, attributeFilter: ["class"] });
        PHONE.addEventListener("change", sync);
        window.addEventListener("degoog-results-ready", syncSoon);
        sync();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
})();
