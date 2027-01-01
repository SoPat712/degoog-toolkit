import assert from "node:assert/strict";
import test from "node:test";
import { analyzePlaceIntent } from "./osm-slot/intent-engine.ts";

// The ways people word a search, per plugin. Every plugin reads the search on
// its own, so this list is what keeps a wording fixed in one plugin from
// breaking, and what shows when a looser pattern starts answering for others.
const PHRASINGS = {
  "unit-slot": [
    "5 kg to lb", "convert 10 miles to km", "how many ounces in a pound", "how many cups in a gallon",
    "100 f to c", "72 fahrenheit in celsius", "6 foot 2 in cm", "5'10\" in cm", "180 cm in feet",
    "1 tbsp to tsp", "how many feet in a mile", "3 acres to square feet", "500 mb to gb", "60 mph to kph",
    "what is 20 celsius in fahrenheit", "2 liters in cups", "350 degrees f to c",
    "how much is 5 stone in pounds", "1 light year in km", "10 psi to bar", "how many days in 3 years",
    "90 minutes in hours", "one mile in km", "half a cup in ml", "grams to ounces", "cm to inches",
    "kg to lbs", "inches in a foot", "1500 calories to kj", "8 oz to grams", "how many ml in a cup",
    "65 inches in feet", "convert 3.5 kg to pounds", "how tall is 170 cm in feet", "40 celsius to fahrenheit",
    "a dozen miles in km", "2 tb to gb", "1 acre in square meters", "how many seconds in a day",
    "200 lbs in kg", "three feet in inches", "6 ft to m", "1 quart to liters", "how heavy is 80 kg in pounds",
    "5 knots to mph", "14 stone in pounds", "how many grams in an ounce", "5 foot 9 in cm",
    "1.5 liters in cups", "90 kph to mph", "how many inches is 30 cm", "three quarters of a cup in ml",
    "500 mb in gb", "ten miles in km", "convert 98.6 f to c",
  ],
  "currency-slot": [
    "100 usd to eur", "12 yen to usd", "50 euros in dollars", "convert 20 pounds to dollars", "usd to inr",
    "how much is 500 pesos in dollars", "1 bitcoin in usd", "$50 to gbp", "€100 in usd", "100 rupees to usd",
    "exchange rate usd to cad", "eur usd", "dollar to yen", "one euro in dollars", "5k usd to gbp",
    "how much is 1 dollar in india", "200 aud to nzd", "swiss francs to euros", "bitcoin price",
    "ethereum price", "75 euros to pounds", "how many yen is 20 dollars", "1000 won to usd", "gbp to eur",
    "convert usd to mxn", "$1 in pesos", "a pound in euros", "30 canadian dollars in us dollars",
    "what is 40 dollars in euros", "ethereum to usd", "euro to dollar exchange rate", "£250 in dollars",
    "how much is 20 pounds in dollars", "5 dollars in yen", "convert 80 euros to usd", "200 aed to usd",
    "how many pesos is 50 dollars", "one pound in dollars", "price of ethereum",
  ],
  "calculator": [
    "2+2", "12x12", "15% of 80", "sqrt(144)", "square root of 81", "cube root of 27", "half of 90",
    "5 factorial", "2^10", "2 to the power of 8", "what is 25 times 4", "144 divided by 12", "10 plus 5",
    "7 squared", "log(100)", "sin 30 degrees", "calculator", "what is 20 percent of 150", "(3+4)*2",
    "1/3 + 1/4", "100 minus 37", "what is 9 x 7", "how much is 15 x 24", "a third of 90", "a quarter of 200",
    "double 45", "3 cubed", "ln(5)", "pi * 2", "1000 - 7%", "19*23", "what's 45 plus 98", "50% off 80",
    "30 percent of 90", "cos(0)", "three times seven", "1000/7", "2^0.5", "(12+8)/4", "5!", "6 divided by 4",
    "square root of 2", "20 minus 7", "10% of 250", "4 to the 3rd power", "what is half of 37",
    "what is 17 times 6", "25% off 60", "8 squared", "two plus two", "144 / 12", "a fifth of 100",
    "15% of 240", "sin(30)", "2 to the 8th power",
  ],
  "weather-slot": [
    "weather", "weather tomorrow", "weather in paris", "paris weather", "10 day forecast chicago",
    "is it going to rain today", "will it rain tomorrow", "temperature in tokyo", "how hot is it in phoenix",
    "forecast", "boston forecast", "weather this weekend", "weather london tomorrow",
    "do i need an umbrella today", "snow forecast denver", "what's the weather",
    "whats the weather like in rome", "temperature outside", "humidity today", "weather nyc",
    "is it cold in chicago", "weather seattle", "seattle weather tomorrow", "how is the weather today",
    "will it snow this weekend", "is it raining in seattle", "miami forecast",
    "what is the temperature in cairo", "hourly weather austin", "sunset time today", "sunrise in denver",
    "wind speed today", "rain tomorrow", "weather for next week", "how cold is it outside",
    "weather berlin germany", "5 day forecast for boston", "is it going to snow tomorrow",
    "weather in new york this weekend", "will it rain in london tomorrow", "how windy is it today",
    "how hot will it be tomorrow", "rain in portland today", "what will the weather be like tomorrow",
    "temperature in phoenix", "10 day weather dallas",
  ],
  "time": [
    "time in tokyo", "what time is it in london", "current time in sydney", "time in texas",
    "time zone in india", "what time is it in california", "london time", "tokyo time now",
    "what is the time in dubai", "utc time", "time in germany right now", "local time in hawaii",
    "what time is it in new york", "paris time", "time in brazil", "whats the time in seoul",
    "current time in chicago", "pst time", "what time is it in alaska", "dubai time right now",
    "singapore clock", "time in gmt", "what's the time in mumbai", "time in toronto canada",
    "time in sydney australia", "what time is it in london right now", "current time in india",
    "los angeles time", "what's the time in berlin", "time in vegas",
  ],
  "until": [
    "days until christmas", "how many days until halloween", "when is easter", "when is thanksgiving 2027",
    "days until march 15", "how long until new years", "how many weeks until june 1", "countdown to christmas",
    "when is mothers day", "days since january 1 2020", "when is memorial day", "christmas countdown",
    "how many days until 2027", "how long until christmas", "when is halloween", "days till july 4",
    "how many days until valentines day", "thanksgiving 2027 date", "when is labor day",
    "days until december 31", "how many months until september", "how long ago was july 20 1969",
    "when is black friday", "when is hanukkah", "countdown to new year", "what day is christmas",
    "weeks until april 10", "how many days until new years eve", "days until black friday",
    "how many weeks until christmas", "when is memorial day 2027", "how many days since january 1 2020",
    "when is diwali", "when is passover", "days until summer", "when does winter start", "first day of spring",
    "when is the summer solstice", "shortest day of the year 2026", "longest day of the year", "when is ramadan",
    "when does daylight savings end", "when do the clocks change",
  ],
  "stopwatch": [
    "timer", "stopwatch", "10 minute timer", "set a timer for 5 minutes", "30 second timer", "timer 1 hour",
    "start stopwatch", "egg timer", "pomodoro timer", "set timer 25 min", "countdown timer", "90 second timer",
    "timer for 10 minutes", "online stopwatch", "5 min timer", "1 minute timer", "set timer 45 minutes",
    "start a 20 minute timer", "2 hour timer", "15 second countdown", "google stopwatch", "timer online",
    "5 minute countdown", "timer 3 min", "set an alarm for 10 minutes", "timer 10 minutes",
    "set a timer for 1 hour", "7 min timer",
  ],
  "define-slot": [
    "define serendipity", "serendipity definition", "what does ephemeral mean", "meaning of ubiquitous",
    "definition of irony", "ubiquitous meaning", "what is the meaning of stoic", "define: love",
    "synonyms for happy", "happy synonyms", "antonym of hot", "what does lol mean", "another word for big",
    "pronounce quinoa", "etymology of window", "ephemeral definition", "what is the definition of pragmatic",
    "define gregarious", "meaning of altruism", "synonyms of important", "opposite of brave",
    "what does quixotic mean", "word meaning of resilient", "pragmatic meaning", "laconic synonym",
    "how to pronounce niche", "origin of the word sandwich", "define ubiquitous", "what does candid mean",
    "synonyms for fast", "another word for happy", "cacophony meaning", "opposite of generous",
  ],
  "translate-slot": [
    "translate", "translate hello to spanish", "how to say hello in french", "thank you in japanese",
    "good morning in italian", "translate bonjour", "google translate", "spanish to english",
    "how do you say cat in german", "what does hola mean in english", "hello in korean",
    "translate i love you into portuguese", "english to spanish translation", "translator",
    "translate \"où est la gare\"", "how to say goodbye in german", "translate dog to french",
    "what is water in spanish", "i miss you in korean", "french to english", "translate merci to english",
    "how do you say thank you in arabic", "cheese in italian", "translate german to english",
    "say hello in chinese", "how to say please in french", "good night in spanish", "translate cat to german",
    "what is dog in japanese", "english to spanish", "how do you say hello in russian",
  ],
  "sports-slot": [
    "lakers score", "yankees game", "nfl scores", "premier league table", "warriors vs lakers",
    "nba standings", "manchester united fixtures", "eagles score", "when do the giants play",
    "champions league", "real madrid vs barcelona", "knicks schedule", "nhl scores", "did the lakers win",
    "world cup 2026", "celtics score", "dodgers schedule", "cowboys vs eagles", "nfl standings",
    "la liga table", "when is the next knicks game", "who do the bills play next", "mlb scores today",
    "barcelona score", "warriors game tonight", "liverpool vs chelsea", "nba scores", "red sox standings",
    "chiefs score", "when do the celtics play", "lakers vs warriors", "when is the next yankees game",
    "bundesliga standings", "heat game tonight", "arsenal", "lakers", "real madrid", "red sox",
  ],
  "tip-calculator": [
    "20% tip on 45", "tip calculator", "how much to tip on $60", "18 percent tip on 82.50", "15% tip on $30",
    "calculate tip", "what is a 20% tip on 100", "tip on $75", "split bill 4 ways 120", "tip for 50 dollars",
    "tip on 85 dollars", "25% tip on 120", "how much should i tip on 90", "15 percent tip of 60",
    "tip calculator split 3 ways", "how much is 20 percent tip on 55", "18% tip on 64",
    "20 percent tip on 45 dollars",
  ],
  "color-translator": [
    "#ff5733", "rgb(255, 0, 0)", "hex to rgb", "color picker", "rgb to hex", "#fff", "ff5733 color",
    "hsl(120, 100%, 50%)", "color converter", "cmyk to rgb", "#1a73e8", "rgb(12,200,90)", "hex to hsl",
    "rgb 255 255 0", "color code #333333", "colour picker", "hsl to hex", "#ff8800", "color picker online",
    "rgb to cmyk", "rgb(0,128,255) to hex",
  ],
  "metronome": [
    "metronome", "120 bpm metronome", "metronome 90 bpm", "online metronome", "120 bpm", "80 bpm metronome",
    "metronome online", "google metronome", "60 bpm", "90 bpm",
  ],
  "undecideds": [
    "flip a coin", "coin flip", "roll a dice", "heads or tails", "random number generator",
    "random number between 1 and 100", "roll d20", "roll a d20", "pick a number", "magic 8 ball", "yes or no",
    "dice roller", "random number 1-10", "toss a coin", "roll dice", "random number 1 to 6",
    "flip a coin online", "google coin flip", "magic eight ball", "pick a number between 1 and 10",
    "coin toss", "google dice", "random number between 5 and 50", "flip coin", "roll a dice online",
  ],
  "tic-tac-toe": [
    "tic tac toe", "play tic tac toe", "tictactoe", "noughts and crosses", "tic tac toe online",
    "google tic tac toe", "play tic tac toe online",
  ],
  "snake": [
    "snake game", "play snake", "google snake", "snake game online", "play google snake", "play snake online",
  ],
  "minesweeper": [
    "minesweeper", "play minesweeper", "minesweeper online", "google minesweeper", "minesweeper game",
    "play minesweeper online",
  ],
  "solitaire": [
    "solitaire", "play solitaire", "klondike solitaire", "solitaire game", "google solitaire",
    "solitaire online", "free solitaire", "play solitaire online",
  ],
  "periodic-table": [
    "periodic table", "atomic number of gold", "atomic mass of carbon", "sodium element",
    "periodic table of elements", "symbol for iron", "element 79", "what is the atomic weight of oxygen",
    "helium", "atomic number of iron", "what element is number 26", "chemical symbol for gold",
    "boiling point of mercury", "electron configuration of oxygen", "atomic weight of lead",
    "atomic number of carbon", "symbol for silver", "atomic mass of helium",
  ],
  "speedtest": [
    "speed test", "speedtest", "internet speed test", "how fast is my internet", "test my internet speed",
    "check internet speed", "wifi speed test", "how fast is my wifi", "run speed test", "internet speed",
    "network speed test", "google speed test", "bandwidth test", "check my wifi speed", "internet speed check",
  ],
  "nutrition": [
    "calories in a banana", "how many calories in an egg", "protein in chicken breast",
    "nutrition facts avocado", "how much sugar in an apple", "carbs in rice", "banana calories",
    "fiber in oatmeal",
  ],
};

