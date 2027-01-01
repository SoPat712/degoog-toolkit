// Every unit the converter knows: [size, singular, plural, reading at zero]. A size
// says how many of the measure's base unit make one of this unit, taken from the
// unit's definition (the SI, the 1959 yard and pound, the 231 cubic inch gallon,
// NIST SP 811). Only temperature scales need the fourth number: where they stand
// at the base unit's zero.
export const UNITS = {
  // In meters.
  length: {
    mm: [0.001, "Millimeter", "Millimeters"],
    cm: [0.01, "Centimeter", "Centimeters"],
    m: [1, "Meter", "Meters"],
    km: [1000, "Kilometer", "Kilometers"],
    in: [0.0254, "Inch", "Inches"],
    yd: [0.9144, "Yard", "Yards"],
    "ft-us": [1200 / 3937, "US Survey Foot", "US Survey Feet"],
    ft: [0.3048, "Foot", "Feet"],
    mi: [1609.344, "Mile", "Miles"],
    ly: [9460730472580800, "Light Year", "Light Years"],
  },
  // In square meters.
  area: {
    mm2: [0.000001, "Square Millimeter", "Square Millimeters"],
    cm2: [0.0001, "Square Centimeter", "Square Centimeters"],
    m2: [1, "Square Meter", "Square Meters"],
    ha: [10000, "Hectare", "Hectares"],
    km2: [1000000, "Square Kilometer", "Square Kilometers"],
    in2: [0.00064516, "Square Inch", "Square Inches"],
    yd2: [0.83612736, "Square Yard", "Square Yards"],
    ft2: [0.09290304, "Square Foot", "Square Feet"],
    ac: [4046.8564224, "Acre", "Acres"],
    mi2: [2589988.110336, "Square Mile", "Square Miles"],
  },
  // In kilograms.
  mass: {
    mcg: [1e-9, "Microgram", "Micrograms"],
    mg: [0.000001, "Milligram", "Milligrams"],
    g: [0.001, "Gram", "Grams"],
    kg: [1, "Kilogram", "Kilograms"],
    mt: [1000, "Metric Tonne", "Metric Tonnes"],
    oz: [0.028349523125, "Ounce", "Ounces"],
    lb: [0.45359237, "Pound", "Pounds"],
    st: [6.35029318, "Stone", "Stone"],
    t: [907.18474, "Ton", "Tons"],
  },
  // In litres. Spoons, cups, pints and gallons are the US customary ones.
  volume: {
    mm3: [0.000001, "Cubic Millimeter", "Cubic Millimeters"],
    cm3: [0.001, "Cubic Centimeter", "Cubic Centimeters"],
    ml: [0.001, "Millilitre", "Millilitres"],
    cl: [0.01, "Centilitre", "Centilitres"],
    dl: [0.1, "Decilitre", "Decilitres"],
    l: [1, "Litre", "Litres"],
    kl: [1000, "Kilolitre", "Kilolitres"],
    m3: [1000, "Cubic meter", "Cubic meters"],
    km3: [1e12, "Cubic kilometer", "Cubic kilometers"],
    krm: [0.001, "Kryddmått", "Kryddmått"],
    tsk: [0.005, "Tesked", "Teskedar"],
    msk: [0.015, "Matsked", "Matskedar"],
    kkp: [0.15, "Kaffekopp", "Kaffekoppar"],
    glas: [0.2, "Glas", "Glas"],
    kanna: [2.617, "Kanna", "Kannor"],
    tsp: [0.00492892159375, "Teaspoon", "Teaspoons"],
    Tbs: [0.01478676478125, "Tablespoon", "Tablespoons"],
    in3: [0.016387064, "Cubic inch", "Cubic inches"],
    "fl-oz": [0.0295735295625, "Fluid Ounce", "Fluid Ounces"],
    cup: [0.2365882365, "Cup", "Cups"],
    pnt: [0.473176473, "Pint", "Pints"],
    qt: [0.946352946, "Quart", "Quarts"],
    gal: [3.785411784, "Gallon", "Gallons"],
    ft3: [28.316846592, "Cubic foot", "Cubic feet"],
    yd3: [764.554857984, "Cubic yard", "Cubic yards"],
  },
  // In pieces.
  each: {
    ea: [1, "Each", "Each"],
    dz: [12, "Dozen", "Dozens"],
  },
  // In degrees Celsius.
  temperature: {
    C: [1, "degree Celsius", "degrees Celsius"],
    K: [1, "degree Kelvin", "degrees Kelvin", 273.15],
    F: [5 / 9, "degree Fahrenheit", "degrees Fahrenheit", 32],
    R: [5 / 9, "degree Rankine", "degrees Rankine", 491.67],
  },
  // In seconds. A year is the Julian year of 365.25 days, a month a twelfth of it.
  time: {
    ns: [1e-9, "Nanosecond", "Nanoseconds"],
    mu: [0.000001, "Microsecond", "Microseconds"],
    ms: [0.001, "Millisecond", "Milliseconds"],
    s: [1, "Second", "Seconds"],
    min: [60, "Minute", "Minutes"],
    h: [3600, "Hour", "Hours"],
    d: [86400, "Day", "Days"],
    week: [604800, "Week", "Weeks"],
    month: [2629800, "Month", "Months"],
    year: [31557600, "Year", "Years"],
  },
  digital: dataUnits("", ""),
  dataRate: dataUnits("/s", " per second"),
  // In parts per million.
  partsPer: {
    ppm: [1, "Part-per Million", "Parts-per Million"],
    ppb: [0.001, "Part-per Billion", "Parts-per Billion"],
    ppt: [0.000001, "Part-per Trillion", "Parts-per Trillion"],
    ppq: [1e-9, "Part-per Quadrillion", "Parts-per Quadrillion"],
  },
  // In meters per second.
  speed: {
    "m/s": [1, "Metre per second", "Metres per second"],
    "km/h": [1 / 3.6, "Kilometre per hour", "Kilometres per hour"],
    "m/h": [0.44704, "Mile per hour", "Miles per hour"],
    knot: [1852 / 3600, "Knot", "Knots"],
    "ft/s": [0.3048, "Foot per second", "Feet per second"],
  },
  // In seconds per meter.
  pace: {
    "min/km": [0.06, "Minute per kilometre", "Minutes per kilometre"],
    "s/m": [1, "Second per metre", "Seconds per metre"],
    "min/mi": [60 / 1609.344, "Minute per mile", "Minutes per mile"],
    "s/ft": [1 / 0.3048, "Second per foot", "Seconds per foot"],
  },
  // In pascals.
  pressure: {
    Pa: [1, "pascal", "pascals"],
    kPa: [1000, "kilopascal", "kilopascals"],
    MPa: [1000000, "megapascal", "megapascals"],
    hPa: [100, "hectopascal", "hectopascals"],
    bar: [100000, "bar", "bar"],
    atm: [101325, "standard atmosphere", "standard atmospheres"],
    mmHg: [133.322387415, "millimeter of mercury", "millimeters of mercury"],
    torr: [101325 / 760, "torr", "torr"],
    psi: [6894.757293168361, "pound per square inch", "pounds per square inch"],
    ksi: [6894757.293168361, "kilopound per square inch", "kilopounds per square inch"],
  },
  // In amperes.
  current: {
    A: [1, "Ampere", "Amperes"],
    mA: [0.001, "Milliampere", "Milliamperes"],
    kA: [1000, "Kiloampere", "Kiloamperes"],
  },
  // In volts.
  voltage: {
    V: [1, "Volt", "Volts"],
    mV: [0.001, "Millivolt", "Millivolts"],
    kV: [1000, "Kilovolt", "Kilovolts"],
  },
  // In watts. The horsepower is the mechanical one.
  power: {
    W: [1, "Watt", "Watts"],
    hp: [745.6998715822702, "Horsepower", "Horsepower"],
    mW: [0.001, "Milliwatt", "Milliwatts"],
    kW: [1000, "Kilowatt", "Kilowatts"],
    MW: [1000000, "Megawatt", "Megawatts"],
    GW: [1e9, "Gigawatt", "Gigawatts"],
  },
  // In reactive volt-amperes.
  reactivePower: {
    VAR: [1, "Volt-Ampere Reactive", "Volt-Amperes Reactive"],
    mVAR: [0.001, "Millivolt-Ampere Reactive", "Millivolt-Amperes Reactive"],
    kVAR: [1000, "Kilovolt-Ampere Reactive", "Kilovolt-Amperes Reactive"],
    MVAR: [1000000, "Megavolt-Ampere Reactive", "Megavolt-Amperes Reactive"],
    GVAR: [1e9, "Gigavolt-Ampere Reactive", "Gigavolt-Amperes Reactive"],
  },
  // In volt-amperes.
  apparentPower: {
    VA: [1, "Volt-Ampere", "Volt-Amperes"],
    mVA: [0.001, "Millivolt-Ampere", "Millivolt-Amperes"],
    kVA: [1000, "Kilovolt-Ampere", "Kilovolt-Amperes"],
    MVA: [1000000, "Megavolt-Ampere", "Megavolt-Amperes"],
    GVA: [1e9, "Gigavolt-Ampere", "Gigavolt-Amperes"],
  },
  // In joules. The calorie is the thermochemical one.
  energy: {
    Wh: [3600, "Watt-hour", "Watt-hours"],
    mWh: [3.6, "Milliwatt-hour", "Milliwatt-hours"],
    kWh: [3600000, "Kilowatt-hour", "Kilowatt-hours"],
    MWh: [3.6e9, "Megawatt-hour", "Megawatt-hours"],
    GWh: [3.6e12, "Gigawatt-hour", "Gigawatt-hours"],
    J: [1, "Joule", "Joules"],
    kJ: [1000, "Kilojoule", "Kilojoules"],
    kcal: [4184, "Calorie", "Calories"],
  },
  // In reactive volt-ampere hours.
  reactiveEnergy: {
    VARh: [1, "Volt-Ampere Reactive Hour", "Volt-Amperes Reactive Hour"],
    mVARh: [0.001, "Millivolt-Ampere Reactive Hour", "Millivolt-Amperes Reactive Hour"],
    kVARh: [1000, "Kilovolt-Ampere Reactive Hour", "Kilovolt-Amperes Reactive Hour"],
    MVARh: [1000000, "Megavolt-Ampere Reactive Hour", "Megavolt-Amperes Reactive Hour"],
    GVARh: [1e9, "Gigavolt-Ampere Reactive Hour", "Gigavolt-Amperes Reactive Hour"],
  },
  // In litres per second.
  volumeFlowRate: {
    "mm3/s": [0.000001, "Cubic Millimeter per second", "Cubic Millimeters per second"],
    "cm3/s": [0.001, "Cubic Centimeter per second", "Cubic Centimeters per second"],
    "ml/s": [0.001, "Millilitre per second", "Millilitres per second"],
    "cl/s": [0.01, "Centilitre per second", "Centilitres per second"],
    "dl/s": [0.1, "Decilitre per second", "Decilitres per second"],
    "l/s": [1, "Litre per second", "Litres per second"],
    "l/min": [1 / 60, "Litre per minute", "Litres per minute"],
    "l/h": [1 / 3600, "Litre per hour", "Litres per hour"],
    "kl/s": [1000, "Kilolitre per second", "Kilolitres per second"],
    "kl/min": [1000 / 60, "Kilolitre per minute", "Kilolitres per minute"],
    "kl/h": [1000 / 3600, "Kilolitre per hour", "Kilolitres per hour"],
    "m3/s": [1000, "Cubic meter per second", "Cubic meters per second"],
    "m3/min": [1000 / 60, "Cubic meter per minute", "Cubic meters per minute"],
    "m3/h": [1000 / 3600, "Cubic meter per hour", "Cubic meters per hour"],
    "km3/s": [1e12, "Cubic kilometer per second", "Cubic kilometers per second"],
    "tsp/s": [0.00492892159375, "Teaspoon per second", "Teaspoons per second"],
    "Tbs/s": [0.01478676478125, "Tablespoon per second", "Tablespoons per second"],
    "in3/s": [0.016387064, "Cubic inch per second", "Cubic inches per second"],
    "in3/min": [0.016387064 / 60, "Cubic inch per minute", "Cubic inches per minute"],
    "in3/h": [0.016387064 / 3600, "Cubic inch per hour", "Cubic inches per hour"],
    "fl-oz/s": [0.0295735295625, "Fluid Ounce per second", "Fluid Ounces per second"],
    "fl-oz/min": [0.0295735295625 / 60, "Fluid Ounce per minute", "Fluid Ounces per minute"],
    "fl-oz/h": [0.0295735295625 / 3600, "Fluid Ounce per hour", "Fluid Ounces per hour"],
    "cup/s": [0.2365882365, "Cup per second", "Cups per second"],
    "pnt/s": [0.473176473, "Pint per second", "Pints per second"],
    "pnt/min": [0.473176473 / 60, "Pint per minute", "Pints per minute"],
    "pnt/h": [0.473176473 / 3600, "Pint per hour", "Pints per hour"],
    "qt/s": [0.946352946, "Quart per second", "Quarts per second"],
    "gal/s": [3.785411784, "Gallon per second", "Gallons per second"],
    "gal/min": [3.785411784 / 60, "Gallon per minute", "Gallons per minute"],
    "gal/h": [3.785411784 / 3600, "Gallon per hour", "Gallons per hour"],
    "ft3/s": [28.316846592, "Cubic foot per second", "Cubic feet per second"],
    "ft3/min": [28.316846592 / 60, "Cubic foot per minute", "Cubic feet per minute"],
    "ft3/h": [28.316846592 / 3600, "Cubic foot per hour", "Cubic feet per hour"],
    "yd3/s": [764.554857984, "Cubic yard per second", "Cubic yards per second"],
    "yd3/min": [764.554857984 / 60, "Cubic yard per minute", "Cubic yards per minute"],
    "yd3/h": [764.554857984 / 3600, "Cubic yard per hour", "Cubic yards per hour"],
  },
  // In lux.
  illuminance: {
    lx: [1, "Lux", "Lux"],
    "ft-cd": [1 / 0.09290304, "Foot-candle", "Foot-candles"],
  },
  // In hertz.
  frequency: {
    mHz: [0.001, "millihertz", "millihertz"],
    Hz: [1, "hertz", "hertz"],
    kHz: [1000, "kilohertz", "kilohertz"],
    MHz: [1000000, "megahertz", "megahertz"],
    GHz: [1e9, "gigahertz", "gigahertz"],
    THz: [1e12, "terahertz", "terahertz"],
    rpm: [1 / 60, "rotation per minute", "rotations per minute"],
    "deg/s": [1 / 360, "degree per second", "degrees per second"],
    "rad/s": [1 / (2 * Math.PI), "radian per second", "radians per second"],
  },
  // In radians.
  angle: {
    rad: [1, "radian", "radians"],
    deg: [Math.PI / 180, "degree", "degrees"],
    grad: [Math.PI / 200, "gradian", "gradians"],
    arcmin: [Math.PI / 10800, "arcminute", "arcminutes"],
    arcsec: [Math.PI / 648000, "arcsecond", "arcseconds"],
  },
};

