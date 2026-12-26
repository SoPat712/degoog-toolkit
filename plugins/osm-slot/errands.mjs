// "Where can I buy stamps near me" asks for a kind of place without naming it.
// This table knows which kind sells the thing or does the job. A search must
// match an entry from start to end, so anything unlisted ("a ps5", "stamps
// online", "gas for my lawn mower") gets no card. Only things people walk in for
// are listed, not what is mostly bought online.

const GET = "(?:buy|purchase|get|find|pick up|grab)";
const goods = (names) => new RegExp(`^${GET} (?:(?:some|a|an|the|any|more|fresh|cheap|local) )*(?:${names})$`);
const job = (phrases) => new RegExp(`^(?:${phrases})$`);
const FIXED = "(?:fixed|repaired|serviced|tuned up|looked at)";

// The kind is a name HERE_CATEGORY_MAP (index.js) has category ids for.
const ERRANDS = [
  ["post office", goods("(?:postage |postal )?stamps?|postage")],
  ["post office", job("(?:mail|send|post|ship|drop off) (?:a |my |the )?(?:mail|letters?|parcels?|packages?|postcards?)")],
  ["pharmacy", goods("(?:(?:cold|cough|flu|allergy|pain|stomach) )?(?:medicines?|medication|meds)|cough syrup|pain ?killers?|aspirin|ibuprofen|paracetamol|tylenol|(?:morning after|plan b) pill|plan b|emergency contraception")],
  ["pharmacy", job("(?:get|fill|pick up) (?:a |my )?prescriptions?(?: filled)?|get (?:a |my )?(?:flu|covid|tetanus) (?:shot|jab|vaccine|booster)")],
  ["supermarket", goods("groceries|milk|bread|eggs|butter|fruit|vegetables|veggies|fruit and vegetables")],
  ["gas station", goods("gas|gasoline|petrol|diesel|fuel")],
  ["gas station", job("(?:fill up|refuel|gas up)(?: my (?:car|tank))?|fill (?:up )?my tank")],
  ["ev charging", job("(?:charge|plug in) (?:my |an? )?(?:car|ev|electric (?:car|vehicle)|tesla)")],
  ["atm", goods("cash")],
  ["atm", job("(?:withdraw|take out) (?:some )?(?:cash|money)")],
  ["currency exchange", goods("foreign currency")],
  ["currency exchange", job("(?:exchange|change) (?:some |my |foreign )?(?:money|currency|cash)")],
  ["haircut", goods("hair ?cut|trim")],
  ["haircut", job("(?:get )?my hair (?:cut|done|colou?red|dyed)")],
  ["nail salon", job("get my nails done|get (?:a )?(?:manicure|pedicure)")],
  ["key cutting", job("(?:get|have) (?:a |my |some |the )?(?:(?:house|car|spare|door|duplicate) )?keys? (?:cut|copied|made|duplicated)|(?:cut|copy|duplicate) (?:a |my )?(?:(?:house|car|spare) )?keys?|get a spare key")],
  ["passport photos", job("(?:get|take|have) (?:a |my |some )?passport (?:photos?|pictures?)(?: (?:taken|done|made))?")],
  // Exchange cages for gas bottles stand outside hardware stores.
  ["hardware store", goods("propane(?: tanks?| gas)?")],
  ["hardware store", job("(?:refill|fill|exchange|swap) (?:up )?(?:a |my |the )?propane(?: tanks?)?|get (?:a |my |the )?propane tanks? (?:re)?filled")],
  ["florist", goods("flowers|bouquet(?: of flowers)?|roses")],
  ["bike shop", job(`(?:get )?my (?:bike|bicycle)(?: (?:tire|tyre|chain|brakes))? ${FIXED}|(?:fix|repair) my (?:bike|bicycle)`)],
  ["car wash", job("(?:get )?my car washed|wash my car|get (?:a )?car wash")],
  ["car repair", job(`(?:get )?my (?:car|brakes) ${FIXED}|get an? oil change|(?:get )?my oil changed`)],
  ["tire shop", job(`(?:get )?(?:my |a |some )?(?:flat )?(?:tires?|tyres?) (?:${FIXED}|changed|replaced|rotated|patched)`)],
  ["laundromat", job("(?:do|wash) (?:my |some )?(?:laundry|clothes)|(?:get )?(?:my |a )?(?:clothes|suit|dress|coat|jacket|shirts?) dry ?cleaned")],
  ["tailor", job("(?:get )?(?:my |a |some )?(?:clothes|dress|suit|pants|trousers|jeans|skirt|jacket) (?:altered|hemmed|tailored|shortened)")],
  ["tattoo shop", job("get (?:a |my )?(?:tattoo|piercing|(?:ears?|nose) pierced)")],
  ["print shop", job("(?:print|photocopy|copy|scan|fax) (?:some |a |my )?(?:documents?|pdf|papers?|flyers?|something)|(?:make|get) (?:some )?(?:photo)?copies|(?:get )?(?:something|(?:a |my |some )?documents?) printed|send a fax")],
  ["phone repair", job(`(?:get )?my (?:cracked |broken )?(?:i?phone|cell ?phone|mobile)(?: screen)? (?:${FIXED}|replaced)`)],
  ["mobile phone store", goods("(?:prepaid )?sim cards?")],
  ["optician", job("get (?:an? )?eye (?:test|exam)|(?:get )?my eyes (?:tested|checked|examined)|(?:get )?my glasses (?:fixed|repaired|adjusted)")],
  ["blood donation center", job("(?:donate|give) blood")],
  ["recycling center", job("recycle (?:my |some |old )*(?:batteries|bottles|cans|glass|cardboard|paper|plastic|electronics|metal)")],
  ["public restroom", job("(?:use (?:the|a)|go to the|find a) (?:public )?(?:bathroom|restroom|toilet|washroom|loo)")],
  ["parking", job("park(?: (?:my|the|a) car)?|find parking")],
  ["restaurants", job("eat|get something to eat|(?:have|get|eat) (?:lunch|dinner)")],
];

