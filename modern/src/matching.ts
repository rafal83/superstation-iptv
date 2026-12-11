/** Names as they are compared: without accents or capitals. */
export const norm = (s: string) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
const tokens = (name: string) => norm(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** 0: the very name, 1: it starts with what is typed, 2: each word starts one of its words, 3: found inside, 4: found another way. */
export function matchRank(name: string, whole: string, words: string[]): number {
  const n = norm(name); if (n === whole) return 0; if (n.startsWith(whole)) return 1;
  if (!words.every(word => n.includes(word))) return 4;
  const parts = tokens(name); return words.every(word => parts.some(part => part.startsWith(word))) ? 2 : 3;
}
/** Letters added, missing, replaced or swapped between two words, up to `limit`; above it, only that it is above. */
export function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const line = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      let value = Math.min(last[j] + 1, line[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, before[j - 2] + 1);
      line[j] = value; if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    before = last; last = line;
  }
  return last[b.length];
}
const slips = (word: string) => word.length < 4 ? 0 : word.length < 8 ? 1 : 2;
/** Finds the names a misspelt search meant. Only the words of the catalogue are compared, once each, so it stays quick on a large one. */
export function spelling(names: string[]) {
  const vocabulary = new Set<string>(); for (const name of names) for (const word of tokens(name)) vocabulary.add(word);
  return (words: string[]): ((name: string) => boolean) | undefined => {
    const typed = words.flatMap(word => tokens(word)); if (!typed.length) return undefined;
    const joined = typed.join(''), near = typed.map(word => {
      const limit = slips(word), found = new Set<string>();
      for (const known of vocabulary) {
        if (known.startsWith(word)) found.add(known);
        else if (limit && (distance(word, known, limit) <= limit || (word.length > 4 && known.length > word.length && distance(word, known.slice(0, word.length), 1) <= 1))) found.add(known);
      }
      return found;
    });
    return name => { const parts = tokens(name); return (joined.length > 4 && parts.join('').includes(joined)) || near.every(found => parts.some(part => found.has(part))); };
  };
}
