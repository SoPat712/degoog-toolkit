/**
 * Builds the project website from the guides in docs/, which stay the only
 * copy: node scripts/build-site.mjs [folder], _site by default.
 *
 * docs/README.md is the front page, and its sections and links are the menu.
 * Everything the Markdown can get wrong stops the build: broken links and
 * anchors, missing pictures, pictures without a description, and syntax this
 * small renderer doesn't know.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const HOME = "docs/README.md";
const SITE = "https://projects.joshpatra.me/degoog-toolkit/";
const REPO = "https://github.com/SoPat712/degoog-toolkit";
const NAME = "degoog Toolkit";

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plainText = (html) =>
  html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

/** GitHub's heading anchors, so one link works there and on the website. */
const anchorOf = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

const INLINE = new RegExp(
  [
    "`([^`]+)`",
    "\\[((?:`[^`]*`|[^\\]`])+)\\]\\(([^)\\s]+)\\)",
    "\\*\\*(.+?)\\*\\*",
    "\\*([^*\\s](?:[^*]*[^*\\s])?)\\*",
    "(https?://[^\\s<>()]*[^\\s<>().,;:!?])",
  ].join("|"),
  "g",
);

function inline(text, page) {
  let html = "";
  let end = 0;
  const plain = (part) => {
    if (/`|\*\*|\]\(|!\[|<\/?[a-z]/i.test(part)) page.fail(`unknown Markdown in "${part.trim()}"`);
    html += escapeHtml(part);
  };
  for (const match of text.matchAll(INLINE)) {
    plain(text.slice(end, match.index));
    end = match.index + match[0].length;
    const [, code, label, href, bold, italic, address] = match;
    if (code) html += `<code>${escapeHtml(code)}</code>`;
    else if (label) html += `<a href="${escapeHtml(page.link(href))}">${inline(label, page)}</a>`;
    else if (bold) html += `<strong>${inline(bold, page)}</strong>`;
    else if (italic) html += `<em>${inline(italic, page)}</em>`;
    else html += `<a href="${escapeHtml(address)}">${escapeHtml(address)}</a>`;
  }
  plain(text.slice(end));
  return html;
}

const FENCE = /^```/;
const HEADING = /^(#{1,4}) (.+)$/;
const ITEM = /^([-*]|\d+\.) +/;
const PICTURE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const startsBlock = (line) => FENCE.test(line) || HEADING.test(line) || ITEM.test(line) || /^(\||> ?|!\[)/.test(line);

function table(lines, page) {
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => inline(cell.trim().replaceAll("\\|", "|"), page));
  const [head, rule, ...rows] = lines;
  if (!/^[|\s:-]+$/.test(rule ?? "")) page.fail(`the table "${head}" has no line under its heading`);
  const columns = cells(head);
  const body = rows.map((line) => {
    const row = cells(line);
    if (row.length !== columns.length) page.fail(`a table row has ${row.length} cells instead of ${columns.length}: ${line}`);
    return `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
  });
  const headings = columns.map((cell) => `<th scope="col">${cell}</th>`).join("");
  return `<div class="table"><table><thead><tr>${headings}</tr></thead><tbody>${body.join("\n")}</tbody></table></div>`;
}

function list(lines, page) {
  const ordered = /^\d/.test(lines[0]);
  const items = [];
  for (const line of lines) {
    if (ITEM.test(line)) items.push([line.replace(ITEM, "")]);
    else items.at(-1).push(line.replace(/^ {1,3}/, ""));
  }
  // A list of searches to try is drawn as search boxes.
  const searches = !ordered && items.every(([first]) => /^(?:`|\[`)/.test(first));
  const html = items.map((item) => {
    const blocks = render(item, page).replace(/^<p>([\s\S]*?)<\/p>/, "$1");
    return `<li${searches && /<\/code>[^<]/.test(blocks) ? ' class="explained"' : ""}>${blocks}</li>`;
  });
  const tag = ordered ? "ol" : "ul";
  return `<${tag}${searches ? ' class="searches"' : ""}>${html.join("\n")}</${tag}>`;
}

function render(lines, page) {
  const html = [];
  const take = (keep) => {
    const start = at;
    while (at < lines.length && keep(lines[at], at - start)) at += 1;
    return lines.slice(start, at);
  };
  let at = 0;
  while (at < lines.length) {
    const line = lines[at];
    if (!line.trim()) {
      at += 1;
    } else if (FENCE.test(line)) {
      at += 1;
      const code = take((next) => !FENCE.test(next));
      if (at >= lines.length) page.fail("a code block is never closed");
      at += 1;
      html.push(`<pre tabindex="0"><code>${escapeHtml(code.join("\n"))}</code></pre>`);
    } else if (HEADING.test(line)) {
      const [, marks, text] = line.match(HEADING);
      html.push(page.heading(marks.length, inline(text, page)));
      at += 1;
    } else if (line.startsWith("|")) {
      html.push(table(take((next) => next.startsWith("|")), page));
    } else if (line.startsWith(">")) {
      html.push(`<blockquote>${render(take((next) => next.startsWith(">")).map((next) => next.replace(/^> ?/, "")), page)}</blockquote>`);
    } else if (PICTURE.test(line)) {
      const [, words, file] = line.match(PICTURE);
      html.push(page.picture(words, file));
      at += 1;
    } else if (ITEM.test(line)) {
      const same = /^\d/.test(line) ? /^\d+\. / : /^[-*] /;
      const body = take((next, index) =>
        same.test(next) || /^ {2,}\S/.test(next) ||
        (index > 0 && !next.trim() && /^ {2,}\S/.test(lines[at + 1] ?? "")) ||
        (index > 0 && !!next.trim() && !startsBlock(next) && !!lines[at - 1].trim()));
      html.push(list(body, page));
    } else {
      if (/^(?:<|(?:=|-|\*|_){3,}$|\t| {4})/.test(line)) page.fail(`unknown Markdown: "${line}"`);
      const text = take((next, index) => !!next.trim() && (index === 0 || !startsBlock(next)));
      html.push(`<p>${inline(text.join("\n"), page)}</p>`);
    }
  }
  return html.join("\n");
}

/** Width and height, so the page doesn't jump when a picture arrives. */
function pictureSize(file) {
  const data = readFileSync(file);
  if (data.toString("latin1", 1, 4) === "PNG") return [data.readUInt32BE(16), data.readUInt32BE(20)];
  // WebP, with and without see-through parts.
  const webp = data.toString("latin1", 8, 12) === "WEBP" && data.toString("latin1", 12, 16);
  if (webp === "VP8X") return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
  if (webp === "VP8 ") return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  for (let at = 2; data[at] === 0xff; at += 2 + data.readUInt16BE(at + 2)) {
    const isFrame = data[at + 1] >= 0xc0 && data[at + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(data[at + 1]);
    if (isFrame) return [data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)];
  }
  throw new Error(`${file} is not a PNG, WebP or JPEG picture`);
}

/** docs/plugins/words.md is served at plugins/words/, docs/README.md at the top. */
const addressOf = (file) => file.replace(/^docs\//, "").replace(/README\.md$/, "").replace(/\.md$/, "/");

/** One Markdown file: its HTML, headings, pictures and links into other guides. */
export function renderGuide(file, guides = []) {
  const address = addressOf(file);
  const up = "../".repeat(address.split("/").length - 1);
  const page = { file, address, up, headings: [], pictures: new Map(), links: [] };
  page.fail = (message) => {
    throw new Error(`${file}: ${message}`);
  };
  const inRepository = (href) => {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), href)).replace(/\/$/, "");
    if (target.startsWith("..") || !existsSync(path.join(ROOT, target))) page.fail(`${href} doesn't exist`);
    return target;
  };
  page.link = (href) => {
    if (/^https?:\/\//.test(href)) return href;
    const [target, anchor] = href.split("#");
    const linked = target ? inRepository(target) : file;
    const hash = anchor ? `#${anchor}` : "";
    if (linked === file || guides.includes(linked)) {
      page.links.push({ file: linked, anchor, href });
      return linked === file ? hash : `${up}${addressOf(linked)}${hash}` || "./";
    }
    if (/^docs\/.+\.md$/.test(linked) && guides.length) page.fail(`${href} isn't in the menu of ${HOME}`);
    return `${REPO}/${statSync(path.join(ROOT, linked)).isDirectory() ? "tree" : "blob"}/main/${linked}${hash}`;
  };
  page.heading = (level, html) => {
    const text = plainText(html);
    const base = anchorOf(text);
    let anchor = base;
    for (let copy = 1; page.headings.some((heading) => heading.anchor === anchor); copy += 1) anchor = `${base}-${copy}`;
    page.headings.push({ level, text, anchor });
    return level === 1 ? `<h1>${html}</h1>` : `<h${level} id="${escapeHtml(anchor)}">${html}</h${level}>`;
  };
  page.picture = (words, href) => {
    if (!words.trim()) page.fail(`the picture ${href} has no description`);
    const source = inRepository(href);
    const [folder, , name] = source.split("/").slice(-3);
    const target = `pictures/${folder}-${name}`;
    const [width, height] = pictureSize(path.join(ROOT, source));
    page.pictures.set(target, source);
    return `<a class="picture" href="${up}${target}"><img src="${up}${target}" alt="${escapeHtml(words)}" width="${width}" height="${height}" loading="lazy" decoding="async"></a>`;
  };
  page.html = render(readFileSync(path.join(ROOT, file), "utf8").split(/\r?\n/), page);
  if (page.headings.filter((heading) => heading.level === 1).length !== 1) page.fail("a guide needs exactly one # title");
  page.title = page.headings.find((heading) => heading.level === 1).text;
  page.summary = plainText(page.html.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? "").replace(/\s+/g, " ");
  return page;
}

/** The front page's sections, with the guides each one links to. */
function readMenu() {
  const menu = [];
  for (const line of readFileSync(path.join(ROOT, HOME), "utf8").split(/\r?\n/)) {
    const section = line.match(/^## (.+)$/);
    const entry = line.match(/^- \[([^\]`]+)\]\(([^)#]+\.md)\)/);
    if (section) menu.push({ title: section[1], entries: [] });
    else if (entry) menu.at(-1).entries.push({ title: entry[1], file: path.posix.join("docs", entry[2]) });
  }
  return menu;
}

const LOGO = readFileSync(path.join(ROOT, "repo-toolbox.svg"), "utf8");

function shell({ title, summary, address, up, body, menu = "", extra = "" }) {
  // The front page has the name as its title, so its header shows only the logo.
  const logo = LOGO.replace(/<!--.*?-->|\n\s*/gs, " ").replace("#1f1f1f", "currentColor");
  const brand = address ? `<a class="brand" href="${up || "./"}">${logo}${NAME}</a>` : `<span class="brand">${logo}</span>`;
  const heading = address ? `${title} | ${NAME}` : NAME;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(heading)}</title>
<meta name="description" content="${escapeHtml(summary)}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#dbe6e0" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1a322c" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${up}logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}style.css">
${extra}
</head>
<body>
<a class="skip" href="#content">Skip to the text</a>
<header class="top">
${brand}
${menu ? '<button class="menu-button" type="button" popovertarget="menu">Menu</button>' : ""}
<a class="source" href="${REPO}">GitHub</a>
</header>
${body}
<footer class="bottom">
<p>These guides are part of <a href="${REPO}">the toolkit's repository</a>. Something wrong or missing? <a href="${REPO}/issues">Say so there</a>.</p>
<p><a href="https://projects.joshpatra.me/">Other projects</a></p>
</footer>
</body>
</html>
`;
}

function guidePage(page, menu) {
  const order = menu.flatMap((section) => section.entries);
  const next = order[order.findIndex((entry) => entry.file === page.file) + 1];
  const extra = [
    `<link rel="canonical" href="${SITE}${page.address}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${NAME}">`,
    `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.summary)}">`,
    `<meta property="og:url" content="${SITE}${page.address}">`,
  ].join("\n");
  if (page.file === HOME) {
    // The first screen is a board with searches on it; the menu follows as plain sections.
    const split = page.html.indexOf("<h2");
    const body = `<main id="content">
<div class="board"><div class="hero">
${page.html.slice(0, split)}
</div></div>
<div class="sections">
${page.html.slice(split).split(/(?=<h2)/).map((section) => `<section>${section}</section>`).join("\n")}
</div>
</main>`;
    return shell({ ...page, body, extra });
  }
  const sections = menu.map((section) => `<h2>${escapeHtml(section.title)}</h2>
<ul>
${section.entries.map((entry) => `<li><a href="${page.up}${addressOf(entry.file)}"${entry.file === page.file ? ' aria-current="page"' : ""}>${escapeHtml(entry.title)}</a></li>`).join("\n")}
</ul>`);
  const jumps = page.headings.filter((heading) => heading.level === 2);
  // Short pages, and those whose introduction already links to their parts, need no list of them.
  const listed = /href="#/.test(page.html.slice(0, page.html.indexOf("<h2")));
  const jump = jumps.length < 4 || listed ? "" : `<nav class="jump" aria-label="On this page"><ul>
${jumps.map((heading) => `<li><a href="#${escapeHtml(heading.anchor)}">${escapeHtml(heading.text)}</a></li>`).join("\n")}
</ul></nav>
`;
  const body = `<div class="layout">
<nav class="menu" id="menu" aria-label="Guides" popover>
${sections.join("\n")}
</nav>
<main id="content" class="guide">
${page.html.replace("<h2", () => `${jump}<h2`)}
${next ? `<p class="next">Next: <a href="${page.up}${addressOf(next.file)}">${escapeHtml(next.title)}</a></p>` : ""}
</main>
</div>`;
  return shell({ ...page, body, extra, menu: true });
}

/** GitHub Pages serves this file for every address it can't find, so its links are whole. */
function missingPage() {
  const base = new URL(SITE).pathname;
  return shell({
    title: "Page not found",
    summary: "This page doesn't exist.",
    address: "404",
    up: base,
    extra: '<meta name="robots" content="noindex">',
    body: `<main id="content">
<div class="board"><div class="hero">
<h1>This page doesn't exist</h1>
<p>The address may have a typo, or the page has moved. One of these may be what you were looking for:</p>
<ul class="places">
<li><a href="${base}">All guides</a></li>
<li><a href="${base}plugins/">All plugins</a></li>
<li><a href="${base}problems/">Problems and answers</a></li>
</ul>
</div></div>
</main>`,
  });
}

export function buildSite(output) {
  const menu = readMenu();
  const guides = [HOME, ...menu.flatMap((section) => section.entries.map((entry) => entry.file))];
  const pages = guides.map((file) => renderGuide(file, guides));
  for (const page of pages) {
    for (const link of page.links) {
      const target = pages.find((other) => other.file === link.file);
      if (link.anchor && !target.headings.some((heading) => heading.anchor === link.anchor)) {
        page.fail(`${link.href} points to a heading that doesn't exist`);
      }
    }
  }
  const write = (name, text) => {
    mkdirSync(path.dirname(path.join(output, name)), { recursive: true });
    writeFileSync(path.join(output, name), text);
  };
  for (const page of pages) {
    write(`${page.address}index.html`, guidePage(page, menu));
    for (const [target, source] of page.pictures) {
      mkdirSync(path.join(output, "pictures"), { recursive: true });
      copyFileSync(path.join(ROOT, source), path.join(output, target));
    }
  }
  write("404.html", missingPage());
  write("style.css", readFileSync(path.join(ROOT, "scripts/build-site.css")));
  // The tab's icon. The logo is dark, so it needs a light version for dark mode.
  write("logo.svg", LOGO.replace(
    /<svg[^>]*>/,
    "$&\n  <style>path { fill: #17332b } @media (prefers-color-scheme: dark) { path { fill: #e3eeea } }</style>",
  ));
  return pages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = path.resolve(process.argv[2] ?? "_site");
  const pages = buildSite(output);
  console.log(`Built ${pages.length} pages in ${output}`);
}