const PLACE_SEARCHES = [
  "movie theater near me", "burgers in chicago", "best burgers in chicago", "tacos in austin",
  "where is nyc", "where is iceland", "nearest pharmacy", "car wash near me", "late night food near me",
];
const NOT_PLACE_SEARCHES = [
  "90 minutes in hours", "50 euros in dollars", "72 fahrenheit in celsius", "thank you in japanese",
  "is it cold in chicago", "how hot is it in phoenix", "speed limit in texas", "track and field", "bulls market",
];

// Searches about something else entirely: no plugin above may answer them.
const UNRELATED = [
  "shortest day of the week", "where is my phone", "how to tie a tie", "python list comprehension",
  "taylor swift", "best laptop 2026", "why is the sky blue", "react useeffect", "how old is tom hanks",
  "facebook login", "how to boil eggs", "iphone 17 pro", "the office", "harry potter", "time magazine",
  "new york times", "time management tips", "weather channel app", "stormy daniels",
  "under the weather meaning in song", "apple pie recipe", "target", "snake plant care",
  "snake bite treatment", "python snake size", "coin collecting", "coin master free spins",
  "tip of the iceberg", "tips for studying", "red dead redemption 2", "red wedding", "orange county", "gold",
  "golden retriever", "iron man", "mercury retrograde", "lead guitar", "translate transform css",
  "css translate", "define function python", "c++ define macro", "stock photos", "stock tank pool",
  "chicken stock", "football cleats", "score meaning in tests", "currency museum", "pound cake",
  "stone cold steve austin", "yard sale", "feet hurt after running", "cup noodles", "the metre",
  "second hand clothes", "minute maid", "24 hour fitness", "7 eleven", "9 to 5", "three days grace",
  "30 days of night", "100 days of code", "365 days movie", "28 days later", "fortnight taylor swift",
  "million dollar baby", "50 cent", "2 fast 2 furious", "100 gecs", "1 2 3 4 feist", "21 savage", "maroon 5",
  "blink 182", "u2", "error 404", "http 500", "iso 9001", "form 1040", "catch 22", "route 66", "apollo 11",
  "boeing 747", "covid 19", "windows 11", "ps5", "gpt 4", "area 51", "section 8", "title 9", "world war 2",
  "c# vs java", "a/b testing", "24/7", "and/or", "his/her", "10 commandments", "12 angry men", "until dawn",
  "until i found you lyrics", "countdown movie", "timer app android", "kitchen timer amazon",
  "stopwatch tattoo", "speed movie", "speed limit in texas", "need for speed", "dice throne", "rolling stones",
  "roll tide", "flip phone", "yes man", "wheel of fortune", "wheel of time", "solitaire diamond ring",
  "minesweeper ship", "metronome band", "color purple", "color blindness", "pantone color of the year",
  "periodic fable", "element hotel", "calorie deficit", "protein powder", "egg shell", "banana republic",
  "package.json", "track and field", "ups store", "usps jobs", "fedex stock office", "pick up lines",
  "magic johnson", "game of thrones", "how to sell a house", "what is a mortgage", "why do cats purr",
  "how does wifi work", "change password gmail", "git rebase", "docker compose", "kubernetes pod restart",
  "best running shoes", "history of rome", "roman empire", "rome tv show", "paris hilton",
  "london bridge is falling down", "chicago musical", "boston tea party", "phoenix suns stadium name",
  "jordan peterson", "dallas buyers club", "georgia tech", "turkey recipe", "chile con carne", "china cabinet",
  "time travel movies", "in time movie", "due date movie", "easter eggs in gta", "christmas songs",
  "halloween costumes", "thanksgiving recipes", "labor laws", "new year resolution ideas",
  "valentines day card ideas", "spring boot", "fall out boy", "summer camp", "winter soldier",
  "eagles hotel california", "giants causeway", "jaguars animal", "bears", "dolphins facts", "cardinals bird",
  "kings of leon", "heat pump", "thunder sound", "magic mushrooms", "jazz music", "rockets nasa",
  "nets fishing", "bulls market", "bucks", "suns", "mean girls", "what does the fox say", "love definition of",
  "word search", "excel sum formula", "average height of men", "percentage increase formula",
  "area of a circle", "pythagorean theorem", "derivative of x^2", "solve for x", "tax brackets 2026",
  "minimum wage", "population of india", "capital of france", "president of france", "currency of japan",
  "distance from earth to moon", "how far is the moon", "tallest building", "speed of light",
  "boiling point of water", "how many ounces should a baby eat", "how many people in the world",
  "how many days can you go without water", "days of our lives", "when did ww2 end",
  "when is taylor swift album out", "when was jfk shot", "how to change a tire", "netflix", "amazon",
  "who invented the telephone", "mars rover", "best movies 2026", "tax return", "resume template",
  "cheap flights", "how to lose weight", "is coffee bad for you", "noise cancelling headphones",
  "electric cars", "vegan diet", "stock market crash 1929", "the weather girls", "weatherman",
  "cold play tour", "time complexity of quicksort", "big time rush", "timer 555 circuit", "half life 2",
  "half marathon training", "double indemnity", "triple h", "third world countries", "quarter pounder",
  "opposite day", "another word podcast", "translator jobs", "pound town", "euro trip", "dollar general",
  "one direction", "one piece", "a star is born", "an american tail", "light year movie",
  "calorie counting app", "what is gold", "what is iron deficiency", "symbol of peace", "magic 8 mike",
  "dice game rules", "number 23 movie", "snake island", "google", "google maps", "google docs",
  "who does batman fight", "when does school start", "when is the next season of severance",
  "who played joker", "what time does target close", "is it hot topic", "is it cake", "rain man", "snow white",
  "umbrella academy", "how cold is pluto", "jacket potato", "next level", "now you see me", "right now lyrics",
  "cinema 4d", "theater kid", "grocery list template", "hardware acceleration", "pet sematary",
  "barber shop movie", "post office horizon scandal", "atm fees", "mechanics of materials", "car wash song",
  "book of mormon", "lord of the rings", "inside out 2", "6 feet under", "8 mile", "the 100", "12 monkeys",
  "1984", "300 movie", "20 questions", "99 problems", "5 seconds of summer", "30 seconds to mars", "2 chainz",
  "a day in the life", "day in spanish culture", "life in pieces", "lost in translation", "man in the mirror",
  "pretty in pink", "made in china", "in time", "to kill a mockingbird", "mission impossible", "john wick 4",
  "fast food", "fast and furious", "cup of tea meme", "stone island", "foot locker", "yardbirds", "meter maid",
  "ton of bricks", "watt", "newton biography", "kelvin gastelum", "celsius drink", "ounce of prevention",
  "marathon distance", "liter of cola", "mile high club", "acre lyrics", "gallon challenge", "knots landing",
  "how to tie shoes", "taylor swift tour", "three times a lady", "two and a half men", "one two three",
  "seven eleven", "four seasons", "ten commandments", "six flags", "half baked", "double dragon",
  "rain in spain song", "purple rain", "let it snow", "sunset boulevard", "sunrise movement",
  "wind river movie", "school start times", "bank of america", "cyber monday deals", "black friday deals",
  "black friday movie", "day of the dead", "alarm clock", "set alarm iphone", "color of money", "element tv",
  "element 3d", "number one", "symbol of hope", "online banking", "free games", "google earth",
  "google translate api", "how many people live in india", "how many calories are in the sun",
  "how much is a tesla", "how much is netflix", "price of eggs", "opposite sex", "other words",
  "how to pronounce", "a hundred years of solitude", "the four agreements", "twelve angry men", "dozen eggs",
  "twenty one pilots", "fifty shades of grey", "thousand island dressing", "hundred acre wood", "cold in july",
  "who does the voice of homer", "when is the next election", "when is the superbowl halftime show",
  "is it a wonderful life",
];

