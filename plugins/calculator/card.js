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
  "use strict";

  function t(key, fallback) {
    var translated = pluginText(`plugin-calculator.${key}`);
    return translated !== `plugin-calculator.${key}` ? translated : fallback;
  }
  function displayResult(value) {
    return value === "Error" ? t("error", "Error") : value === "Not a number" ? t("notANumber", "Not a number") : value === "Infinity" ? "∞" : value === "-Infinity" ? "−∞" : value;
  }


  var ROOT_SELECTOR = "[data-calc-root]";
  var GRAPH_ZOOM_STEP = 1.15;
  var FUNCTION_NAMES =
    "sin|cos|tan|asin|acos|atan|sinh|cosh|tanh|sqrt|log|ln|abs|exp|floor|ceil|round|sign|min|max|factorial";
  var FUNCTION_SET = FUNCTION_NAMES.split("|").reduce(function (set, name) {
    set[name] = true;
    return set;
  }, {});
  var SAFE_CHARS_RE = /^[0-9a-zA-Z_\s,+\-*/^().!%]+$/;
  var ALLOWED_SYMBOLS = {
    x: true,
    pi: true,
    e: true,
    ans: true,
    factorial: true,
  };
  var PARSER_OPTIONS = {
    operators: {
      add: true,
      subtract: true,
      multiply: true,
      divide: true,
      power: true,
      factorial: true,
      remainder: false,
      concatenate: false,
      conditional: false,
      logical: false,
      comparison: false,
      in: false,
      assignment: false,
    },
  };

  var states = new WeakMap();
  var parserLoad = null;
  var graphEngineLoad = null;
  var graphEngine = null;
  var redrawTimer = 0;

  function ensureParser() {
    if (window.safeMathParser && window.safeMathParser.Parser) {
      return Promise.resolve(window.safeMathParser);
    }

    if (parserLoad) return parserLoad;

    parserLoad = new Promise(function (resolve, reject) {
      if (typeof __PLUGIN_ID__ === "undefined") {
        reject(new Error("Missing plugin id"));
        return;
      }

      var existing = document.querySelector("script[data-calc-parser]");
      if (existing) {
        existing.addEventListener("load", function () {
          if (window.safeMathParser && window.safeMathParser.Parser) resolve(window.safeMathParser);
          else reject(new Error("Parser failed to load"));
        });
        existing.addEventListener("error", reject);
        return;
      }

      var script = document.createElement("script");
      script.async = true;
      script.dataset.calcParser = "1";
      script.src =
        (window.__DEGOOG_BASE_URL__ || "") + "/api/plugin/" + encodeURIComponent(__PLUGIN_ID__) + "/parser";
      script.onload = function () {
        if (window.safeMathParser && window.safeMathParser.Parser) resolve(window.safeMathParser);
        else reject(new Error("Parser failed to load"));
      };
      script.onerror = reject;
      (document.head || document.documentElement).appendChild(script);
    }).catch(function (error) {
      // Forget the failure so the next interaction can retry the download.
      parserLoad = null;
      var failed = document.querySelector("script[data-calc-parser]");
      if (failed) failed.remove();
      throw error;
    });

    return parserLoad;
  }

  var graphEngineAttempts = 0;

  function ensureGraphEngine() {
    if (graphEngine) return Promise.resolve(graphEngine);
    if (graphEngineLoad) return graphEngineLoad;
    if (typeof __PLUGIN_ID__ === "undefined") {
      return Promise.reject(new Error("Missing plugin id"));
    }

    // Browsers may cache a failed module fetch per URL, so retries vary it.
    var retry = graphEngineAttempts ? "?retry=" + graphEngineAttempts : "";
    graphEngineAttempts += 1;
    graphEngineLoad = import(
      (window.__DEGOOG_BASE_URL__ || "") + "/api/plugin/" +
        encodeURIComponent(__PLUGIN_ID__) +
        "/graph-engine" +
        retry
    ).then(function (module) {
      graphEngine = module;
      return module;
    }, function (error) {
      graphEngineLoad = null;
      throw error;
    });
    return graphEngineLoad;
  }

  function ensureRuntime() {
    return Promise.all([ensureParser(), ensureGraphEngine()]);
  }

  function factorial(value) {
    if (!Number.isFinite(value) || value < 0 || Math.floor(value) !== value) {
      return NaN;
    }
    if (value > 170) return Infinity;
    var result = 1;
    for (var i = 2; i <= value; i += 1) result *= i;
    return result;
  }

  function createParser(angleMode) {
    var parser = new window.safeMathParser.Parser(PARSER_OPTIONS);
    var toInputAngle =
      angleMode === "deg"
        ? function (value) {
            return (value * Math.PI) / 180;
          }
        : function (value) {
            return value;
          };
    var fromOutputAngle =
      angleMode === "deg"
        ? function (value) {
            return (value * 180) / Math.PI;
          }
        : function (value) {
            return value;
          };

    parser.unaryOps.sin = function (value) {
      return Math.sin(toInputAngle(value));
    };
    parser.unaryOps.cos = function (value) {
      return Math.cos(toInputAngle(value));
    };
    parser.unaryOps.tan = function (value) {
      return Math.tan(toInputAngle(value));
    };
    parser.unaryOps.asin = function (value) {
      return fromOutputAngle(Math.asin(value));
    };
    parser.unaryOps.acos = function (value) {
      return fromOutputAngle(Math.acos(value));
    };
    parser.unaryOps.atan = function (value) {
      return fromOutputAngle(Math.atan(value));
    };
    parser.unaryOps.sinh = Math.sinh;
    parser.unaryOps.cosh = Math.cosh;
    parser.unaryOps.tanh = Math.tanh;
    parser.unaryOps.sqrt = Math.sqrt;
    parser.unaryOps.log = Math.log10;
    parser.unaryOps.ln = Math.log;
    parser.unaryOps.abs = Math.abs;
    parser.unaryOps.exp = Math.exp;
    parser.unaryOps.floor = Math.floor;
    parser.unaryOps.ceil = Math.ceil;
    parser.unaryOps.round = Math.round;
    parser.unaryOps.sign = Math.sign;
    parser.functions.min = Math.min;
    parser.functions.max = Math.max;
    parser.functions.factorial = factorial;

    return parser;
  }

  function stripEquationPrefix(expr) {
    return String(expr || "")
      .trim()
      .replace(/^y\s*=\s*/i, "")
      .replace(/^f\s*\(\s*x\s*\)\s*=\s*/i, "");
  }

  // Phone and Google semantics: "a - b%" is "a - a*b/100", where a is the
  // whole additive left operand inside the same parentheses.
  function applyRelativePercent(expr) {
    var re = /([+-])\s*(\d+(?:\.\d+)?)\s*%(?=\s*(?:$|[)+-]))/g;
    var result = expr;
    var match;
    while ((match = re.exec(result))) {
      var left = result.slice(0, match.index);
      var start = left.length;
      var depth = 0;
      while (start > 0) {
        var char = left[start - 1];
        if (char === ")") depth += 1;
        if ((char === "(" || char === ",") && depth === 0) break;
        if (char === "(") depth -= 1;
        start -= 1;
      }
      var operand = left.slice(start).trim();
      // Leave unary signs ("2*-10%") and exponents ("1e-5%") alone.
      if (!operand || /[+\-*/^(,]$/.test(operand) || /\de$/i.test(left)) continue;
      var prefix = left.slice(0, start) + left.slice(start).match(/^\s*/)[0];
      var replacement = "(" + operand + ")*(1" + match[1] + match[2] + "/100)";
      result = prefix + replacement + result.slice(match.index + match[0].length);
      re.lastIndex = prefix.length + replacement.length;
    }
    return result;
  }

  function normalizeExpression(input) {
    var expr = stripEquationPrefix(input);

    expr = expr
      .replace(/\bdivided\s+by\b/gi, "/")
      .replace(/\bmultiplied\s+by\b/gi, "*")
      .replace(/\bto\s+the\s+power\s+of\b/gi, "^")
      .replace(/\bplus\b/gi, "+")
      .replace(/\bminus\b/gi, "-")
      .replace(/\btimes\b/gi, "*")
      .replace(/\s*\bper\s?cent\b/gi, "%")
      .replace(/(\d|\))\s*squared\b/gi, "$1^2")
      .replace(/(\d|\))\s*cubed\b/gi, "$1^3")
      .replace(/\bcube\s+root\s+of\s*(\d+(?:\.\d+)?)/gi, "$1^(1/3)")
      .replace(/(\d|\))\s*factorial\b/gi, "$1!")
      .replace(/\bhalf\s+of\s+(?=[\d(])/gi, "0.5*")
      .replace(/\*\*/g, "^")
      // An angle with its unit does not depend on the calculator's mode.
      .replace(/\b(sin|cos|tan)\s*\(?\s*(\d+(?:\.\d+)?)\s*(?:degrees?\b|deg\b|°)\s*\)?/gi, "$1($2*pi/180)")
      .replace(/\bsquare\s+root\s+of\s*/gi, "\u221a")
      .replace(/\u00d7/g, "*")
      .replace(/\u00f7/g, "/")
      .replace(/[\u2212\u2013\u2014]/g, "-")
      .replace(/\u03c0/gi, "pi")
      .replace(/\bans\b/gi, "ans")
      .replace(/\bpi\b/gi, "pi")
      .replace(/\bE\b/g, "e");

    while (/(\d),(\d{3}\b)/.test(expr)) {
      expr = expr.replace(/(\d),(\d{3}\b)/g, "$1$2");
    }

    expr = expr.replace(/(\d)\s*x\s*(?=\d)/gi, "$1 * ");
    expr = expr.replace(/\u221a\s*\(/g, "sqrt(");
    expr = expr.replace(
      /\u221a\s*(\d+(?:\.\d+)?|\b(?:x|pi|e|ans)\b)/gi,
      "sqrt($1)",
    );
    expr = expr.replace(
      new RegExp("\\b(?:" + FUNCTION_NAMES + ")\\b", "gi"),
      function (match) {
        return match.toLowerCase();
      },
    );
    expr = expr.replace(/\b(sqrt|log|ln)\s+(\d+(?:\.\d+)?|pi\b|e\b)/gi, "$1($2)");
    expr = expr.replace(/%\s*of\b/gi, "% *");
    expr = applyRelativePercent(expr);
    expr = expr.replace(
      /(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\b(?:x|pi|e|ans)\b|\))\s*%/gi,
      "$1/100",
    );

    expr = expr.replace(
      new RegExp(
        "(\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)(?=(?:x|pi|ans|e(?![+-]?\\d)|" +
          FUNCTION_NAMES +
          "\\s*\\())",
        "gi",
      ),
      "$1*",
    );
    var leftToken =
      "((?:\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)|\\)|!|\\b(?:x|pi|e|ans)\\b)";
    var rightToken =
      "(?=(?:\\b(?:x|pi|e|ans)\\b|\\b(?:" +
      FUNCTION_NAMES +
      ")\\s*\\(|\\())";
    expr = expr.replace(new RegExp(leftToken + "\\s*" + rightToken, "gi"), "$1*");

    return expr.replace(/\s+/g, " ").trim();
  }

  function parseExpression(input, angleMode) {
    var normalized = normalizeExpression(input);
    if (!normalized || !SAFE_CHARS_RE.test(normalized)) {
      throw new Error("Unsupported expression");
    }

    var parser = createParser(angleMode);
    var parsed = parser.parse(normalized);
    var symbols =
      typeof parsed.symbols === "function" ? parsed.symbols() : parsed.variables();
    var lowerSymbols = symbols.map(function (symbol) {
      return String(symbol).toLowerCase();
    });

    for (var i = 0; i < lowerSymbols.length; i += 1) {
      if (!ALLOWED_SYMBOLS[lowerSymbols[i]]) {
        throw new Error("Unsupported symbol");
      }
    }

    return {
      normalized: normalized,
      parsed: parsed,
      symbols: lowerSymbols,
      hasX: lowerSymbols.indexOf("x") !== -1,
    };
  }

  function parseGraphSeries(input, angleMode) {
    if (!graphEngine) throw new Error("Graph engine is unavailable");
    return graphEngine.splitGraphExpressions(input).map(function (series) {
      return {
        expression: series.expression,
        label: series.label,
        analysis: parseExpression(series.expression, angleMode),
      };
    });
  }

  function getUnknownIdentifiers(normalized) {
    var withoutNumbers = normalized.replace(
      /\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/gi,
      " ",
    );
    var identifiers = withoutNumbers.match(/[a-zA-Z_]+/g) || [];
    var unknown = [];

    identifiers.forEach(function (identifier) {
      var lower = String(identifier).toLowerCase();
      if (!ALLOWED_SYMBOLS[lower] && !FUNCTION_SET[lower]) unknown.push(lower);
    });

    return unknown;
  }

  function getParenState(expr) {
    var stack = [];
    for (var index = 0; index < expr.length; index += 1) {
      var char = expr[index];
      if (char === "(") stack.push(index);
      if (char === ")") {
        if (!stack.length) return { invalidClose: true, openIndexes: [] };
        stack.pop();
      }
    }

    return { invalidClose: false, openIndexes: stack };
  }

  function isIncompleteExpression(input) {
    var normalized = normalizeExpression(input);
    if (!normalized || !SAFE_CHARS_RE.test(normalized)) return false;
    if (getUnknownIdentifiers(normalized).length) return false;

    var compact = normalized.replace(/\s+/g, "");
    var parens = getParenState(compact);
    if (parens.invalidClose) return false;

    if (/[+\-*/^.]$/.test(compact)) return true;
    if (/\($/.test(compact)) return true;
    if (parens.openIndexes.length > 0) return true;
    if (new RegExp("(?:^|[^a-zA-Z_])(?:" + FUNCTION_NAMES + ")$", "i").test(compact)) {
      return true;
    }

    return false;
  }

  function evaluateParsed(analysis, state, xValue) {
    if (analysis.hasX && typeof xValue !== "number") {
      throw new Error("Expression requires x");
    }

    var variables = {
      pi: Math.PI,
      e: Math.E,
      ans: Number.isFinite(state.ans) ? state.ans : 0,
    };

    if (typeof xValue === "number") variables.x = xValue;
    return analysis.parsed.evaluate(variables);
  }

  function formatNumber(value) {
    if (typeof value !== "number") return String(value);
    if (Number.isNaN(value)) return "Not a number";
    if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";

    var cleaned = Object.is(value, -0) || Math.abs(value) < 1e-14 ? 0 : value;
    var abs = Math.abs(cleaned);

    if (abs !== 0 && (abs >= 1e12 || abs < 1e-8)) {
      return cleaned.toExponential(8).replace(/\.?0+e/, "e");
    }

    return Number(cleaned.toPrecision(12)).toLocaleString("en-US", {
      maximumFractionDigits: 10,
    });
  }

  function formatPlain(value) {
    if (!Number.isFinite(value)) return "0";
    return String(Number(value.toPrecision(12)));
  }

  function getState(root) {
    var state = states.get(root);
    if (state) return state;

    state = {
      expr: root.getAttribute("data-initial") || "",
      result: root.getAttribute("data-result") || "0",
      ans: parseFloat(root.getAttribute("data-ans")) || 0,
      angleMode: root.getAttribute("data-angle-mode") === "deg" ? "deg" : "rad",
      forceGraph: root.getAttribute("data-graph-mode") === "true",
      graphMode: false,
      inverse: false,
      justEvaluated: false,
      lastAnalysis: null,
      lastGraphAnalysis: null,
      lastGraphSeries: [],
      xMin: -10,
      xMax: 10,
      yMin: undefined,
      yMax: undefined,
      yNeedsAutoFit: true,
      hoverX: null,
      hoverPx: null,
      lastGraphExpr: null,
      pointer: null,
    };
    states.set(root, state);
    return state;
  }

  function updateRoot(root) {
    var state = getState(root);
    var expressionEl = root.querySelector("[data-calc-expression]");
    var resultEl = root.querySelector("[data-calc-result]");
    var modeLabel = root.querySelector("[data-calc-mode-label]");
    var graph = root.querySelector("[data-calc-graph]");

    state.lastGraphAnalysis = null;
    state.lastGraphSeries = [];
    state.graphMode = false;

    if (!state.expr) {
      state.result = state.justEvaluated ? state.result : "0";
    } else {
      try {
        var graphSeries = parseGraphSeries(state.expr, state.angleMode);
        var analysis = graphSeries[0].analysis;
        state.lastAnalysis = analysis;

        if (
          state.forceGraph ||
          graphSeries.length > 1 ||
          graphSeries.some(function (series) {
            return series.analysis.hasX;
          })
        ) {
          state.result = "";
          state.graphMode = true;
          state.lastGraphAnalysis = analysis;
          state.lastGraphSeries = graphSeries;
          if (state.lastGraphExpr !== state.expr) {
            state.xMin = -10;
            state.xMax = 10;
            state.yMin = undefined;
            state.yMax = undefined;
            state.yNeedsAutoFit = true;
            state.hoverX = null;
            state.hoverPx = null;
            state.lastGraphExpr = state.expr;
          }
        } else {
          state.result = formatNumber(evaluateParsed(analysis, state));
        }
      } catch {
        state.lastAnalysis = null;
        if (isIncompleteExpression(state.expr)) {
          if (!state.result || state.result === "Error" || state.result === "Not a number") {
            state.result = "0";
          }
        } else {
          state.result = "Error";
        }
      }
    }

    if (expressionEl && expressionEl.value !== state.expr) {
      expressionEl.value = state.expr;
    }
    if (resultEl) {
      resultEl.textContent = displayResult(state.result);
      resultEl.hidden = state.graphMode;
      resultEl.classList.toggle("calc-result--compact", state.result.length > 16);
      resultEl.classList.toggle(
        "calc-result--error",
        state.result === "Error" || state.result === "Not a number",
      );
    }
    if (modeLabel) {
      modeLabel.textContent = state.graphMode
        ? root.getAttribute("data-label-graph") || "Graph"
        : root.getAttribute("data-label-calculator") || "Calculator";
      modeLabel.classList.toggle("calc-mode-chip--graph", state.graphMode);
    }

    syncButtons(root, state);

    if (state.lastGraphAnalysis) {
      drawGraph(root, state, state.lastGraphAnalysis);
    } else if (graph) {
      graph.hidden = true;
    }
  }

  function syncButtons(root, state) {
    var angleToggle = root.querySelector("[data-calc-angle-toggle]");
    if (angleToggle) angleToggle.dataset.angleMode = state.angleMode;
    toggleActive(root.querySelector("[data-calc-rad]"), state.angleMode === "rad");
    toggleActive(root.querySelector("[data-calc-deg]"), state.angleMode === "deg");
    toggleActive(root.querySelector("[data-calc-inverse]"), state.inverse);

    setText(root.querySelector("[data-calc-sin]"), state.inverse ? "asin" : "sin");
    setText(root.querySelector("[data-calc-cos]"), state.inverse ? "acos" : "cos");
    setText(root.querySelector("[data-calc-tan]"), state.inverse ? "atan" : "tan");
    setText(root.querySelector("[data-calc-ln]"), state.inverse ? "e^x" : "ln");
    setText(root.querySelector("[data-calc-log]"), state.inverse ? "10^x" : "log");
    setText(root.querySelector("[data-calc-sqrt]"), state.inverse ? "x^2" : "sqrt");
  }

  function toggleActive(element, active) {
    if (element) element.classList.toggle("calc-btn--active", active);
  }

  function setText(element, text) {
    if (element) element.textContent = text;
  }

  function appendToken(root, token) {
    var state = getState(root);
    if (state.justEvaluated) {
      if (/^[+\-*/^%!]/.test(token)) {
        state.expr = formatPlain(state.ans);
      } else {
        state.expr = "";
      }
      state.justEvaluated = false;
    }

    if (token === ".") {
      var parts = state.expr.split(/[+\-*/^()]/);
      var tail = parts[parts.length - 1] || "";
      if (tail.indexOf(".") !== -1) return;
    }

    state.expr += token;
    updateRoot(root);
  }

  function commitEquals(root) {
    var state = getState(root);
    if (!state.expr) return;

    try {
      var graphSeries = parseGraphSeries(state.expr, state.angleMode);
      var analysis = graphSeries[0].analysis;
      if (
        state.forceGraph ||
        graphSeries.length > 1 ||
        graphSeries.some(function (series) {
          return series.analysis.hasX;
        })
      ) {
        state.lastGraphAnalysis = analysis;
        state.lastGraphSeries = graphSeries;
        state.result = "";
        state.justEvaluated = false;
        updateRoot(root);
        return;
      }

      var value = evaluateParsed(analysis, state);
      state.ans = Number.isFinite(value) ? value : state.ans;
      state.result = formatNumber(value);
      state.expr = "";
      state.justEvaluated = true;
    } catch {
      if (!isIncompleteExpression(state.expr)) {
        state.result = "Error";
      } else if (!state.result || state.result === "Error" || state.result === "Not a number") {
        state.result = "0";
      }
      state.justEvaluated = false;
    }

    updateRoot(root);
  }

  function handleAction(root, action) {
    var state = getState(root);

    if (/^digit-\d$/.test(action)) {
      appendToken(root, action.slice(-1));
      return;
    }

    switch (action) {
      case "dot":
        appendToken(root, ".");
        break;
      case "add":
        appendToken(root, "+");
        break;
      case "subtract":
        appendToken(root, "-");
        break;
      case "multiply":
        appendToken(root, "*");
        break;
      case "divide":
        appendToken(root, "/");
        break;
      case "power":
        appendToken(root, "^");
        break;
      case "percent":
        appendToken(root, "%");
        break;
      case "open-paren":
        appendToken(root, "(");
        break;
      case "close-paren":
        appendToken(root, ")");
        break;
      case "sin":
        appendToken(root, state.inverse ? "asin(" : "sin(");
        break;
      case "cos":
        appendToken(root, state.inverse ? "acos(" : "cos(");
        break;
      case "tan":
        appendToken(root, state.inverse ? "atan(" : "tan(");
        break;
      case "ln":
        appendToken(root, state.inverse ? "e^(" : "ln(");
        break;
      case "log":
        appendToken(root, state.inverse ? "10^(" : "log(");
        break;
      case "sqrt":
        appendToken(root, state.inverse ? "^2" : "sqrt(");
        break;
      case "abs":
      case "exp":
      case "floor":
      case "ceil":
      case "round":
      case "sinh":
      case "cosh":
      case "tanh":
        appendToken(root, action + "(");
        break;
      case "factorial":
        appendToken(root, "!");
        break;
      case "pi":
        appendToken(root, "pi");
        break;
      case "e":
        appendToken(root, "e");
        break;
      case "ans":
        appendToken(root, "Ans");
        break;
      case "x":
        appendToken(root, "x");
        break;
      case "equals":
        commitEquals(root);
        break;
      case "clear":
        state.expr = "";
        state.result = "0";
        state.forceGraph = false;
        state.justEvaluated = false;
        updateRoot(root);
        break;
      case "backspace":
        if (state.justEvaluated) {
          state.expr = "";
          state.result = "0";
          state.justEvaluated = false;
        } else {
          state.expr = state.expr.slice(0, -1);
        }
        updateRoot(root);
        break;
      case "rad":
        state.angleMode = "rad";
        updateRoot(root);
        break;
      case "deg":
        state.angleMode = "deg";
        updateRoot(root);
        break;
      case "inverse":
        state.inverse = !state.inverse;
        syncButtons(root, state);
        break;
      default:
        break;
    }
  }

  function readCanvasSize(canvas) {
    if (!canvas) return { width: 320, height: 224 };

    var rect = canvas.getBoundingClientRect();
    var width = Math.round(rect.width || canvas.clientWidth || 0);
    var height = Math.round(rect.height || canvas.clientHeight || 0);

    if (width <= 0 || height <= 0) {
      var graphArea = canvas.closest(".calc-graph-area");
      if (graphArea) {
        var areaRect = graphArea.getBoundingClientRect();
        width = Math.max(width, Math.round(areaRect.width || 0));
        height = Math.max(height, Math.round(areaRect.height || 0));
      }
    }

    return {
      width: Math.max(1, width),
      height: Math.max(1, height),
    };
  }

  // Pad vertically when the x window is relatively wide — never widen x.
  function expandViewBoundsToCanvasAspect(state, width, height) {
    if (width <= 0 || height <= 0) return;

    var xMin = state.xMin !== undefined ? state.xMin : -10;
    var xMax = state.xMax !== undefined ? state.xMax : 10;
    var yMin = state.yMin;
    var yMax = state.yMax;
    if (yMin === undefined || yMax === undefined) return;

    var xSpan = xMax - xMin;
    var ySpan = yMax - yMin;
    if (xSpan <= 0 || ySpan <= 0) return;

    var pixelAspect = width / height;
    var dataAspect = xSpan / ySpan;
    var yCenter = (yMin + yMax) / 2;
    var epsilon = 1e-9;

    if (dataAspect > pixelAspect + epsilon) {
      var matchedYSpan = xSpan / pixelAspect;
      state.yMin = yCenter - matchedYSpan / 2;
      state.yMax = yCenter + matchedYSpan / 2;
    }
  }

  function sampleGraphPoints(state, analysis, xMin, xMax, sampleCount) {
    var points = [];
    var samples = Math.max(sampleCount || 320, 320);

    for (var i = 0; i < samples; i += 1) {
      var x = xMin + (i / (samples - 1)) * (xMax - xMin);
      try {
        var y = evaluateParsed(analysis, state, x);
        if (Number.isFinite(y) && Math.abs(y) < 1e6) {
          points.push({ x: x, y: y });
        }
      } catch {
        // Skip invalid samples.
      }
    }

    return points;
  }

  function computeSmartXBounds(points) {
    if (points.length < 2) return null;

    var extremumIdx = 0;
    for (var i = 1; i < points.length; i += 1) {
      if (points[i].y < points[extremumIdx].y) extremumIdx = i;
    }

    var extremum = points[extremumIdx];
    var endHigher =
      points[0].y > extremum.y && points[points.length - 1].y > extremum.y;

    if (!endHigher) {
      extremumIdx = 0;
      for (var j = 1; j < points.length; j += 1) {
        if (points[j].y > points[extremumIdx].y) extremumIdx = j;
      }
      extremum = points[extremumIdx];
    }

    var globalYMin = points[0].y;
    var globalYMax = points[0].y;
    points.forEach(function (point) {
      globalYMin = Math.min(globalYMin, point.y);
      globalYMax = Math.max(globalYMax, point.y);
    });

    var rise = endHigher
      ? globalYMax - extremum.y
      : extremum.y - globalYMin;
    if (rise <= 0) return null;

    var cutoff = endHigher
      ? extremum.y + rise * 0.32
      : extremum.y - rise * 0.32;
    var xVals = [];

    points.forEach(function (point) {
      if (endHigher ? point.y <= cutoff : point.y >= cutoff) {
        xVals.push(point.x);
      }
    });

    if (xVals.length < 2) return null;

    var xMin = Math.min.apply(null, xVals);
    var xMax = Math.max.apply(null, xVals);
    var xSpan = xMax - xMin;
    if (xSpan <= 0) return null;

    var xPad = Math.max(xSpan * 0.14, 0.5);
    return { xMin: xMin - xPad, xMax: xMax + xPad };
  }

  function fitInitialGraphView(state, analysis, width, height) {
    var scanXMin = -10;
    var scanXMax = 10;
    var points = sampleGraphPoints(state, analysis, scanXMin, scanXMax, Math.max(width, 400));
    if (points.length < 2) return false;

    var globalYMin = points[0].y;
    var globalYMax = points[0].y;
    points.forEach(function (point) {
      globalYMin = Math.min(globalYMin, point.y);
      globalYMax = Math.max(globalYMax, point.y);
    });

    var defaultXSpan = scanXMax - scanXMin;
    var ySpanData = globalYMax - globalYMin || 1;

    if (ySpanData / defaultXSpan > 12) {
      var smartX = computeSmartXBounds(points);
      if (smartX) {
        state.xMin = smartX.xMin;
        state.xMax = smartX.xMax;
      } else {
        state.xMin = scanXMin;
        state.xMax = scanXMax;
      }
    } else {
      state.xMin = scanXMin;
      state.xMax = scanXMax;
    }

    var finiteY = sampleFiniteYForGraph(state, analysis, width);
    if (finiteY.length < 2) return false;

    var autoBounds = computeAutoYBounds(finiteY);
    state.yMin = autoBounds.yMin;
    state.yMax = autoBounds.yMax;
    expandViewBoundsToCanvasAspect(state, width, height);
    state.yNeedsAutoFit = false;
    return true;
  }

  function computeAutoYBounds(finiteY) {
    finiteY.sort(function (a, b) {
      return a - b;
    });
    var yMin = finiteY[Math.floor(finiteY.length * 0.08)];
    var yMax = finiteY[Math.floor(finiteY.length * 0.92)];

    if (yMin === yMax) {
      yMin -= 1;
      yMax += 1;
    }

    if (0 >= yMin && 0 <= yMax) {
      yMin = Math.min(yMin, 0);
      yMax = Math.max(yMax, 0);
    }

    var yPad = (yMax - yMin) * 0.1 || 1;
    return { yMin: yMin - yPad, yMax: yMax + yPad };
  }

  function sampleFiniteYForGraph(state, analysis, width) {
    var xMin = state.xMin !== undefined ? state.xMin : -10;
    var xMax = state.xMax !== undefined ? state.xMax : 10;
    var samples = Math.max(width || 320, 320);
    var finiteY = [];

    var seriesList =
      state.lastGraphSeries && state.lastGraphSeries.length
        ? state.lastGraphSeries
        : [{ analysis: analysis }];

    seriesList.forEach(function (series) {
      for (var i = 0; i < samples; i += 1) {
        var x = xMin + (i / (samples - 1)) * (xMax - xMin);
        try {
          var y = evaluateParsed(series.analysis, state, x);
          if (Number.isFinite(y) && Math.abs(y) < 1e6) finiteY.push(y);
        } catch {
          // Skip invalid samples.
        }
      }
    });

    return finiteY;
  }

  function ensureGraphYBounds(root, state, analysis) {
    if (
      state.yMin !== undefined &&
      state.yMax !== undefined &&
      !state.yNeedsAutoFit
    ) {
      return true;
    }

    var canvas = root.querySelector("[data-calc-canvas]");
    var size = readCanvasSize(canvas);
    return fitInitialGraphView(state, analysis, size.width, size.height);
  }

  function renderGraphSeriesLabels(root, state) {
    var container = root.querySelector("[data-calc-graph-labels]");
    if (!container) return;
    container.replaceChildren();

    state.lastGraphSeries.forEach(function (series, index) {
      var chip = document.createElement("span");
      chip.className = "calc-graph-series-chip";
      chip.style.setProperty("--calc-series-index", String(index));

      var dot = document.createElement("span");
      dot.className = "calc-graph-series-dot";
      dot.setAttribute("aria-hidden", "true");

      var text = document.createElement("span");
      text.className = "calc-graph-series-label";
      text.textContent = series.label + " = " + series.expression;

      chip.appendChild(dot);
      chip.appendChild(text);
      container.appendChild(chip);
    });
  }

  function drawGraph(root, state, analysis) {
    var graph = root.querySelector("[data-calc-graph]");
    var canvas = root.querySelector("[data-calc-canvas]");
    if (!graph || !canvas) return;

    graph.hidden = false;
    renderGraphSeriesLabels(root, state);

    var size = readCanvasSize(canvas);
    var width = size.width;
    var height = size.height;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    var style = getComputedStyle(root);
    var gridColor = cssVar(style, "--border-light", "rgba(60,64,67,0.18)");
    var axisColor = cssVar(style, "--text-secondary", "#5f6368");
    var lineColor = cssVar(style, "--primary", "#1a73e8");
    var lineColors = [
      cssVar(style, "--calc-graph-1", lineColor),
      cssVar(style, "--calc-graph-2", "#d93025"),
      cssVar(style, "--calc-graph-3", "#188038"),
      cssVar(style, "--calc-graph-4", "#9334e6"),
    ];
    var textColor = cssVar(style, "--text-secondary", "#5f6368");
    var bgColor = cssVar(style, "--calc-graph-bg", "#f8fafd");
    var tipColor = cssVar(style, "--text-primary", "#202124");
    var tipTextColor = cssVar(style, "--bg", "#ffffff");
    var pointColor = cssVar(style, "--primary", lineColor);

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    if (state.yNeedsAutoFit || state.yMin === undefined || state.yMax === undefined) {
      if (!fitInitialGraphView(state, analysis, width, height)) {
        drawCenteredText(ctx, width, height, t("noFiniteValues", "No finite values"), textColor);
        return;
      }
    }

    var xMin = state.xMin !== undefined ? state.xMin : -10;
    var xMax = state.xMax !== undefined ? state.xMax : 10;
    var yMin = state.yMin;
    var yMax = state.yMax;

    if (
      yMin === undefined ||
      yMax === undefined ||
      xMax <= xMin ||
      yMax <= yMin
    ) {
      drawCenteredText(ctx, width, height, t("noFiniteValues", "No finite values"), textColor);
      return;
    }

    var samples = Math.max(width, 320);
    var graphSeries =
      state.lastGraphSeries && state.lastGraphSeries.length
        ? state.lastGraphSeries
        : [{ expression: state.expr, label: "y", analysis: analysis }];
    var renderedSeries = graphSeries.map(function (series) {
      var points = [];
      var finiteCount = 0;
      for (var i = 0; i < samples; i += 1) {
        var x = xMin + (i / (samples - 1)) * (xMax - xMin);
        var y = NaN;
        try {
          y = evaluateParsed(series.analysis, state, x);
        } catch {
          y = NaN;
        }
        var finite = Number.isFinite(y) && Math.abs(y) < 1e6;
        if (finite) finiteCount += 1;
        points.push({ x: x, y: y, finite: finite });
      }
      return { series: series, points: points, finiteCount: finiteCount };
    });

    if (
      !renderedSeries.some(function (series) {
        return series.finiteCount >= 2;
      })
    ) {
      drawCenteredText(ctx, width, height, t("noFiniteValues", "No finite values"), textColor);
      return;
    }

    function sx(x) {
      return ((x - xMin) / (xMax - xMin)) * width;
    }

    function sy(y) {
      return height - ((y - yMin) / (yMax - yMin)) * height;
    }

    drawGrid(ctx, width, height, xMin, xMax, yMin, yMax, sx, sy, gridColor, axisColor);
    drawLabels(ctx, width, height, xMin, xMax, yMin, yMax, sx, sy, textColor);

    var primaryPoints = renderedSeries[0].points;
    var featurePoints = getGraphFeatures(
      primaryPoints,
      analysis,
      state,
      xMin,
      xMax,
      yMin,
      yMax,
    );
    var breakDelta = (yMax - yMin) * 0.7;

    renderedSeries.forEach(function (rendered, seriesIndex) {
      ctx.beginPath();
      ctx.strokeStyle = lineColors[seriesIndex % lineColors.length];
      ctx.lineWidth = seriesIndex === 0 ? 2.2 : 1.9;
      var drawing = false;
      var previousY = null;

      rendered.points.forEach(function (point) {
        if (!point.finite) {
          drawing = false;
          previousY = null;
          return;
        }

        var px = sx(point.x);
        var py = sy(point.y);
        if (
          !drawing ||
          (previousY !== null && Math.abs(point.y - previousY) > breakDelta)
        ) {
          ctx.moveTo(px, py);
          drawing = true;
        } else {
          ctx.lineTo(px, py);
        }
        previousY = point.y;
      });
      ctx.stroke();
    });

    drawFeatureMarkers(ctx, featurePoints, sx, sy, pointColor, bgColor);

    if (state.hoverX !== null && state.hoverX >= xMin && state.hoverX <= xMax) {
      var hoverPoint = getHoverPoint(state, analysis, featurePoints, xMin, xMax, sx);
      var hoverY = hoverPoint ? hoverPoint.y : NaN;

      if (Number.isFinite(hoverY) && hoverY >= yMin && hoverY <= yMax) {
        var hpx = sx(hoverPoint.x);
        var hpy = sy(hoverY);

        ctx.beginPath();
        ctx.strokeStyle = axisColor;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);

        ctx.moveTo(0, hpy);
        ctx.lineTo(width, hpy);

        ctx.moveTo(hpx, 0);
        ctx.lineTo(hpx, height);

        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1.0;

        ctx.beginPath();
        ctx.arc(hpx, hpy, 6, 0, 2 * Math.PI);
        ctx.fillStyle = bgColor;
        ctx.fill();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(hpx, hpy, 3, 0, 2 * Math.PI);
        ctx.fillStyle = lineColor;
        ctx.fill();

        var tooltipText =
          (hoverPoint.label ? t(hoverPoint.label, hoverPoint.label) + " " : "") +
          "(" +
          formatLabel(hoverPoint.x) +
          ", " +
          formatLabel(hoverY) +
          ")";
        ctx.font = "10px system-ui, -apple-system, sans-serif";
        var textWidth = ctx.measureText(tooltipText).width;
        var padX = 6;
        var bw = textWidth + padX * 2;
        var bh = 18;

        var tx = hpx - bw / 2;
        var ty = hpy - 12 - bh;

        if (ty < 5) ty = hpy + 12;
        if (tx < 5) tx = 5;
        if (tx + bw > width - 5) tx = width - bw - 5;

        ctx.fillStyle = tipColor;
        drawRoundedRect(ctx, tx, ty, bw, bh, 4);
        ctx.fill();

        ctx.fillStyle = tipTextColor;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(tooltipText, tx + padX, ty + bh / 2);
      }
    }
  }

  function getHoverPoint(state, analysis, featurePoints, xMin, xMax, sx) {
    var snapped = null;
    var snapDistance = 14;
    if (Number.isFinite(state.hoverPx)) {
      featurePoints.forEach(function (point) {
        var distance = Math.abs(sx(point.x) - state.hoverPx);
        if (distance <= snapDistance && (!snapped || distance < snapped.distance)) {
          snapped = { point: point, distance: distance };
        }
      });
    }

    if (snapped) {
      return snapped.point;
    }

    var hoverY = NaN;
    try {
      hoverY = evaluateParsed(analysis, state, state.hoverX);
    } catch {
      hoverY = NaN;
    }
    return { x: state.hoverX, y: hoverY, label: "" };
  }

  function drawFeatureMarkers(ctx, featurePoints, sx, sy, color, fill) {
    ctx.save();
    featurePoints.forEach(function (point) {
      var px = sx(point.x);
      var py = sy(point.y);
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, 2 * Math.PI);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.globalAlpha = point.type === "inflection" ? 0.55 : 0.8;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    });
    ctx.restore();
  }

  function getGraphFeatures(points, analysis, state, xMin, xMax, yMin, yMax) {
    var features = [];
    var xRange = xMax - xMin;
    var yRange = yMax - yMin;
    var yEpsilon = Math.max(yRange * 1e-6, 1e-8);
    var jumpLimit = yRange * 0.7;

    function addFeature(type, label, x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < xMin || x > xMax || y < yMin || y > yMax) return;
      for (var i = 0; i < features.length; i += 1) {
        if (
          Math.abs(features[i].x - x) < xRange * 0.002 &&
          Math.abs(features[i].y - y) < yRange * 0.002
        ) {
          if (priorityForFeature(type) < priorityForFeature(features[i].type)) {
            features[i] = { type: type, label: label, x: x, y: y };
          }
          return;
        }
      }
      features.push({ type: type, label: label, x: x, y: y });
    }

    for (var i = 1; i < points.length; i += 1) {
      var prev = points[i - 1];
      var point = points[i];
      if (!prev.finite || !point.finite) continue;
      if (Math.abs(prev.y) <= yEpsilon) {
        addFeature("x-intercept", "x-intercept", prev.x, 0);
      }
      if (prev.y === 0 || point.y === 0 || prev.y * point.y < 0) {
        var root = refineRoot(analysis, state, prev.x, point.x);
        addFeature("x-intercept", "x-intercept", root.x, root.y);
      }
    }

    if (xMin <= 0 && xMax >= 0) {
      try {
        addFeature("y-intercept", "y-intercept", 0, evaluateParsed(analysis, state, 0));
      } catch {}
    }

    for (var j = 1; j < points.length - 1; j += 1) {
      var a = points[j - 1];
      var b = points[j];
      var c = points[j + 1];
      if (!a.finite || !b.finite || !c.finite) continue;
      if (Math.abs(b.y - a.y) > jumpLimit || Math.abs(c.y - b.y) > jumpLimit) {
        continue;
      }
      if (b.y <= a.y && b.y <= c.y && (b.y < a.y || b.y < c.y)) {
        addFeature("minimum", "min", b.x, b.y);
      } else if (b.y >= a.y && b.y >= c.y && (b.y > a.y || b.y > c.y)) {
        addFeature("maximum", "max", b.x, b.y);
      }
    }

    var previousCurve = null;
    for (var k = 1; k < points.length - 1; k += 1) {
      var left = points[k - 1];
      var mid = points[k];
      var right = points[k + 1];
      if (!left.finite || !mid.finite || !right.finite) {
        previousCurve = null;
        continue;
      }
      if (Math.abs(mid.y - left.y) > jumpLimit || Math.abs(right.y - mid.y) > jumpLimit) {
        previousCurve = null;
        continue;
      }
      var curve = right.y - 2 * mid.y + left.y;
      if (Math.abs(curve) < yRange * 1e-5) continue;
      if (previousCurve !== null && curve * previousCurve.value < 0) {
        var inflectionX = (mid.x + previousCurve.x) / 2;
        try {
          addFeature(
            "inflection",
            "inflection",
            inflectionX,
            evaluateParsed(analysis, state, inflectionX),
          );
        } catch {}
      }
      previousCurve = { value: curve, x: mid.x };
    }

    return features
      .sort(function (a, b) {
        return priorityForFeature(a.type) - priorityForFeature(b.type);
      })
      .slice(0, 48);
  }

  function priorityForFeature(type) {
    switch (type) {
      case "x-intercept":
        return 1;
      case "y-intercept":
        return 2;
      case "minimum":
      case "maximum":
        return 3;
      case "inflection":
        return 4;
      default:
        return 5;
    }
  }

  function refineRoot(analysis, state, leftX, rightX) {
    var leftY = evaluateParsed(analysis, state, leftX);
    var rightY = evaluateParsed(analysis, state, rightX);

    if (!Number.isFinite(leftY)) return { x: rightX, y: rightY };
    if (!Number.isFinite(rightY)) return { x: leftX, y: leftY };
    if (Math.abs(leftY) < 1e-12) return { x: leftX, y: 0 };
    if (Math.abs(rightY) < 1e-12) return { x: rightX, y: 0 };

    var lowX = leftX;
    var highX = rightX;
    var lowY = leftY;
    var highY = rightY;

    for (var i = 0; i < 32 && lowY * highY <= 0; i += 1) {
      var midX = (lowX + highX) / 2;
      var midY = evaluateParsed(analysis, state, midX);
      if (!Number.isFinite(midY)) break;
      if (Math.abs(midY) < 1e-10) return { x: midX, y: 0 };
      if (lowY * midY <= 0) {
        highX = midX;
        highY = midY;
      } else {
        lowX = midX;
        lowY = midY;
      }
    }

    var x = (lowX + highX) / 2;
    return { x: x, y: 0 };
  }

  function niceTickStep(span, targetCount) {
    if (!Number.isFinite(span) || span <= 0) return 1;
    var rough = span / Math.max(targetCount, 2);
    var pow = Math.pow(10, Math.floor(Math.log10(rough)));
    if (!Number.isFinite(pow) || pow === 0) return 1;
    var norm = rough / pow;
    var niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
    return niceNorm * pow;
  }

  function roundTick(value, step) {
    if (!Number.isFinite(value)) return value;
    var decimals = Math.max(0, -Math.floor(Math.log10(Math.abs(step))) + 1);
    return parseFloat(value.toFixed(Math.min(decimals + 2, 12)));
  }

  function buildAxisTicks(min, max, targetCount) {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return [];
    var step = niceTickStep(max - min, targetCount);
    if (step <= 0) return [];

    var ticks = [];
    var start = roundTick(Math.ceil(min / step - 1e-10) * step, step);
    var value = start;
    var guard = 0;

    while (value <= max + step * 0.01 && guard < 500) {
      if (value >= min - step * 0.01) ticks.push(value);
      value = roundTick(value + step, step);
      guard += 1;
    }

    return ticks;
  }

  function drawGrid(ctx, width, height, xMin, xMax, yMin, yMax, sx, sy, gridColor, axisColor) {
    var xTicks = buildAxisTicks(xMin, xMax, 5);
    var yTicks = buildAxisTicks(yMin, yMax, 5);

    ctx.beginPath();
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;

    xTicks.forEach(function (x) {
      if (Math.abs(x) < 1e-12) return;
      var px = sx(x);
      if (px < 0 || px > width) return;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    });

    yTicks.forEach(function (y) {
      if (Math.abs(y) < 1e-12) return;
      var py = sy(y);
      if (py < 0 || py > height) return;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    });

    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 1.25;

    if (xMin < 0 && xMax > 0) {
      var x0 = sx(0);
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0, height);
    }

    if (yMin < 0 && yMax > 0) {
      var y0 = sy(0);
      ctx.moveTo(0, y0);
      ctx.lineTo(width, y0);
    }

    ctx.stroke();
  }

  function formatLabel(value) {
    if (Math.abs(value) < 1e-10) return "0";
    var abs = Math.abs(value);
    if (abs >= 1e4 || abs < 1e-2) {
      return value.toExponential(2).replace(/\.?0+e/, "e");
    }
    return parseFloat(value.toFixed(4)).toString();
  }

  function drawLabels(ctx, width, height, xMin, xMax, yMin, yMax, sx, sy, textColor) {
    var xTicks = buildAxisTicks(xMin, xMax, 5);
    var yTicks = buildAxisTicks(yMin, yMax, 5);

    ctx.fillStyle = textColor;
    ctx.font = "10px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";

    var xLabelY = height - 12;
    xTicks.forEach(function (xVal) {
      var px = sx(xVal);
      if (px < 8 || px > width - 8) return;

      ctx.textAlign = px < width * 0.1 ? "left" : px > width * 0.9 ? "right" : "center";
      ctx.fillText(formatLabel(xVal), px, xLabelY);
    });

    var yLabelX = 8;
    if (xMin < 0 && xMax > 0) {
      var xZeroPx = sx(0);
      if (xZeroPx >= 24 && xZeroPx <= width - 48) yLabelX = xZeroPx + 5;
    }

    yTicks.forEach(function (yVal) {
      var py = sy(yVal);
      if (py < 10 || py > height - 10) return;

      if (Math.abs(yVal) < 1e-10 && yLabelX <= 12) return;

      ctx.textAlign = "left";
      ctx.fillText(formatLabel(yVal), yLabelX, py);
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawCenteredText(ctx, width, height, text, color) {
    ctx.fillStyle = color;
    ctx.font = "13px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, height / 2);
  }

  function cssVar(style, name, fallback) {
    return style.getPropertyValue(name).trim() || fallback;
  }

  function applyGraphZoomFromCenter(state, factor) {
    if (
      !graphEngine ||
      state.yMin === undefined ||
      state.yMax === undefined
    ) {
      return;
    }

    var xMin = state.xMin !== undefined ? state.xMin : -10;
    var xMax = state.xMax !== undefined ? state.xMax : 10;
    var xCenter = (xMin + xMax) / 2;
    var yCenter = (state.yMin + state.yMax) / 2;
    var xZoom = graphEngine.zoomBounds(
      { min: xMin, max: xMax },
      factor,
      xCenter,
    );
    var yZoom = graphEngine.zoomBounds(
      { min: state.yMin, max: state.yMax },
      factor,
      yCenter,
    );
    if (!xZoom || !yZoom) return;

    var xSpan = xZoom.max - xZoom.min;
    var ySpan = yZoom.max - yZoom.min;
    if (xSpan < 1e-6 || ySpan < 1e-6 || xSpan > 1e8 || ySpan > 1e8) return;

    state.xMin = xZoom.min;
    state.xMax = xZoom.max;
    state.yMin = yZoom.min;
    state.yMax = yZoom.max;
    state.yNeedsAutoFit = false;
  }

  function initRoot(root) {
    if (!root || states.has(root)) return;
    var state = getState(root);

    if (!root.hasAttribute("tabindex")) {
      root.setAttribute("tabindex", "-1");
    }
    root.addEventListener(
      "pointerdown",
      function (event) {
        if (event.button !== 0) return;
        if (event.target.closest("input, button, a")) return;
        root.focus({ preventScroll: true });
      },
      { capture: true },
    );

    var canvas = root.querySelector("[data-calc-canvas]");
    var graph = root.querySelector("[data-calc-graph]");
    var expressionInput = root.querySelector("[data-calc-expression]");
    if (expressionInput) {
      expressionInput.addEventListener("input", function () {
        state.expr = expressionInput.value.slice(0, 220);
        state.justEvaluated = false;
        updateRoot(root);
      });
      expressionInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === "=") {
          event.preventDefault();
          commitEquals(root);
        } else if (event.key === "Escape") {
          event.preventDefault();
          handleAction(root, "clear");
        }
      });
    }
    if (canvas) {
      canvas.addEventListener("pointerdown", function (event) {
        if (!state.lastGraphAnalysis || event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        state.pointer = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          dragging: false,
          xMin: state.xMin,
          xMax: state.xMax,
          yMin: state.yMin,
          yMax: state.yMax,
        };
      });

      canvas.addEventListener("pointermove", function (event) {
        if (!state.lastGraphAnalysis) return;

        if (state.pointer && state.pointer.id === event.pointerId) {
          var dragDx = event.clientX - state.pointer.startX;
          var dragDy = event.clientY - state.pointer.startY;
          if (
            !state.pointer.dragging &&
            (Math.abs(dragDx) > 3 || Math.abs(dragDy) > 3)
          ) {
            state.pointer.dragging = true;
            state.yNeedsAutoFit = false;
            canvas.classList.add("calc-graph-canvas--dragging");
          }

          if (state.pointer.dragging) {
            var dragRect = canvas.getBoundingClientRect();
            var dragWidth = canvas.clientWidth || dragRect.width;
            var dragHeight = canvas.clientHeight || dragRect.height;
            if (dragWidth <= 0 || dragHeight <= 0) return;

            var panned = graphEngine.panBounds(
              {
                xMin: state.pointer.xMin,
                xMax: state.pointer.xMax,
                yMin: state.pointer.yMin,
                yMax: state.pointer.yMax,
              },
              dragDx / dragWidth,
              dragDy / dragHeight,
            );
            if (!panned) return;
            state.xMin = panned.xMin;
            state.xMax = panned.xMax;
            state.yMin = panned.yMin;
            state.yMax = panned.yMax;
            state.hoverX = null;
            state.hoverPx = null;
            drawGraph(root, state, state.lastGraphAnalysis);
            return;
          }
        }

        if (state.pointer && state.pointer.dragging) return;

        var rect = canvas.getBoundingClientRect();
        var mx = event.clientX - rect.left;
        var width = canvas.clientWidth || rect.width;
        if (width <= 0) return;
        var xMin = state.xMin !== undefined ? state.xMin : -10;
        var xMax = state.xMax !== undefined ? state.xMax : 10;
        state.hoverX = xMin + (mx / width) * (xMax - xMin);
        state.hoverPx = mx;
        drawGraph(root, state, state.lastGraphAnalysis);
      });

      function endPointerDrag(event) {
        if (!state.pointer || state.pointer.id !== event.pointerId) return;
        if (canvas.hasPointerCapture(event.pointerId)) {
          canvas.releasePointerCapture(event.pointerId);
        }
        canvas.classList.remove("calc-graph-canvas--dragging");
        state.pointer = null;
      }

      canvas.addEventListener("pointerup", endPointerDrag);
      canvas.addEventListener("pointercancel", endPointerDrag);

      canvas.addEventListener("mouseleave", function () {
        if (state.pointer && state.pointer.dragging) return;
        if (state.hoverX !== null) {
          state.hoverX = null;
          state.hoverPx = null;
          if (state.lastGraphAnalysis) {
            drawGraph(root, state, state.lastGraphAnalysis);
          }
        }
      });
      canvas.addEventListener("wheel", function (event) {
        if (!state.lastGraphAnalysis) return;
        event.preventDefault();
        if (!ensureGraphYBounds(root, state, state.lastGraphAnalysis)) return;

        var factor = event.deltaY < 0 ? 1 / GRAPH_ZOOM_STEP : GRAPH_ZOOM_STEP;
        applyGraphZoomFromCenter(state, factor);

        var size = readCanvasSize(canvas);
        var rect = canvas.getBoundingClientRect();
        var mx = event.clientX - rect.left;
        if (size.width > 0) {
          state.hoverX = state.xMin + (mx / size.width) * (state.xMax - state.xMin);
          state.hoverPx = mx;
        }
        drawGraph(root, state, state.lastGraphAnalysis);
      }, { passive: false });

      var graphArea = root.querySelector(".calc-graph-area");
      if (graphArea && typeof ResizeObserver !== "undefined") {
        var resizeTimer = null;
        var resizeObserver = new ResizeObserver(function () {
          if (!state.lastGraphAnalysis || !graph || graph.hidden) return;
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(function () {
            resizeTimer = null;
            if (!state.lastGraphAnalysis || !graph || graph.hidden) return;
            drawGraph(root, state, state.lastGraphAnalysis);
          }, 50);
        });
        resizeObserver.observe(graphArea);
      }
    }

    updateRoot(root);
  }

  function initAll() {
    var roots = document.querySelectorAll(ROOT_SELECTOR);
    if (roots.length === 0) return;

    ensureRuntime()
      .then(function () {
        roots.forEach(initRoot);
      })
      .catch(function () {
        roots.forEach(function (root) {
          var resultEl = root.querySelector("[data-calc-result]");
          if (resultEl) {
            resultEl.textContent = t("unavailable", "Calculator unavailable");
            resultEl.classList.add("calc-result--error");
          }
        });
      });
  }

  function handleZoom(root, action) {
    var state = getState(root);
    if (!state.lastGraphAnalysis) return;

    if (action === "reset") {
      state.xMin = -10;
      state.xMax = 10;
      state.yMin = undefined;
      state.yMax = undefined;
      state.yNeedsAutoFit = true;
    } else if (action === "in" || action === "out") {
      if (!ensureGraphYBounds(root, state, state.lastGraphAnalysis)) return;
      applyGraphZoomFromCenter(
        state,
        action === "in" ? 1 / GRAPH_ZOOM_STEP : GRAPH_ZOOM_STEP,
      );
    }

    drawGraph(root, state, state.lastGraphAnalysis);
  }

  document.addEventListener("click", function (event) {
    var zoomBtn = event.target.closest(ROOT_SELECTOR + " [data-calc-zoom]");
    if (zoomBtn) {
      event.preventDefault();
      var root = zoomBtn.closest(ROOT_SELECTOR);
      initRoot(root);
      var action = zoomBtn.getAttribute("data-calc-zoom");
      handleZoom(root, action);
      return;
    }

    var button = event.target.closest(ROOT_SELECTOR + " [data-calc-action]");
    if (!button) return;
    event.preventDefault();

    ensureRuntime().then(function () {
      var root = button.closest(ROOT_SELECTOR);
      initRoot(root);
      handleAction(root, button.getAttribute("data-calc-action"));
    });
  });

  // Safari does not focus clicked buttons, so remember the calculator the user
  // last pressed as well as the focused one.
  var lastInteractedRoot = null;
  document.addEventListener(
    "pointerdown",
    function (event) {
      lastInteractedRoot =
        event.target && event.target.closest ? event.target.closest(ROOT_SELECTOR) : null;
    },
    true,
  );

  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    var target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }

    var active = document.activeElement;
    var root = active && active.closest ? active.closest(ROOT_SELECTOR) : null;
    if (
      !root &&
      lastInteractedRoot &&
      lastInteractedRoot.isConnected &&
      (!active || active === document.body)
    ) {
      root = lastInteractedRoot;
    }
    if (!root) return;

    var keyMap = {
      "0": "digit-0",
      "1": "digit-1",
      "2": "digit-2",
      "3": "digit-3",
      "4": "digit-4",
      "5": "digit-5",
      "6": "digit-6",
      "7": "digit-7",
      "8": "digit-8",
      "9": "digit-9",
      ".": "dot",
      "+": "add",
      "-": "subtract",
      "*": "multiply",
      "/": "divide",
      "%": "percent",
      "^": "power",
      "(": "open-paren",
      ")": "close-paren",
      x: "x",
      X: "x",
      Enter: "equals",
      "=": "equals",
      Escape: "clear",
      Delete: "clear",
      Backspace: "backspace",
    };

    var action = keyMap[event.key];
    if (!action) {
      // Allow typing function names (letters a-z except those already mapped)
      if (/^[a-zA-Z]$/.test(event.key)) {
        event.preventDefault();
        ensureRuntime().then(function () {
          initRoot(root);
          appendToken(root, event.key.toLowerCase());
        });
      }
      return;
    }
    event.preventDefault();
    ensureRuntime().then(function () {
      initRoot(root);
      handleAction(root, action);
    });
  });

  window.addEventListener("resize", function () {
    if (redrawTimer) window.cancelAnimationFrame(redrawTimer);
    redrawTimer = window.requestAnimationFrame(function () {
      redrawTimer = 0;
      document.querySelectorAll(ROOT_SELECTOR).forEach(function (root) {
        var state = states.get(root);
        if (state && state.lastGraphAnalysis) {
          drawGraph(root, state, state.lastGraphAnalysis);
        }
      });
    });
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }

  if (window.MutationObserver) {
    var observer = new MutationObserver(function (records) {
      var addedRoots = new Set();

      records.forEach(function (record) {
        record.addedNodes.forEach(function (node) {
          if (node.nodeType !== 1) return;
          if (node.matches(ROOT_SELECTOR)) addedRoots.add(node);
          node.querySelectorAll(ROOT_SELECTOR).forEach(function (root) {
            addedRoots.add(root);
          });
        });
      });

      if (addedRoots.size === 0) return;
      ensureRuntime()
        .then(function () {
          addedRoots.forEach(initRoot);
        })
        .catch(function () {
          addedRoots.forEach(function (root) {
            var resultEl = root.querySelector("[data-calc-result]");
            if (resultEl) {
              resultEl.textContent = t("unavailable", "Calculator unavailable");
              resultEl.classList.add("calc-result--error");
            }
          });
        });
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