const QUESTION_RE = /^where (?:(?:can|could|do|should) (?:i|you|we|one)|to) (?:go to )?(.+)$/;
// Without "where" the words fit many other searches ("get gas", "best place to
// buy flowers"), so these also need a place or "near me".
const REQUEST_RE = new RegExp(`^(?:(?:the |a )?(?:(?:best|good|nearest|closest|cheapest) )?places? to )(.+)$|^(${GET} .+)$`);
const NEAR_ME_RE = / (?:near ?by|near(?:est)? (?:me|us|here|my location)|close ?by|close to (?:me|here)|around (?:me|here|town)|in (?:town|my (?:area|town|city|neighbou?rhood))|locally)$/;
const WHEN_RE = / (?:(?:that(?:'s| is| are) )?open(?: (?:now|today|late|tonight))?|(?:right )?now|today|tonight|tomorrow|this (?:morning|afternoon|evening|weekend)|(?:late )?at night|on (?:mon|tues|wednes|thurs|fri|satur|sun)days?)$/;
const PLACE_RE = /^(.+?) (near|close to|around|in|at|by) (.+)$/;
// "In bulk" and "in Minecraft" share the shape of "in Boston".
const NOT_A_PLACE_RE = /^(?:bulk|cash|person|stores?|stock|advance|time|general|the (?:game|wild|sims.*)|an? .+|(?:gta|minecraft|roblox|fortnite|terraria|valheim|palworld|skyrim|fallout|stardew|animal crossing|red dead|rdr|zelda|botw|totk|elden ring|cyberpunk|pok[eé]mon|runescape|osrs|wow|baldur|bg3|bloxburg|brookhaven|schedule|project zomboid|dayz|starfield|hogwarts|sims|genshin|hay day|persona \d|the last of us|dead island)\b.*)$/;

/**
 * Reads "where can I get my keys cut in Boston" as
 * { kind: "key cutting", locationText: "Boston", relation: "in" }, or null when
 * the search isn't an errand from the table.
 */
export function readErrand(rawQuery) {
  const query = String(rawQuery || "").replace(/’/g, "'");
  const question = QUESTION_RE.exec(query.toLowerCase());
  const request = question ? null : REQUEST_RE.exec(query.toLowerCase());
  let phrase = question?.[1] || request?.[1] || request?.[2];
  if (!phrase) return null;

  let isNearMe = false;
  const stripTail = () => {
    for (let before = null; before !== phrase;) {
      before = phrase;
      phrase = phrase.replace(WHEN_RE, "");
      const nearby = phrase.replace(NEAR_ME_RE, "");
      if (nearby !== phrase) isNearMe = true;
      phrase = nearby;
    }
  };
  stripTail();

  const place = PLACE_RE.exec(phrase);
  let locationText = null;
  if (place) {
    if (NOT_A_PLACE_RE.test(place[3])) return null;
    // Cut from the original so the name keeps its capitals.
    const start = query.toLowerCase().indexOf(` ${place[2]} ${place[3]}`) + place[2].length + 2;
    locationText = query.slice(start, start + place[3].length).replace(/[,.]+$/, "");
    phrase = place[1];
    stripTail();
  }
  // "Where can I find bread" is as likely about a game or a shop's shelves.
  if ((!question || /^find\b/.test(phrase)) && !locationText && !isNearMe) return null;

  const kind = ERRANDS.find(([, wording]) => wording.test(phrase))?.[0];
  return kind ? { kind, locationText, relation: place?.[2] || null } : null;
}

export const ERRAND_KINDS = [...new Set(ERRANDS.map(([kind]) => kind))];