function dataUnits(suffix, words) {
  const bits = {};
  const bytes = {};
  const add = (symbol, name, size) => {
    const [bit, byte] = name ? [`${name}bit`, `${name}byte`] : ["Bit", "Byte"];
    bits[`${symbol}b${suffix}`] = [size, bit + words, `${bit}s${words}`];
    bytes[`${symbol}B${suffix}`] = [size * 8, byte + words, `${byte}s${words}`];
  };
  const decimal = ["", "Kilo", "Mega", "Giga", "Tera", "Peta", "Exa"];
  const binary = ["", "Kibi", "Mebi", "Gibi", "Tebi", "Pebi", "Exbi"];
  ["", "K", "M", "G", "T", "P", "E"].forEach((symbol, power) => {
    add(symbol, decimal[power], 1000 ** power);
    if (power) add(`${symbol}i`, binary[power], 1024 ** power);
  });
  return { ...bits, ...bytes };
}

export function convertAmount(amount, [fromSize, , , fromZero = 0], [toSize, , , toZero = 0]) {
  const result = ((amount - fromZero) * fromSize) / toSize + toZero;
  // Between scales with different zeros, 5.7e-14 is rounding noise around 0.
  return fromZero === toZero ? result : Math.round(result * 1e9) / 1e9 + 0;
}

