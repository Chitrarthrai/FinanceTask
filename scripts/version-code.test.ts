import { describe, expect, it } from "vitest";
import { versionCodeFromTag } from "./version-code";

describe("versionCodeFromTag", () => {
  it("maps vMAJOR.MINOR.PATCH to an increasing integer", () => {
    expect(versionCodeFromTag("v2.0.0")).toBe(20000);
    expect(versionCodeFromTag("v2.3.14")).toBe(20314);
  });
  it.each(["2.0", "2.0.0", "v2.0", "v2.0.0-rc.1", "v2.0.0\n", "", "v0.0.0"])("rejects %j", (tag) => {
    expect(() => versionCodeFromTag(tag)).toThrow(/vMAJOR\.MINOR\.PATCH/);
  });
  it("rejects parts over 99, which would collide with another version", () => {
    expect(() => versionCodeFromTag("v2.0.100")).toThrow();
    expect(() => versionCodeFromTag("v2.100.0")).toThrow();
  });
});
