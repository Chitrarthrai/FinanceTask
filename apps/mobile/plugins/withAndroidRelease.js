const { withAppBuildGradle } = require("expo/config-plugins");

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

/** Signs release builds with the upload key and builds per-ABI plus universal APKs when that key is present. */
module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    c.modResults.contents = addRelease(c.modResults.contents);
    return c;
  });