// Allowed answers to the list above: each is one reasonable reading.
const ALSO_FINE = {
  "calculator": ["24/7"],
  "until": ["day of the dead"],
  "define-slot": ["what is gold"],
  "color-translator": ["color purple"],
  "nutrition": ["how many calories are in the sun"],
};

// Searches without a place need the plugin's default one.
const SETTINGS = { "weather-slot": { defaultCity: "London" }, time: { defaultPlace: "London" } };

async function loadSlot(folder) {
  // Bun runs every test file in one process, so another file may already have set up the shared copy.
  const module = await import(`./${folder}/deprecated/index.ts?phrasing`);
  const slot = module.slot || module.slotPlugin || module.default;
  if (SETTINGS[folder]) slot.configure(SETTINGS[folder]);
  return slot;
}

for (const [folder, queries] of Object.entries(PHRASINGS)) {
  test(`${folder} understands everyday wording and ignores unrelated searches`, async () => {
    const slot = await loadSlot(folder);
    const missed = [];
    for (const query of queries) if (!(await slot.trigger(query))) missed.push(query);
    const wrong = [];
    for (const query of UNRELATED) {
      if (!ALSO_FINE[folder]?.includes(query) && (await slot.trigger(query))) wrong.push(query);
    }
    assert.deepEqual({ missed, wrong }, { missed: [], wrong: [] });
  });
}

