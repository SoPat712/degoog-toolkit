// Reads a sum into a function. It knows numbers, names, calls and + - * / ^ ! and nothing else, so what somebody
// types can never run as code.
const TOKEN = /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z_]\w*|\S/gi;
const SUMS = { "+": (a, b) => a + b, "-": (a, b) => a - b };
const PRODUCTS = { "*": (a, b) => a * b, "/": (a, b) => a / b };

export function factorial(value) {
  if (!Number.isInteger(value) || value < 0) return NaN;
  if (value > 170) return Infinity;
  let result = 1;
  for (let i = 2; i <= value; i++) result *= i;
  return result;
}

/** `evaluate` takes the values of the names in `symbols`. Throws on anything that isn't a whole sum. */
export function parseSum(text, functions) {
  const tokens = text.match(TOKEN) ?? [];
  const symbols = new Set();
  let at = 0;

  const fail = () => { throw new Error(`Unexpected "${tokens[at] ?? "end"}"`); };
  const take = (sign) => tokens[at] === sign && Boolean(++at);
  const expect = (sign) => take(sign) || fail();

  const chain = (operators, next) => {
    let left = next();
    while (Object.hasOwn(operators, tokens[at] ?? "")) {
      const operate = operators[tokens[at++]];
      const before = left;
      const right = next();
      left = (names) => operate(before(names), right(names));
    }
    return left;
  };
  const sum = () => chain(SUMS, () => chain(PRODUCTS, signed));

  const signed = () => {
    if (take("+")) return signed();
    if (!take("-")) return power();
    const value = signed();
    return (names) => -value(names);
  };

  const power = () => {
    const base = withFactorials(single());
    if (!take("^")) return base;
    const exponent = signed();
    return (names) => base(names) ** exponent(names);
  };

  const withFactorials = (value) => (take("!") ? withFactorials((names) => factorial(value(names))) : value);

  const single = () => {
    if (take("(")) {
      const inside = sum();
      expect(")");
      return inside;
    }
    const token = tokens[at] ?? "";
    if (/^[a-z_]/i.test(token)) {
      at++;
      return take("(") ? call(token) : variable(token);
    }
    const number = Number(token);
    if (!/^[\d.]/.test(token) || !Number.isFinite(number)) fail();
    at++;
    return () => number;
  };

  const variable = (name) => {
    symbols.add(name);
    return (names) => {
      if (!Object.hasOwn(names, name)) throw new Error(`Nothing is called "${name}"`);
      return names[name];
    };
  };

  const call = (name) => {
    if (!Object.hasOwn(functions, name)) throw new Error(`No function is called "${name}"`);
    const values = [];
    if (!take(")")) {
      do values.push(sum()); while (take(","));
      expect(")");
    }
    return (names) => functions[name](...values.map((value) => value(names)));
  };

  const evaluate = sum();
  if (at < tokens.length) fail();
  return { symbols: [...symbols], evaluate };
}
