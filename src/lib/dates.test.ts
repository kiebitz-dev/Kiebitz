import { describe, expect, it } from "vitest";
import { formatDay, isoDay } from "./dates";

describe("formatDay", () => {
  it("writes the day the way the interface language does", () => {
    expect(formatDay("2026-11-25", "de-DE")).toBe("25.11.2026");
    expect(formatDay("2026-11-25", "en-US")).toBe("11/25/2026");
    expect(formatDay("2026-11-25T23:30:00Z", "de-DE")).toBe("25.11.2026");
  });

  it("leaves what it cannot read alone", () => {
    expect(formatDay("11.07.2026", "de-DE")).toBe("11.07.2026");
    expect(formatDay("", "de-DE")).toBe("");
  });
});

describe("isoDay", () => {
  it("returns the UTC calendar day", () => {
    expect(isoDay(new Date("2026-08-12T23:59:59Z"))).toBe("2026-08-12");
  });
});
