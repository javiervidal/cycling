// What the mouth does while somebody talks: from the text and the time of each letter to a shape at any moment. The times are the
// ones ElevenLabs gives with the audio (`alignment` of its /with-timestamps answers): { characters: ['H', 'i'],
// character_start_times_seconds: [0, 0.08], character_end_times_seconds: [0.08, 0.2] }.

// Shapes of the mouth, for mouth.js: [open, in half-widths of the mouth; how much of the lips part, 0..1; how much they pucker, 0..1].
export const SHAPES = {
  rest: [0, 0.8, 0], closed: [-0.08, 0.8, 0.05],   // below 0: pressed together, whatever sounds next to them
  a: [0.55, 0.76, 0.04], uh: [0.42, 0.7, 0.06], e: [0.38, 0.82, 0], i: [0.24, 0.88, 0], o: [0.46, 0.62, 0.24], u: [0.26, 0.55, 0.34],
  l: [0.16, 0.7, 0.04], s: [0.09, 0.78, 0], sh: [0.13, 0.62, 0.2], k: [0.14, 0.7, 0.03], r: [0.13, 0.64, 0.14], f: [0.07, 0.7, 0.04],
};

// Letters to shapes, by language: the first rule that fits at each place. No shapes = silent. Close enough for a cartoon mouth.
const RULES = {
  en: [
    [/you/y, 'i u'], [/th/y, 'l'], [/sh|ch|tch|j/y, 'sh'], [/wh|w|qu/y, 'u'], [/ph|f|v/y, 'f'], [/[mbp]+/y, 'closed'],
    [/igh/y, 'a i'], [/gh/y, ''], [/oo|ew|ou(?=ld)|ue(?![a-z])/y, 'u'], [/ow|ou/y, 'a u'], [/oa|aw|au/y, 'o'], [/oi|oy/y, 'o i'],
    [/ee|ea/y, 'i'], [/ai|ay|ei|ey|a(?=[^aeiouwy\W]e(?![a-z]))/y, 'e i'],
    [/i(?=[^aeiouwy\W]e(?![a-z]))/y, 'a i'], [/o(?=[^aeiouwy\W]e(?![a-z]))/y, 'o u'], [/u(?=[^aeiouwy\W]e(?![a-z]))/y, 'u'],
    [/(?<=[a-z]{2})e(?=(s|d)?(?![a-z]))/y, ''], [/i(?![a-z])(?<![a-z]i)/y, 'a i'], [/y(?![a-z])(?<=[a-z]{3})|y/y, 'i'],
    [/a/y, 'a'], [/e/y, 'e'], [/i/y, 'i'], [/o/y, 'o'], [/u/y, 'uh'],
    [/[ldtn]+/y, 'l'], [/c(?=[eiy])|[szx]+/y, 's'], [/[ckgq]+/y, 'k'], [/r+/y, 'r'],
  ],
  es: [
    [/h/y, ''], [/ch|ll|ñ|y(?=[a-zñ])/y, 'sh'], [/qu(?=[ei])|gu(?=[ei])/y, 'k'], [/[mbpv]+/y, 'closed'], [/f/y, 'f'],
    [/a/y, 'a'], [/e/y, 'e'], [/[iy]/y, 'i'], [/o/y, 'o'], [/[uw]/y, 'u'],
    [/[ldtn]+/y, 'l'], [/c(?=[ei])|[szx]+/y, 's'], [/[ckgjq]+/y, 'k'], [/r+/y, 'r'],
  ],
};

const REST = 0.06;    // how much the mouth wants to be closed all the time: what is left when no letter sounds
const LIPS = 3;       // how much more m, b and p count than the rest: the lips have to meet
const REACH = 3;      // how far a letter counts, in times its spread

export class Speech {
  constructor({ characters, character_start_times_seconds: from, character_end_times_seconds: to }, language = 'en') {
    const rules = RULES[language];
    if (!rules) throw new Error(`No rules for the mouth in “${language}”`);
    // Without accents, one letter per character, so that places in the text stay the same.
    const text = characters.map((c) => (c.toLowerCase() === 'ñ' ? 'ñ' : c.toLowerCase().normalize('NFD')[0] ?? ' ')).join('');
    this.keys = [];
    this.duration = to.at(-1) ?? 0;
    for (let i = 0; i < text.length;) {
      let length = 1, shapes = '';
      for (const [rule, names] of rules) {
        rule.lastIndex = i;
        const found = rule.exec(text);
        if (found) { length = found[0].length; shapes = names; break; }
      }
      const names = shapes.split(' ').filter(Boolean), start = from[i], each = (to[i + length - 1] - start) / names.length;
      names.forEach((name, k) => this.keys.push({ name, at: start + (k + 0.5) * each, spread: Math.min(Math.max(0.65 * each, 0.045), 0.12) }));
      i += length;
    }
  }

  // The shape of the mouth t seconds into the speech: the average of the letters around, each one counting less the further it is.
  at(t) {
    const { keys } = this, sum = SHAPES.rest.map((v) => v * REST);
    let total = REST, low = 0, high = keys.length;
    while (low < high) { const mid = (low + high) >> 1; if (keys[mid].at < t - 0.12 * REACH) low = mid + 1; else high = mid; }
    for (let i = low; i < keys.length && keys[i].at < t + 0.12 * REACH; i++) {
      const { name, at, spread } = keys[i], x = (t - at) / spread;
      if (Math.abs(x) > REACH) continue;
      const weight = Math.exp(-x * x) * (name === 'closed' ? LIPS : 1);
      total += weight;
      SHAPES[name].forEach((v, k) => { sum[k] += weight * v; });
    }
    const [open, part, pucker] = sum.map((v) => v / total);
    return [Math.max(0, open - 0.03) * 1.1, part, pucker];   // almost closed is closed
  }
}

// Times for a text that has no voice yet, at an ordinary pace.
export function guessTimes(text) {
  const characters = [...text], from = [], to = [];
  let t = 0;
  for (const c of characters) {
    from.push(t);
    t += /[.!?…:]/.test(c) ? 0.4 : /[,;]/.test(c) ? 0.22 : /\s/.test(c) ? 0.03 : 0.068;
    to.push(t);
  }
  return { characters, character_start_times_seconds: from, character_end_times_seconds: to };
}
