import { describe, expect, it } from "vitest";
import { esc } from "./card-table";

describe("esc", () => {
  it("escapes a nickname for innerHTML and attributes instead of dropping characters", () => {
    expect(esc('R&B <i>"x"')).toBe("R&amp;B &lt;i&gt;&quot;x&quot;");
  });
});
