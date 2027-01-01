// Decides which strips a search wants. The browser fills them, so they never hold back results.

let searchTypes = null;
let typesCache = { at: 0, types: null };
const settings = { images: "auto", videos: "auto" };
export const MODES = ["auto", "always", "never"];
export const MODE_LABELS = ["When the search asks for them", "On every web search", "Never"];
const TYPES_TTL_MS = 60_000;
const BANG_RX = /(?:^|\s)![^\s!]/;
const URLISH_RX = /:\/\/|^www\.\S|^\S+\.(?:com|net|org|io|dev|app|gov|edu)(?:\/\S*)?$/i;

// Images: words that ask to see something.
const IMAGE_RX =
  /\b(?:pictures?|pics?|photos?|photographs?|images?|imgs?|wallpapers?|logos?|drawings?|diagrams?|memes?|clip ?art|icons|infographics?|illustrations?|sketch(?:es)?|screenshots?|posters?|fan ?art|tattoos?|hairstyles?)\b|\bwhat (?:does|do|did) .+ look like\b/i;

// Tool, file and technical senses of those words ("photo editor", "docker
// image", "png to jpg", "image recognition", "profile picture").
const IMAGE_BLOCK_RX = new RegExp(
  `\\b(?:${[
    "editors?", "editing", "edit", "converters?", "convert", "compress(?:or)?", "resize(?:r)?",
    "crop", "upscal(?:e|er)", "makers?", "generators?", "creator", "remover", "downloader",
    "viewer", "api", "sdk", "docker", "container", "kubernetes", "disk", "iso", "vm",
    "base64", "html", "css", "javascript", "typescript", "php", "sql", "latex", "markdown",
    "alt text", "src", "processing", "recognition", "classification", "segmentation",
    "detection", "dataset", "metadata", "exif", "resolution", "file size", "format",
    "tablet", "software", "app", "apps", "tools?", "printer", "paper", "booth", "frames?",
    "id", "passport", "profile", "picture in picture", "license", "licensing", "copyright",
    "storage", "backup", "recovery", "removal", "near me", "shops?", "stores?", "salons?",
    "prices?", "cost",
    // Photo apps, sayings, and compounds that name something else
    "(?:google|apple|icloud|amazon|microsoft|windows) (?:photos?|images?)", "\\d+ hour photo", "one hour photo",
    "\\d+ (?:pics?|pictures?) \\d+ words?", "(?:mirror|self|body|spitting) images?", "image comics",
    "(?:big(?:ger)?|motion|moving) pictures?", "picture (?:perfect|day)", "poster (?:child|boards?)",
    "memes? (?:coins?|stocks?)", "wallpaper engine", "tattoo artists?", "poster beds?", "logo quiz",
    "(?:paramount|sony|universal|columbia) pictures", "picture of dorian gray", "drawing (?:pins?|rooms?|straws|boards?)",
    "(?:prize|lottery|powerball|mega millions|raffle) drawings?",
  ].join("|")})\\b|\\b(?:png|jpe?g|gif|svg|webp|heic|image|photo|pdf)s?\\s+(?:to|into)\\s+\\w`,
  "i",
);

// Videos: tutorials, previews, music videos and other watch intents.
const VIDEO_RX = new RegExp(
  `^how to \\S|\\b(?:${[
    "tutorials?", "trailers?", "teasers?", "music videos?", "official video", "lyrics? video",
    "highlights", "walkthroughs?", "gameplay", "playthrough", "unboxing", "explained",
    "vlogs?", "asmr", "live ?stream", "speedruns?", "teardown", "full episodes?",
    "documentar(?:y|ies)", "workouts?", "diy", "videos?", "reviews?",
  ].join("|")})\\b`,
  "i",
);

