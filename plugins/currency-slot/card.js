/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
(function () {
  const CUR_LANG_DICT = {
    en: {
      low: "Low",
      high: "High",
      average: "Average",
      change: "Change",
      loading: "Loading chart...",
      noData: "No chart data available for this pair",
      copyResult: "Copy result",
      copied: "Copied!",
      liveRate: "Live rate",
      searchPlaceholder: "Search currency..."
    }
  };
  function getCurTranslation(key) {
    var attrName = "data-t-" + key.replace(/([A-Z])/g, "-$1").toLowerCase();
    var el = document.querySelector("[data-rate]");
    return (el && el.getAttribute(attrName)) || CUR_LANG_DICT["en"][key] || key;
  }
  const PLUGIN_API_BASE = `${window.__DEGOOG_BASE_URL__ || ""}/api/plugin/${encodeURIComponent(__PLUGIN_ID__)}`;
  const historyCache = new Map();
  const historyInFlight = new Map();
  let currencySearchByCode = null;
  let currencySearchLoadPromise = null;
  let chartGradientSequence = 0;

  async function ensureCurrencySearchIndex() {
    if (currencySearchByCode) return currencySearchByCode;
    if (!currencySearchLoadPromise) {
      currencySearchLoadPromise = (async () => {
        try {
          const res = await fetch(pluginApiUrl("search-index"));
          if (res.ok) {
            currencySearchByCode = await res.json();
          }
        } catch {
          // Fall back to code + name matching only.
        }
        return currencySearchByCode || {};
      })();
    }
    return currencySearchLoadPromise;
  }

  function currencyMatchesFilter(currency, filter, searchIndex) {
    const needle = String(filter || "").trim().toLowerCase();
    if (!needle) return true;
    if (currency.code.toLowerCase().includes(needle)) return true;
    if (currency.name.toLowerCase().includes(needle)) return true;
    const searchText = searchIndex?.[currency.code] || "";
    return searchText.includes(needle);
  }

  function historyKey(from, to, days) {
    return `${from}|${to}|${days}`;
  }

  function pluginApiUrl(path, params) {
    const search = new URLSearchParams();
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null) search.set(key, String(value));
    });
    const query = search.toString();
    return `${PLUGIN_API_BASE}/${path}${query ? `?${query}` : ""}`;
  }

  function fmt(n) {
    n = parseFloat(n);
    if (isNaN(n)) return "0";
    if (n >= 1000)
      return n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    if (n >= 1)
      return n.toLocaleString("en-US", {
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
      });
    return n.toLocaleString("en-US", {
      minimumFractionDigits: 6,
      maximumFractionDigits: 6,
    });
  }

  // Converted amounts read like money: two decimals, or two significant
  // digits when tiny (1 JPY = 0.0067 USD). Metals and crypto keep rate
  // precision. Mirrors _fmtAmount() in index.js.
  const FRACTIONAL_CODES = new Set(["BTC", "ETH", "XAU", "XAG", "XPD", "XPT"]);
  function fmtAmount(n, code) {
    n = parseFloat(n);
    if (isNaN(n)) return "0.00";
    if (FRACTIONAL_CODES.has(code)) return fmt(n);
    if (n !== 0 && Math.abs(n) < 0.1) {
      return n.toLocaleString("en-US", { maximumSignificantDigits: 2 });
    }
    return n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // The amount field is plain text so it can show grouping ("1,000,000").
  function parseAmountInput(value) {
    return parseFloat(String(value || "").replace(/[,\s]/g, ""));
  }

  function fmtAmountInput(n) {
    return n.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }

  function makeFlag(symbol, code) {
    const display = (symbol || code || "??").slice(0, 3);
    const len = display.length;
    const fs = len <= 1 ? 11 : len <= 2 ? 9 : 8;
    return (
      '<svg viewBox="0 0 20 20" width="20" height="20"><rect width="20" height="20" rx="5" fill="currentColor" fill-opacity="0.16"/><text x="10" y="14" font-size="' +
      fs +
      '" font-weight="600" fill="currentColor" text-anchor="middle" font-family="inherit">' +
      display +
      "</text></svg>"
    );
  }

  async function fetchRate(from, to) {
    try {
      const res = await fetch(pluginApiUrl("rate", { from, to }));
      if (!res.ok) return null;
      const data = await res.json();
      const rate = Number(data.rate);
      return Number.isFinite(rate) && rate > 0 ? rate : null;
    } catch {
      return null;
    }
  }

  const activeAnimations = new WeakMap();

  function animateNumber(element, from, to, format = fmt, duration = 600) {
    const prev = activeAnimations.get(element);
    if (prev) cancelAnimationFrame(prev);

    const startTime = performance.now();
    const displayedVal = parseFloat(element.textContent.replace(/,/g, ""));
    const startVal = isNaN(displayedVal) ? (parseFloat(from) || 0) : displayedVal;
    const endVal = parseFloat(to) || 0;

    if (startVal === endVal) {
      element.textContent = format(endVal);
      activeAnimations.delete(element);
      return;
    }

    element.classList.add("updating");

    function update(currentTime) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      const ease = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (endVal - startVal) * ease;

      element.textContent = format(current);

      if (progress < 1) {
        activeAnimations.set(element, requestAnimationFrame(update));
      } else {
        activeAnimations.delete(element);
        element.textContent = format(endVal);
        setTimeout(() => element.classList.remove("updating"), 800);
      }
    }

    activeAnimations.set(element, requestAnimationFrame(update));
  }

  function initWrap(wrap) {
    if (wrap.dataset.cxsInit) return;
    wrap.dataset.cxsInit = "1";

    let fromCode =
      wrap.querySelector("#cxs-from-code")?.textContent?.trim() || "USD";
    let toCode =
      wrap.querySelector("#cxs-to-code")?.textContent?.trim() || "EUR";
    const rateValEl = wrap.querySelector("#cxs-rate-val");
    let rate = parseFloat(wrap.dataset.rate) || 1;

    const amountEl = wrap.querySelector("#cxs-amount");
    const resultEl = wrap.querySelector("#cxs-result");
    const copyBtn = wrap.querySelector("#cxs-copy-result");
    const rateFromEl = wrap.querySelector("#cxs-rate-from");
    const picker = wrap.querySelector("#cxs-picker");
    const pickerList = wrap.querySelector("#cxs-picker-list");
    const pickerSearch = wrap.querySelector("#cxs-picker-search");

    if (!amountEl || !resultEl) {
      console.warn(
        "[currency-slot] Missing amountEl or resultEl, skipping init",
      );
      return;
    }

    const CURRENCIES = [
      { code: "AED", name: "United Arab Emirates Dirham", symbol: "د.إ" },
      { code: "AFN", name: "Afghan Afghani", symbol: "؋" },
      { code: "ALL", name: "Albanian Lek", symbol: "L" },
      { code: "AMD", name: "Armenian Dram", symbol: "֏" },
      { code: "ANG", name: "Netherlands Antillean Gulden", symbol: "ƒ" },
      { code: "AOA", name: "Angolan Kwanza", symbol: "Kz" },
      { code: "ARS", name: "Argentine Peso", symbol: "$" },
      { code: "AUD", name: "Australian Dollar", symbol: "A$" },
      { code: "AWG", name: "Aruban Florin", symbol: "ƒ" },
      { code: "AZN", name: "Azerbaijani Manat", symbol: "₼" },
      {
        code: "BAM",
        name: "Bosnia and Herzegovina Convertible Mark",
        symbol: "KM",
      },
      { code: "BBD", name: "Barbadian Dollar", symbol: "Bds$" },
      { code: "BDT", name: "Bangladeshi Taka", symbol: "৳" },
      { code: "BHD", name: "Bahraini Dinar", symbol: "BD" },
      { code: "BIF", name: "Burundian Franc", symbol: "FBu" },
      { code: "BMD", name: "Bermudian Dollar", symbol: "$" },
      { code: "BND", name: "Brunei Dollar", symbol: "B$" },
      { code: "BOB", name: "Bolivian Boliviano", symbol: "Bs" },
      { code: "BRL", name: "Brazilian Real", symbol: "R$" },
      { code: "BSD", name: "Bahamian Dollar", symbol: "B$" },
      { code: "BTN", name: "Bhutanese Ngultrum", symbol: "Nu" },
      { code: "BWP", name: "Botswana Pula", symbol: "P" },
      { code: "BYN", name: "Belarusian Ruble", symbol: "Br" },
      { code: "BZD", name: "Belize Dollar", symbol: "BZ$" },
      { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
      { code: "CDF", name: "Congolese Franc", symbol: "FC" },
      { code: "CHF", name: "Swiss Franc", symbol: "Fr" },
      { code: "CLP", name: "Chilean Peso", symbol: "$" },
      { code: "CNH", name: "Chinese Renminbi Yuan Offshore", symbol: "¥" },
      { code: "CNY", name: "Chinese Renminbi Yuan", symbol: "¥" },
      { code: "COP", name: "Colombian Peso", symbol: "$" },
      { code: "CRC", name: "Costa Rican Colón", symbol: "₡" },
      { code: "CUP", name: "Cuban Peso", symbol: "$" },
      { code: "CVE", name: "Cape Verdean Escudo", symbol: "$" },
      { code: "CZK", name: "Czech Koruna", symbol: "Kč" },
      { code: "DJF", name: "Djiboutian Franc", symbol: "Fdj" },
      { code: "DKK", name: "Danish Krone", symbol: "kr" },
      { code: "DOP", name: "Dominican Peso", symbol: "RD$" },
      { code: "DZD", name: "Algerian Dinar", symbol: "د.ج" },
      { code: "EGP", name: "Egyptian Pound", symbol: "E£" },
      { code: "ERN", name: "Eritrean Nakfa", symbol: "Nfk" },
      { code: "ETB", name: "Ethiopian Birr", symbol: "Br" },
      { code: "EUR", name: "Euro", symbol: "€" },
      { code: "FJD", name: "Fijian Dollar", symbol: "FJ$" },
      { code: "FKP", name: "Falkland Pound", symbol: "£" },
      { code: "GBP", name: "British Pound", symbol: "£" },
      { code: "GEL", name: "Georgian Lari", symbol: "₾" },
      { code: "GGP", name: "Guernsey Pound", symbol: "£" },
      { code: "GHS", name: "Ghanaian Cedi", symbol: "₵" },
      { code: "GIP", name: "Gibraltar Pound", symbol: "£" },
      { code: "GMD", name: "Gambian Dalasi", symbol: "D" },
      { code: "GNF", name: "Guinean Franc", symbol: "FG" },
      { code: "GTQ", name: "Guatemalan Quetzal", symbol: "Q" },
      { code: "GYD", name: "Guyanese Dollar", symbol: "G$" },
      { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
      { code: "HNL", name: "Honduran Lempira", symbol: "L" },
      { code: "HTG", name: "Haitian Gourde", symbol: "G" },
      { code: "HUF", name: "Hungarian Forint", symbol: "Ft" },
      { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp" },
      { code: "ILS", name: "Israeli New Shekel", symbol: "₪" },
      { code: "IMP", name: "Isle of Man Pound", symbol: "£" },
      { code: "INR", name: "Indian Rupee", symbol: "₹" },
      { code: "IQD", name: "Iraqi Dinar", symbol: "ع.د" },
      { code: "IRR", name: "Iranian Rial", symbol: "﷼" },
      { code: "ISK", name: "Icelandic Króna", symbol: "kr" },
      { code: "JEP", name: "Jersey Pound", symbol: "£" },
      { code: "JMD", name: "Jamaican Dollar", symbol: "J$" },
      { code: "JOD", name: "Jordanian Dinar", symbol: "JD" },
      { code: "JPY", name: "Japanese Yen", symbol: "¥" },
      { code: "KES", name: "Kenyan Shilling", symbol: "KSh" },
      { code: "KGS", name: "Kyrgyzstani Som", symbol: "сом" },
      { code: "KHR", name: "Cambodian Riel", symbol: "៛" },
      { code: "KMF", name: "Comorian Franc", symbol: "CF" },
      { code: "KRW", name: "South Korean Won", symbol: "₩" },
      { code: "KWD", name: "Kuwaiti Dinar", symbol: "د.ك" },
      { code: "KYD", name: "Cayman Islands Dollar", symbol: "CI$" },
      { code: "KZT", name: "Kazakhstani Tenge", symbol: "₸" },
      { code: "LAK", name: "Lao Kip", symbol: "₭" },
      { code: "LBP", name: "Lebanese Pound", symbol: "ل.ل" },
      { code: "LKR", name: "Sri Lankan Rupee", symbol: "Rs" },
      { code: "LRD", name: "Liberian Dollar", symbol: "L$" },
      { code: "LSL", name: "Lesotho Loti", symbol: "L" },
      { code: "LYD", name: "Libyan Dinar", symbol: "LD" },
      { code: "MAD", name: "Moroccan Dirham", symbol: "MAD" },
      { code: "MDL", name: "Moldovan Leu", symbol: "L" },
      { code: "MGA", name: "Malagasy Ariary", symbol: "Ar" },
      { code: "MKD", name: "Macedonian Denar", symbol: "ден" },
      { code: "MMK", name: "Myanmar Kyat", symbol: "K" },
      { code: "MNT", name: "Mongolian Tögrög", symbol: "₮" },
      { code: "MOP", name: "Macanese Pataca", symbol: "MOP$" },
      { code: "MRU", name: "Mauritanian Ouguiya", symbol: "UM" },
      { code: "MUR", name: "Mauritian Rupee", symbol: "₨" },
      { code: "MVR", name: "Maldivian Rufiyaa", symbol: "Rf" },
      { code: "MWK", name: "Malawian Kwacha", symbol: "MK" },
      { code: "MXN", name: "Mexican Peso", symbol: "MX$" },
      { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
      { code: "MZN", name: "Mozambican Metical", symbol: "MT" },
      { code: "NAD", name: "Namibian Dollar", symbol: "N$" },
      { code: "NGN", name: "Nigerian Naira", symbol: "₦" },
      { code: "NIO", name: "Nicaraguan Córdoba", symbol: "C$" },
      { code: "NOK", name: "Norwegian Krone", symbol: "kr" },
      { code: "NPR", name: "Nepalese Rupee", symbol: "₨" },
      { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
      { code: "OMR", name: "Omani Rial", symbol: "ر.ع." },
      { code: "PAB", name: "Panamanian Balboa", symbol: "B/." },
      { code: "PEN", name: "Peruvian Sol", symbol: "S/." },
      { code: "PGK", name: "Papua New Guinean Kina", symbol: "K" },
      { code: "PHP", name: "Philippine Peso", symbol: "₱" },
      { code: "PKR", name: "Pakistani Rupee", symbol: "₨" },
      { code: "PLN", name: "Polish Złoty", symbol: "zł" },
      { code: "PYG", name: "Paraguayan Guaraní", symbol: "₲" },
      { code: "QAR", name: "Qatari Riyal", symbol: "QR" },
      { code: "RON", name: "Romanian Leu", symbol: "lei" },
      { code: "RSD", name: "Serbian Dinar", symbol: "din" },
      { code: "RUB", name: "Russian Ruble", symbol: "₽" },
      { code: "RWF", name: "Rwandan Franc", symbol: "RF" },
      { code: "SAR", name: "Saudi Riyal", symbol: "﷼" },
      { code: "SBD", name: "Solomon Islands Dollar", symbol: "SI$" },
      { code: "SCR", name: "Seychellois Rupee", symbol: "₨" },
      { code: "SDG", name: "Sudanese Pound", symbol: "ج.س." },
      { code: "SEK", name: "Swedish Krona", symbol: "kr" },
      { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
      { code: "SHP", name: "Saint Helenian Pound", symbol: "£" },
      { code: "SLE", name: "New Leone", symbol: "Le" },
      { code: "SOS", name: "Somali Shilling", symbol: "Sh" },
      { code: "SRD", name: "Surinamese Dollar", symbol: "$" },
      { code: "SSP", name: "South Sudanese Pound", symbol: "£" },
      { code: "STN", name: "São Tomé and Príncipe Dobra", symbol: "Db" },
      { code: "SVC", name: "Salvadoran Colón", symbol: "₡" },
      { code: "SYP", name: "Syrian Pound", symbol: "£S" },
      { code: "SZL", name: "Swazi Lilangeni", symbol: "E" },
      { code: "THB", name: "Thai Baht", symbol: "฿" },
      { code: "TJS", name: "Tajikistani Somoni", symbol: "SM" },
      { code: "TMT", name: "Turkmenistani Manat", symbol: "T" },
      { code: "TND", name: "Tunisian Dinar", symbol: "د.ت" },
      { code: "TOP", name: "Tongan Paʻanga", symbol: "T$" },
      { code: "TRY", name: "Turkish Lira", symbol: "₺" },
      { code: "TTD", name: "Trinidad and Tobago Dollar", symbol: "TT$" },
      { code: "TWD", name: "New Taiwan Dollar", symbol: "NT$" },
      { code: "TZS", name: "Tanzanian Shilling", symbol: "TSh" },
      { code: "UAH", name: "Ukrainian Hryvnia", symbol: "₴" },
      { code: "UGX", name: "Ugandan Shilling", symbol: "USh" },
      { code: "USD", name: "United States Dollar", symbol: "$" },
      { code: "UYU", name: "Uruguayan Peso", symbol: "$U" },
      { code: "UZS", name: "Uzbekistan Som", symbol: "сўм" },
      { code: "VES", name: "Venezuelan Bolívar Soberano", symbol: "Bs.S" },
      { code: "VND", name: "Vietnamese Đồng", symbol: "₫" },
      { code: "VUV", name: "Vanuatu Vatu", symbol: "VT" },
      { code: "WST", name: "Samoan Tala", symbol: "WS$" },
      { code: "XAF", name: "Central African CFA Franc", symbol: "FCFA" },
      { code: "XAG", name: "Silver (Troy Ounce)", symbol: "XAG" },
      { code: "XAU", name: "Gold (Troy Ounce)", symbol: "XAU" },
      { code: "XCD", name: "East Caribbean Dollar", symbol: "EC$" },
      { code: "XCG", name: "Caribbean Guilder", symbol: "CMg" },
      { code: "XDR", name: "Special Drawing Rights", symbol: "SDR" },
      { code: "XOF", name: "West African CFA Franc", symbol: "CFA" },
      { code: "XPD", name: "Palladium", symbol: "XPD" },
      { code: "XPF", name: "CFP Franc", symbol: "₣" },
      { code: "XPT", name: "Platinum", symbol: "XPT" },
      { code: "YER", name: "Yemeni Rial", symbol: "﷼" },
      { code: "ZAR", name: "South African Rand", symbol: "R" },
      { code: "ZMW", name: "Zambian Kwacha", symbol: "ZK" },
      { code: "ZWG", name: "Zimbabwe Gold", symbol: "ZiG" },
      { code: "BTC", name: "Bitcoin", symbol: "₿" },
      { code: "ETH", name: "Ethereum", symbol: "Ξ" },
    ];

    const currencyNames = new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "currency", fallback: "none" });
    for (const currency of CURRENCIES) {
      if (currency.code === "BTC" || currency.code === "ETH") continue;
      currency.name = currencyNames.of(currency.code) || currency.name;
    }

    let pickerTarget = null;
    let isPickerOpen = false;
    let previousResult = 0;

    function updateResult(animate = false) {
      const amt = parseAmountInput(amountEl.value) || 0;
      const newResult = amt * rate;
      const formatResult = (n) => fmtAmount(n, toCode);

      // style.css sizes both numbers from their length so long ones fit.
      resultEl.style.setProperty("--cxs-len", String(formatResult(newResult).length));
      amountEl.style.setProperty("--cxs-len", String(amountEl.value.length));
      if (animate) {
        animateNumber(resultEl, previousResult, newResult, formatResult);
      } else {
        resultEl.textContent = formatResult(newResult);
      }

      previousResult = newResult;
      if (rateFromEl) rateFromEl.textContent = fromCode;
      if (rateValEl) rateValEl.textContent = fmt(rate) + " " + toCode;
    }

    function copyResult() {
      if (!copyBtn || !resultEl) return;
      const value = resultEl.textContent.trim();
      if (!value) return;

      const markCopied = () => {
        copyBtn.classList.add("copied");
        setTimeout(() => {
          copyBtn.classList.remove("copied");
        }, 1200);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(markCopied).catch(() => {});
        return;
      }

      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        if (document.execCommand("copy")) markCopied();
      } catch {
        // Ignore copy failures; the button remains available for another try.
      }
      document.body.removeChild(textarea);
    }

    function updateCurUI(side, code) {
      const cur = CURRENCIES.find((c) => c.code === code);
      if (!cur) console.warn("[currency-slot] Currency not found:", code);

      const flagEl = wrap.querySelector("#cxs-" + side + "-flag");
      const codeEl = wrap.querySelector("#cxs-" + side + "-code");
      const nameEl = wrap.querySelector("#cxs-" + side + "-name");

      if (flagEl) {
        flagEl.classList.remove("changing");
        void flagEl.offsetWidth; // force reflow

        flagEl.classList.add("changing");

        setTimeout(() => {
          flagEl.innerHTML = makeFlag(cur?.symbol || code.slice(0, 2), code);
          flagEl.classList.remove("changing");
        }, 50);
      }

      if (codeEl) {
        codeEl.style.opacity = "0";
        setTimeout(() => {
          codeEl.textContent = code;
          codeEl.style.transition = "opacity 0.2s";
          codeEl.style.opacity = "1";
        }, 100);
      }

      if (nameEl) {
        nameEl.style.opacity = "0";
        setTimeout(() => {
          nameEl.textContent = cur?.name || code;
          nameEl.style.transition = "opacity 0.2s";
          nameEl.style.opacity = "1";
        }, 150);
      }
    }

    previousResult = (parseAmountInput(amountEl.value) || 1) * rate;

    // Only the newest pair's rate may land: a slow response for an earlier
    // pick would otherwise pair a stale rate with the codes now on screen.
    let rateRequestId = 0;
    async function fetchCurrentRate() {
      const requestId = ++rateRequestId;
      const newRate = await fetchRate(fromCode, toCode);
      return { stale: requestId !== rateRequestId, rate: newRate };
    }

    amountEl.addEventListener("input", () => updateResult(false));
    amountEl.addEventListener("blur", () => {
      const amt = parseAmountInput(amountEl.value);
      if (Number.isFinite(amt)) amountEl.value = fmtAmountInput(amt);
      amountEl.style.setProperty("--cxs-len", String(amountEl.value.length));
    });
    amountEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        updateResult(true);
      }
    });
    if (copyBtn) copyBtn.addEventListener("click", copyResult);

    wrap.querySelectorAll(".cxs-q").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.style.transform = "scale(0.95)";
        setTimeout(() => (btn.style.transform = ""), 100);
        amountEl.value = fmtAmountInput(Number(btn.dataset.v));
        updateResult(true);
      });
    });

    const swapBtn = wrap.querySelector("#cxs-swap");
    if (swapBtn) {
      swapBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        e.preventDefault();

        swapBtn.classList.add("spinning");
        setTimeout(() => swapBtn.classList.remove("spinning"), 500);

        [fromCode, toCode] = [toCode, fromCode];

        updateCurUI("from", fromCode);
        updateCurUI("to", toCode);
        showChartLoading();

        // Invert the current rate as an immediate fallback
        rate = rate !== 0 ? 1 / rate : 1;
        updateResult(true);

        // Then fetch the live rate and update again if it differs
        const latest = await fetchCurrentRate();
        if (latest.stale) return;
        if (latest.rate !== null && latest.rate !== rate) {
          rate = latest.rate;
          updateResult(true);
        }

        if (chartBody) loadChart(currentDays);
      });
    }

    function openPicker(side) {
      pickerTarget = side;
      isPickerOpen = true;
      renderPickerList("");

      picker.style.display = "block";
      requestAnimationFrame(() => {
        picker.classList.add("active");
      });

      if (pickerSearch) {
        pickerSearch.value = "";
        setTimeout(() => pickerSearch.focus(), 100);
      }
    }

    function closePicker() {
      if (!isPickerOpen) return;
      isPickerOpen = false;
      picker.classList.remove("active");

      setTimeout(() => {
        if (!isPickerOpen) {
          picker.style.display = "none";
          pickerTarget = null;
        }
      }, 300);
    }

    function renderPickerList(filter) {
      if (!pickerList) return;

      const selectedCode = pickerTarget === "from" ? fromCode : toCode;
      const searchIndex = currencySearchByCode || {};

      const filtered = filter
        ? CURRENCIES.filter((c) =>
            currencyMatchesFilter(c, filter, searchIndex),
          )
        : CURRENCIES;

      const selected = filtered.filter((c) => c.code === selectedCode);
      const others = filtered.filter((c) => c.code !== selectedCode);

      const sorted = [...selected, ...others];

      pickerList.innerHTML = sorted
        .map((c) => {
          const isSelected = c.code === selectedCode;
          return `<div class="cxs-picker-item${isSelected ? " cxs-picker-item--selected" : ""}" data-code="${c.code}">
          <span class="cxs-picker-flag">${makeFlag(c.symbol, c.code)}</span>
          <div class="cxs-picker-info">
            <span class="cxs-picker-name">${c.name}</span>
            <span class="cxs-picker-code">${c.code}</span>
          </div>
          ${isSelected ? '<span class="cxs-picker-checkmark">✓</span>' : ""}
        </div>`;
        })
        .join("");
    }

    ensureCurrencySearchIndex().then(() => {
      if (isPickerOpen) {
        renderPickerList(pickerSearch?.value.trim().toLowerCase() || "");
      }
    });

    const fromBtn = wrap.querySelector("#cxs-from-btn");
    const toBtn = wrap.querySelector("#cxs-to-btn");
    const closeBtn = wrap.querySelector("#cxs-picker-close");

    if (fromBtn) {
      fromBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        openPicker("from");
      });
    }

    if (toBtn) {
      toBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        openPicker("to");
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        e.preventDefault();
        closePicker();
      });
    }

    if (pickerSearch) {
      pickerSearch.addEventListener("input", () => {
        renderPickerList(pickerSearch.value.trim().toLowerCase());
      });
    }

    if (pickerList) {
      pickerList.addEventListener("click", async (e) => {
        e.stopPropagation();

        const item = e.target.closest(".cxs-picker-item");
        if (!item) return;

        const code = item.dataset.code;
        if (pickerTarget === "from") fromCode = code;
        else toCode = code;

        closePicker();

        updateCurUI("from", fromCode);
        updateCurUI("to", toCode);
        showChartLoading();

        const latest = await fetchCurrentRate();
        if (latest.stale) return;
        if (latest.rate !== null) rate = latest.rate;
        updateResult(true);

        if (chartBody) loadChart(currentDays);
      });
    }

    const pairsContainer = wrap.querySelector("#cxs-pairs");
    if (pairsContainer) {
      pairsContainer.addEventListener("click", async (e) => {
        const pair = e.target.closest(".cxs-pair");
        if (!pair) return;

        pair.style.transform = "scale(0.95)";
        setTimeout(() => (pair.style.transform = ""), 100);

        fromCode = pair.dataset.from;
        toCode = pair.dataset.to;

        amountEl.value = "1";

        updateCurUI("from", fromCode);
        updateCurUI("to", toCode);
        showChartLoading();

        // Use the rate displayed on the pair card as an immediate fallback
        const pairRateEl = pair.querySelector(".cxs-pair-rate");
        const cardRate = pairRateEl
          ? parseFloat(pairRateEl.textContent.replace(/[^0-9.]/g, ""))
          : null;
        if (cardRate && cardRate > 0) {
          rate = cardRate;
        }
        updateResult(true);

        // Then fetch the live rate and update again if it differs
        const latest = await fetchCurrentRate();
        if (latest.stale) return;
        if (latest.rate !== null && latest.rate !== rate) {
          rate = latest.rate;
          updateResult(true);
        }

        if (chartBody) loadChart(currentDays);
      });
    }

    // One listener per card; it removes itself once the card leaves the page.
    function closePickerOnOutsideClick(e) {
      if (!wrap.isConnected) {
        document.removeEventListener("click", closePickerOnOutsideClick);
        return;
      }
      if (isPickerOpen && !picker.contains(e.target)) {
        const isFromBtn = fromBtn && fromBtn.contains(e.target);
        const isToBtn = toBtn && toBtn.contains(e.target);

        if (!isFromBtn && !isToBtn) {
          closePicker();
        }
      }
    }
    document.addEventListener("click", closePickerOnOutsideClick);

    /* ── Chart ── */
    const chartBody = wrap.querySelector("#cxs-chart-body");
    const chartStats = wrap.querySelector("#cxs-chart-stats");
    const chartTitle = wrap.querySelector("#cxs-chart-title");
    let currentDays = 30;
    let chartRequestId = 0;

    function getChartStatsPlaceholder() {
      var cell =
        '<div class="cxs-stat cxs-stat--placeholder">' +
        '<span class="cxs-stat-label">' + getCurTranslation('average') + '</span>' +
        '<span class="cxs-stat-value">0.000000</span>' +
        "</div>";
      return cell.repeat(4);
    }

    function showChartLoading() {
      if (!chartBody) return;
      if (chartTitle) chartTitle.textContent = fromCode + " / " + toCode;
      chartBody._cxsChart = null;
      chartBody.innerHTML = '<div class="cxs-chart-loading">' + getCurTranslation('loading') + '</div>';
      if (chartStats) chartStats.innerHTML = getChartStatsPlaceholder();
    }

    async function loadChart(days) {
      currentDays = days;
      const requestId = ++chartRequestId;
      const activeFrom = fromCode;
      const activeTo = toCode;
      showChartLoading();
      const data = await fetchHistory(activeFrom, activeTo, days);
      if (requestId !== chartRequestId) return;
      renderChart(chartBody, chartStats, data, activeFrom, activeTo, days);
    }

    const periodDays = (btn) => (btn.dataset.days === "max" ? "max" : parseInt(btn.dataset.days, 10));
    if (chartBody) {
      fetchAhead([...wrap.querySelectorAll(".cxs-period")], "cxs-period--active", (btn) =>
        fetchHistory(fromCode, toCode, periodDays(btn)),
      );
    }
    wrap.querySelectorAll(".cxs-period").forEach((btn) => {
      btn.addEventListener("click", () => {
        wrap
          .querySelectorAll(".cxs-period")
          .forEach((b) => b.classList.remove("cxs-period--active"));
        btn.classList.add("cxs-period--active");
        loadChart(periodDays(btn));
      });
    });

    if (chartBody) {
      loadChart(30);
      bindChartResize(chartBody);
    }
  }

  // The SVG is drawn at the body's measured width; redraw when that width
  // changes (layout settling, sidebar toggles) so it is never scaled up.
  function bindChartResize(body) {
    if (typeof ResizeObserver !== "function") return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (!body.isConnected) {
        observer.disconnect();
        return;
      }
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        const last = body._cxsChart;
        if (!last || body.clientWidth === body._cxsDrawnW) return;
        renderChart(body, last.statsContainer, last.data, last.fromCode, last.toCode, last.days);
      });
    });
    observer.observe(body);
  }

  // Fetches what a button would show before it is pressed: as the finger or
  // mouse arrives, and for the buttons beside the active one once they are seen.
  function fetchAhead(buttons, active, load) {
    buttons.forEach((button) => {
      ["pointerenter", "pointerdown", "focus"].forEach((type) =>
        button.addEventListener(type, () => load(button), { passive: true }),
      );
    });
    const connection = navigator.connection;
    if (connection?.saveData || /2g/.test(connection?.effectiveType || "")) return;
    if (!buttons.length || typeof IntersectionObserver !== "function") return;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      const at = buttons.findIndex((button) => button.classList.contains(active));
      setTimeout(() => [buttons[at + 1], buttons[at + 2], buttons[at - 1]].filter(Boolean).forEach(load), 600);
    });
    seen.observe(buttons[0]);
  }

  async function fetchHistory(from, to, days) {
    try {
      const key = historyKey(from, to, days);
      if (historyCache.has(key)) return historyCache.get(key);
      if (historyInFlight.has(key)) return historyInFlight.get(key);

      const req = (async () => {
        const res = await fetch(pluginApiUrl("history", { from, to, days }));
        if (!res.ok) return null;
        const payload = await res.json();
        const data = Array.isArray(payload?.data) ? payload.data : null;
        if (!Array.isArray(data)) return null;
        const normalized = data.map((d) => ({ date: d.date, rate: d.rate }));
        historyCache.set(key, normalized);
        return normalized;
      })();

      historyInFlight.set(key, req);
      try {
        return await req;
      } finally {
        historyInFlight.delete(key);
      }
    } catch {
      return null;
    }
  }

  function renderChart(
    container,
    statsContainer,
    data,
    fromCode,
    toCode,
    days,
  ) {
    if (!container) return;
    container._cxsChart = null;
    if (!data || data.length < 2) {
      container.innerHTML =
        '<div style="padding:1rem;text-align:center;color:var(--text-secondary);font-size:0.85rem;">' + getCurTranslation('noData') + '</div>';
      if (statsContainer) statsContainer.innerHTML = "";
      return;
    }

    /* ── helpers ── */
    function fmtRate(n) {
      // One dollar is about 0.00002 BTC, one bitcoin millions of yen.
      if (n >= 100000) return n.toFixed(0);
      return n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(4) : n.toFixed(n >= 0.001 ? 6 : 8);
    }

    var numericDays = days === "max" ? 10000 : parseInt(days, 10) || 30;

    function fmtDate(dateStr) {
      const date = new Date(dateStr);
      return date.toLocaleDateString(document.documentElement.lang || undefined,
        numericDays <= 365 ? { month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", year: "numeric", timeZone: "UTC" });
    }

    function buildPath(points) {
      if (!points.length) return "";
      var d = "M " + points[0].x.toFixed(2) + " " + points[0].y.toFixed(2);
      for (var i = 1; i < points.length; i++) {
        var p0 = points[i - 1];
        var p1 = points[i];
        var cx = (p0.x + p1.x) / 2;
        d +=
          " C " +
          cx.toFixed(2) +
          " " +
          p0.y.toFixed(2) +
          ", " +
          cx.toFixed(2) +
          " " +
          p1.y.toFixed(2) +
          ", " +
          p1.x.toFixed(2) +
          " " +
          p1.y.toFixed(2);
      }
      return d;
    }

    var svgNS = "http://www.w3.org/2000/svg";
    function svgEl(tag) {
      return document.createElementNS(svgNS, tag);
    }
    function setAttrs(el, attrs) {
      for (var k in attrs)
        if (attrs.hasOwnProperty(k)) el.setAttribute(k, attrs[k]);
      return el;
    }

    /* ── data stats ── */
    var rates = data.map(function (d) {
      return d.rate;
    });
    var min = Math.min.apply(null, rates);
    var max = Math.max.apply(null, rates);
    var avg =
      rates.reduce(function (a, b) {
        return a + b;
      }, 0) / rates.length;
    var change = rates[rates.length - 1] - rates[0];
    var changePercent = (change / rates[0]) * 100;

    /* ── layout ── */
    var W = container.clientWidth || 400;
    // Kept so a resize can redraw at the new width (see bindChartResize).
    container._cxsChart = {
      statsContainer: statsContainer,
      data: data,
      fromCode: fromCode,
      toCode: toCode,
      days: days,
    };
    container._cxsDrawnW = W;
    /* Keep in sync with .cxs-chart-body / .cxs-chart-loading min-height in style.css */
    var H = 212;
    /* 10px digits are ~6px wide, and the labels end 8px before the lines */
    var padL = Math.max(60, Math.max(fmtRate(min).length, fmtRate(max).length) * 6 + 8),
      padR = 10,
      padT = 15,
      padB = 40;
    var chartW = W - padL - padR;
    var chartH = H - padT - padB;
    var range = max - min || 1;

    /* ── compute point coords ── */
    var pts = rates.map(function (r, i) {
      return {
        x: padL + (i / (rates.length - 1)) * chartW,
        y: padT + chartH - ((r - min) / range) * chartH,
      };
    });

    /* ── clear container, set up relative positioning for tooltip ── */
    container.innerHTML = "";
    container.style.position = "relative";

    /* ── SVG ── */
    var svg = svgEl("svg");
    setAttrs(svg, {
      viewBox: "0 0 " + W + " " + H,
      preserveAspectRatio: "xMidYMid meet",
      class: "cxs-chart-svg",
      width: "100%",
      height: "100%",
    });

    /* gradient def */
    var defs = svgEl("defs");
    var grad = svgEl("linearGradient");
    var gradientId = "cxs-grad-" + ++chartGradientSequence;
    setAttrs(grad, {
      id: gradientId,
      x1: "0",
      y1: "0",
      x2: "0",
      y2: "1",
    });
    var stop1 = svgEl("stop");
    setAttrs(stop1, {
      offset: "0%",
      "stop-color": "var(--primary)",
      "stop-opacity": "0.3",
    });
    var stop2 = svgEl("stop");
    setAttrs(stop2, {
      offset: "100%",
      "stop-color": "var(--primary)",
      "stop-opacity": "0",
    });
    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);
    svg.appendChild(defs);

    /* ── 1. Horizontal grid lines + Y-axis labels (4 lines) ── */
    for (var gi = 0; gi < 4; gi++) {
      var frac = gi / 3;
      var yVal = min + frac * range;
      var yPx = padT + chartH - frac * chartH;

      var gridLine = svgEl("line");
      setAttrs(gridLine, {
        x1: padL,
        y1: yPx.toFixed(2),
        x2: W - padR,
        y2: yPx.toFixed(2),
        class: "cxs-chart-grid-line",
      });
      svg.appendChild(gridLine);

      var yLabel = svgEl("text");
      setAttrs(yLabel, {
        x: padL - 8,
        y: (yPx + 4).toFixed(2),
        class: "cxs-chart-y-label",
        "text-anchor": "end",
      });
      yLabel.textContent = fmtRate(yVal);
      svg.appendChild(yLabel);
    }

    /* ── 2. X-axis date labels ── */
    /* Thin labels by the room each one needs (10px text is ~6px per
       character), then always end on the latest date. The last label is
       right-aligned so it stays inside the chart, and the stepped label
       before it is dropped when the two would touch. */
    var lastIdx = data.length - 1;
    var labelW =
      Math.max(fmtDate(data[0].date).length, fmtDate(data[lastIdx].date).length) * 6;
    var labelGap = 12;
    var maxLabels = Math.max(2, Math.floor(chartW / (labelW + labelGap)) + 1);
    var xStep = Math.max(1, Math.ceil(lastIdx / (maxLabels - 1)));
    var labelIdx = [];
    for (var xi = 0; xi < lastIdx; xi += xStep) labelIdx.push(xi);
    if (
      labelIdx.length > 1 &&
      pts[lastIdx].x - pts[labelIdx[labelIdx.length - 1]].x < labelW * 1.5 + labelGap
    ) {
      labelIdx.pop();
    }
    labelIdx.push(lastIdx);
    labelIdx.forEach(function (idx) {
      var xLabel = svgEl("text");
      setAttrs(xLabel, {
        x: pts[idx].x.toFixed(2),
        y: (H - 14).toFixed(2),
        class: "cxs-chart-x-label",
        "text-anchor": idx === lastIdx ? "end" : "middle",
      });
      xLabel.textContent = fmtDate(data[idx].date);
      svg.appendChild(xLabel);
    });

    /* ── 3. Smooth line + area fill ── */
    var linePath = buildPath(pts);

    /* area fill: close path down to baseline */
    var areaPath =
      linePath +
      " L " +
      pts[pts.length - 1].x.toFixed(2) +
      " " +
      (padT + chartH).toFixed(2) +
      " L " +
      pts[0].x.toFixed(2) +
      " " +
      (padT + chartH).toFixed(2) +
      " Z";

    var fillEl = svgEl("path");
    setAttrs(fillEl, {
      d: areaPath,
      class: "cxs-chart-fill",
      fill: "url(#" + gradientId + ")",
    });
    svg.appendChild(fillEl);

    var lineEl = svgEl("path");
    setAttrs(lineEl, { d: linePath, class: "cxs-chart-line" });
    svg.appendChild(lineEl);

    /* ── 5. Hover highlight group (guide line + dot) ── */
    var hlGroup = svgEl("g");
    hlGroup.setAttribute("class", "cxs-chart-hl");
    hlGroup.style.display = "none";

    var hlLine = svgEl("line");
    setAttrs(hlLine, {
      x1: 0,
      y1: padT,
      x2: 0,
      y2: padT + chartH,
      class: "cxs-chart-hl-line",
    });
    hlGroup.appendChild(hlLine);

    var hlDot = svgEl("circle");
    setAttrs(hlDot, { cx: 0, cy: 0, r: 4, class: "cxs-chart-hl-dot" });
    hlGroup.appendChild(hlDot);

    svg.appendChild(hlGroup);

    /* ── 4. Invisible hit zones for hover ── */
    var hitW = chartW / data.length;
    for (var hi = 0; hi < data.length; hi++) {
      var hitRect = svgEl("rect");
      setAttrs(hitRect, {
        x: (pts[hi].x - hitW / 2).toFixed(2),
        y: padT,
        width: hitW.toFixed(2),
        height: chartH,
        class: "cxs-chart-hit",
        "data-i": hi,
      });
      svg.appendChild(hitRect);
    }

    container.appendChild(svg);

    /* ── 6. HTML tooltip ── */
    var tooltip = container.querySelector(".cxs-chart-tooltip");
    if (!tooltip) {
      tooltip = document.createElement("div");
      tooltip.className = "cxs-chart-tooltip";
      container.appendChild(tooltip);
    }
    tooltip.style.display = "none";

    function drawHighlight(i) {
      hlGroup.style.display = "";
      hlLine.setAttribute("x1", pts[i].x.toFixed(2));
      hlLine.setAttribute("x2", pts[i].x.toFixed(2));
      hlDot.setAttribute("cx", pts[i].x.toFixed(2));
      hlDot.setAttribute("cy", pts[i].y.toFixed(2));
    }

    function clearHighlight() {
      hlGroup.style.display = "none";
    }

    function showTooltip(i, _evt) {
      var rate = data[i].rate;
      tooltip.innerHTML =
        '<div class="cxs-tt-date">' +
        fmtDate(data[i].date) +
        "</div>" +
        '<div class="cxs-tt-rate">1 ' +
        fromCode +
        " = " +
        fmtRate(rate) +
        " " +
        toCode +
        "</div>";
      tooltip.style.display = "";
      tooltip.classList.add("cxs-chart-tooltip--visible");

      /* position relative to container */
      var containerRect = container.getBoundingClientRect();
      var svgRect = svg.getBoundingClientRect();
      var scaleX = svgRect.width / W;
      var pixelX = svgRect.left - containerRect.left + pts[i].x * scaleX;
      var ttW = tooltip.offsetWidth || 100;
      var left = pixelX - ttW / 2;
      /* clamp */
      if (left < 0) left = 0;
      if (left + ttW > containerRect.width) left = containerRect.width - ttW;
      tooltip.style.left = left + "px";
      tooltip.style.top = "0px";
    }

    function hideTooltip() {
      tooltip.style.display = "none";
      tooltip.classList.remove("cxs-chart-tooltip--visible");
    }

    /* attach events to hit zones */
    svg.querySelectorAll(".cxs-chart-hit").forEach(function (rect) {
      rect.addEventListener("mouseenter", function (e) {
        var i = parseInt(rect.getAttribute("data-i"), 10);
        drawHighlight(i);
        showTooltip(i, e);
      });
      rect.addEventListener("mousemove", function (e) {
        var i = parseInt(rect.getAttribute("data-i"), 10);
        showTooltip(i, e);
      });
    });

    container.addEventListener("mouseleave", function () {
      clearHighlight();
      hideTooltip();
    });

    /* ── 7. Stats section ── */
    if (statsContainer) {
      var sign = change >= 0 ? "+" : "";
      var dirClass =
        change >= 0 ? "cxs-stat-value--up" : "cxs-stat-value--down";
      statsContainer.innerHTML =
        '<div class="cxs-stat">' +
        '<span class="cxs-stat-label">' + getCurTranslation('low') + '</span>' +
        '<span class="cxs-stat-value">' +
        fmtRate(min) +
        "</span>" +
        "</div>" +
        '<div class="cxs-stat">' +
        '<span class="cxs-stat-label">' + getCurTranslation('high') + '</span>' +
        '<span class="cxs-stat-value">' +
        fmtRate(max) +
        "</span>" +
        "</div>" +
        '<div class="cxs-stat">' +
        '<span class="cxs-stat-label">' + getCurTranslation('average') + '</span>' +
        '<span class="cxs-stat-value">' +
        fmtRate(avg) +
        "</span>" +
        "</div>" +
        '<div class="cxs-stat">' +
        '<span class="cxs-stat-label">' + getCurTranslation('change') + '</span>' +
        '<span class="cxs-stat-value ' +
        dirClass +
        '">' +
        sign +
        changePercent.toFixed(2) +
        "%</span>" +
        "</div>";
    }
  }

  function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches?.(".cxs-wrap:not([data-cxs-init])")) initWrap(root);
    root
      .querySelectorAll?.(".cxs-wrap:not([data-cxs-init])")
      .forEach(initWrap);
  }

  const observer = new MutationObserver(function (records) {
    records.forEach(function (record) {
      record.addedNodes.forEach(scan);
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  scan(document);
})();
