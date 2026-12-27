// Explicit dated supplements: never extrapolate a lunar festival by month/day.
// India 2026: https://cag.gov.in/defence/new-delhi/en/page-defence-new-delhi-holidaylist
// US national Arbor Day: https://www.arborday.org/celebrate

// Calendars that list public holidays only leave out days people still count to. The number keeps a rule
// apart from another holiday on the same day, which it would replace.
let ruleCount = 0;
const everywhere = (countries, days) => countries.flatMap((calendar) =>
  Object.entries(days).map(([name, rule]) => ({ calendar, name, rule: `${rule} #${ruleCount += 1}` })));
const observances = [
  ...everywhere(["DE", "AT", "CH", "BE", "ES", "MX", "AR", "FR", "IT", "PT", "BR"], {
    "Shrove Monday": "easter -48", "Shrove Tuesday": "easter -47", "Ash Wednesday": "easter -46",
    "Palm Sunday": "easter -7", "Maundy Thursday": "easter -3", "Good Friday": "easter -2",
    "Easter Saturday": "easter -1", "Easter Sunday": "easter", "Easter Monday": "easter 1",
    "Ascension Day": "easter 39", "Pentecost": "easter 49", "Whit Monday": "easter 50", "Corpus Christi": "easter 60",
    "Epiphany": "01-06", "Candlemas": "02-02", "Valentine's Day": "02-14", "International Women's Day": "03-08",
    "Assumption": "08-15", "Halloween": "10-31", "All Saints' Day": "11-01", "All Souls' Day": "11-02",
    "Saint Nicholas": "12-06", "Immaculate Conception": "12-08", "Christmas Eve": "12-24", "New Year's Eve": "12-31",
  }),
  ...everywhere(["ES", "MX", "AR", "PT", "BR", "IT", "FR"], { "Holy Week": "easter -7" }),
  ...everywhere(["CO", "CL", "PE", "EC", "VE"], { "Mother's Day": "2nd sunday in May", "Father's Day": "3rd sunday in June" }),
  ...everywhere(["ES", "PT", "IT"], { "Father's Day": "03-19" }),
  ...everywhere(["DE"], { "Father's Day": "easter 39", "Harvest Festival": "1st sunday in October", "Children's Day": "06-01", "World Children's Day": "09-20", "Reformation Day": "10-31" }),
  ...everywhere(["AT", "BE"], { "Father's Day": "2nd sunday in June" }),
  ...everywhere(["AT"], { "Labour Day": "05-01" }),
  ...everywhere(["CH"], { "National Holiday": "08-01" }),
  ...everywhere(["FR"], { "Father's Day": "3rd sunday in June", "Grandmothers' Day": "1st sunday in March", "World Music Day": "06-21" }),
  ...everywhere(["ES"], { "Carnival": "easter -47", "Saint John": "06-24", "Holy Innocents' Day": "12-28" }),
  ...everywhere(["FR", "IT", "PT"], { "Carnival": "easter -47" }),
  ...everywhere(["MX"], { "Father's Day": "3rd sunday in June", "Children's Day": "04-30" }),
  ...everywhere(["AR"], { "Mother's Day": "3rd sunday in October", "Father's Day": "3rd sunday in June", "Children's Day": "3rd sunday in August", "Carnival": "easter -48" }),
  ...everywhere(["BR"], { "Children's Day": "10-12", "Teachers' Day": "10-15", "Saint John": "06-24" }),
  ...everywhere(["PT"], { "Children's Day": "06-01", "Lovers' Day": "02-14", "Saint John": "06-24" }),
  ...everywhere(["RU", "UA"], {
    "Old New Year": "01-14", "Valentine's Day": "02-14", "Maslenitsa": "orthodox -55", "Palm Sunday": "orthodox -7",
    "Orthodox Easter": "orthodox", "Radonitsa": "orthodox 9", "Pentecost": "orthodox 49", "Cosmonautics Day": "04-12",
    "Children's Day": "06-01", "Knowledge Day": "09-01", "Halloween": "10-31", "New Year's Eve": "12-31",
  }),
  ...everywhere(["RU"], {
    "Christmas Eve": "01-06", "Epiphany": "01-19", "Tatiana Day": "01-25", "Teachers' Day": "10-05",
    "Father's Day": "3rd sunday in October", "Mother's Day": "1st sunday before 12-01",
  }),
  ...everywhere(["UA"], {
    "Epiphany": "01-06", "Mother's Day": "2nd sunday in May", "Vyshyvanka Day": "3rd thursday in May",
    "Father's Day": "3rd sunday in June", "Teachers' Day": "1st sunday in October", "Saint Nicholas": "12-06", "Christmas Eve": "12-24",
  }),
  // The official Spring Festival holiday starts on the eve, so the festival's own day has a name of its own.
  ...everywhere(["CN"], {
    "Chinese New Year's Eve": "chinese 01-0-00", "Chinese New Year": "chinese 01-0-01", "Lantern Festival": "chinese 01-0-15",
    "Longtaitou Festival": "chinese 02-0-02", "Qixi Festival": "chinese 07-0-07", "Ghost Festival": "chinese 07-0-15",
    "Double Ninth Festival": "chinese 09-0-09", "Laba Festival": "chinese 12-0-08",
    "Lichun": "chinese 1-01 solarterm", "Lixia": "chinese 4-01 solarterm", "Liqiu": "chinese 7-01 solarterm", "Lidong": "chinese 10-01 solarterm",
    "Valentine's Day": "02-14", "Arbor Day": "03-12", "Mother's Day": "2nd sunday in May", "Father's Day": "3rd sunday in June",
    "Teachers' Day": "09-10", "Halloween": "10-31", "Christmas Eve": "12-24", "Christmas Day": "12-25", "New Year's Eve": "12-31",
  }),
];

