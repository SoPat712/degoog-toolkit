import { tenths } from "./figures.client.js";
import { randomBytes } from "./transfer.client.js";

const PROTOCOL = "net.measurementlab.ndt.v7";
const READ_EVERY_MS = 200;
const PUMP_EVERY_MS = 10;
const UPLOAD_MS = 10000;
const MOST_MS = 14000;
const FIRST_MESSAGE_BYTES = 1 << 13;
const MOST_MESSAGE_BYTES = 1 << 24;

/**
 * One direction of M-Lab's ndt7 test (github.com/m-lab/ndt-server/blob/main/spec/ndt7-protocol.md): a WebSocket that the
 * server ends after about ten seconds. The result is the average over the whole transfer, as M-Lab reports it.
 */
export function runMlabTest({ downloadUrl, uploadUrl }, isUpload, signal, onSpeed, onLatency) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(isUpload ? uploadUrl : downloadUrl, PROTOCOL);
    socket.binaryType = "arraybuffer";
    let start = 0, bytes = 0, serverMbps = 0, pumping;

    const passed = () => (start ? performance.now() - start : 0);
    const measured = () => {
      const moved = isUpload ? bytes - socket.bufferedAmount : bytes;
      return passed() > 0 ? (Math.max(0, moved) * 8) / passed() / 1000 : 0;
    };
    const speed = () => serverMbps || measured();

    const reading = setInterval(() => { if (start) onSpeed({ mbps: speed(), ms: passed() }); }, READ_EVERY_MS);
    const longest = setTimeout(() => finish(), MOST_MS);
    const cancel = () => finish(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });

    function finish(error) {
      clearInterval(reading);
      clearInterval(pumping);
      clearTimeout(longest);
      signal.removeEventListener("abort", cancel);
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      const mbps = speed(), average = measured(), measuredSeconds = passed() / 1000;
      socket.close();
      if (error) return reject(error);
      if (!(mbps > 0)) return reject(new Error("M-Lab ended the test before any data moved."));
      resolve({
        mbps: tenths(mbps),
        report: {
          source: `M-Lab ndt7, bytes ${isUpload ? "the server received" : "received"} over the whole test`,
          finalMbps: tenths(mbps),
          finalCumulativeMbps: tenths(average),
          transferredBytes: bytes,
          measuredSeconds,
        },
      });
    }

    function pumpData() {
      // A browser may compress WebSocket messages, so the payload is random.
      let payload = randomBytes(FIRST_MESSAGE_BYTES);
      const pump = () => {
        if (passed() >= UPLOAD_MS) return finish();
        while (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 7 * payload.length) {
          socket.send(payload);
          bytes += payload.length;
          if (payload.length < MOST_MESSAGE_BYTES && payload.length < bytes / 16) payload = randomBytes(payload.length * 2);
        }
      };
      pumping = setInterval(pump, PUMP_EVERY_MS);
      pump();
    }

    socket.onopen = () => {
      start = performance.now();
      if (isUpload) pumpData();
    };
    socket.onmessage = ({ data }) => {
      if (typeof data !== "string") {
        bytes += data.byteLength;
        return;
      }
      if (!isUpload) bytes += data.length;
      let told;
      try { told = JSON.parse(data); } catch { return; }
      const { MinRTT } = told?.TCPInfo ?? {}, { NumBytes, ElapsedTime } = told?.AppInfo ?? {};
      if (MinRTT > 0) onLatency(MinRTT / 1000);
      if (isUpload && NumBytes > 0 && ElapsedTime > 0) serverMbps = (NumBytes * 8) / ElapsedTime;
    };
    socket.onerror = () => finish(new Error("The M-Lab server connection failed."));
    socket.onclose = () => finish();
  });
}
