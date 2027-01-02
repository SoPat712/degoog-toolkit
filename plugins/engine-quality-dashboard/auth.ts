const COOKIE = "settings-token";

export function sessionHeaders(request) {
  const token = request.headers.get("x-settings-token") || "";
  const cookie = (request.headers.get("cookie") || "").split(";")
    .map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`)) || "";
  if (token.length > 512 || cookie.length > 1024) return null;
  if (!token && !cookie.slice(COOKIE.length + 1)) return null;
  return { Accept: "application/json", ...(token ? { "x-settings-token": token } : {}), ...(cookie ? { Cookie: cookie } : {}) };
}

export function basePath(value = process.env.DEGOOG_BASE_URL || "") {
  const raw = String(value).trim().replace(/\/+$/, "");
  const path = /^https?:\/\//i.test(raw) ? new URL(raw).pathname.replace(/\/+$/, "") : raw;
  if (!path || path === "/") return "";
  if (!path.startsWith("/") || path.includes("//") || /[?#\\\u0000-\u0020]/.test(path) || path.split("/").some(part => part === "." || part === "..")) throw new Error("Invalid base path");
  return path;
}

// The next degoog puts the sub-path in the addresses it gives; 1.3.0 and older leave it out.
export function withBasePath(address) {
  const base = basePath();
  return address.startsWith(`${base}/api/plugin/`) ? address : `${base}${address}`;
}

export async function authorize(request, { fetcher = fetch, port = process.env.DEGOOG_PORT, prefix = process.env.DEGOOG_BASE_URL, allowWithoutPassword = false } = {}) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return 403;
  const headers = sessionHeaders(request);
  if (!headers && !allowWithoutPassword) return 401;
  const n = Number(port || 4444);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return 503;
  try {
    // Never forward an admin session to a request-controlled host or redirect.
    const response = await fetcher(`http://127.0.0.1:${n}${basePath(prefix)}/api/settings/auth`, {
      headers: headers || { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(3000),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return 503;
    const result = await response.json();
    if (result?.required === true && result.valid === true) return 200;
    // Core answers required: false only when the instance has no settings password
    // and no login plugin (DEGOOG_DANGEROUSLY_NO_PASSWORD), so its whole admin area
    // is already open. A public instance without a password still answers required: true.
    return allowWithoutPassword && result?.required === false && result.valid === true ? 200 : 401;
  } catch { return 503; }
}

export function jsonResponse(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store", Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", ...extra,
  } });
}
