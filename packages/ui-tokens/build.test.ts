import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { buildNativewind, buildTailwindCss, hexToChannels, writeDist, type Tokens } from "./build";

const fixture: Tokens = {
  color: {
    light: { primary: "#0284C7", bg: "#FFF", category: ["#111111", "#222222"] },
    dark: { primary: "#00F2FF", bg: "#000000", category: ["#AAAAAA", "#BBBBBB"] },
  },
  fontFamily: { body: "Inter" },
  fontSize: { body: 16 },
  space: [0, 4],
  radius: { sm: 6 },
};

describe("tailwind css", () => {
  const css = buildTailwindCss(fixture);
  it("emits light colors in @theme", () => {
    expect(css).toContain("@theme");
    expect(css).toContain("--color-primary: #0284C7");
    expect(css).toContain("--color-category-2: #222222");
  });
  it("emits dark values in .dark", () => {
    const dark = css.slice(css.indexOf(".dark"));
    expect(dark).toContain("--color-primary: #00F2FF");
    expect(dark).toContain("--color-category-1: #AAAAAA");
  });
  it("emits fontSize, space, radius and fontFamily", () => {
    expect(css).toContain("--text-body: 16px");
    expect(css).toContain("--space-1: 4px");
    expect(css).toContain("--radius-sm: 6px");
    expect(css).toContain('--font-body: "Inter"');
  });
});

describe("nativewind preset", () => {
  const preset = buildNativewind(fixture);
  it("uses css variables with alpha for colors", () => {
    expect(preset).toContain("rgb(var(--color-primary) / <alpha-value>)");
    expect(preset).toContain("--color-primary");
  });
  it("holds rgb channels in :root and .dark", () => {
    const mod = evalPreset(preset);
    expect(mod.theme.extend.colors.primary).toContain("var(--color-primary)");
    expect(mod.theme.extend.fontSize.body).toBe("16px");
    expect(mod.theme.extend.borderRadius.sm).toBe("6px");
    expect(mod.theme.extend.fontFamily.body).toEqual(["Inter"]);
    expect(mod.cssVariables[":root"]["--color-primary"]).toBe("2 132 199");
    expect(mod.cssVariables[":root"]["--color-bg"]).toBe("255 255 255");
    expect(mod.cssVariables[".dark"]["--color-primary"]).toBe("0 242 255");
  });
});

function evalPreset(src: string) {
  const m = { exports: {} as Record<string, never> };
  new Function("module", "exports", src)(m, m.exports);
  return m.exports as unknown as {
    theme: { extend: Record<string, Record<string, unknown>> & { colors: Record<string, string> } };
    cssVariables: Record<string, Record<string, string>>;
  };
}

describe("hexToChannels", () => {
  it("converts 6-digit hex", () => expect(hexToChannels("#0284C7")).toBe("2 132 199"));
  it("converts 3-digit hex", () => expect(hexToChannels("#fa0")).toBe("255 170 0"));
  it("rejects invalid hex", () => {
    expect(() => hexToChannels("red")).toThrow(/invalid hex color: red/);
    expect(() => hexToChannels("#12345")).toThrow(/invalid hex color/);
    expect(() => hexToChannels("#GGGGGG")).toThrow(/invalid hex color/);
  });
});

describe("theme symmetry", () => {
  it("throws when dark lacks a light key", () => {
    const bad: Tokens = { ...fixture, color: { light: { primary: "#000000", x: "#111111" }, dark: { x: "#222222" } } };
    expect(() => buildTailwindCss(bad)).toThrow(new Error("dark theme missing key: primary"));
    expect(() => buildNativewind(bad)).toThrow("dark theme missing key: primary");
  });
  it("throws when light lacks a dark key", () => {
    const bad: Tokens = { ...fixture, color: { light: { primary: "#000000" }, dark: { primary: "#111111", extra: "#222222" } } };
    expect(() => buildTailwindCss(bad)).toThrow(new Error("light theme missing key: extra"));
  });
  it("throws when category lengths differ", () => {
    const bad: Tokens = { ...fixture, color: { light: { category: ["#000000"] }, dark: { category: ["#000000", "#111111"] } } };
    expect(() => buildTailwindCss(bad)).toThrow("light theme missing key: category-2");
  });
});

describe("committed dist", () => {
  it("is up to date with tokens.json", () => {
    const tokens = JSON.parse(readFileSync(new URL("./tokens.json", import.meta.url), "utf8")) as Tokens;
    const tmp = mkdtempSync(join(tmpdir(), "ui-tokens-"));
    try {
      writeDist(tokens, tmp);
      for (const f of ["tailwind.css", "nativewind.cjs"]) {
        const committed = readFileSync(new URL(`./dist/${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
        expect(readFileSync(join(tmp, f), "utf8"), `${f} is stale; run npm run build`).toBe(committed);
      }
      const req = createRequire(import.meta.url);
      expect(req("./dist/nativewind.cjs").theme.extend.colors.primary).toContain("var(--color-primary)");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
