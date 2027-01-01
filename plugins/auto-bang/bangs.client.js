const HIDDEN = ["autobang", "gif"];

/** What is typed after the "!", or null when it isn't a bang (any more). */
export const typedBang = (value) => /^!([^ ]*)$/.exec(value)?.[1].toLowerCase() ?? null;

function rank(typed, { trigger, name, aliases }) {
  const words = [trigger, name, ...(aliases ?? [])].map((word) => word.toLowerCase());
  const [bang, title, ...others] = words;
  if (bang === typed) return 0;
  if (others.includes(typed)) return 1;
  if (bang.startsWith(typed)) return 10 + bang.length;

  const begun = others.filter((alias) => alias.startsWith(typed));
  if (begun.length) return 20 + Math.min(...begun.map((alias) => alias.length));
  if (title.startsWith(typed)) return 30 + title.length;
  if (bang.includes(typed)) return 50 + bang.indexOf(typed) + bang.length;
  if (title.includes(typed)) return 70 + title.indexOf(typed) + title.length;
  return Infinity;
}

export function findBangs(typed, commands, most) {
  const shown = commands.filter(({ trigger }) => !HIDDEN.includes(trigger.toLowerCase()));
  if (!typed) return shown.slice(0, most);
  return shown
    .map((command) => ({ command, place: rank(typed, command) }))
    .filter(({ place }) => place < Infinity)
    .sort((a, b) => a.place - b.place)
    .slice(0, most)
    .map(({ command }) => command);
}

/** The instance's bangs and how many of them to list. */
export function bangSource(api) {
  const source = {
    commands: null,
    most: 6,
    async load() {
      const [settings, answer] = await Promise.all([
        api("settings"),
        fetch(`${window.__DEGOOG_BASE_URL__ || ""}/api/commands`, { cache: "no-store" }),
      ]);
      if (!answer.ok) throw new Error(`The list of commands answered ${answer.status}`);
      source.most = settings.maxSuggestions;
      source.commands = (await answer.json()).commands;
    },
  };
  return source;
}
