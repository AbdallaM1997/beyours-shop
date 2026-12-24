/**
 * The Ideas page's idea machine: an idea is one word from each list (who, doing what, where),
 * for example "A cat / flying a rocket / on the moon". Pure helpers, tested in tests/ideas.test.ts.
 */
export type IdeaPick = [who: number, what: number, where: number];

/** A new pick where every part differs from the last one (when its list has more than one word). */
export function nextIdea(sizes: [number, number, number], last: IdeaPick, random: () => number = Math.random): IdeaPick {
  return sizes.map((size, i) => {
    if (size <= 1) return 0;
    // Pick from the other size − 1 words, then skip over the last one.
    const n = Math.floor(random() * (size - 1));
    return n >= last[i] ? n + 1 : n;
  }) as IdeaPick;
}

/** The longest kid's name added to an idea (the Studio's prompt box holds 200 characters). */
export const MAX_IDEA_NAME = 20;

/** The idea as one sentence, with the kid's name (trimmed, at most MAX_IDEA_NAME letters) when given. */
export function ideaSentence(words: [string, string, string], name: string, withName: (name: string) => string): string {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, MAX_IDEA_NAME).trim();
  return words.join(" ") + (clean ? withName(clean) : "");
}
