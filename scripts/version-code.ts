/**
 * Android versionCode from a release tag. Usage: npx tsx scripts/version-code.ts v2.3.14  → 20314
 */
import { pathToFileURL } from "node:url";

export function versionCodeFromTag(tag: string): number {
  // Two digits at most for minor and patch: v2.0.100 would equal v2.1.0.
  const m = /^v(\d+)\.(\d{1,2})\.(\d{1,2})$/.exec(tag);
  const code = m && !tag.endsWith("\n") ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : 0;
  if (code === 0) throw new Error(`Expected a vMAJOR.MINOR.PATCH tag (minor and patch up to 99), got ${JSON.stringify(tag)}`);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(versionCodeFromTag(process.argv[2] ?? ""));
}
