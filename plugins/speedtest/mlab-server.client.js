import { limitedBy } from "./limited.client.js";

const LOCATE_URL = "https://locate.measurementlab.net/v2/nearest/ndt/ndt7?client_name=degoog-speedtest";
const TIMEOUT_MS = 5000;

/** M-Lab's nearest server, with its short-lived addresses. */
export async function locateMlab(signal) {
  const limit = limitedBy(signal, TIMEOUT_MS);
  try {
    const response = await fetch(LOCATE_URL, { cache: "no-store", signal: limit.signal });
    if (!response.ok) throw new Error(`M-Lab locate answered ${response.status}.`);
    const { results = [] } = await response.json();
    for (const { urls, location, machine = "" } of results) {
      const downloadUrl = urls?.["wss:///ndt/v7/download"], uploadUrl = urls?.["wss:///ndt/v7/upload"];
      if (!downloadUrl || !uploadUrl) continue;
      const place = [location?.city, location?.country].filter(Boolean).join(", ");
      // The server's root answers 200 without an access token.
      return { downloadUrl, uploadUrl, place, machine, pingUrl: `https://${new URL(downloadUrl).host}/`, isOpaque: true };
    }
    throw new Error("M-Lab has no server available.");
  } catch (error) {
    signal.throwIfAborted();
    throw limit.signal.aborted ? new Error("M-Lab locate timed out.") : error;
  } finally {
    limit.clear();
  }
}
