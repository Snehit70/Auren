const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');

/** What the app itself needs beyond Expo's settings: no backups to another phone, and the release key. */
module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    const app = c.modResults.manifest.application[0];
    // The pairing key and what was said to Auren stay on this phone.
    app.$['android:dataExtractionRules'] = '@xml/auren_data_extraction_rules';
    app.$['android:fullBackupContent'] = 'false';
    return c;
  });
  return withAppBuildGradle(config, (c) => {
    const debug = 'signingConfig signingConfigs.debug';
    const at = c.modResults.contents.lastIndexOf(debug);
    if (at < 0) throw new Error('no signingConfig in app/build.gradle');
    // Without a key in the environment a release build is signed with the shared debug key: for previews only.
    c.modResults.contents = c.modResults.contents.slice(0, at)
      + 'signingConfig System.getenv("AUREN_KEYSTORE") ? signingConfigs.auren : signingConfigs.debug'
      + c.modResults.contents.slice(at + debug.length);
    c.modResults.contents = c.modResults.contents.replace('signingConfigs {', `signingConfigs {
        auren {
            if (System.getenv("AUREN_KEYSTORE")) {
                storeFile file(System.getenv("AUREN_KEYSTORE"))
                storePassword System.getenv("AUREN_KEYSTORE_PASSWORD")
                keyAlias System.getenv("AUREN_KEY_ALIAS")
                keyPassword System.getenv("AUREN_KEY_PASSWORD")
            }
        }`);
    return c;
  });
};
