import { describe, it, expect } from "vitest";
import { VERSION } from "./index";

describe("core", () => {
  it("exports VERSION", () => expect(VERSION).toBe("2.0.0"));
});
