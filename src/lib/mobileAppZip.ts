import { buildZipBlob } from './netflixExtensionZip';

export async function downloadCowatchMobileZip(): Promise<void> {
  const folder = 'cowatch-mobile';
  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-cowatch-domain.com';

  const packageJson = JSON.stringify(
    {
      name: 'cowatch-mobile',
      version: '1.0.0',
      private: true,
      description: 'Native Android & iOS Capacitor wrapper for cowatch watch parties.',
      scripts: {
        sync: 'npx cap sync',
        android: 'npx cap open android',
        ios: 'npx cap open ios',
      },
      dependencies: {
        '@capacitor/app': '^7.0.0',
        '@capacitor/browser': '^7.0.0',
        '@capacitor/core': '^7.0.0',
      },
      devDependencies: {
        '@capacitor/android': '^7.0.0',
        '@capacitor/cli': '^7.0.0',
        '@capacitor/ios': '^7.0.0',
      },
    },
    null,
    2
  );

  const capacitorConfigTs = `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.cowatch.mobile',
  appName: 'cowatch',
  webDir: 'www',
  server: {
    // Points the native Android/iOS shell at your live HTTPS cowatch web app
    // so camera, microphone, WebRTC, and service worker stay updated automatically.
    // Replace with your own deployed URL if you self-host cowatch.
    url: '${appUrl}',
    cleartext: false,
    allowNavigation: [
      '*.netflix.com',
      '*.primevideo.com',
      '*.amazon.com',
      '*.amazon.in',
      '*.hotstar.com',
      '*.jiohotstar.com',
    ],
  },
  android: {
    backgroundColor: '#0B0C0E',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#0B0C0E',
    contentInset: 'always',
    allowsLinkPreview: false,
  },
};

export default config;
`;

  const streamingLauncherJson = JSON.stringify(
    {
      platforms: [
        {
          id: 'netflix',
          name: 'Netflix',
          webUrl: 'https://www.netflix.com',
          androidPackage: 'com.netflix.mediaclient',
          iosScheme: 'nflx://',
        },
        {
          id: 'prime',
          name: 'Amazon Prime Video',
          webUrl: 'https://www.primevideo.com',
          androidPackage: 'com.amazon.avod.thirdpartyclient',
          iosScheme: 'aiv://',
        },
        {
          id: 'hotstar',
          name: 'Hotstar / JioHotstar',
          webUrl: 'https://www.hotstar.com',
          androidPackage: 'in.startv.hotstar',
          iosScheme: 'hotstar://',
        },
      ],
    },
    null,
    2
  );

  const wwwIndexHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>cowatch</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #0b0c0e;
        color: #f4f4f5;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        text-align: center;
        padding: 24px;
      }
      p { color: #9ca3af; font-size: 14px; max-width: 340px; }
    </style>
  </head>
  <body>
    <div>
      <h1>cowatch</h1>
      <p>Connect to the internet to load your cowatch watch party room.</p>
    </div>
  </body>
</html>
`;

  const readmeMd = `# cowatch Mobile (Android & iOS Capacitor Project)

This package wraps **cowatch** as an installable native **Android APK** and **iOS** app using Capacitor.

## Quick Build Steps

1. Install Node.js 20+ and extract this folder.
2. Install packages:
   \`\`\`bash
   npm install
   \`\`\`
3. Add the native platforms you want:
   \`\`\`bash
   npx cap add android
   npx cap add ios   # macOS with Xcode required
   \`\`\`
4. Sync configuration:
   \`\`\`bash
   npm run sync
   \`\`\`
5. Build & install:
   - **Android**: Run \`npm run android\` to open Android Studio, then build/run the APK on your phone or emulator.
   - **iOS**: Run \`npm run ios\` to open Xcode, select your Apple signing team, and run on your iPhone or iPad.

## Important Permissions to Enable

### Android (\`android/app/src/main/AndroidManifest.xml\`)
\`\`\`xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
\`\`\`

### iOS (\`ios/App/App/Info.plist\`)
\`\`\`xml
<key>NSCameraUsageDescription</key>
<string>cowatch uses your camera for live video call cards during watch parties.</string>
<key>NSMicrophoneUsageDescription</key>
<string>cowatch uses your microphone for voice chat during watch parties.</string>
\`\`\`

## Note About Netflix, Amazon Prime Video & Hotstar DRM

Due to hardware DRM protections (Widevine on Android, FairPlay on iOS) and platform policies, Netflix, Prime Video, and Hotstar block playback of protected video inside any third-party app's embedded WebView.

In **cowatch Mobile**, launch Netflix, Prime Video, or Hotstar from the Streaming Apps Hub and keep them **side-by-side** with cowatch:
- **Android**: Open **Split Screen** (or Picture-in-Picture) with the streaming app and cowatch together.
- **iPadOS**: Use **Split View** or **Slide Over** with the streaming app and cowatch together.
- **iPhone**: Use **Picture-in-Picture** or switch quickly while staying on the cowatch voice/video call and receiving chat chimes.
`;

  const entries: Array<{ name: string; content: string | Uint8Array }> = [
    { name: `${folder}/package.json`, content: packageJson },
    { name: `${folder}/capacitor.config.ts`, content: capacitorConfigTs },
    { name: `${folder}/streaming-launcher.json`, content: streamingLauncherJson },
    { name: `${folder}/www/index.html`, content: wwwIndexHtml },
    { name: `${folder}/README.md`, content: readmeMd },
  ];

  const iconTargets = [
    { url: '/pwa-512x512.png', dest: `${folder}/assets/icon.png` },
    { url: '/pwa-maskable-512x512.png', dest: `${folder}/assets/icon-maskable.png` },
  ];

  await Promise.all(
    iconTargets.map(async ({ url, dest }) => {
      try {
        const resp = await fetch(url);
        if (resp.ok) {
          entries.push({ name: dest, content: new Uint8Array(await resp.arrayBuffer()) });
        }
      } catch {
        // ignore icon fetch failures in offline mode
      }
    })
  );

  const blob = buildZipBlob(entries);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cowatch-mobile.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
