/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
// degoog wraps this file in a function whose `t` reads the plugin's strings.
var pluginText = typeof t === "function" ? t : (key) => key;

(function () {
  // The server sends the unit table it converts with, so the card can't come to
  // another answer.
  function readUnits(card) {
    try { return JSON.parse(card.dataset.units); } catch { return {}; }
  }

  // Mirrors convertAmount() in convert-units.js.
  function convertAmount(amount, [fromSize, , , fromZero = 0], [toSize, , , toZero = 0]) {
    var result = ((amount - fromZero) * fromSize) / toSize + toZero;
    // Between scales with different zeros, 5.7e-14 is rounding noise around 0.
    return fromZero === toZero ? result : Math.round(result * 1e9) / 1e9 + 0;
  }

  function translateLabel(key, fallback) {
    var translated = pluginText(`plugin-unit-slot.${key}`);
    return translated !== `plugin-unit-slot.${key}` ? translated : fallback;
  }
  function unitLabel(units, code, value) {
    var key = Array.from(code).map(function (character) { return character.codePointAt(0).toString(16); }).join("_");
    var category = new Intl.PluralRules(document.documentElement.lang || "en").select(value);
    // Each language lists only the plural forms it uses; a browser whose plural
    // data names another form still gets this language's general form.
    var name = translateLabel("units." + key + "." + category, null) ||
      translateLabel("units." + key + ".other", null);
    // Units without a translated name have only their code there, and the menu
    // already shows the code; the English name says more.
    return name && name !== code ? name : units[code][category === "one" ? 1 : 2];
  }
  function escapeLabel(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // One number style for the answer, the equation and the tiles: six
  // significant digits, grouped, no padding zeros; whole digits are never
  // rounded away. Mirrors _fmt() in index.js.
  function fmt(n) {
    n = parseFloat(n);
    if (!Number.isFinite(n)) return "—";
    var magnitude = Math.abs(n);
    if (n !== 0 && (magnitude < 0.000001 || magnitude >= 1e15)) return n.toExponential(5).replace(/\.?0+e/, "e").replace("e+", "e");
    if (magnitude < 1) return n.toLocaleString("en-US", { maximumSignificantDigits: 6 });
    var wholeDigits = Math.floor(Math.log10(magnitude)) + 1;
    return n.toLocaleString("en-US", { maximumFractionDigits: Math.max(0, 6 - wholeDigits) });
  }

  // Display symbols for codes that read poorly; see UNIT_SYMBOLS in index.js.
  var UNIT_SYMBOLS = { C: "°C", F: "°F", R: "°R", mt: "t", t: "ton", "m/h": "mph", "fl-oz": "fl oz", pnt: "pt", Tbs: "tbsp" };
  function unitSymbol(code) {
    return UNIT_SYMBOLS[code] || code;
  }

  // The amount field is plain text so it can show grouping ("1,234,567,890").
  function parseAmount(value) {
    var text = String(value || "").replace(/[,\s]/g, "");
    return text === "" ? NaN : Number(text);
  }

  // Grouped but never rounded: this is the value the user typed. Mirrors
  // _fmtAmount() in index.js.
  function fmtAmount(n) {
    if (n !== 0 && Math.abs(n) < 0.000001) return String(n);
    return n.toLocaleString("en-US", { maximumFractionDigits: 10 });
  }

  var COMMON_UNITS = {
    length: ["m", "cm", "km", "ft", "in", "mi"],
    area: ["m2", "ft2", "km2", "mi2", "ha", "ac"],
    mass: ["kg", "g", "mg", "lb", "oz", "mt"],
    volume: ["l", "ml", "gal", "cup", "fl-oz", "m3"],
    temperature: ["C", "F", "K", "R"],
    time: ["s", "min", "h", "d", "week", "year"],
    digital: ["MB", "GB", "TB", "MiB", "GiB", "TiB", "B"],
    dataRate: ["Mb/s", "MB/s", "Gb/s", "KB/s", "MiB/s", "GiB/s"],
    speed: ["m/s", "km/h", "m/h", "knot", "ft/s"],
    energy: ["J", "kJ", "Wh", "kWh"],
    power: ["W", "kW", "MW", "hp"],
    pressure: ["Pa", "kPa", "bar", "psi", "mmHg"],
  };
  var DEFAULT_UNITS = {
    digital: ["GB", "MB"],
    dataRate: ["Mb/s", "MB/s"],
  };
  var CATEGORY_GROUPS = [
    { id: "everyday", label: "Everyday measurements", measures: ["length", "area", "mass", "volume", "temperature", "each"] },
    { id: "timeMotion", label: "Time and motion", measures: ["time", "speed", "pace", "angle"] },
    { id: "computing", label: "Computing", measures: ["digital", "dataRate"] },
    { id: "electricityEnergy", label: "Electricity and energy", measures: ["current", "voltage", "power", "reactivePower", "apparentPower", "energy", "reactiveEnergy"] },
    { id: "scienceEngineering", label: "Science and engineering", measures: ["pressure", "volumeFlowRate", "illuminance", "frequency", "partsPer"] },
  ];
  var COLLAPSED_KEY = "degoog:unit-slot:collapsed";
  var instanceCount = 0;

  var activeAnimations = new WeakMap();

  // The answer shrinks to fit long values; the stylesheet sizes it from the
  // length of the text it has to hold.
  function sizeResult(element, text) {
    element.style.setProperty("--uxs-result-chars", String(Math.max(String(text).length, 1)));
  }

  function animateNumber(element, from, to, duration) {
    duration = typeof duration === "number" ? duration : 600;
    var prev = activeAnimations.get(element);
    if (prev) cancelAnimationFrame(prev);

    var startTime = performance.now();
    var displayedVal = parseFloat((element.textContent || "").replace(/,/g, ""));
    var startVal = isNaN(displayedVal) ? parseFloat(from) || 0 : displayedVal;
    var endVal = parseFloat(to) || 0;

    if (startVal === endVal) {
      element.textContent = fmt(endVal);
      sizeResult(element, element.textContent);
      activeAnimations.delete(element);
      return;
    }

    // Size for the longer end while counting so no step overflows.
    var startText = fmt(startVal);
    var endText = fmt(endVal);
    sizeResult(element, startText.length > endText.length ? startText : endText);
    element.classList.add("updating");

    function update(currentTime) {
      var elapsed = currentTime - startTime;
      var progress = Math.min(elapsed / duration, 1);
      var ease = 1 - Math.pow(1 - progress, 3);
      var current = startVal + (endVal - startVal) * ease;

      element.textContent = fmt(current);

      if (progress < 1) {
        activeAnimations.set(element, requestAnimationFrame(update));
      } else {
        activeAnimations.delete(element);
        element.textContent = fmt(endVal);
        sizeResult(element, element.textContent);
        setTimeout(function () {
          element.classList.remove("updating");
        }, 700);
      }
    }

    activeAnimations.set(element, requestAnimationFrame(update));
  }

  function initUnitSlot(card) {
    if (card._uxsInit) return;
    card._uxsInit = true;

    var allUnits = readUnits(card);
    var currentMeasure = card.dataset.measure;
    var units = allUnits[currentMeasure];

    var amountInput = card.querySelector("#uxs-amount");
    var resultDiv = card.querySelector("#uxs-result");
    var copyBtn = card.querySelector("#uxs-copy-result");
    var swapBtn = card.querySelector("#uxs-swap");
    var formulaBar = card.querySelector("#uxs-formula");
    var summary = card.querySelector(".uxs-summary");
    var toggle = card.querySelector(".uxs-toggle");
    var body = card.querySelector(".uxs-body");
    var categoryWrap = card.querySelector(".uxs-category-wrap");
    var categorySize = card.querySelector(".uxs-category-size");
    var quickTiles = card.querySelector(".uxs-quick");
    var storageHint = card.querySelector(".uxs-storage-hint");

    var categorySelect = card.querySelector("#uxs-category-select");
    var fromSelect = card.querySelector("#uxs-from-select");
    var toSelect = card.querySelector("#uxs-to-select");
    var previousResult = parseFloat((resultDiv && resultDiv.textContent || "").replace(/,/g, "")) || 0;
    var copyValue = "";
    var collapsed = false;

    // Without both units the server's answer stays, with nothing left to change it.
    if (!units?.[fromSelect.dataset.selected] || !units[toSelect.dataset.selected]) {
      card.querySelectorAll("input, select, button").forEach(function (control) { control.disabled = true; });
      return;
    }

    // The field can't show every digit of an amount such as 1/3, so until someone
    // edits it the exact amount counts.
    var exactAmount = Number(card.dataset.amount);
    var shownAmount = amountInput.value;

    var measures = Object.keys(allUnits);
    var groupedMeasures = new Set();
    function categoryOption(measure) {
      var name = measure.replace(/([A-Z])/g, " $1").trim();
      var titleName = name.charAt(0).toUpperCase() + name.slice(1);
      return '<option value="' + measure + '">' + escapeLabel(translateLabel("categories." + measure, titleName)) + "</option>";
    }
    function categoryGroup(id, label, members) {
      return '<optgroup label="' + escapeLabel(translateLabel("categoryGroups." + id, label)) + '">' + members.map(categoryOption).join("") + '</optgroup>';
    }
    categorySelect.innerHTML = CATEGORY_GROUPS.map(function (group) {
      var members = group.measures.filter(function (measure) { return measures.includes(measure); });
      members.forEach(function (measure) { groupedMeasures.add(measure); });
      return members.length ? categoryGroup(group.id, group.label, members) : "";
    }).join("");
    var otherMeasures = measures.filter(function (measure) { return !groupedMeasures.has(measure); });
    if (otherMeasures.length) categorySelect.innerHTML += categoryGroup("other", "Other measurements", otherMeasures);
    categorySelect.value = currentMeasure;
    function updateCategorySize() {
      if (categorySize) categorySize.textContent = categorySelect.selectedOptions[0]?.textContent || currentMeasure;
    }
    updateCategorySize();

    function populateUnits() {
      var html = Object.keys(units)
        .map(function (abbr) {
          return '<option value="' + abbr + '">' + escapeLabel(unitLabel(units, abbr, 2)) + " (" + escapeLabel(unitSymbol(abbr)) + ")</option>";
        })
        .join("");
      fromSelect.innerHTML = html;
      toSelect.innerHTML = html;
    }

    function updateFormula(amount, from, to, result) {
      var equation = fmt(amount) + " " + unitSymbol(from) + " = " + fmt(result) + " " + unitSymbol(to);
      if (formulaBar) formulaBar.textContent = equation;
      if (summary) {
        summary.textContent = equation;
        summary.title = equation;
      }
    }

    function updateTiles(amount, from, to) {
      if (!quickTiles) return;
      var common = COMMON_UNITS[currentMeasure] || Object.keys(units);
      var targets = common.filter(function (code) { return code !== from && units[code]; });
      // Keep an uncommon selected target visible alongside the common choices.
      if (to !== from && !targets.slice(0, 6).includes(to)) {
        targets = [to].concat(targets.filter(function (code) { return code !== to; }));
      }
      quickTiles.innerHTML = targets.slice(0, 6).map(function (code) {
        var result = convertAmount(amount, units[from], units[code]);
        if (!Number.isFinite(result)) return "";
        var label = translateLabel("useUnit", "Convert to {unit}").replace("{unit}", unitLabel(units, code, 2));
        return '<button type="button" class="uxs-quick-tile" data-unit="' + escapeLabel(code) + '" aria-pressed="' + (code === to) + '" aria-label="' + escapeLabel(label) + '" title="' + escapeLabel(unitLabel(units, code, result)) + '"><span class="uxs-quick-value">' + escapeLabel(fmt(result)) + '</span><span class="uxs-quick-unit">' + escapeLabel(unitSymbol(code)) + '</span></button>';
      }).join("");
    }

    function setCollapsed(value, save) {
      if (!toggle || !body || !summary || !categoryWrap) return;
      collapsed = value;
      card.dataset.collapsed = String(value);
      body.hidden = value;
      categoryWrap.hidden = value;
      summary.setAttribute("aria-hidden", String(!value));
      toggle.setAttribute("aria-expanded", String(!value));
      var label = value ? translateLabel("expandConverter", "Expand converter") : translateLabel("collapseConverter", "Collapse converter");
      toggle.setAttribute("aria-label", label);
      toggle.title = label;
      if (save) {
        try { localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0"); } catch {}
      }
    }

    function updateResult(animate) {
      var from = fromSelect.value;
      var to = toSelect.value;
      var amount = amountInput.value === shownAmount ? exactAmount : parseAmount(amountInput.value);
      // A decimal keypad has no minus sign on some phones; temperatures need one.
      amountInput.inputMode = currentMeasure === "temperature" ? "text" : "decimal";
      amountInput.style.setProperty("--uxs-amount-chars", String(Math.max(amountInput.value.length, 1)));
      var shouldAnimate = animate !== false && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      if (!from || !to) {
        resultDiv.textContent = "";
        if (formulaBar) formulaBar.textContent = "";
        previousResult = 0;
        return;
      }

      try {
        var result = convertAmount(amount, units[from], units[to]);
        if (!Number.isFinite(amount) || !Number.isFinite(result)) throw new Error("Invalid conversion");
        if (shouldAnimate && resultDiv) animateNumber(resultDiv, previousResult, result);
        else {
          resultDiv.textContent = fmt(result);
          sizeResult(resultDiv, resultDiv.textContent);
        }
        previousResult = result;
        copyValue = String(Number(result.toPrecision(12)));
        if (copyBtn) copyBtn.disabled = false;
        updateFormula(amount, from, to, result);
        updateTiles(amount, from, to);
        if (storageHint) storageHint.hidden = currentMeasure !== "digital";
      } catch {
        var animation = activeAnimations.get(resultDiv);
        if (animation) cancelAnimationFrame(animation);
        activeAnimations.delete(resultDiv);
        resultDiv.textContent = "—";
        sizeResult(resultDiv, resultDiv.textContent);
        if (formulaBar) formulaBar.textContent = "";
        if (summary) summary.textContent = "—";
        if (quickTiles) quickTiles.innerHTML = "";
        copyValue = "";
        if (copyBtn) copyBtn.disabled = true;
        previousResult = 0;
      }
    }

    function copyResult() {
      if (!copyBtn || !resultDiv) return;
      var value = copyValue;
      if (!value || value === "—") return;

      function markCopied() {
        copyBtn.classList.add("copied");
        setTimeout(function () {
          copyBtn.classList.remove("copied");
        }, 1200);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(markCopied).catch(function () {});
        return;
      }

      var textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        if (document.execCommand("copy")) markCopied();
      } catch {}
      document.body.removeChild(textarea);
    }

    function swapUnits() {
      var temp = fromSelect.value;
      fromSelect.value = toSelect.value;
      toSelect.value = temp;

      swapBtn.classList.add("spinning");
      setTimeout(function () { swapBtn.classList.remove("spinning"); }, 400);

      updateResult(true);
    }

    populateUnits();

    fromSelect.value = fromSelect.dataset.selected;
    toSelect.value = toSelect.dataset.selected;

    updateResult(false);
    if (toggle && body) {
      body.id = "uxs-body-" + (++instanceCount);
      toggle.setAttribute("aria-controls", body.id);
      var savedCollapsed = false;
      try { savedCollapsed = localStorage.getItem(COLLAPSED_KEY) === "1"; } catch {}
      setCollapsed(savedCollapsed, false);
      toggle.addEventListener("click", function () { setCollapsed(!collapsed, true); });
    }
    if (quickTiles) quickTiles.addEventListener("click", function (event) {
      var tile = event.target.closest(".uxs-quick-tile");
      if (!tile || !quickTiles.contains(tile)) return;
      toSelect.value = tile.dataset.unit;
      updateResult(true);
      // Updating the tiles replaces the clicked node; keep keyboard focus there.
      var replacement = Array.from(quickTiles.children).find(function (button) { return button.dataset.unit === toSelect.value; });
      if (replacement) replacement.focus({ preventScroll: true });
    });

    categorySelect.addEventListener("change", function (e) {
      currentMeasure = e.target.value;
      units = allUnits[currentMeasure];
      updateCategorySize();
      populateUnits();
      if (fromSelect.options.length > 0) fromSelect.selectedIndex = 0;
      if (toSelect.options.length > 1) toSelect.selectedIndex = 1;
      if (DEFAULT_UNITS[currentMeasure]) {
        fromSelect.value = DEFAULT_UNITS[currentMeasure][0];
        toSelect.value = DEFAULT_UNITS[currentMeasure][1];
      }
      updateResult(true);
    });

    fromSelect.addEventListener("change", function () { updateResult(true); });
    toSelect.addEventListener("change", function () { updateResult(true); });
    amountInput.addEventListener("input", function () { updateResult(true); });
    amountInput.addEventListener("blur", function () {
      var amount = parseAmount(amountInput.value);
      if (!Number.isFinite(amount) || amountInput.value === shownAmount) return;
      exactAmount = amount;
      shownAmount = amountInput.value = fmtAmount(amount);
      amountInput.style.setProperty("--uxs-amount-chars", String(amountInput.value.length));
    });
    if (copyBtn) copyBtn.addEventListener("click", copyResult);
    swapBtn.addEventListener("click", swapUnits);
  }

  function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches?.(".uxs-wrap")) initUnitSlot(root);
    root.querySelectorAll?.(".uxs-wrap").forEach(initUnitSlot);
  }

  scan(document);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      scan(document);
    }, { once: true });
  }

  function observeUnitSlots() {
    new MutationObserver(function (records) {
      records.forEach(function (record) {
        record.addedNodes.forEach(scan);
      });
    }).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  if (document.body) {
    observeUnitSlots();
  } else {
    document.addEventListener("DOMContentLoaded", observeUnitSlots, {
      once: true,
    });
  }
})();
