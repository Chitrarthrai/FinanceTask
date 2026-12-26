// Builds one app file to put on your own phone: npm run apk -w @financetask/mobile
// It is signed with the debug key, so it isn't for publishing; releases are built by .github/workflows.
const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const app = path.join(__dirname, ".."), android = path.join(app, "android"), windows = process.platform === "win32";
const env = { ...process.env, EXPO_NO_TELEMETRY: "1", ...(windows && { EXPO_NO_METRO_WORKSPACE_ROOT: "1" }) };
const run = (command, args, cwd) => { const r = spawnSync(command, args, { cwd, env, stdio: "inherit", shell: windows }); if (r.status !== 0) process.exit(r.status ?? 1); };

run("npx", ["expo", "prebuild", "--platform", "android", "--no-install"], app);
// arm64 is every phone of the last years; one kind builds several times faster than four.
run(windows ? ".\\gradlew.bat" : "./gradlew", [":app:assembleRelease", "-PreactNativeArchitectures=arm64-v8a", "--console=plain", "--max-workers=4"], android);
const out = path.join(android, "app", "build", "outputs", "apk", "release", "app-release.apk");
console.log(existsSync(out) ? `\nReady: ${out}` : "\nBuilt, but the file isn't where it was expected.");
