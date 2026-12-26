import assert from "node:assert/strict";
import test from "node:test";
import { parseBookQuery, slot } from "./index.js";

test("booking requests, compounds and how-to questions are not title searches", async () => {
  for (const query of [
    "book train tickets", "book a cheap flight", "book uber", "book now", "book doctor appointment",
    "book flights to paris", "book the hotel", "book a table for two", "book club", "book cover maker",
    "book report", "book of mormon", "address book", "my address book", "phone book", "guest book",
    "face book", "year book", "graphic novel", "light novel", "novel coronavirus", "how to write a book",
    "write a book", "publish my book", "book a flight", "book hotel", "I need a book", "recommend a book",
  ]) {
    assert.equal(parseBookQuery(query), null, query);
    assert.equal(slot.trigger(query), false, query);
    let calls = 0;
    const rendered = await slot.execute(query, { results: [], fetch: () => { calls++; throw new Error("must not fetch"); } });
    assert.equal(rendered.html, "", query);
    assert.equal(calls, 0, query);
  }
});

test("explicit titles, ISBNs and authors still parse", () => {
  for (const [query, kind, term] of [
    ["9780140328721", "isbn", "9780140328721"],
    ["book Dune", "title", "Dune"],
    ["book the hobbit", "title", "the hobbit"],
    ["The Hobbit book", "title", "The Hobbit"],
    ["the jungle book", "title", "the jungle"],
    ["the girl on the train book", "title", "the girl on the train"],
    ["a court of thorns and roses book", "title", "a court of thorns and roses"],
    ["book: a court of thorns and roses", "title", "a court of thorns and roses"],
    ["novel: dune", "title", "dune"],
    ["books by roald dahl", "author", "roald dahl"],
  ]) assert.deepEqual(parseBookQuery(query), { kind, term }, query);
});

test("a telephone number is not an ISBN", () => {
  assert.equal(parseBookQuery("555 555 5555"), null);
  assert.deepEqual(parseBookQuery("isbn 555 555 5555"), { kind: "isbn", term: "5555555555" });
  assert.deepEqual(parseBookQuery("0-14-032872-6"), { kind: "isbn", term: "0140328726" });
});

test("only a book the search names is shown", async () => {
  const work = (title, author, extra = {}) => ({ key: "/works/OL1W", title, author_name: [author], ...extra });
  const shown = async (query, docs, results = []) => {
    const { html } = await slot.execute(query, {
      results,
      fetch: async (url) => String(url).includes("/search.json") ? Response.json({ docs }) : Response.json({}),
    });
    return docs.find((doc) => html.includes(doc.title.split(":")[0]))?.title ?? null;
  };
  const green = [work("Anne of Green Gables", "Lucy Maud Montgomery")];
  const potter = [work("Harry Potter and the Half-Blood Prince", "J. K. Rowling")];
  assert.equal(await shown("green book", green), null);
  assert.equal(await shown("hulu green book", green), null);
  assert.equal(await shown("prince harry book", potter), null);
  assert.equal(await shown("colleen hoover book", [work("Colleen Hoover Ebook Boxed Set", "Colleen Hoover")]), null);

  assert.equal(await shown("harry potter book", potter), potter[0].title);
  assert.equal(await shown("handmaids tale book", [work("The Handmaid’s Tale", "Margaret Atwood")]), "The Handmaid’s Tale");
  assert.equal(await shown("dune frank herbert book", [work("Dune", "Frank Herbert")]), "Dune");
  assert.equal(await shown("sapiens book", [work("Sapiens: A Brief History", "Yuval Noah Harari")]), "Sapiens: A Brief History");

  // Part of a title is enough when the results name the book.
  const gatsby = [work("The Great Gatsby", "F. Scott Fitzgerald")];
  assert.equal(await shown("gatsby book", gatsby), null);
  assert.equal(await shown("gatsby book", gatsby, [{ title: "The Great Gatsby - Wikipedia", url: "https://example.com/" }]), "The Great Gatsby");

  // "the jungle book" is Kipling's title before it is a book called "The Jungle".
  const jungle = [work("The Jungle", "Upton Sinclair"), work("The Jungle Book", "Rudyard Kipling")];
  const { html } = await slot.execute("the jungle book", { results: [], fetch: async () => Response.json({ docs: jungle }) });
  assert.match(html, /Rudyard Kipling/);
  assert.doesNotMatch(html, /Upton Sinclair/);
});

test("a translated work is found and shown under its edition's title", async () => {
  const docs = [{ key: "/works/OL2W", title: "Le petit prince", author_name: ["Antoine de Saint-Exupéry"],
    editions: { docs: [{ title: "El Principito / The Little Prince" }] } }];
  const { html } = await slot.execute("the little prince book", { results: [], fetch: async () => Response.json({ docs }) });
  assert.match(html, /The Little Prince/);
  assert.doesNotMatch(html, /Le petit prince|El Principito/);
});