// Display symbols where the converter's codes read poorly: degree signs, and
// "t" for the metric tonne (the converter's "t" is the US short ton, shown as
// "ton"). Codes themselves stay as they are for conversion.
const UNIT_SYMBOLS = { C: "°C", F: "°F", R: "°R", mt: "t", t: "ton", "m/h": "mph", "fl-oz": "fl oz", pnt: "pt", Tbs: "tbsp" };

export const unitSymbol = (code) => UNIT_SYMBOLS[code] ?? code;

// One number style everywhere (answer, equation, tiles): six significant
// digits, grouped, without padding zeros, so 1234567890 B reads 1.23457 GB in
// each place. Whole digits are never rounded away (1,234,567,890), and only
// extreme magnitudes switch to exponent form.
export function formatNumber(value) {
  const magnitude = Math.abs(value);
  if (value !== 0 && (magnitude < 0.000001 || magnitude >= 1e15)) {
    return value.toExponential(5).replace(/\.?0+e/, "e").replace("e+", "e");
  }
  if (magnitude < 1) return value.toLocaleString("en-US", { maximumSignificantDigits: 6 });
  const wholeDigits = Math.floor(Math.log10(magnitude)) + 1;
  return value.toLocaleString("en-US", { maximumFractionDigits: Math.max(0, 6 - wholeDigits) });
}

// The amount field holds the typed value, grouped but not rounded; an amount too
// small for ten decimals would read 0.
export function formatAmount(value) {
  if (value !== 0 && Math.abs(value) < 0.000001) return String(value);
  return value.toLocaleString("en-US", { maximumFractionDigits: 10 });
}