test("places tells a location from a unit, currency or language", () => {
  assert.deepEqual(PLACE_SEARCHES.filter((query) => !analyzePlaceIntent(query)), []);
  assert.deepEqual(NOT_PLACE_SEARCHES.filter((query) => analyzePlaceIntent(query)), []);
});

test("stocks answers a company name with its main listing", async () => {
  const slot = await loadSlot("stocks");
  // Yahoo's order, main listing first, with the look-alikes that follow it.
  const listings = {
    KROGER: [["KR", "Kroger Company (The)", "The Kroger Co."], ["KR.VI", "KROGER CO", "The Kroger Co."]],
    NIKE: [["NKE", "Nike, Inc.", "NIKE, Inc."], ["NKE.TO", "NIKE CDR (CAD HEDGED)", "NIKE, Inc."]],
    PEPSICO: [["PEP", "Pepsico, Inc.", "PepsiCo, Inc."], ["PEP.DE", "PEPSICO INC", "PepsiCo, Inc."]],
  };
  for (const [query, expected] of [["kroger stock", "KR"], ["nike stock", "NKE"], ["pepsico stock", "PEP"]]) {
    const charts = [];
    await slot.execute(query, {
      tab: "all",
      fetch: async (url) => {
        const { pathname, searchParams } = new URL(String(url));
        if (pathname.endsWith("/search")) {
          const quotes = (listings[searchParams.get("q").toUpperCase()] || [])
            .map(([symbol, shortname, longname]) => ({ symbol, shortname, longname, quoteType: "EQUITY", exchange: "NYQ" }));
          return Response.json({ quotes });
        }
        if (pathname.includes("/chart/")) charts.push(decodeURIComponent(pathname.split("/").pop()));
        return new Response("", { status: 404 });
      },
    });
    assert.deepEqual([...new Set(charts)], [expected], query);
  }
});

