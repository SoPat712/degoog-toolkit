const Out = ({ href, children, ...rest }) => <a href={href} target="_blank" rel="noopener noreferrer" {...rest}>{children}</a>;

const Cover = ({ url, alt = "" }) => (url
  ? <img class="books-card__cover" src={url} alt={alt} loading="lazy" />
  : <div class="books-card__cover books-card__cover--empty" aria-hidden="true">📚</div>);

const Chips = ({ items }) => <div class="books-card__chips">{items.map((item) => <span>{item}</span>)}</div>;

const Section = ({ title, children }) => (
  <section class="books-card__section">
    <h3>{title}</h3>
    {children}
  </section>
);

const Fold = ({ title, children }) => (
  <details class="books-card__synopsis">
    <summary>{title}</summary>
    {children}
  </details>
);

export function Book({ book, say }) {
  const { title, subtitle, source, rating, dates, description, subjects, moods, warnings, links, shops } = book;
  const facts = book.facts.map(({ before = "", word, after = "" }) => `${before}${word ? say(word) : ""}${after}`);
  const cover = <Cover url={book.cover} alt={`${say("cover")} ${title}`} />;
  const authors = book.authors.length > 0 && <p class="books-card__authors">{`${say("by")} ${book.authors.join(", ")}`}</p>;
  const stars = rating && (
    <p class="books-card__rating">
      <span aria-hidden="true">★</span>{` ${rating.stars} / 5`}{rating.count > 0 && <> <span>{`(${rating.count} ${say("ratings")})`}</span></>}
    </p>
  );
  return (
    <>
      <div class="books-card__short" data-compact-only hidden>
        {cover}
        <div>
          <h2>{title}</h2>
          {authors}
          {stars}
          {facts.length > 0 && <p>{facts.slice(0, 2).join(" · ")}</p>}
        </div>
      </div>
      <div class="books-card__layout" data-compact-more>
        <div class="books-card__media">{cover}</div>
        <div class="books-card__content">
          <p class="books-card__eyebrow">{source}</p>
          <h2>{title}</h2>
          {subtitle && <p class="books-card__subtitle">{subtitle}</p>}
          {authors}
          {stars}
          <div class="books-card__meta">{facts.map((fact) => <span>{fact}</span>)}</div>
          {dates.length > 0 && <Section title={say("editions")}><p>{dates.join(" · ")}</p></Section>}
          {description && <Fold title={say("synopsis")}><p>{description}</p></Fold>}
          {subjects.length > 0 && <Section title={say("subjects")}><Chips items={subjects} /></Section>}
          {moods.length > 0 && <Section title={say("moods")}><Chips items={moods} /></Section>}
          {warnings.length > 0 && <Fold title={say("contentWarnings")}><Chips items={warnings} /></Fold>}
          <nav class="books-card__links" aria-label={say("links")}>
            {links.map(({ word, url }, at) => <Out href={url} class={at ? null : "books-card__primary"}>{say(word)}</Out>)}
          </nav>
          <nav class="books-card__discovery" aria-label={say("findOn")}>
            <span>{say("findOn")}</span>
            {shops.map(([name, url]) => <Out href={url}>{name}</Out>)}
          </nav>
        </div>
      </div>
    </>
  );
}

const SHORT_COVERS = 4;

export function Author({ author: { author, url, books }, say }) {
  const covers = books.slice(0, SHORT_COVERS).filter(({ cover }) => cover);
  return (
    <>
      <p class="books-card__eyebrow">{say("author")}</p>
      <h2>{author}</h2>
      <p class="books-card__authors">{say("booksByAuthor")}</p>
      {covers.length > 0 && (
        <div class="books-card__short-covers" data-compact-only hidden>
          {covers.map((book) => <Out href={book.url} title={book.title}><Cover url={book.cover} alt={book.title} /></Out>)}
        </div>
      )}
      <div class="books-card__carousel" data-compact-more={covers.length > 0} tabindex="0" role="region" aria-label={say("booksByAuthor")}>
        {books.map((book) => (
          <Out class="books-card__slide" href={book.url}>
            <Cover url={book.cover} />
            <span class="books-card__slide-title">{book.title}</span>
            {book.year && <span class="books-card__slide-meta">{book.year}</span>}
          </Out>
        ))}
      </div>
      <nav class="books-card__links" data-compact-more={covers.length > 0}><Out href={url}>{say("viewAll")}</Out></nav>
    </>
  );
}