export const supplementalHolidays = [
  ...observances,
  { calendar: "US", name: "Arbor Day", rule: "friday before 05-01" },
  // https://www.gob.mx/inafed/articulos/dia-de-muertos-tradicion-mexicana-que-trasciende-en-el-tiempo?os=a
  { calendar: "MX", name: "Day of the Dead", rule: "11-01 P2D" },
  ...Object.entries({
    "Holi": "03-04", "Ram Navami": "03-26", "Mahavir Jayanti": "03-31",
    "Buddha Purnima": "05-01", "Janmashtami": "09-04", "Dussehra": "10-20",
    "Deepavali": "11-08", "Guru Nanak's Birthday": "11-24",
    "Makar Sankranti": "01-14", "Pongal": "01-14", "Basant Panchami": "01-23",
    "Maha Shivratri": "02-15", "Holika Dahan": "03-03", "Ugadi": "03-19",
    "Gudi Padwa": "03-19", "Cheti Chand": "03-19", "Vaisakhi": "04-14", "Vishu": "04-14",
    "Onam": "08-26", "Raksha Bandhan": "08-28", "Ganesh Chaturthi": "09-14",
    "Karwa Chauth": "10-29", "Govardhan Puja": "11-09", "Bhai Duj": "11-11",
    "Chhath Puja": "11-15",
  }).map(([name, date]) => ({ calendar: "IN", name, rule: `2026-${date}` })),
  // Actual festival dates, not the multi-day court recess:
  // https://cdnbbsr.s3waas.gov.in/s3ec0490f1f4972d133619a60c30f3559e/uploads/2026/09/2026090138.pdf
  ...Object.entries({
    "Makar Sankranti": "01-14", "Pongal": "01-15", "Guru Gobind Singh's Birthday": "01-15",
    "Holi": "03-23", "Ram Navami": "04-15", "Mahavir Jayanti": "04-19",
    "Buddha Purnima": "05-20", "Raksha Bandhan": "08-17", "Janmashtami": "08-25",
    "Dussehra": "10-09", "Deepavali": "10-29", "Guru Nanak's Birthday": "11-14",
  }).map(([name, date]) => ({ calendar: "IN", name, rule: `2027-${date}` })),
  // https://www.timeanddate.com/holidays/india/ganesh-chaturthi
  { calendar: "IN", name: "Ganesh Chaturthi", rule: "2027-09-04" },
  // Additional regional observances from the calendar publisher:
  // https://www.timeanddate.com/holidays/india/2027
  ...Object.entries({
    "Basant Panchami": "02-11", "Maha Shivratri": "03-06", "Holika Dahan": "03-22",
    "Ugadi": "04-07", "Gudi Padwa": "04-07", "Cheti Chand": "04-07",
    "Vaisakhi": "04-14", "Vishu": "04-14", "Rath Yatra": "07-05", "Onam": "09-12",
    "Karwa Chauth": "10-18", "Govardhan Puja": "10-30", "Bhai Duj": "10-31", "Chhath Puja": "11-04",
  }).map(([name, date]) => ({ calendar: "IN", name, rule: `2027-${date}` })),
];

// Official correction published after the upstream data was compiled.
// https://pmo.govmu.org/CabinetDecision/2026/Highlights%20of%20Cabinet%20Meeting%20%20Friday%20%2022%20May%202026.pdf
export const correctedDates = { "MU|Ganesh Chaturthi|2026": "2026-09-15" };
