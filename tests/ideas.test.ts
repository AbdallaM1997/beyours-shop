import { describe, expect, it } from "vitest";
import { ideaSentence, MAX_IDEA_NAME, nextIdea, type IdeaPick } from "@/lib/ideas";

describe("idea machine", () => {
  it("changes every part of the idea on each press", () => {
    let last: IdeaPick = [0, 0, 0];
    for (let i = 0; i < 200; i++) {
      const next = nextIdea([8, 8, 8], last);
      next.forEach((n, k) => {
        expect(n).not.toBe(last[k]);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(8);
      });
      last = next;
    }
  });

  it("reaches every word, the last one included", () => {
    expect(nextIdea([3, 3, 3], [0, 0, 0], () => 0.99)).toEqual([2, 2, 2]);
    expect(nextIdea([3, 3, 3], [2, 2, 2], () => 0)).toEqual([0, 0, 0]);
    expect(nextIdea([1, 2, 3], [0, 1, 1], () => 0)).toEqual([0, 0, 0]);
  });

  it("adds the kid's name, tidied and kept short", () => {
    const withName = (n: string) => `, with the name “${n}”`;
    expect(ideaSentence(["A cat", "flying a rocket", "on the moon"], "", withName)).toBe("A cat flying a rocket on the moon");
    expect(ideaSentence(["A cat", "dancing", "at school"], "  Mazen  ", withName)).toBe("A cat dancing at school, with the name “Mazen”");
    const long = ideaSentence(["a", "b", "c"], "x".repeat(50), withName);
    expect(long).toBe(`a b c, with the name “${"x".repeat(MAX_IDEA_NAME)}”`);
  });
});
