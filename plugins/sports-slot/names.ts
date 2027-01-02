export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Hundreds of team and league names, compared with every search and always the
// same: each is normalized once.
const aliasTexts = new Map();

export function aliasText(alias) {
  let text = aliasTexts.get(alias);
  if (text === undefined) aliasTexts.set(alias, (text = normalizeText(alias)));
  return text;
}

export function normalizeSoccerName(value) {
  return normalizeText(value)
    .replace(
      /\b(fc|cf|ac|afc|sc|club|de|the|sv|fk|as|ss|saint|saint germain)\b/g,
      " ",
    )
    .trim()
    .replace(/\s+/g, " ");
}
