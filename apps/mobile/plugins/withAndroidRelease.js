const { withAndroidManifest, withAppBuildGradle } = require("expo/config-plugins");

const SIGNING = `
        release {
            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            }
        }`;

const SPLITS = `
    splits {
        abi {
            enable project.hasProperty('MYAPP_UPLOAD_STORE_FILE')
            reset()
            include 'arm64-v8a', 'armeabi-v7a', 'x86_64'
            universalApk true
        }
    }`;

function addRelease(gradle) {
  // prebuild also runs over a project it made before.
  if (gradle.includes("MYAPP_UPLOAD_STORE_FILE")) return gradle;
  const replaceOnce = (src, pattern, to) => {
    if (!pattern.test(src)) throw new Error(`withAndroidRelease: ${pattern} not found in app/build.gradle`);
    return src.replace(pattern, to);
  };
  let out = replaceOnce(gradle, /\n {4}signingConfigs \{/, `${SPLITS}\n    signingConfigs {${SIGNING}`);
  // Without the upload key (local builds) a release build stays debug-signed.
  out = replaceOnce(
    out,
    /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
    "$1signingConfig project.hasProperty('MYAPP_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
  );
  return out;
}

/** Takes back what libraries ask for and the app doesn't need. */
function tighten({ manifest }) {
  manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
  const set = (list, name, values) => {
    let item = list.find((x) => x.$["android:name"] === name);
    if (!item) list.push((item = { $: { "android:name": name } }));
    Object.assign(item.$, values);
  };
  // Only the camera on Android 9 and older writes to shared storage.
  set((manifest["uses-permission"] ??= []), "android.permission.WRITE_EXTERNAL_STORAGE", { "android:maxSdkVersion": "28", "tools:replace": "android:maxSdkVersion" });
  // The picture library's own screen isn't used, and other apps could open it.
  set((manifest.application[0].activity ??= []), "com.canhub.cropper.CropImageActivity", { "android:exported": "false", "tools:replace": "android:exported" });
}

/** Signs release builds with the upload key and builds per-ABI plus universal APKs when that key is present. */
module.exports = (config) =>
  withAppBuildGradle(withAndroidManifest(config, (c) => { tighten(c.modResults); return c; }), (c) => {
    c.modResults.contents = addRelease(c.modResults.contents);
    return c;
  });
