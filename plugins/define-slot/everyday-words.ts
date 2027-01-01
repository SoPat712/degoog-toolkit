// Words nobody needs explained, and ordinary words better known as the name of
// a product. "what is love", "meaning of life" and "what is windows" are about
// the thing itself (a song, a big question, an app), so a dictionary entry is
// no answer. Requests about the word ("define love", "love definition") don't
// look here.
export const EVERYDAY_WORDS = new Set(`
  love life death birth happiness sadness joy peace hope faith grace trust truth lie lies good evil bad
  beauty freedom liberty justice success failure luck dream dreams soul spirit mind heart god gods jesus
  heaven hell religion prayer bible church angel angels devil sin war art music dance poetry science history
  math maths english spanish french german chinese japanese language culture nature fashion power wealth
  money work job career business family friend friends friendship marriage wedding divorce romance dating
  relationship sex gender porn kiss kissing lust anger fear hate pain sleep health exercise knowledge
  education leadership design marketing management writing reading learning thinking reality society

  water fire air earth light darkness sun moon star stars sky space rain snow wind ice cloud clouds thunder
  lightning sea ocean river lake mountain beach island tree trees flower flowers rose roses grass animal
  animals dog dogs cat cats bird birds fish horse cow pig bear lion tiger wolf snake spider butterfly
  gold silver diamond diamonds wood metal glass plastic paper gas oil

  food bread milk cheese butter egg eggs meat beef pork chicken steak ham bacon rice pasta pizza burger soup
  salad sugar salt pepper honey coffee tea beer wine water juice soda chocolate cake candy fruit apple apples
  banana lemon potato tomato onion garlic corn breakfast lunch dinner

  house home room kitchen bathroom bed door window table chair car cars truck bus train plane bike boat road
  street city country world state school college university hospital hotel store shop phone computer internet
  email app apps website tv television radio camera video game games football soccer baseball basketball hockey
  golf tennis movie film song songs book toy toys gift money price

  man men woman women boy boys girl girls baby child children kid kids people person mother father mom dad
  parent parents brother sister son daughter wife husband king queen doctor teacher police president

  body head face eye eyes hair skin hand hands foot feet leg arm mouth nose ear ears tooth teeth blood bone bones

  color colors colour colours rainbow rainbows tears tattoo tattoos red blue green yellow pink purple orange black white brown grey gray
  number numbers letter letters name names word words sound shape size

  today tomorrow yesterday tonight now time date day week month year morning night afternoon evening weekend
  monday tuesday wednesday thursday friday saturday sunday january february march april may june july august
  september october november december spring summer autumn fall winter birthday holiday christmas easter
  halloween thanksgiving

  up down on off in out here there this that it he she new old next last first best better worse wrong right
  left real fake true false hot cold cool big small free open closed popular trending happening going
  cooking poppin popping playing coming showing

  windows word excel access outlook teams edge office chrome safari canvas target gap subway shell oracle amazon
  python java ruby rust swift go git node react angular flask docker spark unity steam epic origin twitch
  slack notion discord signal telegram zoom threads medium snap tinder bumble hinge indeed square stripe uber
  echo alexa kindle switch android gemini copilot cursor meta prime peacock max sling google twitter facebook
  sonic wish chime affirm hopper flutter bash lemonade frozen wicked saw joker her us
`.trim().split(/\s+/));
