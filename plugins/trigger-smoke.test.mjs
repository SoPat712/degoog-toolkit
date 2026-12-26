import assert from "node:assert/strict";
import test from "node:test";

const positiveCases = [
  ["calculator", "2+2"],
  ["calculator", "what is 2+2"],
  ["calculator", "2 plus 2"],
  ["color-translator", "#ff0000"],
  ["currency-slot", "100 usd to eur"],
  ["currency-slot", "what is 100 usd in eur"],
  ["currency-slot", "ALL to TRY"],
  ["define-slot", "define entropy"],
  ["define-slot", "prate definition"],
  ["define-slot", "prate meaning"],
  ["define-slot", "happy synonyms"],
  ["define-slot", "salary etymology"],
  ["metronome", "metronome 120 bpm"],
  ["metronome", "metronome 40 bpm"],
  ["metronome", "metronome 240 bpm"],
  ["minesweeper", "play minesweeper"],
  ["minesweeper", "play minesweeper!"],
  ["music", "radiohead discography"],
  ["music", "mirrors justin timberlake"],
  ["music", "mirrors lyrics"],
  ["nutrition", "calories in a banana"],
  ["nutrition", "banana nutrition"],
  ["nutrition", "protein in eggs"],
  ["nutrition", "nutrition facts avocado"],
  ["package-tracking", "1Z5R89390357567127"],
  ["package-tracking", "track 9400 1112 0620 6406 2607 87"],
  ["package-tracking", "dhl 3318810025"],
  ["books", "9780140328721"],
  ["books", "book Dune"],
  ["books", "The Hobbit book"],
  ["osm-slot", "coffee near me"],
  ["periodic-table", "periodic table"],
  ["periodic-table", "oxygen"],
  ["periodic-table", "Fe"],
  ["periodic-table", "element gold"],
  ["periodic-table", "atomic number 1"],
  ["see-results-about", "brave"],
  ["see-results-about", "mercury"],
  ["see-results-about", "jaguar"],
  ["snake", "play snake"],
  ["snake", "play snake!"],
  ["solitaire", "solitaire"],
  ["solitaire", "play solitaire"],
  ["solitaire", "klondike"],
  ["sports-slot", "lakers score"],
  ["stocks", "msft stock"],
  ["stopwatch", "stopwatch"],
  ["tic-tac-toe", "tic tac toe"],
  ["tic-tac-toe", "play a game of tic tac toe!"],
  ["tip-calculator", "tip calculator"],
  ["tip-calculator", "120$ 20% split 4 ways"],
  ["tip-calculator", "120$ 20% tip split 4 ways"],
  ["tip-calculator", "120$ split 4"],
  ["tip-calculator", "20% on 120 bill"],
  ["tip-calculator", "20 percent on 120"],
  ["tip-calculator", "10% on 50"],
  ["tmdb", "inception movie"],
  ["translate-slot", "translate hello to spanish"],
  ["time", "time in tokyo"],
  ["time", "Paris time"],
  ["time", "what time in Tokyo"],
  ["time", "current time london"],
  ["time", "time zone tokyo"],
  ["undecideds", "flip a coin"],
  ["undecideds", "random number from 1 to 20"],
  ["undecideds", "should i go yes or no"],
  ["unit-slot", "100 lb to kg"],
  ["unit-slot", "what is 100 lb in kg"],
  ["unit-slot", "how many feet in a mile"],
  ["unit-slot", "unit converter"],
  ["until", "days until christmas"],
  ["weather-slot", "weather in rome"],
  ["weather-slot", "rome weather"],
  ["weather-slot", "london forecast today"],
  ["weather-slot", "what is the weather in Rome"],
  ["weather-slot", "how is the weather in Rome"],
  ["top-stories", "election results"],
  ["top-stories", "nasa news"],
  ["media-strips", "cat pictures"],
  ["media-strips", "how to tie a tie"],
];

