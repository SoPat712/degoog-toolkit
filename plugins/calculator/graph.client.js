// The graph: picks a view that shows the curve, draws it, and lets people zoom, drag and point at it.
const ZOOM_STEP = 1.15;
const FIRST_VIEW = { xMin: -10, xMax: 10 };
const FEWEST_SAMPLES = 320;
const MOST_MARKS = 48;
const SNAP_PX = 14;
const FONT = "system-ui, -apple-system, sans-serif";
const RANK = { "x-intercept": 1, "y-intercept": 2, min: 3, max: 3, inflection: 4 };

const isVisible = (y) => Number.isFinite(y) && Math.abs(y) < 1e6;

function sample({ valueAt }, { xMin, xMax }, count) {
  const last = Math.max(count, FEWEST_SAMPLES) - 1;
  return Array.from({ length: last + 1 }, (_, i) => {
    const x = xMin + (i / last) * (xMax - xMin);
    const y = valueAt(x);
    return { x, y, isVisible: isVisible(y) };
  });
}

const lowestOf = (points) => points.reduce((best, point) => (point.y < best.y ? point : best));
const highestOf = (points) => points.reduce((best, point) => (point.y > best.y ? point : best));

/** For a curve that shoots up or down: the part around its turning point. */
function aroundTurningPoint(points) {
  const [lowest, highest] = [lowestOf(points), highestOf(points)];
  const isValley = points[0].y > lowest.y && points.at(-1).y > lowest.y;
  const rise = highest.y - lowest.y;
  if (rise <= 0) return null;
  const near = points.filter(({ y }) => (isValley ? y <= lowest.y + rise * 0.32 : y >= highest.y - rise * 0.32));
  const width = near.at(-1).x - near[0].x;
  if (near.length < 2 || width <= 0) return null;
  const margin = Math.max(width * 0.14, 0.5);
  return { xMin: near[0].x - margin, xMax: near.at(-1).x + margin };
}

/** The y range without the outermost values. */
function yRangeOf(points) {
  const sorted = points.map(({ y }) => y).sort((a, b) => a - b);
  let [low, high] = [0.08, 0.92].map((share) => sorted[Math.floor(sorted.length * share)]);
  if (low === high) [low, high] = [low - 1, high + 1];
  const margin = (high - low) * 0.1 || 1;
  return { yMin: low - margin, yMax: high + margin };
}

function fittingView(curves, { width, height }) {
  const points = sample(curves[0], FIRST_VIEW, Math.max(width, 400)).filter((point) => point.isVisible);
  if (points.length < 2) return null;
  const isSteep = (highestOf(points).y - lowestOf(points).y || 1) / (FIRST_VIEW.xMax - FIRST_VIEW.xMin) > 12;
  const { xMin, xMax } = (isSteep && aroundTurningPoint(points)) || FIRST_VIEW;
  const shown = curves.flatMap((curve) => sample(curve, { xMin, xMax }, width)).filter((point) => point.isVisible);
  if (shown.length < 2) return null;
  const { yMin, yMax } = yRangeOf(shown);
  // A wide canvas gets more height, never more width.
  const reach = Math.max(yMax - yMin, ((xMax - xMin) * height) / width) / 2;
  const middle = (yMin + yMax) / 2;
  return { xMin, xMax, yMin: middle - reach, yMax: middle + reach };
}

function rootBetween({ valueAt }, left, right) {
  if (Math.abs(left.y) < 1e-12) return { x: left.x, y: 0 };
  if (Math.abs(right.y) < 1e-12) return { x: right.x, y: 0 };
  let [low, high, lowY, highY] = [left.x, right.x, left.y, right.y];
  for (let i = 0; i < 32 && lowY * highY <= 0; i++) {
    const x = (low + high) / 2;
    const y = valueAt(x);
    if (!Number.isFinite(y)) break;
    if (Math.abs(y) < 1e-10) return { x, y: 0 };
    if (lowY * y <= 0) [high, highY] = [x, y];
    else [low, lowY] = [x, y];
  }
  return { x: (low + high) / 2, y: 0 };
}

