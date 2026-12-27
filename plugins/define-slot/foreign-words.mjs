// Asked what they mean, these words want a translation ("que veut dire because"), and the Translate card answers
// that. Two cards for one question would only repeat each other.

// Letters only English puts together: "thoughtful", "happiness", "recently".
export const ENGLISH_LOOKING_RE = /ough|ght|(?:ally|tely|ntly|ably|ness|eful|rful)$/i;

export const TRANSLATED_WORDS = new Set(`
  the you your yours yourself my myself is are were was of and with how what where when please help better never love
  hello thank thanks good this that have has had been from they she he his her him why who always because would should
  could which them their there then about break every some someone something nothing everything nevertheless get well
  soon want need know think make take look feel happy birthday day today tomorrow time people world we us our not no do
  does did will for all one here down over again back away right really sorry leg piece cake hit road

  ich du wir ihr und ist sind nicht kein hallo danke guten gute sehr mir mich dir dich von haben
  yo nosotros soy qué quién hola gracias muy bien más está estoy cómo buenos buenas días noches mucho quiero
  je tu nous vous elles suis pas bonjour merci très bien moi toi votre notre tout être avoir
  io lui lei noi voi loro sono sei ciao grazie molto bene più questo questa
  eu você vocês nós são não obrigado obrigada muito bem mais estou olá isso
`.trim().split(/\s+/));
