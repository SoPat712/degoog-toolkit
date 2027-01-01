import { UNITS, convertAmount } from "./units.client.js";

export { UNITS };

const MEASURES = new Map(
  Object.entries(UNITS).flatMap(([measure, units]) => Object.keys(units).map((code) => [code, measure])),
);

function measureOf(code) {
  const measure = MEASURES.get(code);
  if (!measure) throw new Error(`Unsupported unit ${code}`);
  return measure;
}

// convert(5).from("mi").to("km"), convert().describe("km"), convert().measures()
export default function convert(amount) {
  return {
    from: (from) => ({
      to(to) {
        const units = UNITS[measureOf(from)];
        if (!units[to]) throw new Error(`Cannot convert ${from} to ${to}`);
        return convertAmount(amount, units[from], units[to]);
      },
    }),
    measures: () => Object.keys(UNITS),
    possibilities: (measure) => Object.keys(UNITS[measure]),
    describe(code) {
      const measure = measureOf(code);
      const [, singular, plural] = UNITS[measure][code];
      return { abbr: code, measure, singular, plural };
    },
  };
}