/** Where the curve crosses the axes, turns and changes its bend. */
function marksOf(curve, points, { xMin, xMax, yMin, yMax }) {
  const marks = [];
  const [width, height] = [xMax - xMin, yMax - yMin];
  const isJump = (a, b) => Math.abs(b.y - a.y) > height * 0.7;

  const add = (label, x, y) => {
    if (!Number.isFinite(y) || x < xMin || x > xMax || y < yMin || y > yMax) return;
    const there = marks.findIndex((mark) => Math.abs(mark.x - x) < width * 0.002 && Math.abs(mark.y - y) < height * 0.002);
    if (there < 0) marks.push({ label, x, y });
    else if (RANK[label] < RANK[marks[there].label]) marks[there] = { label, x, y };
  };

  points.slice(1).forEach((point, i) => {
    const before = points[i];
    if (!before.isVisible || !point.isVisible) return;
    if (Math.abs(before.y) <= Math.max(height * 1e-6, 1e-8)) add("x-intercept", before.x, 0);
    if (before.y * point.y <= 0) {
      const { x, y } = rootBetween(curve, before, point);
      add("x-intercept", x, y);
    }
  });

  if (xMin <= 0 && xMax >= 0) add("y-intercept", 0, curve.valueAt(0));

  const threes = points.slice(1, -1).map((point, i) => [points[i], point, points[i + 2]]);
  const isSmooth = ([a, b, c]) => a.isVisible && b.isVisible && c.isVisible && !isJump(a, b) && !isJump(b, c);
  threes.filter(isSmooth).forEach(([a, b, c]) => {
    if (a.y === b.y && b.y === c.y) return;
    if (b.y <= a.y && b.y <= c.y) add("min", b.x, b.y);
    else if (b.y >= a.y && b.y >= c.y) add("max", b.x, b.y);
  });

  let lastBend = null;
  threes.forEach((three) => {
    if (!isSmooth(three)) {
      lastBend = null;
      return;
    }
    const [a, b, c] = three;
    const bend = c.y - 2 * b.y + a.y;
    if (Math.abs(bend) < height * 1e-5) return;
    if (lastBend && bend * lastBend.bend < 0) {
      const x = (b.x + lastBend.x) / 2;
      add("inflection", x, curve.valueAt(x));
    }
    lastBend = { bend, x: b.x };
  });

  return marks.sort((a, b) => RANK[a.label] - RANK[b.label]).slice(0, MOST_MARKS);
}

function ticksBetween(min, max) {
  const rough = (max - min) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * [1, 2, 5, 10].find((nice) => rough / power <= nice || nice === 10);
  const round = (value) => Number(value.toFixed(Math.min(Math.max(0, 1 - Math.floor(Math.log10(step))) + 2, 12)));
  const ticks = [];
  for (let tick = round(Math.ceil(min / step - 1e-10) * step); tick <= max + step * 0.01 && ticks.length < 500; tick = round(tick + step)) ticks.push(tick);
  return ticks;
}

function shortNumber(value) {
  const size = Math.abs(value);
  if (size < 1e-10) return "0";
  return size >= 1e4 || size < 1e-2 ? value.toExponential(2).replace(/\.?0+e/, "e") : String(Number(value.toFixed(4)));
}

function paletteOf(canvas) {
  const style = getComputedStyle(canvas);
  const color = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
  const accent = color("--primary", "#1a73e8");
  return {
    accent,
    grid: color("--border-light", "rgba(60,64,67,0.18)"),
    muted: color("--text-secondary", "#5f6368"),
    surface: color("--calc-graph-bg", "#f8fafd"),
    tip: color("--text-primary", "#202124"),
    tipText: color("--bg", "#ffffff"),
    curves: [
      color("--calc-graph-1", accent),
      color("--calc-graph-2", "#d93025"),
      color("--calc-graph-3", "#188038"),
      color("--calc-graph-4", "#9334e6"),
    ],
  };
}

function drawAxes(pen, { width, height }, view, { toX, toY }, palette) {
  const line = (x1, y1, x2, y2) => {
    pen.moveTo(x1, y1);
    pen.lineTo(x2, y2);
  };
  const xTicks = ticksBetween(view.xMin, view.xMax).map((value) => ({ value, at: toX(value) }));
  const yTicks = ticksBetween(view.yMin, view.yMax).map((value) => ({ value, at: toY(value) }));
  const isAxis = ({ value }) => Math.abs(value) < 1e-12;

  pen.beginPath();
  pen.strokeStyle = palette.grid;
  pen.lineWidth = 1;
  for (const tick of xTicks) if (!isAxis(tick) && tick.at >= 0 && tick.at <= width) line(tick.at, 0, tick.at, height);
  for (const tick of yTicks) if (!isAxis(tick) && tick.at >= 0 && tick.at <= height) line(0, tick.at, width, tick.at);
  pen.stroke();

  const hasYAxis = view.xMin < 0 && view.xMax > 0;
  pen.beginPath();
  pen.strokeStyle = palette.muted;
  pen.lineWidth = 1.25;
  if (hasYAxis) line(toX(0), 0, toX(0), height);
  if (view.yMin < 0 && view.yMax > 0) line(0, toY(0), width, toY(0));
  pen.stroke();

  pen.fillStyle = palette.muted;
  pen.font = `10px ${FONT}`;
  pen.textBaseline = "middle";
  for (const { value, at } of xTicks) {
    if (at < 8 || at > width - 8) continue;
    pen.textAlign = at < width * 0.1 ? "left" : at > width * 0.9 ? "right" : "center";
    pen.fillText(shortNumber(value), at, height - 12);
  }
  const besideAxis = hasYAxis && toX(0) >= 24 && toX(0) <= width - 48;
  const left = besideAxis ? toX(0) + 5 : 8;
  pen.textAlign = "left";
  for (const { value, at } of yTicks) {
    if (at < 10 || at > height - 10 || (Math.abs(value) < 1e-10 && left <= 12)) continue;
    pen.fillText(shortNumber(value), left, at);
  }
}