const negativeCases = [
  ["top-stories", "cat pictures"],
  ["top-stories", "how to tie a tie"],
  ["top-stories", "100 usd to eur"],
  ["top-stories", "weather in rome"],
  ["media-strips", "election results"],
  ["media-strips", "weather in rome"],
  ["media-strips", "photo editor"],
  ["calculator", "100 lb to kg"],
  ["calculator", "100 usd to eur"],
  ["currency-slot", "100 lb to kg"],
  ["currency-slot", "translate hello to spanish"],
  ["music", "dune book"],
  ["music", "time in tokyo"],
  ["music", "play minesweeper"],
  ["music", "javascript array methods"],
  ["nutrition", "sports nutrition"],
  ["nutrition", "calories burned walking"],
  ["nutrition", "how many calories should i eat"],
  ["nutrition", "banana bread recipe"],
  ["package-tracking", "2125551234"],
  ["package-tracking", "track 212-555-1234"],
  ["package-tracking", "9780140328721"],
  ["package-tracking", "track my package"],
  ["books", "radiohead discography"],
  ["books", "book a flight"],
  ["books", "book hotel"],
  ["books", "I need a book"],
  ["books", "recommend a book"],
  ["currency-slot", "all to try"],
  ["define-slot", "what is weather"],
  ["define-slot", "what is time"],
  ["define-slot", "high definition"],
  ["define-slot", "true meaning"],
  ["define-slot", "ea origin"],
  ["define-slot", "stairway to heaven meaning"],
  ["metronome", "metronome 20 bpm"],
  ["metronome", "metronome 241 bpm"],
  ["minesweeper", "!msx"],
  ["minesweeper", "minesweeper strategy"],
  ["minesweeper", "minesweeper online multiplayer"],
  ["osm-slot", "100 lb to kg"],
  ["osm-slot", "aapl stock"],
  ["osm-slot", "hermes agent"],
  ["osm-slot", "Paris time"],
  ["osm-slot", "lakers score"],
  ["osm-slot", "atomic number 1"],
  ["periodic-table", "gold"],
  ["periodic-table", "in"],
  ["periodic-table", "C"],
  ["periodic-table", "He"],
  ["periodic-table", "In"],
  ["periodic-table", "1"],
  ["see-results-about", "how to cook pasta"],
  ["see-results-about", "weather tomorrow"],
  ["see-results-about", "100 usd to eur"],
  ["see-results-about", "time in tokyo"],
  ["see-results-about", "define entropy"],
  ["see-results-about", "lakers score"],
  ["see-results-about", "coffee near me"],
  ["see-results-about", "play snake"],
  ["see-results-about", "Fe"],
  ["see-results-about", "!w brave"],
  ["snake", "!snakeoil"],
  ["snake", "snake plant"],
  ["snake", "snake game strategy"],
  ["solitaire", "solitaire ring"],
  ["solitaire", "spider solitaire"],
  ["solitaire", "klondike gold rush"],
  ["sports-slot", "usa today"],
  ["sports-slot", "heat wave today"],
  ["sports-slot", "what was the score"],
  ["stocks", "market shares"],
  ["stocks", "bitcoin price"],
  ["stocks", "hello world"],
  ["stocks", "gold"],
  ["stocks", "coin"],
  ["stocks", "snap"],
  ["stocks", "Fe"],
  ["tip-calculator", "gardening tips"],
  ["tip-calculator", "calculator"],
  ["tip-calculator", "calculate"],
  ["tip-calculator", "about%3Adebugging%23%2Fruntime%2Fthis-firefox"],
  ["tip-calculator", "https%3A%2F%2Fexample.com%2Ftip%20on%2050"],
  ["tip-calculator", "20% off 120"],
  ["tip-calculator", "10% tax on 50"],
  ["translate-slot", "translate 100 lb to kg"],
  ["translate-slot", "translate 100 usd to eur"],
  ["translate-slot", "100 lb to kg"],
  ["translate-slot", "100 usd to eur"],
  ["translate-slot", "weather in la"],
  ["translate-slot", "sold as is"],
  ["translate-slot", "movies in english"],
  ["undecideds", "120 sided dice"],
  ["undecideds", "price of d6 stock"],
  ["undecideds", "coin toss probability"],
  ["undecideds", "random number generator algorithm"],
  ["undecideds", "yes or no questions for kids"],
  ["unit-slot", "100 usd to eur"],
  ["unit-slot", "translate meter to spanish"],
  ["unit-slot", "days until christmas"],
  ["unit-slot", "shortest day of the year 2026"],
  ["unit-slot", "30 day month"],
  ["unit-slot", "iphone 15 pro 256 gb"],
  ["unit-slot", "second to last day 2026"],
  ["until", "month to month lease 2026"],
  ["until", "year in review 2026"],
  ["until", "day of the year 200"],
  ["tip-calculator", "hsl(120, 50%, 50%)"],
  ["tip-calculator", "split screen 2 monitors"],
  ["tip-calculator", "split ac 2 ton"],
  ["sports-slot", "who won the world series in 2016"],
  ["sports-slot", "nba finals 2016"],
  ["sports-slot", "world cup 2018"],
  ["stopwatch", "javascript timer 5 seconds"],
  ["stopwatch", "timer interrupt 5 seconds"],
  ["books", "kelley blue book"],
  ["osm-slot", "where is my phone"],
  ["weather-slot", "tequila sunrise"],
  ["weather-slot", "under the weather"],
  ["time", "prime time"],
  ["time", "world clock"],
  ["until", "bank"],
  ["until", "carnival"],
  ["weather-slot", "weathering steel"],
  ["weather-slot", "best weather app"],
  ["weather-slot", "forecast model"],
  ["weather-slot", "temperature 20 c"],
  ["time", "execution time"],
  ["time", "screen time"],
  ["time", "runtime clock"],
  ["time", "app clock"],
  ["time", "time in c++"],
  ["time", "time for dinner"],
  ["time", "time at work"],
  ["time", "time zone converter"],
  ["time", "current time complexity"],
];

