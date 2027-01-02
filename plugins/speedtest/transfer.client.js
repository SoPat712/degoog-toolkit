import { fresh } from "./latency.client.js";
import { createMeter, LONGEST_MS } from "./meter.client.js";

const READ_EVERY_MS = 200;
const STREAM_DELAY_MS = 300;
const DOWNLOAD = { warmupMs: 1500, streams: 6 };
const UPLOAD = { warmupMs: 3000, streams: 3 };
const DOWNLOAD_CHUNK_MB = 100;
// Several LibreSpeed hosts (Clouvider) refuse uploads of 8 MB or more with a 413 and no CORS headers.
const UPLOAD_BYTES = 4 * 1024 * 1024;
const SMALL_UPLOAD_BYTES = 256 * 1024;
const WAKE_TIMEOUT_MS = 4000;
// A server that is down, or has had enough, answers at once.
const AFTER_FAILURE_MS = 500;

const payloads = new Map();

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  // The browser hands out 64 KB at a time.
  for (let at = 0; at < length; at += 65536) crypto.getRandomValues(bytes.subarray(at, at + 65536));
  return bytes;
}

function payloadOf(size) {
  if (!payloads.has(size)) payloads.set(size, new Blob([randomBytes(size)], { type: "application/octet-stream" }));
  return payloads.get(size);
}

/** Ends when the request does, and says whether it went well. */
function request(method, url, signal, prepare, body) {
  return new Promise((done) => {
    const xhr = new XMLHttpRequest();
    const stop = () => xhr.abort();
    signal.addEventListener("abort", stop, { once: true });
    xhr.onloadend = () => {
      signal.removeEventListener("abort", stop);
      done(xhr.status >= 200 && xhr.status < 300);
    };
    xhr.open(method, url);
    prepare(xhr, done);
    xhr.send(body);
  });
}

function countBytes(target, add) {
  let before = 0;
  target.onprogress = ({ loaded }) => {
    add(loaded - before);
    before = loaded;
  };
}

/** Keeps several requests going and reads the speed until it holds steady. `send` answers whether it went well. */
function measure({ warmupMs, streams }, signal, send, onSpeed) {
  return new Promise((resolve, reject) => {
    const over = new AbortController();
    const start = performance.now(), deadline = start + warmupMs + LONGEST_MS;
    const meter = createMeter(start, warmupMs);

    const finish = () => {
      over.abort();
      resolve(meter.result(performance.now()));
    };
    const read = () => {
      const now = performance.now(), speed = meter.read(now);
      if (speed) onSpeed(speed);
      if (speed?.ms && meter.isDone(now)) finish();
    };
    const keepSending = async () => {
      while (!over.signal.aborted && performance.now() < deadline) {
        if (!await send(over.signal, meter.add)) await new Promise((again) => setTimeout(again, AFTER_FAILURE_MS));
      }
    };

    const reading = setInterval(read, READ_EVERY_MS);
    const timers = Array.from({ length: streams }, (_, at) => setTimeout(keepSending, 1 + at * STREAM_DELAY_MS));
    timers.push(setTimeout(finish, warmupMs + LONGEST_MS + 1600));
    over.signal.addEventListener("abort", () => {
      clearInterval(reading);
      timers.forEach(clearTimeout);
    });
    signal.addEventListener("abort", () => {
      over.abort();
      reject(signal.reason);
    }, { signal: over.signal });
  });
}

export function measureDownload({ downloadUrl }, signal, onSpeed) {
  const send = (over, add) => request("GET", fresh(downloadUrl, { cors: "true", ckSize: DOWNLOAD_CHUNK_MB }), over, (xhr) => {
    xhr.responseType = "arraybuffer";
    countBytes(xhr, add);
  });
  return measure(DOWNLOAD, signal, send, onSpeed);
}

/** Safari on iPhones and iPads doesn't say how an upload gets on, so there it goes in small pieces that count when done. */
function uploadPlan() {
  const { userAgent, platform, maxTouchPoints } = navigator;
  const isMobile = /Android|iPhone|iPad|iPod|Windows Phone/i.test(userAgent);
  const isApple = /iPad|iPhone|iPod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  const isSmall = isApple && /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(userAgent);
  const streams = isMobile ? 2 : UPLOAD.streams;
  if (isSmall) return { isSmall, streams, size: SMALL_UPLOAD_BYTES, name: "iOS Safari small-chunk fallback", source: " (Safari small-chunk fallback)" };
  if (isMobile) return { streams, size: UPLOAD_BYTES, name: "Mobile upload mode", source: " (mobile upload mode)" };
  return { streams, size: UPLOAD_BYTES, name: "Standard upload mode" };
}

export async function measureUpload({ uploadUrl, isPlainUpload }, signal, onSpeed, log) {
  const upload = (over, prepare, body) => request("POST", fresh(uploadUrl, { cors: "true" }), over, (xhr, done) => {
    if (!isPlainUpload) xhr.setRequestHeader("Content-Encoding", "identity");
    prepare(xhr, done);
  }, body);
  await upload(signal, (xhr) => { xhr.timeout = WAKE_TIMEOUT_MS; });
  signal.throwIfAborted();

  const { isSmall, streams, size, name, source = "" } = uploadPlan();
  const payload = payloadOf(size);
  log(`Upload strategy: ${name} (${streams} streams, ${size / 1024} KB payloads).`);

  const send = async (over, add) => {
    if (isSmall) {
      await upload(over, () => {}, payload);
      if (!over.aborted) add(size);
      // Some servers take an upload and then answer something the browser won't show, which looks like a failure.
      return true;
    }
    // The next one starts when this one is sent: the answer takes a while and says nothing.
    return upload(over, (xhr, done) => {
      countBytes(xhr.upload, add);
      xhr.upload.onload = () => done(true);
      xhr.upload.onerror = () => done(false);
    }, payload);
  };
  const { mbps, report } = await measure({ ...UPLOAD, streams }, signal, send, onSpeed);
  return { mbps, report: { ...report, source: report.source + source } };
}
