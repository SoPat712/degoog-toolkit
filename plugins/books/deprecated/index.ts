import { load, configure, asksForBook, findBook } from "../find-book.ts";

export { parseBookQuery } from "../find-book.ts";

let template = '<article class="books-card" data-theme-panel-title="{{ t:plugin-books.name }}" data-compact-label="{{ t:plugin-books.compactMore }}" aria-label="{{ t:plugin-books.information }}">{{CONTENT}}</article>';
const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function renderBook(book) {
  const { title, subtitle, source, cover, authors, rating, dates, description, subjects, moods, warnings, links, shops } = book;
  const say = (word) => `{{ t:plugin-books.${word} }}`;
  const facts = book.facts.map(({ before = "", word, after = "" }) => `${escapeHtml(before)}${word ? say(word) : ""}${after}`);
  const chips = (list) => `<div class="books-card__chips">${list.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>`;
  const section = (word, content) => `<section class="books-card__section"><h3>${say(word)}</h3>${content}</section>`;
  const ratingMarkup = rating
    ? `<p class="books-card__rating"><span aria-hidden="true">★</span> ${rating.stars} / 5${rating.count ? ` <span>(${rating.count} {{ t:plugin-books.ratings }})</span>` : ""}</p>`
    : "";
  const coverMarkup = cover
    ? `<img class="books-card__cover" src="${escapeHtml(cover)}" alt="{{ t:plugin-books.cover }} ${escapeHtml(title)}" loading="lazy">`
    : '<div class="books-card__cover books-card__cover--empty" aria-hidden="true">📚</div>';
  const authorMarkup = authors.length
    ? `<p class="books-card__authors">{{ t:plugin-books.by }} ${authors.map(escapeHtml).join(", ")}</p>`
    : "";
  return `
    <div class="books-card__short" data-compact-only hidden>
      ${coverMarkup}
      <div>
        <h2>${escapeHtml(title)}</h2>
        ${authorMarkup}
        ${ratingMarkup}
        ${facts.length ? `<p>${facts.slice(0, 2).join(" · ")}</p>` : ""}
      </div>
    </div>
    <div class="books-card__layout" data-compact-more>
      <div class="books-card__media">${coverMarkup}</div>
      <div class="books-card__content">
        <p class="books-card__eyebrow">${source}</p>
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="books-card__subtitle">${escapeHtml(subtitle)}</p>` : ""}
        ${authorMarkup}
        ${ratingMarkup}
        <div class="books-card__meta">${facts.map((fact) => `<span>${fact}</span>`).join("")}</div>
        ${dates.length ? section("editions", `<p>${dates.map(escapeHtml).join(" · ")}</p>`) : ""}
        ${description ? `<details class="books-card__synopsis"><summary>{{ t:plugin-books.synopsis }}</summary><p>${escapeHtml(description)}</p></details>` : ""}
        ${subjects.length ? section("subjects", chips(subjects)) : ""}
        ${moods.length ? section("moods", chips(moods)) : ""}
        ${warnings.length ? `<details class="books-card__synopsis"><summary>{{ t:plugin-books.contentWarnings }}</summary>${chips(warnings)}</details>` : ""}
        <nav class="books-card__links" aria-label="{{ t:plugin-books.links }}">
          ${links.map(({ word, url }, at) => `<a${at ? "" : ' class="books-card__primary"'} href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${say(word)}</a>`).join("\n          ")}
        </nav>
        <nav class="books-card__discovery" aria-label="{{ t:plugin-books.findOn }}">
          <span>{{ t:plugin-books.findOn }}</span>
          ${shops.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`).join("\n          ")}
        </nav>
      </div>
    </div>`;
}

function renderAuthorBooks({ author, url, books }) {
  const slides = books.map(({ title, url: href, cover, year }) => `<a class="books-card__slide" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
      ${cover ? `<img class="books-card__cover" src="${escapeHtml(cover)}" alt="" loading="lazy">` : '<span class="books-card__cover books-card__cover--empty" aria-hidden="true">📚</span>'}
      <span class="books-card__slide-title">${escapeHtml(title)}</span>
      ${year ? `<span class="books-card__slide-meta">${year}</span>` : ""}
    </a>`).join("");
  const covers = books.slice(0, 4).filter(({ cover }) => cover).map(({ title, url: href, cover }) =>
    `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}"><img class="books-card__cover" src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" loading="lazy"></a>`).join("");
  return `<p class="books-card__eyebrow">{{ t:plugin-books.author }}</p>
    <h2>${escapeHtml(author)}</h2>
    <p class="books-card__authors">{{ t:plugin-books.booksByAuthor }}</p>
    ${covers ? `<div class="books-card__short-covers" data-compact-only hidden>${covers}</div>` : ""}
    <div class="books-card__carousel"${covers ? " data-compact-more" : ""} tabindex="0" role="region" aria-label="{{ t:plugin-books.booksByAuthor }}">${slides}</div>
    <nav class="books-card__links"${covers ? " data-compact-more" : ""}><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">{{ t:plugin-books.viewAll }}</a></nav>`;
}

export const slot = {
  id: "books",
  name: "Books / ISBN",
  description: "Shows book details, ratings, synopses, author collections, and library links.",
  isClientExposed: false,
  position: "knowledge-panel",
  slotPositions: ["knowledge-panel", "full-width-above-results"],
  waitForResults: true,
  settingsSchema: [{
    key: "hardcoverToken", label: "Hardcover API token", type: "password", secret: true,
    description: "Optional. Add your token from Hardcover account settings → Hardcover API. Books uses Hardcover first and falls back to Open Library. The token stays on the server. Only read:catalog:search is needed; read:catalog also includes it. Paste the complete hc_pat_ token.",
  }],

  configure,

  async init(ctx) {
    if (ctx?.template) template = ctx.template;
    await load(ctx);
  },

  trigger: asksForBook,

  async execute(query, context) {
    const found = await findBook(query, context);
    if (!found) return { title: "Books / ISBN", html: "" };
    const cardTemplate = found.author ? template.replace("books.compactMore", "books.compactAuthor") : template;
    const content = found.author ? renderAuthorBooks(found.author) : renderBook(found.book);
    return { title: "Books / ISBN", html: cardTemplate.replace("{{CONTENT}}", content +
      (found.note ? `<p class="books-card__note">{{ t:plugin-books.${found.note} }}</p>` : "")) };
  },
};

export const slotPlugin = slot;
export default slot;
