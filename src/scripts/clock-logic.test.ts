import { describe, expect, it } from "vitest";
import { monthCells } from "./clock-logic";

describe("monthCells", () => {
  it("starts weeks on Monday and always fills 6 weeks", () => {
    const dec = monthCells(2026, 11); // 1 Dec 2026 is a Tuesday
    expect(dec).toHaveLength(42);
    expect(dec.slice(0, 3)).toEqual([null, 1, 2]);
    expect(dec[31]).toBe(31);
    expect(dec[32]).toBeNull();
  });
  it("handles a month that starts on Sunday and a leap February", () => {
    const feb = monthCells(2032, 1); // 1 Feb 2032 is a Sunday, 2032 is a leap year
    expect(feb.indexOf(1)).toBe(6);
    expect(Math.max(...feb.filter((d) => d !== null))).toBe(29);
  });
});