function drawCurve(pen, points, { yMin, yMax }, { toX, toY }, color, lineWidth) {
  pen.beginPath();
  pen.strokeStyle = color;
  pen.lineWidth = lineWidth;
  let before = null;
  for (const point of points) {
    // A leap over most of the view is a gap in the curve, not a steep part of it.
    const isConnected = before?.isVisible && Math.abs(point.y - before.y) <= (yMax - yMin) * 0.7;
    if (point.isVisible) pen[isConnected ? "lineTo" : "moveTo"](toX(point.x), toY(point.y));
    before = point;
  }
  pen.stroke();
}

function dot(pen, x, y, radius, { fill, stroke, lineWidth }) {
  pen.beginPath();
  pen.arc(x, y, radius, 0, 2 * Math.PI);
  pen.fillStyle = fill;
  pen.fill();
  if (!stroke) return;
  pen.strokeStyle = stroke;
  pen.lineWidth = lineWidth;
  pen.stroke();
}

function drawPointer(pen, { width, height }, x, y, text, palette) {
  pen.save();
  pen.beginPath();
  pen.strokeStyle = palette.muted;
  pen.globalAlpha = 0.35;
  pen.lineWidth = 1;
  pen.setLineDash([4, 4]);
  pen.moveTo(0, y);
  pen.lineTo(width, y);
  pen.moveTo(x, 0);
  pen.lineTo(x, height);
  pen.stroke();
  pen.restore();

  dot(pen, x, y, 6, { fill: palette.surface, stroke: palette.accent, lineWidth: 1.5 });
  dot(pen, x, y, 3, { fill: palette.accent });

  pen.font = `10px ${FONT}`;
  const tip = { width: pen.measureText(text).width + 12, height: 18 };
  const top = y - 12 - tip.height < 5 ? y + 12 : y - 12 - tip.height;
  let left = Math.max(x - tip.width / 2, 5);
  if (left + tip.width > width - 5) left = width - tip.width - 5;
  pen.fillStyle = palette.tip;
  pen.beginPath();
  pen.roundRect(left, top, tip.width, tip.height, 4);
  pen.fill();
  pen.fillStyle = palette.tipText;
  pen.textAlign = "left";
  pen.textBaseline = "middle";
  pen.fillText(text, left + 6, top + tip.height / 2);
}