// "video card", "video editor", "mp4 to mp3", "code review", "how to spell".
const VIDEO_BLOCK_RX = new RegExp(
  [
    `\\bvideos?\\s+(?:${[
      "cards?", "games?", "gaming", "editors?", "editing", "edit", "converters?", "convert",
      "compress(?:or)?", "downloader", "download", "calls?", "calling", "chat", "conferenc(?:e|ing)",
      "codecs?", "formats?", "resolution", "players?", "drivers?", "memory", "ram", "output",
      "input", "ports?", "cables?", "recorder", "recording", "encod(?:er|ing)", "streaming",
      "surveillance", "doorbell", "cameras?", "production", "marketing", "agency", "jobs?",
      "size", "length", "file", "stores?", "rentals?", "assistant", "village",
    ].join("|")})\\b`,
    `\\b(?:video|mp4|mov|avi|mkv|webm|gif)s?\\s+(?:to|into)\\s+\\w`,
    `\\b(?:${[
      "literature", "peer", "code", "performance", "judicial", "annual", "systematic",
      "employee", "self", "case", "mid-year", "book", "restaurant", "hotel", "product",
      "customer", "google", "yelp", "tripadvisor", "trustpilot", "glassdoor", "business", "national", "law",
      "in", "under",
    ].join("|")})\\s+reviews?\\b`,
    // Streaming services, vehicles, hair and clothes rather than something to watch
    `\\b(?:amazon|prime|apple|facebook)\\s+(?:prime\\s+)?videos?\\b`,
    `\\b(?:travel|horse|utility|cargo|dump|boat|car|camper|enclosed|flatbed|gooseneck|livestock|equipment|tractor|semi)\\s+trailers?\\b`,
    `\\btrailers?\\s+(?:parks?|hitch(?:es)?|for (?:sale|rent)|rentals?|tires?|brakes?|lights?|plugs?|wiring|parts|dealers?|homes?|jockeys?)\\b`,
    `\\b(?:hair|blondes?|brown|caramel|red|balayage)\\s+highlights\\b|\\bhighlights\\s+(?:hair|magazine)\\b`,
    `\\bworkouts?\\s+(?:clothes|clothing|leggings|shoes|shorts|pants|shirts?|bench|gear|anytime|playlists?|music|songs|timers?|apps?|tracker|logs?)\\b`,
    `\\bbrain teasers?\\b`,
    `\\breviews?\\s+(?:${[
      "questions?", "process", "templates?", "forms?", "policy", "guidelines?", "board",
      "sheet", "centers?", "articles?", "papers?", "sites?", "scores?", "of systems",
    ].join("|")})\\b`,
    `^how to (?:say|spell|pronounce|cancel|unsubscribe|contact|call|email|get to|delete my|deactivate)\\b`,
  ].join("|"),
  "i",
);

export function cleanQuery(query) {
  const text = String(query || "").replace(/\s+/g, " ").trim();
  if (text.length < 2 || text.length > 120 || text.split(" ").length > 12) return "";
  if (BANG_RX.test(text) || URLISH_RX.test(text) || !/\p{L}/u.test(text)) return "";
  return text;
}

// What the query itself asks for, before the per-strip settings apply. A lone
// keyword ("videos", "reviews") names no subject, so it needs a second word.
export function mediaIntent(query) {
  const text = cleanQuery(query);
  if (!text || !text.includes(" ")) return { images: false, videos: false };
  const videos = VIDEO_RX.test(text) && !VIDEO_BLOCK_RX.test(text);
  // Questions and instructions ("how to change profile picture") want
  // answers, not a picture row; "what does … look like" is the exception.
  const question = /^(?:how|why|can|could|should|is|are|do|does|did|when|where|which|who)\b/i.test(text);
  const images = IMAGE_RX.test(text) && !IMAGE_BLOCK_RX.test(text) &&
    (!question || /\blook like\b/i.test(text));
  return { images, videos };
}

export function wantedStrips(query, modes = settings) {
  if (!cleanQuery(query)) return { images: false, videos: false };
  const intent = mediaIntent(query);
  const pick = (kind) => modes[kind] === "always" || (modes[kind] === "auto" && intent[kind]);
  return { images: pick("images"), videos: pick("videos") };
}

// Installed search types, so a strip never asks for a tab with no engines.
async function installedTypes() {
  if (!searchTypes) return null;
  if (typesCache.types && Date.now() - typesCache.at < TYPES_TTL_MS) return typesCache.types;
  try {
    const types = await searchTypes();
    typesCache = { at: Date.now(), types: Array.isArray(types) ? types : null };
  } catch {
    typesCache = { at: Date.now(), types: null };
  }
  return typesCache.types;
}

// The strips to show, each with an extra search on the instance's own engines.
export async function findStrips(query) {
  const wanted = wantedStrips(query);
  const installed = await installedTypes();
  return {
    query: cleanQuery(query),
    kinds: ["images", "videos"].filter((kind) => wanted[kind] && (!installed || installed.includes(kind))),
  };
}

export const allUrl = (kind, query) => `search?${new URLSearchParams({ q: query, type: kind })}`;
export const asksForMedia = (query) => Object.values(wantedStrips(query)).some(Boolean);

export function configure(values = {}) {
  settings.images = MODES.includes(values.imagesMode) ? values.imagesMode : "auto";
  settings.videos = MODES.includes(values.videosMode) ? values.videosMode : "auto";
}

export function load(ctx) {
  if (typeof ctx?.searchTypes === "function") searchTypes = () => ctx.searchTypes();
  typesCache = { at: 0, types: null };
}
