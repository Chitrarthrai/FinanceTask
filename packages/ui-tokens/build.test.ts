import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { buildNativewind, buildTailwindCss, hexToChannels, parseTokens, writeDist, type Tokens } from "./build";

const fixture: Tokens = {
  color: {
    light: { primary: "#0284C7", bg: "#FFF", category: ["#111111", "#222222"] },
    dark: { primary: "#00F2FF", bg: "#000000", category: ["#AAAAAA", "#BBBBBB"] },
  },
  font: { body: "Inter" },
  fontSize: { body: 16 },
  space: [0, 4],
  radius: { sm: 6 },
  shadow: { "1": "0 1px 2px #000" },
  motion: { fast: 120, easing: "cubic-bezier(0.2, 0, 0, 1)" },
};

describe("tailwind css", () => {
  const css = buildTailwindCss(fixture);
  it("emits light colors in @theme", () => {
    // static: tokens used only through var() at run time must not be tree-shaken
    expect(css).toContain("@theme static {");
    expect(css).toContain("--color-primary: #0284C7");
    expect(css).toContain("--color-category-2: #222222");
  });
  it("emits dark values in .dark", () => {
    const dark = css.slice(css.indexOf(".dark"));
    expect(dark).toContain("--color-primary: #00F2FF");
    expect(dark).toContain("--color-category-1: #AAAAAA");
  });
  it("emits fontSize, spacing, radius and font", () => {
    expect(css).toContain("--text-body: 16px");
    expect(css).toContain("--spacing-s1: 4px");
    expect(css).toContain("--radius-sm: 6px");
    expect(css).toContain('--font-body: "Inter"');
  });
});

describe("spacing keys match between web and mobile", () => {
  it("uses the same key for both outputs", () => {
    expect(buildTailwindCss(fixture)).toContain("--spacing-s1: 4px");
    expect(evalPreset(buildNativewind(fixture)).theme.extend.spacing.s1).toBe("4px");
  });
});

describe("motion", () => {
  it("emits easing as --ease-* inside @theme and durations in :root", () => {
    const css = buildTailwindCss(fixture);
    const theme = css.slice(css.indexOf("@theme"), css.indexOf(".dark {"));
    expect(theme).toContain("--ease-standard: cubic-bezier(0.2, 0, 0, 1);");
    expect(theme).not.toContain("--duration-");
    const root = css.slice(css.indexOf(":root"));
    expect(root).toContain("--duration-fast: 120ms;");
  });
});

describe("parseTokens", () => {
  const raw = () => JSON.parse(JSON.stringify(fixture)) as Record<string, unknown>;
  it("accepts a section 6 shaped object", () => expect(parseTokens(raw())).toEqual(fixture));
  it("names a missing top-level key", () => {
    const r = raw();
    delete r.font;
    expect(() => parseTokens(r)).toThrow('tokens.json: missing key "font"');
  });
  it("rejects invalid colors for the web build too", () => {
    const r = raw() as { color: { light: Record<string, unknown> } };
    r.color.light.primary = "rgb(1,2,3)";
    expect(() => parseTokens(r)).toThrow(/invalid hex color: rgb\(1,2,3\)/);
  });
  it("rejects non-object input", () => expect(() => parseTokens(null)).toThrow("tokens.json: expected an object"));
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
    theme: { extend: Record<string, Record<string, unknown>> & { colors: Record<string, string>; spacing: Record<string, string> } };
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
    const tokens = parseTokens(JSON.parse(readFileSync(new URL("./tokens.json", import.meta.url), "utf8")));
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

describe("Orbit Ink groups", () => {
  const pair = (light: string, dark: string) => ({
    light: { primary: light, primaryOn: "#FFFFFF" },
    dark: { primary: dark, primaryOn: "#000000" },
  });
  const css = buildTailwindCss({
    ...fixture,
    motion: { ...fixture.motion, spring: { snappy: { stiffness: 520, damping: 38 } } },
    blends: { matcha: pair("#3D6B2F", "#9DC88A") },
    aurora: { dusk: ["#C8553D", "#8B7BB5", "#E3A83A"] },
    glass: { base: { blur: 16, opacity: { light: 0.7, dark: 0.74 }, edge: { light: "white", dark: "black" } } },
  });
  it("emits an accent override per blend and theme, after the theme blocks so it wins", () => {
    const light = css.indexOf('[data-accent="matcha"] {');
    expect(light).toBeGreaterThan(css.indexOf(".dark {"));
    expect(css.slice(light)).toContain("--color-primary: #3D6B2F;");
    expect(css.slice(css.indexOf('.dark[data-accent="matcha"] {'))).toContain("--color-primary: #9DC88A;");
  });
  it("emits aurora colours and glass levels, with dark glass overrides", () => {
    expect(css).toContain("--aurora-dusk-2: #8B7BB5;");
    expect(css).toContain("--glass-base-blur: 16px;");
    expect(css).toContain("--glass-base-opacity: 0.7;");
    expect(css.slice(css.lastIndexOf(".dark {"))).toContain("--glass-base-opacity: 0.74;");
  });
  it("does not print springs as CSS", () => expect(css).not.toContain("[object Object]"));
  it("rejects a bad blend colour", () => {
    expect(() => parseTokens({ ...fixture, blends: { x: pair("red", "#000000") } })).toThrow(/invalid hex color: red/);
  });
});