/** `say` gives the words for the marks and for a formula without values. */
export function createGraph(canvas, say) {
  const stopped = new AbortController();
  let curves = [];
  let formula = null;
  let view = null;
  let pointer = null;
  let drag = null;
  let redraw = 0;

  const sizeOf = () => {
    const { width, height } = canvas.getBoundingClientRect();
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  };

  const draw = () => {
    if (!curves.length) return;
    const size = sizeOf();
    const { width, height } = size;
    const sharpness = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * sharpness);
    canvas.height = Math.floor(height * sharpness);
    const pen = canvas.getContext("2d");
    const palette = paletteOf(canvas);
    pen.setTransform(sharpness, 0, 0, sharpness, 0, 0);
    pen.fillStyle = palette.surface;
    pen.fillRect(0, 0, width, height);

    view ??= fittingView(curves, size);
    const drawn = view ? curves.map((curve) => sample(curve, view, width)) : [];
    if (!drawn.some((points) => points.filter((point) => point.isVisible).length >= 2)) {
      pen.fillStyle = palette.muted;
      pen.font = `13px ${FONT}`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(say("noFiniteValues"), width / 2, height / 2);
      return;
    }

    const { xMin, xMax, yMin, yMax } = view;
    const place = {
      toX: (x) => ((x - xMin) / (xMax - xMin)) * width,
      toY: (y) => height - ((y - yMin) / (yMax - yMin)) * height,
    };
    drawAxes(pen, size, view, place, palette);
    drawn.forEach((points, i) => drawCurve(pen, points, view, place, palette.curves[i], i ? 1.9 : 2.2));

    const marks = marksOf(curves[0], drawn[0], view);
    pen.save();
    for (const { label, x, y } of marks) {
      dot(pen, place.toX(x), place.toY(y), 3.5, { fill: palette.surface });
      pen.globalAlpha = label === "inflection" ? 0.55 : 0.8;
      pen.strokeStyle = palette.accent;
      pen.lineWidth = 1.25;
      pen.stroke();
    }
    pen.restore();

    if (!pointer || pointer.x < xMin || pointer.x > xMax) return;
    const distance = ({ x }) => Math.abs(place.toX(x) - pointer.px);
    const [nearest] = marks.filter((mark) => distance(mark) <= SNAP_PX).sort((a, b) => distance(a) - distance(b));
    const { label, x, y } = nearest ?? { x: pointer.x, y: curves[0].valueAt(pointer.x) };
    if (!(y >= yMin && y <= yMax)) return;
    drawPointer(pen, size, place.toX(x), place.toY(y), `${label ? `${say(label)} ` : ""}(${shortNumber(x)}, ${shortNumber(y)})`, palette);
  };

  const pointAt = ({ clientX }) => {
    const { left, width } = canvas.getBoundingClientRect();
    const px = clientX - left;
    const { xMin, xMax } = view ?? FIRST_VIEW;
    pointer = { px, x: xMin + (px / width) * (xMax - xMin) };
  };

  const zoom = (factor) => {
    view ??= fittingView(curves, sizeOf());
    if (!view) return false;
    const around = (min, max) => {
      const middle = (min + max) / 2;
      return [middle + (min - middle) * factor, middle + (max - middle) * factor];
    };
    const [xMin, xMax] = around(view.xMin, view.xMax);
    const [yMin, yMax] = around(view.yMin, view.yMax);
    const spans = [xMax - xMin, yMax - yMin];
    if (spans.every((span) => span >= 1e-6 && span <= 1e8)) view = { xMin, xMax, yMin, yMax };
    return true;
  };

  const on = (type, run, options) => canvas.addEventListener(type, run, { signal: stopped.signal, ...options });

  on("pointerdown", (event) => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, view, isMoving: false };
  });
  on("pointermove", (event) => {
    const [dx, dy] = drag ? [event.clientX - drag.x, event.clientY - drag.y] : [0, 0];
    const isDragging = drag?.id === event.pointerId && (drag.isMoving || Math.max(Math.abs(dx), Math.abs(dy)) > 3);
    if (!isDragging) {
      if (drag?.isMoving) return;
      pointAt(event);
      draw();
      return;
    }
    drag.isMoving = true;
    canvas.classList.add("calc-graph-canvas--dragging");
    if (!drag.view) return;
    const { xMin, xMax, yMin, yMax } = drag.view;
    const right = (dx / canvas.clientWidth) * (xMax - xMin);
    const down = (dy / canvas.clientHeight) * (yMax - yMin);
    view = { xMin: xMin - right, xMax: xMax - right, yMin: yMin + down, yMax: yMax + down };
    pointer = null;
    draw();
  });
  const letGo = ({ pointerId }) => {
    if (drag?.id !== pointerId) return;
    canvas.classList.remove("calc-graph-canvas--dragging");
    drag = null;
  };
  on("pointerup", letGo);
  on("pointercancel", letGo);
  on("mouseleave", () => {
    if (drag?.isMoving || !pointer) return;
    pointer = null;
    draw();
  });
  on("wheel", (event) => {
    event.preventDefault();
    if (!zoom(event.deltaY < 0 ? 1 / ZOOM_STEP : ZOOM_STEP)) return;
    pointAt(event);
    draw();
  }, { passive: false });

  const drawSoon = () => {
    cancelAnimationFrame(redraw);
    redraw = requestAnimationFrame(draw);
  };
  const resized = new ResizeObserver(drawSoon);
  resized.observe(canvas);
  // Another screen can mean another sharpness without another size.
  window.addEventListener("resize", drawSoon, { signal: stopped.signal });

  return {
    /** An empty list while the calculator shows a result. A new formula gets a new view. */
    show(next, text) {
      curves = next;
      if (curves.length && text !== formula) {
        [view, pointer, formula] = [null, null, text];
      }
      draw();
    },
    zoomIn: () => zoom(1 / ZOOM_STEP) && draw(),
    zoomOut: () => zoom(ZOOM_STEP) && draw(),
    reset() {
      view = null;
      draw();
    },
    stop() {
      stopped.abort();
      resized.disconnect();
      cancelAnimationFrame(redraw);
    },
  };
}
