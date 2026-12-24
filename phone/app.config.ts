import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExpoConfig } from 'expo/config';

// One version for everything: the PC's, from pyproject.toml.
const version = /^version = "(\d+)\.(\d+)\.(\d+)"$/m.exec(readFileSync(join(__dirname, '../pyproject.toml'), 'utf8'));
if (!version) throw new Error('no version in pyproject.toml');
const [a, b, c] = version.slice(1).map(Number);

// A build under another id installs beside the released app and never updates itself from a release.
const id = process.env.AUREN_APP_ID || 'app.auren.phone';
const preview = id !== 'app.auren.phone';

const config: ExpoConfig = {
  name: preview ? 'Auren Preview' : 'Auren',
  slug: 'auren',
  icon: './assets/icon.png',
  version: `${a}.${b}.${c}`,
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  android: {
    package: id,
    versionCode: a * 10000 + b * 100 + c,
    allowBackup: false,
    adaptiveIcon: { foregroundImage: './assets/icon-front.png', backgroundColor: '#070B16' },
    softwareKeyboardLayoutMode: 'resize',
    edgeToEdgeEnabled: true,
    predictiveBackGestureEnabled: false,
    intentFilters: [
      { action: 'VIEW', category: ['DEFAULT', 'BROWSABLE'], data: [{ scheme: 'auren', host: 'pair' }] },
      ...(preview ? [{ action: 'VIEW', category: ['DEFAULT', 'BROWSABLE'], data: [{ scheme: 'auren', host: 'demo' }] }] : []),
    ],
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  plugins: [
    ['expo-build-properties', { android: { minSdkVersion: 29, compileSdkVersion: 36, targetSdkVersion: 36 } }],
    ['expo-camera', { recordAudioAndroid: true }],
    ['expo-font', { fonts: ['Regular', 'Medium', 'SemiBold', 'Bold'].map((w, i) => `./assets/fonts/Figtree_${(i + 4) * 100}${w}.ttf`) }],
    './plugins/android.js',
  ],
};

export default config;
