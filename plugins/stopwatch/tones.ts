import { readdir, readFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

// What both versions of the card share: the tones in the sounds folder, where whoever runs degoog can add their own.

const TYPES = { ".m4a": "audio/mp4", ".aac": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg", ".mp3": "audio/mpeg" };
const typeOf = (file) => TYPES[extname(file).toLowerCase()];
const nameOf = (file) => basename(file, extname(file));

let folder = "";
let files = [];

export async function loadTones(dir) {
  folder = join(dir, "sounds");
  files = (await readdir(folder).catch(() => [])).filter(typeOf).sort((a, b) => a.localeCompare(b));
}

export const listTones = (addressOf) => files.map((file) => ({ id: file, label: nameOf(file), url: addressOf(file) }));

/** The tone for somebody who never picked one. Without any the timer beeps. */
export const usualTone = () => files.find((file) => nameOf(file).toLowerCase() === "strum") ?? files[0] ?? "beep";

export const sendToneList = (addressOf) => new Response(JSON.stringify(listTones(addressOf)), {
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

export async function sendTone(request) {
  const file = basename(new URL(request.url).searchParams.get("f") ?? "");
  const sound = files.includes(file) && await readFile(join(folder, file)).catch(() => null);
  if (!sound) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(sound, { headers: { "Content-Type": typeOf(file), "Cache-Control": "public, max-age=86400" } });
}