test("translate sends only the text that was asked about", async () => {
  const slot = await loadSlot("translate-slot");
  const realFetch = globalThis.fetch;
  let request = null;
  globalThis.fetch = async (url) => {
    const params = new URL(String(url)).searchParams;
    request ??= [params.get("q"), params.get("tl")];
    return Response.json([[["ok", params.get("q")]], null, "en"]);
  };
  try {
    for (const [query, text, target] of [
      ["how to say please in french", "please", "fr"],
      ["what is water in spanish", "water", "es"],
      ["say hello in italian", "hello", "it"],
      ["what does hola mean in english", "hola", "en"],
      ["translate polish shoes to spanish", "polish shoes", "es"],
    ]) {
      request = null;
      await slot.execute(query, { tab: "all" });
      assert.deepEqual(request, [text, target], query);
    }
    for (const query of ["spanish to english", "translate german to english", "english to spanish translation"]) {
      assert.equal(slot.trigger(query), true, query);
      request = null;
      await slot.execute(query, { tab: "all" });
      assert.equal(request, null, query);
    }
    assert.equal(slot.trigger("what does it mean in english"), false);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("weather looks up the place, not the words around it", async () => {
  const slot = await loadSlot("weather-slot");
  for (const [query, place] of [
    ["weather forecast paris", "paris"],
    ["weather forecast for paris", "paris"],
    ["how hot is it in phoenix", "phoenix"],
    ["snow forecast denver", "denver"],
    ["weather on saturday", "London"],
    ["will it rain tomorrow", "London"],
  ]) {
    let asked = null;
    await slot.execute(query, {
      fetch: async (url) => {
        asked ??= new URL(String(url)).searchParams.get("q");
        return { ok: false };
      },
    });
    assert.equal(asked, place, query);
  }
});
