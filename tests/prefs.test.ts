import { describe, expect, it } from "vitest";
import { matches } from "../src/prefs";

describe("project search", () => {
  it("ignores case and accents, and wants every word", () => {
    expect(matches("CAFE", ["Café-app", "/Users/pe/dev/cafe-app", "Node"])).toBe(true);
    expect(matches("cafe rust", ["Café-app", "/Users/pe/dev/cafe-app", "Node"])).toBe(false);
    expect(matches("dev node", ["Café-app", "/Users/pe/dev/cafe-app", "Node"])).toBe(true);
  });
});