const moduleCache = new Map();

async function loadPlugin(folder) {
  if (!moduleCache.has(folder)) {
    moduleCache.set(folder, import(`./${folder}/index.js`));
  }
  return moduleCache.get(folder);
}

async function loadSlot(folder) {
  const module = await loadPlugin(folder);
  return module.slot || module.slotPlugin || module.default;
}

test("all plugin entrypoints load", async () => {
  const folders = [...new Set([
    ...positiveCases.map(([folder]) => folder),
    "search-history",
    "speedtest",
  ])];

  for (const folder of folders) {
    await assert.doesNotReject(loadPlugin(folder), folder);
  }
});

test("all slot plugins recognize a canonical query", async () => {
  for (const [folder, query] of positiveCases) {
    const slot = await loadSlot(folder);
    assert.equal(slot.trigger(query), true, `${folder}: ${query}`);
  }
});

test("slot plugins reject known cross-plugin conflicts", async () => {
  for (const [folder, query] of negativeCases) {
    const slot = await loadSlot(folder);
    assert.equal(slot.trigger(query), false, `${folder}: ${query}`);
  }
});

test("command plugins expose their expected triggers", async () => {
  const autoBang = await loadPlugin("auto-bang");
  const searchHistory = await loadPlugin("search-history");
  const speedtest = await loadPlugin("speedtest");

  assert.equal((autoBang.command || autoBang.default).trigger, "autobang");
  assert.equal((searchHistory.command || searchHistory.default).trigger, "history");
  assert.deepEqual(
    (searchHistory.command || searchHistory.default).settingsSchema.map((field) => field.key),
    ["maxEntries"],
  );
  const speedtestCommand = speedtest.command || speedtest.default;
  assert.equal(speedtestCommand.trigger, "speed");
  assert.ok(speedtestCommand.aliases.includes("speedtest"));
  assert.deepEqual(
    speedtestCommand.settingsSchema.map((field) => field.key),
    ["enableMlab", "mlabAutomatic", "debugMode"],
  );

  assert.equal(speedtestCommand.naturalLanguagePhrases, undefined);
  for (const query of [
    "run an internet speed test",
    "how fast is my wi-fi",
    "what is my connection speed",
    "my internet speed",
    "test my internet speed",
  ]) {
    assert.equal(speedtest.slot.trigger(query), true, query);
  }
  assert.equal(speedtest.slot.trigger("speedtest results comparison"), false);
  assert.equal(speedtest.slot.trigger("test my internet speed at home vs work"), false);
});

test("result-backed slots stay silent without matching result evidence", async () => {
  const music = await loadSlot("music");
  const tmdb = await loadSlot("tmdb");
  const results = [{ title: "Unrelated result", url: "https://example.com/" }];

  assert.equal(music.trigger("all to try"), true);
  assert.deepEqual(await music.execute("all to try", { results }), {
    title: "",
    html: "",
  });

  tmdb.configure({ apiKey: "test" });
  assert.equal(tmdb.trigger("all to try"), true);
  for (const query of ["all to try", "book Dune", "lakers score", "Paris time"]) {
    assert.deepEqual(await tmdb.execute(query, { results }), { html: "" }, query);
  }
});

test("weather strips natural question wording before geocoding", async () => {
  const weather = await loadSlot("weather-slot");
  let requestUrl = "";
  await weather.execute("what is the weather in Rome", {
    fetch: async (url) => {
      requestUrl = String(url);
      return { ok: false };
    },
  });
  assert.equal(new URL(requestUrl).searchParams.get("q"), "Rome");
});

test("a page of pasted text never reaches a card's patterns", async () => {
  for (const id of ["color-translator", "currency-slot", "periodic-table", "sports-slot", "tic-tac-toe", "time", "unit-slot"]) {
    const { slotPlugin } = await import(`./${id}/index.js`);
    // Reading the text would call toString more than the one time its length takes.
    let reads = 0;
    const page = { toString: () => ((reads += 1), `5 usd to eur${" ".repeat(5000)}`) };
    assert.equal(slotPlugin.trigger(page), false, id);
    assert.equal(reads, 1, id);
  }
});
