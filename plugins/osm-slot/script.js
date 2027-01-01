/**
 * This file is deprecated, please don't maintain it.
 * It's only here for old degoog versions and old themes, and not for long!
 * The one you want is index.jsx
 *
 * We plan on removing the old extension system in March 2027, this file can go then.
 */
// Places' card runtime (card.js, ~40 KB) loads only once a Places card is
// on the page, so searches without one skip it. Cards can arrive after results
// stream in, so the page is watched until the first one shows up.
(function () {
  var CARD = ".places-wrap, .places-geo-btn, .places-card[data-place-card], .places-tile-map, [data-hours-toggle], .places-today-hours[data-hours-by-day]";
  var attempts = 0;

  // One watcher serves all toolkit plugins: what a search adds is looked
  // through once, not once per plugin. Every plugin has this same copy.
  function watch() {
    (globalThis.degoogToolkitCards ||= makeWatcher())(CARD, load);
  }

  function makeWatcher() {
    var waiting = [];
    var has = (node, card) => node.matches(card) || node.querySelector(card);
    var observer = new MutationObserver((records) => {
      var any = waiting.map((entry) => entry.card).join();
      var found = new Set();
      records.forEach((record) => record.addedNodes.forEach((node) => {
        // Cards are never inside a result, and a search adds hundreds of those.
        if (node.nodeType !== 1 || node.matches(".result-item, .image-card, .video-card") || !has(node, any)) return;
        waiting.forEach((entry) => has(node, entry.card) && found.add(entry));
      }));
      waiting = waiting.filter((entry) => !found.has(entry));
      if (!waiting.length) observer.disconnect();
      found.forEach((entry) => entry.load());
    });
    return (card, load) => {
      waiting.push({ card, load });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    };
  }

  function load() {
    // Browsers cache a failed module fetch per URL, so a retry varies it.
    var url = attempts ? "./card.js?retry=" + attempts : "./card.js";
    attempts += 1;
    import(url).catch(function (error) {
      console.warn("[osm-slot] card script failed to load", error);
      watch(); // try again when the next card is added
    });
  }

  if (document.querySelector(CARD)) load();
  else watch();
})();
